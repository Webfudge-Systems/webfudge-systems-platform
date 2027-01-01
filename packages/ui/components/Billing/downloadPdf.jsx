'use client'

import { createRoot } from 'react-dom/client'
import { DocumentPaper, PAPER } from './DocumentPaper'
import { pagesToPdf } from './pagesToPdf'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

export const pdfName = (doc) => `${`${doc.title} ${doc.number} ${doc.to.company || doc.to.name || ''}`.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-')}.pdf`

/** Makes the PDF from the same paper the preview shows. Works from any page; nothing has to be open. */
export async function makeDocumentPdf({ doc, template, accent, scale = 2.5, quality = 0.93 }) {
  const host = document.createElement('div')
  Object.assign(host.style, { position: 'fixed', left: '-12000px', top: '0', width: `${PAPER.width}px`, zIndex: '-1' })
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    const ready = new Promise((done) => { root.render(<DocumentPaper doc={doc} template={template} accent={accent} onPages={done} />) })
    await ready
    await document.fonts?.ready
    await Promise.all([...host.querySelectorAll('img')].map((img) => (img.complete ? null : Promise.race([new Promise((r) => { img.onload = r; img.onerror = r }), wait(6000)]))))
    await wait(80) // the pages settle once the logo and fonts have their real size
    return await pagesToPdf(host, { width: PAPER.width, scale, quality, title: `${doc.title} ${doc.number}`.trim(), author: doc.from.name })
  } finally {
    root.unmount()
    host.remove()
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
