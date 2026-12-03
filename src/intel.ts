import { caseNotes } from './case-file';
import type { Deck, Save } from './data';
import type { World } from './world';
import type { Guard } from './actors';

export type Point = { x: number; z: number; deck: Deck };
export const rooms: (Point & { name: string; reveal?: string })[] = [
  { x: 0, z: 32, deck: 0, name: 'Stern' }, { x: -10.4, z: 26, deck: 0, name: 'Crew stairs' },
  { x: 10.4, z: 22, deck: 0, name: 'Bridge stairs', reveal: 'crew' },
  { x: 0, z: -12, deck: 0, name: 'Container deck', reveal: 'captain' },
  { x: 0, z: -34, deck: 0, name: 'Forward cargo lanes' },
  { x: 7, z: -49, deck: 0, name: 'Bay 06 · CR–07', reveal: 'restricted' },
  { x: 0, z: -57, deck: 0, name: 'Extraction', reveal: 'disarmed' },
  { x: -4.9, z: 24.7, deck: 1, name: 'Galley' }, { x: 5.4, z: 23.9, deck: 1, name: 'Quarters', reveal: 'diagram' },
  { x: 0, z: 8.5, deck: 1, name: 'Brig', reveal: 'crew' }, { x: -4.8, z: 6.3, deck: 1, name: 'Storage', reveal: 'diagram' },
  { x: 5.2, z: 6.3, deck: 1, name: 'Engine room', reveal: 'diagram' }, { x: 0, z: 10.4, deck: 2, name: 'Bridge', reveal: 'crew' },
];
export function region(x: number, z: number, deck: Deck) { return `${deck}:${Math.floor(x / 3.8)}:${Math.floor(z / 3.8)}`; }
export type Signal = Point & { id: string };
export function snapshot(guards: Guard[], elapsed: number) {
  return guards.filter(g => !g.dead && g.active && g.spec.tracked && (Math.floor(elapsed / 3) + g.spec.id.length) % 5 !== 0)
    .map(g => ({ id: g.spec.id, x: g.position.x, z: g.position.z, deck: g.spec.deck }));
}
export function paintMap(canvas: HTMLCanvasElement, world: World, save: Save, deck: Deck, objective: Point | undefined, signals: Signal[], mini: boolean, debrief = false) {
  const context = canvas.getContext('2d')!, { width, height } = canvas;
  const flags = new Set(save.flags), visited = new Set(save.visited);
  const limits = deck === 0 ? [-62, 38] : deck === 1 ? [3.3, 30.8] : [4, 21.7];
  const scale = mini ? 4.2 : Math.min(11, (width - 22) / 26, (height - (debrief ? 16 : 32)) / (limits[1] - limits[0]));
  const cx = mini ? save.x : 0, cz = mini ? save.z : (limits[0] + limits[1]) / 2;
  const X = (x: number) => width / 2 + (x - cx) * scale, Y = (z: number) => height / 2 + (z - cz) * scale;
  const shipX = deck === 2 ? 10.1 : 13;
  context.fillStyle = '#0b1a24';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#2a4b574e';
  context.lineWidth = 1;
  context.beginPath();
  for (let x = -64; x <= 64; x += 4) { context.moveTo(X(x), 0); context.lineTo(X(x), height); }
  for (let z = -84; z < 66; z += 4) { context.moveTo(0, Y(z)); context.lineTo(width, Y(z)); }
  context.stroke();
  context.save();
  context.beginPath();
  context.moveTo(X(-shipX), Y(limits[0] + (deck === 0 ? 3.2 : 0)));
  context.lineTo(X(-shipX * .77), Y(limits[0]));
  context.lineTo(X(shipX * .77), Y(limits[0]));
  context.lineTo(X(shipX), Y(limits[0] + (deck === 0 ? 3.2 : 0)));
  context.lineTo(X(shipX), Y(limits[1]));
  context.lineTo(X(-shipX), Y(limits[1]));
  context.closePath();
  context.fillStyle = '#203440';
  context.fill();
  context.strokeStyle = '#8aacb5a0';
  context.stroke();
  context.clip();
  context.fillStyle = debrief ? '#568d8d' : '#36565d';
  for (const item of visited) {
    const [d, x, z] = item.split(':').map(Number);
    if (d === deck) context.fillRect(X(x * 3.8), Y(z * 3.8), 3.8 * scale + .5, 3.8 * scale + .5);
  }
  const plans = flags.has('diagram') || (deck !== 0 && flags.has('crew'));
  for (const solid of world.solids) {
    if (!solid.active || solid.deck !== deck) continue;
    const known = plans || visited.has(region(solid.x, solid.z, deck)) || (deck === 0 && solid.z > 3);
    if (!known) continue;
    context.fillStyle = '#132732';
    context.strokeStyle = '#607c8480';
    context.fillRect(X(solid.x - solid.w / 2), Y(solid.z - solid.l / 2), solid.w * scale, solid.l * scale);
    context.strokeRect(X(solid.x - solid.w / 2), Y(solid.z - solid.l / 2), solid.w * scale, solid.l * scale);
  }
  context.restore();
  if (!mini && !debrief) {
    context.font = '12px monospace';
    for (const room of rooms) {
      if (room.deck !== deck || (!visited.has(region(room.x, room.z, deck)) && (!room.reveal || !flags.has(room.reveal)))) continue;
      const right = room.x <= 0;
      const x = X(room.x), z = Y(room.z);
      context.fillStyle = '#9bb6bf';
      context.fillRect(x - 1, z - 1, 3, 3);
      context.textAlign = right ? 'right' : 'left';
      context.fillText(room.name, x + (right ? -10 : 10), z + 4);
    }
  }
  const dots = (points: Point[], color: string, size: number) => {
    context.fillStyle = color;
    for (const point of points) {
      if (point.deck !== deck) continue;
      context.beginPath();
      context.arc(X(point.x), Y(point.z), size, 0, Math.PI * 2);
      context.fill();
    }
  };
  dots(signals, '#f57e65', mini ? 2 : 3.5);
  if (!mini && !debrief) dots(caseNotes(save.caseFile, save.flags, save.mission).pins, '#c4a5df', 3);
  const rescued: Point[] = [];
  if (flags.has('crew')) rescued.push({ x: .3, z: 8.5, deck: 1 });
  if (flags.has('crew2')) rescued.push({ x: 5.7, z: 25.3, deck: 1 });
  if (flags.has('captain')) rescued.push({ x: -4.5, z: 10.5, deck: 2 });
  dots(rescued, '#73b4e4', 3);
  if (objective?.deck === deck) {
    const x = Math.max(8, Math.min(width - 8, X(objective.x))), y = Math.max(8, Math.min(height - 8, Y(objective.z)));
    context.save();
    context.translate(x, y);
    context.rotate(Math.PI / 4);
    context.strokeStyle = '#f8bd82';
    context.lineWidth = 1.4;
    context.strokeRect(-3.5, -3.5, 7, 7);
    context.restore();
  }
  if (save.deck === deck && !debrief) {
    context.save();
    context.translate(X(save.x), Y(save.z));
    context.rotate(-save.yaw);
    context.fillStyle = '#a8eadb';
    context.beginPath();
    context.moveTo(0, -7);
    context.lineTo(-4.5, 4.5);
    context.lineTo(0, 2.3);
    context.lineTo(4.5, 4.5);
    context.closePath();
    context.fill();
    context.restore();
  }
}
