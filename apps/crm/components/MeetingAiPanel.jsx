'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Card } from '@webfudge/ui';
import callCoachService, { coachErrorMessage } from '../lib/api/callCoachService';
import { CoachView } from './CallCoach';

/** G18 (SaaS only): meeting summary + action items from a pasted transcript or the meeting's recording link. */
export default function MeetingAiPanel({ meeting, canEdit, onSaved }) {
  const [transcript, setTranscript] = useState('');
  const [language, setLanguage] = useState('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const insights = meeting.aiInsights || null;

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await callCoachService.analyzeMeeting(meeting.id, { transcript: transcript.trim() || undefined, language });
      setTranscript('');
      onSaved?.();
    } catch (e) {
      setError(coachErrorMessage(e, 'Could not summarize this meeting'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card variant="elevated" className="rounded-xl">
      <div className="mb-4 flex items-center gap-3">
        <h2 className="text-xl font-semibold text-gray-900">AI Summary</h2>
        <Sparkles className="h-5 w-5 text-violet-500" aria-hidden />
      </div>
      {meeting.aiSummary ? (
        <div className="rounded-xl border border-violet-100 bg-violet-50 p-4">
          {insights ? <CoachView coach={insights} summary={meeting.aiSummary.split('\n\nNext steps:')[0]} /> : <pre className="whitespace-pre-wrap font-sans text-sm text-gray-700">{meeting.aiSummary}</pre>}
        </div>
      ) : (
        <p className="mb-3 text-sm text-gray-500">Paste the transcript{meeting.recordingUrl ? ' or leave it empty to use the recording link' : ''} and get a summary, objections and follow-up tasks. English and Hindi work. Uses AI credits.</p>
      )}
      {canEdit ? (
        <div className="mt-4 space-y-2">
          <textarea className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" rows={4} value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder="Paste the meeting transcript (optional if the meeting has a recording link)" aria-label="Meeting transcript" disabled={busy} />
          <div className="flex flex-wrap items-center gap-2">
            <select className="rounded-md border border-gray-300 px-2 py-2 text-sm" value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Summary language" disabled={busy}>
              <option value="auto">Same language as the meeting</option>
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
            <Button onClick={run} disabled={busy || (!transcript.trim() && !meeting.recordingUrl)}>{busy ? 'Summarizing…' : meeting.aiSummary ? 'Summarize again' : 'Summarize meeting'}</Button>
          </div>
          {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
        </div>
      ) : null}
    </Card>
  );
}
