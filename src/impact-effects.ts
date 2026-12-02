import * as T from 'three';
import { glowTexture } from './surfaces';

const capacity = 48;

export class ImpactEffects {
  private positions = new Float32Array(capacity * 3);
  private colors = new Float32Array(capacity * 3);
  private velocities = Array.from({ length: capacity }, () => new T.Vector3());
  private duration = new Float32Array(capacity);
  private tints = Array.from({ length: capacity }, () => new T.Color());
  private cursor = 0;
  private muzzle = new T.Sprite(new T.SpriteMaterial({
    map: glowTexture(), color: '#f4b17c', transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }));
  private flashFor = 0;
  private points: T.Points;

  constructor(scene: T.Scene) {
    const particles = new T.BufferGeometry();
    particles.setAttribute('position', new T.BufferAttribute(this.positions, 3).setUsage(T.DynamicDrawUsage));
    particles.setAttribute('color', new T.BufferAttribute(this.colors, 3).setUsage(T.DynamicDrawUsage));
    this.points = new T.Points(particles, new T.PointsMaterial({
      map: this.muzzle.material.map, size: .10, vertexColors: true,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.clear();
    scene.add(this.points, this.muzzle);
  }
  flash(position: T.Vector3) {
    this.muzzle.position.copy(position);
    this.muzzle.scale.setScalar(.36);
    this.muzzle.material.opacity = .76;
    this.muzzle.visible = true;
    this.flashFor = .06;
  }
  burst(point: T.Vector3, direction: T.Vector3, color: string, strength: number) {
    for (let j = 0; j < 7; j++) {
      const i = this.cursor++ % capacity;
      this.positions.set([point.x, point.y, point.z], i * 3);
      this.tints[i].set(color);
      this.duration[i] = .13 + Math.random() * .20;
      this.velocities[i].set(Math.random() - .5, Math.random() * .8, Math.random() - .5)
        .addScaledVector(direction, -strength).multiplyScalar(1.2 + Math.random() * 2.2);
    }
  }
  update(dt: number) {
    this.flashFor = Math.max(0, this.flashFor - dt);
    this.muzzle.visible = this.flashFor > 0;
    this.muzzle.material.opacity = Math.min(.76, this.flashFor * 17);
    let live = false;
    for (let i = 0; i < capacity; i++) {
      if (!this.duration[i]) continue;
      const t = this.duration[i] = Math.max(0, this.duration[i] - dt);
      const j = i * 3, velocity = this.velocities[i];
      this.positions[j] += velocity.x * dt;
      this.positions[j + 1] += velocity.y * dt;
      this.positions[j + 2] += velocity.z * dt;
      velocity.y -= dt * 5;
      const scale = Math.min(1, t * 5);
      this.colors[j] = this.tints[i].r * scale;
      this.colors[j + 1] = this.tints[i].g * scale;
      this.colors[j + 2] = this.tints[i].b * scale;
      live ||= t > 0;
    }
    this.points.visible = live;
    if (live) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
  }
  clear() {
    this.duration.fill(0);
    this.colors.fill(0);
    this.flashFor = 0;
    this.points.visible = this.muzzle.visible = false;
  }
}
