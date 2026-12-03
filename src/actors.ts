import * as T from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mesh } from './world';
import { heights, type Deck, type WeaponId } from './data';
import { glowTexture } from './surfaces';
import type { CharacterRole } from './character-assets';

const contactGeometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const contactMaterial = new T.MeshBasicMaterial({
  map: glowTexture(), color: '#080d12', transparent: true, opacity: .86, depthWrite: false,
});
const rounded = new RoundedBoxGeometry(1, 1, 1, 2, .17);
function soft(...args: Parameters<typeof mesh>) {
  const object = mesh(...args);
  object.geometry = rounded;
  return object;
}

const jointNames = ['hips', 'chest', 'head', 'arm_l', 'arm_r', 'fore_l', 'fore_r', 'thigh_l', 'thigh_r', 'shin_l', 'shin_r', 'foot_l', 'foot_r', 'hand_r'] as const;
type Joint = typeof jointNames[number];
type Impact = { at: number; side: number; front: number; power: number; duration: number };

const { clamp, damp, lerp, smoothstep } = T.MathUtils;

function gaitFoot(phase: number, stride: number) {
  // The stance sole travels at constant speed. Only the unloaded foot swings.
  const contact = .62;
  if (phase < contact) return { forward: stride * (.5 - phase / contact), lift: 0 };
  const swing = (phase - contact) / (1 - contact);
  return {
    forward: stride * (smoothstep(swing, 0, 1) - .5),
    lift: Math.sin(swing * Math.PI) * Math.min(.19, stride * .44),
  };
}

function legPose(forward: number, down: number) {
  // Distances between the exported thigh, shin and ankle joint centres.
  const thigh = .354, shin = .36;
  const distance = Math.min(Math.hypot(forward, down), thigh + shin - .002);
  const femur = Math.acos(clamp((thigh ** 2 + distance ** 2 - shin ** 2) / (2 * thigh * distance), -1, 1));
  const knee = Math.acos(clamp((distance ** 2 - thigh ** 2 - shin ** 2) / (2 * thigh * shin), -1, 1));
  const hip = Math.atan2(forward, down) + femur;
  return { hip, knee: -knee, ankle: knee - hip };
}

function gesture(progress: number, attack = .2, release = .72) {
  return smoothstep(progress, 0, attack) * (1 - smoothstep(progress, release, 1));
}

