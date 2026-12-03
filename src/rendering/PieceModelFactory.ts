import * as THREE from 'three';
import type { Color, PieceType } from '../domain/chess';

export class PieceModelFactory {
  private readonly gradient: THREE.DataTexture;
  private readonly materials = new Map<Color, THREE.MeshToonMaterial>();

  constructor() {
    this.gradient = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
    this.gradient.minFilter = THREE.NearestFilter;
    this.gradient.magFilter = THREE.NearestFilter;
    this.gradient.needsUpdate = true;
    this.materials.set(
      'w',
      new THREE.MeshToonMaterial({ color: 0xf4e7ca, gradientMap: this.gradient }),
    );
    this.materials.set(
      'b',
      new THREE.MeshToonMaterial({ color: 0x263a62, gradientMap: this.gradient }),
    );
  }

  create(type: PieceType, color: Color): THREE.Group {
    const group = new THREE.Group();
    const material = this.materials.get(color)!;
    const mesh = (geometry: THREE.BufferGeometry, y: number): THREE.Mesh => {
      const part = new THREE.Mesh(geometry, material);
      part.position.y = y;
      part.castShadow = true;
      part.receiveShadow = true;
      group.add(part);
      return part;
    };

    mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.13, 20), 0.065);
    switch (type) {
      case 'p':
        mesh(new THREE.CylinderGeometry(0.15, 0.25, 0.38, 16), 0.3);
        mesh(new THREE.SphereGeometry(0.24, 16, 12), 0.65);
        break;
      case 'r':
        mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.55, 12), 0.38);
        mesh(new THREE.CylinderGeometry(0.35, 0.3, 0.2, 8), 0.73);
        for (let index = 0; index < 4; index += 1) {
          const angle = (index * Math.PI) / 2;
          const tooth = mesh(new THREE.BoxGeometry(0.16, 0.17, 0.16), 0.9);
          tooth.position.x = Math.cos(angle) * 0.22;
          tooth.position.z = Math.sin(angle) * 0.22;
        }
        break;
      case 'n': {
        const body = mesh(new THREE.ConeGeometry(0.3, 0.62, 5), 0.42);
        body.rotation.y = Math.PI;
        const head = mesh(new THREE.BoxGeometry(0.3, 0.42, 0.32), 0.78);
        head.rotation.x = -0.3;
        const muzzle = mesh(new THREE.BoxGeometry(0.25, 0.2, 0.36), 0.78);
        muzzle.position.z = 0.22;
        break;
      }
      case 'b': {
        mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.46, 16), 0.34);
        mesh(new THREE.SphereGeometry(0.27, 16, 12), 0.68);
        const tip = mesh(new THREE.ConeGeometry(0.12, 0.3, 12), 0.94);
        tip.rotation.z = 0.16;
        break;
      }
      case 'q':
        mesh(new THREE.CylinderGeometry(0.17, 0.3, 0.48, 16), 0.35);
        mesh(new THREE.CylinderGeometry(0.32, 0.2, 0.3, 10), 0.7);
        for (let index = 0; index < 5; index += 1) {
          const angle = (index * Math.PI * 2) / 5;
          const jewel = mesh(new THREE.SphereGeometry(0.09, 10, 8), 0.94);
          jewel.position.x = Math.cos(angle) * 0.25;
          jewel.position.z = Math.sin(angle) * 0.25;
        }
        break;
      case 'k':
        mesh(new THREE.CylinderGeometry(0.17, 0.3, 0.52, 16), 0.37);
        mesh(new THREE.SphereGeometry(0.23, 16, 12), 0.72);
        mesh(new THREE.BoxGeometry(0.12, 0.42, 0.12), 1.02);
        mesh(new THREE.BoxGeometry(0.34, 0.12, 0.12), 1.05);
        break;
    }
    return group;
  }

  dispose(): void {
    this.materials.forEach((material) => material.dispose());
    this.gradient.dispose();
  }
}
