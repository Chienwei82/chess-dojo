import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Color, PieceType } from '../domain/chess';
import type { RenderQuality } from '../domain/ports/StoragePort';
import { PieceModel } from './PieceModel';
import type { PieceModelParts } from './PieceModel';
import { ToonMaterials } from './ToonMaterials';

export class PieceModelFactory {
  private readonly materials = new ToonMaterials();
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly models = new Set<PieceModel>();
  private quality: RenderQuality = 'high';
  private studyMode = false;
  private sequence = 0;

  get resourceCounts(): { geometries: number; materials: number; liveModels: number } {
    return { geometries: this.geometries.size, materials: 12, liveModels: this.models.size };
  }

  create(type: PieceType, color: Color): PieceModel {
    const root = new THREE.Group();
    const visual = new THREE.Group();
    root.add(visual);
    const part = (
      key: string,
      make: () => THREE.BufferGeometry,
      material: THREE.Material,
      position: [number, number, number] = [0, 0, 0],
      decorated = true,
    ): THREE.Mesh => {
      const geometry = this.geometry(key, make);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      visual.add(mesh);
      if (decorated) {
        const outline = new THREE.Mesh(geometry, this.materials.outline);
        outline.scale.setScalar(1.055);
        outline.castShadow = false;
        outline.receiveShadow = false;
        mesh.add(outline);
        const rim = new THREE.Mesh(geometry, this.materials.rimFor(color));
        rim.scale.setScalar(1.012);
        rim.castShadow = false;
        rim.receiveShadow = false;
        mesh.add(rim);
      }
      return mesh;
    };

    part(
      'base',
      () =>
        this.lathe([
          [0, 0],
          [0.34, 0],
          [0.4, 0.06],
          [0.38, 0.13],
          [0.29, 0.19],
          [0.25, 0.24],
          [0, 0.24],
        ]),
      this.materials.body(color),
    );

    let faceY = 0.68;
    let faceZ = 0.25;
    let faceScale = 1;
    if (type === 'p') this.buildPawn(part, color);
    if (type === 'r') this.buildRook(part, color);
    if (type === 'n') {
      this.buildKnight(part, color);
      faceY = 0.94;
      faceZ = 0.205;
      faceScale = 0.7;
    }
    if (type === 'b') this.buildBishop(part, color);
    if (type === 'q') this.buildQueen(part, color);
    if (type === 'k') this.buildKing(part, color);

    const face = new THREE.Group();
    face.position.set(type === 'n' ? 0.08 : 0, faceY, faceZ);
    face.scale.setScalar(faceScale);
    visual.add(face);
    const eyeGeometry = this.geometry('eye', () => new THREE.SphereGeometry(0.065, 10, 8));
    const leftEye = new THREE.Mesh(eyeGeometry, this.materials.eye);
    const rightEye = new THREE.Mesh(eyeGeometry, this.materials.eye);
    leftEye.position.set(-0.105, 0, 0);
    rightEye.position.set(0.105, 0, 0);
    leftEye.scale.set(0.8, 1.25, 0.45);
    rightEye.scale.copy(leftEye.scale);
    face.add(leftEye, rightEye);
    const shineGeometry = this.geometry('eye-shine', () => new THREE.SphereGeometry(0.022, 6, 4));
    for (const eye of [leftEye, rightEye]) {
      const shine = new THREE.Mesh(shineGeometry, this.materials.eyeShine);
      shine.position.set(-0.018, 0.026, 0.052);
      eye.add(shine);
    }
    const mouth = new THREE.Mesh(
      this.geometry('mouth', () => new THREE.TorusGeometry(0.05, 0.012, 4, 10, Math.PI)),
      this.materials.mouth,
    );
    mouth.position.set(0, -0.105, 0.015);
    mouth.rotation.z = Math.PI;
    face.add(mouth);
    const browGeometry = this.geometry('brow', () => new THREE.BoxGeometry(0.1, 0.018, 0.018));
    const leftBrow = new THREE.Mesh(browGeometry, this.materials.mouth);
    const rightBrow = new THREE.Mesh(browGeometry, this.materials.mouth);
    leftBrow.position.set(-0.105, 0.105, 0.01);
    rightBrow.position.set(0.105, 0.105, 0.01);
    leftBrow.visible = false;
    rightBrow.visible = false;
    face.add(leftBrow, rightBrow);

    this.addAccessory(part, type, color);
    const flattened = this.flattenVisual(visual);
    const parts: PieceModelParts = {
      root,
      visual,
      face,
      leftEye,
      rightEye,
      mouth,
      leftBrow,
      rightBrow,
      outlines: flattened.outlines,
      rims: flattened.rims,
      ownedGeometries: flattened.geometries,
      phase: (this.sequence++ * 1.618) % 3.4,
    };
    const model = new PieceModel(type, color, parts);
    model.setQuality(this.quality);
    model.setStudyMode(this.studyMode);
    model.setExpression('neutral');
    this.models.add(model);
    return model;
  }

