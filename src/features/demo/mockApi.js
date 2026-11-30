/** Mock APIs for demo UI layouts. No backend calls — delayed local data only. */

const delay = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms))

const TEAM = [
  { id: 'u1', name: 'Ops Lead', role: 'Control', avatarColor: '#2563eb', online: true },
  { id: 'u2', name: 'Air Cell', role: 'Air', avatarColor: '#0ea5e9', online: true },
  { id: 'u3', name: 'Land Cell', role: 'Land', avatarColor: '#16a34a', online: false },
  { id: 'u4', name: 'Naval Cell', role: 'Water', avatarColor: '#0891b2', online: true },
  { id: 'u5', name: 'Intel Desk', role: 'ISR', avatarColor: '#9333ea', online: true },
]

let threads = [
  {
    id: 't1',
    title: 'Exercise Control',
    subtitle: 'Coordination channel',
    members: ['u1', 'u2', 'u3', 'u4'],
    unread: 2,
    updatedAt: Date.now() - 4 * 60_000,
  },
  {
    id: 't2',
    title: 'Air Cell',
    subtitle: 'Direct',
    members: ['u1', 'u2'],
    unread: 0,
    updatedAt: Date.now() - 22 * 60_000,
  },
  {
    id: 't3',
    title: 'Intel Desk',
    subtitle: 'Direct',
    members: ['u1', 'u5'],
    unread: 1,
    updatedAt: Date.now() - 55 * 60_000,
  },
]

const messagesByThread = {
  t1: [
    { id: 'm1', threadId: 't1', senderId: 'u2', text: 'Air package is ready for H+30.', at: Date.now() - 18 * 60_000 },
    { id: 'm2', threadId: 't1', senderId: 'u4', text: 'Surface group holding north of the lane.', at: Date.now() - 12 * 60_000 },
    { id: 'm3', threadId: 't1', senderId: 'u1', text: 'Copy. Hold for Control go.', at: Date.now() - 8 * 60_000 },
    { id: 'm4', threadId: 't1', senderId: 'u3', text: 'Land axis clear through Phase 2.', at: Date.now() - 4 * 60_000 },
  ],
  t2: [
    { id: 'm5', threadId: 't2', senderId: 'u2', text: 'Requesting dry-run at 10x for the CAP track.', at: Date.now() - 30 * 60_000 },
    { id: 'm6', threadId: 't2', senderId: 'u1', text: 'Approved. Use event-based markers for tankers.', at: Date.now() - 22 * 60_000 },
  ],
  t3: [
    { id: 'm7', threadId: 't3', senderId: 'u5', text: 'New contact cluster on the east approach.', at: Date.now() - 55 * 60_000 },
  ],
}

const ME = { id: 'me', name: 'You', role: 'Operator', avatarColor: '#64748b', online: true }

const SIM_START = Date.parse('2026-11-30T06:00:00')
const SIM_END = Date.parse('2026-12-07T06:00:00') // 7-day exercise window

const DOMAIN_TRACKS = {
  air: {
    label: 'Air',
    defaultStep: 'min',
    color: '#0ea5e9',
    events: [
      { id: 'a1', at: SIM_START + 30 * 60_000, label: 'CAP airborne' },
      { id: 'a2', at: SIM_START + 3 * 3600_000, label: 'Strike package' },
      { id: 'a3', at: SIM_START + 26 * 3600_000, label: 'Tanker join' },
      { id: 'a4', at: SIM_START + 72 * 3600_000, label: 'RTB wave' },
    ],
  },
  land: {
    label: 'Land',
    defaultStep: 'hour',
    color: '#16a34a',
    events: [
      { id: 'l1', at: SIM_START + 2 * 3600_000, label: 'Line of departure' },
      { id: 'l2', at: SIM_START + 18 * 3600_000, label: 'Objective seized' },
      { id: 'l3', at: SIM_START + 48 * 3600_000, label: 'Resupply convoy' },
      { id: 'l4', at: SIM_START + 5 * 86400_000, label: 'Consolidation' },
    ],
  },
  water: {
    label: 'Water',
    defaultStep: 'hour',
    color: '#0891b2',
    events: [
      { id: 'w1', at: SIM_START + 90 * 60_000, label: 'Underway' },
      { id: 'w2', at: SIM_START + 12 * 3600_000, label: 'Screen formed' },
      { id: 'w3', at: SIM_START + 2 * 86400_000, label: 'Amphib window' },
      { id: 'w4', at: SIM_START + 6 * 86400_000, label: 'Withdraw' },
    ],
  },
}

export const STEP_UNITS = [
  { id: 'sec', label: 'Sec', ms: 1000 },
  { id: 'min', label: 'Min', ms: 60_000 },
  { id: 'hour', label: 'Hour', ms: 3600_000 },
  { id: 'day', label: 'Day', ms: 86400_000 },
  { id: 'week', label: 'Week', ms: 7 * 86400_000 },
]

/** Dry-run multipliers (normal playback is always 1x). */
export const DRY_RUN_SPEEDS = [5, 10, 20, 30, 60]
/** @deprecated use DRY_RUN_SPEEDS */
export const SPEED_OPTIONS = DRY_RUN_SPEEDS

export async function fetchMessengerRoster() {
  await delay()
  return { me: ME, team: TEAM }
}

export async function fetchMessengerThreads() {
  await delay()
  return threads
    .map((thread) => ({
      ...thread,
      people: thread.members.map((id) => TEAM.find((person) => person.id === id)).filter(Boolean),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function fetchMessengerMessages(threadId) {
  await delay()
  return [...(messagesByThread[threadId] || [])]
}

export async function sendMessengerMessage(threadId, text) {
  await delay(120)
  const message = {
    id: `m${Date.now()}`,
    threadId,
    senderId: ME.id,
    text: String(text || '').trim(),
    at: Date.now(),
  }
  if (!message.text) throw new Error('Message is empty.')
  messagesByThread[threadId] = [...(messagesByThread[threadId] || []), message]
  threads = threads.map((thread) =>
    thread.id === threadId ? { ...thread, unread: 0, updatedAt: message.at } : thread,
  )
  return message
}

export async function markThreadRead(threadId) {
  await delay(60)
  threads = threads.map((thread) => (thread.id === threadId ? { ...thread, unread: 0 } : thread))
  return true
}

export async function fetchSimulatorTimeline() {
  await delay()
  return {
    startMs: SIM_START,
    endMs: SIM_END,
    domains: DOMAIN_TRACKS,
    speeds: SPEED_OPTIONS,
    stepUnits: STEP_UNITS,
  }
}

export function personById(id, roster) {
  if (!roster) return null
  if (id === roster.me?.id) return roster.me
  return roster.team?.find((person) => person.id === id) || null
}
