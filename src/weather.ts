import * as T from 'three';

const drops = 720;

export class Weather {
  private rain: T.LineSegments<T.BufferGeometry, T.ShaderMaterial>;

  constructor(scene: T.Scene) {
    const seeds = new Float32Array(drops * 2 * 3);
    const ends = new Float32Array(drops * 2);
    const random = (n: number) => T.MathUtils.euclideanModulo(Math.sin(n * 127.1 + 83) * 43758.5453, 1);
    for (let i = 0; i < drops; i++) {
      const seed = [random(i * 3), random(i * 3 + 1), random(i * 3 + 2)];
      seeds.set(seed, i * 6);
      seeds.set(seed, i * 6 + 3);
      ends[i * 2 + 1] = 1;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(seeds, 3));
    geometry.setAttribute('end', new T.BufferAttribute(ends, 1));
    const material = new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, storm: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float time;
        uniform float storm;
        attribute float end;
        varying float fade;
        void main() {
          vec3 volume = vec3(30., 11., 30.);
          vec3 breeze = vec3(3.1, -11.5, 1.9) * (1. + storm * .48);
          vec3 area = vec3(cameraPosition.x, 1.9 + max(0., cameraPosition.y - 2.), cameraPosition.z);
          vec3 start = area + mod(position * volume + time * breeze - area + volume * .5, volume) - volume * .5;
          vec3 point = start - normalize(breeze) * end * (.22 + position.z * .25 + storm * .14);
          float distanceToCamera = length(start - cameraPosition);
          fade = smoothstep(1.0, 4.0, distanceToCamera) * (1.0 - smoothstep(10.0, 21.0, distanceToCamera));
          fade *= smoothstep(-.15, .7, start.y) * (1.0 - end * .84);
          gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
        }`,
      fragmentShader: `
        uniform float storm;
        varying float fade;
        void main() {
          gl_FragColor = vec4(.61, .77, .83, fade * (.26 + storm * .36));
        }`,
    });
    this.rain = new T.LineSegments(geometry, material);
    this.rain.visible = false;
    this.rain.frustumCulled = false;
    scene.add(this.rain);
  }

  update(time: number, tier: number, quality: string, sheltered: boolean) {
    this.rain.visible = !sheltered && quality !== 'Low';
    this.rain.geometry.setDrawRange(0, (quality === 'High' ? drops : 450) * 2);
    this.rain.material.uniforms.time.value = time;
    this.rain.material.uniforms.storm.value = tier * .18;
  }
}
