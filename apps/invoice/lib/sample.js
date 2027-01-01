import { blankLine, draftToDoc, newDraft } from '@webfudge/ui'

/** A filled-in invoice with the business's own details, to show a design before there is a real one. */
export function sampleDoc(settings = {}) {
  const draft = newDraft('invoice', settings)
  return draftToDoc({
    ...draft,
    number: `${settings.numberPrefix || 'INV-'}${String(settings.nextNumber || 1).padStart(4, '0')}`,
    from: { ...draft.from, name: draft.from.name || 'Your business' },
    to: { ...draft.to, company: 'Sample customer', address: '12 Park Street, Pune', email: 'hello@example.com' },
    lines: [
      { ...blankLine(draft.defaultTax), name: 'Website design', description: 'Five pages', rate: '45000' },
      { ...blankLine(draft.defaultTax), name: 'Hosting', description: 'Three months', qty: '3', rate: '1500' },
    ],
  }, settings)
}