  private buildPawn(part: PartBuilder, color: Color): void {
    part(
      'pawn-body',
      () =>
        this.lathe([
          [0, 0.2],
          [0.19, 0.23],
          [0.15, 0.48],
          [0.24, 0.53],
          [0, 0.56],
        ]),
      this.materials.body(color),
    );
    part(
      'pawn-head',
      () => new THREE.SphereGeometry(0.29, 18, 12),
      this.materials.body(color),
      [0, 0.7, 0],
    );
  }

  private buildRook(part: PartBuilder, color: Color): void {
    part(
      'rook-body',
      () =>
        this.lathe([
          [0, 0.2],
          [0.27, 0.22],
          [0.25, 0.66],
          [0.34, 0.71],
          [0.34, 0.85],
          [0, 0.85],
        ]),
      this.materials.body(color),
    );
    for (let index = 0; index < 4; index += 1) {
      const angle = (index * Math.PI) / 2 + Math.PI / 4;
      part('rook-tooth', () => new THREE.BoxGeometry(0.19, 0.2, 0.19), this.materials.body(color), [
        Math.cos(angle) * 0.23,
        0.94,
        Math.sin(angle) * 0.23,
      ]);
    }
  }

  private buildKnight(part: PartBuilder, color: Color): void {
    const shape = new THREE.Shape();
    shape.moveTo(-0.25, 0.2);
    shape.bezierCurveTo(-0.35, 0.45, -0.18, 0.65, -0.17, 0.82);
    shape.lineTo(-0.13, 1.13);
    shape.lineTo(-0.02, 1.31);
    shape.lineTo(0.08, 1.15);
    shape.bezierCurveTo(0.25, 1.18, 0.4, 1.05, 0.4, 0.91);
    shape.lineTo(0.31, 0.8);
    shape.lineTo(0.12, 0.83);
    shape.bezierCurveTo(0.03, 0.72, 0.2, 0.59, 0.14, 0.45);
    shape.lineTo(0.09, 0.3);
    shape.lineTo(0.27, 0.2);
    shape.closePath();
    part(
      'knight-extrusion',
      () => {
        const geometry = new THREE.ExtrudeGeometry(shape, {
          depth: 0.3,
          bevelEnabled: true,
          bevelSegments: 2,
          steps: 1,
          bevelSize: 0.035,
          bevelThickness: 0.035,
          curveSegments: 8,
        });
        geometry.translate(0, 0, -0.15);
        return geometry;
      },
      this.materials.body(color),
    );
    const ear = part(
      'knight-ear',
      () => new THREE.ConeGeometry(0.075, 0.24, 5),
      this.materials.body(color),
      [-0.04, 1.25, 0],
    );
    ear.rotation.z = -0.18;
    for (let index = 0; index < 4; index += 1) {
      const mane = part(
        'knight-mane',
        () => new THREE.ConeGeometry(0.075, 0.2, 4),
        this.materials.accent(color),
        [-0.19, 1.03 - index * 0.16, -0.03],
        false,
      );
      mane.rotation.z = -Math.PI / 2;
    }
  }

