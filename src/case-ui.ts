import { canPublish, caseNotes, connections, evidence, people, questions, sources, type CaseFile, type EvidenceId, type EvidenceKind, type Person } from './case-file';
import type { Save } from './data';
import { overlay } from './ui';

const evidenceKinds: EvidenceKind[] = ['Documents', 'Intercepts', 'Observations', 'Findings'];
type Tab = 'Briefing' | 'Evidence' | 'People';
export const tabs: Tab[] = ['Briefing', 'Evidence', 'People'];
export const stations = {
  tally: {
    title: 'Cargo tally', location: 'WEATHER DECK / PORT AISLE', result: 'match', required: ['manifest', 'seal'],
    instruction: 'Match the bridge’s recall stamp to the container carrying it. Review both records before choosing. A correct match starts the isolation countdown.',
    options: ['EA–12 / C4', 'CR–07 / K6', 'ML–41 / M2'], order: [1],
    error: 'That consignment was cleared. Look for the double stamp on the handwritten seal card.',
  },
  replay: {
    title: 'Security archive', location: 'BRIDGE DECK / WHEELHOUSE', result: 'replay', required: [],
    instruction: 'Restore the recorder’s sequence. Each camera kept a single frame. Use the deck markings and the status of the bridge display to put them in order.',
    options: ['Wheelhouse · Track deleted', 'Pilot ladder · Escort boards alone', 'Cargo hatch · Escort leads passengers below'], order: [1, 2, 0],
    error: 'The timestamps overlap. Start with the escort boarding alone. The track remains on screen until the final frame.',
  },
  relay: {
    title: 'Dead-letter relay', location: 'BRIDGE DECK / WHEELHOUSE', result: 'deadletter', required: ['radio', 'codes'],
    instruction: 'The field watch cached a broken dispatch. Route its three fragments through the channel names in the order written on the engine-room card.',
    options: ['WAKE', 'LANTERN', 'HARBOR'], order: [2, 1, 0],
    error: 'The fragments slipped out of phase. Recheck the opening channel on the maintenance card.',
  },
} satisfies Record<string, { title: string; location: string; result: EvidenceId; required: EvidenceId[]; instruction: string; options: string[]; order: number[]; error: string }>;
export type Station = keyof typeof stations;

