import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AnimationQueue } from '../application/AnimationQueue';
import type { MoveAnimationPlan } from '../domain/animation';
import { planMoveAnimation } from '../domain/animation';
import type { GameSnapshot, Square } from '../domain/chess';
import type { Mood } from '../domain/llm';
import type {
  BoardArrow,
  BoardRenderer,
  BoardRenderState,
  RenderPreferences,
} from '../domain/ports/BoardRenderer';
import type { RenderQuality } from '../domain/ports/StoragePort';
import { QualityGovernor, qualityProfile } from '../domain/visualSettings';
import { isMobileDevice } from '../infrastructure/browser/quality';
import { BoardScene, squarePosition } from './BoardScene';
import { disposeObject } from './dispose';
import { ImpactEffects } from './ImpactEffects';
import type { PieceModel } from './PieceModel';
import { PieceModelFactory } from './PieceModelFactory';
import { SkyEnvironment } from './SkyEnvironment';

export class SceneController implements BoardRenderer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly look = new THREE.Vector2();
  private readonly board = new BoardScene();
  private readonly pieces = new THREE.Group();
  private readonly arrowGroup = new THREE.Group();
  private syncMode: 'animated' | 'instant' = 'animated';
  private readonly models = new Map<Square, PieceModel>();
  private readonly planStates = new Map<string, GameSnapshot>();
  private readonly factory = new PieceModelFactory();
  private readonly environment: SkyEnvironment;
  private readonly effects = new ImpactEffects();
  private readonly queue: AnimationQueue;
  private readonly sun = new THREE.DirectionalLight(0xffd0a6, 3.1);
  private pointerStart: { x: number; y: number } | null = null;
  private frame = 0;
  private disposed = false;
  private appliedQuality: RenderQuality;
  private readonly governor: QualityGovernor;
  private lastFrame: number | null = null;
  private preferences: RenderPreferences = { studyMode: false, reducedMotion: false };
  private latestState: BoardRenderState | null = null;
  private renderedGame: GameSnapshot | null = null;
  private activePlan: MoveAnimationPlan | null = null;
  private mood: Mood = 'neutral';
  private view: 'orbit' | 'top' = 'orbit';
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly onSquareSelect: (square: Square) => void,
    quality: RenderQuality,
    private readonly onAnimationActivity: (active: boolean) => void = () => {},
    private readonly onAnimationStart: (plan: MoveAnimationPlan) => void = () => {},
  ) {
    this.appliedQuality = quality;
    this.governor = new QualityGovernor(quality);
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.setAttribute('aria-label', 'Tablero de ajedrez interactivo');
    this.renderer.domElement.setAttribute('role', 'application');
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.style.touchAction = 'none';
    container.append(this.renderer.domElement);

    this.camera.position.set(0, 8.5, 10.5);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 18;
    this.controls.minPolarAngle = 0.02;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.controls.addEventListener('change', this.invalidate);

    this.scene.add(new THREE.HemisphereLight(0xffd8bd, 0x34365f, 1.35));
    this.sun.intensity = 2.25;
    this.sun.position.set(-4, 10, 6);
    this.sun.castShadow = true;
    this.sun.shadow.camera.left = -6;
    this.sun.shadow.camera.right = 6;
    this.sun.shadow.camera.top = 6;
    this.sun.shadow.camera.bottom = -6;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun);
    const rim = new THREE.DirectionalLight(0x9ba9ff, 1.75);
    rim.position.set(5, 5, -6);
    this.scene.add(rim);

    this.environment = new SkyEnvironment(this.scene);
    this.scene.add(this.board.group, this.pieces, this.effects.group, this.arrowGroup);
    this.arrowGroup.renderOrder = 6;
    this.queue = new AnimationQueue(this.startAnimation, this.finishAnimation, (active) => {
      this.renderer.domElement.dataset.animating = String(active);
      this.onAnimationActivity(active);
      this.invalidate();
    });
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(container);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerCancel);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.setQuality(quality);
    this.resize();
    this.invalidate();
  }

  update(state: BoardRenderState): void {
    if (this.disposed) return;
    this.latestState = state;
    this.board.update(state);
    if (!this.renderedGame) {
      this.renderedGame = state.game;
      this.syncModels(state.game);
      this.applyRestingExpressions();
      this.invalidate();
      return;
    }

    const plan = planMoveAnimation(this.renderedGame, state.game);
    this.renderedGame = state.game;
    if (this.syncMode === 'instant') {
      this.clearAnimations();
      this.syncModels(state.game);
      this.applyRestingExpressions();
      this.invalidate();
      return;
    }
    if (plan && !this.preferences.studyMode && !this.preferences.reducedMotion) {
      this.planStates.set(plan.id, state.game);
      this.queue.enqueue(plan);
    } else if (plan) {
      this.clearAnimations();
      this.syncModels(state.game);
      this.applyRestingExpressions();
    } else if (!this.queue.isAnimating) {
      this.syncModels(state.game);
      this.applyRestingExpressions();
    }
    this.invalidate();
  }

  setQuality(quality: RenderQuality): void {
    this.governor.reset(quality);
    this.applyQuality(quality);
  }

  private applyQuality(quality: RenderQuality): void {
    this.appliedQuality = quality;
    const profile = qualityProfile(quality, isMobileDevice(), window.devicePixelRatio || 1);
    this.renderer.domElement.dataset.quality = quality;
    this.renderer.setPixelRatio(profile.pixelRatio);
    this.renderer.shadowMap.enabled = profile.shadows;
    this.sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.factory.setQuality(quality);
    this.environment.configure(profile, this.preferences.studyMode);
    this.configureComposer(profile.bloom);
    this.composer?.setPixelRatio(profile.pixelRatio);
    this.invalidate();
  }

  setPreferences(preferences: RenderPreferences): void {
    const wasStatic = this.preferences.studyMode || this.preferences.reducedMotion;
    this.preferences = { ...preferences };
    this.factory.setStudyMode(preferences.studyMode);
    this.environment.configure(
      qualityProfile(this.appliedQuality, isMobileDevice(), window.devicePixelRatio || 1),
      preferences.studyMode,
    );
    this.controls.enableDamping = !preferences.studyMode && !preferences.reducedMotion;
    if (preferences.studyMode) this.setView('top');
    else this.setView(this.view);
    if (!wasStatic && (preferences.studyMode || preferences.reducedMotion)) {
      this.clearAnimations();
      if (this.latestState) {
        this.syncModels(this.latestState.game);
        this.applyRestingExpressions();
      }
    }
    this.invalidate();
  }

  setMood(mood: Mood): void {
    this.mood = mood;
    if (this.activePlan?.move.color === 'b') {
      this.models.get(this.activePlan.move.from)?.setExpression(mood);
    }
    if (!this.queue.isAnimating) this.applyRestingExpressions();
    this.invalidate();
  }

  setView(view: 'orbit' | 'top'): void {
    this.view = this.preferences.studyMode ? 'top' : view;
    this.controls.enableRotate = this.view === 'orbit' && !this.preferences.studyMode;
    this.fitCamera();
    this.invalidate();
  }

  /** Ajusta la distancia de cámara para que el tablero completo quepa en el aspect actual. */
  private fitCamera(): void {
    const target = new THREE.Vector3(0, 0, 0);
    const half = 4.85;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const distance = Math.max(half / tan, half / (tan * Math.max(this.camera.aspect, 0.4))) * 1.08;
    const spherical = new THREE.Spherical().setFromVector3(
      this.camera.position.clone().sub(target),
    );
    spherical.radius = distance;
    spherical.phi =
      this.view === 'top' ? 0.03 : THREE.MathUtils.clamp(spherical.phi, 0.55, Math.PI * 0.44);
    if (this.view === 'top') spherical.theta = 0;
    this.camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(spherical));
    this.controls.minDistance = Math.min(8, distance * 0.55);
    this.controls.maxDistance = Math.max(19, distance * 1.35);
    this.controls.target.copy(target);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  setArrow(arrow: BoardArrow | null): void {
    this.disposeArrow();
    if (!arrow || arrow.from === arrow.to) {
      this.invalidate();
      return;
    }
    const start = squarePosition(arrow.from);
    const end = squarePosition(arrow.to);
    start.y = 0.36;
    end.y = 0.36;
    const direction = end.clone().sub(start);
    const length = direction.length();
    if (length < 0.05) {
      this.invalidate();
      return;
    }
    const headLength = Math.min(0.42, length * 0.45);
    const shaftLength = Math.max(0.04, length - headLength);
    const shaft = new THREE.CylinderGeometry(0.075, 0.075, shaftLength, 12);
    shaft.translate(0, shaftLength / 2, 0);
    const head = new THREE.ConeGeometry(0.21, headLength, 16);
    head.translate(0, shaftLength + headLength / 2, 0);
    const material = new THREE.MeshBasicMaterial({
      color: 0x8ef7d0,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(shaft, material);
    const tip = new THREE.Mesh(head, material);
    mesh.position.copy(start);
    tip.position.copy(start);
    const rotation = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    );
    mesh.quaternion.copy(rotation);
    tip.quaternion.copy(rotation);
    mesh.renderOrder = 6;
    tip.renderOrder = 6;
    mesh.frustumCulled = false;
    tip.frustumCulled = false;
    this.arrowGroup.add(mesh, tip);
    this.invalidate();
  }

  setSyncMode(mode: 'animated' | 'instant'): void {
    if (this.syncMode === mode) return;
    this.syncMode = mode;
    if (mode === 'instant') this.clearAnimations();
    if (this.latestState) {
      this.renderedGame = this.latestState.game;
      this.syncModels(this.latestState.game);
      this.applyRestingExpressions();
    }
    this.invalidate();
  }

  skipAnimation(): void {
    this.queue.skip();
    this.invalidate();
  }

  private disposeArrow(): void {
    for (const child of [...this.arrowGroup.children]) {
      this.arrowGroup.remove(child);
      disposeObject(child);
    }
  }

  private syncModels(game: GameSnapshot): void {
    const unused = new Map(this.models);
    const next = new Map<Square, PieceModel>();
    for (const piece of game.board) {
      let model = unused.get(piece.square);
      if (model && (model.type !== piece.type || model.color !== piece.color)) model = undefined;
      const previousSquare = game.lastMove?.from;
      if (!model && game.lastMove?.to === piece.square && previousSquare) {
        const moved = unused.get(previousSquare);
        if (moved?.type === piece.type && moved.color === piece.color) model = moved;
      }
      if (model) unused.delete(model.root.userData.square as Square);
      else model = this.factory.create(piece.type, piece.color);
      model.root.position.copy(squarePosition(piece.square));
      model.root.rotation.y = piece.color === 'b' ? Math.PI : 0;
      model.root.userData.square = piece.square;
      model.resetPose();
      next.set(piece.square, model);
      this.pieces.add(model.root);
    }
    unused.forEach((model) => this.factory.release(model));
    this.models.clear();
    next.forEach((model, square) => this.models.set(square, model));
  }

  private readonly startAnimation = (plan: MoveAnimationPlan): void => {
    this.activePlan = plan;
    this.onAnimationStart(plan);
    this.models.forEach((model) => model.resetPose());
    this.models
      .get(plan.move.from)
      ?.setExpression(plan.move.color === 'b' ? this.mood : 'confident');
    if (plan.capture) this.models.get(plan.capture.square)?.setExpression('surprised');
    if (plan.checkedKing) {
      this.models.get(plan.checkedKing)?.setExpression(plan.checkmate ? 'ko' : 'worried');
    }
    plan.threatened.forEach((square) => this.models.get(square)?.setExpression('worried'));
    this.invalidate();
  };

  private readonly finishAnimation = (plan: MoveAnimationPlan): void => {
    if (this.activePlan?.id !== plan.id) return;
    const finishedState = this.planStates.get(plan.id) ?? this.latestState?.game;
    this.activePlan = null;
    this.planStates.delete(plan.id);
    this.effects.hide();
    if (finishedState) this.syncModels(finishedState);
    if (this.planStates.size === 0) this.applyRestingExpressions();
  };

  private clearAnimations(): void {
    this.queue.clear();
    this.activePlan = null;
    this.planStates.clear();
    this.effects.hide();
  }

  private applyRestingExpressions(): void {
    this.models.forEach((model, square) => {
      model.setExpression(model.color === 'b' ? this.mood : 'neutral');
      if (this.latestState?.game.checkedKing === square) {
        model.setExpression(this.latestState.game.status === 'checkmate' ? 'ko' : 'worried');
        if (this.latestState.game.status === 'checkmate') {
          model.root.rotation.z = model.color === 'w' ? -1.2 : 1.2;
          model.root.position.y = 0.12;
        }
      }
    });
  }

  private applyAnimation(plan: MoveAnimationPlan, progress: number): void {
    const mover = this.models.get(plan.move.from);
    const eased = 1 - (1 - progress) ** 3;
    const moveProgress = plan.capture
      ? progress < 0.48
        ? (progress / 0.48) * 0.75
        : progress < 0.58
          ? 0.75
          : 0.75 + ((progress - 0.58) / 0.42) * 0.25
      : eased;
    if (mover) {
      mover.root.position.lerpVectors(
        squarePosition(plan.move.from),
        squarePosition(plan.move.to),
        moveProgress,
      );
      const arc = Math.sin(moveProgress * Math.PI);
      const height = plan.mover.type === 'n' ? 1.3 : plan.mover.type === 'b' ? 0.04 : 0.42;
      mover.root.position.y = arc * height;
      const squash = Math.sin(progress * Math.PI * 2) * 0.09;
      mover.root.scale.set(1 - squash * 0.55, 1 + squash, 1 - squash * 0.55);
      if (plan.mover.type === 'r') {
        mover.root.position.y = Math.abs(Math.sin(progress * Math.PI * 6)) * 0.08;
        mover.root.rotation.z = Math.sin(progress * Math.PI * 6) * 0.055;
      } else if (plan.mover.type === 'n') {
        mover.root.rotation.z = Math.sin(progress * Math.PI) * -0.22;
        mover.root.scale.y = 1 + arc * 0.14;
      } else if (plan.mover.type === 'b') {
        mover.root.rotation.z = Math.sin(progress * Math.PI * 2) * 0.035;
      }
      if (plan.promotion && progress > 0.62) {
        const pulse = Math.sin(((progress - 0.62) / 0.38) * Math.PI);
        mover.root.scale.multiplyScalar(1 + pulse * 0.35);
        mover.root.rotation.y = (plan.move.color === 'b' ? Math.PI : 0) + progress * Math.PI * 2;
      }
    }

    if (plan.capture) {
      const captured = this.models.get(plan.capture.square);
      if (captured && progress > 0.5) {
        const flight = (progress - 0.5) / 0.5;
        captured.root.position.copy(squarePosition(plan.capture.square));
        captured.root.position.x += flight * 1.25;
        captured.root.position.y = flight * 1.8;
        captured.root.position.z += flight * 0.7;
        captured.root.rotation.z = flight * Math.PI * 2.5;
        captured.root.scale.setScalar(Math.max(0.08, 1 - flight * 0.75));
      }
    }
    if (plan.rook) {
      const rook = this.models.get(plan.rook.from);
      if (rook) {
        const rookProgress = THREE.MathUtils.clamp((progress - 0.15) / 0.7, 0, 1);
        rook.root.position.lerpVectors(
          squarePosition(plan.rook.from),
          squarePosition(plan.rook.to),
          rookProgress,
        );
        rook.root.position.y = Math.abs(Math.sin(rookProgress * Math.PI * 4)) * 0.07;
      }
    }
    plan.threatened.forEach((square) => {
      const threatened = this.models.get(square);
      if (threatened && progress > 0.55) {
        threatened.root.rotation.z = Math.sin(progress * 55) * 0.055 * (1 - progress);
      }
    });
    if (plan.checkedKing) {
      const king = this.models.get(plan.checkedKing);
      if (king && progress > 0.68) {
        const reaction = (progress - 0.68) / 0.32;
        if (plan.checkmate) {
          king.root.rotation.z = (king.color === 'w' ? -1 : 1) * reaction * 1.2;
          king.root.position.y = reaction * 0.12;
        } else {
          king.root.rotation.z = Math.sin(reaction * Math.PI * 8) * 0.07 * (1 - reaction);
        }
      }
    }
    if (plan.capture) {
      this.effects.update(squarePosition(plan.move.to), (progress - 0.46) / 0.46, this.camera);
    } else if (plan.promotion) {
      this.effects.update(squarePosition(plan.move.to), (progress - 0.6) / 0.4, this.camera);
    } else {
      this.effects.hide();
    }
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.pointerStart = { x: event.clientX, y: event.clientY };
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.look.set(
      THREE.MathUtils.clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1),
      THREE.MathUtils.clamp(-((event.clientY - rect.top) / rect.height) * 2 + 1, -1, 1),
    );
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return;
    if (this.queue.isAnimating) {
      this.skipAnimation();
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(
      [this.pieces, this.board.highlights, this.board.group],
      true,
    );
    for (const hit of hits) {
      let object: THREE.Object3D | null = hit.object;
      while (object) {
        const square = object.userData.square as Square | undefined;
        if (square) {
          this.onSquareSelect(square);
          return;
        }
        object = object.parent;
      }
    }
  };

  private readonly onPointerCancel = (): void => {
    this.pointerStart = null;
  };

  private readonly resize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer?.setSize(width, height);
    this.fitCamera();
    this.invalidate();
  };

  private readonly invalidate = (): void => {
    if (this.disposed || document.hidden || this.frame !== 0) return;
    this.frame = requestAnimationFrame(this.animate);
  };

  private readonly animate = (timestamp: number): void => {
    this.frame = 0;
    if (this.disposed || document.hidden) return;
    const delta = this.lastFrame === null ? 0 : timestamp - this.lastFrame;
    this.lastFrame = timestamp;
    this.queue.tick(timestamp);
    const active = this.queue.active;
    if (active) this.applyAnimation(active.plan, this.queue.progress);
    const animateIdle = !this.preferences.studyMode && !this.preferences.reducedMotion;
    if (animateIdle) {
      const seconds = timestamp / 1_000;
      this.models.forEach((model) => model.updateIdle(seconds, this.look, false));
      this.environment.update(seconds);
    }
    this.controls.update();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    if (animateIdle || this.queue.isAnimating) {
      if (delta > 0) {
        const suggested = this.governor.sample(delta);
        if (suggested) this.applyQuality(suggested);
      }
      this.invalidate();
    } else {
      this.lastFrame = null;
    }
  };

  private readonly onVisibilityChange = (): void => {
    this.queue.setPaused(document.hidden);
    this.lastFrame = null;
    if (document.hidden) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    } else {
      this.invalidate();
    }
  };

  private configureComposer(enabled: boolean): void {
    if (!enabled) {
      this.bloomPass?.dispose();
      this.outputPass?.dispose();
      this.composer?.dispose();
      this.bloomPass = null;
      this.outputPass = null;
      this.composer = null;
      return;
    }
    if (this.composer) return;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.22, 0.96);
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.queue.clear();
    this.resizeObserver.disconnect();
    this.controls.removeEventListener('change', this.invalidate);
    this.controls.dispose();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerCancel);
    this.configureComposer(false);
    this.disposeArrow();
    disposeObject(this.effects.group);
    this.board.dispose();
    this.environment.dispose();
    this.models.clear();
    this.factory.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