export class Figure {
  root = new T.Group();
  body = new T.Group();
  head = new T.Group();
  arms = [new T.Group(), new T.Group()];
  legs = [new T.Group(), new T.Group()];
  constructor(kind: 'spy' | 'guard' | 'crew' | 'captain') {
    this.weight = kind === 'spy' ? 1.1 : kind === 'captain' ? .65 : .85;
    const spy = kind === 'spy', military = spy || kind === 'guard';
    const suit = spy ? '#26333b' : military ? '#4b5045' : kind === 'captain' ? '#c8d3ca' : '#ad7856';
    const vest = spy ? '#161e27' : '#323c35';
    const pants = military ? suit : '#364752';
    const skin = military ? '#a1846e' : '#be987e';
    const contact = new T.Mesh(contactGeometry, contactMaterial);
    contact.position.y = .012;
    contact.scale.set(1.05, 1, .87);
    this.root.add(contact, this.body);
    this.contact = contact;
    this.body.add(soft(.48, .62, .28, suit, 0, 1.18));
    this.body.add(soft(.44, .24, .27, pants, 0, .83));
    this.body.add(soft(.48, .085, .33, vest, 0, .92));
    if (military) {
      this.body.add(soft(.45, .37, .35, vest, 0, 1.25, -.01));
      for (const x of [-.138, 0, .138]) this.body.add(soft(.105, .17, .077, '#515e60', x, 1.17, -.194));
      this.body.add(soft(.28, .31, .1, '#34434a', 0, 1.18, .18));
      this.body.add(soft(.13, .048, .018, spy ? '#64a8a8' : '#aa6252', .12, 1.4, .236, .18));
    } else {
      this.body.add(soft(.23, .04, .03, '#dfaa68', .07, 1.33, -.157));
    }
    this.head.position.y = 1.56;
    this.head.add(soft(.236, .267, .228, skin, 0, .092));
    this.head.add(soft(.258, .139, .258, military ? vest : '#443b37', 0, .203, .013));
    this.head.add(soft(.199, .042, .031, spy ? '#111820' : '#3e3b36', 0, .111, -.122));
    if (military) {
      this.head.add(soft(.266, .065, .268, vest, 0, .164, -.027));
      this.head.add(soft(.064, .106, .069, '#212c30', .122, .093, .016));
    }
    this.body.add(this.head);
    for (let i = 0; i < 2; i++) {
      const d = i === 0 ? -1 : 1;
      const arm = this.arms[i], leg = this.legs[i];
      arm.position.set(d * .29, 1.43, -.02);
      arm.add(soft(.162, .285, .166, suit, 0, -.12));
      arm.add(soft(.133, .255, .133, suit, 0, -.345, -.042));
      arm.add(soft(.129, .137, .133, military ? '#252f34' : skin, 0, -.493, -.059));

      leg.position.set(d * .124, .83, 0);
      leg.add(soft(.195, .41, .198, pants, 0, -.18));
      leg.add(soft(.175, .34, .16, pants, 0, -.51));
      leg.add(soft(.188, .143, .279, '#22282d', 0, -.732, -.056));
      if (military) leg.add(soft(.145, .15, .055, vest, 0, -.349, -.096));
      this.body.add(arm, leg);
    }
    this.body.traverse(object => { if (object instanceof T.Mesh) object.castShadow = true; });
  }
  private held?: T.Group;
  private joints?: Record<Joint, T.Object3D>;
  private contact?: T.Mesh;
  private phase = .15;
  private speedBlend = 0;
  private crouchBlend = 0;
  private aimBlend = 0;
  private impact?: Impact;
  private defeat?: Impact;
  private action?: { started: number; duration: number; kind: 'reload' | 'equip' | 'interact' };
  private weight: number;
  ambient: 'off' | 'check' | 'radio' | 'wait' | 'release' | 'speak' = 'off';
  speech = 0;
  travelAngle = 0;
  turnLean = 0;

