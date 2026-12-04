export type EvidenceKind = 'Documents' | 'Intercepts' | 'Observations' | 'Findings';
export type Outcome = 'public' | 'sealed';
export type CaseFile = { evidence: EvidenceId[]; interviews: string[]; outcome?: Outcome };

export const evidence = {
  radio: { title: 'Patrol radio intercept', kind: 'Intercepts', source: 'Stern · Patrol radio', use: 'Raises the first question. Who is missing from the ship’s records?', text: '“Keep the extra passengers off the official list.” The patrol radio saved part of the transmission. The bridge relay can recover the full order.' },
  roster: { title: 'Galley meal tally', kind: 'Documents', source: 'Galley · Watch board', use: 'Confirms how many passengers are missing from the roll.', text: 'The official roll lists twelve people. The galley served twenty-four meals every watch. Twelve people ate aboard this ship without appearing on its roll.' },
  plans: { title: 'Ship diagrams', kind: 'Documents', source: 'Crew quarters · Aft bunk', use: 'Shows routes to the holding room and the cargo survey platform.', text: 'The deckhand marked the service passages in grease pencil. The lane behind the galley joins the holding room. The port cargo aisle has a survey platform.' },
  engine: { title: 'Engine-room log', kind: 'Documents', source: 'Engine control · Load monitor', use: 'Backs up the meal count and points toward the cargo deck.', text: 'The chief engineer logged twelve additional cabin circuits switching on together. Minutes later the same load moved to the cargo deck. The bridge ordered him to record it as a pump test.' },
  bruise: { title: 'Deckhand’s cuff tag', kind: 'Observations', source: 'Crew quarters · Deckhand', use: 'Links the passengers to their escorts and opens a witness statement.', text: 'The deckhand took a broken cuff from a passenger she brought water to. The tag reads Greyhaven Transfers, the company that hired the ship.' },
  replay: { title: 'Security footage', kind: 'Observations', source: 'Wheelhouse · Security archive', use: 'Shows the passengers aboard and helps prove the diversion when paired with the deckhand’s statement.', text: 'An escort boards alone, then leads twelve passengers below. Later, the captain deletes the original route while the escort watches.' },
  voyage: { title: 'Captain’s orders', kind: 'Documents', source: 'Wheelhouse · Captain', use: 'Confirms the twelve passengers and explains what to look for in cargo.', text: '“The company that hired us brought twelve people aboard in secret. They loaded a machine that can erase those passengers from the port’s records. I marked its container for recall. Compare the cargo records to find it.”' },
  route: { title: 'Hidden route chart', kind: 'Documents', source: 'Wheelhouse · Navigation drawer', use: 'Identifies the real destination. A second source is needed for a public handoff.', text: 'The official route ends at Port Alder. The hidden chart ends at Breakwater Nine, a private dock controlled by Greyhaven Transfers. The hidden chart includes the twelve passengers’ names.' },
  codes: { title: 'Relay channel card', kind: 'Documents', source: 'Engine control · Maintenance bench', use: 'Gives the order for restoring the recorded dispatch at the bridge relay.', text: 'Open with HARBOR, follow with LANTERN, and close with WAKE. The chief engineer left this card for the relief watch.' },
  deadletter: { title: 'Recorded dispatch', kind: 'Intercepts', source: 'Wheelhouse · Bridge relay', use: 'Confirms the hidden route chart for a public handoff.', text: 'GREYHAVEN DISPATCH: “Transfer the twelve at Breakwater Nine. Use the machine to erase their names before they reach shore.” Control identifies the speaker as the company representative who chartered the ship.' },
  manifest: { title: 'Public cargo manifest', kind: 'Documents', source: 'Starboard cargo aisle', use: 'Links each seal code to a container number.', text: 'EA–12 · C4 · Pump housings\nCR–07 · K6 · Navigation equipment\nML–41 · M2 · Medical stores' },
  seal: { title: 'Handwritten seal card', kind: 'Documents', source: 'Port cargo aisle', use: 'Shows which seal the captain marked for recall.', text: 'C4 · Cleared\nK6 · Double stamp, marked for recall\nM2 · Cleared' },
  inspection: { title: 'Hoist plate photograph', kind: 'Observations', source: 'Port survey platform · Field glass', use: 'Independently backs up the seal card. The tally can be solved without the photo.', text: 'The hoist plate is marked K6 / GH. The company’s mark is on the same equipment used for the cargo the captain flagged.' },
  match: { title: 'Container identified', kind: 'Findings', source: 'Cargo tally station · Verified', use: 'Opens the forward route to the machine in CR–07.', text: 'The captain flagged seal K6. The manifest puts that seal on CR–07. The forward gate is cleared. Reach the container and shut down the machine before the countdown ends.' },
  device: { title: 'Passenger list recovered', kind: 'Findings', source: 'CR–07 · Device status', use: 'Gives Control the passenger names and pickup location for a discreet rescue.', text: 'The machine is offline. Its memory holds the twelve passengers’ names and their pickup location. Bring the evidence to the bow beacon.' },
  witness: { title: 'Deckhand’s signed statement', kind: 'Findings', source: 'Crew quarters · Deckhand', use: 'Pairs with the security footage to confirm the hidden route chart for a public handoff.', text: 'The deckhand identifies the company’s escorts and remembers them telling the passengers they would be taken to a private dock before their names vanished from the ship’s records.' },
} satisfies Record<string, { title: string; kind: EvidenceKind; source: string; use: string; text: string }>;
export type EvidenceId = keyof typeof evidence;
export const sources = Object.keys(evidence) as EvidenceId[];

