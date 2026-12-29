/** All application state, plus the simulated clock and the live MQTT connection. */
import { useSyncExternalStore } from 'react'
import type { MqttClient } from 'mqtt'
import { BUFFER_SIZE } from '../engine/buffer'
import type { CalPoint } from '../engine/calibration'
import { DEFAULT_EVAL, type EvalOptions, type EvalResult } from '../engine/evaluate'
import { DEFAULT_POLICY, type Policy } from '../engine/forecast'
import { DAY_S, STEP_S, swapCylinder, type Customer, type SimRun, type Track } from '../engine/usage'
import { BACKUPS, FLEET, runFleet } from './fleet'
import { canChange, hasBackup, NO_PLAN, ordersItself, type Order, type Plan } from './orders'
import { DeviceLog, pack, parseTelemetry, parseTopic, unpack } from './telemetry'
import { needsOrder, viewAt, type CylinderView } from './view'

export type Source = 'sim' | 'live' | 'replay'
export type Connection = 'off' | 'connecting' | 'connected' | 'lost'

export interface NoiseTest {
  at: string
  seconds: number
  samples: number
  rawStdKg: number
  filteredStdKg: number
}

export interface CylinderSpec {
  label: string
  capacityKg: number
  tareKg: number
  checkedAt?: number // when the empty weight was last entered or confirmed
}

interface State {
  source: Source
  theme: 'light' | 'dark'
  policy: Policy
  // simulation
  now: number
  playing: boolean
  speed: number // simulated seconds per real second
  runs: Record<string, SimRun>
  selected: string
  plans: Record<string, Plan> // automatic refills, chosen by each customer
  orders: Order[]
  cut: { id: string; from: number } | null
  notice: string
  // live rig
  brokerUrl: string
  connection: Connection
  connectionError: string
  device: string
  tick: number // bumps when live data changes
  specs: Record<string, CylinderSpec>
  // replay
  replay: { name: string; track: Track } | null
  replayAt: number
  // bench evidence from the real rig
  calibration: CalPoint[]
  noiseTests: NoiseTest[]
  // evaluation
  evalOptions: EvalOptions
  evaluation: EvalResult | null
  evalProgress: number | null
  previous: EvalResult | null // the original forecast method, for comparison
}

const load = <T,>(key: string, fallback: T): T => {
  try {
    const text = localStorage.getItem(`runout.${key}`)
    return text ? (JSON.parse(text) as T) : fallback
  } catch {
    return fallback
  }
}
const save = (key: string, value: unknown) => {
  try {
    localStorage.setItem(`runout.${key}`, JSON.stringify(value))
  } catch {
    /* private window or full disk: the session still works */
  }
}

const prefers = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches
const startNow = Math.floor(Date.now() / 1000 / STEP_S) * STEP_S
const defaultBroker = `ws://${location.hostname && location.protocol !== 'https:' ? location.hostname : 'localhost'}:9001`

const startPlans = () => Object.fromEntries(FLEET.map((c) => [c.id, { ...NO_PLAN, ...BACKUPS[c.id] }]))
const savedPolicy = load<Policy | null>('policy', null)

let state: State = {
  source: 'sim',
  theme: load('theme', prefers('(prefers-color-scheme: dark)') ? 'dark' : 'light'),
  policy: savedPolicy?.cover ? savedPolicy : DEFAULT_POLICY, // one saved before `cover` existed is out of date
  now: startNow,
  playing: !prefers('(prefers-reduced-motion: reduce)'),
  speed: 1800,
  runs: runFleet(startNow),
  selected: 'sim-02',
  plans: startPlans(),
  orders: [],
  cut: null,
  notice: '',
  brokerUrl: load('broker', defaultBroker),
  connection: 'off',
  connectionError: '',
  device: '',
  tick: 0,
  specs: load('specs', {}),
  replay: null,
  replayAt: 0,
  calibration: load('calibration', []),
  noiseTests: load('noise', []),
  evalOptions: DEFAULT_EVAL,
  evaluation: null,
  evalProgress: null,
  previous: null,
}