  useAsset(asset: T.Object3D, role: CharacterRole, melee = false) {
    const model = cloneSkeleton(asset);
    const joints = Object.fromEntries(jointNames.map(name => [name, model.getObjectByName(name)]));
    if (Object.values(joints).some(joint => !joint)) return;
    this.joints = joints as Record<Joint, T.Object3D>;
    const build = role === 'response' ? [1.11, 1.015, 1.10] : role === 'lookout' ? [.91, 1.018, .93] : role === 'deckhand' ? [.94, .96, .91] : role === 'engineer' ? [1.05, .98, 1.018] : [1, 1, 1];
    model.scale.set(build[0], build[1], build[2]);
    if (role === 'response') this.weight = 1.17;
    if (role === 'lookout') this.weight = .68;
    model.traverse(object => {
      if (object instanceof T.SkinnedMesh) {
        object.castShadow = true;
        object.boundingSphere = new T.Sphere(new T.Vector3(0, .9, 0), 1.3);
      }
    });
    this.body.clear();
    this.body.add(model);
    if (melee) this.body.add(soft(.048, .34, .052, '#46585d', .185, .86, .061));
    this.attachHeld();
  }
  turnHead(yaw: number) {
    this.head.rotation.y = yaw;
    if (this.joints) this.joints.head.rotation.y = yaw - this.joints.chest.rotation.y;
  }
  private baton = soft(.05, .055, .46, '#4d605f', .025, -.48, -.23);
  displayBaton(using: boolean) {
    if (this.joints) {
      if (this.baton.parent !== this.joints.hand_r) this.joints.hand_r.add(this.baton);
      this.baton.position.set(.012, -.026, -.226);
      this.baton.rotation.x = .9;
    } else if (!this.baton.parent) this.arms[1].add(this.baton);
    this.baton.visible = using;
    if (this.held) this.held.visible = !using;
  }
  equip(weapon: WeaponId) {
    this.held?.removeFromParent();
    this.held = weaponModel(weapon);
    this.held.scale.setScalar(.82);
    this.held.traverse(object => { if (object instanceof T.Mesh) object.castShadow = true; });
    this.attachHeld();
  }
  private attachHeld() {
    if (!this.held) return;
    this.held.rotation.x = -Math.PI / 2;
    if (this.joints) {
      this.held.position.set(.006, -.025, -.041);
      this.joints.hand_r.add(this.held);
    } else {
      this.held.position.set(.025, -.49, -.10);
      this.arms[1].add(this.held);
    }
  }
  perform(kind: 'reload' | 'equip' | 'interact', now: number, duration: number) {
    this.action = { kind, started: now, duration };
  }
  resetMotion() {
    this.phase = .15;
    this.aimBlend = this.crouchBlend = this.speedBlend = this.turnLean = this.travelAngle = 0;
    this.impact = this.defeat = this.action = undefined;
    this.ambient = 'off';
  }
  react(now: number, towardSource: T.Vector3, power: number, defeated = false) {
    const yaw = this.root.rotation.y;
    const side = towardSource.x * Math.cos(yaw) - towardSource.z * Math.sin(yaw);
    const front = -towardSource.x * Math.sin(yaw) - towardSource.z * Math.cos(yaw);
    const impact = { at: now, side, front, power, duration: defeated ? .75 : .3 };
    this.impact = impact;
    if (defeated) this.defeat = impact;
  }
  animate(time: number, speed: number, crouch: boolean, aiming: boolean, kick = 0, punch = 0, dead = false, dt = .016) {
    const fall = dead ? (this.defeat ? smoothstep(time - this.defeat.at, .045, this.defeat.duration) : 1) : 0;
    const fallSide = (this.defeat?.side ?? .5) >= 0 ? 1 : -1;
    const fallFront = this.defeat?.front ?? 0;
    const fallPitch = Math.abs(fallFront) > .62 ? Math.sign(fallFront) * 1.43 : 0;
    const jolt = this.impact ? gesture((time - this.impact.at) / this.impact.duration, .13, .42) * this.impact.power : 0;
    const side = this.impact?.side ?? 0, front = this.impact?.front ?? 0;
    this.speedBlend = damp(this.speedBlend, speed, 15, dt);
    this.crouchBlend = damp(this.crouchBlend, Number(crouch), 13, dt);
    this.aimBlend = damp(this.aimBlend, Number(aiming), 17, dt);
    const speedMix = this.speedBlend * (1 - fall);
    const moving = clamp(speedMix / .85, 0, 1);
    const crouched = this.crouchBlend;
    const breath = Math.sin(time * 2.1 / this.weight) * (1 - moving) * (1 - fall);
    const stride = Math.min(.86, (.25 + speedMix * .11) * (1 - crouched * .22)) * moving;
    this.phase = (this.phase + speed * dt * .62 / Math.max(.25, stride)) % 1;
    const left = gaitFoot(this.phase, stride), right = gaitFoot((this.phase + .5) % 1, stride);
    const sway = Math.sin(this.phase * Math.PI * 2) * moving;
    const pelvis = .062 + stride * .12 + crouched * .19;
    this.body.position.set(-side * jolt * .045, lerp(.038 - pelvis + breath * .009, .17, fall), front * jolt * .05);
    this.body.rotation.set(
      -.045 - crouched * .21 - Math.max(0, speedMix - 3) * .039 + front * jolt * .31 + fallPitch * fall,
      Math.sin(this.travelAngle) * moving * -.17 - side * jolt * .3,
      sway * .036 + this.turnLean * .075 + side * jolt * .26 + (fallPitch ? .12 : 1.47) * fall * fallSide,
    );
    if (this.contact) this.contact.scale.set(1.05 + fall * .3, 1, .87 + fall * .5);

    const action = this.action;
    const handMove = action ? gesture((time - action.started) / action.duration) * (1 - fall) : 0;
    const reload = action?.kind === 'reload' ? handMove : 0;
    const interact = action?.kind === 'interact' ? handMove : 0;
    const lower = action?.kind === 'equip' ? handMove : 0;
    const aim = this.aimBlend * (1 - Math.max(reload, interact, lower, punch, fall));
    const idle = (1 - moving) * (1 - aim) * (1 - fall);
    const check = this.ambient === 'check' ? idle * (.65 + Math.sin(time * 2.5) * .16) : 0;
    const radio = this.ambient === 'radio' ? idle : 0;
    const wait = this.ambient === 'wait' ? .78 : 0;
    const speech = this.ambient === 'speak' ? this.speech * (.62 + Math.sin(time * 7) * .32) : 0;
    const release = this.ambient === 'release' ? idle : 0;
    const rig = this.joints;
    if (!rig) {
      this.legs[0].rotation.x = left.forward * 1.55 + crouched * .38;
      this.legs[1].rotation.x = right.forward * 1.55 + crouched * .38;
      this.arms[0].rotation.x = lerp(.12 - sway * .31, 1.05, aim) + reload * .85 + release * .78;
      this.arms[1].rotation.set(lerp(.24 + sway * .31, 1.45 - kick, aim) + punch + interact + speech * .42, punch * 1.25, -punch - side * jolt * .5);
      return;
    }
    const ahead = Math.cos(this.travelAngle), across = Math.sin(this.travelAngle);
    for (const [suffix, foot, sideSign] of [['l', left, -1], ['r', right, 1]] as const) {
      const leg = legPose(foot.forward * ahead + crouched * .06, .755 - pelvis - foot.lift);
      rig[`thigh_${suffix}`].rotation.set(
        (leg.hip - this.body.rotation.x) * (1 - fall) + fall * (sideSign === fallSide ? .55 : .16), 0,
        foot.forward * across * 1.17 + sideSign * (.035 + fall * .17),
      );
      rig[`shin_${suffix}`].rotation.x = lerp(leg.knee, sideSign === fallSide ? -.69 : -.24, fall);
      rig[`foot_${suffix}`].rotation.x = lerp(leg.ankle, .2, fall);
    }
    rig.hips.rotation.y = sway * .13 + Math.sin(this.travelAngle) * moving * .28;
    rig.chest.rotation.set(breath * .026 + wait * .13 + speech * .085 + front * jolt * .31, -rig.hips.rotation.y - sway * .15, side * jolt * .22 + breath * .015);
    rig.arm_l.rotation.set(lerp(.18 - sway * .32, 1.11, aim) + reload * .82 + check * .55 + radio * .88 + wait * .46 + release * .67 + jolt * .45 + fall * .87,
      -aim * .45 - reload * .61 - check * .5 - wait * .45, aim * .22 + radio * .7 + side * jolt * .22);
    rig.arm_r.rotation.set(lerp(.30 + sway * .31, 1.27 - kick, aim) + punch * 1.30 + interact * 1.03 + wait * .51 + speech * .54 + jolt * .24 + fall * .49,
      aim * .20 + punch * .85 + wait * .32 - reload * .37, -punch * .57 - fall * .68 - side * jolt * .31);
    rig.fore_l.rotation.set(.16 + aim * .26 + reload * .93 + check * .81 + radio * 1.40 + wait * .51,
      -.26 * aim, 0);
    rig.fore_r.rotation.x = .10 + aim * (.14 + kick * .4) + punch * .19 + reload * .53 + wait * .64 + speech * .66;
    // Keep the visible gaze aligned with perception as the upper body twists.
    rig.head.rotation.set(speech * .12 + wait * -.21 + check * -.22 - front * jolt * .46 + breath * .04,
      this.head.rotation.y - rig.chest.rotation.y - rig.hips.rotation.y, -side * jolt * .27 + breath * .028);
  }
}