function shell(kicker: string, title: string, inner: string, variant = '', exit = 'Return to Operation') {
  const active = document.activeElement instanceof HTMLButtonElement ? document.activeElement.dataset : undefined;
  const previous = active ? { action: active.action, value: active.value } : undefined;
  overlay.className = `modal-overlay case-overlay ${variant}`;
  overlay.innerHTML = `<section class="panel case-panel" role="dialog" aria-modal="true" aria-labelledby="case-title">
    <header class="case-header"><div class="eyebrow">${kicker}</div><h2 id="case-title">${title}</h2></header>
    ${inner}
    <footer class="case-footer"><button class="outline" data-action="resume">${exit} <kbd>ESC</kbd></button></footer>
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
  return `<details class="case-record" ${expanded ? 'open' : ''}><summary><span>${entry.source}</span><strong>${entry.title}</strong></summary><p>${entry.text}</p></details>`;
}

export function dossier(save: Save, tab: Tab, objective: string, hint: string) {
  const file = save.caseFile;
  const { leads, pins, interviewed } = caseNotes(file, save.flags, save.mission, save.danger);
  const openLeads = leads.filter(lead => lead !== hint);
  const connected = connections(file);
  const counts = [openLeads.length, file.evidence.length, interviewed.length];
  const navigation = `<nav class="case-tabs" aria-label="Dossier sections">${tabs.map((item, index) => `<button data-action="case-tab" data-value="${index}" aria-pressed="${tab === item}">${item}<span>${counts[index]}</span></button>`).join('')}</nav>`;
  let content = '';
  if (tab === 'Briefing') content = `<section class="case-mission"><div class="eyebrow">CURRENT OBJECTIVE</div><h3>${objective}</h3><p>${hint}</p></section>
    <div class="case-columns"><section><h3>Open questions</h3>${openLeads.length ? `<ul class="case-list">${openLeads.map(lead => `<li>${lead}</li>`).join('')}</ul>` : '<p>Follow the current mission objective.</p>'}</section>
    <section><h3>Known locations</h3>${pins.length ? `<ul class="case-list">${pins.map(pin => `<li>${pin.label}</li>`).join('')}</ul><button class="case-text-button" data-action="case-map">Open ship map</button>` : '<p>Recover a radio to identify stations aboard the Blackwater.</p>'}</section></div>`;
  if (tab === 'Evidence') content = `<section class="case-links"><h3>Corroborated findings</h3>${connected.length ? `<ul class="case-list">${connected.map(link => `<li>${link.finding}<small>${link.requires.map(id => evidence[id].title).join(' · ')}</small></li>`).join('')}</ul>` : '<p>Related evidence appears here as you find independent accounts.</p>'}</section>
    ${evidenceKinds.map(kind => { const entries = sources.filter(id => evidence[id].kind === kind && file.evidence.includes(id)); return entries.length ? `<section><h3>${kind}</h3>${entries.map(id => evidenceCard(id, false)).join('')}</section>` : ''; }).join('')}`;
  if (tab === 'People') content = interviewed.length ? interviewed.map(id => {
    const person = people[id], transcript = questions[id].filter(question => file.interviews.includes(question.id));
    return `<section class="case-person"><div class="eyebrow">${person.position}</div><h3>${person.name}</h3><p>${person.bio}</p>${transcript.map(question => `<details class="case-record"><summary><strong>${question.topic}</strong></summary><p>${question.answer}</p></details>`).join('')}</section>`;
  }).join('') : '<p>No crew contacts on file. Interviews appear here once a crew member has been released.</p>';
  shell('FIELD INTELLIGENCE / BLACKWATER', 'Intelligence Dossier', `${navigation}<div class="case-body">${content}</div>`);
}

export function documentScreen(id: EvidenceId) {
  shell('FIELD INTELLIGENCE / SOURCE COPY', evidence[id].title, `<div class="case-body"><p class="eyebrow">${evidence[id].source}</p><p class="case-copy">${evidence[id].text}</p><button class="case-text-button" data-action="open-case">Read in dossier</button></div>`);
}

export function dialogue(person: Person, save: Save, selected?: string) {
  const character = people[person];
  const file = save.caseFile;
  const options = questions[person];
  const reply = options.find(question => question.id === selected);
  const aid = save.flags.includes('crewAid');
  shell(character.position, character.name, `<div class="case-body">
    <blockquote aria-live="polite">${reply?.answer ?? (person === 'crew2' ? aid ? '“I can talk now. What do you need?”' : '“My wrist. There’s a dressing kit down the passage, by the intercom.”' : person === 'crew' ? '“Keep the lights down. What do you need?”' : '“The crew comes off this ship with us. Ask what you need.”')}</blockquote>
    <div class="case-options">${options.map(question => {
      const missing = question.requires?.some(id => !file.evidence.includes(id));
      const needsAid = question.id === 'mara-testimony' && !aid;
      const why = needsAid ? 'Mara needs a dressing from the passage' : missing ? question.lead : '';
      return `<button data-action="question" data-value="${question.id}" ${why ? 'disabled' : ''} ${selected === question.id ? 'class="chosen"' : ''}>${question.topic}<small>${why ?? ''}${file.interviews.includes(question.id) ? 'Recorded' : ''}</small></button>`;
    }).join('')}${person === 'crew2' && !aid ? `<button data-action="give-aid" ${save.flags.includes('dressing') ? '' : 'disabled'}>Dress Mara’s wrist<small>${save.flags.includes('dressing') ? 'Dressing kit ready' : 'Find the dressing kit beside the crew-deck intercom'}</small></button>` : ''}</div></div>`, 'interview-overlay', 'Leave Conversation');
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
  const sourcesMarkup = station.required.map(item => file.evidence.includes(item) ? evidenceCard(item, id === 'tally') : `<p class="case-locked">Source needed · ${evidence[item].title} / ${evidence[item].source}</p>`).join('');
  const controls = missing.length ? '' : `<div class="case-options ${id === 'replay' ? 'camera-frames' : ''}">${station.options.map((option, index) => `<button data-action="case-choice" data-value="${index}" ${entered.includes(index) ? 'disabled class="chosen"' : ''}>${id === 'replay' ? `<span class="camera-frame frame-${index}" aria-hidden="true">${frameFigures[index]}</span>` : ''}${option}${entered.includes(index) ? `<small>Placed ${entered.indexOf(index) + 1}</small>` : ''}</button>`).join('')}</div>`;
  shell(station.location, station.title, `<div class="case-body"><p>${station.instruction}</p>${sourcesMarkup}
    ${controls}<p class="case-feedback" role="status">${error ? station.error : entered.length ? `Sequence · ${entered.length} of ${station.order.length}` : ''}</p></div>`);
}

export function handoff(file: CaseFile, tier: number) {
  const ready = canPublish(file);
  const relay = tier >= 3 ? 'Lockdown has cut the live relay. The flight recorder will carry whichever packet you choose.' : 'The beacon can relay the packet to the waiting flight crew.';
  shell('BOW / EXTRACTION BEACON', 'Evidence handoff', `<div class="case-body"><p>The device is isolated. ${relay} Choose who receives the evidence.</p><div class="case-options">
    <button data-action="handoff" data-value="sealed">Seal the file with Control<small>Send a discreet launch for the passengers and move the witnesses before releasing the evidence.</small></button>
    <button data-action="handoff" data-value="public" ${ready ? '' : 'disabled'}>Send copies to the port authority<small>${ready ? 'Trigger a public search and freeze access to the salvage berth. The witnesses’ names stay in your custody.' : 'Needs the second destination and either the dispatch or both the archive and Mara’s statement.'}</small></button>
    </div></div>`, '', 'Return to the ship');
}
