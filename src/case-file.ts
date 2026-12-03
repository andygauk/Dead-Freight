export type EvidenceKind = 'Documents' | 'Intercepts' | 'Observations' | 'Findings';
export type Outcome = 'public' | 'sealed';
export type CaseFile = { evidence: EvidenceId[]; interviews: string[]; outcome?: Outcome };

export const evidence = {
  radio: { title: 'Night watch intercept', kind: 'Intercepts', source: 'Stern · Patrol radio', text: '“The passengers are on the second ledger. Keep the first clean for Port Alder.” The watch retains a short burst for replay once you find the ship’s dead-letter channel.' },
  roster: { title: 'Double watch', kind: 'Documents', source: 'Galley · Watch board', text: 'The evacuation roll ends at twelve. Galley tallies show twenty-four trays, every watch since Keel Point. Someone was feeding twelve people who did not officially exist.' },
  plans: { title: 'Ship diagrams', kind: 'Documents', source: 'Crew quarters · Aft bunk', text: 'Mara marked the service passages in grease pencil. The lane behind the galley joins the holding room. The port cargo aisle has a survey platform.' },
  engine: { title: 'Auxiliary load log', kind: 'Documents', source: 'Engine control · Load monitor', text: '02:16 · Twelve separate loads on the accommodation circuit. 02:21 · Loads moved to cargo loop. 02:23 · Bridge orders a second ledger. Signed I. Sen.' },
  bruise: { title: 'Mara’s cuff tag', kind: 'Observations', source: 'Crew quarters · Mara Venn', text: 'The tag on the broken cuff says Greyhaven Transfers. Mara kept it when she brought water to the unlisted passengers. She can speak on the record if you help her.' },
  replay: { title: 'Three minutes missing', kind: 'Observations', source: 'Wheelhouse · Security archive', text: 'At 02:16 the shadow crew are already aboard. At 02:19 Greyhaven escorts twelve people below. At 02:22 Vale wipes the ship’s track while a Greyhaven officer stands at his shoulder.' },
  voyage: { title: 'Emergency bridge orders', kind: 'Documents', source: 'Wheelhouse · Vale’s credentials', text: 'Original charter: Greyhaven Transfers. Twelve people came aboard at Keel Point under a promise of protection. Vale’s handwritten order says, “Greyhaven diverted the ship and brought its own isolation rig aboard. If I can’t get back to the bridge, recover the people and stop their machine.”' },
  route: { title: 'The second destination', kind: 'Documents', source: 'Wheelhouse · Navigation drawer', text: 'Port Alder is the public destination. The track was changed to Breakwater Nine, a closed salvage berth leased by Greyhaven. The alternative chart lists twelve names, including two Greyhaven auditors.' },
  codes: { title: 'Dead-letter channel card', kind: 'Documents', source: 'Engine control · Maintenance bench', text: 'The crew’s watch uses the channel names in this order: HARBOR opens a recording, LANTERN follows it, WAKE closes it. Printed by I. Sen for the relief watch.' },
  deadletter: { title: 'Order to erase', kind: 'Intercepts', source: 'Dead-letter relay · Wheelhouse', text: 'GREYHAVEN DISPATCH: “At Breakwater Nine, run Undertow against the port registry. The twelve were never aboard. Transfer the auditors before daylight.” CONTROL confirms the dispatch voice matches the ship’s contract signatory.' },
  manifest: { title: 'Public cargo manifest', kind: 'Documents', source: 'Starboard cargo aisle', text: 'EA–12 · C4 · Pump housings · Port Alder. CR–07 · K6 · Navigation equipment · Port Alder. ML–41 · M2 · Medical stores · Port Alder.' },
  seal: { title: 'Handwritten seal card', kind: 'Documents', source: 'Port cargo aisle', text: 'C4 · clear, routine. K6 · double-stamped, bridge recall. M2 · clear, routine. The recall stamp marks the transferred consignment. The container number is on the public manifest.' },
  inspection: { title: 'Greyhaven hoist plate', kind: 'Observations', source: 'Port survey platform · optical capture', text: 'The forward hoist plate reads K6 / GH. Greyhaven physically prepared the same consignment marked for bridge recall. This is independent of the paperwork.' },
  match: { title: 'The recalled consignment', kind: 'Findings', source: 'Cargo tally station · Verified', text: 'K6 is the bridge-recall stamp on CR–07, falsely described as navigation equipment. The forward gate grants access to its isolation interlock.' },
  device: { title: 'Undertow isolated', kind: 'Findings', source: 'CR–07 · Device status', text: 'Undertow was primed to erase the twelve names from the port registry before Greyhaven took custody. Its erase cycle is offline. The rig’s recovery cache contains the original passenger roll and the location of the transfer berth.' },
  witness: { title: 'Mara’s signed statement', kind: 'Findings', source: 'Crew quarters · Mara Venn', text: 'Mara agrees to identify the Greyhaven escorts under protection. She remembers one of them promising the auditors that they would be ashore before the ledger went dark.' },
} satisfies Record<string, { title: string; kind: EvidenceKind; source: string; text: string }>;
export type EvidenceId = keyof typeof evidence;
export const sources = Object.keys(evidence) as EvidenceId[];

