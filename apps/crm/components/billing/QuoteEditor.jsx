'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BillingEditor, Button, Card, EmptyState, FileField, FormSkeleton, InlineNotice, Input, PreviewPanel, SegmentedControl, Select,
  draftFromQuote, newDraft, newProposal, proposalPayload, quotePayload,
} from '@webfudge/ui';
import { useAuth } from '@webfudge/auth';
import CRMPageHeader from '../CRMPageHeader';
import { billingService, quoteRecipients } from '../../lib/billing';
import productService, { priceFor } from '../../lib/api/productService';
import proposalService from '../../lib/api/proposalService';
import uploadService from '../../lib/api/uploadService';
import { canWriteCRM } from '../../lib/rbac';

const LIST = '/clients/proposals';
const CRUMBS = [{ label: 'Dashboard', href: '/' }, { label: 'Proposals', href: LIST }];
const KINDS = [
  { value: 'QUOTE', label: 'Quote' },
  { value: 'PROPOSAL', label: 'Proposal' },
  { value: 'SOW', label: 'Statement of work' },
  { value: 'UPLOAD', label: 'Upload a PDF' },
];
const NAMES = { QUOTE: 'quote', PROPOSAL: 'proposal', SOW: 'statement of work', UPLOAD: 'proposal' };
const numberFor = (kind) => `${kind === 'QUOTE' ? 'QT' : 'WFS'}-${Date.now().toString().slice(-6)}`;
const plainUnit = (u) => (/^nos$/i.test(u || '') ? '' : u || '');

/** Client, dates and words stay when someone changes their mind about the kind of document. */
function asKind(d, kind, settings) {
  const fresh = kind === 'QUOTE' ? newDraft('quote', settings) : newProposal(settings, kind);
  if ((d.kind === 'proposal') === (kind !== 'QUOTE')) return { ...d, documentType: kind };
  const { customer, clientId, leadId, to, from, title, date, dueDate, currency, notes, terms, template, accent } = d;
  return { ...fresh, customer, clientId, leadId, to, from, title, date, dueDate, currency, notes, terms, template, accent, number: numberFor(kind) };
}

