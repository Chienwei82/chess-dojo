import * as THREE from 'three';
import type { Color } from '../domain/chess';

export class ToonMaterials {
  readonly gradient: THREE.DataTexture;
  readonly white: THREE.MeshToonMaterial;
  readonly black: THREE.MeshToonMaterial;
  readonly whiteAccent: THREE.MeshToonMaterial;
  readonly blackAccent: THREE.MeshToonMaterial;
  readonly outline = new THREE.MeshBasicMaterial({ color: 0x191b31, side: THREE.BackSide });
  readonly eye = new THREE.MeshBasicMaterial({ color: 0x172038 });
  readonly eyeShine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  readonly mouth = new THREE.MeshBasicMaterial({ color: 0x492b43 });
  readonly blush = new THREE.MeshBasicMaterial({ color: 0xf39aa8 });
  readonly highlight = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
  readonly whiteRim: THREE.ShaderMaterial;
  readonly blackRim: THREE.ShaderMaterial;

  constructor() {
    this.gradient = new THREE.DataTexture(
      new Uint8Array([72, 142, 214, 255]),
      4,
      1,
      THREE.RedFormat,
    );
    this.gradient.minFilter = THREE.NearestFilter;
    this.gradient.magFilter = THREE.NearestFilter;
    this.gradient.generateMipmaps = false;
    this.gradient.needsUpdate = true;
    this.white = this.toon(0xead9b8);
    this.black = this.toon(0x1e2f50);
    this.whiteAccent = this.toon(0xf09b9f, 0x5a171c);
    this.blackAccent = this.toon(0x9b91f5, 0x292058);
    this.whiteRim = this.rim(0xffd2ad);
    this.blackRim = this.rim(0x8fb8ff);
  }

  body(color: Color): THREE.MeshToonMaterial {
    return color === 'w' ? this.white : this.black;
  }

  accent(color: Color): THREE.MeshToonMaterial {
    return color === 'w' ? this.whiteAccent : this.blackAccent;
  }

  rimFor(color: Color): THREE.ShaderMaterial {
    return color === 'w' ? this.whiteRim : this.blackRim;
  }

  dispose(): void {
    const materials: THREE.Material[] = [
      this.white,
      this.black,
      this.whiteAccent,
      this.blackAccent,
      this.outline,
      this.eye,
      this.eyeShine,
      this.mouth,
      this.blush,
      this.highlight,
      this.whiteRim,
      this.blackRim,
    ];
    materials.forEach((material) => material.dispose());
    this.gradient.dispose();
  }

  private toon(color: number, emissive = 0x000000): THREE.MeshToonMaterial {
    return new THREE.MeshToonMaterial({
      color,
      emissive,
      emissiveIntensity: 0.22,
      gradientMap: this.gradient,
    });
  }

  private rim(color: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(color) } },
      vertexShader: `
        varying float rimAmount;
        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vec3 viewNormal = normalize(normalMatrix * normal);
          vec3 viewDirection = normalize(-viewPosition.xyz);
          rimAmount = pow(1.0 - max(dot(viewNormal, viewDirection), 0.0), 3.0);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 tint;
        varying float rimAmount;
        void main() {
          float blockRim = step(0.72, rimAmount) * 0.42;
          gl_FragColor = vec4(tint, blockRim);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }
}
