import type { CaseFile, EvidenceId } from './case-file';

export type Deck = 0 | 1 | 2;
export const heights = [0, -4.4, 5.2] as const;
export const deckNames = ['Weather deck', 'Crew deck', 'Bridge deck'];
export const missions = [
  { name: 'Insertion', objective: 'Recover a patrol radio', hint: 'A spare sits by the port side of the landing ring. Avoid the patrol or recover his set.', checkpoint: [0, 34, 0] },
  { name: 'Below Deck', objective: 'Find the detained crew', hint: 'Follow the amber lights down the port stair.', checkpoint: [-10.8, 32, 0] },
  { name: 'Rescue the Captain', objective: 'Secure the captain on the bridge', hint: 'Return to the stern and take the starboard stair.', checkpoint: [9.9, 26, 0] },
  { name: 'The Cargo Maze', objective: 'Identify the container', hint: 'Match the seal code to a container number at the port tally station.', checkpoint: [10, 4.8, 0] },
  { name: 'Dead Freight', objective: 'Shut down the machine', hint: 'Open the forward gate and reach the control panel in CR–07.', checkpoint: [7.7, -39, 0] },
] as const;

export const weapons = {
  hush: { name: 'Kestrel S9', type: 'SUPPRESSED PISTOL', ammo: '9 mm', cap: 8, damage: 40, interval: .30, spread: .009, noise: 5.5, range: 41, reload: 1.1 },
  sidearm: { name: 'Rook P9', type: 'SERVICE PISTOL', ammo: '9 mm', cap: 12, damage: 36, interval: .25, spread: .014, noise: 16, range: 45, reload: 1.05 },
  smg: { name: 'Wasp C45', type: 'COMPACT AUTOMATIC', ammo: '.45', cap: 20, damage: 25, interval: .092, spread: .027, noise: 19, range: 42, reload: 1.45 },
  rifle: { name: 'Merlin R68', type: 'ASSAULT RIFLE', ammo: '6.8 mm', cap: 18, damage: 50, interval: .155, spread: .016, noise: 24, range: 66, reload: 1.65 },
  scope: { name: 'Heron M7', type: 'SCOPED RIFLE', ammo: '7.62 mm', cap: 5, damage: 105, interval: .78, spread: .005, noise: 30, range: 96, reload: 1.9 },
} as const;
export type WeaponId = keyof typeof weapons;
export type Caliber = typeof weapons[WeaponId]['ammo'];
export const healthSupplies = {
  food: { name: 'Galley rations', restores: 30, x: -5.82, z: 25.37, deck: 1, model: 'food', lift: 1.08 },
  medkit: { name: 'Medical kit', restores: 42, x: 5.2, z: 18.2, deck: 1, model: 'medical', lift: .61 },
  bowmed: { name: 'Emergency medical kit', restores: 33, x: 10.8, z: -39.1, deck: 0, model: 'medical', lift: .12 },
} as const;
export type HealthSupply = keyof typeof healthSupplies;
export const difficulties = {
  Operative: { damage: .75, awareness: .80, time: 200 },
  Agent: { damage: 1, awareness: 1, time: 160 },
  Ghost: { damage: 1.37, awareness: 1.28, time: 125 },
} as const;
export type Difficulty = keyof typeof difficulties;
export const states = ['Unaware', 'Suspicious', 'Searching', 'High alert', 'Lockdown'];
export const settingsDefaults = { quality: 'Balanced', sensitivity: 1, motion: .65, volume: .65, difficulty: 'Agent' as Difficulty };
export type Settings = typeof settingsDefaults;
export type Stats = { seconds: number; kills: number; rescues: number; intel: number; shots: number; hits: number; optional: number };
export type Save = {
  version: 2; caseFile: CaseFile; mission: number; x: number; z: number; deck: Deck; yaw: number;
  health: number; healthSupplies: HealthSupply[]; danger: number; flags: string[]; dead: string[];
  slots: (WeaponId | null)[]; selected: number; mags: Partial<Record<WeaponId, number>>;
  reserve: Record<Caliber, number>; stats: Stats; difficulty: Difficulty; time: number;
  visited: string[]; seed: number; drops: [string, number, number, Deck][]; complete?: boolean;
};
export function fresh(difficulty: Difficulty): Save {
  return { version: 2, caseFile: { evidence: [], interviews: [] }, mission: 0, x: 0, z: 34, deck: 0, yaw: 0, health: 100, healthSupplies: [], danger: 0,
    flags: [], dead: [], slots: ['hush', null, null, null], selected: 0, mags: { hush: 8 },
    reserve: { '9 mm': 16, '.45': 0, '6.8 mm': 0, '7.62 mm': 0 },
    stats: { seconds: 0, kills: 0, rescues: 0, intel: 0, shots: 0, hits: 0, optional: 0 },
    difficulty, time: difficulties[difficulty].time, visited: [], seed: Math.random() * 0x7fffffff | 0, drops: [] };
}
export const saveKey = 'dead-freight.checkpoint.v2';
const legacySaveKey = 'dead-freight.checkpoint.v1';
type LegacySave = Omit<Save, 'version' | 'caseFile' | 'healthSupplies'> & { version: 1 };
type StoredSave = Omit<Save, 'healthSupplies'> & { healthSupplies?: HealthSupply[] };
export function readCheckpoint(): Save | undefined {
  const current = read<StoredSave>(saveKey);
  if (current?.version === 2 && Array.isArray(current.caseFile?.evidence) && Array.isArray(current.caseFile.interviews))
    return { ...current, healthSupplies: current.healthSupplies ?? [] };
  const old = read<LegacySave>(legacySaveKey);
  if (old?.version !== 1 || !Array.isArray(old.flags)) return undefined;
  const mapped: [string, EvidenceId][] = [
    ['radio', 'radio'], ['diagram', 'plans'], ['engineLog', 'engine'], ['manifest', 'manifest'],
    ['seal', 'seal'], ['captain', 'voyage'], ['disarmed', 'device'],
  ];
  const evidence = mapped.filter(([flag]) => old.flags.includes(flag)).map(([, id]) => id);
  if (old.mission >= 4) evidence.push('match');
  return { ...old, version: 2, caseFile: { evidence, interviews: [] }, healthSupplies: [] };
}
export const settingsKey = 'dead-freight.settings.v1';
export function read<T>(key: string): T | undefined {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined; } catch { return undefined; }
}
export function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing may disable storage. */ }
}
export const controls = [
  ['W A S D', 'Move'], ['Mouse / ↑ ↓ ← →', 'Look and aim'], ['Left mouse', 'Fire'],
  ['Right mouse', 'Steady aim'], ['SPACE', 'Cycle perspective'], ['SHIFT', 'Sprint'], ['CTRL', 'Crouch'],
  ['E', 'Interact'], ['F', 'Melee'], ['R', 'Reload'], ['H', 'Use a health supply'], ['1–4', 'Select weapon'], ['M', 'Ship map'],
  ['TAB', 'Mission log'], ['I', 'Investigation case board'], ['G', 'Field glass'],
  ['[ ] / Mouse wheel', 'Optical magnification'], ['X', 'Steady optics'], ['ESC', 'Pause'],
];
