import { billingDate, billingToday, daysBetween } from '../Billing/billing'
import { pagesToPdf } from '../Billing/pagesToPdf'
import { CHART } from '../DashboardCharts/chartTokens'
import { cellText, rawValue } from './cells'

/**
 * One report, three files. A report is
 * { title, period, company?, figures: [{ label, value }], chart?: { title, points: [{ label, value, text }] },
 *   sections: [{ title, hint?, columns, rows, pdf? }] }; `pdf: false` keeps a long list out of the PDF.
 */

const NUMERIC = ['money', 'number', 'percent', 'hours']
const filled = (report) => report.sections.filter((s) => s.rows.length)

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export const fileName = (report, ending) => `${`${report.title} ${report.period || billingToday()}`.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-')}.${ending}`

/* ---------- CSV ---------- */

/** Text that starts like a formula would run when the file is opened in Excel, so it gets a quote in front. */
const safeText = (v) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v)
const quoted = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
const csvCell = (col, row) => {
  const v = rawValue(col, row)
  if (v === null || v === undefined || v === '') return ''
  return NUMERIC.includes(col.type) ? String(v) : quoted(safeText(col.type === 'date' ? String(v).slice(0, 10) : String(v)))
}
export const tableCsv = ({ columns, rows }) => [columns.map((c) => quoted(c.label)).join(','), ...rows.map((r) => columns.map((c) => csvCell(c, r)).join(','))].join('\n')

const saveCsv = (text, name) => saveFile(new Blob([`\ufeff${text}`], { type: 'text/csv;charset=utf-8' }), name)
export const downloadTableCsv = (section, report) => saveCsv(tableCsv(section), fileName({ title: `${report?.title || ''} ${section.title}`, period: report?.period }, 'csv'))

export function reportCsv(report) {
  const head = [quoted(report.title), quoted(report.period || ''), '', ...report.figures.map((f) => `${quoted(f.label)},${quoted(safeText(String(f.value)))}`)]
  return [head.join('\n'), ...filled(report).map((s) => `${quoted(s.title)}\n${tableCsv(s)}`)].join('\n\n')
}

/* ---------- Excel ---------- */

const xml = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
/** Styles by position: plain, title, column heading, money, percent, date, number. */
const STYLE = { title: 1, head: 2, money: 3, percent: 4, date: 5, number: 6, hours: 6 }

function colName(i) {
  let n = i + 1
  let out = ''
  for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out
  return out
}
const textCell = (ref, v, style = 0) => `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`
function excelCell(ref, col, row) {
  const v = rawValue(col, row)
  if (v === null || v === undefined || v === '') return ''
  if (NUMERIC.includes(col.type) && Number.isFinite(Number(v))) return `<c r="${ref}" s="${STYLE[col.type]}"><v>${col.type === 'percent' ? Number(v) / 100 : Number(v)}</v></c>`
  if (col.type === 'date' && /^\d{4}-\d\d-\d\d/.test(v)) return `<c r="${ref}" s="${STYLE.date}"><v>${daysBetween('1899-12-30', v)}</v></c>`
  return textCell(ref, v)
}
const sheetXml = (widths, rows, frozen) => `${HEAD}<worksheet xmlns="${MAIN}">${frozen ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ''}<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((cells, i) => `<row r="${i + 1}">${cells}</row>`).join('')}</sheetData></worksheet>`

