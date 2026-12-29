/** Invented customers for the simulation. */
import { makeRng, uniform } from '../engine/rng'
import { DAY_S, simulate, type Customer, type SimRun } from '../engine/usage'

export const HISTORY_DAYS = 24
const FUTURE_DAYS = 90

const make = (id: number, name: string, area: string, profile: Customer['profile'], capacityKg: number, tareKg: number): Customer => ({
  id: `sim-${String(id).padStart(2, '0')}`, name, area, profile, capacityKg, tareKg, seed: 4100 + id * 7919,
})

export const FLEET: Customer[] = [
  make(1, 'Esi’s flat', 'Madina', 'household', 6, 8.2),
  make(2, 'The Mensah house', 'Madina', 'household', 12.5, 14.1),
  make(3, 'Auntie Dede’s chop bar', 'Osu', 'chopbar', 14.5, 15.6),
  make(4, 'Kojo and Ama', 'East Legon', 'household', 12.5, 13.8),
  make(5, 'Hostel block C', 'Legon', 'household', 6, 8.4),
  make(6, 'Night Market Waakye', 'Legon', 'chopbar', 14.5, 15.9),
  make(7, 'The Tetteh house', 'Osu', 'household', 14.5, 15.5),
  make(8, 'Sena’s kitchen', 'Madina', 'household', 6, 8.1),
  make(9, 'Mama Lit catering', 'East Legon', 'chopbar', 12.5, 14.0),
  make(10, 'Nii’s place', 'Osu', 'household', 6, 8.3),
  make(11, 'The Owusu house', 'East Legon', 'household', 12.5, 14.2),
  make(12, 'Room 14', 'Legon', 'household', 6, 8.2),
]

/** Invented backup collectors, with numbers that can't exist. Three customers haven't named one. */
export const BACKUPS: Record<string, { backupName: string; backupPhone: string }> = Object.fromEntries(
  ([[1, 'Kwesi'], [2, 'Auntie Mansa'], [3, 'Yaa'], [4, 'Mr Boateng'], [6, 'Fuseini'], [7, 'Naa'], [9, 'Selorm'], [10, 'Uncle Joe'], [11, 'Abena']] as const)
    .map(([n, backupName]) => [`sim-${String(n).padStart(2, '0')}`, { backupName, backupPhone: `000 000 00${String(n).padStart(2, '0')}` }]),
)

export function runFleet(nowSec: number): Record<string, SimRun> {
  const today = Math.floor(nowSec / DAY_S) * DAY_S
  return Object.fromEntries(
    FLEET.map((c) => [
      c.id,
      simulate(c, {
        startSec: today - HISTORY_DAYS * DAY_S,
        days: HISTORY_DAYS + FUTURE_DAYS,
        initialKg: c.capacityKg * uniform(makeRng(c.seed), 0.45, 1),
        autoRefillUntil: nowSec - DAY_S,
      }),
    ]),
  )
}