export const people = {
  crew: { name: 'Ivo Sen', role: 'Chief engineer', location: 'Holding room', bio: 'Logged the extra passengers moving toward cargo and can explain how to recover the radio dispatch.' },
  crew2: { name: 'Mara Venn', role: 'Deckhand', location: 'Crew quarters', bio: 'Brought meals to the missing passengers. Her statement can help prove where they were being taken.' },
  captain: { name: 'Elin Vale', role: 'Captain', location: 'Wheelhouse', bio: 'Changed the ship’s course under pressure and marked the container holding the machine.' },
};
export type Person = keyof typeof people;
type Question = { id: string; topic: string; answer: string; requires?: EvidenceId[]; lead?: string; learns?: EvidenceId };
export const questions: Record<Person, Question[]> = {
  crew: [
    { id: 'sen-watch', topic: 'Did the passengers go below?', answer: 'I logged twelve extra cabin circuits coming on. A few minutes later the same load moved to cargo. The bridge told me to call it a pump test. I wrote down what I saw.' },
    { id: 'sen-relay', topic: 'How can I recover the full radio order?', answer: 'I left a channel card by the engine-room load monitor. Take it to the bridge relay. It tells you how to put the recording back together.' },
    { id: 'sen-roster', topic: 'Who got the extra meals?', answer: 'Ask the deckhand in the crew quarters. I saw readings on a dial. She carried the trays.', requires: ['roster'], lead: 'Read the galley meal tally' },
  ],
  crew2: [
    { id: 'mara-arrival', topic: 'What did you see when the passengers came aboard?', answer: 'Twelve people in shore clothes. Two asked to see the harbour office. The men guarding them refused. I took one of the passengers a blanket and kept the tag from this broken cuff.', learns: 'bruise' },
    { id: 'mara-testimony', topic: 'Can I put your account on the record?', answer: 'Put my name on it. Put theirs above mine. And when somebody asks why I waited, tell them I had to see a uniform on the right side of the door first.', requires: ['bruise'], lead: 'Ask what she saw when the passengers came aboard', learns: 'witness' },
  ],
  captain: [
    { id: 'vale-charter', topic: 'Who ordered the ship to change course?', answer: 'The company that hired us. Their escort promised the passengers would come out alive if I cooperated. My credentials will open the cargo gate.' },
    { id: 'vale-route', topic: 'Why take them to a private dock?', answer: 'At the public port a duty clerk would see them come ashore. At the private dock, the company owns the gate. I hid the chart and their names in the drawer so someone else could find them.', requires: ['route'], lead: 'Read the hidden route chart' },
    { id: 'vale-proof', topic: 'Why did you delete the original route?', answer: 'The escort stood next to me and threatened the passengers. I can tell a court what he said. The footage shows what I did.', requires: ['replay'], lead: 'Reconstruct the security footage' },
    { id: 'vale-erase', topic: 'What will the machine erase?', answer: 'The names in the port’s records. Twelve people walk off my ship and the records say they were never here. Fix the record and someone can go looking for them.', requires: ['deadletter'], lead: 'Recover the recorded dispatch' },
  ],
};

