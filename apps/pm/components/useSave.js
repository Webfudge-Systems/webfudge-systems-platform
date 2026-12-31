import { useState } from 'react'

/** Saving state for a dialog: runs the request, keeps the dialog open with the message if it fails. */
export default function useSave(onDone) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const save = async (request) => {
    setSaving(true)
    setError('')
    let res
    try {
      res = await request()
    } catch (e) {
      setError(e?.message || 'Could not save')
      setSaving(false)
      return
    }
    setSaving(false)
    onDone?.(res?.data)
  }
  return { saving, error, save }
}
