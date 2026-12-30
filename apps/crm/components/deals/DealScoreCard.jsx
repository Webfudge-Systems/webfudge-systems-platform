'use client';

/**
 * AI deal score: the deal-side twin of the Lead score card. One score (0-100) with a label, two
 * sub-scores (Momentum, Readiness), the reasons behind it, the next thing to say, and Recalculate.
 * The numbers come from the deterministic deal-health engine; Fudge Nexa only adds notes-based signals.
 * Calls onHealth({ level, label, health }) so the page header can show the same label.
 */

import { useCallback, useEffect, useState } from 'react';
import { Card, IS_SAAS_PLATFORM, usePlanFeature, planErrorDetails } from '@webfudge/ui';
import { Gauge, RefreshCw, Sparkles } from 'lucide-react';
import strapiClient from '../../lib/strapiClient';

export const HEALTH_LABEL = { high: 'At risk', medium: 'Needs attention', low: 'On track' };

export function scoreLabel(score) {
  if (score >= 80) return { text: 'Strong', chip: 'bg-sage text-sage-ink' };
  if (score >= 60) return { text: 'On track', chip: 'bg-sky-soft text-sky-ink' };
  if (score >= 40) return { text: 'Needs attention', chip: 'bg-sand-soft text-sand-ink' };
  return { text: 'At risk', chip: 'bg-rose-soft text-rose-ink' };
}

function SubScore({ label, value }) {
  return (
    <div className="rounded-ctl bg-canvas px-3 py-2">
      <p className="text-xs text-ink-2">{label}</p>
      <p className="text-base font-semibold tabular-nums text-ink">{value}/100</p>
    </div>
  );
}

export default function DealScoreCard({ dealId, onHealth }) {
  const plan = usePlanFeature('crm.deal_health');
  const [health, setHealth] = useState(null);
  const [aiOn, setAiOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const apply = useCallback(
    (h) => {
      setHealth(h);
      if (h && onHealth) onHealth({ level: h.level, label: HEALTH_LABEL[h.level] || h.level, health: h.health });
    },
    [onHealth]
  );

  const load = useCallback(async () => {
    const res = await strapiClient.get(`/deal-health/deals/${dealId}`);
    apply(res?.data || null);
    setAiOn(!!res?.meta?.aiEnabled);
  }, [dealId, apply]);

  useEffect(() => {
    if (!IS_SAAS_PLATFORM || !dealId || !plan.ready || !plan.allowed) return;
    load().catch(() => {});
  }, [dealId, plan.ready, plan.allowed, load]);

  if (!IS_SAAS_PLATFORM || !health) return null;

  const recalc = async () => {
    setBusy(true);
    setError('');
    try {
      if (aiOn && health.stage !== 'won' && health.stage !== 'lost') {
        const res = await strapiClient.post(`/deal-health/deals/${dealId}/analyse`, {});
        apply(res?.data || health);
      } else {
        await load();
      }
    } catch (err) {
      setError(planErrorDetails(err)?.message || err?.message || 'Could not recalculate the score.');
    } finally {
      setBusy(false);
    }
  };

  const label = scoreLabel(health.health);

  return (
    <Card variant="elevated" className="rounded-card">
      <div className="mb-3 flex items-start justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold text-ink">
          <Gauge className="h-5 w-5 text-ink-2" aria-hidden />
          AI deal score
        </h2>
        <button
          type="button"
          onClick={recalc}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs font-medium text-ink-2 hover:bg-canvas disabled:opacity-60"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          {busy ? 'Scoring…' : 'Recalculate'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-3xl font-bold tabular-nums text-ink">{health.health}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${label.chip}`}>{label.text}</span>
      </div>

      {health.momentum != null && health.readiness != null ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <SubScore label="Momentum" value={health.momentum} />
          <SubScore label="Readiness" value={health.readiness} />
        </div>
      ) : null}

      {health.reasons?.length ? (
        <div className="mt-4">
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-2">Why</h3>
          <ul className="space-y-1.5">
            {health.reasons.map((r) => (
              <li key={r.code} className="flex gap-2 text-sm text-ink-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-canvas-2" aria-hidden />
                <span>{r.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-2">No warning signs.</p>
      )}

      {health.whatToSay && health.reasons?.length ? (
        <p className="mt-3 rounded-lg bg-canvas px-3 py-2 text-sm text-ink-2">
          <span className="font-medium">Next step:</span> {health.whatToSay}
        </p>
      ) : null}
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-3">
        {aiOn ? <Sparkles className="h-3.5 w-3.5" aria-hidden /> : null}
        {aiOn ? 'Fudge Nexa + rules' : 'Rules (activity, stage time, tasks, close date)'}
      </p>
      {error ? <p className="mt-2 text-xs text-rose-ink">{error}</p> : null}
    </Card>
  );
}