/** New or edited quote, proposal or statement of work; also an existing PDF filed as a proposal. */
export default function QuoteEditor({ id, kind: startKind = 'PROPOSAL' }) {
  const router = useRouter();
  const params = useSearchParams();
  const { user, currentOrg } = useAuth();
  const [ready, setReady] = useState(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState(startKind);
  const canWrite = canWriteCRM('proposals');

  const lead = params.get('leadCompany');
  const client = params.get('clientAccount');
  useEffect(() => {
    if (!canWrite) return undefined;
    let live = true;
    Promise.all([
      billingService.settings(), quoteRecipients(), billingService.products().catch(() => []), productService.listPriceBooks().catch(() => []),
      productService.getQuotePolicy().catch(() => ({ maxDiscountPct: null })), id ? proposalService.getOne(id) : null,
    ])
      .then(([settings, people, products, books, policy, res]) => {
        if (!live) return;
        const record = res?.data || null;
        let initial;
        if (record) {
          initial = draftFromQuote(record, settings.data);
          if (record.creationMode === 'UPLOAD') setKind('UPLOAD');
          else setKind(initial.documentType);
          const c = initial.clientId && people.data.find((x) => x.clientId === initial.clientId);
          if (c) initial.customer = c.id;
        } else {
          initial = startKind === 'QUOTE' ? newDraft('quote', settings.data) : newProposal(settings.data, startKind);
          initial.number = numberFor(startKind);
          initial.priceBookId = books.find((b) => b.isDefault)?.id || null;
          initial.from = { ...initial.from, name: initial.from.name || currentOrg?.name || '', email: initial.from.email || user?.email || '', person: [user?.firstName, user?.lastName].filter(Boolean).join(' ') };
          const start = people.data.find((c) => (lead && String(c.lead) === lead) || (client && String(c.clientId) === client));
          if (start) Object.assign(initial, { customer: start.lead ? null : start.id, clientId: start.clientId || null, leadId: start.lead || null, to: { name: start.name || '', company: start.company || '', email: start.email || '', phone: start.phone || '', address: start.billingAddress || '', gstin: start.gstin || '' } });
        }
        setReady({ settings, people, products, books, policy, record, initial });
      })
      .catch((e) => live && setError(e?.message || 'Could not open this page'));
    return () => { live = false; };
    // The signed-in person only fills in "prepared by" on a new document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, canWrite]);

  const title = id ? `Edit ${ready?.record?.proposalNumber || NAMES[kind]}` : `New ${NAMES[kind]}`;
  const sent = ready?.record && (['SENT', 'ACCEPTED'].includes(ready.record.status) || ready.record.approval?.state === 'approved') && ready.record.lineItems?.length;
  const header = { title, subtitle: sent ? 'The client has the current version. Saving makes a new one.' : undefined, breadcrumb: [...CRUMBS, { label: title }], showBack: true };
  const back = () => router.push(id ? `${LIST}/${id}` : LIST);

  if (!canWrite) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <CRMPageHeader {...header} />
        <Card><EmptyState title="You can see proposals but not make them" description="Ask an admin to give you access." /></Card>
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <CRMPageHeader {...header} />
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : <div className="grid grid-cols-1 gap-6 lg:grid-cols-2"><FormSkeleton card label="Opening the form" /><FormSkeleton card label="Opening the preview" /></div>}
      </div>
    );
  }

  const { settings, people, products, books, policy, record, initial } = ready;
  if (kind === 'UPLOAD') return <UploadForm header={header} record={record} people={people.data} onBack={back} onKind={id ? null : setKind} initial={initial} />;

  const bookOf = (d) => books.find((b) => String(b.id) === String(d.priceBookId)) || null;
  const fromProduct = (p, d) => ({ productId: p.id, name: p.name, description: p.description || '', hsnSac: p.hsnSac || '', unit: plainUnit(p.unit), rate: String(priceFor(p, bookOf(d))), taxRate: Number(p.gstRate) || 0 });
  // A bundle becomes its own lines, each with its HSN and GST; add-ons can be removed again.
  const lineFrom = (p, d) => (p.bundleItems?.length
    ? p.bundleItems.map((it) => ({ it, c: products.find((x) => x.id === it.productId) })).filter(({ c }) => c).map(({ it, c }) => ({ ...fromProduct(c, d), name: it.optional ? `${c.name} (add-on)` : c.name, qty: String(it.qty || 1) }))
    : fromProduct(p, d));

  /** Same rule as the server: how far below the price book a line goes, against the product's, book's or company's limit. */
  const notice = (d) => {
    if (d.kind !== 'quote') return null;
    const book = bookOf(d);
    const over = d.lines.flatMap((l) => {
      const p = l.productId && products.find((x) => x.id === l.productId);
      const unit = Number(l.rate) || 0;
      const ref = Math.max(unit, p ? priceFor(p, book) : unit);
      const limit = p?.maxDiscountPct ?? book?.maxDiscountPct ?? policy.maxDiscountPct;
      const off = ref ? Math.round((1 - (unit * (1 - (Number(l.discountPct) || 0) / 100)) / ref) * 10000) / 100 : 0;
      return limit != null && l.name && off > limit ? [`${l.name} is ${off}% off, the limit is ${limit}%`] : [];
    });
    return over.length ? `${over.join('. ')}. A manager has to approve this quote before it can be sent.` : null;
  };

  const save = async (d) => {
    const body = d.kind === 'quote' ? quotePayload(d) : proposalPayload(d);
    if (id) {
      const { creationMode, ...changes } = body;
      await proposalService.update(id, { ...changes, ...(d.number.trim() ? { proposalNumber: d.number.trim() } : {}) });
      return router.push(`${LIST}/${id}`);
    }
    const res = await proposalService.create({ ...body, status: 'DRAFT', proposalNumber: d.number.trim() || numberFor(d.documentType) });
    const made = res?.id ?? res?.data?.id;
    return router.push(made ? `${LIST}/${made}` : LIST);
  };

  return (
    <BillingEditor
      key={id || 'new'}
      Header={CRMPageHeader}
      header={header}
      initial={initial}
      settings={settings.data}
      canSaveDefault={settings.canEdit}
      saveDefaultDesign={(p) => billingService.saveSettings({ pdfTemplate: p.template, pdfAccent: p.accent })}
      customers={people.data}
      grow={people.grow}
      saveCustomer={people.readOnly ? null : billingService.saveCustomer}
      products={products}
      lineFrom={lineFrom}
      notice={notice}
      editing={Boolean(id)}
      kindSwitch={id ? null : ({ setDraft }) => (
        <SegmentedControl aria-label="Kind of document" value={kind} options={KINDS} onChange={(k) => { setKind(k); if (k !== 'UPLOAD') setDraft((d) => asKind(d, k, settings.data)); }} />
      )}
      extra={({ draft, setDraft }) => (draft.kind === 'quote' && books.length ? (
        <Select
          label="Price book"
          menuPortal
          allowEmpty
          placeholder="List prices"
          value={draft.priceBookId ? String(draft.priceBookId) : ''}
          options={books.map((b) => ({ value: String(b.id), label: b.name }))}
          onChange={(v) => setDraft((d) => {
            const next = { ...d, priceBookId: v ? Number(v) : null };
            return { ...next, lines: d.lines.map((l) => { const p = l.productId && products.find((x) => x.id === l.productId); return p ? { ...l, rate: String(priceFor(p, bookOf(next))) } : l; }) };
          })}
        />
      ) : null)}
      onSave={save}
      onCancel={back}
    />
  );
}

