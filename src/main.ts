import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './style.css';
import * as T from 'three';
import { World, ramps, bounds } from './world';
import { Figure, Guard, guardDefinitions, helicopter, weaponModel } from './actors';
import { Sound } from './sound';
import { difficulties, fresh, healthSupplies, heights, missions, deckNames, read, readCheckpoint, saveKey, settingsDefaults, settingsKey, states, weapons, write, type Deck, type Difficulty, type HealthSupply, type Save, type Settings, type WeaponId } from './data';
import { paintMap, region, snapshot, type Point, type Signal } from './intel';
import { hostage, prop, type Item } from './mission';
import { updateGuards, type Noise } from './stealth';
import * as ui from './ui';
import { RenderBudget } from './render-budget';
import { loadCharacter, type CharacterRole } from './character-assets';
import { ImpactEffects } from './impact-effects';
import { canPublish, caseLocations, casePins, evidence, people as contacts, questions, type EvidenceId, type Person } from './case-file';
import * as field from './case-ui';
import { magnifications, opticalFov, surveyPlate } from './optics';

const { byId, overlay } = ui;
type Mode = 'menu' | 'settings' | 'controls' | 'briefing' | 'play' | 'pause' | 'map' | 'log' | 'puzzle' | 'failure' | 'results' | 'insertion' | 'extraction' | 'case' | 'interview';
const arrowKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const inputMovement = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'];
const hud = byId('hud');
const limit = T.MathUtils.clamp;
const up = new T.Vector3(0, 1, 0);
const spareRadio = { x: -6.63, z: 34, deck: 0 } as const;
const surveyLadderLanding = { x: caseLocations.survey.x, z: -21.54, deck: 0 } as const;
const cameraNames = ['THIRD PERSON', 'FIRST PERSON', 'WEAPON SIGHTS', 'SNIPER SCOPE'];

