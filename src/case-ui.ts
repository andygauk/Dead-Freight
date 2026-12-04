import { canPublish, connections, evidence, people, publicProof, questions, sources, type CaseFile, type EvidenceId, type EvidenceKind, type Person } from './case-file';
import type { Save } from './data';
import { overlay } from './ui';

const evidenceKinds: EvidenceKind[] = ['Documents', 'Intercepts', 'Observations', 'Findings'];
export const tabs = ['Case Board', 'Evidence', 'People'] as const;
type Tab = typeof tabs[number];
export const stations = {
  tally: {
    title: 'Cargo tally', location: 'WEATHER DECK / PORT AISLE', result: 'match', required: ['manifest', 'seal'],
    instruction: 'Which container holds the machine? Find the double stamp on the seal card, then look up that seal code in the manifest. A correct match opens the forward gate and starts the countdown.',
    options: ['EA–12 / C4', 'CR–07 / K6', 'ML–41 / M2'], order: [1],
    error: 'That container was cleared. Look for the double stamp on the handwritten seal card, then match its code to the manifest.',
  },
  replay: {
    title: 'Security archive', location: 'BRIDGE DECK / WHEELHOUSE', result: 'replay', required: [],
    instruction: 'Put the three frames in order to show how the escorts brought the passengers aboard and covered their tracks.',
    options: ['Wheelhouse · Track deleted', 'Pilot ladder · Escort boards alone', 'Cargo hatch · Escort leads passengers below'], order: [1, 2, 0],
    error: 'The timestamps overlap. Start with the escort boarding alone. The track remains on screen until the final frame.',
  },
  relay: {
    title: 'Bridge relay', location: 'BRIDGE DECK / WHEELHOUSE', result: 'deadletter', required: ['radio', 'codes'],
    instruction: 'Restore the full order from the patrol radio. Choose the channels in the order shown on the engine-room card.',
    options: ['WAKE', 'LANTERN', 'HARBOR'], order: [2, 1, 0],
    error: 'The fragments slipped out of phase. Recheck the opening channel on the maintenance card.',
  },
} satisfies Record<string, { title: string; location: string; result: EvidenceId; required: EvidenceId[]; instruction: string; options: string[]; order: number[]; error: string }>;
export type Station = keyof typeof stations;

function shell(kicker: string, title: string, inner: string, variant = '', exit = 'Return to Operation', footer = '') {
  const active = document.activeElement instanceof HTMLButtonElement ? document.activeElement.dataset : undefined;
  const previous = active ? { action: active.action, value: active.value } : undefined;
  overlay.className = `modal-overlay case-overlay ${variant}`;
  overlay.innerHTML = `<section class="panel case-panel" role="dialog" aria-modal="true" aria-labelledby="case-title">
    <header class="case-header"><div class="eyebrow">${kicker}</div><h2 id="case-title">${title}</h2></header>
    ${inner}
    <footer class="case-footer"><button class="outline" data-action="resume">${exit} <kbd>ESC</kbd></button>${footer}</footer>
    </section>`;
  const dialog = overlay.querySelector<HTMLElement>('[role="dialog"]')!;
  dialog.tabIndex = -1;
  const buttons = [...dialog.querySelectorAll<HTMLButtonElement>('button[data-action]:enabled')];
  const previousButton = previous && (buttons.find(button => button.dataset.action === previous.action && button.dataset.value === previous.value)
    ?? buttons.find(button => button.dataset.action === previous.action));
  (previousButton || dialog).focus({ preventScroll: true });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const items = [...dialog.querySelectorAll<HTMLElement>('button:enabled, summary')];
    const end = event.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== end && !(event.shiftKey && document.activeElement === dialog)) return;
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0])?.focus();
  });
}

function evidenceCard(id: EvidenceId, expanded = true) {
  const entry = evidence[id];
  return `<details class="case-record" ${expanded ? 'open' : ''}><summary><strong>${entry.title}</strong><span>${entry.source}</span></summary><p class="evidence-copy">${entry.text}</p><p class="evidence-use">${entry.use}</p></details>`;
}

