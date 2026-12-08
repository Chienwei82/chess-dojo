import * as THREE from 'three';

/** Disposes GPU resources once, including textures referenced by materials. */
export function disposeObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((object) => {
    if (
      object instanceof THREE.Mesh ||
      object instanceof THREE.Points ||
      object instanceof THREE.Line
    ) {
      geometries.add(object.geometry as THREE.BufferGeometry);
      const material = object.material as THREE.Material | THREE.Material[];
      const objectMaterials = Array.isArray(material) ? material : [material];
      objectMaterials.forEach((item) => materials.add(item));
    }
    if (object instanceof THREE.Sprite) materials.add(object.material);
  });

  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) textures.add(value as THREE.Texture);
    }
    material.dispose();
  }
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  root.removeFromParent();
}
