import * as T from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mesh } from './world';
import { heights, type Deck, type WeaponId } from './data';
import { glowTexture } from './surfaces';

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

const guardJointNames = ['chest', 'head', 'arm_l', 'arm_r', 'fore_l', 'fore_r', 'thigh_l', 'thigh_r', 'shin_l', 'shin_r', 'foot_l', 'foot_r', 'hand_r'] as const;
type GuardJoint = typeof guardJointNames[number];

export class Figure {
  root = new T.Group();
  body = new T.Group();
  head = new T.Group();
  arms = [new T.Group(), new T.Group()];
  legs = [new T.Group(), new T.Group()];
  constructor(kind: 'spy' | 'guard' | 'crew' | 'captain') {
    const spy = kind === 'spy', military = spy || kind === 'guard';
    const suit = spy ? '#26333b' : military ? '#4b5045' : kind === 'captain' ? '#c8d3ca' : '#ad7856';
    const vest = spy ? '#161e27' : '#323c35';
    const pants = military ? suit : '#364752';
    const skin = military ? '#a1846e' : '#be987e';
    const contact = new T.Mesh(contactGeometry, contactMaterial);
    contact.position.y = .012;
    contact.scale.set(1.05, 1, .87);
    this.root.add(contact, this.body);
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
  private guardJoints?: Record<GuardJoint, T.Object3D>;
  useGuardAsset(asset: T.Object3D, melee: boolean) {
    const model = cloneSkeleton(asset);
    const joints = Object.fromEntries(guardJointNames.map(name => [name, model.getObjectByName(name)]));
    if (Object.values(joints).some(joint => !joint)) return;
    this.guardJoints = joints as Record<GuardJoint, T.Object3D>;
    model.traverse(object => {
      if (object instanceof T.SkinnedMesh) {
        object.castShadow = true;
        // The rest-pose bounds can exclude the animated feet or an aimed arm.
        object.boundingSphere = new T.Sphere(new T.Vector3(0, .9, 0), 1.24);
      }
    });
    this.body.clear();
    this.body.add(model);
    if (melee) this.body.add(soft(.048, .34, .052, '#46585d', .185, .86, .061));
    if (this.held) {
      this.held.position.set(.006, -.025, -.041);
      this.guardJoints.hand_r.add(this.held);
    }
  }
  turnHead(yaw: number) {
    this.head.rotation.y = yaw;
    if (this.guardJoints) this.guardJoints.head.rotation.y = yaw - this.guardJoints.chest.rotation.y;
  }
  private baton = soft(.072, .072, .51, '#4d605f', .025, -.48, -.23);
  displayBaton(using: boolean) {
    if (!this.baton.parent) this.arms[1].add(this.baton);
    this.baton.visible = using;
    if (this.held) this.held.visible = !using;
  }
  equip(weapon: WeaponId) {
    this.held?.removeFromParent();
    this.held = weaponModel(weapon);
    this.held.position.set(.025, -.49, -.1);
    this.held.scale.setScalar(.82);
    this.held.rotation.x = -Math.PI / 2;
    this.held.traverse(object => { if (object instanceof T.Mesh) object.castShadow = true; });
    this.arms[1].add(this.held);
  }
  animate(time: number, speed: number, crouch: boolean, aiming: boolean, kick = 0, punch = 0, dead = false) {
    const stride = Math.sin(time * (speed > 4 ? 11 : 8)) * Math.min(1, speed * .19);
    this.body.position.y = dead ? .22 : crouch ? -.31 : Math.sin(time * 8) * Math.min(speed * .012, .047);
    this.body.rotation.z = dead ? 1.53 : 0;
    this.body.rotation.x = dead ? 0 : crouch ? -.12 : speed > 4 ? -.17 : 0;
    const rig = this.guardJoints;
    if (rig) {
      const phase = time * (speed > 4 ? 11 : 8);
      const travel = Math.min(.72, speed * .25);
      const step = Math.sin(phase) * travel;
      const leftKnee = Math.max(0, Math.sin(phase - .65)) * travel * .83;
      const rightKnee = Math.max(0, -Math.sin(phase - .65)) * travel * .83;
      rig.chest.rotation.y = dead ? 0 : -step * .17;
      rig.thigh_l.rotation.x = step + (crouch ? .4 : 0);
      rig.thigh_r.rotation.x = -step + (crouch ? .4 : 0);
      rig.shin_l.rotation.x = -leftKnee - (crouch ? .53 : 0);
      rig.shin_r.rotation.x = -rightKnee - (crouch ? .53 : 0);
      rig.foot_l.rotation.x = Math.max(-.25, -step + leftKnee);
      rig.foot_r.rotation.x = Math.max(-.25, step + rightKnee);
      rig.arm_l.rotation.set(aiming ? 1.08 : .14 - step * .46, aiming ? -.45 : 0, aiming ? .29 : 0);
      rig.arm_r.rotation.set(aiming ? 1.27 - kick : .25 + step * .36 + punch, aiming ? .20 : 0, -punch * .7);
      rig.fore_l.rotation.set(aiming ? .42 : .16, aiming ? -.26 : 0, 0);
      rig.fore_r.rotation.x = aiming ? .24 + kick * .4 : .10;
      // Counter the chest swing so the visible head matches the AI's gaze.
      rig.head.rotation.y = this.head.rotation.y - rig.chest.rotation.y;
      return;
    }
    this.legs[0].rotation.x = stride + (crouch ? .38 : 0);
    this.legs[1].rotation.x = -stride + (crouch ? .38 : 0);
    this.arms[0].rotation.x = aiming ? 1.05 : .13 - stride * .45;
    this.arms[1].rotation.x = aiming ? 1.45 - kick : .30 + stride * .45 + punch * .98;
    this.arms[1].rotation.z = -punch * 1.35;
    this.arms[1].rotation.y = punch * 1.7;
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
export function weaponModel(id: WeaponId) {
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
  return gun;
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
