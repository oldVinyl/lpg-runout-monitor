/**
 * A pretend scale and a pretend broker, for working on live mode without hardware or Docker.
 *   npm run fake-rig                 then connect the dashboard to ws://localhost:9001
 *   npm run fake-rig -- --every 5    one reading every 5 s (default 1)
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
import { DAY_S, simulate, STEP_S } from '../src/engine/usage'

const ID = 'rig-sim'
const HISTORY_DAYS = 10
const every = Math.max(1, Number(process.argv[process.argv.indexOf('--every') + 1]) || 1)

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

const send = (topic: string, payload: string, retain = false) =>
  new Promise<void>((done) => broker.publish({ cmd: 'publish', topic: `lpg/${ID}/${topic}`, payload, qos: 1, retain, dup: false }, () => done()))

// Ten days of a household's cooking, so the forecast has something to learn from.
const customer = FLEET.find((c) => c.id === 'sim-02')!
const now = () => Math.floor(Date.now() / 1000)
const t0 = Math.floor(now() / DAY_S) * DAY_S - HISTORY_DAYS * DAY_S
const run = simulate(customer, { startSec: t0, days: HISTORY_DAYS + 1, initialKg: customer.capacityKg, autoRefillUntil: 0 })
let seq = 0
const history: string[] = []
let gross = run.gross[0]
for (let i = 0; run.t[i] < now() - STEP_S; i++) {
  gross = run.gross[i]
  history.push(JSON.stringify({ deviceId: ID, ts: run.t[i], seq: seq++, grossKg: +gross.toFixed(3), filteredKg: +gross.toFixed(3), stable: true, event: false, tempC: +(run.temp[i] ?? 28).toFixed(1), sim: true }))
}

const source = new SignalSource(makeRng(1), gross)
let filter = new SignalFilter()
let offset = 0
let factor = 1
let reading = filter.push(source.next())
setInterval(() => (reading = filter.push((source.next() - offset) * factor)), 100)

let online = true
const buffer: string[] = []
send('status', 'online', true)
setInterval(() => {
  const message = JSON.stringify({ deviceId: ID, ts: now(), seq: seq++, grossKg: +reading.raw.toFixed(3), filteredKg: +reading.filtered.toFixed(3), stable: reading.stable, event: reading.event, tempC: 28.4, sim: true })
  history.push(message)
  if (online) return void send('telemetry', message)
  buffer.push(message)
  if (buffer.length > BUFFER_SIZE) buffer.shift()
}, every * 1000)

broker.on('subscribe', (subs) => {
  if (subs.some((s) => s?.topic === 'lpg/+/telemetry')) history.forEach((m) => send('telemetry', m))
})
broker.on('publish', (packet, client) => {
  if (!client || !packet || packet.topic !== `lpg/${ID}/cmd`) return
  command(packet.payload.toString())
})

function command(text: string) {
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
  console.log(`Done: ${text}`)
}

console.log(`Fake rig "${ID}" is sending a reading every ${every} s.
Connect the dashboard to ws://localhost:9001 (top right, Simulated data).
Type a command and press Enter: put 5, empty, lean, tap, burn, cut, restore, tare, cal:5. Ctrl+C stops.`)
createInterface({ input: process.stdin }).on('line', (l) => l.trim() && command(l.trim()))
