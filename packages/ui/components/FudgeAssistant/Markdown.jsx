import { Fragment } from 'react'

/**
 * Small, safe markdown for chat answers: **bold**, "- " bullets, "1." lists and simple | tables.
 * Builds React nodes only (never raw HTML), so model or customer text cannot inject markup.
 */

function inline(text, keyBase) {
  return String(text)
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, i) => (part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={`${keyBase}-${i}`}>{part.slice(2, -2)}</strong> : <Fragment key={`${keyBase}-${i}`}>{part}</Fragment>))
}

const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l)
const isSeparator = (l) => /^\s*\|[\s:|-]+\|\s*$/.test(l)
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

export function Markdown({ text }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i += 1
      continue
    }
    if (isTableRow(line)) {
      const rows = []
      while (i < lines.length && isTableRow(lines[i])) {
        if (!isSeparator(lines[i])) rows.push(cells(lines[i]))
        i += 1
      }
      const [head, ...body] = rows
      out.push(
        <div key={`t${i}`} className="my-2 overflow-x-auto rounded-ctl border border-line">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-canvas text-ink-2">
              <tr>{head.map((c, k) => <th key={k} className="px-2.5 py-1.5 font-medium">{inline(c, `h${k}`)}</th>)}</tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="border-t border-line">{r.map((c, k) => <td key={k} className="px-2.5 py-1.5">{inline(c, `c${ri}-${k}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }
    if (/^\s*([-*•])\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const items = []
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/.test(lines[i]) : /^\s*([-*•])\s+/.test(lines[i]))) {
        items.push(lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*([-*•])\s+/, ''))
        i += 1
      }
      const Tag = ordered ? 'ol' : 'ul'
      out.push(
        <Tag key={`l${i}`} className={`my-1.5 space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'}`}>
          {items.map((it, k) => <li key={k}>{inline(it, `i${k}`)}</li>)}
        </Tag>
      )
      continue
    }
    out.push(<p key={`p${i}`} className="my-1.5">{inline(line, `p${i}`)}</p>)
    i += 1
  }
  return <div className="break-words text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">{out}</div>
}
