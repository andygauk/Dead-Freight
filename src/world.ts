import { surveyPlate } from './optics';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heights, type Deck } from './data';
import { containerPaint, glowTexture, nightSky } from './surfaces';
import { Weather } from './weather';

export type Solid = { x: number; z: number; w: number; l: number; deck: Deck; y: number; h: number; active: boolean };
export type Door = { group: T.Group; solid: Solid; open: boolean; base: number };
export type Position = { x: number; z: number };
type Fixture = { position: T.Vector3; color: T.Color; intensity: number; alarm: boolean; glow: T.Sprite; score: number };
export const bounds = { minX: -12.5, maxX: 12.5, minZ: -61, maxZ: 37.5 };
const mats = new Map<string, T.MeshStandardMaterial>();
export function material(color: string, glow = 0) {
  const key = color + glow;
  if (!mats.has(key)) mats.set(key, new T.MeshStandardMaterial({
    color, roughness: .75, metalness: .25, emissive: glow ? color : '#000000', emissiveIntensity: glow,
  }));
  return mats.get(key)!;
}
const colors = {
  steel: '#344752', edge: '#657783', panel: '#273641', rail: '#788487',
  dark: '#14242e', black: '#101820', white: '#899398', amber: '#e89748',
  red: '#d84033', cyan: '#91dbdd', yellow: '#b89451',
};
const meshBox = new T.BoxGeometry();
export function mesh(w: number, h: number, l: number, color: string, x = 0, y = 0, z = 0, glow = 0) {
  const object = new T.Mesh(meshBox, material(color, glow));
  object.scale.set(w, h, l);
  object.position.set(x, y, z);
  return object;
}
function deckFinish() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#70858b';
  context.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 15000; i++) {
    const x = Math.random() * 256, y = Math.random() * 256;
    context.fillStyle = i % 2 ? '#3349552b' : '#d2dad42c';
    context.fillRect(x, y, 1 + Math.random() * 3, .45 + Math.random());
  }
  for (let j = 4; j < 255; j += 13) {
    for (let i = 4; i < 255; i += 13) {
      const x = i + (Math.floor(j / 13) % 2 ? 4 : 0);
      context.fillStyle = '#38464f55';
      context.fillRect(x, j, 4, 2);
      context.fillStyle = '#c0c8bf55';
      context.fillRect(x, j - 1, 3, 1);
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  return new T.MeshStandardMaterial({ color: '#788f99', metalness: .26, roughness: .35, map: texture, bumpMap: texture, bumpScale: .009 });
}
export const ramps = [
  { x: -10.65, w: 2.55, low: 23.2, high: 32, end: 1 as const },
  { x: 9.95, w: 2.7, low: 9.6, high: 22.6, end: 2 as const },
];

export class World {
  scene = new T.Scene();
  solids: Solid[] = [];
  private floors: Solid[] = [];
  doors = new Map<string, Door>();
  private batches = new Map<T.Material, T.BufferGeometry[]>();
  private decking = deckFinish();
  private bulkhead = new T.MeshStandardMaterial({
    color: '#617077', map: containerPaint(), roughness: .59, metalness: .31,
  });
  private sea: T.ShaderMaterial;
  private sweep: { light: T.SpotLight; beam: T.Mesh; phase: number }[] = [];
  private weather = new Weather(this.scene);
  private fans: T.Group[] = [];
  private antenna = new T.Group();
  private beacon = new T.Group();
  private alarmWash = 0;
  private trimLight = new T.DirectionalLight('#a3c2d1', .47);
  private fixtures: Fixture[] = [];
  private lamps = Array.from({ length: 5 }, () => new T.PointLight('#ffffff', 0, 12, 2));
  private glow = glowTexture();
  private containerMap = containerPaint();
  private containerSkins = new Map<string, T.MeshStandardMaterial>();
  private beamAxis = new T.Vector3(0, -1, 0);
  private beamDirection = new T.Vector3();
  sunlight: T.DirectionalLight;
  constructor() {
    this.scene.background = nightSky();
    this.scene.backgroundIntensity = .88;
    this.scene.fog = new T.FogExp2('#1b313e', .018);
    this.scene.add(new T.HemisphereLight('#acd6ed', '#506071', 1.87));
    this.sunlight = new T.DirectionalLight('#b8dbff', 1.72);
    this.sunlight.position.set(-22, 36, -25);
    this.trimLight.position.set(14, 7, 43);
    this.scene.add(this.trimLight, this.trimLight.target);
    this.sunlight.target.position.set(0, 0, -12);
    const shadow = this.sunlight.shadow.camera;
    shadow.left = shadow.bottom = -33;
    shadow.right = shadow.top = 33;
    shadow.far = 105;
    this.sunlight.shadow.bias = -.0004;
    this.sunlight.shadow.normalBias = .06;
    this.sunlight.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.sunlight, this.sunlight.target, ...this.lamps);
    this.sea = new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, storm: { value: 0 } },
      vertexShader: `uniform float time;
      varying vec3 vPos;
      void main() {
        vec3 p=position;
        p.z += sin(p.x*.26+p.y*.14+time*1.1)*.36+sin(p.y*.63-p.x*.16-time)*.2;
        vPos=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
      }`,
      fragmentShader: `uniform float time;
      uniform float storm;
      varying vec3 vPos;
      void main() {
        vec2 p=vPos.xz;
        vec3 viewDirection=normalize(cameraPosition-vPos);
        float swellA=p.x*.29+p.y*.16+time*1.3;
        float swellB=p.y*.57-p.x*.18-time*.86;
        float ripple=p.x*1.7+p.y*.67-time*1.68;
        vec3 normal=normalize(vec3(-cos(swellA)*.14+cos(swellB)*.09-sin(ripple)*.095,1.0,-cos(swellA)*.09-cos(swellB)*.21-sin(ripple)*.055));
        vec3 moon=normalize(vec3(-.56,.24,-.76));
        float glint=pow(max(0.,dot(reflect(-moon,normal),viewDirection)),27.);
        float fresnel=pow(1.-max(0.,dot(normal,viewDirection)),4.);
        float foam=smoothstep(1.1,1.7,sin(swellA)*.66+sin(swellB)*.83+sin(ripple)*.29);
        float abaft=max(0.,p.y-34.);
        float trail=abs(abs(p.x)-(10.9+abaft*.16));
        float spreading=(1.-smoothstep(.8,5.8+abaft*.06,trail))*exp(-abaft*.014)*smoothstep(1.,8.,abaft);
        float wake=max(spreading,(1.-smoothstep(13.,19.,abs(p.x)))*smoothstep(-60.,-48.,p.y)*.36);
        float foamLine=smoothstep(.22,.82,sin(p.y*1.4+sin(p.x*.84)*1.2-time*3.0));
        float drift=foamLine*spreading*.32;
        vec3 col=mix(vec3(.024,.077,.099),vec3(.071,.158,.195),fresnel*.67+.12);
        col+=vec3(.20,.29,.34)*glint*.7+vec3(.19,.34,.36)*(foam*(.09+wake*.70+storm*.17)+drift);
        col+=vec3(.024,.031,.032)*storm;
        float haze=1.-exp(-length(cameraPosition-vPos)*.008);
        gl_FragColor=vec4(mix(col,vec3(.088,.143,.194),haze),1.);
      }`,
    });
    const sea = new T.Mesh(new T.PlaneGeometry(1000, 1000, 64, 64), this.sea);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -7.4;
    this.scene.add(sea);
    const moon = new T.Mesh(new T.SphereGeometry(7, 24, 16), new T.MeshBasicMaterial({ color: '#c6dce0', fog: false }));
    moon.position.set(-180, 69, -225);
    const halo = new T.Sprite(new T.SpriteMaterial({ map: this.glow, color: '#94bac8', transparent: true,
      opacity: .48, depthWrite: false, fog: false, blending: T.AdditiveBlending }));
    halo.position.copy(moon.position);
    halo.scale.setScalar(63);
    this.scene.add(moon, halo);
    const random = (i: number) => (Math.sin(i * 912.31 + 19) * 43758.5453 % 1 + 1) % 1;
    const stars = new Float32Array(900);
    for (let i = 0; i < 300; i++) {
      const angle = random(i) * Math.PI * 2, lift = .07 + random(i + 330) * 1.13;
      stars.set([Math.cos(angle) * Math.cos(lift) * 370, Math.sin(lift) * 370, Math.sin(angle) * Math.cos(lift) * 370], i * 3);
    }
    const skyGeometry = new T.BufferGeometry();
    skyGeometry.setAttribute('position', new T.BufferAttribute(stars, 3));
    this.scene.add(new T.Points(skyGeometry, new T.PointsMaterial({ color: '#8aafce', size: .43, fog: false, transparent: true, opacity: .38, sizeAttenuation: true })));
    this.hull();
    this.superstructure();
    this.crewDeck();
    this.bridge();
    this.cargo();
    this.shipDetail();
    this.stair(0);
    this.stair(1);
    this.searchlight(-8, 6.8, 6, .4);
    this.searchlight(10, 13.5, -27, 2.6);
    this.finishScenery();
  }
  private finishScenery() {
    const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75, metalness: .25, emissiveIntensity: 0 });
    const sections = new Map<number, T.BufferGeometry[]>();
    const center = new T.Vector3();
    const merge = (mat: T.Material, geometries: T.BufferGeometry[]) => {
      const combined = mergeGeometries(geometries);
      if (combined) {
        const model = new T.Mesh(combined, mat);
        model.receiveShadow = true;
        model.castShadow = (mat as T.MeshStandardMaterial).emissiveIntensity === 0;
        this.scene.add(model);
      }
      for (const geometry of geometries) geometry.dispose();
    };
    // Plain steel shares one finish. Split by ship section for frustum culling.
    for (const [mat, geometries] of this.batches) {
      const finish = mat as T.MeshStandardMaterial;
      if (finish.map || finish.emissiveIntensity !== 0) {
        merge(mat, geometries);
        continue;
      }
      for (const geometry of geometries) {
        geometry.computeBoundingBox();
        geometry.boundingBox!.getCenter(center);
        const section = Math.floor(center.z / 16) * 3 + (center.y < -1.3 ? 0 : center.y > 4.9 ? 2 : 1);
        const count = geometry.attributes.position.count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) finish.color.toArray(colors, i * 3);
        geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
        const batch = sections.get(section) ?? [];
        batch.push(geometry);
        sections.set(section, batch);
      }
    }
    for (const geometries of sections.values()) merge(paint, geometries);
    this.batches.clear();
  }
  box(x: number, y: number, z: number, w: number, h: number, l: number, tint: string, glow = 0, rotation = 0, surface?: T.Material) {
    const mat = surface ?? material(tint, glow);
    const g = meshBox.clone().scale(w, h, l).rotateY(rotation).translate(x, y, z);
    const batch = this.batches.get(mat) ?? [];
    batch.push(g);
    this.batches.set(mat, batch);
  }
  cylinder(x: number, y: number, z: number, radius: number, h: number, color: string, horizontal = false) {
    const mat = material(color);
    const g = new T.CylinderGeometry(radius, radius, h, 12);
    if (horizontal) g.rotateZ(Math.PI / 2);
    g.translate(x, y, z);
    const batch = this.batches.get(mat) ?? [];
    batch.push(g);
    this.batches.set(mat, batch);
  }
  barrier(x: number, z: number, w: number, l: number, deck: Deck, h = 2.8, color = colors.panel, y = heights[deck] + h * .5) {
    this.box(x, y, z, w, h, l, color);
    this.solids.push({ x, z, w, l, deck, y, h, active: true });
  }
  deckLight(x: number, y: number, z: number, hue = colors.amber, strength = 13, alarm = false) {
    this.box(x, y, z, .44, .13, .2, hue, 2.8);
    const position = new T.Vector3(x, y - .16, z);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: this.glow, color: hue, transparent: true,
      opacity: .5, depthWrite: false, blending: T.AdditiveBlending }));
    glow.position.copy(position);
    glow.scale.setScalar(alarm ? 2.65 : 1.9);
    this.fixtures.push({ position, color: new T.Color(hue), intensity: strength, alarm, glow, score: 0 });
    this.scene.add(glow);
  }
  rail(x: number, y: number, z: number, length: number, alongZ = true) {
    for (const level of [.48, 1.04]) this.box(x, y + level, z, alongZ ? .06 : length, .064, alongZ ? length : .06, colors.rail);
    const count = Math.max(1, Math.ceil(length / 2.15));
    for (let i = 0; i <= count; i++) {
      const offset = (i / count - .5) * length;
      this.box(x + (alongZ ? 0 : offset), y + .54, z + (alongZ ? offset : 0), .075, 1.08, .075, colors.edge);
    }
  }
  floor(x: number, z: number, w: number, l: number) {
    const geometry = meshBox.clone().scale(w, .36, l).translate(x, -.19, z);
    const positions = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, positions.getX(i) / 3.7, positions.getZ(i) / 3.7);
    this.floors.push({ x, z, w, l, deck: 0, y: -.19, h: .36, active: true });
    const batch = this.batches.get(this.decking) ?? [];
    batch.push(geometry);
    this.batches.set(this.decking, batch);
  }
  hull() {
    this.box(0, -6.76, -11.7, 26.7, 2.7, 100.5, '#293b48');
    this.box(0, -7.7, -11.2, 26.25, 1.2, 101, '#5d2d2c');
    this.floor(0, -19.6, 26, 85.6);
    this.floor(-12.46, 27.6, 1.12, 8.8);
    this.floor(1.82, 27.6, 22.36, 8.8);
    this.floor(0, 35.3, 26, 6.6);
    for (const x of [-12.92, 12.92]) {
      this.box(x, -2.3, -12, .24, 4.5, 101, '#2a3c47');
      this.box(x, .025, -12, .24, .17, 101, '#728087');
      this.rail(x, .04, -12, 100.6);
      for (let z = -58; z < 39; z += 5.7) {
        this.box(x * .976, .036, z, .23, .038, 2.7, '#b09c70');
        this.box(x, -2.83, z, .38, .15, 3.2, '#425561');
      }
    }
    for (const z of [-62, 38]) {
      this.box(0, -2.7, z, 26, 5.4, .22, colors.panel);
      this.rail(0, .015, z, 25.8, false);
    }
    for (let z = -61; z < 38; z += 2.6) this.box(.1, .003, z, 17.2, .008, .032, '#51636a');
    const circleMat = material('#a9a175');
    const ring = new T.Mesh(new T.RingGeometry(3.68, 3.77, 48), circleMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, .019, 32.7);
    this.scene.add(ring);
    for (const x of [-.68, .68]) this.box(x, .026, 32.7, .20, .028, 2.3, '#b8ae81');
    this.box(0, .026, 32.7, 1.5, .028, .20, '#b8ae81');
    for (const x of [-6.8, 6.8]) {
      this.barrier(x, 34, 1.2, 1.05, 0, .82, '#364650');
      this.cylinder(x, .55, 34, .54, .42, '#62696e');
      this.deckLight(x, .53, 36, '#59b8c3', 5);
    }
    for (const z of [-59, -55, 25]) {
      this.deckLight(-12, 1.1, z, '#c45a45', 9);
      this.deckLight(12, 1.1, z, '#499889', 10);
    }
  }
  superstructure() {
    this.barrier(0, 13.55, 16, 18.1, 0, 4.88, '#51636c');
    this.box(0, 4.94, 13.55, 16.45, .22, 18.45, '#304650');
    this.box(0, 3.64, 22.66, 16.28, .21, .31, '#8b8d76');
    for (let x = -6; x <= 6; x += 4) {
      this.box(x, 1.86, 22.616, 3.98, 3.48, .035, '#596b70', 0, 0, this.bulkhead);
      this.box(x, .19, 22.661, 3.98, .21, .075, '#34474d');
    }
    for (const z of [22.86, 23.01]) this.cylinder(0, 4.45, z, .036, 15.5, '#6f7873', true);
    for (let x = -7; x <= 7; x += 2) {
      this.box(x, 1.64, 22.67, .11, 3.25, .24, colors.edge);
      this.box(x, 2.51, 22.81, .85, .52, .084, '#202f3d');
    }
    for (const x of [-8.12, 8.12]) {
      this.box(x, 2.96, 13.5, .13, .13, 18.2, '#a09775');
      for (let z = 6; z < 22; z += 2.6) this.box(x, 1.55, z, .12, 3.1, .12, colors.edge);
    }
    this.sign('MV  BLACKWATER', 0, 3.19, 22.82, 6.3, .59);
    this.sign('CREW ACCESS', -10.6, 2.02, 29.7, 2.24, .34);
    this.sign('BRIDGE ACCESS', 9.9, 2.27, 22.9, 2.24, .34);
    this.door('crewAccess', -10.65, 30.5, 2.63, 0, 2.44);
    this.door('bridgeAccess', 9.95, 22.35, 2.73, 0, 2.64);
    this.deckLight(0, 4.15, 23.08, '#ecd2ab', 26);
    this.deckLight(-8.26, 2.8, 21.9, '#f2a355', 15);
    this.deckLight(8.4, 2.85, 22, '#c2e4e5', 17);
    this.deckLight(-7.7, 4.08, 22.9, '#eb4931', 20, true);
    this.deckLight(7.7, 4.08, 22.9, '#eb4931', 20, true);
    for (const [x, z, tint] of [[-4.3, 27.8, '#525b57'], [5.5, 28, '#40545b']] as const) {
      this.barrier(x, z, 2.4, 1.05, 0, 1.06, tint);
      this.box(x, 1.04, z, 2.47, .075, 1.11, '#647676');
      for (const dx of [-1, -.72, .72, 1]) this.box(x + dx, .54, z, .066, 1.02, 1.10, '#5e7073');
      this.box(x, .44, z + .56, 1.1, .22, .06, '#2b414c');
      for (const dx of [-.28, .28]) this.box(x + dx, .52, z + .57, .17, .056, .045, '#9aa8a2');
    }
    for (const x of [-7.57, 7.57]) {
      for (let z = 24; z < 38; z += 1.25) this.box(x, .002, z, .12, .009, .70, '#ac9e72');
      this.box(x, 3.75, 22.88, .14, .145, .24, '#929b95');
      this.cylinder(x, 2.1, 22.82, .102, 3.15, '#747f7c');
    }
    for (const x of [-5.7, 5.6]) {
      this.cylinder(x, 6.36, 18.2, .47, 2.59, '#263d49');
      this.cylinder(x, 7.57, 18.2, .57, .19, '#65737a');
      this.cylinder(x, 5.40, 18.2, .57, .24, '#4a5f69');
    }
    this.box(0, 4.4, 22.79, 12.7, .11, .14, '#70858a');
    for (const x of [-6.3, -4.2, 4.2, 6.3]) {
      this.box(x, 1.1, 22.85, 1.13, 1.64, .13, '#44565c');
      this.box(x, .41, 22.96, .66, .12, .12, '#819194');
    }
  }
  stair(index: number) {
    const r = ramps[index], end = heights[r.end];
    const depth = r.high - r.low;
    const count = 23;
    for (let i = 0; i < count; i++) {
      const z = r.high - ((i + .5) / count) * depth;
      const y = end * (i + .5) / count;
      this.box(r.x, y - .105, z, r.w, .2, depth / count + .038, colors.steel);
      this.box(r.x, y + .002, z + depth / count / 2 - .04, r.w, .035, .045, colors.yellow);
      if (i % 3 === 0) {
        for (const x of [r.x - r.w / 2, r.x + r.w / 2]) this.box(x, y + .49, z, .065, 1, .07, colors.rail);
      }
    }
    for (const x of [r.x - r.w / 2, r.x + r.w / 2]) {
      const bar = new T.BoxGeometry(.07, .07, Math.hypot(depth, end)).rotateX(Math.atan(end / depth)).translate(x, end / 2 + 1, (r.low + r.high) / 2);
      const mat = material(colors.rail), batch = this.batches.get(mat) ?? [];
      batch.push(bar);
      this.batches.set(mat, batch);
    }
  }
  crewDeck() {
    const y = heights[1];
    this.box(0, y - .12, 16.7, 25.9, .24, 27.1, '#40535c');
    this.box(0, y + 2.87, 14.5, 17.8, .18, 21.95, '#2d4049');
    this.barrier(-12.72, 17, .27, 27.8, 1);
    this.barrier(12.72, 17, .27, 27.8, 1);
    this.barrier(0, 3.4, 25.3, .27, 1);
    this.barrier(0, 27, 18.0, .27, 1);
    this.barrier(12, 26, 1.8, .29, 1);
    for (const x of [-7.65, 7.65]) {
      for (const [z, length] of [[5.35, 3.7], [12.65, 7.6], [22.02, 2.96], [26.25, 1.35]]) this.barrier(x, z, .24, length, 1);
      for (const z of [10.4, 19.4, 24.7]) this.box(x, y + 2.62, z, .3, .19, 2.5, colors.edge);
    }
    this.barrier(-4.9, 15.35, 5.45, .24, 1);
    this.barrier(4.95, 15.35, 5.45, .24, 1);
    this.barrier(3.7, 12, .24, 6.6, 1);
    this.barrier(-3.2, 9.65, .24, 4.5, 1);
    this.barrier(-5.82, 25.7, 2.1, .74, 1, 1.02, '#738582');
    this.barrier(-3.06, 23, .88, 2.5, 1, .85, '#6d7b79');
    this.barrier(-6.92, 21.9, .77, 2.46, 1, .93, '#83918d');
    this.barrier(4.9, 23.4, 2.9, 1.2, 1, .52, '#50554c');
    this.box(4.89, y + .56, 23.4, 2.83, .09, 1.09, '#8d8880');
    this.barrier(5.8, 18, 2.7, 1.1, 1, .57, '#55584f');
    this.barrier(8.85, 12.4, 1.15, 1.4, 1, 1.1, '#445055');
    this.barrier(-4.18, 7, 2.24, 1.34, 1, 1.4, '#6d6151');
    this.barrier(0, 5.4, 2.4, 1.48, 1, 1.65, '#3f505a');
    for (let x = -.8; x < 1; x += .4) this.cylinder(x, y + .86, 4.52, .12, 1.5, '#8a6a4c');
    this.cylinder(4.96, y + .92, 6.5, .67, 2.7, '#6c746c', true);
    this.barrier(5, 6.5, 2.75, 1.48, 1, 1.60, '#505c58');
    this.door('brig', 0, 11.1, 3.0, 1, 2.38);
    this.barrier(-2.6, 11.1, 2.2, .22, 1);
    this.barrier(2.6, 11.1, 2.2, .22, 1);
    for (const [label, x, z] of [['GALLEY', -6.7, 25.88], ['CREW QUARTERS', 4.6, 26.85], ['ENGINE CONTROL', 5.35, 3.57], ['STORAGE', -5.47, 3.57]] as const) this.sign(label, x, y + 2.15, z, 2.24, .3);
    for (const [x, z] of [[-10.5, 22.5], [-10.5, 14.3], [-10.7, 7.4], [9.9, 20.9], [10.4, 11.7], [0, 21.5], [0, 13], [0, 7.8], [-5.8, 22.5], [5.75, 19.1], [5.5, 7.6]]) this.deckLight(x, y + 2.61, z, x < -8 ? '#fcb96c' : '#c6ded6', 20);
    this.deckLight(0, y + 2.45, 11.33, '#ef4839', 17, true);
    for (let z = 5; z < 26; z += 1.45) this.box(-10.55, y + .009, z, .17, .015, .71, '#a88d5c');
  }
  bridge() {
    const y = heights[2];
    this.box(-.85, y - .125, 12.75, 18.65, .25, 16.7, colors.steel);
    this.box(9.9, y - .125, 8.25, 2.85, .25, 3.2, colors.steel);
    this.box(0, y + 2.83, 10.35, 15.7, .24, 8.8, '#4a5d68');
    this.barrier(-7.66, 10.3, .22, 8.65, 2, 2.7);
    this.barrier(7.66, 8.05, .22, 4.15, 2, 2.7);
    this.barrier(7.66, 13.78, .22, 1.85, 2, 2.7);
    this.barrier(0, 14.67, 15.35, .22, 2, 2.7);
    this.barrier(0, 6.12, 15.4, .22, 2, .86);
    this.solids.push({ x: 0, z: 6.12, w: 15.4, l: .24, deck: 2, y: y + 1.81, h: 2.05, active: true });
    const glass = new T.Mesh(new T.BoxGeometry(15.2, 1.58, .07), new T.MeshPhysicalMaterial({ color: '#79b0bf', transparent: true, opacity: .22, metalness: .32, roughness: .25 }));
    glass.position.set(0, y + 1.62, 6.13);
    this.scene.add(glass);
    for (let x = -7.6; x <= 7.7; x += 1.9) this.box(x, y + 1.77, 6.12, .12, 1.9, .22, colors.edge);
    this.rail(-9.97, y, 12.7, 16.4);
    this.rail(0, y, 4.4, 20, false);
    this.rail(11.33, y, 8.4, 2.8);
    this.rail(-4.9, y, 21.1, 10, false);
    for (const x of [-4.6, 0, 4.6]) {
      this.barrier(x, 7.62, 2.33, .72, 2, 1.03, '#374c59');
      for (const d of [-.62, 0, .62]) this.box(x + d, y + 1.07, 7.67, .43, .07, .32, '#69b7ae', .7);
    }
    this.barrier(-1.5, 12.5, 2, 1.3, 2, .85, '#485b66');
    this.deckLight(3.6, y + 2.55, 11.6, '#76c4c6', 15);
    this.deckLight(-3.6, y + 2.55, 9.7, '#c6dfeb', 19);
    this.cylinder(-4.2, y + 4.1, 12.8, .37, 3.3, '#71838b');
    this.box(-4.2, y + 5.68, 12.8, 3, .15, .22, colors.edge);
    this.deckLight(-4.2, y + 5.9, 12.8, '#ff6e56', 13, true);
  }
  container(x: number, z: number, width: number, length: number, color: string, top = false) {
    const h = 2.69, y = top ? 2.7 : 0;
    let skin = this.containerSkins.get(color);
    if (!skin) {
      skin = new T.MeshStandardMaterial({ color, map: this.containerMap, roughness: .68, metalness: .19 });
      this.containerSkins.set(color, skin);
    }
    this.box(x, y + h / 2, z, width, h, length, color, 0, 0, skin);
    if (!top) this.solids.push({ x, z, w: width, l: length, deck: 0, y: h / 2, h, active: true });
    else this.solids.push({ x, z, w: width, l: length, deck: 0, y: y + h / 2, h, active: true });
    const rib = new T.Color(color).multiplyScalar(.70).getHexString();
    const edge = new T.Color(color).multiplyScalar(1.34).getHexString();
    for (const end of [-1, 1]) {
      for (let offset = -length / 2 + .29; offset < length / 2 - .2; offset += .42) this.box(x + end * (width / 2 + .018), y + h / 2, z + offset, .08, h - .27, .105, '#' + rib);
      for (const level of [.09, h - .09]) this.box(x + end * width / 2, y + level, z, .12, .12, length + .06, '#' + edge);
      for (const dx of [-width * .31, -.09, .09, width * .31]) this.box(x + dx, y + 1.34, z + end * length / 2, .064, 2.52, .075, '#' + edge);
      for (const dx of [-width / 2, width / 2]) this.box(x + dx, y + h / 2, z + end * length / 2, .14, h, .16, '#' + edge);
    }
  }
  cargo() {
    const palette = ['#835044', '#275869', '#66716a', '#a37748', '#435f66', '#7a413e'];
    for (let row = 0; row < 4; row++) for (let lane = 0; lane < 4; lane++) {
      if ((row === 1 && lane === 1) || (row === 2 && lane === 3) || (row === 3 && lane === 0)) continue;
      const x = [-8.65, -3.05, 2.7, 8.35][lane], z = -5.5 - row * 10.2;
      this.container(x, z, 3.1, 7.8, palette[(row * 3 + lane) % palette.length]);
      const surveyLane = lane === 0 && row === 2;
      if (!surveyLane && (lane + row) % 3 !== 1) this.container(x, z, 3.05, 7.7, palette[(row + lane + 2) % palette.length], true);
      if (lane === 0 || lane === 3) this.deckLight(x, 1.84, z + 4.04, lane === 0 ? '#efb970' : '#95d1d5', 11);
    }
    this.barrier(0, 2.7, 14.2, .31, 0, 2.62, '#41525d');
    this.barrier(-9.78, 2.7, 5.6, .31, 0, 2.62, '#41525d');
    this.barrier(12.1, 2.7, 1.3, .31, 0, 2.62, '#41525d');
    this.door('cargoGate', 9.3, 2.7, 4.35, 0, 2.63);
    this.sign('CONTAINER DECK', 9.3, 2.83, 2.93, 3.8, .35);
    this.barrier(-3.8, -42.2, 17.5, .36, 0, 2.8, '#46545a');
    this.barrier(11.36, -42.2, 2.6, .36, 0, 2.8, '#46545a');
    this.door('restricted', 7.53, -42.2, 5.2, 0, 2.8);
    this.sign('RESTRICTED', 7.53, 2.99, -41.95, 3.24, .36);
    for (const x of [-7.4, -1.6]) this.container(x, -49.8, 3.6, 8.1, '#43565f');
    this.barrier(9.43, -49.3, .2, 7.3, 0, 2.85, '#8a443c');
    this.barrier(5.13, -49.3, .2, 7.3, 0, 2.85, '#8a443c');
    this.barrier(7.28, -52.95, 4.5, .22, 0, 2.85, '#8a443c');
    this.box(7.28, 2.88, -49.29, 4.56, .18, 7.51, '#804a40');
    for (let z = -52.8; z < -45.6; z += .35) for (const x of [5, 9.54]) this.box(x, 1.43, z, .1, 2.6, .1, '#633c37');
    this.sign('BAY 06  /  CR–07', 7.29, 2.67, -45.54, 3.9, .36);
    this.deckLight(7.3, 2.59, -48.9, '#e54d39', 31, true);
    this.deckLight(7.65, 2.85, -41.96, '#ec5441', 18, true);
    this.deckLight(0, 1.08, -58.7, '#7bdfd5', 17);
    for (const x of [-11.4, 11.42]) {
      this.barrier(x, -23.8, .59, .58, 0, 13, '#b17d46');
      this.barrier(x, -27.7, .65, .64, 0, 11.3, '#a87545');
      this.box(x, 11.7, -25.75, .7, .62, 4.7, '#a67742');
      this.box(x, 6.2, -25.75, 1.42, .20, 4.72, '#747065');
      this.rail(x * .945, 6.3, -25.75, 4.65);
      for (let y = .56; y < 6.3; y += .38) this.box(x * .962, y, -23.47, .53, .045, .058, colors.edge);
    }
    this.box(0, 12.6, -23.8, 23.35, .64, .66, '#b27e48');
    this.box(0, 13.34, -23.8, 23.35, .26, .21, '#967043');
    this.box(0, 12.17, -27.7, 23.35, .41, .57, '#937041');
    for (let x = -10.7; x < 11; x += 1.1) this.box(x, 12.94, -23.8, .10, .76, .15, '#91683e');
    this.box(2.5, 9.8, -24, .05, 5.5, .05, '#292d30');
    this.box(2.5, 7.1, -24, .41, .42, .49, '#a77646');
    this.sign('K6  /  GH', surveyPlate.x, surveyPlate.y, surveyPlate.z, 1.0, .23);
    this.box(surveyPlate.x, 2.2, surveyPlate.z - .085, .12, 4.4, .13, '#725947');
    // An optional cargo catwalk connects adjacent aisles by ladder.
    this.box(-9.75, 3.08, -25.55, 1.7, .18, 5.7, colors.edge);
    this.rail(-10.62, 3.17, -25.55, 5.72);
    this.rail(-8.9, 3.17, -25.55, 5.72);
    this.box(-10.25, 1.52, -22.65, .055, 3.22, .064, colors.edge);
    this.box(-9.25, 1.52, -22.65, .055, 3.22, .064, colors.edge);
    for (let y = .22; y < 3.4; y += .30) this.box(-9.75, y, -22.66, 1, .055, .07, colors.edge);
  }
  private shipDetail() {
    const y = heights[1], bridge = heights[2];
    // Keep scenic details against walls and on existing furniture to preserve routes.
    for (const x of [-6.86, -6.56, -6.26]) {
      this.cylinder(x, y + 1.95, 24.51, .092, .125, '#c9b99a');
      this.box(x, y + 1.86, 24.51, .255, .032, .26, '#827760');
    }
    this.box(-6.53, y + 1.82, 24.59, 1.27, .082, .48, '#656d68');
    this.box(4.01, y + .61, 23.36, .44, .12, .32, '#c6b79b');
    this.box(5.98, y + .66, 23.44, .42, .24, .55, '#566877', 0, -.12);
    this.sign('ENGINE WATCH  /  04–08', 5.25, y + 1.87, 3.57, 2.25, .29);
    this.sign('MESS  /  KEEP GALLEY SECURE', -5.18, y + 1.9, 26.85, 2.19, .29);
    this.deckLight(-5.78, y + 2.55, 24.7, '#e0a454', 24);
    this.deckLight(5.91, y + 1.92, 5.77, '#91b9ad', 18);
    this.deckLight(-.1, bridge + 2.48, 8.2, '#67c7bf', 11);
    for (const [x, z] of [[7.49, 7.1], [7.49, 8.17]]) {
      this.box(x, y + 2.04, z, .105, .88, .88, '#33474e');
      const fan = new T.Group();
      fan.position.set(x - .069, y + 2.04, z);
      for (let i = 0; i < 5; i++) {
        const pivot = new T.Group();
        pivot.rotation.x = i * Math.PI * 2 / 5;
        pivot.add(mesh(.018, .29, .11, '#94a6a1', -.014, .162, .025));
        fan.add(pivot);
      }
      this.fans.push(fan);
      this.scene.add(fan);
      for (let bar = -.32; bar <= .32; bar += .107) this.box(x - .10, y + 2.04 + bar, z, .045, .023, .76, '#293b44');
    }
    this.antenna.position.set(-4.2, bridge + 5.88, 12.8);
    this.antenna.add(mesh(2.08, .09, .16, '#9badaf'), mesh(.10, .12, .4, '#879f9e'));
    this.scene.add(this.antenna);
    this.beacon.position.set(.42, .72, -58.2);
    this.beacon.add(mesh(.063, .075, .21, '#8fe5d1', 0, 0, 0, 2.9));
    this.scene.add(this.beacon);
    this.cylinder(5.82, 1.38, 22.97, .077, 2.7, '#7c786c');
    this.cylinder(5.39, 2.69, 22.97, .077, .86, '#7c786c', true);
    this.cylinder(-5.74, 1.28, 22.93, .067, 2.54, '#566b70');
    for (const y of [.68, 1.95, 2.57]) this.box(5.82, y, 22.96, .20, .083, .16, '#515c60');
    for (const x of [-6.1, 6.1]) {
      this.box(x, 3.88, 22.92, .41, .28, .34, '#849097');
      this.box(x, 3.89, 23.11, .25, .094, .055, '#93aeb1', .35);
    }
    this.sign('MUSTER STATION  /  AFT', 4.38, 1.18, 23.01, 1.5, .26);
    this.sign('NO SMOKING  /  FUEL TRANSFER', -6.27, 1.47, 23.03, 1.58, .30);
  }
  door(id: string, x: number, z: number, w: number, deck: Deck, h: number) {
    const group = new T.Group(), base = heights[deck];
    group.position.set(x, base, z);
    group.add(mesh(w, h, .22, '#354953', 0, h / 2));
    for (let i = .32; i < h; i += .4) group.add(mesh(w * .97, .055, .252, '#5a6970', 0, i));
    group.add(mesh(.18, .22, .13, '#f49b58', w / 2 - .22, 1.18, .16, 1.2));
    this.scene.add(group);
    const solid = { x, z, w, l: .28, deck, y: base + h / 2, h, active: true };
    this.solids.push(solid);
    this.doors.set(id, { group, solid, open: false, base });
  }
  sign(label: string, x: number, y: number, z: number, w: number, h: number) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 84;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#172830';
    context.fillRect(0, 0, 512, 84);
    context.strokeStyle = '#89989a';
    context.strokeRect(5, 5, 502, 74);
    context.font = 'bold 46px monospace';
    context.fillStyle = '#c3d2ce';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, 256, 44, 474);
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    const sign = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: .23, side: T.DoubleSide }));
    sign.position.set(x, y, z);
    this.scene.add(sign);
  }
  searchlight(x: number, y: number, z: number, phase: number) {
    const light = new T.SpotLight('#a9d4e5', 175, 48, .23, .66, 1.6);
    light.position.set(x, y, z);
    const beam = new T.Mesh(new T.ConeGeometry(6.1, 29, 28, 1, true).translate(0, -14.5, 0),
      new T.MeshBasicMaterial({ color: '#83b8ce', transparent: true, opacity: .047, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
    beam.position.copy(light.position);
    this.scene.add(light, light.target, beam);
    this.sweep.push({ light, beam, phase });
    this.box(x, y - .23, z, .52, .33, .45, '#7998a3', .2);
  }
  update(time: number, dt: number, tier: number, quality: string, eye: T.Vector3, signal = false) {
    this.sea.uniforms.time.value = time;
    this.sea.uniforms.storm.value = tier * .2;
    const wheelhouse = eye.y > 5.21 && eye.y < 7.95 && eye.z > 6.25 && eye.z < 14.57 && Math.abs(eye.x) < 7.65;
    this.weather.update(time, tier, quality, eye.y < -1.4 || wheelhouse);
    this.trimLight.visible = quality !== 'Low';
    this.trimLight.intensity = eye.y < -1.4 ? .17 : .53;
    this.alarmWash = T.MathUtils.damp(this.alarmWash, tier >= 2 ? tier / 4 : 0, 2.4, dt);
    this.antenna.rotation.y = time * 1.17;
    this.beacon.visible = signal;
    this.beacon.rotation.y = time * 2.8;
    for (const fan of this.fans) fan.rotation.x = -time * 6.8;
    this.sunlight.castShadow = quality === 'High';
    for (const { light, beam, phase } of this.sweep) {
      light.visible = quality !== 'Low';
      beam.visible = quality !== 'Low' && eye.y > -1;
      const angle = phase + Math.sin(time * (.23 + tier * .043) + phase) * 1.05;
      this.beamDirection.set(Math.sin(angle) * 25, -light.position.y, -Math.cos(angle) * 25);
      light.target.position.copy(light.position).add(this.beamDirection);
      beam.quaternion.setFromUnitVectors(this.beamAxis, this.beamDirection.normalize());
    }
    // A fixed light count per preset keeps camera movement from creating new shader variants.
    const low = quality === 'Low';
    const limit = low ? 3 : this.lamps.length;
    for (const fixture of this.fixtures) {
      const d = fixture.position.distanceToSquared(eye);
      const sameInterior = (eye.y < -1.8) === (fixture.position.y < -.4);
      const pulse = fixture.alarm ? .25 + this.alarmWash * (.56 + .29 * Math.sin(time * 2.7 + fixture.position.x)) : 1;
      fixture.score = sameInterior ? fixture.intensity / (20 + d) : -1;
      fixture.glow.visible = !low && sameInterior && d < 300;
      fixture.glow.material.opacity = (.2 + pulse * .65) * (1 - T.MathUtils.smoothstep(d, 160, 300));
    }
    this.fixtures.sort((a, b) => b.score - a.score);
    for (let i = 0; i < this.lamps.length; i++) {
      const light = this.lamps[i], fixture = this.fixtures[i];
      light.visible = i < limit;
      if (!light.visible) continue;
      light.position.copy(fixture.position);
      light.color.copy(fixture.color);
      const d = fixture.position.distanceToSquared(eye);
      light.intensity = fixture.score < 0 ? 0 : fixture.intensity * (1 - T.MathUtils.smoothstep(d, 130, 570));
      if (fixture.alarm) light.intensity *= .28 + this.alarmWash * (.74 + .48 * Math.sin(time * 2.7 + fixture.position.x));
    }
    for (const door of this.doors.values()) door.group.position.y = T.MathUtils.damp(door.group.position.y, door.base + (door.open ? 3.2 : 0), 8, dt);
  }
  clear(x: number, z: number, deck: Deck, radius = .3, y: number = heights[deck]) {
    if (x < bounds.minX + radius || x > bounds.maxX - radius || z < bounds.minZ + radius || z > bounds.maxZ - radius) return false;
    return !this.solids.some(o => o.active && o.deck === deck && y + 1.42 > o.y - o.h / 2 && y + .15 < o.y + o.h / 2
      && Math.abs(x - o.x) < o.w / 2 + radius && Math.abs(z - o.z) < o.l / 2 + radius);
  }
  obstruction(start: T.Vector3, end: T.Vector3, radius = 0) {
    let nearest = 1;
    for (const group of [this.solids, this.floors]) for (const o of group) {
      if (!o.active) continue;
      let enter = 0, leave = 1;
      for (const [origin, delta, middle, half] of [[start.x, end.x - start.x, o.x, o.w / 2 + radius],
        [start.y, end.y - start.y, o.y, o.h / 2 + radius], [start.z, end.z - start.z, o.z, o.l / 2 + radius]]) {
        if (Math.abs(delta) < .00001) {
          if (Math.abs(origin - middle) > half) { enter = 2; break; }
          continue;
        }
        const a = (middle - half - origin) / delta, b = (middle + half - origin) / delta;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
        if (enter > leave) break;
      }
      if (enter <= leave && enter < nearest) nearest = enter;
    }
    return nearest;
  }
  navigation(start: Position, goal: Position, deck: Deck): Position[] {
    const spacing = 1.1, columns = 23, rows = 90;
    const locate = (p: Position) => [T.MathUtils.clamp(Math.round((p.x + 12.1) / spacing), 0, columns - 1), T.MathUtils.clamp(Math.round((p.z + 60.4) / spacing), 0, rows - 1)];
    const point = (i: number) => ({ x: -12.1 + (i % columns) * spacing, z: -60.4 + Math.floor(i / columns) * spacing });
    const [sx, sz] = locate(start), [gx, gz] = locate(goal);
    const source = sx + sz * columns, target = gx + gz * columns;
    const enabled = (p: Position) => {
      if (deck === 1 && (p.z < 4 || p.z > 26.8)) return false;
      if (deck === 2 && (Math.abs(p.x) > 9.4 || p.z < 5 || p.z > 20.6)) return false;
      if (deck === 0 && ramps.some(r => p.z > r.low && p.z < r.high && Math.abs(p.x - r.x) < r.w / 2)) return false;
      return this.clear(p.x, p.z, deck, .29);
    };
    const open = [source], parents = new Map<number, number>(), costs = new Map([[source, 0]]);
    const metric = (id: number) => Math.hypot(id % columns - gx, Math.floor(id / columns) - gz);
    let best = source;
    for (let count = 0; open.length && count < 410; count++) {
      let pick = 0;
      for (let i = 1; i < open.length; i++) if (costs.get(open[i])! + metric(open[i]) < costs.get(open[pick])! + metric(open[pick])) pick = i;
      const current = open.splice(pick, 1)[0];
      if (metric(current) < metric(best)) best = current;
      if (current === target) break;
      const ix = current % columns, iz = Math.floor(current / columns);
      for (const next of [ix > 0 ? current - 1 : -1, ix < columns - 1 ? current + 1 : -1, iz ? current - columns : -1, iz < rows - 1 ? current + columns : -1]) {
        const cost = costs.get(current)! + 1;
        if (next < 0 || cost >= (costs.get(next) ?? Infinity) || !enabled(point(next))) continue;
        costs.set(next, cost);
        parents.set(next, current);
        if (!open.includes(next)) open.push(next);
      }
    }
    const path: Position[] = [];
    for (let current = best; parents.has(current); current = parents.get(current)!) path.unshift(point(current));
    return path;
  }
}