/** Real .xlsx bytes: a summary sheet, then one sheet for each table, with numbers and dates Excel can work with. */
export async function reportXlsx(report) {
  const { strToU8, zipSync } = await import('fflate')
  const taken = new Set(['summary'])
  const sheets = [{
    name: 'Summary',
    body: sheetXml([34, 26], [textCell('A1', report.title, STYLE.title), textCell('A2', report.period || ''), '', ...report.figures.map((f, i) => textCell(`A${i + 4}`, f.label) + textCell(`B${i + 4}`, f.value))]),
  }]
  for (const s of filled(report)) {
    const base = s.title.replace(/[[\]:*?/\\']/g, ' ').trim().slice(0, 28) || 'Table'
    let name = base
    for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base} ${n}`
    taken.add(name.toLowerCase())
    const widths = s.columns.map((c) => Math.min(44, Math.max(12, c.label.length + 4, ...s.rows.slice(0, 200).map((r) => cellText(c, r).length + 3))))
    sheets.push({
      name,
      body: sheetXml(widths, [s.columns.map((c, i) => textCell(`${colName(i)}1`, c.label, STYLE.head)).join(''), ...s.rows.map((r, y) => s.columns.map((c, i) => excelCell(`${colName(i)}${y + 2}`, c, r)).join(''))], true),
    })
  }
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${RELS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="d mmm yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF4F2E8"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="1" applyFont="1"/><xf fontId="2" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="9" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  }
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = s.body })
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, body]) => [name, strToU8(body)])))
}

/* ---------- PDF ---------- */

const PAGE = { width: 794, height: 1123, side: 48, foot: 56 }
const PDF_ROWS = 60

function make(tag, style, text) {
  const el = document.createElement(tag)
  Object.assign(el.style, style)
  if (text !== undefined) el.textContent = text
  return el
}

const figureGrid = (figures) => {
  const grid = make('div', { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', margin: '28px 0 0' })
  for (const f of figures) {
    const box = make('div', { background: CHART.canvas, borderRadius: '14px', padding: '14px 16px' })
    box.append(make('div', { fontSize: '11px', color: CHART.ink2 }, f.label), make('div', { fontSize: '20px', fontWeight: '600', letterSpacing: '-0.02em', marginTop: '6px' }, String(f.value)))
    grid.append(box)
  }
  return grid
}

function barChart({ title, points }) {
  const box = make('div', { margin: '28px 0 0' })
  const max = Math.max(1, ...points.map((p) => p.value))
  const bars = make('div', { display: 'flex', alignItems: 'flex-end', gap: '6px', height: '170px', marginTop: '14px' })
  const names = make('div', { display: 'flex', gap: '6px', marginTop: '8px' })
  const every = Math.ceil(points.length / 12)
  points.forEach((p, i) => {
    const slot = make('div', { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', height: '100%' })
    if (p.value && points.length <= 13) slot.append(make('div', { fontSize: '9px', color: CHART.ink, marginBottom: '5px', whiteSpace: 'nowrap' }, p.text))
    slot.append(make('div', { width: '100%', maxWidth: '30px', height: `${Math.round((p.value / max) * 145)}px`, minHeight: '2px', background: p.value ? CHART.accent : CHART.canvas2, borderRadius: '5px 5px 0 0' }))
    bars.append(slot)
    names.append(make('div', { flex: '1', minWidth: '0', fontSize: '9px', color: CHART.ink3, textAlign: 'center', whiteSpace: 'nowrap' }, i % every ? '' : p.label))
  })
  box.append(make('div', { fontSize: '15px', fontWeight: '600' }, title), bars, names)
  return box
}

/** Lays the report out on A4 pages inside `host`; a table that runs over carries its headings to the next page. */
function layPages(host, report) {
  let page
  let body
  const newPage = () => {
    page = make('div', { position: 'relative', boxSizing: 'border-box', width: `${PAGE.width}px`, height: `${PAGE.height}px`, background: '#fff', color: CHART.ink, padding: `${PAGE.side}px`, overflow: 'hidden' })
    page.dataset.page = ''
    body = make('div', {})
    page.append(body)
    host.append(page)
  }
  const fits = () => body.offsetHeight <= PAGE.height - PAGE.side - PAGE.foot
  const add = (el) => {
    body.append(el)
    if (fits() || body.childElementCount === 1) return
    newPage()
    body.append(el)
  }

  newPage()
  const head = make('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '24px' })
  const words = make('div', {})
  words.append(make('div', { fontSize: '28px', fontWeight: '600', letterSpacing: '-0.02em', lineHeight: '1.2' }, report.title), make('div', { fontSize: '13px', color: CHART.ink2, marginTop: '6px' }, report.period || ''))
  head.append(words, make('div', { fontSize: '13px', fontWeight: '600', textAlign: 'right' }, report.company || ''))
  add(head)
  if (report.figures.length) add(figureGrid(report.figures))
  if (report.chart?.points.some((p) => p.value)) add(barChart(report.chart))

  for (const s of filled(report).filter((x) => x.pdf !== false).map((x) => ({ ...x, columns: x.columns.filter((c) => c.pdf !== false) }))) {
    const grid = { display: 'grid', gridTemplateColumns: `minmax(0, 2fr) repeat(${s.columns.length - 1}, minmax(0, 1fr))`, gap: '10px', fontSize: '11px', borderBottom: `1px solid ${CHART.line}` }
    const line = (cells, style) => {
      const row = make('div', { ...grid, ...style })
      cells.forEach((text, i) => row.append(make('div', { textAlign: i && s.columns[i].type && s.columns[i].type !== 'text' ? 'right' : 'left', overflowWrap: 'anywhere' }, text)))
      return row
    }
    const heading = (again) => {
      const el = make('div', { paddingTop: again ? '0' : '30px' })
      el.append(make('div', { fontSize: '15px', fontWeight: '600', marginBottom: '8px' }, again ? `${s.title}, continued` : s.title), line(s.columns.map((c) => c.label), { color: CHART.ink3, padding: '7px 0' }))
      return el
    }
    add(heading())
    s.rows.slice(0, PDF_ROWS).forEach((r, i) => {
      const row = line(s.columns.map((c) => cellText(c, r)), { padding: '8px 0' })
      body.append(row)
      if (fits()) return
      const title = i === 0 ? row.previousElementSibling : null // never leave a heading alone at the bottom of a page
      newPage()
      body.append(title || heading(true), row)
    })
    if (s.rows.length > PDF_ROWS) add(make('div', { fontSize: '11px', color: CHART.ink3, padding: '8px 0' }, `The first ${PDF_ROWS} of ${s.rows.length}. The Excel file has all of them.`))
  }

  const pages = [...host.children]
  pages.forEach((p, i) => {
    const foot = make('div', { position: 'absolute', left: `${PAGE.side}px`, right: `${PAGE.side}px`, bottom: '26px', display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: CHART.ink3 })
    foot.append(make('div', {}, `Made on ${billingDate(billingToday())}`), make('div', {}, `Page ${i + 1} of ${pages.length}`))
    p.append(foot)
  })
}

export async function makeReportPdf(report) {
  const host = make('div', { position: 'fixed', left: '-12000px', top: '0', width: `${PAGE.width}px`, zIndex: '-1', lineHeight: '1.4' })
  document.body.appendChild(host)
  try {
    await document.fonts?.ready
    layPages(host, report)
    return await pagesToPdf(host, { width: PAGE.width, scale: 2, quality: 0.9, title: report.title, author: report.company })
  } finally {
    host.remove()
  }
}

/** Makes the file and saves it. `format` is pdf, xlsx or csv. */
export async function downloadReport(report, format) {
  if (format === 'pdf') (await makeReportPdf(report)).save(fileName(report, 'pdf'))
  else if (format === 'xlsx') saveFile(new Blob([await reportXlsx(report)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName(report, 'xlsx'))
  else saveCsv(reportCsv(report), fileName(report, 'csv'))
}
