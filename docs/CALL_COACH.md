# AI call coach + meeting summaries (G18)

SaaS only (`PLATFORM_MODE=saas`, `AI_ENABLED=true`). Internal build: every `/api/crm-call-coach/*` route is a 404 and the UI renders nothing.

## Flow
recording → transcript (provider interface) → `grow.call_coach` template → stored on the call → follow-up tasks.

- Code: `apps/backend/src/utils/call-coach/` (`transcription.js`, `analysis.js`, `service.js`, `actions.js`), API `src/api/crm-call-coach`, mock AI answer `utils/ai/mock-call-coach.js`, template `packages/ai/src/templates/grow-call-coach.js`.
- Stored on `crm-call`: `transcript`, `transcriptSegments`, `transcriptLanguage`, `summary`, `coachStatus`, `aiCoach` (talk ratio, objections, next steps, script score + checklist, tips, task ids). On `meeting`: `aiSummary`, `aiTranscript`, `aiInsights`.
- Auto-run: when a call completes with a recording of 20 s or more (set `CALL_COACH_AUTO=false` to turn off). Late recordings: the Analyze button.
- Credits: two metered features, `grow.call_transcribe` (per audio minute, `AI_TRANSCRIPTION_USD_PER_MIN`, default 0.006) and `grow.call_coach` (per token). Both write `ai-usage` rows and stop at `AI_CREDITS_EXHAUSTED` (402).
- Tasks: agent-owned next steps become CRM tasks through the agent action `grow.call.create_followups` (AI action log + activity feed, undo deletes them). Re-running never duplicates tasks. Customer-owned steps are listed, not made into tasks.
- Language: transcript language `en` / `hi` / mixed; summary language follows the call or is forced to English / Hindi. Talk ratio is computed from speaker-labelled segments, not by the model.

## Provider interface (no vendor chosen yet)
`transcribe({ recordingUrl, language, call }) → { text, language, durationSec, segments: [{ speaker, start, end, text }] }`. Only `mock` (tests, `CALL_TRANSCRIPTION_PROVIDER=mock`) and `none` (default; clear 503) exist.

## What you must decide / provide
1. **Speech-to-text vendor** with good Hindi + English (+ Hinglish) accuracy and **speaker separation**. Exotel/Knowlarity record dual-channel (agent and customer on separate channels) only on some plans; confirm. Without speaker labels the talk ratio shows "not available".
2. Its API key and pricing (sets `AI_TRANSCRIPTION_USD_PER_MIN`), then one `createXTranscriber()` in `transcription.js` that downloads `recordingUrl` (provider recording URLs may need auth).
3. **Script**: the default 7-step checklist (`analysis.js` `DEFAULT_SCRIPT`) is generic. Send each org's real script if the score should follow it.
4. **Meeting recordings**: Meet/Zoom/Teams capture is not built; meetings take a pasted transcript or a recording link.
5. Consent: telling the customer the call is recorded / analyzed (see C20 DPDP) is not enforced here.
6. Plan gating is via AI credits only (a plan with 0 AI credits gets a 402). No separate "Business plan" check.