  private buildBishop(part: PartBuilder, color: Color): void {
    part(
      'bishop-body',
      () =>
        this.lathe([
          [0, 0.2],
          [0.25, 0.23],
          [0.14, 0.58],
          [0.24, 0.64],
          [0, 0.68],
        ]),
      this.materials.body(color),
    );
    part(
      'bishop-head',
      () => new THREE.SphereGeometry(0.29, 18, 12),
      this.materials.body(color),
      [0, 0.79, 0],
    );
    const tip = part(
      'bishop-tip',
      () => new THREE.ConeGeometry(0.13, 0.34, 12),
      this.materials.body(color),
      [0.04, 1.08, 0],
    );
    tip.rotation.z = -0.2;
    const slit = part(
      'bishop-slit',
      () => new THREE.BoxGeometry(0.055, 0.29, 0.025),
      this.materials.accent(color),
      [0.1, 0.95, 0.245],
      false,
    );
    slit.rotation.z = -0.55;
  }

  private buildQueen(part: PartBuilder, color: Color): void {
    part(
      'queen-body',
      () =>
        this.lathe([
          [0, 0.2],
          [0.28, 0.23],
          [0.16, 0.63],
          [0.29, 0.72],
          [0.24, 0.83],
          [0, 0.83],
        ]),
      this.materials.body(color),
    );
    part(
      'queen-head',
      () => new THREE.SphereGeometry(0.27, 18, 12),
      this.materials.body(color),
      [0, 0.78, 0],
    );
    part(
      'queen-crown',
      () => new THREE.CylinderGeometry(0.33, 0.25, 0.16, 10),
      this.materials.accent(color),
      [0, 1.0, 0],
    );
    for (let index = 0; index < 5; index += 1) {
      const angle = (index * Math.PI * 2) / 5;
      part(
        'queen-point',
        () => new THREE.ConeGeometry(0.075, 0.28, 6),
        this.materials.accent(color),
        [Math.cos(angle) * 0.25, 1.17, Math.sin(angle) * 0.25],
      );
      part(
        'queen-jewel',
        () => new THREE.OctahedronGeometry(0.075, 0),
        this.materials.highlight,
        [Math.cos(angle) * 0.25, 1.32, Math.sin(angle) * 0.25],
        false,
      );
    }
  }

  private buildKing(part: PartBuilder, color: Color): void {
    part(
      'king-body',
      () =>
        this.lathe([
          [0, 0.2],
          [0.29, 0.23],
          [0.17, 0.67],
          [0.27, 0.75],
          [0.23, 0.88],
          [0, 0.88],
        ]),
      this.materials.body(color),
    );
    part(
      'king-head',
      () => new THREE.SphereGeometry(0.28, 18, 12),
      this.materials.body(color),
      [0, 0.82, 0],
    );
    part(
      'king-cross-v',
      () => new THREE.BoxGeometry(0.13, 0.43, 0.13),
      this.materials.accent(color),
      [0, 1.23, 0],
    );
    part(
      'king-cross-h',
      () => new THREE.BoxGeometry(0.36, 0.13, 0.13),
      this.materials.accent(color),
      [0, 1.26, 0],
    );
  }

  private addAccessory(part: PartBuilder, type: PieceType, color: Color): void {
    if (color === 'w') {
      const cape = part(
        'team-cape',
        () => new THREE.ConeGeometry(0.31, 0.58, 5, 1, true, 0, Math.PI * 1.3),
        this.materials.accent(color),
        [0, 0.49, -0.14],
      );
      cape.rotation.x = -0.14;
      cape.rotation.y = Math.PI * 0.35;
    } else {
      part(
        'team-gem',
        () => new THREE.OctahedronGeometry(type === 'p' ? 0.09 : 0.11, 0),
        this.materials.accent(color),
        [0, type === 'n' ? 1.11 : 1.01, 0.19],
      );
    }
    const glint = part(
      'block-specular',
      () => new THREE.CircleGeometry(0.065, 5),
      this.materials.highlight,
      [-0.12, type === 'p' ? 0.79 : 0.91, 0.255],
      false,
    );
    glint.scale.set(0.65, 1.25, 1);
    glint.rotation.z = -0.35;
  }