const listeners = new Set<() => void>()
export const getState = () => state
export function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state))
}

export function persist<K extends 'theme' | 'policy' | 'specs' | 'calibration'>(key: K, value: State[K]) {
  save(key, value)
  set({ [key]: value } as unknown as Partial<State>)
}
export function addNoiseTest(t: NoiseTest) {
  const noiseTests = [...state.noiseTests, t]
  save('noise', noiseTests)
  set({ noiseTests })
}
export function clearBench() {
  save('noise', [])
  save('calibration', [])
  set({ noiseTests: [], calibration: [] })
}

/* ---------- simulation ---------- */

export const customerById = (id: string) => FLEET.find((c) => c.id === id) ?? FLEET[0]

export function simView(id: string): CylinderView {
  const cut = state.cut?.id === id ? state.cut.from : Infinity
  return viewAt(customerById(id), state.runs[id], state.now, cut)
}

export const openOrder = (id: string) => state.orders.find((o) => o.customerId === id && o.status === 'open')

export function placeOrder(id: string, automatic = false) {
  if (openOrder(id)) return
  const order: Order = { customerId: id, placedAt: state.now, arrivesAt: state.now + state.policy.leadHours * 3600, automatic, status: 'open' }
  set({ orders: [...state.orders, order] })
}

const patchOpen = (id: string, patch: Partial<Order>) =>
  set({ orders: state.orders.map((o) => (o.customerId === id && o.status === 'open' ? { ...o, ...patch } : o)) })

export function moveOrder(id: string, arrivesAt: number) {
  const o = openOrder(id)
  if (o && canChange(o, state.now)) patchOpen(id, { arrivesAt, moved: true })
}
/** Cancelling an automatic order also pauses automatic refills, or the next check would simply order again. */
export function cancelOrder(id: string) {
  const o = openOrder(id)
  if (!o || !canChange(o, state.now)) return
  patchOpen(id, { status: 'cancelled' })
  if (planFor(id).auto) setPlan(id, { paused: true })
}

export const planFor = (id: string) => state.plans[id] ?? NO_PLAN
export const setPlan = (id: string, patch: Partial<Plan>) => set({ plans: { ...state.plans, [id]: { ...planFor(id), ...patch } } })
/** Only reaches customers who have named a backup collector. */
export const setAutoForAll = (auto: boolean) =>
  set({ plans: Object.fromEntries(Object.entries(state.plans).map(([id, p]) => [id, hasBackup(p) ? { ...p, auto, paused: false } : p])) })

const replaceRun = (id: string, run: SimRun) => set({ runs: { ...state.runs, [id]: run } })

export function swapNow(id: string, at = state.now) {
  replaceRun(id, swapCylinder(state.runs[id], customerById(id), at))
  if (planFor(id).paused) setPlan(id, { paused: false })
}

export function leanNow(id: string) {
  const run = state.runs[id]
  const i = run.t.findIndex((t) => t > state.now)
  if (i < 0) return
  const gross = [...run.gross]
  gross[i] += 5.4
  replaceRun(id, { ...run, gross })
  set({ notice: 'Someone leaned on the cylinder. The next reading jumps by 5 kg and should be ignored.' })
}

/** Unplug or restore the simulated scale's Wi-Fi. Readings pile up in its 500-message buffer. */
export function toggleNetwork(id: string) {
  if (!state.cut) {
    set({ cut: { id, from: state.now }, notice: 'Network down. The scale is keeping its readings.' })
    return
  }
  const { id: cutId, from } = state.cut
  const minutes = Math.floor((state.now - from) / 60) // one message a minute in normal mode
  const lost = Math.max(0, minutes - BUFFER_SIZE)
  if (lost) {
    const run = state.runs[cutId]
    const keep = run.t.map((t) => t <= from || t > from + lost * 60)
    const pick = <T,>(a: T[]) => a.filter((_, i) => keep[i])
    replaceRun(cutId, { ...run, t: pick(run.t), gross: pick(run.gross), temp: pick(run.temp), truth: pick(run.truth), lean: pick(run.lean) })
  }
  set({
    cut: null,
    notice: lost
      ? `Back online. ${BUFFER_SIZE} buffered readings delivered, and the oldest ${lost.toLocaleString('en-GB')} were lost because the buffer was full.`
      : `Back online. All ${minutes} buffered readings delivered, none lost.`,
  })
}

