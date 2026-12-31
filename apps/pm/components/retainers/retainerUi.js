/** Small shared pieces for Retainers (W14). */

export const STATE = {
  ok: { label: 'On track', variant: 'success', tone: 'success' },
  warning: { label: 'Nearly used up', variant: 'warning', tone: 'warning' },
  over: { label: 'Used up', variant: 'danger', tone: 'danger' },
}

export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

export const addMonths = (key, n) => {
  const [y, m] = key.split('-').map(Number)
  return monthKey(new Date(y, m - 1 + n, 1))
}

export const monthLabel = (key, options = { month: 'long', year: 'numeric' }) => {
  const [y, m] = String(key).split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, options)
}

/** "12 h", "1 deliverable", "3 deliverables" */
export const amount = (n, unit) => (unit === 'hours' ? `${n} h` : `${n} deliverable${Number(n) === 1 ? '' : 's'}`)
/** "32 of 40 h" */
export const usedText = (s, unit) => `${s.used} of ${amount(s.available, unit)}`
