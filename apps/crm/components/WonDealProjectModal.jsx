'use client';

import { useEffect, useState } from 'react';
import { Modal, Button, Select, IS_SAAS_PLATFORM } from '@webfudge/ui';
import strapiClient from '../lib/strapiClient';
import { getPmAppBaseUrl } from '../lib/pmAppUrl';

/** W16: template option that hands the deal to the AI project planner in Work (SaaS). */
const AI_PLAN = '__ai_plan__';

/** Suggest a Work template from the deal name (G23). */
function suggestTemplate(name, templates) {
  const n = String(name || '').toLowerCase();
  const rules = [
    [/web|site|landing|portal|app\b|e-?commerce|shopify|wordpress/, 'website-build'],
    [/\bads?\b|campaign|ppc|meta|google|performance|marketing|lead gen/, 'ad-campaign'],
    [/video|film|shoot|reel|animation/, 'video-production'],
    [/retainer|onboard|monthly|social|seo|smm/, 'client-onboarding'],
  ];
  const hit = rules.find(([re]) => re.test(n));
  return hit && templates.some((t) => t.key === hit[1]) ? hit[1] : '';
}

const selectCls =
 'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20';

/**
 * Won deal → delivery project (G23): optional Work template (phases + tasks), start date and draft invoice plan.
 * Calls onCreateProject({ templateKey, startDate, invoicePlan }).
 * SaaS (W16): "Plan with Fudge Nexa" saves the deal as won (onSkipProject) and opens the AI project
 * planner in Work for this deal, where the plan drafted from the deal and its proposals is edited
 * before the delivery project is created.
 */
export default function WonDealProjectModal({ open, dealName, dealId = null, busy = false, onClose, onSkipProject, onCreateProject }) {
  const [templates, setTemplates] = useState(null);
  const [templateKey, setTemplateKey] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [invoicePlan, setInvoicePlan] = useState('full');

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    strapiClient
      .get('/projects/templates')
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setTemplates(list);
        setTemplateKey(IS_SAAS_PLATFORM && dealId ? AI_PLAN : suggestTemplate(dealName, list));
      })
      .catch(() => {
        // No Work access: still allow a blank project + invoice.
        if (!cancelled) setTemplates([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, dealName, dealId]);

  const selected = (templates || []).find((t) => t.key === templateKey);
  const aiPlan = templateKey === AI_PLAN;

  const openAiPlanner = () => {
    const qs = new URLSearchParams({ deal: String(dealId), startDate, invoicePlan });
    // Open first (still inside the click, so it is not blocked), then save the deal as won here.
    window.open(`${getPmAppBaseUrl()}/projects/ai-plan?${qs.toString()}`, '_blank', 'noopener');
    onSkipProject();
  };

  return (
    <Modal
      isOpen={open}
      onClose={busy ? () => {} : onClose}
      title="Deal marked as won"
      showCloseButton={!busy}
      closeOnBackdrop={!busy}
    >
      <p className="text-sm text-ink-2">
        <span className="font-semibold text-ink">{dealName || 'This deal'}</span> is set to{' '}
        <span className="font-semibold text-sage-ink">Won</span>. Create its delivery project in Work? The client,
        deal value and any proposals (SOW) are carried over.
      </p>

      <div className="mt-5 space-y-4">
        {templates && templates.length ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-sm font-medium text-ink-2">Project template</span>
              <Select
                value={templateKey}
                onChange={(v) => setTemplateKey(v)}
                allowEmpty
                placeholder="Blank project"
                disabled={busy}
                options={[
                  ...(IS_SAAS_PLATFORM && dealId ? [{ value: AI_PLAN, label: 'Plan with Fudge Nexa (from the deal and its SOW)' }] : []),
                  ...templates.map((t) => ({ value: t.key, label: `${t.name} (${t.taskCount} tasks)` })),
                ]}
              />
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium text-ink-2">Start date</span>
              <input
                type="date"
                className={selectCls}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                disabled={busy || !templateKey}
              />
            </label>
            {aiPlan ? (
              <p className="text-xs text-ink-2 sm:col-span-2">
                Opens Fudge Work in a new tab with a plan drafted from this deal and its proposals: phases, tasks,
                owners by role, estimates and dependencies. Edit it there, then create the project. Uses AI credits.
              </p>
            ) : selected ? (
              <p className="text-xs text-ink-2 sm:col-span-2">
                {selected.phases.map((p) => p.name).join(' → ')} · about {selected.durationDays} days. You can assign
                people on each task later.
              </p>
            ) : null}
          </div>
        ) : null}

        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink-2">Invoice</span>
          <Select value={invoicePlan} onChange={(v) => setInvoicePlan(v)} options={[{ value: 'full', label: 'Draft invoice for the full deal value' }, { value: 'split50', label: 'Two drafts: 50% advance now, 50% on delivery' }, { value: 'none', label: 'No invoice' }]} allowEmpty={false} disabled={busy} />
          <span className="block text-xs text-ink-2">Drafts are not sent. Review them under Clients → Invoices.</span>
        </label>
      </div>

      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button loading={Boolean(busy)} type="button" variant="outline" disabled={busy} onClick={onSkipProject}>
          {busy ? 'Saving…' : 'Skip project'}
        </Button>
        <Button loading={Boolean(busy)}
          type="button"
          variant="primary"
          disabled={busy}
          onClick={() => (aiPlan ? openAiPlanner() : onCreateProject({ templateKey: templateKey || undefined, startDate, invoicePlan }))}
        >
          {busy ? 'Working…' : aiPlan ? 'Plan with AI' : 'Create project'}
        </Button>
      </div>
    </Modal>
  );
}