export function resetSim() {
  const now = Math.floor(Date.now() / 1000 / STEP_S) * STEP_S
  set({ now, runs: runFleet(now), orders: [], cut: null, notice: '', plans: startPlans() })
}

function advance(seconds: number) {
  const runs = Object.values(state.runs)
  const end = runs[0].t[runs[0].t.length - 1]
  const now = Math.min(end, state.now + seconds)
  set({ now, playing: state.playing && now < end })
  const due = state.orders.filter((o) => o.status === 'open' && o.arrivesAt <= now)
  if (due.length) {
    due.forEach((o) => swapNow(o.customerId, o.arrivesAt))
    set({ orders: state.orders.map((o) => (due.includes(o) ? { ...o, status: 'delivered' as const } : o)) })
  }
  for (const c of FLEET) {
    if (!ordersItself(planFor(c.id))) continue
    const v = simView(c.id)
    // One order at a time, and none until the scale has had a chance to see the last delivery.
    const waiting = state.orders.some((o) => o.customerId === c.id && o.status !== 'cancelled' && o.arrivesAt > (v.lastAt ?? 0) - 1200)
    if (!waiting && needsOrder(v, state.policy)) placeOrder(c.id, true)
  }
}

setInterval(() => {
  if (state.source === 'sim' && state.playing && !document.hidden) advance(state.speed / 5)
}, 200)

/* ---------- live rig ---------- */

export const devices = new Map<string, DeviceLog>()
let client: MqttClient | null = null
let bump: ReturnType<typeof setTimeout> | null = null

const refresh = () => {
  bump ??= setTimeout(() => {
    bump = null
    set({ tick: state.tick + 1, device: state.device || [...devices.keys()][0] || '' })
  }, 100)
}

const deviceLog = (id: string) => {
  let d = devices.get(id)
  if (!d) {
    d = new DeviceLog()
    d.history = unpack(id, load<unknown>(`history.${id}`, null))
    d.last = d.history.at(-1) ?? null
    devices.set(id, d)
  }
  return d
}

const randomId = () => Math.random().toString(16).slice(2, 10)
const sessionId = () => {
  const id = load('session', '') || `runout-main-${randomId()}`
  save('session', id)
  return id
}
let mainTab: Promise<boolean> | null = null
const holdMainTab = () =>
  (mainTab ??= new Promise((done) => {
    if (!navigator.locks) return done(false)
    void navigator.locks.request('runout-mqtt', { ifAvailable: true }, (lock) => {
      done(!!lock)
      return lock ? new Promise(() => {}) : undefined // held until the tab closes
    })
  }))

export async function connect(url: string) {
  disconnect()
  save('broker', url)
  set({ brokerUrl: url, connection: 'connecting', connectionError: '' })
  try {
    const { default: mqtt } = await import('mqtt')
    // A named session lets the broker hold readings while this page is closed. Only one tab may use the name.
    const main = await holdMainTab()
    const c = mqtt.connect(url, { reconnectPeriod: 3000, connectTimeout: 6000, clean: !main, clientId: main ? sessionId() : `runout-${randomId()}` })
    client = c
    c.on('connect', () => {
      c.subscribe(['lpg/+/telemetry', 'lpg/+/status'], { qos: 1 }, (err) => {
        if (client === c) set(err ? { connectionError: err.message } : { connection: 'connected', connectionError: '' })
      })
    })
    c.on('close', () => client === c && set({ connection: state.connection === 'connected' ? 'lost' : state.connection }))
    c.on('error', (e) => client === c && set({ connectionError: e.message || 'Could not reach the broker.' }))
    c.on('message', (topic, payload) => {
      const where = parseTopic(topic)
      if (!where) return
      const d = deviceLog(where.deviceId)
      if (where.kind === 'status') d.online = payload.toString() === 'online'
      else {
        const m = parseTelemetry(where.deviceId, payload.toString())
        if (m) d.add(m, Date.now())
        else d.rejected++
      }
      refresh()
    })
  } catch (e) {
    set({ connection: 'off', connectionError: e instanceof Error ? e.message : String(e) })
  }
}

