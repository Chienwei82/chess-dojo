import * as THREE from 'three';
import type { PieceExpression } from '../domain/animation';
import type { Color, PieceType } from '../domain/chess';
import type { RenderQuality } from '../domain/ports/StoragePort';

export interface PieceModelParts {
  root: THREE.Group;
  visual: THREE.Group;
  face: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  mouth: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  outlines: THREE.Mesh[];
  rims: THREE.Mesh[];
  ownedGeometries: THREE.BufferGeometry[];
  phase: number;
}

/** View contract kept independent from procedural geometry or a future GLB adapter. */
export class PieceModel {
  readonly root: THREE.Group;
  readonly visual: THREE.Group;
  readonly face: THREE.Group;
  private expression: PieceExpression = 'neutral';
  private studyMode = false;
  private readonly faceBaseY: number;

  constructor(
    readonly type: PieceType,
    readonly color: Color,
    private readonly parts: PieceModelParts,
  ) {
    this.root = parts.root;
    this.visual = parts.visual;
    this.face = parts.face;
    this.faceBaseY = parts.face.position.y;
    this.root.userData.pieceModel = this;
  }

  setQuality(quality: RenderQuality): void {
    const enabled = quality !== 'low';
    this.parts.outlines.forEach((outline) => (outline.visible = enabled));
    this.parts.rims.forEach((rim) => (rim.visible = quality === 'high'));
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshToonMaterial) {
        object.castShadow = quality !== 'low';
      }
    });
  }

  setStudyMode(studyMode: boolean): void {
    this.studyMode = studyMode;
    this.face.visible = !studyMode;
  }

  setExpression(expression: PieceExpression): void {
    this.expression = expression;
    if (this.studyMode) return;
    const { leftEye, rightEye, mouth, leftBrow, rightBrow } = this.parts;
    leftEye.rotation.z = 0;
    rightEye.rotation.z = 0;
    leftBrow.visible = expression === 'worried' || expression === 'confident';
    rightBrow.visible = leftBrow.visible;
    mouth.scale.set(1, 1, 1);
    mouth.rotation.z = 0;

    if (expression === 'happy' || expression === 'confident') {
      leftEye.rotation.z = -0.3;
      rightEye.rotation.z = 0.3;
      mouth.scale.set(1.5, 0.65, 1);
    } else if (expression === 'worried') {
      leftBrow.rotation.z = -0.35;
      rightBrow.rotation.z = 0.35;
      mouth.scale.set(0.65, 1.4, 1);
    } else if (expression === 'surprised') {
      mouth.scale.set(0.75, 1.8, 1);
    } else if (expression === 'ko') {
      leftEye.rotation.z = Math.PI / 4;
      rightEye.rotation.z = -Math.PI / 4;
      mouth.scale.set(1.2, 0.4, 1);
    }
  }

  updateIdle(timeSeconds: number, look: THREE.Vector2, reducedMotion: boolean): void {
    if (!this.studyMode && !reducedMotion) {
      const breath = Math.sin(timeSeconds * 2.1 + this.parts.phase) * 0.018;
      this.visual.scale.set(1 - breath * 0.4, 1 + breath, 1 - breath * 0.4);
      const blinkTime = (timeSeconds + this.parts.phase) % 3.4;
      const blink = blinkTime < 0.12 ? Math.max(0.08, Math.abs(blinkTime - 0.06) / 0.06) : 1;
      if (this.expression !== 'ko') {
        this.parts.leftEye.scale.y = 1.25 * blink;
        this.parts.rightEye.scale.y = 1.25 * blink;
      }
      this.parts.leftEye.position.x = -0.105 + look.x * 0.018;
      this.parts.rightEye.position.x = 0.105 + look.x * 0.018;
      this.face.position.y =
        this.faceBaseY + Math.sin(timeSeconds * 1.6 + this.parts.phase) * 0.006;
      this.face.rotation.y = look.x * 0.08;
      this.face.rotation.x = -look.y * 0.04;
    }
  }

  resetPose(): void {
    this.root.scale.set(1, 1, 1);
    this.root.rotation.x = 0;
    this.root.rotation.z = 0;
    this.visual.scale.set(1, 1, 1);
    this.parts.leftEye.scale.y = 1.25;
    this.parts.rightEye.scale.y = 1.25;
    this.face.position.y = this.faceBaseY;
  }

  remove(): void {
    this.root.removeFromParent();
  }

  dispose(): void {
    this.remove();
    this.parts.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.parts.ownedGeometries.length = 0;
  }
}
