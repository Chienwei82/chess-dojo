import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Square } from '../domain/chess';
import { FILES } from '../domain/chess';
import type { BoardRenderer, BoardRenderState } from '../domain/ports/BoardRenderer';
import type { RenderQuality } from '../domain/ports/StoragePort';
import { PieceModelFactory } from './PieceModelFactory';

const LIGHT_SQUARE = 0xd9cbb2;
const DARK_SQUARE = 0x65788b;

function squarePosition(square: Square): THREE.Vector3 {
  const file = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rank = Number(square[1]);
  return new THREE.Vector3(file - 3.5, 0, 4.5 - rank);
}

function clearGeometry(group: THREE.Group, includeMaterials = false): void {
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      (object.geometry as THREE.BufferGeometry).dispose();
      if (includeMaterials && !Array.isArray(object.material)) {
        (object.material as THREE.Material).dispose();
      }
    }
  });
  group.clear();
}

export class SceneController implements BoardRenderer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly board = new THREE.Group();
  private readonly pieces = new THREE.Group();
  private readonly highlights = new THREE.Group();
  private readonly tiles = new Map<Square, THREE.Mesh<THREE.BoxGeometry, THREE.MeshToonMaterial>>();
  private readonly factory = new PieceModelFactory();
  private pointerStart: { x: number; y: number } | null = null;
  private frame = 0;
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly onSquareSelect: (square: Square) => void,
    quality: RenderQuality,
  ) {
    this.scene.background = new THREE.Color(0x172131);
    this.scene.fog = new THREE.Fog(0x172131, 16, 30);
    this.renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute('aria-label', 'Tablero de ajedrez interactivo');
    this.renderer.domElement.setAttribute('role', 'application');
    this.renderer.domElement.style.touchAction = 'none';
    container.append(this.renderer.domElement);

    this.camera.position.set(0, 8.5, 10.5);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 18;
    this.controls.minPolarAngle = 0.02;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.target.set(0, 0, 0);
    this.controls.update();

    this.scene.add(new THREE.HemisphereLight(0xfff1d0, 0x26344c, 2.1));
    const sun = new THREE.DirectionalLight(0xffe4bd, 3.2);
    sun.position.set(-4, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -6;
    sun.shadow.camera.right = 6;
    sun.shadow.camera.top = 6;
    sun.shadow.camera.bottom = -6;
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x6ca6d9, 1.4);
    rim.position.set(5, 5, -6);
    this.scene.add(rim);

    this.buildBoard();
    this.scene.add(this.board, this.pieces, this.highlights);
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(container);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerCancel);
    this.setQuality(quality);
    this.resize();
    this.animate();
  }

  update(state: BoardRenderState): void {
    clearGeometry(this.pieces);
    clearGeometry(this.highlights, true);
    const selected = state.selectedSquare;
    const lastFrom = state.game.lastMove?.from;
    const lastTo = state.game.lastMove?.to;

    for (const [square, tile] of this.tiles) {
      const file = FILES.indexOf(square[0] as (typeof FILES)[number]);
      const base = (file + Number(square[1])) % 2 === 0 ? DARK_SQUARE : LIGHT_SQUARE;
      let color = base;
      if (square === lastFrom || square === lastTo) color = 0xc6a15b;
      if (square === selected) color = 0x55b99b;
      if (square === state.game.checkedKing) color = 0xd85757;
      tile.material.color.setHex(color);
    }

    for (const piece of state.game.board) {
      const model = this.factory.create(piece.type, piece.color);
      model.position.copy(squarePosition(piece.square));
      if (piece.color === 'b') model.rotation.y = Math.PI;
      model.traverse((object) => {
        object.userData.square = piece.square;
      });
      this.pieces.add(model);
    }

    for (const move of state.legalMoves) {
      const capture = state.game.board.some((piece) => piece.square === move.to);
      const geometry = capture
        ? new THREE.RingGeometry(0.3, 0.4, 24)
        : new THREE.CircleGeometry(0.12, 20);
      const marker = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          color: capture ? 0xf0b35c : 0x63e6b6,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.copy(squarePosition(move.to));
      marker.position.y = 0.025;
      marker.userData.square = move.to;
      this.highlights.add(marker);
    }
  }

  setQuality(quality: RenderQuality): void {
    const mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
    const cap = mobile ? 1.5 : 2;
    const ratio = quality === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(ratio);
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.resize();
  }

  setView(view: 'orbit' | 'top'): void {
    this.camera.position.set(0, view === 'top' ? 13 : 8.5, view === 'top' ? 0.01 : 10.5);
    this.controls.enableRotate = view === 'orbit';
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  private buildBoard(): void {
    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(8.7, 0.35, 8.7),
      new THREE.MeshToonMaterial({ color: 0x293548 }),
    );
    foundation.position.y = -0.27;
    foundation.receiveShadow = true;
    this.board.add(foundation);

    for (const file of FILES) {
      for (let rank = 1; rank <= 8; rank += 1) {
        const square = `${file}${rank}` as Square;
        const fileIndex = FILES.indexOf(file);
        const material = new THREE.MeshToonMaterial({
          color: (fileIndex + rank) % 2 === 0 ? DARK_SQUARE : LIGHT_SQUARE,
        });
        const tile = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 1), material);
        tile.position.copy(squarePosition(square));
        tile.position.y = -0.08;
        tile.receiveShadow = true;
        tile.userData.square = square;
        this.tiles.set(square, tile);
        this.board.add(tile);
      }
    }

    FILES.forEach((file, index) => {
      const label = this.createLabel(file);
      label.position.set(index - 3.5, 0.08, 4.28);
      this.board.add(label);
    });
    for (let rank = 1; rank <= 8; rank += 1) {
      const label = this.createLabel(String(rank));
      label.position.set(-4.28, 0.08, 4.5 - rank);
      this.board.add(label);
    }
  }

  private createLabel(text: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#f5dfae';
    context.font = 'bold 42px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 32, 32);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    sprite.scale.set(0.36, 0.36, 0.36);
    return sprite;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.pointerStart = { x: event.clientX, y: event.clientY };
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects([this.pieces, this.highlights, this.board], true);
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
  };

  private readonly animate = (): void => {
    if (this.disposed) return;
    if (!document.hidden) {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    }
    this.frame = requestAnimationFrame(this.animate);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerCancel);
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        (object.geometry as THREE.BufferGeometry).dispose();
        const materials: THREE.Material[] = Array.isArray(object.material)
          ? (object.material as THREE.Material[])
          : [object.material as THREE.Material];
        materials.forEach((material) => material.dispose());
      }
      if (object instanceof THREE.Sprite) {
        object.material.map?.dispose();
        object.material.dispose();
      }
    });
    this.factory.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
