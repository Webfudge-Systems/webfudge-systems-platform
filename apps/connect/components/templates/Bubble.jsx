import { renderText } from '../../lib/templatesApi'

/** WhatsApp-style preview of a template (header, body, footer, buttons). `values` fill the {{n}} placeholders. */
export default function Bubble({ tpl, values = [] }) {
  const h = tpl.header || { type: 'none' }
  return (
    <div className="max-w-xs rounded-lg rounded-tl-none bg-white p-2 text-sm shadow dark:bg-neutral-800" data-testid="template-bubble">
      {h.type === 'text' && <div className="mb-1 font-semibold">{h.text}</div>}
      {h.type !== 'none' && h.type !== 'text' && <div className="mb-1 flex h-24 items-center justify-center rounded bg-canvas-2 text-xs uppercase text-ink-2 dark:bg-neutral-700">{h.type}</div>}
      <p className="whitespace-pre-wrap">{renderText(tpl.body, values)}</p>
      {tpl.footer && <div className="mt-1 text-xs text-ink-2 dark:text-neutral-400">{tpl.footer}</div>}
      {(tpl.buttons || []).length > 0 && (
        <div className="mt-2 space-y-1 border-t border-line pt-1 dark:border-neutral-700">
          {tpl.buttons.map((b, i) => <div key={i} className="rounded bg-canvas py-1 text-center text-xs font-medium text-sky-700 dark:bg-neutral-900 dark:text-sky-300">{b.text}</div>)}
        </div>
      )}
    </div>
  )
}