export const caseLocations = {
  roster: { x: -5.55, z: 24.93, deck: 1, label: 'Galley meal tally' },
  codes: { x: 5.35, z: 7.62, deck: 1, label: 'Relay channel card' },
  aid: { x: 5.7, z: 25.3, deck: 1, label: 'Deckhand’s quarters' },
  route: { x: -4.6, z: 8.22, deck: 2, label: 'Hidden route chart' },
  replay: { x: 0, z: 8.25, deck: 2, label: 'Security archive' },
  relay: { x: 4.6, z: 8.27, deck: 2, label: 'Bridge relay' },
  manifest: { x: 5.65, z: -14, deck: 0, label: 'Cargo manifest', hint: 'Find the cargo manifest in the middle starboard aisle.' },
  seal: { x: -10.76, z: -27.8, deck: 0, label: 'Handwritten seal card', hint: 'Find the handwritten seal card in the port cargo aisle.' },
  tally: { x: -10.67, z: -29.22, deck: 0, label: 'Cargo tally' },
  survey: { x: -9.75, z: -22.1, deck: 0, label: 'Survey ladder' },
} as const;

export function casePins(file: CaseFile, mission: number, relayLocked: boolean) {
  const has = (id: EvidenceId) => file.evidence.includes(id);
  const pins: (keyof typeof caseLocations)[] = [];
  if (mission === 3) {
    if (!has('manifest')) pins.push('manifest');
    if (!has('seal')) pins.push('seal');
    pins.push('tally');
  }
  if (mission >= 1 && !has('roster')) pins.push('roster');
  const needsCorroboration = !has('deadletter') && !publicProof.witnesses.every(has);
  if (mission >= 1 && needsCorroboration) {
    if (!relayLocked && !has('codes')) pins.push('codes');
    if (!has('witness')) pins.push('aid');
  }
  if (mission >= 2 && !has('route')) pins.push('route');
  if (mission >= 2 && needsCorroboration) {
    if (!has('replay')) pins.push('replay');
    if (!relayLocked) pins.push('relay');
  }
  if (mission >= 3 && !has('inspection')) pins.push('survey');
  return pins.map(id => caseLocations[id]);
}

const links: { requires: EvidenceId[]; finding: string }[] = [
  { requires: ['roster', 'engine'], finding: 'Twelve extra meals and twelve extra cabin circuits put the same group aboard.' },
  { requires: ['roster', 'replay'], finding: 'The galley tally and the footage both account for twelve extra people.' },
  { requires: ['voyage', 'device'], finding: 'The captain warned that the machine would erase the passengers. Its recovered list preserves their names.' },
  { requires: ['replay', 'route'], finding: 'The footage shows the captain deleting the original route. The hidden chart shows where the ship was going.' },
  { requires: ['route', 'deadletter'], finding: 'The chart and dispatch both point to the same private dock.' },
  { requires: ['route', 'replay', 'witness'], finding: 'The chart, footage and statement establish where the escorts were taking the passengers.' },
  { requires: ['inspection', 'match'], finding: 'The hoist plate and seal card show the same code on the container the captain flagged.' },
];
export function connections(file: CaseFile) { return links.filter(link => link.requires.every(id => file.evidence.includes(id))); }
export const publicProof = { chart: 'route', dispatch: ['deadletter'], witnesses: ['replay', 'witness'] } as const;
export function canPublish(file: CaseFile) {
  const has = (id: EvidenceId) => file.evidence.includes(id);
  return has(publicProof.chart) && (publicProof.dispatch.every(has) || publicProof.witnesses.every(has));
}
export function conclusion(file: CaseFile, flags: string[]) {
  const witness = file.evidence.includes('witness');
  const crew = flags.includes('crew2') ? witness ? 'Mara, the deckhand, gave her statement under escort.' : 'The deckhand was evacuated with the rescued crew.' : 'A second team went below for the deckhand.';
  if (file.outcome === 'public') return { title: 'The record goes public', body: `The port authority sends a rescue boat for the twelve and closes the company’s private dock. Copies of the evidence make it ashore with you. ${crew}` };
  if (file.outcome === 'sealed') return { title: 'The witnesses go first', body: `Control sends a discreet rescue boat for the twelve using the list you recovered. Your file stays sealed while the crew is moved to safety. ${crew}` };
  return { title: 'Blackwater secured', body: 'The device was isolated and the crew recovered. This checkpoint predates the evidence handoff.' };
}