export class Game {
  renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  world = new World();
  settings: Settings = {
    ...settingsDefaults,
    motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : settingsDefaults.motion,
    ...read<Settings>(settingsKey),
  };
  checkpoint = readCheckpoint();
  save = fresh(this.settings.difficulty);
  audio = new Sound();
  camera = new T.PerspectiveCamera(67, 1, .06, 620);
  view = new T.Scene();
  viewCamera = new T.PerspectiveCamera(53, 1, .027, 5);
  spy = new Figure('spy');
  helo = helicopter();
  guardList: Guard[] = [];
  private characters = new Map<CharacterRole, T.Object3D>();
  private impactEffects = new ImpactEffects(this.world.scene);
  private reloadStarted = 0;
  private switchAt = -100;
  private previousYaw = 0;
  private aimCamera = 0;
  private steadyBlend = 0;
  private zoomIndex = 0;
  private fieldGlass = false;
  private priorPerspective = 0;
  private surveyReady = false;
  private readonly plateTarget = new T.Vector3(surveyPlate.x, surveyPlate.y, surveyPlate.z);
  private readonly plateDirection = new T.Vector3();
  private opticalHud = '';
  private station?: field.Station;
  private stationInput: number[] = [];
  private interview?: Person;
  private interviewReplyAt = -100;
  private interviewDrawAt = 0;
  private crouchCamera = 0;
  private briefingAudio?: HTMLAudioElement;
  items: Item[] = [];
  hostages: { flag: Person; figure: Figure; role: CharacterRole; releaseAt?: number }[] = [];
  effects: { object: T.Object3D; expires: number }[] = [];
  noise: Noise[] = [];
  keys = new Set<string>();
  markers = document.createElement('div');
  mode: Mode = 'menu';
  returnMode: Mode = 'menu';
  mapDeck: Deck = 0;
  signals: Signal[] = [];
  nextSignal = 0;
  nextMap = 0;
  hudAt = 0;
  lastFrame = 0;
  clock = 0;
  activeClock = 0;
  cinematicStart = 0;
  footAt = 0;
  hitFlash = 0;
  damageFlash = 0;
  radioUntil = 0;
  toastUntil = 0;
  chapterUntil = 0;
  lastChatter = 0;
  lastFire = -100;
  lastMelee = -100;
  reloadAt = 0;
  emptyAt = 0;
  speed = 0;
  crouch = false;
  aiming = false;
  firing = false;
  pitch = -.055;
  perspective = 0;
  recoil = 0;
  reference: number[] = [];
  puzzleProgress = 0;
  puzzleError = false;
  puzzleReset = 0;
  catwalk = false;
  currentRamp = -1;
  eye = new T.Vector3();
  forward = new T.Vector3(0, 0, -1);
  private ground = 0;
  private viewWeapon = new T.Group();
  private mounted = new Map<WeaponId, T.Group>();
  private interaction?: Item;
  private hasLock = false;
  private needsRender = true;
  private capturePending = false;
  private captureFailed = false;
  private keyboardCamera = false;
  private boom = 1;
  private shoulder = new T.Vector3();
  private focus = new T.Vector3();
  private renderBudget = new RenderBudget();
  get flags() { return this.save.flags; }
  get tier() { return Math.min(4, Math.floor(this.save.danger / 20)); }
  get difficulty() { return difficulties[this.save.difficulty] ?? difficulties.Agent; }
  get equipped() { return this.save.slots[this.save.selected] ?? 'hush'; }
  get magnification() { return magnifications[this.zoomIndex]; }
  get steadyOptics() { return this.aiming || this.keys.has('KeyX'); }
  get playing() { return this.mode === 'play'; }
  get timing() { return this.save.mission === 4 && !this.flags.includes('disarmed'); }
  constructor() {
    const renderer = this.renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    this.view.background = null;
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute('aria-label', 'Dead Freight game view');
    byId('game').append(renderer.domElement);
    this.world.scene.add(this.spy.root, this.helo.root);
    this.view.add(this.viewWeapon, new T.HemisphereLight('#e4eff6', '#596a72', 2.6));
    this.markers.className = 'world-marker';
    this.markers.hidden = true;
    hud.append(this.markers);
    byId('slots').className = 'slots';
    this.helo.root.visible = false;
    this.resize();
    this.controls();
    this.showMenu();
    const roles: CharacterRole[] = ['operative', 'guard', 'deckhand', 'engineer', 'vale', 'response', 'lookout'];
    for (const role of roles) void loadCharacter(role).then(asset => {
      this.characters.set(role, asset);
      if (role === 'operative') this.spy.useAsset(asset, role);
      for (const guard of this.guardList) {
        if (guard.role !== role) continue;
        guard.figure.useAsset(asset, role, Boolean(guard.spec.melee));
        guard.figure.animate(this.activeClock, guard.speed, false, guard.state === 'Engaging', 0, 0, guard.dead);
      }
      for (const hostage of this.hostages) if (hostage.role === role) hostage.figure.useAsset(asset, role);
      this.needsRender = true;
    }).catch(error => console.warn('Character model unavailable: ' + role, error));
    requestAnimationFrame(this.frame);
  }
  resize = () => {
    this.updateResolution();
    this.camera.aspect = this.viewCamera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.viewCamera.updateProjectionMatrix();
    this.needsRender = true;
  };
  private updateResolution() {
    const dpr = this.renderBudget.pixelRatio(innerWidth, innerHeight, devicePixelRatio, this.settings.quality);
    this.renderer.setDrawingBufferSize(innerWidth, innerHeight, dpr);
  }
  controls() {
    addEventListener('resize', this.resize);
    addEventListener('blur', () => { this.keys.clear(); this.firing = this.aiming = false; if (this.playing) this.pause(); });
    this.renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
    this.renderer.domElement.addEventListener('mousedown', e => {
      if (!this.playing) return;
      if (!this.keyboardCamera && document.pointerLockElement !== this.renderer.domElement) {
        this.lock();
        return;
      }
      if (e.button === 0 && !this.fieldGlass) {
        this.firing = true;
        this.updateCamera(0);
        this.fire();
      }
      if (e.button === 2) this.aiming = true;
    });
    this.renderer.domElement.addEventListener('wheel', e => {
      if (!this.playing || this.perspective !== 3 || e.deltaY === 0) return;
      e.preventDefault();
      this.changeZoom(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    addEventListener('mouseup', e => {
      if (e.button === 0) this.firing = false;
      if (e.button === 2) this.aiming = false;
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.renderer.domElement;
      if (!locked && this.hasLock && this.playing) this.pause('Mouse capture ended. Resume to recapture it.');
      this.hasLock = locked;
    });
    addEventListener('mousemove', e => {
      if (!this.playing || document.pointerLockElement !== this.renderer.domElement || !Number.isFinite(e.movementX + e.movementY)) return;
      const scale = this.settings.sensitivity * (this.perspective === 3 ? .0022 / this.magnification : this.perspective === 2 ? .00155 : .0022) * ((this.perspective === 3 ? this.steadyOptics : this.aiming) ? .67 : 1);
      this.look(-e.movementX * scale, -e.movementY * scale);
    });
    addEventListener('keydown', e => {
      if (this.playing || this.mode === 'puzzle' || this.mode === 'insertion') {
        if (inputMovement.includes(e.code) || arrowKeys.includes(e.code) || ['Space','Tab','KeyM','KeyE','KeyF','KeyR','KeyH','KeyI','KeyG','KeyX','BracketLeft','BracketRight','Escape'].includes(e.code)) e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.repeat) return;
      if (this.mode === 'briefing') {
        if (e.code === 'Escape') { e.preventDefault(); this.showMenu(); }
        if (e.code === 'Space' && e.target instanceof HTMLElement && !e.target.closest('button, audio')) {
          e.preventDefault();
          this.newOperation();
        }
        return;
      }
      if (this.mode === 'extraction' && (e.code === 'Space' || e.code === 'Escape')) { e.preventDefault(); this.showResults(); return; }
      if (this.mode === 'insertion' && (e.code === 'Space' || e.code === 'Escape')) { this.beginPlay(); return; }
      if (this.mode === 'map' && (e.code === 'KeyM' || e.code === 'Escape')) { this.resume(); return; }
      if (this.mode === 'log' && (e.code === 'Tab' || e.code === 'Escape')) { e.preventDefault(); this.resume(); return; }
      if (this.mode === 'puzzle') {
        if (e.code === 'Escape') this.resume();
        const number = /^Digit([1-4])$/.exec(e.code);
        if (number) this.glyph(Number(number[1]) - 1);
        return;
      }
      if (this.mode === 'case' || this.mode === 'interview') {
        if (e.code === 'Escape' || this.mode === 'case' && e.code === 'KeyI') this.resume();
        return;
      }
      if (!this.playing) {
        if (e.code === 'Escape' && this.mode === 'pause') this.resume();
        else if (e.code === 'Escape' && (this.mode === 'settings' || this.mode === 'controls')) this.back();
        return;
      }
      switch (e.code) {
        case 'Space':
          if (this.fieldGlass) this.toggleGlass();
          else if (this.perspective === 0) this.perspective = 1;
          else if (this.perspective === 1) this.perspective = this.equipped === 'scope' ? 3 : 2;
          else this.perspective = 0;
          this.hudAt = 0;
          this.updateCamera(0);
          this.updateHud();
          break;
        case 'KeyI': this.showDossier('Case Board'); break;
        case 'KeyG': this.toggleGlass(); break;
        case 'BracketLeft': this.changeZoom(-1); break;
        case 'BracketRight': this.changeZoom(1); break;
        case 'KeyE':
          this.updateCamera(0);
          this.updateInteraction();
          if (this.surveyReady) {
            this.recordEvidence('inspection', { optional: true });
            this.comms('CONTROL: The hoist plate gives you a second way to check the seal code.');
            this.showDocument('inspection');
          } else if (this.interaction?.available()) {
            this.spy.perform('interact', this.activeClock, .39);
            this.interaction.act();
          }
          break;
        case 'KeyF': this.melee(); break;
        case 'KeyR': this.reload(); break;
        case 'KeyH': this.useHealthSupply(); break;
        case 'KeyM': this.showMap(this.save.deck); break;
        case 'Tab': {
          this.pauseFor('log');
          const [objective, hint] = this.objective();
          ui.logScreen(this.save, objective, hint);
          break;
        }
        case 'Escape': this.pause(); break;
        default: {
          const number = /^Digit([1-4])$/.exec(e.code);
          if (number) this.select(Number(number[1]) - 1);
        }
      }
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    overlay.addEventListener('click', e => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!button || button.disabled) return;
      switch (button.dataset.action) {
        case 'new': this.showBriefing(); break;
        case 'insert': if (this.mode === 'briefing') this.newOperation(); break;
        case 'continue':
          if (this.checkpoint?.complete) { this.load(this.checkpoint); this.showResults(); }
          else if (this.checkpoint) { this.load(this.checkpoint); this.resume(); }
          break;
        case 'restart': if (this.checkpoint) { this.load(this.checkpoint); this.resume(); } break;
        case 'menu': this.showMenu(); break;
        case 'back': this.back(); break;
        case 'resume': this.resume(this.mode === 'pause' ? false : this.keyboardCamera); break;
        case 'keyboard-camera': this.resume(true); break;
        case 'controls': this.returnMode = this.mode; this.mode = 'controls'; ui.controlsScreen(); break;
        case 'settings': this.returnMode = this.mode; this.mode = 'settings'; ui.settingsScreen(this.settings); break;
        case 'audio': this.audio.start(this.settings.volume); this.audio.active(!this.audio.audioEnabled, this.settings.volume); this.showMenu(); break;
        case 'deck': this.showMap(Number(button.dataset.deck) as Deck); break;
        case 'glyph': this.glyph(Number(button.dataset.glyph)); break;
        case 'case-tab': this.showDossier(field.tabs[Number(button.dataset.value)] ?? 'Case Board'); break;
        case 'case-piece':
        case 'open-case': {
          const id = button.dataset.value as EvidenceId;
          this.showDossier(id === 'plans' ? 'Evidence' : 'Case Board', id);
          break;
        }
        case 'case-map': this.showMap(this.save.deck); break;
        case 'case-choice': this.chooseAtStation(Number(button.dataset.value)); break;
        case 'question': this.ask(button.dataset.value ?? ''); break;
        case 'give-aid': this.aidCrew(); break;
        case 'handoff': {
          const option = button.dataset.value;
          if (option !== 'sealed' && !(option === 'public' && canPublish(this.save.caseFile))) break;
          this.save.caseFile.outcome = option;
          this.extract();
          break;
        }
      }
    });
    overlay.addEventListener('input', e => {
      const element = e.target as HTMLInputElement, setting = element.dataset.setting;
      if (setting === 'quality') { this.settings.quality = element.value; this.renderBudget.reset(); this.resize(); }
      if (setting === 'sensitivity') { this.settings.sensitivity = Number(element.value); byId('sensOut').textContent = this.settings.sensitivity.toFixed(2); }
      if (setting === 'motion') {
        this.settings.motion = Number(element.value);
        byId('motionOut').textContent = Math.round(this.settings.motion * 100) + '%';
      }
      if (setting === 'volume') {
        this.settings.volume = Number(element.value);
        this.audio.volume(this.settings.volume);
        byId('volumeOut').textContent = Math.round(this.settings.volume * 100) + '%';
      }
      if (setting === 'difficulty') this.settings.difficulty = element.value as Difficulty;
      write(settingsKey, this.settings);
    });
  }
  async lock() {
    const canvas = this.renderer.domElement;
    if (this.capturePending || document.pointerLockElement === canvas) return;
    this.capturePending = true;
    this.captureFailed = false;
    canvas.focus({ preventScroll: true });
    try {
      await canvas.requestPointerLock({ unadjustedMovement: true });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotSupportedError') {
        try {
          await canvas.requestPointerLock();
        } catch {
          this.captureFailed = true;
        }
      } else this.captureFailed = true;
    } finally {
      this.capturePending = false;
      if (document.pointerLockElement === canvas) this.hasLock = true;
    }
    if (this.captureFailed && this.playing) this.pause('Mouse capture was blocked. Resume to try again.');
  }
  showMenu() {
    this.stopBriefing();
    this.pauseFor('menu');
    this.audio.volume(0);
    ui.menu(this.checkpoint, this.settings, this.audio.audioEnabled);
  }
  back() {
    if (this.returnMode === 'pause') this.pause();
    else this.showMenu();
  }
  pauseFor(mode: Mode) {
    this.mode = mode;
    this.keys.clear();
    this.firing = this.aiming = false;
    if (document.pointerLockElement) {
      this.hasLock = false;
      document.exitPointerLock();
    }
    hud.hidden = mode !== 'puzzle';
  }
  pause(message?: string) {
    this.pauseFor('pause');
    ui.pauseScreen(this.save, message, this.captureFailed || this.keyboardCamera);
  }
  showMap(deck: Deck) {
    this.pauseFor('map');
    this.mapDeck = deck;
    ui.mapScreen(deck);
    this.drawMap(true);
    const notes = [];
    if (this.flags.includes('radio')) notes.push('Intercept tracking active');
    if (this.flags.includes('crew')) notes.push('Crew rescued · bridge access cleared');
    if (this.flags.includes('manifest')) notes.push('Cargo manifest filed');
    if (this.flags.includes('seal')) notes.push('Seal card filed');
    if (this.save.caseFile.evidence.includes('match')) notes.push('Bay 06 · CR–07 verified');
    const stations = casePins(this.save.caseFile, this.save.mission, this.tier >= 3).filter(pin => pin.deck === deck);
    if (stations.length) notes.push('Intel stations · ' + stations.map(pin => pin.label).join(', '));
    byId('mapIntel').textContent = notes.join('  /  ') || 'Explore the ship to reveal its layout.';
  }
  resume(keyboardCamera = this.keyboardCamera) {
    this.captureFailed = false;
    this.keyboardCamera = keyboardCamera;
    this.audio.start(this.settings.volume);
    this.beginPlay();
    if (keyboardCamera) this.renderer.domElement.focus({ preventScroll: true });
    else this.lock();
  }
  look(yaw: number, pitch: number) {
    this.save.yaw += yaw;
    this.pitch = limit(this.pitch + pitch, -1.41, 1.34);
  }
  private panWithKeys(dt: number) {
    const horizontal = Number(this.keys.has('ArrowLeft')) - Number(this.keys.has('ArrowRight'));
    const vertical = Number(this.keys.has('ArrowUp')) - Number(this.keys.has('ArrowDown'));
    const rate = (this.perspective === 3 ? 1.45 / this.magnification : this.perspective === 2 ? 1.1 : 1.78) * ((this.perspective === 3 ? this.steadyOptics : this.aiming) ? .72 : 1);
    this.look(horizontal * rate * dt, vertical * rate * dt * .78);
  }
  beginPlay() {
    this.mode = 'play';
    this.interview = this.station = undefined;
    this.helo.root.visible = false;
    overlay.className = '';
    overlay.replaceChildren();
    hud.hidden = false;
    this.needsRender = true;
    this.updateCamera(.18, true);
    this.updateHud();
    if (this.captureFailed) this.pause('Mouse capture was blocked. Resume to try again.');
  }
  private showBriefing() {
    this.pauseFor('briefing');
    const track = this.briefingAudio = ui.briefingScreen();
    track.volume = this.settings.volume;
    track.muted = !this.audio.audioEnabled;
    const error = overlay.querySelector<HTMLElement>('.briefing-error')!;
    track.addEventListener('error', () => { error.hidden = false; });
    if (!track.muted && track.volume > 0) void track.play().catch(() => {
      // If autoplay is blocked, the player can still start it with the audio controls.
    });
  }
  private stopBriefing() {
    this.briefingAudio?.pause();
    this.briefingAudio = undefined;
  }
  newOperation() {
    this.stopBriefing();
    this.keyboardCamera = false;
    this.load(fresh(this.settings.difficulty));
    this.persist();
    this.mode = 'insertion';
    hud.hidden = true;
    this.cinematicStart = this.clock;
    this.helo.root.visible = true;
    this.audio.start(this.settings.volume);
    this.audio.texture(1.25, 270, .43);
    overlay.className = '';
    overlay.innerHTML = '<div class="cinematic-title"><span>MV BLACKWATER / NORTH ATLANTIC</span>STERN INSERTION<small><kbd>SPACE</kbd> Skip insertion</small></div>';
    this.lock();
  }
  load(record: Save) {
    this.save = structuredClone(record);
    this.pitch = -.055;
    this.zoomIndex = this.steadyBlend = 0;
    this.fieldGlass = this.surveyReady = false;
    this.hudAt = 0;
    this.perspective = this.recoil = this.reloadAt = this.damageFlash = this.activeClock = 0;
    this.lastFire = this.lastMelee = this.switchAt = -100;
    this.hitFlash = this.aimCamera = this.crouchCamera = 0;
    this.previousYaw = record.yaw;
    this.crouch = this.aiming = false;
    this.speed = 0;
    this.spy.resetMotion();
    this.impactEffects.clear();
    this.footAt = this.lastChatter = this.nextMap = this.nextSignal = this.hudAt = 0;
    this.radioUntil = this.toastUntil = this.chapterUntil = 0;
    byId('chapter').hidden = true;
    this.currentRamp = -1;
    this.catwalk = false;
    this.noise = [];
    this.signals = [];
    this.interaction = undefined;
    for (const guard of this.guardList) guard.figure.root.removeFromParent();
    for (const item of this.items) item.model?.removeFromParent();
    for (const { figure } of this.hostages) figure.root.removeFromParent();
    for (const effect of this.effects) this.removeEffect(effect.object);
    this.effects = [];
    this.items = [];
    this.hostages = [];
    this.guardList = guardDefinitions.map((def, i) => {
      const guard = new Guard(def, this.save.seed, i);
      guard.dead = this.save.dead.includes(def.id);
      const corpse = this.save.drops.find(d => d[0] === def.id);
      if (corpse) guard.position.set(corpse[1], heights[corpse[3]], corpse[2]);
      guard.figure.root.visible = guard.dead ? Boolean(corpse) : (def.tier ?? 0) <= this.tier;
      guard.active = guard.figure.root.visible && !guard.dead;
      const asset = this.characters.get(guard.role);
      if (asset) guard.figure.useAsset(asset, guard.role, Boolean(def.melee));
      guard.figure.animate(0, 0, false, false, 0, 0, guard.dead);
      this.world.scene.add(guard.figure.root);
      return guard;
    });
    this.prepareItems();
    for (const [id, x, z, deck] of this.save.drops) this.drop(id, x, z, deck);
    for (const [id, door] of this.world.doors) {
      door.open = this.flags.includes(id);
      door.solid.active = !door.open;
      door.group.position.y = door.base + (door.open ? 3.2 : 0);
    }
    this.ground = heights[this.save.deck];
    this.spy.root.position.set(this.save.x, this.ground, this.save.z);
    this.reference = Array.from({ length: 6 }, (_, i) => Math.floor(Math.abs(Math.sin(this.save.seed * .00002 + i * 12.9898) * 7853.276) % 4));
    this.mount();
  }
  persist() {
    this.checkpoint = structuredClone(this.save);
    if (this.catwalk) {
      Object.assign(this.checkpoint, surveyLadderLanding, { yaw: 0 });
    } else if (this.currentRamp >= 0) {
      const [x, z, deck] = missions[this.save.mission].checkpoint;
      Object.assign(this.checkpoint, { x, z, deck, yaw: 0 });
    }
    write(saveKey, this.checkpoint);
  }
  addFlag(id: string) { if (!this.flags.includes(id)) this.flags.push(id); }
  open(id: string) {
    const door = this.world.doors.get(id);
    if (!door || door.open) return;
    this.addFlag(id);
    door.open = true;
    door.solid.active = false;
    this.audio.door(door.group.position);
    this.emitNoise(door.group.position, door.solid.deck, 5, 'door');
  }
  advance(next: number) {
    if (next <= this.save.mission) return;
    const finished = missions[this.save.mission].name;
    this.save.mission = next;
    this.persist();
    const chapter = byId('chapter');
    chapter.innerHTML = '<span>CHECKPOINT SECURED</span><strong>' + finished + ' Complete</strong><small>Next · ' + missions[next].name + '</small>';
    chapter.hidden = false;
    this.chapterUntil = this.activeClock + 3.6;
    this.audio.tone(328, 328, .34, .068);
    this.audio.tone(492, 492, .42, .077, .14);
    this.audio.tone(656, 643, .53, .046, .31);
  }
  item(item: Item) { this.items.push(item); }
  prepareItems() {
    const I = (id: string, text: string, x: number, z: number, deck: Deck, act: () => void, condition = () => true, model?: T.Object3D, range?: number) =>
      this.item({ id, text, x, z, deck, act, available: () => !this.flags.includes(id) && condition(), model, range });
    I('crewAccess', 'Open crew access', -10.65, 30.5, 0, () => {
      this.open('crewAccess');
      this.persist();
      this.toast('Crew access unlocked');
    }, () => this.flags.includes('radio'));
    I('bridgeAccess', 'Open bridge access', 9.95, 22.35, 0, () => {
      this.open('bridgeAccess');
      this.persist();
    }, () => this.flags.includes('crew'));
    I('brig', 'Unlock holding room', 0, 11.1, 1, () => {
      this.open('brig');
      if (!this.flags.includes('card')) this.addDanger(2);
      this.toast(this.flags.includes('card') ? 'Access card accepted' : 'Emergency release opened');
    });
    I('cargoGate', 'Open cargo deck', 9.3, 2.7, 0, () => {
      this.open('cargoGate');
      this.persist();
    }, () => this.flags.includes('captain'));
    I('restricted', 'Open restricted gate', 7.53, -42.2, 0, () => {
      this.open('restricted');
      this.addDanger(6);
      this.comms('CONTROL: Forward gate open. Head for the CR–07 isolation panel.');
      this.persist();
    }, () => this.save.mission === 4);
    const collect = (id: string, text: string, x: number, z: number, deck: Deck, type: string, lift: number, act: () => void, condition?: () => boolean) =>
      I(id, text, x, z, deck, () => { this.addFlag(id); act(); }, condition, prop(this.world, x, z, deck, type, lift));
    for (const id of Object.keys(healthSupplies) as HealthSupply[]) {
      const { name, x, z, deck, model, lift } = healthSupplies[id];
      collect(id, `Pack ${name.toLowerCase()}`, x, z, deck, model, lift, () => {
        this.save.healthSupplies.push(id);
        this.hudAt = 0;
        this.toast(`${name} stored · H to use`);
      });
    }
    I('spareRadio', 'Recover spare patrol radio', spareRadio.x, spareRadio.z, spareRadio.deck, () => this.recoverRadio(),
      () => this.save.mission === 0, prop(this.world, spareRadio.x, spareRadio.z, spareRadio.deck, 'radio', 1.03));
    collect('dressing', 'Take crew dressing kit', 3.04, 20.1, 1, 'medical', .30, () => {
      this.persist();
      this.toast('Dressing acquired · Bring it to the deckhand');
    }, () => this.save.mission >= 1 && !this.flags.includes('crewAid'));
    const document = (flag: string, source: EvidenceId, text: string, x: number, z: number, deck: Deck, lift: number,
      mission: number, optional = true, style = 'intel') =>
      collect(flag, text, x, z, deck, style, lift, () => {
        this.recordEvidence(source, { optional });
        this.showDocument(source);
      }, () => this.save.mission >= mission);
    const terminal = (id: field.Station, text: string, lift: number, mission: number) => {
      const { x, z, deck } = caseLocations[id];
      this.item({ id, text, x, z, deck, model: prop(this.world, x, z, deck, 'terminal', lift),
        available: () => this.save.mission >= mission, act: () => this.openStation(id) });
    };
    document('watchBoard', 'roster', 'Read galley meal tally', caseLocations.roster.x, caseLocations.roster.z, 1, .84, 1);
    document('routeDrawer', 'route', 'Read hidden route chart', caseLocations.route.x, caseLocations.route.z, 2, .85, 2);
    document('channelCard', 'codes', 'Read relay channel card', caseLocations.codes.x, caseLocations.codes.z, 1, 1.07, 1);
    terminal('replay', 'Reconstruct security archive', 1.0, 2);
    terminal('relay', 'Open bridge relay', 1.0, 2);
    terminal('tally', 'Compare the cargo records', .8, 3);
    collect('diagram', 'Read ship diagrams', 5.12, 23.17, 1, 'intel', .63, () => { this.recordEvidence('plans', { optional: true }); this.showDocument('plans'); });
    collect('card', 'Take security access card', -4.7, 25.33, 1, 'intel', 1.02, () => this.getIntel('Security access card acquired', true));
    document('engineLog', 'engine', 'Read engine-room log', 6.55, 7.7, 1, 1.05, 1, true, 'terminal');
    document('manifest', 'manifest', 'Read cargo manifest', caseLocations.manifest.x, caseLocations.manifest.z, 0, .2, 3, false, 'cargo');
    document('seal', 'seal', 'Inspect seal records', caseLocations.seal.x, caseLocations.seal.z, 0, .2, 3, false, 'cargo');
    collect('overwatch', 'Record container serials', -9.75, -26.8, 0, 'intel', 3.32,
      () => { this.getIntel('Survey station · Use G and look forward along the port rail', true); this.persist(); }, () => this.catwalk);
    I('ladderUsed', 'Climb cargo ladder', caseLocations.survey.x, caseLocations.survey.z, 0, () => {
      this.catwalk = true;
      this.save.x = -9.75;
      this.save.z = -23.12;
      this.ground = 3.17;
    }, () => !this.catwalk);
    I('ladderDown', 'Descend cargo ladder', -9.75, -23.19, 0, () => {
      this.catwalk = false;
      Object.assign(this.save, surveyLadderLanding);
      this.ground = heights[surveyLadderLanding.deck];
    }, () => this.catwalk);
    const people = [
      { id: 'crew', name: 'Release the chief engineer', x: .3, z: 8.5, deck: 1 as const, line: 'ENGINEER: They took the captain to the bridge. The deckhand saw who they brought aboard.' },
      { id: 'crew2', name: 'Release the deckhand', x: 5.7, z: 25.3, deck: 1 as const, line: 'DECKHAND: I brought meals to twelve passengers. None of them were on the ship’s list.' },
      { id: 'captain', name: 'Rescue the captain', x: -4.5, z: 10.5, deck: 2 as const, line: 'CAPTAIN: There’s a machine in cargo that can erase the passengers from the port’s records. Take my credentials and find the container I marked.' },
    ];
    for (const person of people as { id: Person; name: string; x: number; z: number; deck: Deck; line: string }[]) {
      const figure = hostage(this.world, person.x, person.z, person.deck, person.id === 'captain');
      const role = person.id === 'captain' ? 'vale' : person.id === 'crew2' ? 'deckhand' : 'engineer';
      const asset = this.characters.get(role);
      if (asset) figure.useAsset(asset, role);
      figure.ambient = 'wait';
      const survivor: (typeof this.hostages)[number] = { flag: person.id, figure, role };
      this.hostages.push(survivor);
      I(person.id, person.name, person.x, person.z, person.deck, () => {
        this.addFlag(person.id);
        this.save.stats.rescues++;
        survivor.releaseAt = this.activeClock;
        this.audio.release(figure.root.position);
        this.comms(person.line, true);
        if (person.id === 'crew') this.advance(2);
        if (person.id === 'crew2') { this.save.stats.optional++; this.persist(); this.toast('Deckhand released · Ask what she saw'); }
        if (person.id === 'captain') {
          this.recordEvidence('voyage', { count: false, checkpoint: false });
          this.advance(3);
          this.toast('Captain’s orders filed · I for case board', 5);
        }
      }, () => person.id === 'crew' ? this.flags.includes('brig') : person.id === 'captain' ? this.save.mission === 2 : this.save.mission >= 1);
      this.item({ id: `talk-${person.id}`, text: `Talk to the ${contacts[person.id].role.toLowerCase()}`, x: person.x, z: person.z, deck: person.deck,
        available: () => this.flags.includes(person.id), act: () => this.openInterview(person.id) });
    }
    const device = prop(this.world, 7.31, -51.23, 0, 'signal', .11);
    this.item({ id: 'device', text: 'Access signal interlock', x: 7.31, z: -51.23, deck: 0, model: device,
      available: () => this.save.mission === 4 && !this.flags.includes('disarmed'), act: () => {
        this.puzzleProgress = 0;
        this.puzzleError = false;
        this.pauseFor('puzzle');
        this.showPuzzle();
      } });
    I('extracted', 'Signal extraction', .4, -58.2, 0, () => { this.pauseFor('case'); field.handoff(this.save.caseFile, this.tier); }, () => this.flags.includes('disarmed'), prop(this.world, .4, -58.2, 0, 'beacon'), 2.25);
  }
  private recordEvidence(id: EvidenceId, { optional = false, count = true, checkpoint = true } = {}) {
    if (this.save.caseFile.evidence.includes(id)) return;
    this.save.caseFile.evidence.push(id);
    if (count) this.getIntel(`${evidence[id].title} filed · I for case board`, optional);
    if (checkpoint) this.persist();
  }
  private recoverRadio() {
    if (this.flags.includes('radio')) return;
    this.addFlag('radio');
    this.recordEvidence('radio', { count: false, checkpoint: false });
    this.advance(1);
    this.comms('INTERCEPT: Keep the extra passengers off the official list.', true);
    this.toast('First clue filed · I for case board / G for field glass', 6);
  }
  private showDossier(tab: (typeof field.tabs)[number], selected?: EvidenceId) {
    this.pauseFor('case');
    const [objective, hint] = this.objective();
    field.dossier(this.save, tab, objective, hint, selected);
  }
  private showDocument(id: EvidenceId) {
    this.pauseFor('case');
    field.documentScreen(id);
  }
  private openStation(id: field.Station) {
    this.pauseFor('case');
    this.station = id;
    this.stationInput = [];
    field.stationScreen(id, this.save.caseFile, this.stationInput, false, id === 'relay' && this.tier >= 3);
  }
  private chooseAtStation(choice: number) {
    if (this.mode !== 'case' || !this.station) return;
    const id = this.station, station = field.stations[id], file = this.save.caseFile;
    if (id === 'relay' && this.tier >= 3 || file.evidence.includes(station.result) || station.required.some(item => !file.evidence.includes(item))) return;
    const matched = choice === station.order[this.stationInput.length];
    if (matched) {
      this.stationInput.push(choice);
      if (id === 'relay') this.audio.tone(350 + choice * 120, 380 + choice * 120, .2, .12);
    } else this.stationInput = [];
    if (this.stationInput.length !== station.order.length) {
      field.stationScreen(id, file, this.stationInput, !matched);
      return;
    }
    this.recordEvidence(station.result, { optional: id !== 'tally', checkpoint: id !== 'tally' });
    if (id === 'relay') this.comms('DISPATCH: Transfer the twelve at the private dock. Erase their names before they reach shore.', true);
    if (id === 'tally') {
      this.advance(4);
      this.comms('CONTROL: CR–07 confirmed. Open the forward gate and shut down the machine before the countdown ends.', true);
    }
    this.showDocument(station.result);
  }
  private openInterview(person: Person) {
    this.pauseFor('interview');
    this.interview = person;
    this.interviewReplyAt = -100;
    this.interviewDrawAt = 0;
    field.dialogue(person, this.save);
  }
  private ask(id: string) {
    if (this.mode !== 'interview' || !this.interview) return;
    const question = questions[this.interview].find(item => item.id === id);
    const file = this.save.caseFile;
    if (!question || question.requires?.some(item => !file.evidence.includes(item))) return;
    if (id === 'mara-testimony' && !this.flags.includes('crewAid')) return;
    if (!file.interviews.includes(id)) file.interviews.push(id);
    if (question.learns) this.recordEvidence(question.learns, { optional: question.learns === 'witness' });
    this.persist();
    this.interviewReplyAt = this.clock;
    field.dialogue(this.interview, this.save, id);
  }
  private aidCrew() {
    if (this.mode !== 'interview' || this.interview !== 'crew2' || !this.flags.includes('dressing') || this.flags.includes('crewAid')) return;
    this.addFlag('crewAid');
    this.save.stats.optional++;
    this.persist();
    this.audio.tone(315, 490, .22, .08);
    this.interviewReplyAt = this.clock;
    field.dialogue(this.interview, this.save);
  }
  getIntel(text: string, optional = false) {
    this.save.stats.intel++;
    if (optional) this.save.stats.optional++;
    this.toast(text);
    this.audio.tone(435, 605, .15, .088);
  }
  private useHealthSupply() {
    if (!this.save.healthSupplies.length) { this.toast('No health supplies stored'); return; }
    if (this.save.health >= 100) { this.toast('Health is full'); return; }
    const { name, restores } = healthSupplies[this.save.healthSupplies.shift()!];
    this.save.health = Math.min(100, this.save.health + restores);
    this.save.stats.optional++;
    this.hudAt = 0;
    this.toast(`${name} used`);
    this.audio.tone(220, 390, .2, .11);
  }
  drop(id: string, x: number, z: number, deck: Deck) {
    const def = guardDefinitions.find(guard => guard.id === id);
    if (!def) return;
    if (id === 'stern') {
      const model = prop(this.world, x, z - .15, deck, 'radio');
      this.item({ id: 'radio', text: 'Collect patrol radio', x, z, deck, model,
        available: () => !this.flags.includes('radio'), act: () => this.recoverRadio() });
    }
    const loot = 'loot-' + id, spec = weapons[def.weapon];
    const ax = limit(x + .57, bounds.minX + .5, bounds.maxX - .5), az = z + .22;
    const model = prop(this.world, ax, az, deck, 'ammo');
    this.item({ id: loot, text: 'Search patrol · ' + spec.ammo, x: ax, z: az, deck, model, available: () => !this.flags.includes(loot), act: () => {
      this.addFlag(loot);
      const amount = def.weapon === 'sidearm' ? 6 : def.weapon === 'scope' ? 4 : 9;
      this.save.reserve[spec.ammo] += amount;
      const baton = def.melee && !this.flags.includes('baton');
      if (baton) {
        this.addFlag('baton');
        this.save.stats.optional++;
      }
      let notice = 'Recovered ' + amount + ' rounds · ' + spec.ammo;
      if (this.save.mags[def.weapon] === undefined) {
        const slot = { hush: 0, sidearm: 0, smg: 1, rifle: 2, scope: 3 }[def.weapon];
        this.save.mags[def.weapon] = 0;
        if (slot !== 0) this.save.slots[slot] = def.weapon;
        notice = spec.name + ' recovered · Slot ' + (slot + 1) + (slot === 0 ? ' · Press 1 again to switch pistols' : ' · Reload to use');
      }
      this.toast(notice + (baton ? ' · Baton recovered' : ''));
    } });
  }
  objective(): [string, string, Point | undefined] {
    const m = this.save.mission;
    if (m === 0) {
      const drop = this.save.drops.find(d => d[0] === 'stern');
      return [missions[0].objective, drop ? 'Collect the patrol’s radio or look beside the port landing ring for the spare.' : missions[0].hint,
        drop ? { x: drop[1], z: drop[2], deck: drop[3] } : spareRadio];
    }
    if (m === 1 && this.save.deck === 0) return ['Enter the crew deck', missions[1].hint, { x: -10.65, z: 30.5, deck: 0 }];
    if (m === 1) return [missions[1].objective, 'Reach the holding room past the galley.', { x: 0, z: this.flags.includes('brig') ? 8.5 : 11.1, deck: 1 }];
    if (m === 2 && this.save.deck === 1) return ['Return to the weather deck', 'Follow the port corridor to the stern stair.', { x: -10.65, z: 23.2, deck: 1 }];
    if (m === 2 && this.save.deck === 0) return ['Reach the bridge', missions[2].hint, { x: 9.95, z: 22.35, deck: 0 }];
    if (m === 2) return [missions[2].objective, 'The captain is held inside the wheelhouse.', { x: -4.5, z: 10.5, deck: 2 }];
    if (m === 3 && this.save.deck === 2) return ['Reach the container deck', 'Descend the starboard stair to the cargo gate.', { x: 9.95, z: 9.6, deck: 2 }];
    if (m === 3 && !this.flags.includes('cargoGate')) return ['Open the container deck', 'Use the captain’s credentials at the starboard gate.', { x: 9.3, z: 2.7, deck: 0 }];
    if (m === 3) {
      if (!this.flags.includes('manifest')) return [missions[3].objective, caseLocations.manifest.hint, caseLocations.manifest];
      if (!this.flags.includes('seal')) return [missions[3].objective, caseLocations.seal.hint, caseLocations.seal];
      return ['Identify the container', 'Match the seal code to a container number at the port tally station.', caseLocations.tally];
    }
    if (this.flags.includes('disarmed')) return ['Reach extraction', 'Follow the bow lights and activate the beacon.', { x: .4, z: -58.2, deck: 0 }];
    return [missions[4].objective, missions[4].hint, this.flags.includes('restricted') ? { x: 7.31, z: -51.23, deck: 0 } : { x: 7.53, z: -42.2, deck: 0 }];
  }
  toast(text: string, seconds = 3) { byId('toast').textContent = text; this.toastUntil = this.activeClock + seconds; }
  comms(text: string, force = false) {
    if (!this.flags.includes('radio') && !force) return;
    const node = byId('radio');
    node.querySelector('span')!.textContent = text;
    node.hidden = false;
    this.radioUntil = this.activeClock + 6.1;
    this.lastChatter = this.activeClock;
    this.audio.radio();
  }
  addDanger(amount: number) {
    const before = this.tier;
    this.save.danger = limit(this.save.danger + amount, 0, 100);
    if (before !== this.tier) {
      this.toast(states[this.tier] + ' · Security response escalated');
      const notices = ['','All stations, report anything unusual.','Patrols, sweep adjacent compartments.','All units, security alert. Hold the access points.','Lockdown. Forward response team, move in.'];
      this.comms(notices[this.tier]);
    }
  }
  showPuzzle() { ui.puzzleScreen(this.reference, this.puzzleProgress, this.save.time, this.puzzleError); }
  glyph(glyph: number) {
    if (this.mode !== 'puzzle') return;
    if (glyph === this.reference[this.puzzleProgress]) {
      this.puzzleProgress++;
      this.puzzleError = false;
      this.audio.tone(405 + this.puzzleProgress * 69, 540 + this.puzzleProgress * 55, .15, .11);
    } else {
      this.puzzleProgress = 0;
      this.puzzleError = true;
      this.puzzleReset = this.activeClock + .7;
      this.save.time -= 3;
      if (this.save.time <= 0) { this.fail('The isolation window closed'); return; }
      this.audio.tone(210, 137, .28, .17);
      this.emitNoise(this.spy.root.position, this.save.deck, 7, 'panel');
    }
    if (this.puzzleProgress === this.reference.length) {
      this.addFlag('disarmed');
      this.recordEvidence('device', { count: false });
      this.resume();
      this.toast('Device isolated · Move to extraction', 5);
      this.comms('CONTROL: Machine offline. You have the passenger list and the pickup location. Take the evidence to the bow beacon.', true);
    } else this.showPuzzle();
  }
  extract() {
    this.addFlag('extracted');
    this.save.complete = true;
    this.persist();
    this.pauseFor('extraction');
    this.cinematicStart = this.clock;
    this.helo.root.visible = true;
    this.audio.texture(1.45, 290, .42);
    this.audio.tone(165, 165, .8, .034, .25);
    this.audio.tone(247, 246, .82, .041, .67);
    overlay.className = '';
    overlay.innerHTML = '<div class="cinematic-title"><span>ESCORT SIGNAL RECEIVED</span>EXTRACTION<small><kbd>SPACE</kbd> Skip to debrief</small></div>';
  }
  private showResults() {
    this.mode = 'results';
    this.helo.root.visible = false;
    this.audio.volume(0);
    ui.results(this.save);
    for (const deck of [0, 1, 2] as const) {
      const canvas = byId<HTMLCanvasElement>('debrief-' + deck);
      paintMap(canvas, this.world, this.save, deck, undefined, [], false, true);
    }
  }
  fail(reason: string) {
    this.pauseFor('failure');
    this.audio.tone(150, 54, .8, .17);
    ui.failure(reason, this.save.stats.seconds);
  }
  emitNoise(position: T.Vector3, deck: Deck, radius: number, source: string) {
    this.noise.push({ x: position.x, z: position.z, deck, radius, source, until: this.activeClock + .36 });
  }
  select(index: number) {
    if (!this.save.slots[index]) return;
    if (this.fieldGlass) this.toggleGlass();
    if (index === 0 && this.save.selected === 0 && this.save.mags.sidearm !== undefined)
      this.save.slots[0] = this.save.slots[0] === 'hush' ? 'sidearm' : 'hush';
    this.save.selected = index;
    this.reloadAt = 0;
    if (this.perspective >= 2) this.perspective = this.equipped === 'scope' ? 3 : 2;
    this.mount();
    this.hudAt = 0;
    this.updateCamera(0);
    this.updateHud();
    this.switchAt = this.activeClock;
    this.spy.perform('equip', this.activeClock, .32);
    this.audio.texture(.12, 1300, .14);
  }
  mount() {
    this.viewWeapon.clear();
    let model = this.mounted.get(this.equipped);
    if (!model) {
      model = weaponModel(this.equipped);
      this.mounted.set(this.equipped, model);
    }
    this.viewWeapon.add(model);
    this.spy.equip(this.equipped);
  }
  reload() {
    const spec = weapons[this.equipped], mag = this.save.mags[this.equipped] ?? 0;
    if (this.reloadAt > 0 || mag >= spec.cap) return;
    if (!this.save.reserve[spec.ammo]) { this.toast('No compatible ammunition'); return; }
    this.reloadStarted = this.activeClock;
    this.reloadAt = this.activeClock + spec.reload;
    this.spy.perform('reload', this.activeClock, spec.reload);
    this.audio.texture(.23, 1740, .23);
    this.emitNoise(this.spy.root.position, this.save.deck, 1.8, 'reload');
  }
  fire() {
    if (!this.playing || this.fieldGlass || this.reloadAt > 0) return;
    const id = this.equipped, spec = weapons[id];
    if (this.activeClock < this.lastFire + spec.interval) return;
    const mag = this.save.mags[id] ?? 0;
    if (!mag) {
      if (this.activeClock >= this.emptyAt) {
        this.emptyAt = this.activeClock + .65;
        this.audio.texture(.054, 1900, .15);
        this.toast(this.save.reserve[spec.ammo] ? 'Magazine empty · R to reload' : 'No ammunition · Find patrol supplies');
      }
      return;
    }
    this.lastFire = this.activeClock;
    this.save.mags[id] = mag - 1;
    this.save.stats.shots++;
    this.recoil = id === 'scope' ? .14 : .067 + spec.damage * .00037;
    const spread = spec.spread * (this.perspective === 3 && this.steadyOptics ? .21 : this.aiming || this.perspective >= 2 ? .4 : 1) * (this.speed > 3.5 ? 1.6 : .63);
    const direction = this.camera.getWorldDirection(new T.Vector3());
    const across = direction.clone().cross(up).normalize();
    direction.addScaledVector(across, (Math.random() - .5) * spread);
    direction.y += (Math.random() - .5) * spread;
    direction.normalize();
    const ray = new T.Ray(this.camera.position, direction);
    const end = ray.at(spec.range, new T.Vector3());
    const blocked = this.world.obstruction(ray.origin, end);
    let nearest = blocked * spec.range;
    let hit: Guard | undefined, head = false;
    for (const guard of this.guardList) {
      if (!guard.active || guard.dead) continue;
      for (const [height, radius] of [[1.66, .235], [1.13, .38], [.54, .31]]) {
        const sphere = new T.Sphere(guard.position.clone().addScaledVector(up, height), radius);
        const spot = ray.intersectSphere(sphere, new T.Vector3());
        if (!spot) continue;
        const distance = spot.distanceTo(ray.origin);
        if (distance >= nearest || this.world.obstruction(this.eye, spot) < .985) continue;
        nearest = distance;
        hit = guard;
        head = height > 1.5;
      }
    }
    const contact = ray.at(nearest, new T.Vector3());
    if (hit) {
      this.save.stats.hits++;
      this.hitFlash = this.activeClock + .17;
      this.hurtGuard(hit, spec.damage * (head ? 1.95 : 1));
      this.impactEffects.burst(contact, direction, '#e8b78e', .64);
    } else {
      if (blocked < 1) this.impactEffects.burst(contact, direction, '#f4c08e', .42);
      for (const guard of this.guardList) {
        if (guard.dead || !guard.active || guard.spec.deck !== this.save.deck || this.activeClock < guard.nearMissAt + .75) continue;
        const chest = guard.position.clone().addScaledVector(up, 1.3);
        const closest = ray.closestPointToPoint(chest, new T.Vector3());
        if (closest.distanceToSquared(chest) > 1.05 || closest.distanceToSquared(ray.origin) >= nearest * nearest ||
            this.world.obstruction(closest, chest) < .96) continue;
        guard.nearMissAt = this.activeClock;
        guard.figure.react(this.activeClock, closest.sub(chest).normalize(), .37);
      }
    }
    const origin = this.eye.clone().addScaledVector(across, .22).addScaledVector(up, -.16);
    this.trace(origin, contact, id === 'hush' ? '#acd3d2' : '#ffd195', .052);
    if (id !== 'hush') this.impactEffects.flash(origin.clone().addScaledVector(direction, .34));
    this.audio.gun(origin, id === 'hush');
    this.emitNoise(this.spy.root.position, this.save.deck, spec.noise, 'player');
    if (id !== 'hush') this.addDanger(id === 'scope' ? 3 : 1.1);
  }
  melee() {
    if (this.activeClock < this.lastMelee + .65) return;
    this.lastMelee = this.activeClock;
    this.audio.texture(.16, 780, .30);
    this.emitNoise(this.spy.root.position, this.save.deck, 3.1, 'melee');
    const yaw = this.save.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const target = this.guardList.filter(g => {
      if (g.dead || !g.active || g.spec.deck !== this.save.deck) return false;
      const dx = g.position.x - this.save.x, dz = g.position.z - this.save.z;
      const distance = Math.hypot(dx, dz);
      return distance < 2.15 && (dx * fx + dz * fz) > distance * .28
        && this.world.obstruction(this.eye, g.position.clone().addScaledVector(up, 1.05)) > .96;
    }).sort((a, b) => this.spy.root.position.distanceTo(a.position) - this.spy.root.position.distanceTo(b.position))[0];
    if (!target) return;
    const quiet = target.awareness < .74 && target.state !== 'Engaging';
    this.hurtGuard(target, quiet ? 100 : this.flags.includes('baton') ? 60 : 32);
    this.hitFlash = this.activeClock + .18;
    this.audio.tone(104, 55, .12, .18);
  }
  hurtGuard(guard: Guard, damage: number) {
    guard.hp -= damage;
    const toward = this.spy.root.position.clone().sub(guard.position).normalize();
    const defeated = guard.hp <= 0;
    guard.figure.react(this.activeClock, toward, defeated ? 1.27 : Math.min(1.22, .55 + damage * .01), defeated);
    this.audio.impact(guard.position, defeated);
    if (!defeated) {
      guard.staggerUntil = this.activeClock + .21;
      guard.contact = { x: this.save.x, z: this.save.z };
      guard.awareness = Math.max(.54, guard.awareness);
      guard.state = 'Suspicious';
      guard.time = 1.3;
      return;
    }
    guard.dead = true;
    guard.active = false;
    this.save.stats.kills++;
    this.save.dead.push(guard.spec.id);
    this.save.drops.push([guard.spec.id, guard.position.x, guard.position.z, guard.spec.deck]);
    this.drop(guard.spec.id, guard.position.x, guard.position.z, guard.spec.deck);
    this.addDanger(5.3);
    this.emitNoise(guard.position, guard.spec.deck, 4.0, 'fall');
    if (guard.spec.id === 'stern') this.toast('Patrol down · Recover the radio');
  }
  damage(amount: number, source?: T.Vector3) {
    this.save.health = Math.max(0, this.save.health - amount * this.difficulty.damage);
    this.damageFlash = 1;
    this.spy.react(this.activeClock, source ? source.clone().sub(this.spy.root.position).normalize() : this.forward, .92);
    this.audio.injury();
    if (this.save.health === 0) this.fail('Signal lost');
  }
  trace(from: T.Vector3, to: T.Vector3, color: string, length: number) {
    const line = new T.Line(new T.BufferGeometry().setFromPoints([from, to]), new T.LineBasicMaterial({ color, transparent: true, opacity: .64 }));
    this.world.scene.add(line);
    this.effects.push({ object: line, expires: this.activeClock + length });
  }
  removeEffect(object: T.Object3D) {
    object.removeFromParent();
    if (object instanceof T.Line) { object.geometry.dispose(); (object.material as T.Material).dispose(); }
  }
  canEnter(x: number, z: number) {
    const deck = this.save.deck, ramp = ramps[this.currentRamp];
    if (this.catwalk) return Math.abs(x + 9.75) < .68 && z < -22.77 && z > -28.2;
    if (ramp && z > ramp.low + .05 && z < ramp.high - .05 && Math.abs(x - ramp.x) > ramp.w / 2 - .19) return false;
    if (deck === 0 && !ramp) {
      const port = ramps[0];
      if (z > port.low && z < port.high - .06 && Math.abs(x - port.x) < port.w / 2 + .14) return false;
    }
    if (deck === 1 && !ramp && (z < 3.7 || z > 26.8)) return false;
    if (deck === 2 && !ramp && (Math.abs(x) > (z < 9.8 ? 11.1 : 10) || z < 4.7 || z > 20.8 ||
      (x > 8.3 && z > 9.8 && (Math.abs(x - ramps[1].x) > 1.13 || z > 11.2)))) return false;
    return this.world.clear(x, z, deck, .29, this.ground);
  }
  move(dt: number) {
    const key = this.keys;
    this.crouch = key.has('ControlLeft') || key.has('ControlRight');
    const sprint = !this.crouch && (key.has('ShiftLeft') || key.has('ShiftRight'));
    const longitudinal = Number(key.has('KeyW')) - Number(key.has('KeyS'));
    const lateral = Number(key.has('KeyD')) - Number(key.has('KeyA'));
    const heading = this.save.yaw, dx = lateral * Math.cos(heading) - longitudinal * Math.sin(heading), dz = -lateral * Math.sin(heading) - longitudinal * Math.cos(heading);
    const magnitude = Math.hypot(dx, dz), speed = this.crouch ? 2.05 : sprint ? 6.75 : this.aiming ? 2.65 : 4.1;
    const rampAt = (x: number, z: number, i: number) => z > ramps[i].low - .2 && z < ramps[i].high + .25 && Math.abs(x - ramps[i].x) < ramps[i].w / 2 - .16;
    const x0 = this.save.x, z0 = this.save.z;
    if (magnitude > 0) {
      const x = x0 + dx / magnitude * dt * speed;
      const z = z0 + dz / magnitude * dt * speed;
      if (!this.catwalk && this.currentRamp < 0) {
        const candidate = ramps.findIndex((r, i) => {
          const door = this.world.doors.get(i ? 'bridgeAccess' : 'crewAccess');
          if (!door?.open || !rampAt(x, z, i)) return false;
          return (this.save.deck === 0 && z0 >= r.high - (i === 0 ? 1.72 : .58) && z < z0)
            || (this.save.deck === r.end && z0 <= r.low + .33 && z > z0);
        });
        if (candidate >= 0) this.currentRamp = candidate;
      }
      if (this.canEnter(x, z0)) this.save.x = x;
      if (this.canEnter(this.save.x, z)) this.save.z = z;
    }
    if (!this.catwalk) {
      const ramp = ramps[this.currentRamp];
      if (ramp) {
        const progress = limit((ramp.high - this.save.z) / (ramp.high - ramp.low), 0, 1);
        this.ground = heights[ramp.end] * progress;
        if (this.save.z > ramp.high + .02) {
          this.currentRamp = -1;
          this.save.deck = 0;
        } else if (this.save.z < ramp.low - .02) {
          this.currentRamp = -1;
          this.save.deck = ramp.end;
          if (ramp.end === 2 && !this.flags.includes('bridgeArrived')) { this.addFlag('bridgeArrived'); this.persist(); }
        }
      } else this.ground = heights[this.save.deck];
    }
    this.speed = Math.hypot(this.save.x - x0, this.save.z - z0) / Math.max(dt, .001);
    this.spy.root.position.set(this.save.x, this.ground, this.save.z);
    this.spy.root.rotation.y = heading;
    if (this.speed > .01) this.spy.travelAngle = Math.atan2(lateral, longitudinal);
    if (this.speed > .35 && this.activeClock > this.footAt) {
      this.footAt = this.activeClock + (sprint ? .28 : this.crouch ? .58 : .41);
      if (!this.crouch || this.save.stats.seconds % .84 < .4) this.audio.foot(this.spy.root.position, sprint, this.save.deck);
      this.emitNoise(this.spy.root.position, this.save.deck, sprint ? 8.7 : this.crouch ? 1.08 : 3.35, 'foot');
    }
    for (const [x, z] of [[this.save.x, this.save.z], [this.save.x - 2, this.save.z], [this.save.x + 2, this.save.z], [this.save.x, this.save.z - 2], [this.save.x, this.save.z + 2]]) {
      const cell = region(x, z, this.save.deck);
      if (!this.save.visited.includes(cell)) this.save.visited.push(cell);
    }
  }
  updateInteraction() {
    this.surveyReady = false;
    if (this.catwalk && this.perspective === 3 && this.save.mission >= 3 && !this.save.caseFile.evidence.includes('inspection')) {
      this.plateDirection.copy(this.plateTarget).sub(this.camera.position).normalize();
      this.camera.getWorldDirection(this.focus);
      this.surveyReady = this.focus.dot(this.plateDirection) > .9995 && this.world.obstruction(this.eye, this.plateTarget) > .98;
    }
    let nearest = Infinity, choice: Item | undefined;
    for (const item of this.items) {
      const live = item.available();
      if (item.model) item.model.visible = live || (item.id === 'device' && !this.flags.includes(item.id));
      if (!live || item.deck !== this.save.deck) continue;
      if (this.catwalk && !['ladderDown', 'overwatch'].includes(item.id)) continue;
      const distance = Math.hypot(item.x - this.save.x, item.z - this.save.z);
      if (distance > (item.range ?? 1.86)) continue;
      const isDoor = this.world.doors.has(item.id);
      const end = new T.Vector3(item.x, Math.max(this.ground + .85, (item.model?.position.y ?? this.ground) + .19), item.z);
      if (!isDoor && this.world.obstruction(this.eye, end) < .65) continue;
      const alignment = (this.forward.x * (item.x - this.save.x) + this.forward.z * (item.z - this.save.z)) / Math.max(.1, distance);
      const cost = distance - alignment * .62 - (item.id === 'radio' ? .60 : 0);
      if (cost < nearest) { nearest = cost; choice = item; }
    }
    const prompt = this.surveyReady ? 'Photograph hoist plate' : choice?.text ?? '';
    const node = byId('prompt');
    if (node.dataset.prompt !== prompt) {
      node.dataset.prompt = prompt;
      node.innerHTML = prompt ? '<kbd>E</kbd>' + prompt : '';
    }
    this.interaction = choice;
  }
  private toggleGlass() {
    if (!this.flags.includes('radio')) { this.toast('Recover a radio to equip the field glass'); return; }
    this.fieldGlass = !this.fieldGlass;
    this.firing = false;
    if (this.fieldGlass) {
      this.priorPerspective = this.perspective;
      this.perspective = 3;
    } else this.perspective = this.priorPerspective;
    this.updateCamera(0);
  }
  private changeZoom(delta: number) {
    if (this.perspective === 3) this.zoomIndex = limit(this.zoomIndex + delta, 0, magnifications.length - 1);
  }
  updateCamera(dt: number, snap = false) {
    const scoped = this.perspective === 3;
    let yaw = this.save.yaw, pitch = this.pitch - this.recoil * .28;
    const { damp, lerp } = T.MathUtils;
    const motion = this.settings.motion;
    this.steadyBlend = snap ? Number(this.steadyOptics) : damp(this.steadyBlend, Number(this.steadyOptics), 9, dt);
    if (scoped && motion) {
      const sway = motion * lerp(1, .13, this.steadyBlend) * (1 + Math.min(this.speed, 5) * .16);
      yaw += Math.sin(this.activeClock * 1.71) * .0029 * sway;
      pitch += Math.sin(this.activeClock * 2.35 + .7) * .0042 * sway;
    }
    this.aimCamera = snap ? Number(this.aiming) : damp(this.aimCamera, Number(this.aiming), 16, dt);
    this.crouchCamera = snap ? Number(this.crouch) : damp(this.crouchCamera, Number(this.crouch), 15, dt);
    if (dt > 0) {
      this.spy.turnLean = damp(this.spy.turnLean, limit(Math.sin(yaw - this.previousYaw) / dt * .18, -.95, .95), 16, dt);
      this.previousYaw = yaw;
    }
    this.forward.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    this.eye.copy(this.spy.root.position).addScaledVector(up, this.crouch ? 1.22 : 1.65);
    const right = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    if (this.perspective === 0) {
      const distance = lerp(3.65, 2.40, this.aimCamera);
      this.shoulder.copy(this.eye).addScaledVector(right, lerp(.91, .76, this.aimCamera));
      this.shoulder.x += Math.sin(yaw) * distance;
      this.shoulder.z += Math.cos(yaw) * distance;
      this.shoulder.y += .30 - Math.sin(pitch) * .60 + (Number(this.crouch) - this.crouchCamera) * .37;
      this.shoulder.y = Math.max(this.shoulder.y, this.ground + .28);
      if (this.save.deck === 1 && this.currentRamp < 0) this.shoulder.y = Math.min(this.shoulder.y, heights[1] + 2.62);
      const fraction = this.world.obstruction(this.eye, this.shoulder, .17);
      const available = Math.max(.015, fraction - (fraction < 1 ? .055 : 0));
      this.boom = snap || available < this.boom ? available : T.MathUtils.damp(this.boom, available, 18, dt);
      this.camera.position.lerpVectors(this.eye, this.shoulder, this.boom);
    } else {
      this.camera.position.copy(this.eye);
      if (this.perspective === 1) this.camera.position.y +=
        Math.sin(this.activeClock * 11) * Math.min(.022, this.speed * .004) * motion + (Number(this.crouch) - this.crouchCamera) * .17 * motion;
    }
    this.camera.lookAt(this.focus.copy(this.eye).addScaledVector(this.forward, 38));
    if (this.perspective < 2) this.camera.rotateZ(motion * (this.spy.turnLean * -.012 + this.damageFlash * .019));
    const fov = [this.aiming ? 58 : 67, this.aiming ? 57 : 67, 43, opticalFov(this.magnification)][this.perspective];
    if (this.camera.fov !== fov) {
      const next = snap ? fov : T.MathUtils.damp(this.camera.fov, fov, 20, dt);
      this.camera.fov = Math.abs(next - fov) < .04 ? fov : next;
      this.camera.updateProjectionMatrix();
    }
    this.spy.root.visible = this.perspective === 0;
    this.viewWeapon.visible = this.perspective === 1 || this.perspective === 2;
    const kick = this.recoil * 3;
    const punch = Math.max(0, 1 - (this.activeClock - this.lastMelee) * 3.5);
    this.spy.animate(this.activeClock, this.speed, this.crouch, this.aiming || this.activeClock - this.lastFire < .48, kick, punch, false, dt);
    this.spy.displayBaton(this.flags.includes('baton') && punch > .03);
    const bob = this.speed * .0022 * motion;
    const ironSights = this.perspective === 2;
    const reloadProgress = this.reloadAt ? limit((this.activeClock - this.reloadStarted) / (this.reloadAt - this.reloadStarted), 0, 1) : 0;
    const reload = Math.sin(Math.PI * reloadProgress) ** .73;
    const swap = Math.max(0, 1 - (this.activeClock - this.switchAt) / .27) ** 2;
    this.viewWeapon.position.set(ironSights ? 0 : .23 - this.aimCamera * .043,
      (ironSights ? -.143 : -.27) + Math.sin(this.activeClock * 11) * bob - reload * .17 - swap * .15, -.35 + this.recoil * .65);
    this.viewWeapon.rotation.set(-kick - reload * .57 - swap * .26, ironSights ? 0 : -.055, (ironSights ? 0 : Math.sin(this.activeClock * 6) * bob) + reload * .20);
  }
  updateHud() {
    const [objective, hint, point] = this.objective();
    if (this.activeClock >= this.hudAt) {
      this.hudAt = this.activeClock + .094;
      byId('missionLabel').textContent = 'MISSION 0' + (this.save.mission + 1) + ' / ' + missions[this.save.mission].name.toUpperCase();
      byId('objective').textContent = objective;
      byId('objectiveHint').textContent = hint;
      const health = Math.ceil(this.save.health), danger = Math.floor(this.save.danger);
      byId('health').textContent = String(health);
      byId('healthFill').style.width = health + '%';
      byId('healthSupplies').textContent = String(this.save.healthSupplies.length);
      byId('danger').textContent = danger + '%';
      byId('dangerFill').style.width = danger + '%';
      byId('alertState').textContent = states[this.tier].toUpperCase();
      byId('deckLabel').textContent = deckNames[this.save.deck].toUpperCase();
      byId('perspective').textContent = this.fieldGlass ? 'FIELD GLASS' : cameraNames[this.perspective];
      const gun = this.equipped, spec = weapons[gun], mag = this.save.mags[gun] ?? 0;
      byId('weapon').textContent = spec.name;
      byId('ammo').innerHTML = '<b>' + String(mag).padStart(2, '0') + '</b><span>/ ' + this.save.reserve[spec.ammo] +
        '</span><em>' + (this.reloadAt ? 'RELOADING' : mag ? spec.ammo : 'EMPTY') + '</em>';
      byId('slots').innerHTML = this.save.slots.map((id, i) =>
        '<span class="' + (i === this.save.selected ? 'selected' : id ? '' : 'empty') + '" title="' + (id ? weapons[id].type : 'Empty slot') + '">' + (i + 1) + '</span>').join('');
      const awareness = this.guardList.reduce((amount, g) => g.active && !g.dead && g.spec.deck === this.save.deck ? Math.max(amount, g.awareness) : amount, 0);
      byId('warning').textContent = awareness >= 1 ? 'DETECTED' : awareness > .32 ? 'GUARD SUSPICION' : '';
      byId('timer').hidden = !this.timing;
      if (this.timing) {
        const time = ui.clock(Math.ceil(this.save.time));
        byId('timer').textContent = time;
        if (this.mode === 'puzzle') byId('puzzleTime').textContent = time;
      }
    }
    if (this.activeClock >= this.toastUntil) byId('toast').textContent = '';
    if (this.activeClock >= this.chapterUntil) byId('chapter').hidden = true;
    if (this.activeClock >= this.radioUntil) byId('radio').hidden = true;
    const scope = byId('scope');
    scope.hidden = this.perspective !== 3;
    scope.classList.toggle('hit', this.activeClock < this.hitFlash);
    if (this.perspective === 3) {
      const label = (this.fieldGlass ? 'FIELD GLASS' : 'HERON M7') + ' / ' + this.magnification + '×' + (this.steadyOptics ? ' / STEADY' : '');
      if (label !== this.opticalHud) {
        this.opticalHud = label;
        byId('scopeReadout').textContent = label;
      }
    }
    byId('reticle').hidden = this.perspective === 3;
    byId('reticle').classList.toggle('hit', this.activeClock < this.hitFlash);
    const stress = this.save.health < 30 ? .19 + Math.sin(this.activeClock * 4.3) * .06 : 0;
    byId('damage').style.opacity = String(Math.max(stress, this.damageFlash * .63));
    this.markers.hidden = true;
    if (point?.deck === this.save.deck && this.currentRamp < 0 && !this.catwalk && this.perspective !== 3) {
      const spot = new T.Vector3(point.x, heights[point.deck] + 1.35, point.z);
      const offset = spot.clone().sub(this.camera.position);
      const distance = Math.hypot(point.x - this.save.x, point.z - this.save.z);
      if (distance > 2.1 && offset.dot(this.camera.getWorldDirection(new T.Vector3())) > 0) {
        spot.project(this.camera);
        if (Math.abs(spot.x) < .92 && Math.abs(spot.y) < .83) {
          this.markers.hidden = false;
          this.markers.style.left = (spot.x + 1) * 50 + '%';
          this.markers.style.top = (1 - spot.y) * 50 + '%';
          this.markers.innerHTML = '<i></i>' + Math.round(distance) + ' m';
        }
      }
    }
  }
  drawMap(big = false) {
    const target = this.objective()[2];
    paintMap(byId<HTMLCanvasElement>(big ? 'largeMap' : 'mini'), this.world, this.save, big ? this.mapDeck : this.save.deck, target,
      this.flags.includes('radio') ? this.signals : [], !big);
  }
  simulate(dt: number) {
    this.activeClock += dt;
    this.save.stats.seconds += dt;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.1);
    this.recoil = Math.max(0, this.recoil - dt * .38);
    this.noise = this.noise.filter(n => n.until > this.activeClock);
    if (this.timing) {
      this.save.time -= dt;
      if (this.save.time <= 0) { this.fail('The isolation window closed'); return; }
    }
    if (this.playing) {
      this.panWithKeys(dt);
      this.move(dt);
    } else this.speed = 0;
    this.updateCamera(dt);
    this.audio.listener(this.eye, this.forward, this.save.deck, this.save.danger, this.currentRamp < 0,
      this.timing ? this.save.time : undefined);
    if (this.playing && this.firing && (this.equipped === 'smg' || this.equipped === 'rifle')) this.fire();
    if (this.reloadAt && this.activeClock >= this.reloadAt) {
      const id = this.equipped, spec = weapons[id], mag = this.save.mags[id] ?? 0;
      const amount = Math.min(spec.cap - mag, this.save.reserve[spec.ammo]);
      this.save.mags[id] = mag + amount;
      this.save.reserve[spec.ammo] -= amount;
      this.reloadAt = 0;
      this.audio.texture(.10, 2100, .20, this.eye, true);
    }
    updateGuards(this, dt);
    if (this.mode !== 'play' && this.mode !== 'puzzle') return;
    for (const { figure, flag, releaseAt } of this.hostages) {
      const release = releaseAt === undefined ? Infinity : this.activeClock - releaseAt;
      figure.ambient = release < 2.1 ? 'release' : !this.flags.includes(flag) ? 'wait' : 'off';
      const dx = this.save.x - figure.root.position.x, dz = this.save.z - figure.root.position.z;
      const near = Math.abs(this.ground - figure.root.position.y) < 2 && Math.hypot(dx, dz) < 4.7;
      const angle = Math.atan2(-dx, -dz) - figure.root.rotation.y;
      figure.turnHead(near ? limit(Math.atan2(Math.sin(angle), Math.cos(angle)), -.72, .72) : Math.sin(this.activeClock * 1.3) * .18);
      figure.animate(this.activeClock, 0, flag !== 'captain' && !this.flags.includes(flag), false, 0, 0, false, dt);
    }
    this.impactEffects.update(dt);
    if (this.playing) this.updateInteraction();
    if (this.save.health < 24 && Math.floor(this.activeClock * 1.25) !== Math.floor((this.activeClock - dt) * 1.25))
      this.audio.tone(62, 49, .18, .062);
    for (const effect of this.effects) if (effect.expires < this.activeClock) this.removeEffect(effect.object);
    this.effects = this.effects.filter(e => e.expires >= this.activeClock);
    if (this.activeClock >= this.nextSignal) {
      this.nextSignal = this.activeClock + 1.3;
      this.signals = snapshot(this.guardList, this.activeClock);
    }
    if (this.activeClock >= this.nextMap) {
      this.nextMap = this.activeClock + .17;
      this.drawMap();
    }
    if (this.tier >= 1 && this.activeClock > this.lastChatter + 24) {
      this.comms(this.save.mission === 3 ? 'Cargo detail, confirm the Bay 06 seals.' : this.tier >= 3 ? 'Stay on station. Keep the access routes covered.' : 'Report in. Something’s wrong below deck.');
    }
    if (this.mode === 'puzzle' && this.puzzleError && this.activeClock > this.puzzleReset) {
      this.puzzleError = false;
      this.showPuzzle();
    }
    this.updateHud();
  }
  private animateInterview() {
    this.interviewDrawAt = this.clock + 1 / 12;
    const contact = this.hostages.find(item => item.flag === this.interview);
    if (!contact) return;
    const { figure } = contact;
    figure.ambient = 'speak';
    figure.speech = Math.max(0, 1 - (this.clock - this.interviewReplyAt) * .55);
    const yaw = Math.atan2(figure.root.position.x - this.save.x, figure.root.position.z - this.save.z);
    figure.root.rotation.y = yaw;
    figure.turnHead(0);
    figure.animate(this.clock, 0, false, false, 0, 0, false, 1 / 12);
    this.camera.position.copy(figure.root.position);
    this.camera.position.x -= Math.sin(yaw + .43) * 2.18;
    this.camera.position.z -= Math.cos(yaw + .43) * 2.18;
    this.camera.position.y += 1.65;
    this.focus.copy(figure.root.position).addScaledVector(up, 1.38);
    const unobstructed = this.world.obstruction(this.focus, this.camera.position, .08);
    if (unobstructed < 1) this.camera.position.lerp(this.focus, 1 - Math.max(.12, unobstructed - .1));
    this.camera.lookAt(this.focus);
    if (innerWidth > 700) this.camera.rotateY(.17);
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
    this.spy.root.visible = false;
  }
  cinematic() {
    const t = this.clock - this.cinematicStart, insertion = this.mode === 'insertion';
    if (this.camera.fov !== 67) {
      this.camera.fov = 67;
      this.camera.updateProjectionMatrix();
    }
    this.helo.rotor.rotation.y = this.clock * 49;
    this.spy.root.visible = true;
    if (insertion) {
      this.camera.position.set(8.8 - t * 1.1, 7.6 - t * .90, 42.1 - t * 1.15);
      this.camera.lookAt(0, 1.05, 30.1 - t * .49);
      this.helo.root.position.set(4 + t * 4.8, 6 + t * .83, 34 + t * 2.1);
      this.helo.root.rotation.y = -1.82;
      if (t > 3.8) this.beginPlay();
    } else {
      this.camera.position.set(-8 + t * .92, 3.5 + t * .7, -48.5 + t * .3);
      this.camera.lookAt(.55 + t * .52, 1.65 + t * .73, -57 - t * .65);
      const climb = Math.max(0, t - 2.4);
      this.helo.root.position.set(.8 + Math.max(0, 2 - t) * 5 + climb * .85, 2.45 + Math.max(0, 2 - t) * 1.8 + climb * 1.65, -58.4 - climb * 3.1);
      this.helo.root.rotation.y = -.20 - climb * .25;
      if (t > 2.35) this.spy.root.visible = false;
      if (t > 6.4) this.showResults();
    }
  }
  frame = (timestamp: number) => {
    requestAnimationFrame(this.frame);
    const dt = this.lastFrame ? Math.min(.08, (timestamp - this.lastFrame) / 1000) : .016;
    this.lastFrame = timestamp;
    this.clock += dt;
    const interactive = this.mode === 'play' || this.mode === 'puzzle';
    const cinema = this.mode === 'insertion' || this.mode === 'extraction';
    const speaking = this.mode === 'interview' && this.clock >= this.interviewDrawAt;
    if (speaking) this.animateInterview();
    if (this.renderBudget.observe(timestamp, interactive || cinema, this.settings.quality)) this.updateResolution();
    if (interactive) this.simulate(dt);
    if (cinema) this.cinematic();
    if (interactive || cinema || speaking || this.needsRender) {
      this.needsRender = false;
      this.world.update(this.clock, dt, this.tier, this.settings.quality, this.camera.position, this.flags.includes('disarmed'));
      const range = this.perspective === 3 ? 100 : 46;
      const view = this.camera.position;
      // Through the port opening the crew deck can be seen from the stern.
      const crewInView = view.y < -1 || (Math.abs(view.x + 10.65) < 5.4 && view.z > 21 && view.z < 35);
      for (const guard of this.guardList) {
        const position = guard.position;
        const close = Math.abs(position.y - this.camera.position.y) < 7 && position.distanceToSquared(this.camera.position) < range * range;
        guard.figure.root.visible = close && (guard.spec.deck !== 1 || crewInView)
          && (guard.active || guard.dead && this.save.drops.some(drop => drop[0] === guard.spec.id));
      }
      for (const { figure, flag } of this.hostages) figure.root.visible = flag === 'captain' || crewInView;
      const renderer = this.renderer;
      renderer.render(this.world.scene, this.camera);
      if (interactive && this.viewWeapon.visible) {
        renderer.clearDepth();
        renderer.autoClear = false;
        renderer.render(this.view, this.viewCamera);
        renderer.autoClear = true;
      }
    }
  };
}

try { new Game(); } catch (error) {
  console.error(error);
  const node = byId('unsupported');
  node.hidden = false;
  node.textContent = 'Dead Freight requires a desktop browser with WebGL 2 enabled.';
}
