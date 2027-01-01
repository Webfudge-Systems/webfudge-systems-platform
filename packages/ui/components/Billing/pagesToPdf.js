'use client'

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

/** A4 PDF from every [data-page] inside `host`, each `width` pixels wide and already on the page (it may be off screen). */
export async function pagesToPdf(host, { width, scale = 2, quality = 0.93, title, author }) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  // html2canvas finds the text baseline with a 1px inline image; our CSS reset makes images blocks, which pushes all text down.
  const baseline = document.createElement('style')
  baseline.textContent = 'body > div > img[width="1"][height="1"] { display: inline !important; }'
  document.head.appendChild(baseline)
  try {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    const toMm = 210 / width
    let first = true
    for (const page of host.querySelectorAll('[data-page]')) {
      const canvas = await html2canvas(page, { scale, useCORS: true, backgroundColor: '#ffffff', logging: false })
      if (!first) pdf.addPage()
      first = false
      pdf.addImage(canvas.toDataURL('image/jpeg', quality), 'JPEG', 0, 0, 210, 297)
      addText(pdf, page, toMm)
    }
    pdf.setProperties({ title: title || '', author: author || '' })
    return pdf
  } finally {
    baseline.remove()
  }
}