function caseBoard(save: Save, selected?: EvidenceId) {
  const { caseFile: file, mission, flags, danger } = save;
  const has = (id: EvidenceId) => file.evidence.includes(id);
  const relayLocked = danger >= 60;
  const clue = (id: EvidenceId, next: string) => has(id) ? evidenceCard(id, false)
    : `<p class="case-missing"><strong>Missing · ${evidence[id].title}</strong><span>${next}</span></p>`;
  const filed = (ids: EvidenceId[]) => ids.filter(has).map(id => evidenceCard(id, false)).join('');
  const group = (id: EvidenceId, title: string, status: string, finding: string, details: string, active: boolean) =>
    ({ id, title, status, finding, details, active });

  const passengerClues: EvidenceId[] = ['radio', 'roster', 'engine', 'bruise', 'voyage'];
  const counted = (['roster', 'bruise', 'voyage', 'replay', 'device'] as const).some(has);
  const passengers = group('radio', 'Who was left off the ship’s roll?', counted ? 'Answered' : 'Open',
    has('device') ? 'The original list names all twelve passengers.' : counted ? 'Twelve passengers were kept off the official roll.' : 'Find proof that extra passengers were aboard.',
    clue('radio', 'Recover a patrol radio near the stern landing ring.')
    + (mission >= 1 ? clue('roster', 'Check the watch board in the galley to count the extra meals.') : '')
    + filed(['engine', 'bruise', 'voyage', 'replay', 'device']),
    selected ? passengerClues.includes(selected) : mission < 2);

  const cargoClues: EvidenceId[] = ['manifest', 'seal', 'inspection', 'match', 'device'];
  const missingCargo = Number(!has('manifest')) + Number(!has('seal'));
  const cargoStatus = has('device') ? 'Stopped' : has('match') ? 'Matched' : missingCargo ? `${missingCargo} missing` : 'Ready to match';
  const cargo = mission >= 3 ? group('manifest', 'Which container holds the machine?', cargoStatus,
    has('device') ? 'The machine in CR–07 is offline.' : has('match') ? 'CR–07 holds the machine. The countdown has started.' : 'The captain flagged a seal. Match it to a container number.',
    clue('manifest', 'Starboard cargo aisle. Look up which container carries each seal code.')
    + clue('seal', 'Port cargo aisle. Find which seal the captain double-stamped.')
    + (has('manifest') && has('seal') && !has('match') ? '<p>Both cargo records are filed. Compare them at the port tally station.</p>' : '')
    + filed(['match', 'device'])
    + (has('inspection') ? evidenceCard('inspection', false) : '<p class="case-optional">Optional check · Use the field glass from the port survey platform to photograph the hoist plate.</p>'),
    selected ? cargoClues.includes(selected) : !has('device')) : null;

  const dispatch = filed(['codes', ...publicProof.dispatch]);
  const witnessProof = publicProof.witnesses.every(has);
  const witnessLead = flags.includes('crewAid') ? 'Ask the deckhand in the crew quarters what she saw, then ask her to sign her account.'
    : 'Find the deckhand in the crew quarters and treat her wrist with the dressing by the intercom.';
  const destination = mission >= 2 ? group('route', 'Where were the passengers being taken?', canPublish(file) ? 'Verified' : has('route') ? 'Needs proof' : 'Open',
    canPublish(file) ? 'The private dock is verified. A public handoff is available at extraction.' : has('route') ? 'The chart points to a private dock. Find proof for a public handoff.' : 'Find the hidden route chart. It shows where the ship was really headed.',
    clue(publicProof.chart, 'Check the navigation drawer in the wheelhouse.')
    + '<h4>Verify the route for a public handoff</h4><p>Pair the chart with the recorded dispatch, or with both the security footage and the deckhand’s statement.</p>'
    + (has('deadletter') || witnessProof ? dispatch + filed([...publicProof.witnesses]) :
      (relayLocked ? '<p class="case-locked">Lockdown has cut the bridge relay. Use the footage and statement.</p>' : dispatch + clue('deadletter', has('codes') ? 'Use the channel card at the bridge relay.' : 'Find the channel card at engine control, then use the bridge relay.'))
      + clue('replay', 'Put the three camera frames in order at the wheelhouse security archive.') + clue('witness', witnessLead)),
    selected ? [publicProof.chart, 'codes', ...publicProof.dispatch, ...publicProof.witnesses].includes(selected) : mission === 2 || has('device')) : null;

  const groups = [passengers, cargo, destination].filter(item => item !== null);
  const active = groups.find(item => item.active) ?? passengers;
  return `<section class="case-board" aria-label="What happened to the missing passengers?">
    <div class="case-questions">${groups.map(item => `<button class="case-question" data-action="case-piece" data-value="${item.id}" aria-pressed="${item === active}" aria-controls="case-clues"><span class="case-status">${item.status}</span><strong>${item.title}</strong><span class="case-finding">${item.finding}</span></button>`).join('')}</div>
    <div class="case-clues" id="case-clues" aria-label="${active.title}" role="region">${active.details}</div>
  </section>`;
}

