# AI petition assistant ("Help me write my petition")

An optional chat assistant that helps users turn their experience into a clear, factual petition draft,
with voice input. It appears on the start-petition flows (`/startcamp?category=…` and the "Create petition"
modal) **only when it is configured**; otherwise `GET /api/petition-assistant` returns `{ "enabled": false }`
and the button is not rendered.

## Files

- `src/pages/api/petition-assistant.ts` – `GET` (feature flags) / `POST` (chat) route, provider-agnostic.
- `src/pages/api/transcribe.ts` – optional server-side speech-to-text (OpenAI Whisper).
- `src/utils/petitionAssistantPrompt.ts` – system prompt (safety rules, JSON output schema).
- `src/utils/aiRateLimit.ts` – in-memory per-IP and daily limits.
- `src/components/petition-assistant/PetitionAssistant.tsx` – the chat UI ("Help me write my petition").
- `src/components/petition-assistant/FieldAssist.tsx` – per-field toolbar (mic + "✨ AI") under the title, aim,
  target and body boxes of every petition form (`/startcamp`, `/editcamp`, the Create/Edit petition modal), plus
  the one-line `AiNotice`.
- `src/components/petition-assistant/useAssistantStatus.ts` – shared, cached `GET /api/petition-assistant`
  (one request per page, however many helpers are rendered).

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `AI_API_KEY` | **yes** | – | API key for the AI provider. Without it the assistant is hidden and `POST` returns `503 {"error":"assistant_unavailable"}`. |
| `AI_PROVIDER` | no | `anthropic` | `anthropic` or `openai`. |
| `AI_MODEL` | no | `claude-haiku-4-5` (anthropic) / `gpt-4o` (openai) | Model name. |
| `AI_DAILY_CAP` | no | `500` | Max AI requests per day (per server instance, see note below). |
| `OPENAI_TRANSCRIBE_KEY` | no | – | OpenAI key used only for Whisper voice transcription. If `AI_PROVIDER=openai`, `AI_API_KEY` is used instead when this is unset. |
| `AI_BASE_URL` / `ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` | no | official endpoints | Optional endpoint override (proxy or local mock for testing). Leave unset in production. |

Voice input: with a transcription key the browser records audio (MediaRecorder) and sends it to
`/api/transcribe`; without one it falls back to the browser's Web Speech API (`en-NG`) where available
(Chrome/Edge/Safari; audio is then processed by the browser vendor). The mic button is hidden if neither works.
Transcribed text is put in the text box for review and is never sent automatically.

## Per-field mode

`POST /api/petition-assistant` with
`{ "mode": "field", "field": "title"|"aim"|"body"|"target", "action": "write"|"improve"|"shorten"|"translate_en",
"text"?: string, "context"?: { title?, aim?, body?, target?, category? }, "lang"?: "en"|"pcm" }` returns
`{ "suggestion": string }`. `text` and each context field are limited to 6,000 characters; `improve`, `shorten` and
`translate_en` need `text`; `write` needs `text` or some context. Same key check and rate limit as chat mode.
Field limits (also enforced server-side): title ≤ 100 chars (no ALL CAPS), aim ≤ 300 chars, target ≤ 120 chars
(unclear targets are suggested with `[to confirm]`), body ≤ ~400 words. The UI shows the suggestion in a preview
with Replace / Insert below (body) / Discard; nothing is written into the form without a click.

Chat mode accepts an optional `categories` list (the categories the form offers); `draft.category` is only
returned when it matches one of them exactly, and omitted when no list is sent. Drafts now include `aim`.

## Enabling on Vercel

1. Vercel → project `peoples-power-tech-23` → Settings → Environment Variables.
2. Add `AI_API_KEY` (mark as Sensitive) for Production (and Preview if wanted). Optionally add
   `AI_PROVIDER`, `AI_MODEL`, `AI_DAILY_CAP`, `OPENAI_TRANSCRIBE_KEY`.
3. Redeploy (env changes only apply to new deployments).
4. Check: `curl https://peoplespower.live/api/petition-assistant` should return `{"enabled":true,...}`.
5. Set a monthly spending limit on the AI provider account, and update `AI_PROVIDER_NAME` in
   `src/utils/siteConfig.ts` (shown in the Privacy Policy) to the provider you use.

## Limits and safety

- Input validation: max 20 messages, 4,000 characters each, 20,000 total; audio up to ~4 MB.
- Rate limits: 20 requests per IP per 10 minutes per route, plus `AI_DAILY_CAP` per day.
  **These limits are in-memory and best-effort on serverless**: each Vercel function instance keeps its own
  counters and instances are recycled, so the real ceiling can be higher. For hard limits use a shared store
  (e.g. Upstash Redis / Vercel KV) and rely on the provider's spending cap.
- Request content and keys are never logged; only error codes are.
- Both modes share one rules block: the model must not add facts, events, numbers, dates, names, prior actions
  ("despite repeated requests") or impacts the user did not state; it asks, or inserts `[add detail: …]`.
- The model is instructed not to invent facts, to mark unknowns as `[to confirm]`, to phrase allegations as
  allegations, not to give legal advice, and to point to emergency services (112) when someone is in danger.
  Users must still review drafts before publishing.

## Key names
The assistant reads `AI_API_KEY`, or falls back to `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`. Set it in the **Expert Hub** Vercel team (project peoples-power-tech-23) for **Production**, then redeploy.
<!-- redeploy 2026-12-24T07:12:10Z -->
<!-- redeploy 2026-12-24T07:27:11Z -->