export function disconnect() {
  client?.end(true)
  client = null
  set({ connection: 'off', connectionError: '' })
}

export function sendCommand(deviceId: string, command: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!client?.connected) return reject(new Error('Not connected to the broker.'))
    client.publish(`lpg/${deviceId}/cmd`, command, { qos: 1 }, (e) => (e ? reject(e) : resolve()))
  })
}

// Keep a small copy, so a page refresh doesn't erase weeks of learning.
setInterval(() => {
  for (const [id, d] of devices) save(`history.${id}`, pack(d.history))
}, 30000)

const DEFAULT_SPEC: CylinderSpec = { label: 'My cylinder', capacityKg: 6, tareKg: 8 }
export const specFor = (id: string) => state.specs[id] ?? (id === 'replay' ? DEFAULT_SPEC : { ...DEFAULT_SPEC, label: id })
const asCustomer = (id: string, s: CylinderSpec): Customer => ({ id: `ext-${id}`, name: s.label, area: '', profile: 'household', capacityKg: s.capacityKg, tareKg: s.tareKg, seed: 1 })

const liveTracks = new Map<string, { received: number; track: Track }>()
/** Any connected scale. Each has its own cylinder, history and forecast. */
export function liveView(id = state.device): CylinderView | null {
  const d = devices.get(id)
  if (!d?.last) return null
  let live = liveTracks.get(id)
  if (!live || live.received !== d.received) {
    // Only settled readings count, unless the scale is so noisy that there are hardly any.
    const settled = d.history.filter((m) => m.stable && !m.event)
    const h = settled.length * 2 >= d.history.length ? settled : d.history
    live = { received: d.received, track: { t: h.map((m) => m.ts), gross: h.map((m) => m.filteredKg), temp: h.map((m) => m.tempC) } }
    liveTracks.set(id, live)
  }
  return viewAt(asCustomer(id, specFor(id)), live.track, Math.max(d.last.ts, Math.floor(Date.now() / 1000)), d.last.ts)
}

export const replayView = (): CylinderView | null =>
  state.replay && viewAt(asCustomer('replay', specFor('replay')), state.replay.track, state.replayAt)

export const currentView = () => (state.source === 'sim' ? simView(state.selected) : state.source === 'live' ? liveView() : replayView())

/* ---------- evaluation, off the main thread ---------- */

let worker: Worker | null = null
export function runEvaluation(options: EvalOptions) {
  worker?.terminate()
  const w = new Worker(new URL('../engine/evaluate.worker.ts', import.meta.url), { type: 'module' })
  worker = w
  set({ evalOptions: options, evalProgress: 0 })
  w.onmessage = (e: MessageEvent<{ progress?: number; result?: EvalResult; previous?: EvalResult }>) => {
    if (e.data.progress !== undefined) set({ evalProgress: e.data.progress })
    if (e.data.result) {
      set({ evaluation: e.data.result, previous: null })
    }
    if (e.data.previous) {
      set({ previous: e.data.previous, evalProgress: null })
      w.terminate()
    }
  }
  w.onerror = () => set({ evalProgress: null })
  w.postMessage(options)
}

export const daysAgo = (sec: number) => (state.now - sec) / DAY_S