export function dossier(save: Save, tab: Tab, objective: string, hint: string, selected?: EvidenceId) {
  const file = save.caseFile;
  const interviewed = (Object.keys(people) as Person[]).filter(id => save.flags.includes(id));
  const connected = connections(file);
  const navigation = `<nav class="case-tabs" aria-label="Dossier sections">${tabs.map((item, index) => `<button data-action="case-tab" data-value="${index}" aria-pressed="${tab === item}">${item}</button>`).join('')}</nav>`;
  let content = '';
  if (tab === 'Case Board') content = `<section class="case-mission"><div class="eyebrow">CURRENT OBJECTIVE</div><h3>${objective}</h3><p>${hint}</p></section>
    ${caseBoard(save, selected)}`;
  if (tab === 'Evidence') content = `<section class="case-links"><h3>Corroborated findings</h3>${connected.length ? `<ul class="case-list">${connected.map(link => `<li>${link.finding}<small>${link.requires.map(id => evidence[id].title).join(' · ')}</small></li>`).join('')}</ul>` : '<p>Related evidence appears here as you find independent accounts.</p>'}</section>
    ${evidenceKinds.map(kind => { const entries = sources.filter(id => evidence[id].kind === kind && file.evidence.includes(id)); return entries.length ? `<section><h3>${kind}</h3>${entries.map(id => evidenceCard(id, false)).join('')}</section>` : ''; }).join('')}`;
  if (tab === 'People') content = interviewed.length ? interviewed.map(id => {
    const person = people[id], transcript = questions[id].filter(question => file.interviews.includes(question.id));
    return `<section class="case-person"><div class="eyebrow">${person.location}</div><h3>${person.role} · ${person.name}</h3><p>${person.bio}</p>${transcript.map(question => `<details class="case-record"><summary><strong>${question.topic}</strong></summary><p>${question.answer}</p></details>`).join('')}</section>`;
  }).join('') : '<p>No crew contacts on file. Interviews appear here once a crew member has been released.</p>';
  shell('FIELD INTELLIGENCE / BLACKWATER', 'Intelligence Dossier', `${navigation}<div class="case-body">${content}</div>`, '', 'Return to Operation',
    tab === 'Case Board' ? '<button class="case-text-button" data-action="case-map">Open ship map</button>' : '');
}

export function documentScreen(id: EvidenceId) {
  const entry = evidence[id];
  shell('FIELD INTELLIGENCE / SOURCE COPY', entry.title, `<div class="case-body"><p class="eyebrow">${entry.source}</p><p class="case-copy evidence-copy">${entry.text}</p><p class="evidence-use">${entry.use}</p><button class="case-text-button" data-action="open-case" data-value="${id}">See where this fits</button></div>`);
}

