'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IS_SAAS_PLATFORM, Card, UpgradePrompt, planErrorDetails } from '@webfudge/ui';
import CRMPageHeader from '../../../../components/CRMPageHeader';
import enrichmentService from '../../../../lib/api/enrichmentService';

/** G25: the nightly duplicate report for companies, with a merge suggestion per group. SaaS only. */
export default function DuplicateReportPage() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!IS_SAAS_PLATFORM) return;
    enrichmentService
      .duplicates()
      .then(setReport)
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  if (!IS_SAAS_PLATFORM) return null;
  const plan = error ? planErrorDetails(error) : null;

  const scan = async () => {
    setBusy(true);
    setError(null);
    try {
      setReport(await enrichmentService.scanDuplicates());
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async (id) => {
    try {
      await enrichmentService.dismissDuplicate(id);
      setReport((r) => ({ ...r, groups: r.groups.filter((g) => g.id !== id), groupCount: r.groupCount - 1 }));
    } catch (e) {
      setError(e);
    }
  };

  return (
    <div className="space-y-4 p-4">
      <CRMPageHeader title="Probable duplicates" subtitle="Scanned every night. Nothing is merged until you do it." />
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">
          {report ? `Last scan ${report.runDate}: ${report.scanned} companies, ${report.groupCount} group(s) to review.` : loading ? 'Loading…' : 'No scan has run yet.'}
        </p>
        <button type="button" onClick={scan} disabled={busy} className="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50">
          {busy ? 'Scanning…' : 'Scan now'}
        </button>
      </div>
      {plan ? <UpgradePrompt {...plan} /> : error ? <p className="text-sm text-red-600">{error.message}</p> : null}
      {(report?.groups || []).map((g) => (
        <Card key={g.id} variant="elevated" className="rounded-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                {g.confidence === 'high' ? 'Very likely the same' : 'Possibly the same'} · {g.reasons.join(', ')}
              </p>
              <ul className="mt-2 space-y-1">
                {g.records.map((r) => (
                  <li key={r.id} className="text-sm text-gray-900">
                    <Link href={`/sales/lead-companies/${r.id}`} className="font-medium hover:underline">{r.companyName}</Link>
                    {r.id === g.keepId && <span className="ml-2 rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-700">keep</span>}
                    <span className="ml-2 text-xs text-gray-500">{[r.email, r.phone, r.city].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
              {Object.keys(g.fill || {}).length > 0 && (
                <p className="mt-2 text-xs text-gray-500">Merging also fills in: {Object.keys(g.fill).join(', ')}.</p>
              )}
            </div>
            <div className="flex shrink-0 gap-2">
              <Link href={g.mergeUrl} className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700">Review merge</Link>
              <button type="button" onClick={() => dismiss(g.id)} className="rounded-lg px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-100">Not duplicates</button>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
