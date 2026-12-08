import * as THREE from 'three';

export class ImpactEffects {
  readonly group = new THREE.Group();
  private readonly stars: THREE.Mesh[] = [];
  private readonly lines: THREE.Mesh[] = [];
  private readonly flash: THREE.Mesh;
  private active = false;

  constructor() {
    const starShape = new THREE.Shape();
    for (let index = 0; index < 10; index += 1) {
      const angle = (index * Math.PI) / 5 - Math.PI / 2;
      const radius = index % 2 === 0 ? 0.11 : 0.045;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (index === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();
    const starGeometry = new THREE.ShapeGeometry(starShape);
    const starMaterial = new THREE.MeshBasicMaterial({
      color: 0xffdc78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let index = 0; index < 9; index += 1) {
      const star = new THREE.Mesh(starGeometry, starMaterial);
      star.visible = false;
      this.stars.push(star);
      this.group.add(star);
    }
    const lineGeometry = new THREE.BoxGeometry(0.025, 0.34, 0.025);
    const lineMaterial = new THREE.MeshBasicMaterial({ color: 0xfff0c2 });
    for (let index = 0; index < 8; index += 1) {
      const line = new THREE.Mesh(lineGeometry, lineMaterial);
      line.visible = false;
      this.lines.push(line);
      this.group.add(line);
    }
    this.flash = new THREE.Mesh(
      new THREE.RingGeometry(0.12, 0.3, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.flash.visible = false;
    this.group.add(this.flash);
  }

  update(origin: THREE.Vector3, progress: number, camera: THREE.Camera): void {
    this.active = progress > 0 && progress < 1;
    this.group.visible = this.active;
    if (!this.active) return;
    const spread = Math.sin(progress * Math.PI);
    this.flash.visible = progress < 0.35;
    this.flash.position.copy(origin).add(new THREE.Vector3(0, 0.65, 0));
    this.flash.scale.setScalar(0.7 + progress * 5);
    this.flash.quaternion.copy(camera.quaternion);
    (this.flash.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - progress / 0.35);

    this.stars.forEach((star, index) => {
      const angle = (index / this.stars.length) * Math.PI * 2;
      star.visible = progress > 0.12;
      star.position.set(
        origin.x + Math.cos(angle) * spread * (0.55 + (index % 3) * 0.15),
        origin.y + 0.55 + progress * 0.8 + Math.sin(angle * 2) * 0.18,
        origin.z + Math.sin(angle) * spread * 0.65,
      );
      star.rotation.z = angle + progress * 4;
      star.scale.setScalar(1 - progress * 0.55);
      star.quaternion.copy(camera.quaternion);
    });
    this.lines.forEach((line, index) => {
      const angle = (index / this.lines.length) * Math.PI * 2;
      line.visible = progress < 0.3;
      line.position.set(
        origin.x + Math.cos(angle) * 0.48,
        origin.y + 0.65 + Math.sin(angle) * 0.48,
        origin.z + 0.1,
      );
      line.rotation.z = -angle;
      line.scale.y = 1 + spread;
    });
  }

  hide(): void {
    this.active = false;
    this.group.visible = false;
  }
}
