import { conclusion } from './case-file';
import { controls, deckNames, difficulties, missions, type Difficulty, type Settings, type Save } from './data';

export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;
export const overlay = byId('overlay');
const icon = (shape: string, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
const logo = icon('<path d="M12 2.8 21.2 12 12 21.2 2.8 12z"/><path d="M7.4 12h9.2M12 7.4v9.2"/><circle cx="12" cy="12" r="2.2"/>', 23);
const audio = icon('<path d="M4 10v4h4l4 3V7l-4 3H4zM16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>', 17);
const gear = icon('<path d="M4 7h16M4 12h16M4 17h16"/><path d="M8 5v4m8 1v4m-6 1v4"/>', 17);
const keyboard = icon('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M6 10h1m3 0h1m3 0h1m3 0h1M6 14h1m3 0h4m3 0h1"/>', 17);
const add = icon('<path d="M9 12h6m-3-3v6"/><circle cx="12" cy="12" r="8"/>', 18);
const resume = icon('<path d="M9 6v12l9-6z"/>', 17);
const briefingAudio = import.meta.glob<string>('./assets/control-briefing.mp3', { eager: true, import: 'default', query: '?url' })['./assets/control-briefing.mp3'];
const briefingTranscript = [
  'This is Control. Three hours ago, the Blackwater stopped answering. Its last message came from the crew: “There are people aboard who aren’t on the ship’s list.”',
  'We lost contact before they could tell us more. Find the crew and work out who the ship is hiding.',
  'You’ll land at the stern. Pick up a patrol radio first. It’ll get you below deck, and you might hear something worth following up.',
];

function buttons() {
  return `<button data-action="controls" class="small-button">${keyboard} Controls</button><button data-action="settings" class="small-button">${gear} Settings</button>`;
}
function masthead() {
  return `<header class="masthead"><span class="brand">${logo}<span>FIELD OPERATIONS</span></span><span class="classification"><i></i> KEYBOARD + MOUSE</span></header>`;
}
function footer(sound: boolean) {
  return `<footer class="menu-footer"><span>MV BLACKWATER <b> / </b> NORTH ATLANTIC</span><button class="sound-toggle" data-action="audio" aria-pressed="${sound}">${audio} Audio ${sound ? 'on' : 'off'}</button></footer>`;
}
export function menu(checkpoint: Save | undefined, settings: Settings, sound: boolean) {
  overlay.className = 'main-menu';
  overlay.innerHTML = `<div class="menu-veil"></div><div class="menu-frame">${masthead()}
    <main class="menu-content">
      <div class="eyebrow operation"><span></span> LICENCE TO THINK / V5.2</div>
      <h1>DEAD <span>FREIGHT</span></h1>
      <p>The MV Blackwater has gone dark. Rescue its crew and find out why someone is hiding passengers from the ship’s records.</p>
      <div class="menu-actions">
        <button class="primary" data-action="new">${resume}<span>New Operation</span></button>
        <button class="outline" data-action="continue" ${checkpoint ? '' : 'disabled'}>${add}<span>Continue Operation</span>${checkpoint ? '' : '<small>NO CHECKPOINT</small>'}</button>
        <div class="small-actions">${buttons()}</div>
      </div>
      <div class="menu-difficulty"><label for="menuDifficulty">DIFFICULTY</label>
        <select id="menuDifficulty" data-setting="difficulty" aria-label="Difficulty">${Object.keys(difficulties).map(value => `<option ${settings.difficulty === value ? 'selected' : ''}>${value}</option>`).join('')}</select>
      </div>
    </main>
    <div class="target-label"><b>STERN INSERTION</b><i></i></div>
    ${footer(sound)}
  </div>`;
}
export function briefingScreen() {
  overlay.className = 'modal-overlay briefing-overlay';
  overlay.innerHTML = `<section class="panel briefing-panel" role="dialog" aria-modal="true" aria-labelledby="briefing-title">
    <div class="briefing-ship"><span>MV BLACKWATER</span><small>NORTH ATLANTIC</small></div>
    <div class="briefing-content">
      <header><p class="eyebrow">INCOMING TRANSMISSION / CONTROL</p><h2 id="briefing-title" tabindex="-1">Mission Briefing</h2></header>
      <div class="briefing-transcript" role="group" aria-label="Briefing transcript">${briefingTranscript.map(line => `<p>${line}</p>`).join('')}</div>
      ${briefingAudio ? `<audio controls preload="metadata" src="${briefingAudio}" aria-label="Control’s briefing"></audio><p class="briefing-error" role="status" hidden>Briefing audio is unavailable. You can read the transcript and proceed to insertion.</p>` : ''}
      <div class="briefing-actions"><button class="primary" data-action="insert">${resume}<span>Begin Insertion</span></button><button class="outline" data-action="menu">Main Menu</button></div>
    </div>
  </section>`;
  byId('briefing-title').focus({ preventScroll: true });
  return overlay.querySelector('audio');
}
export function screen(kicker: string, title: string, inner: string, returnAction = 'back', returnLabel = 'Back') {
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<section class="panel"><header><div class="eyebrow">${kicker}</div><h2>${title}</h2></header>${inner}
    ${returnAction ? `<button class="outline back" data-action="${returnAction}">${returnLabel}</button>` : ''}</section>`;
}
export function controlsScreen() {
  screen('FIELD MANUAL', 'Controls', `<div class="control-grid">${controls.map(([key, action]) => `<div><kbd>${key}</kbd><span>${action}</span></div>`).join('')}</div><p class="panel-note">Use the mouse or arrow keys to turn and aim. Escape pauses and releases the mouse.</p>`);
}
export function settingsScreen(settings: Settings) {
  screen('SYSTEM OPTIONS', 'Settings', `<div class="settings-grid">
    <label for="quality">Graphics quality</label><select id="quality" data-setting="quality">${['Low', 'Balanced', 'High'].map(q => `<option ${q === settings.quality ? 'selected' : ''}>${q}</option>`).join('')}</select>
    <label for="sensitivity">Mouse sensitivity</label><div class="slider"><input id="sensitivity" data-setting="sensitivity" type="range" min=".35" max="2.5" step=".05" value="${settings.sensitivity}"><output id="sensOut">${settings.sensitivity.toFixed(2)}</output></div>
    <label for="motion">Camera motion</label><div class="slider"><input id="motion" data-setting="motion" type="range" min="0" max="1" step=".05" value="${settings.motion}"><output id="motionOut">${Math.round(settings.motion * 100)}%</output></div>
    <label for="volume">Audio volume</label><div class="slider"><input id="volume" data-setting="volume" type="range" min="0" max="1" step=".05" value="${settings.volume}"><output id="volumeOut">${Math.round(settings.volume * 100)}%</output></div></div><p class="panel-note">Balanced and High lower render resolution during sustained frame drops.</p>`);
}
export function pauseScreen(save: Save, message?: string, keyboardOption = false) {
  screen('OPERATION SUSPENDED', 'Paused', `<p class="panel-note">Mission ${save.mission + 1} / ${missions[save.mission].name}</p>${message ? `<p class="panel-note" role="status">${message}</p>` : ''}<div class="pause-actions">
    <button class="primary" data-action="resume">${resume}<span>Resume Operation</span></button>${keyboardOption ? '<button class="outline" data-action="keyboard-camera">Use Keyboard Camera</button>' : ''}<div class="small-actions">${buttons()}</div>
    <button class="outline" data-action="menu">Main Menu</button></div>`, '');
}
export function mapScreen(deck: number) {
  overlay.className = 'modal-overlay map-overlay';
  overlay.innerHTML = `<section class="panel map-panel"><header><div class="eyebrow">MV BLACKWATER</div><h2>Ship Map</h2></header>
    <div class="deck-tabs">${deckNames.map((name, i) => `<button data-action="deck" data-deck="${i}" class="${i === deck ? 'active' : ''}">${name}</button>`).join('')}</div>
    <div class="chart"><span class="chart-bow">BOW <b>▲</b></span><canvas id="largeMap" width="540" height="480" aria-label="Overhead ship map"></canvas><span class="chart-stern">STERN</span></div>
    <div class="map-legend"><span><i class="self"></i>You</span><span><i class="target"></i>Objective</span><span><i class="ally"></i>Crew</span><span><i class="threat"></i>Tracked signal</span><span><i class="intelligence"></i>Intel station</span></div>
    <div id="mapIntel"></div><button class="outline back" data-action="resume">Close Map <kbd>M</kbd></button></section>`;
}
export function logScreen(save: Save, objective: string, hint: string) {
  screen('FIELD OPERATIONS', 'Mission Log', `<ol class="mission-list">${missions.map((mission, i) => `<li class="${i === save.mission ? 'current' : ''}"><span>0${i + 1}</span><strong>${mission.name}</strong><small>${i < save.mission ? 'COMPLETE' : i === save.mission ? 'IN PROGRESS' : 'PENDING'}</small></li>`).join('')}</ol>
    <p class="panel-note"><strong>${objective}</strong><br>${hint}</p>`, 'resume', 'Return to Operation');
}
export function failure(reason: string, time: number) {
  screen(reason === 'Signal lost' ? 'OPERATIVE DOWN' : 'DEVICE SIGNAL LOST', 'Operation Failed', `<p class="panel-note">${reason}. Last checkpoint available.</p>
    <p class="stat-time">ELAPSED <strong>${clock(time)}</strong></p><div class="pause-actions"><button class="primary" data-action="restart">Restart Checkpoint</button>
    <button class="outline" data-action="menu">Main Menu</button></div>`, '');
}
export function clock(time: number) {
  return `${Math.floor(Math.max(0, time) / 60).toString().padStart(2, '0')}:${(Math.floor(Math.max(0, time)) % 60).toString().padStart(2, '0')}`;
}
export function results(save: Save) {
  const outcome = conclusion(save.caseFile, save.flags);
  const s = save.stats, accuracy = s.shots ? Math.round(s.hits / s.shots * 100) : 0;
  const score = 100 - save.danger * .55 + s.optional * 3 + Math.min(s.intel, 6) * 1.5 + save.health * .08 - s.shots * .10;
  const rating = score >= 98 ? 'Ghost' : score >= 83 ? 'Specialist' : score >= 66 ? 'Operative' : 'Survivor';
  const rows = [['Completion time', clock(s.seconds)], ['Enemies defeated', s.kills], ['Crew rescued', s.rescues], ['Intelligence collected', s.intel], ['Shots fired', s.shots], ['Accuracy', accuracy + '%'], ['Final danger', Math.round(save.danger) + '%'], ['Optional objectives', s.optional]];
  const chart = deckNames.map((deck, i) => `<figure><canvas id="debrief-${i}" width="150" height="136" role="img" aria-label="${deck} coverage"></canvas><figcaption>${deck}</figcaption></figure>`).join('');
  screen('EXTRACTION CONFIRMED', 'Operation Complete', `<section class="case-outcome"><h3>${outcome.title}</h3><p>${outcome.body}</p></section><div class="rating"><span>PERFORMANCE RATING</span><strong>${rating}</strong></div><dl class="report">${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl><section class="debrief"><h3>Decks explored</h3><div>${chart}</div></section><button class="primary" data-action="menu">Main Menu</button>`, '');
}
export const glyphs = ['◆', '●', '▲', '✦'];
export function puzzleScreen(pattern: number[], progress: number, time: number, error: boolean) {
  overlay.className = 'modal-overlay puzzle-overlay';
  overlay.innerHTML = `<section class="panel puzzle-panel"><div class="eyebrow">CONTAINER CR–07</div><h2>Signal Interlock</h2>
    <p class="panel-note">Repeat the reference sequence to isolate the device. Select a symbol or press <kbd>1</kbd>–<kbd>4</kbd>.</p>
    <div class="puzzle-status"><span id="puzzleTime">${clock(time)}</span><span>${error ? 'SEQUENCE RESET' : progress + ' / ' + pattern.length + ' MATCHED'}</span></div>
    <div class="glyphs reference">${pattern.map((g, i) => `<span class="glyph-${g} ${i < progress ? 'matched' : ''}">${glyphs[g]}</span>`).join('')}</div>
    <div class="glyphs">${glyphs.map((g, i) => `<button class="glyph-${i}" data-action="glyph" data-glyph="${i}" aria-label="${['Diamond', 'Circle', 'Triangle', 'Star'][i]}">${g}</button>`).join('')}</div>
    <button class="outline back" data-action="resume">Leave Panel <kbd>ESC</kbd></button></section>`;
}
