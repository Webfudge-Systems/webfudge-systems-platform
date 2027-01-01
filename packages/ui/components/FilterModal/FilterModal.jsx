'use client'

import { useEffect, useState } from 'react'
import { Filter } from 'lucide-react'
import { Button } from '../Button'
import { Modal } from '../Modal'

/** Filters of a list, applied together: children get (draft, set) and `none` is the empty filter. */
export function FilterModal({ isOpen, onClose, title, value, none, onApply, children }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => { if (isOpen) setDraft(value) }, [isOpen, value])
  const apply = (next) => { onApply(next); onClose() }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} icon={Filter}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); apply(draft) }}>
        {children(draft, (patch) => setDraft((f) => ({ ...f, ...patch })))}
        <Modal.Footer>
          <Button type="button" variant="ghost" rounded="pill" className="mr-auto" onClick={() => apply(none)}>Clear all</Button>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
          <Button type="submit" rounded="pill">Apply</Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}
