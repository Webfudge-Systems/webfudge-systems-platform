'use client'

import { useEffect, useState } from 'react'
import { Button, InlineNotice, Modal, Select } from '@webfudge/ui'
import strapiClient from '../../lib/strapiClient'
import { ErrorNotice, LANGUAGES, toError } from '../triage/shared'

const CLOSED = ['completed', 'cancelled', 'archived']

export default function WriteUpdateModal({ thisWeek, onClose, onWritten }) {
  const [projects, setProjects] = useState([])
  const [projectId, setProjectId] = useState('')
  const [language, setLanguage] = useState('en')
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    strapiClient
      .get('/projects', { 'pagination[pageSize]': 200, 'fields[0]': 'name', 'fields[1]': 'status', sort: 'name:asc' })
      .then((r) => setProjects((r?.data || []).map((p) => ({ id: p.id, name: p.name ?? p.attributes?.name, status: p.status ?? p.attributes?.status }))))
      .catch((e) => setError(toError(e)))
  }, [])

  const existing = thisWeek.find((r) => String(r.project?.id) === projectId)
  const alreadySent = existing && Object.values(existing.versions || {}).some((v) => v.state === 'sent')

  const submit = async (e) => {
    e.preventDefault()
    setWriting(true)
    setError(null)
    try {
      const res = await strapiClient.post('/status-reports/generate', { projectId: Number(projectId), language })
      onWritten(res.data)
    } catch (err) {
      setError(toError(err))
      setWriting(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} size="md" title="Write an update" description="Nexa reads this week's tasks and drafts two messages, one for the client and one for the team. You check them before anything is sent.">
      <form onSubmit={submit} className="space-y-4">
        <Select
          label="Project"
          value={projectId}
          onChange={setProjectId}
          placeholder="Pick a project"
          options={projects.filter((p) => !CLOSED.includes(String(p.status || '').toLowerCase())).map((p) => ({ value: String(p.id), label: p.name }))}
        />
        <Select label="Language" allowEmpty={false} value={language} onChange={setLanguage} options={LANGUAGES} />
        {alreadySent ? (
          <InlineNotice tone="info">This week&apos;s update for this project has already been sent.</InlineNotice>
        ) : existing ? (
          <InlineNotice tone="warning">This project has a draft for this week. Writing again replaces it, with any edits.</InlineNotice>
        ) : null}
        <ErrorNotice error={error} />
        <Modal.Footer>
          <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" rounded="pill" loading={writing} disabled={!projectId || alreadySent}>
            Write update
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}
