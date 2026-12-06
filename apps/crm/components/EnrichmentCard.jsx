'use client';

import { useCallback, useEffect, useState } from 'react';
import { Sparkles, Check, X, Pencil, Undo2, RefreshCw } from 'lucide-react';
import { Card, IS_SAAS_PLATFORM, UpgradePrompt, planErrorDetails } from '@webfudge/ui';
import enrichmentService from '../lib/api/enrichmentService';

/**
 * G25 data enrichment for one company: GSTIN, website and LinkedIn (pasted by you, never scraped).
 * Results are suggestions: accept (optionally edited) or dismiss each one; applied ones can be undone.
 * SaaS only.
 */

const ORDER = ['companyName', 'gstin', 'address', 'city', 'state', 'zipCode', 'website', 'linkedIn', 'employees', 'industry', 'description'];
const SOURCE = { gstin: 'GST registry', website: 'Website', ai: 'Fudge AI', linkedin: 'LinkedIn', input: 'You' };

export default function EnrichmentCard({ lead, canEdit = true, onApplied }) {
  const leadId = lead?.id;
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [form, setForm] = useState({ gstin: '', website: '', linkedinUrl: '', size: '' });
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await enrichmentService.get(leadId));
    } catch {
      setData(null);
    }
  }, [leadId]);

  useEffect(() => {
    if (IS_SAAS_PLATFORM && leadId) load();
  }, [load, leadId]);

  if (!IS_SAAS_PLATFORM || !data) return null;

  const call = async (key, fn) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const run = () =>
    call('run', async () => {
      const input = {};
      if (form.gstin.trim()) input.gstin = form.gstin.trim();
      if (form.website.trim()) input.website = form.website.trim();
      if (form.linkedinUrl.trim() || form.size.trim()) input.linkedin = { url: form.linkedinUrl.trim() || undefined, size: form.size.trim() || undefined };
      const res = await enrichmentService.run(leadId, input);
      setData((d) => ({ ...d, enrichment: res.enrichment }));
      setOpen(false);
    });

  const apply = (key, value) =>
    call(key, async () => {
      const res = await enrichmentService.apply(leadId, { [key]: value === undefined ? {} : { value } });
      setData((d) => ({ ...d, enrichment: res.enrichment ?? d.enrichment }));
      setEditing(null);
      onApplied?.();
    });

  const dismiss = (key) =>
    call(key, async () => {
      const res = await enrichmentService.dismiss(leadId, key);
      setData((d) => ({ ...d, enrichment: res.enrichment ?? d.enrichment }));
    });

  const undo = (key, actionId) =>
    call(key, async () => {
      await enrichmentService.undo(actionId);
      await load();
      onApplied?.();
    });

  const fields = data.enrichment?.fields || {};
  const warnings = data.enrichment?.warnings || [];
  const visible = ORDER.filter((k) => fields[k] && fields[k].status !== 'dismissed');
  const plan = error ? planErrorDetails(error) : null;
  const input = 'w-full rounded-lg border border-gray-300 px-2 py-1 text-sm';

  return (
    <Card variant="elevated" className="rounded-xl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-orange-500" aria-hidden />
          <h3 className="text-sm font-semibold text-gray-900">Enrich company details</h3>
        </div>
        {canEdit && (
          <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100">
            <RefreshCw className={`h-3.5 w-3.5 ${busy === 'run' ? 'animate-spin' : ''}`} aria-hidden />
            {busy === 'run' ? 'Looking up…' : 'Look up'}
          </button>
        )}
      </div>

      {open && canEdit && (
        <div className="mt-3 space-y-2 rounded-lg bg-gray-50 p-3">
          <input className={input} placeholder={`GSTIN${lead?.gstin ? ` (${lead.gstin})` : ''}`} value={form.gstin} maxLength={15} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
          <input className={input} placeholder={`Website${lead?.website ? ` (${lead.website})` : ''}`} value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
          <input className={input} placeholder="LinkedIn company page, e.g. linkedin.com/company/acme" value={form.linkedinUrl} onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })} />
          <input className={input} placeholder="Company size shown on LinkedIn, e.g. 51-200" value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} />
          <p className="text-xs text-gray-500">We never scrape LinkedIn: paste the link and the size you see there. Leave a box empty to use what is already on the record.</p>
          <button type="button" onClick={run} disabled={busy === 'run'} className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-600 disabled:opacity-50">
            Look up now
          </button>
        </div>
      )}

      {plan ? (
        <div className="mt-3">
          <UpgradePrompt {...plan} />
        </div>
      ) : error ? (
        <p className="mt-3 text-sm text-red-600">{error.message}</p>
      ) : null}
      {warnings.map((w) => (
        <p key={`${w.source}-${w.message}`} className="mt-2 text-xs text-amber-700">{w.message}</p>
      ))}

      {visible.length === 0 ? (
        <p className="mt-3 text-sm text-gray-500">{data.enrichment ? 'Nothing new to suggest.' : 'Add a GSTIN or website, then press Look up to fill in legal name, address, size and industry.'}</p>
      ) : (
        <ul className="mt-3 divide-y divide-gray-100">
          {visible.map((key) => {
            const f = fields[key];
            const applied = f.status === 'applied';
            return (
              <li key={key} className="py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium uppercase text-gray-500">
                      {data.labels?.[key] || key} <span className="font-normal normal-case text-gray-400">· {SOURCE[f.source] || f.source}</span>
                    </p>
                    {editing === key ? (
                      <input className={`${input} mt-1`} value={draft} onChange={(e) => setDraft(e.target.value)} />
                    ) : (
                      <p className={`mt-0.5 break-words text-sm ${applied ? 'text-gray-500' : 'text-gray-900'}`}>{f.value}</p>
                    )}
                    {f.current && !applied && <p className="mt-0.5 text-xs text-gray-400">Now: {f.current}</p>}
                  </div>
                  {canEdit && (
                    <div className="flex shrink-0 items-center gap-1">
                      {applied ? (
                        f.actionId && (
                          <button type="button" onClick={() => undo(key, f.actionId)} disabled={busy === key} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-600 hover:bg-gray-100">
                            <Undo2 className="h-3.5 w-3.5" aria-hidden /> Undo
                          </button>
                        )
                      ) : editing === key ? (
                        <>
                          <button type="button" onClick={() => apply(key, draft)} disabled={busy === key} className="rounded-lg bg-orange-500 px-2 py-1 text-xs font-medium text-white hover:bg-orange-600">Save</button>
                          <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-2 py-1 text-xs text-gray-600 hover:bg-gray-100">Cancel</button>
                        </>
                      ) : (
                        <>
                          <button type="button" onClick={() => apply(key)} disabled={busy === key} className="rounded-lg p-1.5 text-green-600 hover:bg-green-50" title="Accept" aria-label={`Accept ${data.labels?.[key] || key}`}>
                            <Check className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => { setDraft(f.value); setEditing(key); }} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100" title="Edit, then accept" aria-label={`Edit ${data.labels?.[key] || key}`}>
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => dismiss(key)} disabled={busy === key} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100" title="Dismiss" aria-label={`Dismiss ${data.labels?.[key] || key}`}>
                            <X className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
