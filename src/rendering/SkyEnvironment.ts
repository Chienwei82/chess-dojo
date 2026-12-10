import * as THREE from 'three';
import type { QualityProfile } from '../domain/visualSettings';
import { disposeObject } from './dispose';

export class SkyEnvironment {
  readonly group = new THREE.Group();
  private readonly petals: THREE.InstancedMesh;
  private readonly petalSeeds: Float32Array;
  private readonly dummy = new THREE.Object3D();
  private readonly background: THREE.CanvasTexture;
  private petalCount = 0;

  constructor(private readonly scene: THREE.Scene) {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 512;
    const context = canvas.getContext('2d')!;
    const gradient = context.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, '#344a74');
    gradient.addColorStop(0.42, '#a9708b');
    gradient.addColorStop(0.72, '#eb9f83');
    gradient.addColorStop(1, '#f7cf9d');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 512);
    this.background = new THREE.CanvasTexture(canvas);
    this.background.colorSpace = THREE.SRGBColorSpace;
    scene.background = this.background;
    scene.fog = new THREE.Fog(0xb37f8f, 19, 38);

    const sun = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.glowTexture(), transparent: true, depthWrite: false }),
    );
    sun.position.set(-9, 6, -14);
    sun.scale.set(5, 5, 1);
    this.group.add(sun);

    const rockMaterial = new THREE.MeshToonMaterial({ color: 0x4c4c6b });
    for (let index = 0; index < 7; index += 1) {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.35 + (index % 3) * 0.15, 0),
        rockMaterial,
      );
      const angle = index * 2.4;
      rock.position.set(
        Math.cos(angle) * (6 + index * 0.3),
        -2.4 - (index % 2),
        Math.sin(angle) * 6,
      );
      rock.rotation.set(angle, angle * 0.5, 0);
      this.group.add(rock);
    }

    this.petalSeeds = new Float32Array(36 * 5);
    for (let index = 0; index < this.petalSeeds.length; index += 1) {
      this.petalSeeds[index] = (((Math.sin(index * 91.73) * 43_758.5453) % 1) + 1) % 1;
    }
    this.petals = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.12, 0.065),
      new THREE.MeshBasicMaterial({
        color: 0xffc0cb,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
      36,
    );
    this.petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.petals.frustumCulled = false;
    this.group.add(this.petals);
    scene.add(this.group);
  }

  configure(profile: QualityProfile, studyMode: boolean): void {
    this.petalCount = studyMode ? 0 : profile.petals;
    this.petals.count = this.petalCount;
    this.petals.visible = this.petalCount > 0;
    this.update(0);
  }

  update(timeSeconds: number): void {
    if (!this.petals.visible) return;
    for (let index = 0; index < this.petalCount; index += 1) {
      const offset = index * 5;
      const x = (this.petalSeeds[offset]! - 0.5) * 15;
      const seedY = this.petalSeeds[offset + 1]!;
      const z = (this.petalSeeds[offset + 2]! - 0.5) * 14;
      const speed = 0.35 + this.petalSeeds[offset + 3]! * 0.35;
      const y = ((((seedY * 10 - timeSeconds * speed) % 10) + 10) % 10) - 2;
      this.dummy.position.set(x + Math.sin(timeSeconds + index) * 0.5, y, z);
      this.dummy.rotation.set(timeSeconds * 0.7 + index, index * 0.8, timeSeconds + index);
      this.dummy.scale.setScalar(0.7 + this.petalSeeds[offset + 4]! * 0.8);
      this.dummy.updateMatrix();
      this.petals.setMatrixAt(index, this.dummy.matrix);
    }
    this.petals.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    disposeObject(this.group);
    this.background.dispose();
    this.scene.background = null;
    this.scene.fog = null;
  }

  private glowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d')!;
    const gradient = context.createRadialGradient(64, 64, 8, 64, 64, 64);
    gradient.addColorStop(0, '#fff8d9');
    gradient.addColorStop(0.35, '#ffd8a0');
    gradient.addColorStop(1, '#ffb47900');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
}
