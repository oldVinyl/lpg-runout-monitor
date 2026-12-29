/**
 * A pretend scale and a pretend broker, for working on live mode without hardware or Docker.
 *   npm run fake-rig                 then connect the dashboard to ws://localhost:9001
 *   npm run fake-rig -- --every 5    one reading every 5 s (default 1)
 *   npm run fake-rig -- --rigs 5     five scales in five homes
 * Everything it sends is marked "sim": true, so it can never pass as evidence from the real rig.
 */
import { createServer as createHttp } from 'node:http'
import { createServer as createTcp } from 'node:net'
import { createInterface } from 'node:readline'
import { Aedes } from 'aedes'
import { createWebSocketStream, WebSocketServer } from 'ws'
import { FLEET } from '../src/data/fleet'
import { BUFFER_SIZE } from '../src/engine/buffer'
import { makeRng } from '../src/engine/rng'
import { SignalFilter, SignalSource } from '../src/engine/signal'
import { DAY_S, simulate, STEP_S, type Customer } from '../src/engine/usage'

const HISTORY_DAYS = 10
const option = (name: string, fallback: number) => {
  const i = process.argv.indexOf(name)
  return i < 0 ? fallback : Math.max(1, Math.round(Number(process.argv[i + 1])) || fallback)
}
const every = option('--every', 1)
const count = Math.min(20, option('--rigs', 1))

const broker = await Aedes.createBroker()
const listen = (server: { listen: (port: number, host: string, done: () => void) => void; on: (e: 'error', f: (x: NodeJS.ErrnoException) => void) => void }, port: number) =>
  new Promise<void>((done) => {
    server.on('error', (e) => {
      console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is Mosquitto running? Stop it first: docker compose stop mosquitto` : e.message)
      process.exit(1)
    })
    server.listen(port, '127.0.0.1', done) // this computer only
  })
const http = createHttp()
new WebSocketServer({ server: http }).on('connection', (socket, req) => broker.handle(createWebSocketStream(socket), req))
await listen(createTcp(broker.handle), 1883)
await listen(http, 9001)

const now = () => Math.floor(Date.now() / 1000)

/** One pretend scale with ten days of a household's cooking behind it, so the forecast has something to learn from. */
function makeRig(id: string, customer: Customer, seed: number) {
  const send = (topic: string, payload: string, retain = false) =>
    new Promise<void>((done) => broker.publish({ cmd: 'publish', topic: `lpg/${id}/${topic}`, payload, qos: 1, retain, dup: false }, () => done()))
  const t0 = Math.floor(now() / DAY_S) * DAY_S - HISTORY_DAYS * DAY_S
  const run = simulate(customer, { startSec: t0, days: HISTORY_DAYS + 1, initialKg: customer.capacityKg, autoRefillUntil: 0 })
  let seq = 0
  const history: string[] = []
  let gross = run.gross[0]
  for (let i = 0; run.t[i] < now() - STEP_S; i++) {
    gross = run.gross[i]
    history.push(JSON.stringify({ deviceId: id, ts: run.t[i], seq: seq++, grossKg: +gross.toFixed(3), filteredKg: +gross.toFixed(3), stable: true, event: false, tempC: +(run.temp[i] ?? 28).toFixed(1), sim: true }))
  }

  const source = new SignalSource(makeRng(seed), gross)
  const filter = new SignalFilter()
  let offset = 0
  let factor = 1
  let reading = filter.push(source.next())
  setInterval(() => (reading = filter.push((source.next() - offset) * factor)), 100)

  let online = true
  const buffer: string[] = []
  void send('status', 'online', true)
  setInterval(() => {
    const message = JSON.stringify({ deviceId: id, ts: now(), seq: seq++, grossKg: +reading.raw.toFixed(3), filteredKg: +reading.filtered.toFixed(3), stable: reading.stable, event: reading.event, tempC: 28.4, sim: true })
    history.push(message)
    if (online) return void send('telemetry', message)
    buffer.push(message)
    if (buffer.length > BUFFER_SIZE) buffer.shift()
  }, every * 1000)

  const command = (text: string) => {
    const cal = /^cal:(\d+(?:\.\d+)?)$/.exec(text)
    if (text === 'tare') offset = source.trueKg
    else if (cal && Math.abs(source.trueKg - offset) > 0.1) factor = Number(cal[1]) / (source.trueKg - offset)
    else if (text === 'empty') source.trueKg = 0
    else if (/^put \d+(\.\d+)?$/.test(text)) source.trueKg = Number(text.slice(4))
    else if (text === 'lean' || text === 'tap' || text === 'burn') source.disturb(text)
    else if (text === 'cut') {
      online = false
      void send('status', 'offline', true)
    }
    else if (text === 'restore') {
      // Aedes drops a message that a later one overtakes, so let the status land before the backlog.
      void send('status', 'online', true).then(() => {
        buffer.splice(0).forEach((m) => send('telemetry', m))
        online = true
      })
    } else return console.log(`Not understood: ${text}`)
    console.log(`Done on ${id}: ${text}`)
  }
  return { id, command, replay: () => history.forEach((m) => send('telemetry', m)) }
}

const HOMES = FLEET.filter((c) => c.profile === 'household')
const rigs = Array.from({ length: count }, (_, i) => {
  const home = i ? HOMES[i % HOMES.length] : FLEET.find((c) => c.id === 'sim-02')!
  return makeRig(i ? `rig-sim-${i + 1}` : 'rig-sim', { ...home, seed: home.seed + i }, i + 1)
})

broker.on('subscribe', (subs) => {
  if (subs.some((s) => s?.topic === 'lpg/+/telemetry')) rigs.forEach((r) => r.replay())
})
broker.on('publish', (packet, client) => {
  if (!client || !packet) return
  rigs.find((r) => packet.topic === `lpg/${r.id}/cmd`)?.command(packet.payload.toString())
})

console.log(`${count === 1 ? 'Fake rig "rig-sim" is' : `${count} fake rigs are`} sending a reading every ${every} s.
Connect the dashboard to ws://localhost:9001 (top right, Simulated data).
Type a command and press Enter: put 5, empty, lean, tap, burn, cut, restore, tare, cal:5. Ctrl+C stops.${count > 1 ? '\nStart with a number to pick a rig: 2 cut' : ''}`)
createInterface({ input: process.stdin }).on('line', (l) => {
  const [, n, text] = /^(?:(\d+) )?(.*)$/.exec(l.trim())!
  if (text) (rigs[Number(n ?? 1) - 1] ?? rigs[0]).command(text)
})