export type AIState = 'Idle' | 'Patrolling' | 'Suspicious' | 'Investigating' | 'Searching' | 'Alerted' | 'Engaging' | 'Returning';
export type GuardDefinition = { id: string; x: number; z: number; deck: Deck; weapon: WeaponId; patrol: [number, number][]; tier?: number; tracked?: boolean; melee?: boolean };
export const guardDefinitions: GuardDefinition[] = [
  { id: 'stern', x: .2, z: 26.4, deck: 0, weapon: 'sidearm', patrol: [[-6, 25.2], [4.2, 25.2], [3.4, 28.5]], tracked: true },
  { id: 'galley', x: -4.9, z: 22.6, deck: 1, weapon: 'sidearm', patrol: [[-6.1, 19.5], [-9.8, 19.5], [-10.9, 15.8]], melee: true },
  { id: 'brigguard', x: -.3, z: 13.2, deck: 1, weapon: 'sidearm', patrol: [[.2, 16.7], [-2.7, 19], [1.2, 12.8]], tracked: true },
  { id: 'engineguard', x: 3, z: 6.3, deck: 1, weapon: 'smg', patrol: [[2.6, 5.1], [.1, 7.5], [1.7, 9.4]], melee: true },
  { id: 'crewbackup', x: 5.8, z: 21.3, deck: 1, weapon: 'smg', patrol: [[4.8, 19.1], [1.1, 17]], tier: 3, tracked: true },
  { id: 'bridgeguard', x: 4.5, z: 11.1, deck: 2, weapon: 'smg', patrol: [[3.4, 9.3], [5.1, 12.4], [2.3, 13.2]], tracked: true },
  { id: 'wing', x: -8.7, z: 17.3, deck: 2, weapon: 'sidearm', patrol: [[-8.8, 8.1], [-8.9, 16.8]], tier: 2 },
  { id: 'cargopost', x: 5.6, z: -4.8, deck: 0, weapon: 'smg', patrol: [[5.6, -11], [5.6, -.3], [10.8, -.15]], tracked: true },
  { id: 'manifold', x: -5.8, z: -14.3, deck: 0, weapon: 'rifle', patrol: [[-4.9, -11], [-.2, -11], [-.2, -19.8]] },
  { id: 'spotter', x: -6.7, z: -31.1, deck: 0, weapon: 'scope', patrol: [[-5.8, -29], [-9, -30.5], [-9.2, -39.2]], tracked: true },
  { id: 'runner', x: 6.3, z: -30.5, deck: 0, weapon: 'rifle', patrol: [[7.1, -29.7], [10.6, -31], [10.7, -36.3]], tier: 3 },
  { id: 'lockdown', x: -10.9, z: -38.6, deck: 0, weapon: 'smg', patrol: [[-10.8, -31.1], [2.8, -31.1], [5.6, -38.4]], tier: 4, tracked: true },
  { id: 'bowguard', x: 3.1, z: -53.7, deck: 0, weapon: 'rifle', patrol: [[2.37, -47.8], [3.6, -56], [8, -55.3]], tracked: true },
  { id: 'bowbackup', x: -10.5, z: -51.1, deck: 0, weapon: 'smg', patrol: [[-10.1, -56.2], [1.4, -56.1], [2.4, -46.1]], tier: 3 },
];
export class Guard {
  figure = new Figure('guard');
  readonly role: CharacterRole;
  staggerUntil = 0;
  nearMissAt = -100;
  state: AIState = 'Idle';
  hp = 75;
  awareness = 0;
  yaw = 0;
  headYaw = 0;
  dead = false;
  time = 0;
  lastShot = -100;
  lastFoot = 0;
  lastNotice = -100;
  nextPath = 0;
  nextPatrol = 0;
  path: { x: number; z: number }[] = [];
  target?: { x: number; z: number };
  contact?: { x: number; z: number };
  seenBodies = new Set<string>();
  active = true;
  speed = 0;
  patrol: [number, number][];
  constructor(readonly spec: GuardDefinition, seed: number, index: number) {
    this.role = spec.id === 'stern' ? 'guard' : spec.weapon === 'scope' || spec.id === 'wing' || spec.id === 'cargopost'
      ? 'lookout' : spec.melee || spec.tier ? 'response' : 'guard';
    this.figure.root.position.set(spec.x, heights[spec.deck], spec.z);
    this.figure.equip(spec.weapon);
    if (spec.melee) this.figure.body.add(soft(.07, .36, .07, '#46585d', .26, .8, .11));
    const variation = Math.abs(Math.sin(seed + index * 13.73));
    this.patrol = [...spec.patrol];
    // Keep the tutorial patrol predictable at the insertion point.
    if (index && variation > .46) this.patrol.reverse();
    this.nextPatrol = Math.floor(variation * this.patrol.length);
    this.time = index ? variation * 2 : 1.3;
    const [x, z] = this.patrol[this.nextPatrol];
    this.yaw = Math.atan2(spec.x - x, spec.z - z);
    this.figure.root.rotation.y = this.yaw;
  }
  get position() { return this.figure.root.position; }
}
const weaponsById = new Map<WeaponId, T.Group>();
const weaponFinish = new T.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: .24 });
export function weaponModel(id: WeaponId) {
  const cached = weaponsById.get(id);
  if (cached) return cached.clone();
  const gun = new T.Group();
  const long = id === 'rifle' || id === 'scope', large = long || id === 'smg';
  gun.add(mesh(large ? .11 : .084, .124, large ? .43 : .215, '#252f3a', 0, .013, -.12));
  gun.add(mesh(.063, .072, id === 'hush' ? .29 : long ? .455 : .18, '#17202a', 0, .028, large ? -.437 : -.262));
  gun.add(mesh(.096, .046, large ? .37 : .20, '#47515a', 0, .09, -.132));
  const grip = mesh(.077, .135, .075, '#18232d', 0, -.075, -.03);
  grip.rotation.x = -.22;
  gun.add(grip);
  if (large) {
    gun.add(mesh(.076, .152, .092, '#39434a', 0, -.101, -.188));
    gun.add(mesh(.096, .088, .236, '#27343d', 0, -.01, .18));
  }
  gun.add(mesh(.052, .049, .028, '#1f2a35', 0, .127, large ? -.34 : -.212));
  gun.add(mesh(.065, .033, .022, '#26323b', 0, .123, -.047));
  gun.add(mesh(.015, .014, .009, '#a4d8c3', 0, .155, -.215, .5));
  if (id === 'scope') {
    gun.add(mesh(.099, .095, .34, '#17222c', 0, .182, -.13));
    gun.add(mesh(.075, .075, .012, '#567e89', 0, .182, .045, .25));
  }
  gun.add(mesh(.11, .12, .153, '#1c2630', .038, -.094, .015));
  const parts = [];
  for (const part of [...gun.children] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[]) {
    if (part.material.emissiveIntensity > 0 && part.material.emissive.getHex() !== 0) continue;
    part.updateMatrix();
    const geometry = part.geometry.clone().applyMatrix4(part.matrix);
    const tint = part.material.color, count = geometry.attributes.position.count;
    const color = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.toArray(color, i * 3);
    geometry.setAttribute('color', new T.BufferAttribute(color, 3));
    parts.push(geometry);
    part.removeFromParent();
  }
  const combined = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  if (combined) gun.add(new T.Mesh(combined, weaponFinish));
  weaponsById.set(id, gun);
  return gun.clone();
}
export function helicopter() {
  const root = new T.Group(), rotor = new T.Group();
  root.add(mesh(1.35, 1.14, 3.31, '#283a42', 0, .12));
  root.add(mesh(1.2, .64, .8, '#526b77', 0, .30, -1.65));
  root.add(mesh(.36, .35, 2.9, '#354851', 0, .26, 2.27));
  root.add(mesh(.14, .74, .42, '#435861', 0, .64, 3.52));
  for (const x of [-.68, .68]) {
    root.add(mesh(.10, .10, 2.8, '#252f38', x, -.68, .10));
    root.add(mesh(.08, .43, .09, '#384651', x, -.42, -.63));
    root.add(mesh(.08, .43, .09, '#384651', x, -.42, .55));
    root.add(mesh(.13, .12, .13, x < 0 ? '#c84939' : '#74c7a6', x, -.10, .5, 2));
  }
  rotor.position.y = .84;
  rotor.add(mesh(6.7, .045, .16, '#40515a'), mesh(.16, .045, 6.7, '#40515a'));
  root.add(rotor);
  return { root, rotor };
}
