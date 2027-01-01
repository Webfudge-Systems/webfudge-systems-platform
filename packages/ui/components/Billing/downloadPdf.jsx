'use client'

import { createRoot } from 'react-dom/client'
import { DocumentPaper, PAPER } from './DocumentPaper'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** Words under the picture, unseen, so the PDF can still be searched and copied from. */
function addText(pdf, page, toMm) {
  const origin = page.getBoundingClientRect()
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim()
    if (!text) continue
    range.selectNodeContents(node)
    const box = range.getClientRects()[0]
    if (!box) continue
    const size = parseFloat(getComputedStyle(node.parentElement).fontSize) || 12
    pdf.setFontSize(size * 0.75)
    pdf.text(text.replace(/₹\s?/g, 'Rs ').replace(/[^\x20-\x7e\xa0-\xff]/g, ' '), (box.left - origin.left) * toMm, (box.bottom - origin.top) * toMm - 1, { renderingMode: 'invisible' })
  }
}

export const pdfName = (doc) => `${`${doc.title} ${doc.number} ${doc.to.company || doc.to.name || ''}`.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-')}.pdf`

/** Makes the PDF from the same paper the preview shows. Works from any page; nothing has to be open. */
export async function makeDocumentPdf({ doc, template, accent, scale = 2.5, quality = 0.93 }) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  const host = document.createElement('div')
  Object.assign(host.style, { position: 'fixed', left: '-12000px', top: '0', width: `${PAPER.width}px`, zIndex: '-1' })
  document.body.appendChild(host)
  // html2canvas finds the text baseline with a 1px inline image; our CSS reset makes images blocks, which pushes all text down.
  const baseline = document.createElement('style')
  baseline.textContent = 'body > div > img[width="1"][height="1"] { display: inline !important; }'
  document.head.appendChild(baseline)
  const root = createRoot(host)
  try {
    const ready = new Promise((done) => { root.render(<DocumentPaper doc={doc} template={template} accent={accent} onPages={done} />) })
    await ready
    await document.fonts?.ready
    await Promise.all([...host.querySelectorAll('img')].map((img) => (img.complete ? null : Promise.race([new Promise((r) => { img.onload = r; img.onerror = r }), wait(6000)]))))
    await wait(80) // the pages settle once the logo and fonts have their real size
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    const toMm = 210 / PAPER.width
    let first = true
    for (const page of host.querySelectorAll('[data-page]')) {
      const canvas = await html2canvas(page, { scale, useCORS: true, backgroundColor: '#ffffff', logging: false })
      if (!first) pdf.addPage()
      first = false
      pdf.addImage(canvas.toDataURL('image/jpeg', quality), 'JPEG', 0, 0, 210, 297)
      addText(pdf, page, toMm)
    }
    pdf.setProperties({ title: `${doc.title} ${doc.number}`.trim(), author: doc.from.name || '' })
    return pdf
  } finally {
    root.unmount()
    host.remove()
    baseline.remove()
  }
}

/** One click: make it and save it. */
export async function downloadDocumentPdf(args) {
  const pdf = await makeDocumentPdf(args)
  pdf.save(pdfName(args.doc))
}

/** A lighter copy for email, as base64. */
export async function emailDocumentPdf(args) {
  const pdf = await makeDocumentPdf({ ...args, scale: 2, quality: 0.82 })
  return { filename: pdfName(args.doc), content: pdf.output('datauristring').split(',')[1] }
}
