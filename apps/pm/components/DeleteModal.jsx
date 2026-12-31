'use client'

import { Button, InlineNotice, Modal } from '@webfudge/ui'
import useSave from './useSave'

/** Asks before something that cannot be undone. */
export default function DeleteModal({ title, confirmLabel = 'Delete', children, request, onClose, onDeleted }) {
  const { saving, error, save } = useSave(onDeleted)
  return (
    <Modal isOpen onClose={onClose} size="sm" title={title}>
      <p className="text-sm text-ink-2">{children}</p>
      {error ? <InlineNotice tone="error" className="mt-4">{error}</InlineNotice> : null}
      <Modal.Footer>
        <Button variant="outline" rounded="pill" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" rounded="pill" loading={saving} onClick={() => save(request)}>
          {confirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  )
}
