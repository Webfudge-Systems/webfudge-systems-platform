const cell = (v) => {
  let s = v == null ? '' : String(v)
  // Spreadsheet apps run text that starts with these as a formula.
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** columns: [{ key, label }], rows: objects. Returns CSV text with a header row. */
export function toCsv(columns, rows) {
  const head = columns.map((c) => cell(c.label)).join(',')
  const body = rows.map((r) => columns.map((c) => cell(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','))
  return [head, ...body].join('\r\n')
}

export const REPORT_COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'spend', label: 'Spend', value: (r) => Number(r.spend).toFixed(2) },
  { key: 'impressions', label: 'Impressions' },
  { key: 'reach', label: 'Reach' },
  { key: 'clicks', label: 'Clicks' },
  { key: 'ctr', label: 'CTR %', value: (r) => (r.ctr * 100).toFixed(2) },
  { key: 'results', label: 'Results' },
  { key: 'costPerResult', label: 'Cost per result', value: (r) => Number(r.costPerResult).toFixed(2) },
  { key: 'roas', label: 'ROAS', value: (r) => Number(r.roas).toFixed(2) },
]

export function downloadCsv(filename, text) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
