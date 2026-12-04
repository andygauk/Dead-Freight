import * as T from 'three';
import type { Game } from './main';
import type { Guard } from './actors';
import type { Deck } from './data';

export type Noise = { x: number; z: number; deck: Deck; radius: number; source: string; until: number };
const height = new T.Vector3(0, 1.47, 0);
const eyeHeight = new T.Vector3(0, 1.67, 0);
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
function gaze(guard: Guard, now: number, dt: number) {
  const scanning = guard.state === 'Searching' || guard.state === 'Idle';
  const focus = ['Suspicious', 'Alerted', 'Engaging', 'Investigating'].includes(guard.state) ? guard.contact : undefined;
  let desired = Math.sin(now * (scanning ? 1.7 : 1.1) + guard.spec.x * .67 + guard.spec.z * .24)
    * (scanning ? .36 : .12);
  if (focus) {
    const angle = Math.atan2(guard.position.x - focus.x, guard.position.z - focus.z) - guard.yaw;
    desired = T.MathUtils.clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -.62, .62);
  }
  guard.headYaw = T.MathUtils.damp(guard.headYaw, desired, 9, dt);
}
function face(guard: Guard, point: { x: number; z: number }, dt: number) {
  const yaw = Math.atan2(guard.position.x - point.x, guard.position.z - point.z);
  const difference = Math.atan2(Math.sin(yaw - guard.yaw), Math.cos(yaw - guard.yaw));
  guard.yaw += difference * Math.min(1, dt * 10);
  guard.figure.root.rotation.y = guard.yaw;
}
function walk(game: Game, guard: Guard, to: { x: number; z: number }, speed: number, dt: number) {
  const at = guard.position, deck = guard.spec.deck;
  const offsetX = to.x - at.x, offsetZ = to.z - at.z, length = Math.hypot(offsetX, offsetZ);
  if (length < .29) return true;
  const current = at.clone().add(height), target = new T.Vector3(to.x, current.y, to.z);
  let next = to;
  if (game.world.obstruction(current, target, .28) < .975) {
    if (game.activeClock > guard.nextPath) {
      guard.path = game.world.navigation(at, to, deck);
      guard.nextPath = game.activeClock + .85 + Math.random() * .29;
    }
    while (guard.path.length && distance(at, guard.path[0]) < .35) guard.path.shift();
    const waypoint = guard.path[0];
    if (!waypoint) return false;
    next = waypoint;
  }
  const dx = next.x - at.x, dz = next.z - at.z, norm = Math.hypot(dx, dz);
  if (norm < .03) return false;
  const step = Math.min(norm, dt * speed);
  const beforeX = at.x, beforeZ = at.z;
  const x = at.x + dx / norm * step, z = at.z + dz / norm * step;
  if (game.world.clear(x, at.z, deck, .27)) at.x = x;
  if (game.world.clear(at.x, z, deck, .27)) at.z = z;
  face(guard, next, dt);
  guard.speed = Math.hypot(at.x - beforeX, at.z - beforeZ) / Math.max(dt, .001);
  if (guard.speed > .25 && game.activeClock > guard.lastFoot + .48 && distance(at, game.save) < 18 && deck === game.save.deck) {
    game.audio.foot(at, speed > 3, deck);
    guard.lastFoot = game.activeClock;
  }
  return false;
}
function chooseSearch(game: Game, guard: Guard) {
  const around = guard.contact ?? guard.position;
  for (let i = 0; i < 7; i++) {
    const angle = Math.random() * Math.PI * 2, radius = 1.5 + Math.random() * (3 + game.tier);
    const target = { x: around.x + Math.cos(angle) * radius, z: around.z + Math.sin(angle) * radius };
    if (game.world.clear(target.x, target.z, guard.spec.deck, .35)) {
      guard.target = target;
      guard.nextPath = 0;
      return;
    }
  }
  guard.target = { ...around };
}
function cover(game: Game, guard: Guard) {
  const at = guard.position, angle = Math.atan2(game.save.z - at.z, game.save.x - at.x);
  for (const turn of [1, -1, .65, -.65]) {
    const x = at.x + Math.cos(angle + turn * 1.5) * 2.4, z = at.z + Math.sin(angle + turn * 1.5) * 2.4;
    if (!game.world.clear(x, z, guard.spec.deck, .39)) continue;
    const from = new T.Vector3(x, at.y + 1.3, z);
    if (game.world.obstruction(from, game.eye) < .91 && game.world.obstruction(at.clone().add(height), from, .24) > .97) return { x, z };
  }
  return undefined;
}
export function updateGuards(game: Game, dt: number) {
  const player = game.save, tier = game.tier, now = game.activeClock, playing = game.mode === 'play' || game.mode === 'puzzle';
  for (const guard of game.guardList) {
    if (!playing || (game.mode !== 'play' && game.mode !== 'puzzle')) continue;
    if (guard.dead) {
      guard.figure.animate(now, 0, false, false, 0, 0, true, dt);
      continue;
    }
    const at = guard.position, deck = guard.spec.deck, range = distance(at, player);
    const eye = at.clone().add(eyeHeight);
    if (!guard.active) {
      if ((guard.spec.tier ?? 0) > tier) continue;
      // Reserve units become active while behind cover or outside the player's view.
      const toward = eye.clone().sub(game.eye);
      if (deck === player.deck && range < 26 && toward.dot(game.forward) > toward.length() * .51 && game.world.obstruction(game.eye, eye) > .97) continue;
      guard.active = guard.figure.root.visible = true;
      guard.state = 'Returning';
    }
    if (now < guard.staggerUntil) {
      guard.speed = 0;
      guard.figure.animate(now, 0, false, false, 0, 0, false, dt);
      continue;
    }
    const sameDeck = deck === player.deck && Math.abs(game.eye.y - eye.y) < 3.1;
    const dx = player.x - at.x, dz = player.z - at.z;
    gaze(guard, now, dt);
    const gazeYaw = guard.yaw + guard.headYaw;
    const vision = (-Math.sin(gazeYaw) * dx - Math.cos(gazeYaw) * dz) / Math.max(.01, range);
    const angle = Math.max(.25, .61 - tier * .071);
    const sightRange = (game.crouch ? 9.8 : 15) + tier * 2.5;
    const visible = sameDeck && range < sightRange && (vision > angle || range < 1.65 || (guard.state === 'Engaging' && vision > -.12))
      && game.world.obstruction(eye, game.eye) > .975;
    let sound: Noise | undefined;
    let volume = 0;
    if (deck === player.deck || range < 17) for (const event of game.noise) {
      if (event.deck !== deck || event.source === guard.spec.id) continue;
      const radius = event.radius * (1 + tier * .10);
      const d = distance(at, event);
      if (d >= radius) continue;
      const protectedSound = game.world.obstruction(eye, new T.Vector3(event.x, eye.y, event.z)) < .96;
      const strength = 1 - d / (protectedSound ? radius * .58 : radius);
      if (strength > volume) { volume = strength; sound = event; }
    }
    if (visible) {
      const gain = (game.crouch ? .44 : .70) + (range < 4 ? .48 : 0) + tier * .125 + (game.speed > 5 ? .18 : 0);
      guard.awareness = Math.min(1.06, guard.awareness + dt * gain * game.difficulty.awareness);
      guard.contact = { x: player.x, z: player.z };
      if (guard.awareness > .34 && (guard.state === 'Idle' || guard.state === 'Returning' || guard.state === 'Patrolling')) {
        guard.state = 'Suspicious';
        guard.time = 2.25;
      }
      if (guard.awareness >= 1 && !['Engaging','Alerted'].includes(guard.state)) {
        guard.state = 'Alerted';
        guard.time = Math.max(.28, .75 - tier * .095);
        if (now - guard.lastNotice > 8) {
          guard.lastNotice = now;
          game.addDanger(8.4);
          game.audio.tone(410, 275, .26, .055);
          if (now - game.lastChatter > 5) game.comms('Contact! Intruder on the ' + (deck === 1 ? 'crew deck.' : deck === 2 ? 'bridge.' : 'weather deck.'));
        }
      }
    } else {
      guard.awareness = Math.max(0, guard.awareness - dt * (guard.state === 'Engaging' ? .39 : .18));
    }
    if (!visible && sound && !['Alerted','Engaging'].includes(guard.state)) {
      guard.state = 'Investigating';
      guard.contact = { x: sound.x, z: sound.z };
      guard.awareness = Math.max(guard.awareness, Math.min(.67, volume * .8));
      guard.time = 4.3 + tier * .55;
    }
    if (now % .75 < dt && !['Alerted','Engaging'].includes(guard.state)) for (const body of game.guardList) {
      if (!body.dead || deck !== body.spec.deck || guard.seenBodies.has(body.spec.id) || distance(at, body.position) > 7.8) continue;
      const d = body.position.clone().sub(at).normalize();
      if (-Math.sin(gazeYaw) * d.x - Math.cos(gazeYaw) * d.z < .12 || game.world.obstruction(eye, body.position.clone().add(new T.Vector3(0,.25,0))) < .95) continue;
      guard.seenBodies.add(body.spec.id);
      guard.state = 'Searching';
      guard.time = 5.9;
      guard.contact = { x: body.position.x, z: body.position.z };
      guard.target = undefined;
      if (game.flags.filter(flag => flag === 'evidence-' + body.spec.id).length === 0) {
        game.addFlag('evidence-' + body.spec.id);
        game.addDanger(5);
        if (now - game.lastChatter > 5) game.comms('Patrol down. Search the compartment.');
      }
    }
    guard.time -= dt;
    guard.speed = 0;
    const pace = (guard.spec.id === 'stern' ? 1.16 : 1.44) + tier * .24;
    switch (guard.state) {
      case 'Idle':
        if (guard.time <= 0) { guard.state = 'Patrolling'; guard.time = 12; }
        break;
      case 'Patrolling': case 'Returning': {
        const [x, z] = guard.patrol[guard.nextPatrol];
        if (walk(game, guard, { x, z }, pace, dt) || guard.time <= -4) {
          guard.nextPatrol = (guard.nextPatrol + (tier >= 2 && Math.random() < .32 ? 2 : 1)) % guard.patrol.length;
          guard.state = 'Idle';
          guard.time = Math.random() * 1.4 + .35;
          guard.nextPath = 0;
        }
        break;
      }
      case 'Suspicious':
        if (guard.contact) face(guard, guard.contact, dt);
        if (guard.time <= 0 && !visible) { guard.state = 'Searching'; guard.time = 2.6 + tier; guard.target = undefined; }
        break;
      case 'Investigating':
        if (!guard.contact || guard.time <= 0 || walk(game, guard, guard.contact, pace + .5, dt)) {
          guard.state = 'Searching'; guard.time = 3.5 + tier; guard.target = undefined;
        }
        break;
      case 'Searching':
        if (guard.time <= 0) { guard.state = 'Returning'; guard.time = 10; guard.nextPath = 0; break; }
        if (!guard.target || walk(game, guard, guard.target, pace + .34, dt)) chooseSearch(game, guard);
        break;
      case 'Alerted':
        if (guard.contact) face(guard, guard.contact, dt);
        if (guard.time <= 0) { guard.state = 'Engaging'; guard.time = 3.2; guard.target = undefined; }
        break;
      case 'Engaging': {
        if (!visible) {
          if (guard.contact) walk(game, guard, guard.contact, pace + 1.0, dt);
          if (guard.time <= 0 || guard.awareness < .37) {
            guard.state = 'Searching'; guard.time = 4.1 + tier; guard.target = undefined;
          }
          break;
        }
        guard.time = 3;
        face(guard, player, dt);
        const usesMelee = guard.spec.melee && range < 5;
        const interval = usesMelee ? 1.25 : 2.22 - tier * .23;
        if (usesMelee && range > 1.55) walk(game, guard, player, pace + .8, dt);
        else if (now > guard.lastShot + interval) {
          guard.lastShot = now + Math.random() * .42;
          if (usesMelee) {
            game.emitNoise(at, deck, 3.9, guard.spec.id);
            game.audio.texture(.13, 600, .30, at);
            game.damage(guard.spec.id === 'engineguard' ? 15 : 9, at);
          } else {
            const hitChance = Math.max(.3, .96 - range * .025) * (game.crouch ? .71 : 1) * (game.speed > 4.2 ? .60 : 1);
            const hit = Math.random() < hitChance;
            const end = game.eye.clone();
            if (!hit) end.add(new T.Vector3((Math.random() - .5) * 3 + .3, .15, (Math.random() - .5) * 2));
            game.trace(eye, end, '#f4a771', .13);
            game.audio.incomingFire(eye, !hit);
            game.emitNoise(at, deck, 21, guard.spec.id);
            if (hit) game.damage(9 + tier * 2 + (guard.spec.weapon === 'rifle' || guard.spec.weapon === 'scope' ? 4 : 0), at);
            if (tier >= 1) guard.target = cover(game, guard);
          }
        } else if (guard.target && range > 4 && walk(game, guard, guard.target, pace, dt)) guard.target = undefined;
        break;
      }
    }
    guard.figure.turnHead(guard.headYaw);
    guard.figure.ambient = guard.state === 'Alerted' ? 'radio'
      : guard.state === 'Idle' && guard.spec.id !== 'stern' && guard.time > .44 ? (guard.role === 'lookout' ? 'radio' : 'check') : 'off';
    const melee = guard.state === 'Engaging' && guard.spec.melee && range < 1.8;
    const attack = Math.max(0, 1 - Math.max(0, now - guard.lastShot) * 6);
    guard.figure.displayBaton(Boolean(melee));
    guard.figure.animate(now, guard.speed, false, !melee && guard.state === 'Engaging', attack * .22, melee ? attack : 0, false, dt);
  }
}
