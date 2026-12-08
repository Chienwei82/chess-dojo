import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Color, PieceType } from '../domain/chess';
import { PieceModelFactory } from './PieceModelFactory';

describe('ciclo de recursos de PieceModelFactory', () => {
  it('fusiona materiales sin fusionar los ojos animables', () => {
    const factory = new PieceModelFactory();
    for (const type of ['p', 'n', 'b', 'r', 'q', 'k'] as PieceType[]) {
      const model = factory.create(type, 'w');
      let meshes = 0;
      model.root.traverse((object) => {
        if (object instanceof THREE.Mesh) meshes += 1;
      });
      expect(meshes).toBeLessThan(15);
      factory.release(model);
    }
    factory.dispose();
  });

  it('libera geometrías propias y mantiene recursos estables tras 50 sustituciones', () => {
    const factory = new PieceModelFactory();
    const pieces: [PieceType, Color][] = [
      ['p', 'w'],
      ['n', 'w'],
      ['b', 'w'],
      ['r', 'w'],
      ['q', 'w'],
      ['k', 'w'],
      ['p', 'b'],
      ['n', 'b'],
      ['b', 'b'],
      ['r', 'b'],
      ['q', 'b'],
      ['k', 'b'],
    ];
    const models = pieces.map(([type, color]) => factory.create(type, color));
    const baseline = factory.resourceCounts.geometries;

    for (let index = 0; index < 50; index += 1) {
      const captured = factory.create(index % 2 === 0 ? 'p' : 'q', index % 2 === 0 ? 'b' : 'w');
      const visual = captured.root.children[0] as THREE.Group | undefined;
      const mesh = visual?.children.find(
        (child): child is THREE.Mesh => child instanceof THREE.Mesh,
      );
      const geometry: THREE.BufferGeometry | undefined = mesh?.geometry;
      if (!(geometry instanceof THREE.BufferGeometry))
        throw new Error('Falta la geometría fusionada');
      const disposed = vi.spyOn(geometry, 'dispose');
      factory.release(captured);
      expect(disposed).toHaveBeenCalled();
    }

    expect(factory.resourceCounts.geometries).toBe(baseline);
    expect(factory.resourceCounts.liveModels).toBe(models.length);
    factory.setQuality('low');
    factory.setStudyMode(true);
    factory.dispose();
    expect(factory.resourceCounts).toMatchObject({ geometries: 0, liveModels: 0 });
  });
});
