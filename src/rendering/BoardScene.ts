import * as THREE from 'three';
import type { BoardRenderState } from '../domain/ports/BoardRenderer';
import type { Square } from '../domain/chess';
import { FILES } from '../domain/chess';
import { disposeObject } from './dispose';

const LIGHT_SQUARE = 0xd8c6a7;
const DARK_SQUARE = 0x56617d;

export function squarePosition(square: Square): THREE.Vector3 {
  const file = FILES.indexOf(square[0] as (typeof FILES)[number]);
  return new THREE.Vector3(file - 3.5, 0, 4.5 - Number(square[1]));
}

export class BoardScene {
  readonly group = new THREE.Group();
  readonly highlights = new THREE.Group();
  private readonly tiles = new Map<
    Square,
    THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>
  >();
  private readonly markers: THREE.Group[] = [];

  constructor() {
    const gradient = new THREE.DataTexture(
      new Uint8Array([100, 165, 220, 255]),
      4,
      1,
      THREE.RedFormat,
    );
    gradient.minFilter = THREE.NearestFilter;
    gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
    const toon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap: gradient });
    const foundation = new THREE.Mesh(
      new THREE.CylinderGeometry(5.1, 4.55, 0.42, 8),
      toon(0x3c405e),
    );
    foundation.position.y = -0.34;
    foundation.rotation.y = Math.PI / 8;
    foundation.receiveShadow = true;
    this.group.add(foundation);
    const underside = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 1.2, 2.1, 8), toon(0x343650));
    underside.position.y = -1.55;
    underside.rotation.y = Math.PI / 8;
    this.group.add(underside);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(4.65, 0.055, 5, 8), toon(0xd89c79));
    trim.rotation.x = Math.PI / 2;
    trim.rotation.z = Math.PI / 8;
    trim.position.y = -0.13;
    this.group.add(trim);

    for (const file of FILES) {
      for (let rank = 1; rank <= 8; rank += 1) {
        const square = `${file}${rank}` as Square;
        const fileIndex = FILES.indexOf(file);
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(1, 0.16, 1),
          toon((fileIndex + rank) % 2 === 0 ? DARK_SQUARE : LIGHT_SQUARE),
        );
        tile.position.copy(squarePosition(square));
        tile.position.y = -0.08;
        tile.receiveShadow = true;
        tile.userData.square = square;
        this.tiles.set(square, tile);
        this.group.add(tile);
      }
    }
    this.addCoordinates();
    this.createMarkerPool();
    this.group.add(this.highlights);
  }

  update(state: BoardRenderState): void {
    const selected = state.selectedSquare;
    const lastFrom = state.game.lastMove?.from;
    const lastTo = state.game.lastMove?.to;
    for (const [square, tile] of this.tiles) {
      const file = FILES.indexOf(square[0] as (typeof FILES)[number]);
      let color = (file + Number(square[1])) % 2 === 0 ? DARK_SQUARE : LIGHT_SQUARE;
      if (square === lastFrom || square === lastTo) color = 0xc69a70;
      if (square === selected) color = 0x62b89f;
      if (square === state.game.checkedKing) color = 0xcf6579;
      tile.material.color.setHex(color);
    }
    this.markers.forEach((marker) => (marker.visible = false));
    state.legalMoves.slice(0, this.markers.length).forEach((move, index) => {
      const marker = this.markers[index]!;
      const capture = move.san.includes('x');
      marker.visible = true;
      marker.position.copy(squarePosition(move.to));
      marker.position.y = 0.035;
      marker.userData.square = move.to;
      marker.children.forEach(
        (child) => (child.visible = child.name === (capture ? 'ring' : 'dot')),
      );
    });
  }

  dispose(): void {
    disposeObject(this.group);
    this.tiles.clear();
  }

  private addCoordinates(): void {
    FILES.forEach((file, index) => {
      const label = this.createLabel(file);
      label.position.set(index - 3.5, 0.09, 4.3);
      this.group.add(label);
      const opposite = this.createLabel(file);
      opposite.position.set(index - 3.5, 0.09, -4.3);
      this.group.add(opposite);
    });
    for (let rank = 1; rank <= 8; rank += 1) {
      const label = this.createLabel(String(rank));
      label.position.set(-4.3, 0.09, 4.5 - rank);
      this.group.add(label);
      const opposite = this.createLabel(String(rank));
      opposite.position.set(4.3, 0.09, 4.5 - rank);
      this.group.add(opposite);
    }
  }

  private createLabel(text: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff0cf';
    context.font = 'bold 42px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 32, 32);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    sprite.scale.set(0.34, 0.34, 0.34);
    return sprite;
  }

  private createMarkerPool(): void {
    const dotGeometry = new THREE.CircleGeometry(0.12, 20);
    const ringGeometry = new THREE.RingGeometry(0.31, 0.42, 24);
    const dotMaterial = new THREE.MeshBasicMaterial({
      color: 0x77e0b5,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMaterial = dotMaterial.clone();
    ringMaterial.color.setHex(0xffc078);
    for (let index = 0; index < 32; index += 1) {
      const marker = new THREE.Group();
      const dot = new THREE.Mesh(dotGeometry, dotMaterial);
      dot.name = 'dot';
      dot.rotation.x = -Math.PI / 2;
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.name = 'ring';
      ring.rotation.x = -Math.PI / 2;
      marker.add(dot, ring);
      marker.visible = false;
      this.markers.push(marker);
      this.highlights.add(marker);
    }
  }
}