export const people = {
  crew: { name: 'Ivo Sen', position: 'Chief engineer · Holding room', bio: 'Keeps a written tally when the bridge stops answering. His logs are the closest thing the Blackwater has to a second witness.' },
  crew2: { name: 'Mara Venn', position: 'Deckhand · Crew quarters', bio: 'Fed the unlisted passengers. She wants them found and wants someone to stay with her long enough to listen.' },
  captain: { name: 'Captain Elin Vale', position: 'Master · Wheelhouse', bio: 'Signed the charter and steered the detour. She wants the passengers back on shore and knows that the records will show her part in the voyage.' },
};
export type Person = keyof typeof people;
type Question = { id: string; topic: string; answer: string; requires?: EvidenceId[]; lead?: string; learns?: EvidenceId };
export const questions: Record<Person, Question[]> = {
  crew: [
    { id: 'sen-watch', topic: 'What changed on your watch?', answer: 'Twelve cabin loads kicked in while half the crew was in the mess. Then the same twelve moved to the cargo circuit. Bridge told me to log it as a pump test. I logged what I saw.' },
    { id: 'sen-relay', topic: 'Where can I hear the rest of the intercept?', answer: 'I clipped the dead-letter channel card by the engine load monitor. Take it to the relay in the wheelhouse. We used it when the bridge started deleting calls.' },
    { id: 'sen-roster', topic: 'The galley fed twenty-four. Who were the other twelve?', answer: 'Ask Mara. I saw loads on a dial. She carried the trays. If she gives you a number, write it down before anyone tells her what it is.', requires: ['roster'], lead: 'Compare the galley tally' },
  ],
  crew2: [
    { id: 'mara-arrival', topic: 'Who came aboard at Keel Point?', answer: 'Twelve people in shore clothes. Two asked to be taken to the harbour office. A Greyhaven man told them they were going nowhere. I pulled this tag off a cuff when I took one of them a blanket.', learns: 'bruise' },
    { id: 'mara-testimony', topic: 'Can I put your account on the record?', answer: 'Put my name on it. Put theirs above mine. And when somebody asks why I waited, tell them I have to see a uniform on the right side of the door first.', requires: ['bruise'], lead: 'Ask Mara about the people she helped', learns: 'witness' },
  ],
  captain: [
    { id: 'vale-charter', topic: 'Who hired the ship?', answer: 'Greyhaven. The contract said protected transfer. I signed the revised course when their escort captain promised the passengers would come out alive. My credentials will open the cargo gate.' },
    { id: 'vale-route', topic: 'Why was Breakwater Nine on the second chart?', answer: 'At Port Alder they would have come ashore in front of a duty clerk. At the salvage berth, Greyhaven owned the gate. I left the names in the drawer because I needed someone else to know them.', requires: ['route'], lead: 'Read the navigation drawer' },
    { id: 'vale-proof', topic: 'The archive shows you erasing our track.', answer: 'Yes. He had a hand on the intercom. I can tell a court what he would have done if I refused. You can show them what I did.', requires: ['replay'], lead: 'Reconstruct the security archive' },
    { id: 'vale-erase', topic: 'Dispatch calls it Undertow. What does it erase?', answer: 'Entries in the port registry. Twelve people walk off my ship and the records say no ship arrived. Greyhaven can call the auditors missing anywhere else. Stop the box and give the people their names back.', requires: ['deadletter'], lead: 'Recover Greyhaven’s dispatch' },
  ],
};

export const caseLocations = {
  roster: { x: -5.55, z: 24.93, deck: 1, label: 'Galley watch board' },
  codes: { x: 5.35, z: 7.62, deck: 1, label: 'Engine maintenance' },
  aid: { x: 5.7, z: 25.3, deck: 1, label: 'Mara’s quarters' },
  route: { x: -4.6, z: 8.22, deck: 2, label: 'Navigation drawer' },
  replay: { x: 0, z: 8.25, deck: 2, label: 'Security archive' },
  relay: { x: 4.6, z: 8.27, deck: 2, label: 'Dead-letter relay' },
  manifest: { x: 5.65, z: -14, deck: 0, label: 'Cargo manifest', hint: 'Find the cargo manifest in the middle starboard aisle.' },
  seal: { x: -10.76, z: -27.8, deck: 0, label: 'Handwritten seal card', hint: 'Find the handwritten seal card in the port cargo aisle.' },
  tally: { x: -10.67, z: -29.22, deck: 0, label: 'Cargo tally' },
  survey: { x: -9.75, z: -22.1, deck: 0, label: 'Survey ladder' },
} as const;

