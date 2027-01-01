'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Check, Clock, Pencil, PenLine, Receipt, Send, Trash2, X } from 'lucide-react';
import {
  Badge, BillingDetail, BillingSection, Button, Card, ConfirmModal, DetailSkeleton, InlineNotice, QUOTE_STATUS,
  billingDate, billingMoney, billingToday, daysBetween, draftFromQuote, draftToDoc, draftTotals,
} from '@webfudge/ui';
import CRMPageHeader from '../../../../components/CRMPageHeader';
import { billingService } from '../../../../lib/billing';
import productService from '../../../../lib/api/productService';
import proposalService from '../../../../lib/api/proposalService';
import { canManageCRM, canWriteCRM } from '../../../../lib/rbac';

const LIST = '/clients/proposals';
const KIND = { QUOTE: 'Quote', PROPOSAL: 'Proposal', SOW: 'Statement of work' };
const API = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_STRAPI_URL || '').replace(/\/$/, '');
const fileUrl = (f) => (!f?.url ? '' : /^https?:/.test(f.url) ? f.url : `${API}${f.url}`);

function validity(p) {
  if (!p.validUntil || !['DRAFT', 'SENT', 'PENDING_APPROVAL'].includes(p.status)) return '';
  const n = daysBetween(billingToday(), p.validUntil);
  return n < 0 ? 'Past its last day' : n === 0 ? 'Valid until today' : `Valid for ${n} more ${n === 1 ? 'day' : 'days'}`;
}

