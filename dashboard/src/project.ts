/**
 * Everything the dashboard says about the project itself lives here.
 * Update `rig` below as the hardware comes together, and the Story and slides follow.
 */
const env = import.meta.env as Record<string, string | undefined>

export const PROJECT = {
  name: 'Runout',
  title: 'Predictive LPG cylinder monitoring and lead-time-aware run-out forecasting for refill management in Ghana',
  // Personal details stay out of the public repo. Set them in dashboard/.env.local (see .env.example).
  author: env.VITE_AUTHOR || 'V (oldVinyl)',
  supervisor: env.VITE_SUPERVISOR || '',
  institution: env.VITE_INSTITUTION || '',
  repo: 'https://github.com/oldVinyl/lpg-runout-monitor',
}

export type RigStatus = 'working' | 'started' | 'todo'

export interface Feature {
  name: string
  what: string
  mvp: boolean
  sim: boolean // demonstrated in this dashboard's simulation
  rig: RigStatus // running on the physical device
}

export const FEATURES: Feature[] = [
  { name: 'Weight to gas', what: 'Calibrate the scale, filter the noise, subtract the empty cylinder.', mvp: true, sim: true, rig: 'todo' },
  { name: 'Readings over MQTT', what: 'The scale reports over Wi-Fi and keeps a buffer when the network drops.', mvp: true, sim: true, rig: 'started' },
  { name: 'Run-out forecast', what: 'A date with an honest range, learned from each kitchen.', mvp: true, sim: true, rig: 'todo' },
  { name: 'Swaps and disturbances', what: 'Tell a new cylinder from someone leaning on the old one.', mvp: false, sim: true, rig: 'todo' },
  { name: 'Lead-time-aware ordering', what: 'Order when gas could run out before a delivery could arrive.', mvp: false, sim: true, rig: 'todo' },
  { name: 'Automatic refills', what: 'Order without being asked. Needs a backup collector, and can be moved or cancelled.', mvp: false, sim: true, rig: 'todo' },
  { name: 'Depot view', what: 'Who runs out next, and which deliveries fit in one trip.', mvp: false, sim: true, rig: 'todo' },
  { name: 'SMS alerts', what: 'The message a customer would get. Previewed here, not sent.', mvp: false, sim: false, rig: 'todo' },
  { name: 'SMS or USSD fallback, low power', what: 'For homes without steady Wi-Fi or electricity.', mvp: false, sim: false, rig: 'todo' },
]

export const STACK: [string, string][] = [
  ['Scale', 'ESP32, HX711, bar load cell, DS18B20 temperature probe'],
  ['Firmware', 'C++ with the Arduino framework and PlatformIO'],
  ['Messages', 'MQTT through Mosquitto'],
  ['Backend', 'Java, Spring Boot, PostgreSQL (planned)'],
  ['Forecast', 'TypeScript reference engine in this dashboard, to be ported to Java'],
  ['Dashboard', 'React and TypeScript, no server needed'],
]