export function caseNotes(file: CaseFile, flags: string[], mission: number, danger = 0) {
  const has = (id: EvidenceId) => file.evidence.includes(id);
  const pins: (keyof typeof caseLocations)[] = [];
  if (mission === 3) {
    if (!has('manifest')) pins.push('manifest');
    if (!has('seal')) pins.push('seal');
    pins.push('tally');
  }
  if (mission >= 1) pins.push('roster', 'codes', 'aid');
  if (mission >= 2) pins.push('route', 'replay', 'relay');
  if (mission >= 3 && !has('inspection')) pins.push('survey');
  const leads = [];
  if (mission === 3 && !has('match')) {
    if (!has('manifest')) leads.push(caseLocations.manifest.hint);
    if (!has('seal')) leads.push(caseLocations.seal.hint);
    if (has('manifest') && has('seal')) leads.push('Both cargo records are filed. Compare them at the port tally station.');
  }
  if (mission >= 1 && !has('roster')) leads.push('Who were the extra passengers? Compare the watch board in the galley.');
  if (mission >= 1 && !has('witness')) leads.push('What did Mara see? Find her in the crew quarters and offer first aid.');
  if (mission >= 2 && !has('replay')) leads.push('When did the ship change course? Reconstruct the wheelhouse security archive.');
  if (mission >= 2 && !has('deadletter')) leads.push(danger >= 60 ? 'Lockdown cut the dead-letter relay. The archive and Mara’s statement can still corroborate the second destination.' : has('codes') ? 'Rebuild the dispatch on the wheelhouse relay using the channel card.' : 'Find the channel card at engine control to recover the full dispatch.');
  if (mission >= 3 && !has('inspection')) leads.push('Use the field glass from the port survey platform to photograph the forward hoist plate.');
  if (has('device') && !file.outcome) leads.push('Choose how to hand off the evidence at the bow beacon.');
  return { leads, pins: pins.map(id => caseLocations[id]), interviewed: Object.keys(people).filter(id => flags.includes(id)) as Person[] };
}

const links: { requires: EvidenceId[]; finding: string }[] = [
  { requires: ['roster', 'engine'], finding: 'Twelve extra meals and twelve extra cabin loads place the same group aboard before the crew was detained.' },
  { requires: ['roster', 'replay'], finding: 'The galley tally corroborates the twelve figures in the archive.' },
  { requires: ['voyage', 'device'], finding: 'Vale’s orders name Greyhaven as the charterer. The intact registry records whom Greyhaven meant to remove.' },
  { requires: ['replay', 'route'], finding: 'The archive shows when Vale altered the track. The second chart establishes where it led.' },
  { requires: ['route', 'deadletter'], finding: 'The secret destination and dispatch establish intent. Breakwater Nine was chosen to receive the unlisted passengers without a public record.' },
  { requires: ['inspection', 'match'], finding: 'Greyhaven’s mark on the hoist plate independently ties it to the recalled container.' },
  { requires: ['witness', 'deadletter'], finding: 'Mara’s account corroborates the order to move the auditors before daylight.' },
];
export function connections(file: CaseFile) { return links.filter(link => link.requires.every(id => file.evidence.includes(id))); }
export function canPublish(file: CaseFile) {
  return file.evidence.includes('route') && (file.evidence.includes('deadletter') || file.evidence.includes('replay') && file.evidence.includes('witness'));
}
export function conclusion(file: CaseFile, flags: string[]) {
  const witness = file.evidence.includes('witness');
  const crew = flags.includes('crew2') ? witness ? 'Mara gave her statement under escort.' : 'Mara transferred with the rescued crew.' : 'A second team went below for Mara.';
  if (file.outcome === 'public') return { title: 'The record goes public', body: `Port Alder freezes Greyhaven’s berth contracts and sends an independent launch for the twelve. The source copies make it ashore with you. ${crew}` };
  if (file.outcome === 'sealed') return { title: 'The witnesses go first', body: `Control sends an unmarked launch for the twelve using the recovered registry. Your file stays sealed while the crew is moved to safety. Greyhaven’s other berths remain open. ${crew}` };
  return { title: 'Blackwater secured', body: 'The device was isolated and the crew recovered. This checkpoint predates the evidence handoff.' };
}