export default function ProposalPage() {
  const { id } = useParams();
  const router = useRouter();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState('');
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    const [res, settings] = await Promise.all([proposalService.getOne(id), billingService.settings()]);
    setData({ p: res.data, settings });
  }, [id]);
  useEffect(() => { load().catch((e) => setError(e?.message || 'Could not open this proposal')); }, [load]);
  useEffect(() => { if (!done) return undefined; const t = setTimeout(() => setDone(''), 5000); return () => clearTimeout(t); }, [done]);

  const draft = useMemo(() => (data?.p ? draftFromQuote(data.p, data.settings.data) : null), [data]);
  const doc = useMemo(() => (draft ? draftToDoc(draft, data.settings.data) : null), [draft, data]);
  const act = async (key, fn, words) => {
    setBusy(key);
    setError('');
    try { const r = await fn(); await load(); setDone((typeof words === 'function' ? words(r) : words) || ''); } catch (e) { setError(e?.message || 'That did not work. Please try again.'); } finally { setBusy(''); }
  };

  const crumbs = [{ label: 'Dashboard', href: '/' }, { label: 'Proposals', href: LIST }, { label: data?.p?.proposalNumber || 'Proposal' }];
  if (!draft) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <CRMPageHeader title="Proposal" breadcrumb={crumbs} />
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : <DetailSkeleton label="Opening the proposal" />}
      </div>
    );
  }

  const { p, settings } = data;
  const canWrite = canWriteCRM('proposals');
  const money = (v) => billingMoney(v, p.currency);
  const totals = draftTotals(draft);
  const file = p.creationMode === 'UPLOAD' ? { url: fileUrl(p.proposalFile) } : null;
  const approval = p.approval || { state: 'none' };
  const held = ['pending', 'rejected'].includes(approval.state);
  const canDecide = approval.state === 'pending' && canManageCRM('proposals');
  const invoiceId = p.convertedInvoice?.id ?? p.convertedInvoice ?? null;
  const billable = !file && totals.total > 0;
  const canInvoice = canWriteCRM('client_invoices') && billable && !held && !invoiceId;
  const who = p.clientCompanyName || p.clientContactName || 'No client';
  const clientHref = p.clientAccount?.id ? `/clients/accounts/${p.clientAccount.id}` : p.leadCompany?.id ? `/sales/lead-companies/${p.leadCompany.id}` : null;
  const history = Array.isArray(p.versionHistory) ? [...p.versionHistory].reverse() : [];
  const status = (next, words) => () => act(next, () => proposalService.update(id, { status: next }), words);
  const decide = (decision, words) => act(decision, () => productService.decideApproval(p.id, decision), words);
  const makeInvoice = async () => {
    setBusy('invoice');
    setError('');
    try { const { invoice } = await productService.convertQuoteToInvoice(p.id); router.push(`/clients/invoices/${invoice.id}`); } catch (e) { setError(e?.message || 'Could not make the invoice'); setBusy(''); }
  };

  const main = (key, label, Icon, onClick) => <Button rounded="pill" loading={busy === key} disabled={Boolean(busy)} onClick={onClick}><Icon className="mr-1.5 h-4 w-4" aria-hidden />{label}</Button>;
  const primary = canDecide ? main('approve', 'Approve discount', Check, () => decide('approve', 'Approved. The quote can be sent now.'))
    : invoiceId ? main('open', 'Open invoice', Receipt, () => router.push(`/clients/invoices/${invoiceId}`))
      : !canWrite ? null
        : p.status === 'DRAFT' && !held ? main('SENT', 'Mark as sent', Send, status('SENT', 'Marked as sent.'))
          : p.status === 'SENT' ? main('ACCEPTED', 'Mark as accepted', Check, status('ACCEPTED', 'Marked as accepted.'))
            : p.status === 'ACCEPTED' && canInvoice ? main('invoice', 'Make invoice', Receipt, makeInvoice) : null;

  return (
    <BillingDetail
      Header={CRMPageHeader}
      header={{ title: p.title || p.projectName || p.proposalNumber || 'Proposal', subtitle: `${KIND[p.documentType] || 'Proposal'} ${p.proposalNumber || ''} for ${who}`, breadcrumb: crumbs, showBack: true }}
      doc={doc}
      template={draft.template}
      accent={draft.accent}
      file={file}
      status={QUOTE_STATUS[p.status] || [p.status, 'default']}
      note={validity(p)}
      noteTone={/^Past/.test(validity(p)) ? 'bad' : ''}
      canEdit={canWrite}
      canSaveDefault={settings.canEdit}
      onDesign={(pick, asDefault) => act('design', async () => {
        await proposalService.update(id, { pdfTemplate: pick.template, pdfAccent: pick.accent });
        if (asDefault) await billingService.saveSettings({ pdfTemplate: pick.template, pdfAccent: pick.accent });
      }, 'Design changed.')}
      message={<>
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        {done ? <InlineNotice tone="success" floating>{done}</InlineNotice> : null}
      </>}
      secondary={canWrite && !invoiceId ? <Button variant="secondary" rounded="pill" onClick={() => router.push(`${LIST}/${id}/edit`)}><Pencil className="mr-1.5 h-4 w-4" aria-hidden />Edit</Button> : null}
      primary={primary}
      menu={[
        canInvoice && p.status !== 'ACCEPTED' && { label: 'Make invoice', icon: Receipt, onClick: makeInvoice },
        canWrite && !file && !held && { label: 'Send for signature', icon: PenLine, onClick: () => act('esign', () => productService.sendForSignature(p.id), (r) => (r.configured ? 'Sent for signature.' : r.message)) },
        canWrite && p.status === 'SENT' && { label: 'Mark as declined', icon: X, onClick: status('REJECTED', 'Marked as declined.') },
        canWrite && p.status === 'SENT' && { label: 'Mark as expired', icon: Clock, onClick: status('EXPIRED', 'Marked as expired.') },
        canWrite && !invoiceId && ['SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED'].includes(p.status) && { label: 'Back to draft', icon: Pencil, onClick: status('DRAFT', 'Back to draft.') },
        canManageCRM('proposals') && { label: 'Delete', icon: Trash2, danger: true, onClick: () => setDeleting(true) },
      ]}
      facts={[
        { label: 'Total', value: file ? (Number(p.totalValue) ? money(p.totalValue) : '') : money(totals.total) },
        totals.tax ? { label: 'Tax', value: money(totals.tax) } : null,
        { label: 'Date', value: billingDate(p.date) },
        { label: 'Valid until', value: billingDate(p.validUntil) },
        { label: 'Timeline', value: p.estimatedTimeline },
        { label: 'Prepared by', value: p.preparedByName || p.preparedByCompany },
        Number(p.quoteVersion) > 1 ? { label: 'Version', value: String(p.quoteVersion) } : null,
        p.esign?.state === 'sent' ? { label: 'Signature', value: 'Waiting for the client' } : null,
      ]}
    >
      {held || approval.state === 'approved' ? (
        <Card>
          <BillingSection title="Discount approval" action={<Badge variant={approval.state === 'approved' ? 'success' : approval.state === 'rejected' ? 'danger' : 'warning'}>{approval.state === 'approved' ? 'Approved' : approval.state === 'rejected' ? 'Not approved' : 'Waiting'}</Badge>}>
            <p className="text-[13px] text-ink-2">
              The biggest discount is {approval.maxPct}%{approval.maxAllowedPct != null ? `, the limit is ${approval.maxAllowedPct}%` : ''}.
              {approval.state === 'pending' ? ' It cannot be sent or invoiced until a manager approves it.' : approval.state === 'rejected' ? ' Lower the discount and save it again.' : ''}
              {approval.note ? ` ${approval.note}` : ''}
            </p>
            {canDecide ? <Button variant="secondary" size="sm" rounded="pill" loading={busy === 'reject'} disabled={Boolean(busy)} onClick={() => decide('reject', 'Discount not approved.')}>Do not approve</Button> : null}
          </BillingSection>
        </Card>
      ) : null}

      <Card>
        <BillingSection title={p.leadCompany?.id && !p.clientAccount?.id ? 'Lead' : 'Client'} action={clientHref ? <Button variant="ghost" size="sm" rounded="pill" className="-mr-3" onClick={() => router.push(clientHref)}>Open</Button> : null}>
          <div>
            <p className="text-[13px] font-semibold text-ink">{who}</p>
            <p className="text-xs leading-relaxed text-ink-2">{[p.clientCompanyName && p.clientContactName, p.clientEmail, p.clientPhone].filter(Boolean).join(' · ') || 'No contact details'}</p>
          </div>
        </BillingSection>
      </Card>

      {draft.proposal?.milestones.length ? (
        <Card>
          <BillingSection title="Payments">
            <ul className="divide-y divide-line">
              {draft.proposal.milestones.map((m, i) => (
                <li key={m.id ?? i} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0"><p className="truncate text-[13px] font-semibold text-ink">{m.name}</p>{m.description ? <p className="truncate text-xs text-ink-2">{m.description}</p> : null}</div>
                  {Number(m.paymentPercent) ? <p className="shrink-0 text-right text-[13px] font-semibold tabular-nums text-ink">{money((totals.total * m.paymentPercent) / 100)}<span className="ml-2 font-normal text-ink-2">{m.paymentPercent}%</span></p> : null}
                </li>
              ))}
            </ul>
          </BillingSection>
        </Card>
      ) : null}

      {history.length ? (
        <Card>
          <BillingSection title="Earlier versions">
            <ul className="divide-y divide-line">
              {history.map((v) => (
                <li key={v.version} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <p className="text-[13px] font-semibold text-ink">Version {v.version}<span className="ml-2 font-normal text-ink-2">{[(QUOTE_STATUS[v.status] || [v.status])[0], billingDate(v.savedAt)].filter(Boolean).join(', ')}</span></p>
                  <span className="text-[13px] tabular-nums text-ink">{money(v.quoteTotals?.total)}</span>
                </li>
              ))}
            </ul>
          </BillingSection>
        </Card>
      ) : null}

      <ConfirmModal isOpen={deleting} onClose={() => setDeleting(false)} title={`Delete ${p.proposalNumber || 'this proposal'}?`} text="It is gone for good. To keep a record, mark it as declined instead." yes="Delete" onYes={async () => { try { await proposalService.delete(id); router.push(LIST); } catch (e) { setError(e?.message || 'Could not delete it'); } }} />
    </BillingDetail>
  );
}