  setQuality(quality: RenderQuality): void {
    this.quality = quality;
    this.models.forEach((model) => model.setQuality(quality));
  }

  setStudyMode(studyMode: boolean): void {
    this.studyMode = studyMode;
    this.models.forEach((model) => model.setStudyMode(studyMode));
  }

  release(model: PieceModel): void {
    model.dispose();
    this.models.delete(model);
  }

  dispose(): void {
    this.models.forEach((model) => model.dispose());
    this.models.clear();
    this.geometries.forEach((geometry) => geometry.dispose());
    this.geometries.clear();
    this.materials.dispose();
  }

  private flattenVisual(visual: THREE.Group): {
    outlines: THREE.Mesh[];
    rims: THREE.Mesh[];
    geometries: THREE.BufferGeometry[];
  } {
    const meshes = visual.children.filter(
      (child): child is THREE.Mesh => child instanceof THREE.Mesh,
    );
    const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();
    const shellSources = new Map<
      THREE.Material,
      { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]
    >();
    for (const mesh of meshes) {
      mesh.updateMatrix();
      const material = mesh.material as THREE.Material;
      const group = byMaterial.get(material) ?? [];
      group.push(mesh);
      byMaterial.set(material, group);
      for (const child of mesh.children) {
        if (!(child instanceof THREE.Mesh)) continue;
        const childMaterial = child.material as THREE.Material;
        if (
          childMaterial !== this.materials.outline &&
          childMaterial !== this.materials.whiteRim &&
          childMaterial !== this.materials.blackRim
        ) {
          continue;
        }
        const matrix = mesh.matrix
          .clone()
          .multiply(new THREE.Matrix4().makeScale(child.scale.x, child.scale.y, child.scale.z));
        const sources = shellSources.get(childMaterial) ?? [];
        sources.push({ geometry: mesh.geometry, matrix });
        shellSources.set(childMaterial, sources);
      }
    }
    visual.remove(...meshes);
    const geometries: THREE.BufferGeometry[] = [];
    for (const [material, sources] of byMaterial) {
      const merged = this.mergeGeometry(
        sources.map((source) => ({ geometry: source.geometry, matrix: source.matrix })),
      );
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = material instanceof THREE.MeshToonMaterial;
      mesh.receiveShadow = mesh.castShadow;
      visual.add(mesh);
      geometries.push(merged);
    }
    const outlines: THREE.Mesh[] = [];
    const rims: THREE.Mesh[] = [];
    for (const [material, sources] of shellSources) {
      const merged = this.mergeGeometry(sources);
      const mesh = new THREE.Mesh(merged, material);
      visual.add(mesh);
      geometries.push(merged);
      if (material === this.materials.outline) outlines.push(mesh);
      else rims.push(mesh);
    }
    return { outlines, rims, geometries };
  }

  private mergeGeometry(
    sources: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[],
  ): THREE.BufferGeometry {
    const clones = sources.map(({ geometry, matrix }) => geometry.clone().applyMatrix4(matrix));
    const prepared = clones.map((clone) => {
      if (!clone.index) return clone;
      const nonIndexed = clone.toNonIndexed();
      clone.dispose();
      return nonIndexed;
    });
    const merged = mergeGeometries(prepared, false);
    prepared.forEach((clone) => clone.dispose());
    if (!merged) throw new Error('No se pudieron fusionar las geometrías de la pieza');
    return merged;
  }

  private geometry(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
    const existing = this.geometries.get(key);
    if (existing) return existing;
    const geometry = create();
    this.geometries.set(key, geometry);
    return geometry;
  }

  private lathe(points: [number, number][]): THREE.LatheGeometry {
    return new THREE.LatheGeometry(
      points.map(([x, y]) => new THREE.Vector2(x, y)),
      20,
    );
  }
}

type PartBuilder = (
  key: string,
  make: () => THREE.BufferGeometry,
  material: THREE.Material,
  position?: [number, number, number],
  decorated?: boolean,
) => THREE.Mesh;
