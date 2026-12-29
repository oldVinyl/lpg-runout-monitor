/**
 * Printing. Charts are drawn to the pixel width of their box, so the paper layout has to be in place
 * before they're measured. That's why the rules hang off [data-print] and not just @media print.
 */
import { flushSync } from 'react-dom'

const refits = new Set<() => void>()
export const onRefit = (f: () => void) => {
  refits.add(f)
  return () => void refits.delete(f)
}

export const onPaper = () => document.documentElement.dataset.print !== undefined

export function preparePrinting() {
  const root = document.documentElement
  let theme: string | undefined
  addEventListener('beforeprint', () => {
    theme = root.dataset.theme
    root.dataset.theme = 'light' // dark mode would put pale text on white paper
    root.dataset.print = ''
    flushSync(() => refits.forEach((f) => f()))
  })
  addEventListener('afterprint', () => {
    if (theme) root.dataset.theme = theme
    delete root.dataset.print
    flushSync(() => refits.forEach((f) => f()))
  })
}