export function dialogue(person: Person, save: Save, selected?: string) {
  const character = people[person];
  const file = save.caseFile;
  const options = questions[person];
  const reply = options.find(question => question.id === selected);
  const aid = save.flags.includes('crewAid');
  shell(character.location, `${character.role} · ${character.name}`, `<div class="case-body">
    <blockquote aria-live="polite">${reply?.answer ?? (person === 'crew2' ? aid ? '“I can talk now. What do you need?”' : '“My wrist. There’s a dressing kit down the passage, by the intercom.”' : person === 'crew' ? '“Keep the lights down. What do you need?”' : '“The crew comes off this ship with us. Ask what you need.”')}</blockquote>
    <div class="case-options">${options.map(question => {
      const missing = question.requires?.some(id => !file.evidence.includes(id));
      const needsAid = question.id === 'mara-testimony' && !aid;
      const why = needsAid ? 'Treat her wrist with the dressing from the passage' : missing ? question.lead : '';
      return `<button data-action="question" data-value="${question.id}" ${why ? 'disabled' : ''} ${selected === question.id ? 'class="chosen"' : ''}>${question.topic}<small>${why ?? ''}${file.interviews.includes(question.id) ? 'Recorded' : ''}</small></button>`;
    }).join('')}${person === 'crew2' && !aid ? `<button data-action="give-aid" ${save.flags.includes('dressing') ? '' : 'disabled'}>Treat the deckhand’s wrist<small>${save.flags.includes('dressing') ? 'Dressing kit ready' : 'Find the dressing kit beside the crew-deck intercom'}</small></button>` : ''}</div></div>`, 'interview-overlay', 'Leave Conversation');
}

const frameFigures = ['<i class="monitor"></i><i class="actor lead"></i><i class="actor"></i>', '<i class="ladder"></i><i class="actor lead"></i>', '<i class="hatch"></i><i class="actor lead"></i><i class="actor"></i><i class="actor"></i><i class="actor"></i>'];
export function stationScreen(id: Station, file: CaseFile, entered: number[], error: boolean, locked = false) {
  const station = stations[id];
  if (file.evidence.includes(station.result)) { documentScreen(station.result); return; }
  if (locked) {
    shell(station.location, station.title, '<div class="case-body"><p class="case-locked">Lockdown has cut the live channel. The security archive still runs on its local recorder.</p></div>');
    return;
  }
  const missing = station.required.filter(item => !file.evidence.includes(item));
  const sourcesMarkup = station.required.map(item => file.evidence.includes(item) ? evidenceCard(item) : `<p class="case-missing"><strong>Missing · ${evidence[item].title}</strong><span>${evidence[item].source}</span></p>`).join('');
  const controls = missing.length ? '' : `<div class="case-options ${id === 'replay' ? 'camera-frames' : ''}">${station.options.map((option, index) => `<button data-action="case-choice" data-value="${index}" ${entered.includes(index) ? 'disabled class="chosen"' : ''}>${id === 'replay' ? `<span class="camera-frame frame-${index}" aria-hidden="true">${frameFigures[index]}</span>` : ''}${option}${entered.includes(index) ? `<small>Placed ${entered.indexOf(index) + 1}</small>` : ''}</button>`).join('')}</div>`;
  shell(station.location, station.title, `<div class="case-body"><p>${station.instruction}</p>${sourcesMarkup ? `<div class="case-station-sources">${sourcesMarkup}</div>` : ''}
    ${controls}<p class="case-feedback" role="status">${error ? station.error : entered.length ? `Sequence · ${entered.length} of ${station.order.length}` : ''}</p></div>`);
}

export function handoff(file: CaseFile, tier: number) {
  const ready = canPublish(file);
  const relay = tier >= 3 ? 'Lockdown has cut the live relay. The flight recorder will carry whichever packet you choose.' : 'The beacon can relay the packet to the waiting flight crew.';
  shell('BOW / EXTRACTION BEACON', 'Evidence handoff', `<div class="case-body"><p>You recovered the passenger list. ${relay} Choose who receives the evidence.</p><div class="case-options">
    <button data-action="handoff" data-value="sealed">Seal the file with Control<small>Send a discreet rescue boat for the passengers and move the witnesses to safety.</small></button>
    <button data-action="handoff" data-value="public" ${ready ? '' : 'disabled'}>Send copies to the port authority<small>${ready ? 'Send a public rescue boat and close the private dock. The witnesses’ names stay protected.' : 'Needs the hidden route chart plus the dispatch, or the chart plus both the security footage and the deckhand’s statement.'}</small></button>
    </div>${ready ? '' : '<button class="case-text-button" data-action="open-case" data-value="route">Review the missing proof</button>'}</div>`, '', 'Return to the ship');
}
