'use client'

import { useMemo, useState } from 'react'
import { Badge, Button, Card, EmptyState, FileField, Input, Modal, SegmentedControl, SelectField, TabsWithActions, ListSkeleton } from '@webfudge/ui'
import { ImageIcon, Plus, Trash2, Video } from 'lucide-react'
import { AccessNote, Field, Notice, Page, TestModeNotice } from './shared'
import { API_BASE, adsApi, uploadFile } from '../lib/api'
import { resolveMediaUrl } from '@webfudge/utils'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { ASPECTS, CREATIVE_STATUS } from '../lib/constants'

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm'
const MAX_BYTES = 200 * 1024 * 1024
const isVideo = (file) => String(file?.type).startsWith('video/')

function AddCreative({ accounts, onDone, onCancel }) {
  const [mode, setMode] = useState('upload')
  const [file, setFile] = useState(null)
  const [f, setF] = useState({ accountId: accounts[0]?.id || '', name: '', type: 'image', assetUrl: '', aspect: '1:1', tags: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const pick = (picked) => { setErr(''); setFile(picked); setF((x) => ({ ...x, name: x.name || picked.name.replace(/\.[^.]+$/, ''), type: isVideo(picked) ? 'video' : 'image' })) }
  async function submit(e) {
    e.preventDefault(); setErr('')
    if (mode === 'upload' && !file) { setErr('Choose a file to upload.'); return }
    try {
      const tags = f.tags.split(',').map((t) => t.trim()).filter(Boolean)
      const body = { accountId: Number(f.accountId), name: f.name, aspect: f.aspect, tags }
      if (mode === 'upload') {
        setBusy('upload')
        body.fileId = (await uploadFile(file)).id
        if (!isVideo(file)) delete body.aspect // the server reads the shape from the image
      } else {
        Object.assign(body, { type: f.type, assetUrl: f.assetUrl })
      }
      setBusy('save')
      await adsApi.creatives.create(body)
      onDone()
    } catch (x) { setErr(x.message); setBusy('') }
  }
  return (
    <form onSubmit={submit} className="space-y-4" data-testid="creative-form">
      <SegmentedControl aria-label="How to add" value={mode} onChange={(v) => { setMode(v); setErr('') }} options={[{ value: 'upload', label: 'Upload a file' }, { value: 'link', label: 'Paste a link' }]} />
      <div className="grid gap-4 md:grid-cols-2">
        <Input label="Name" required value={f.name} onChange={set('name')} placeholder="Spring hero, square" />
        <Field label="Ad account"><SelectField value={f.accountId} onChange={set('accountId')} required>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField></Field>
      </div>
      {mode === 'upload' ? (
        <>
          <FileField label="Image or video" accept={ACCEPT} maxBytes={MAX_BYTES} value={file} onFile={pick} onClear={() => setFile(null)} onReject={setErr} busy={busy === 'upload'} hint="JPG, PNG, WebP or GIF up to 10 MB. MP4, MOV or WebM up to 200 MB." />
          {file && isVideo(file) && <Field label="Shape"><SelectField value={f.aspect} onChange={set('aspect')}>{ASPECTS.map((a) => <option key={a}>{a}</option>)}</SelectField></Field>}
        </>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Type"><SelectField value={f.type} onChange={set('type')}><option value="image">Image</option><option value="video">Video</option></SelectField></Field>
            <Field label="Shape"><SelectField value={f.aspect} onChange={set('aspect')}>{ASPECTS.map((a) => <option key={a}>{a}</option>)}</SelectField></Field>
          </div>
          <Input label="Link to the file" required value={f.assetUrl} onChange={set('assetUrl')} placeholder="https://" />
        </>
      )}
      <Input label="Tags (comma separated)" value={f.tags} onChange={set('tags')} placeholder="spring, offer" />
      <Notice tone="error">{err}</Notice>
      <div className="flex gap-2"><Button loading={busy === 'upload'} type="submit" rounded="pill" disabled={Boolean(busy)}>{busy === 'upload' ? 'Uploading…' : busy ? 'Saving…' : 'Add to library'}</Button><Button type="button" variant="secondary" rounded="pill" onClick={onCancel}>Cancel</Button></div>
    </form>
  )
}

export default function CreativesApp() {
  const { can } = useAdsRole()
  const list = useLoad(() => adsApi.creatives.list({ pageSize: 200 }).then((r) => r.data), [])
  const accounts = useLoad(() => adsApi.accounts.list().then((r) => r.data.filter((a) => a.status === 'connected')), [])
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState('')
  const all = list.data || []
  const shown = useMemo(() => {
    const t = search.trim().toLowerCase()
    return all.filter((c) => (tab === 'all' || c.type === tab) && (!t || c.name.toLowerCase().includes(t) || (c.tags || []).some((x) => x.toLowerCase().includes(t))))
  }, [all, tab, search])
  const edit = can('creatives.edit')

  if (!can('creatives')) return <AccessNote title="Creatives">Your role cannot see the library.</AccessNote>
  const remove = async (c) => {
    if (!window.confirm(`Delete ${c.name}?`)) return
    setErr('')
    try { await adsApi.creatives.remove(c.id); await list.reload() } catch (e) { setErr(e.message) }
  }

  return (
    <Page
      breadcrumb={[{ label: 'Library' }, { label: 'Creatives' }]}
      title="Creatives"
      subtitle="The images and videos your ads use, in one place."
      actions={edit ? <Button rounded="pill" onClick={() => setAdding(true)} disabled={!accounts.data?.length}><Plus className="mr-2 h-4 w-4" />Add creative</Button> : null}
    >
      <TestModeNotice />
      {accounts.data && !accounts.data.length && <Notice>Connect an ad account first, then add creatives.</Notice>}
      <Notice tone="error">{err || list.error}</Notice>
      <TabsWithActions
        variant="pill"
        tabs={[['all', 'All'], ['image', 'Images'], ['video', 'Videos'], ['carousel', 'Carousels']].map(([key, label]) => ({ key, label, badge: key === 'all' ? all.length : all.filter((c) => c.type === key).length }))}
        activeTab={tab} onTabChange={setTab} showSearch searchQuery={search} onSearchChange={setSearch} searchPlaceholder="Search name or tag"
      />
      {shown.length === 0 ? (
        list.loading && !list.data ? <ListSkeleton card rows={5} label="Loading creatives" /> : <Card><EmptyState icon={ImageIcon} title="No creatives here" description={all.length ? 'Try another tab or search.' : 'Add your first image or video to use it in ads.'} /></Card>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-6">
          {shown.map((c) => (
            <Card key={c.id} padding={false} className="overflow-hidden">
              <div className="flex aspect-square items-center justify-center bg-canvas">{c.thumbnailUrl ? <img src={resolveMediaUrl(c.thumbnailUrl, API_BASE)} alt={c.name} className="h-full w-full object-cover" /> : c.type === 'video' ? <Video className="h-8 w-8 text-ink-3" aria-hidden="true" /> : null}</div>
              <div className="space-y-1.5 p-3">
                <p className="truncate text-sm font-semibold text-ink">{c.name}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={CREATIVE_STATUS[c.status]?.[1]} size="sm">{CREATIVE_STATUS[c.status]?.[0] || c.status}</Badge>
                  <span className="text-xs text-ink-2">{c.type} · {c.aspect}</span>
                </div>
                {edit && <Button variant="ghost" size="sm" rounded="pill" className="!px-2 !text-rose-ink" onClick={() => remove(c)} aria-label={`Delete ${c.name}`}><Trash2 className="mr-1 h-3.5 w-3.5" />Delete</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal isOpen={adding} onClose={() => setAdding(false)} title="Add creative" size="lg">
        {adding ? <AddCreative accounts={accounts.data || []} onCancel={() => setAdding(false)} onDone={() => { setAdding(false); list.reload() }} /> : null}
      </Modal>
    </Page>
  )
}