/** A proposal made elsewhere: who it is for, what it is worth, and the PDF itself. */
function UploadForm({ header, record, people, initial, onBack, onKind }) {
  const router = useRouter();
  const [f, setF] = useState({ title: record?.title || '', validUntil: record?.validUntil || initial.dueDate, totalValue: record?.totalValue ? String(record.totalValue) : '', who: initial.leadId ? `lead-${initial.leadId}` : initial.customer || '' });
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!file) return undefined;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const shown = url || record?.proposalFile?.url || '';

  const save = async () => {
    const c = people.find((x) => String(x.id) === String(f.who));
    if (!c && !record) return setError('Choose who this is for.');
    if (!f.title.trim()) return setError('Give it a title.');
    if (!file && !record?.proposalFile) return setError('Add the PDF.');
    setBusy(true);
    setError('');
    try {
      const uploaded = file ? await uploadService.uploadFile(file) : null;
      const body = {
        title: f.title.trim(), projectName: f.title.trim(), validUntil: f.validUntil || null, totalValue: Number(f.totalValue) || 0, ...(uploaded ? { proposalFile: uploaded.id } : {}),
        ...(c ? { clientAccount: c.clientId || null, leadCompany: c.lead || null, clientCompanyName: c.company || c.name, clientContactName: c.name || null, clientEmail: c.email || null, clientPhone: c.phone || null, clientAddress: c.billingAddress || null } : {}),
      };
      const res = record
        ? await proposalService.update(record.id, body)
        : await proposalService.create({ ...body, creationMode: 'UPLOAD', documentType: 'PROPOSAL', status: 'DRAFT', proposalNumber: numberFor('UPLOAD'), date: initial.date, currency: initial.currency, preparedByCompany: initial.from.name || null, preparedByName: initial.from.person || null, preparedByEmail: initial.from.email || null });
      const made = record?.id || res?.id || res?.data?.id;
      router.push(made ? `${LIST}/${made}` : LIST);
    } catch (e) {
      setError(e?.message || 'Could not save. Please try again.');
      setBusy(false);
    }
    return undefined;
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <CRMPageHeader {...header} actions={<><Button variant="secondary" rounded="pill" onClick={onBack}>Cancel</Button><Button rounded="pill" loading={busy} onClick={save}>{record ? 'Save changes' : 'Save proposal'}</Button></>} />
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card>
          <div className="space-y-5">
            {onKind ? <SegmentedControl aria-label="Kind of document" value="UPLOAD" options={KINDS} onChange={onKind} /> : null}
            <Select label="For" searchable menuPortal allowEmpty placeholder="Choose a client or lead" value={String(f.who)} onChange={(who) => setF({ ...f, who })} options={people.map((c) => ({ value: String(c.id), label: `${c.company || c.name}${c.lead ? ' (lead)' : ''}` }))} />
            <Input label="Title" placeholder="Website redesign" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Value" type="number" min="0" step="any" value={f.totalValue} onChange={(e) => setF({ ...f, totalValue: e.target.value })} />
              <Input label="Valid until" type="date" value={f.validUntil || ''} onChange={(e) => setF({ ...f, validUntil: e.target.value })} />
            </div>
            <FileField label="PDF" accept="application/pdf,.pdf" maxBytes={20 * 1048576} value={file || (record?.proposalFile ? { name: record.proposalFile.name, size: (record.proposalFile.size || 0) * 1024 } : null)} onFile={(x) => { if (/\.pdf$/i.test(x.name)) { setFile(x); setError(''); } else setError('Only PDF files can be added.'); }} onClear={() => { setFile(null); setUrl(''); }} onReject={setError} />
          </div>
        </Card>
        <div className="lg:sticky lg:top-20">
          <PreviewPanel>
            {shown ? <iframe src={shown} title="Uploaded PDF" className="h-[70vh] w-full rounded-lg bg-white" /> : <div className="grid h-64 place-items-center rounded-lg bg-white text-sm text-ink-2">Your PDF shows here once you add it.</div>}
          </PreviewPanel>
        </div>
      </div>
    </div>
  );
}
