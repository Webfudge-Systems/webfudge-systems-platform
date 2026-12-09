'use client';

import { useEffect, useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp, CheckCircle2, Circle } from 'lucide-react';
import { Button, IS_SAAS_PLATFORM } from '@webfudge/ui';
import callCoachService, { coachErrorMessage } from '../lib/api/callCoachService';

const LANGS = [
  { value: 'auto', label: 'Same language as the call' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी (Hindi)' },
];
const SENTIMENT_TONE = { positive: 'bg-emerald-50 text-emerald-700', neutral: 'bg-gray-100 text-gray-700', negative: 'bg-red-50 text-red-700' };

/** Summary, talk ratio, script score, objections, next steps and tips. Shared by calls and meetings. */
export function CoachView({ coach, summary }) {
  if (!coach) return null;
  const talk = coach.talk;
  return (
    <div className="space-y-3 text-sm text-gray-800">
      {summary ? <p className="whitespace-pre-wrap leading-relaxed">{summary}</p> : null}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {coach.sentiment ? <span className={`rounded-full px-2 py-0.5 font-medium ${SENTIMENT_TONE[coach.sentiment] || SENTIMENT_TONE.neutral}`}>Customer tone: {coach.sentiment}</span> : null}
        {typeof coach.scriptScore === 'number' ? <span className="rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700">Script score {coach.scriptScore}/100</span> : null}
        {coach.taskIds?.length ? <span className="rounded-full bg-orange-50 px-2 py-0.5 font-medium text-orange-700">{coach.taskIds.length} follow-up task{coach.taskIds.length === 1 ? '' : 's'} created</span> : null}
      </div>
      {talk ? (
        <div>
          <div className="mb-1 flex justify-between text-xs text-gray-600"><span>You {talk.agentPct}%</span><span>Customer {talk.customerPct}%</span></div>
          <div className="flex h-2 overflow-hidden rounded-full bg-gray-200" role="img" aria-label={`Talk ratio: you ${talk.agentPct}%, customer ${talk.customerPct}%`}>
            <div className="bg-orange-500" style={{ width: `${talk.agentPct}%` }} />
            <div className="bg-sky-400" style={{ width: `${talk.customerPct}%` }} />
          </div>
          {coach.talkHint ? <p className="mt-1 text-xs text-amber-700">{coach.talkHint}</p> : null}
        </div>
      ) : coach.talkRatioNote ? <p className="text-xs text-gray-500">{coach.talkRatioNote}</p> : null}
      {coach.objections?.length ? (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Objections</p>
          <ul className="space-y-1">
            {coach.objections.map((o, i) => (
              <li key={i} className="rounded-lg bg-gray-50 px-3 py-2 text-xs">
                <span className="font-medium">{o.text}</span>{' '}
                <span className={o.handled ? 'text-emerald-700' : 'text-red-600'}>{o.handled ? '· handled' : '· not handled'}</span>
                {o.response ? <span className="block text-gray-600">You said: {o.response}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {coach.nextSteps?.length ? (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Next steps</p>
          <ul className="list-inside list-disc text-xs">
            {coach.nextSteps.map((s, i) => <li key={i}>{s.title} <span className="text-gray-500">({s.owner === 'customer' ? 'customer' : 'you'}, in {s.dueInDays}d)</span></li>)}
          </ul>
        </div>
      ) : null}
      {coach.checklist?.length ? (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Script</p>
          <ul className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
            {coach.checklist.map((c) => (
              <li key={c.key} className="flex items-start gap-1.5">
                {c.covered ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Covered" /> : <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-300" aria-label="Missed" />}
                <span className={c.covered ? '' : 'text-gray-500'}>{c.label}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {coach.coaching?.length ? (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Coaching tips</p>
          <ul className="list-inside list-disc text-xs">{coach.coaching.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      ) : null}
    </div>
  );
}

function Transcript({ segments, text }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <div>
      <button type="button" className="flex items-center gap-1 text-xs font-medium text-orange-600 hover:underline" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />} Transcript
      </button>
      {open ? (
        <div className="mt-2 max-h-72 space-y-1 overflow-y-auto rounded-lg border border-gray-200 bg-white p-3 text-xs">
          {segments?.length
            ? segments.map((s, i) => (
              <p key={i}><span className={`font-semibold ${s.speaker === 'agent' ? 'text-orange-700' : 'text-sky-700'}`}>{s.speaker === 'agent' ? 'You' : s.speaker === 'customer' ? 'Customer' : 'Speaker'}:</span> {s.text}</p>
            ))
            : <p className="whitespace-pre-wrap">{text}</p>}
        </div>
      ) : null}
    </div>
  );
}

/** G18 (SaaS only): transcript, summary and coaching for one completed call, with an Analyze button. */
export default function CallCoach({ call, canEdit, onChanged }) {
  const [data, setData] = useState(null);
  const [language, setLanguage] = useState('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasResult = call.coachStatus === 'done';

  useEffect(() => {
    if (!IS_SAAS_PLATFORM || !hasResult) { setData(null); return undefined; }
    let live = true;
    callCoachService.getCall(call.id).then((d) => { if (live) setData(d); }).catch(() => {});
    return () => { live = false; };
  }, [call.id, hasResult]);

  if (!IS_SAAS_PLATFORM || call.status !== 'completed' || (!call.recordingUrl && !hasResult)) return null;

  const run = async (force) => {
    setBusy(true);
    setError('');
    try {
      setData(await callCoachService.analyzeCall(call.id, { language, force }));
      onChanged?.();
    } catch (e) {
      setError(coachErrorMessage(e, 'Could not analyze this call'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-violet-100 bg-violet-50/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-800"><Sparkles className="h-3.5 w-3.5" aria-hidden /> AI call coach</p>
        {canEdit ? (
          <div className="flex items-center gap-2">
            <select className="rounded-md border border-gray-300 px-2 py-1 text-xs" value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Summary language" disabled={busy}>
              {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
            <Button onClick={() => run(hasResult)} disabled={busy}>{busy ? 'Analyzing…' : hasResult ? 'Re-run' : 'Analyze call'}</Button>
          </div>
        ) : null}
      </div>
      {error ? <p className="mt-2 text-xs text-red-600" role="alert">{error}</p> : null}
      {!error && call.coachStatus === 'failed' && !data ? <p className="mt-2 text-xs text-red-600">The last analysis did not finish. Try again.</p> : null}
      {!hasResult && !busy && !error ? <p className="mt-2 text-xs text-gray-600">Get a transcript, summary, objections, script score and follow-up tasks from the recording. Uses AI credits.</p> : null}
      {data?.coach ? (
        <div className="mt-3 space-y-3">
          <CoachView coach={data.coach} summary={data.summary} />
          <Transcript segments={data.segments} text={data.transcript} />
        </div>
      ) : null}
    </div>
  );
}
