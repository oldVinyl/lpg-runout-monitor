/** The device's offline message buffer: 500 readings in RAM, oldest dropped first. */
export const BUFFER_SIZE = 500

export interface OutageResult {
  produced: number
  delivered: number
  lost: number
}

export function simulateOutage(kind: 'network' | 'power', outageMin: number, intervalS: number): OutageResult {
  const produced = Math.floor((outageMin * 60) / intervalS)
  if (kind === 'power') return { produced, delivered: 0, lost: produced } // mains-powered: the scale is off too
  const buffer: number[] = []
  for (let seq = 0; seq < produced; seq++) {
    buffer.push(seq)
    if (buffer.length > BUFFER_SIZE) buffer.shift()
  }
  return { produced, delivered: buffer.length, lost: produced - buffer.length }
}

/** How long a network outage can last before readings are lost, in minutes. */
export const bufferMinutes = (intervalS: number) => (BUFFER_SIZE * intervalS) / 60
