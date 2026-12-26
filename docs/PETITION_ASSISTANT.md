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
  the one-line `AiNotice`. Also used (mic only, `ai={false}`, `maxLength`, `compact`) under the Go Live title and in
  the live comment box.
- `src/utils/liveAssist.ts` – Go Live modes of the route (`live_title`, `live_comment`): prompts, checks, parsing.
- `src/components/live/LiveTitleAssist.tsx`, `src/components/live/CommentAssist.tsx` – their UI (see below).
- `src/components/petition-assistant/useAssistantStatus.ts` – shared, cached `GET /api/petition-assistant`
  (one request per page, however many helpers are rendered).
- `src/pages/api/petition-image.ts` – AI image generator for the petition banner (OpenAI Images).
- `src/utils/petitionImagePrompt.ts` – visual-description step and the image prompt (safety rules, palette).
- `src/utils/aiImage.ts` – OpenAI Images call, key selection, `b64_json` / `url` handling.
- `src/utils/aiCall.ts` – shared upstream helpers (`callModel`, key check) used by both AI routes.
- `src/components/petition-assistant/ImageAssist.tsx` – "🎨 Generate image with AI" button and panel, shown under
  the image upload of `/startcamp`, `/editcamp` and the Create/Edit petition modal.

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `AI_API_KEY` | **yes** | – | API key for the AI provider. Without it the assistant is hidden and `POST` returns `503 {"error":"assistant_unavailable"}`. |
| `AI_PROVIDER` | no | `anthropic` | `anthropic` or `openai`. |
| `AI_MODEL` | no | `claude-haiku-4-5` (anthropic) / `gpt-4o` (openai) | Model name. |
| `AI_DAILY_CAP` | no | `500` | Max AI requests per day (per server instance, see note below). |
| `OPENAI_TRANSCRIBE_KEY` | no | – | OpenAI key used only for Whisper voice transcription. If `AI_PROVIDER=openai`, `AI_API_KEY` is used instead when this is unset. |
| `OPENAI_IMAGE_KEY` | no | – | OpenAI key for image generation. If unset: `AI_API_KEY` when `AI_PROVIDER=openai`, otherwise `OPENAI_API_KEY`. With none of these, images are off (`image: false`, `POST /api/petition-image` → `503 image_unavailable`). |
| `AI_IMAGE_MODEL` | no | `gpt-image-1` | OpenAI image model. `dall-e-3` is also supported (uses 1792×1024). **See the model note below.** |
| `AI_IMAGE_QUALITY` | no | `medium` | `low` / `medium` / `high` (`dall-e-3`: `standard` unless `high`/`hd`). |
| `AI_IMAGE_DAILY_CAP` | no | `100` | Max generated images per day (per server instance; separate from `AI_DAILY_CAP`). |
| `AI_IMAGE_FORMAT` | no | `jpeg` | Output format for `gpt-image-*` models: `jpeg` (≈200–400 KB), `png` (2–3 MB) or `webp`. |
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

## Go Live modes ("Suggest a title", live comment help)

The Go Live studio and the live chat use the same route with their own modes, kept in a separate module
(`src/utils/liveAssist.ts`; the route only hands `mode: "live_title" | "live_comment"` over to it). Same key check,
`assistant` rate limit (20 per IP per 10 minutes, shared with the other modes) and `AI_DAILY_CAP`. Both prompts follow
the People Power rule: work out what the person needs and add the useful angle, but never invent places, dates,
numbers, names or events. Tests: `node tests/live/liveAssist.test.js`.

- **`live_title`**: `{ "mode": "live_title", "text"?: string, "petition"?: string, "lang"?: "en"|"pcm" }` returns
  `{ "suggestions": string[] }` (up to 4 distinct titles, each ≤ 100 characters, the live title limit; no ALL CAPS,
  quotes, trailing full stop, hashtags or emoji). `text` is the host's draft title or what they said into the mic
  (≤ 6,000 characters); `petition` is the optional petition link (≤ 300 characters; only the words of its slug are
  sent to the model, nothing is fetched). One of them is required (`400 context_required`). The prompt first works
  out what the stream is for (reporting something as it happens, town hall, Q&A, petition update, call to action,
  know-your-rights). In the studio the suggestions are tappable chips that fill the title (still editable); the mic is
  the petition form's own (`FieldAssist` with `ai={false}`).
- **`live_comment`**: `{ "mode": "live_comment", "action": "suggest"|"improve", "text"?: string, "title"?: string,
  "replyTo"?: string, "lang"? }` returns `{ "suggestion": string }` (one comment, ≤ 500 characters, the live comment
  limit). `improve` needs `text` (the draft, ≤ 1,000 characters); `suggest` needs the draft, the stream `title`
  (≤ 200) or the comment being replied to (`replyTo`, ≤ 500). In the comment box (watch page and host studio, phones
  and desktop) a small mic (`FieldAssist` in `compact` mode: icon only, errors in a small card) and a small AI button
  ("Suggest a comment" when empty, "Improve my comment" with text) sit next to the input; the result is put in the
  box to edit and is never sent automatically. Signed-out viewers see the same buttons, which open the log-in popover.

All of these are hidden when `GET /api/petition-assistant` says `enabled: false`.

## Posts and events (Make a Post, Create Event)

The same mic + "✨ AI" toolbar (`FieldAssist`) sits under the post text of **Make a Post**
(`components/modals/CreatePost.tsx`, `mode="post" field="post"`) and under the **Title of Event** and **About event**
boxes of **Create/Edit event** (`components/modals/CreateEvent.tsx`, `mode="event"`, fields `title` / `description`),
with one `AiNotice` per form. It is hidden by the same `GET /api/petition-assistant` check, and the mic uses the same
`/api/transcribe` / Web Speech fallback. The post and event mutations are unchanged (createPost still sends
`autoPostEnabled`).

`POST /api/petition-assistant` with
`{ "mode": "post", "action": "write"|"improve"|"shorten"|"translate_en", "text": string, "context"?: { category? },
"profile"?: { country?, city? }, "lang"? }` or
`{ "mode": "event", "field": "title"|"description", "action": ..., "text"?: string,
"context"?: { title?, description?, type?, startDate?, endDate?, time? }, "profile"?, "lang"? }` returns
`{ "suggestion": string }`. Code: `src/utils/postEventAssist.ts` (validation, prompts, parsing), called from
`petition-assistant.ts` after the key check; same rate limit (`assistant` scope, daily cap) and error shapes as the
per-field mode. A post needs some text first (the UI says so without calling the server); an event field can be
written from the other event fields.

The prompts use `FROM_POST_RULES`: the AI works out what the person needs and adds checkable context (the rights or
laws involved, the right office for the profile location, a clear ask and what readers or attendees can do), but
never invents facts about the incident or event (dates, venue, speakers, numbers): it inserts `[add detail: …]` /
`[to confirm]` instead. Non-complaint posts (announcements, thanks, updates) are written for their own purpose.
Limits: post ≤ 3,000 chars (60–220 words asked), event title ≤ 100 chars, description ≤ 3,000 chars (80–250 words).
Tests: `node tests/assistant/post-event.test.js`.

## Comments, replies and inbox messages (compact helper)

`src/components/petition-assistant/CompactAssist.tsx` is a small mic icon + AI icon (inline SVG, no emoji) for
one-line boxes: the feed comment and reply boxes of every card (`components/Interaction.tsx`: posts, petitions,
events, updates, victories, adverts), the petition page's "Why do you endorse?" box
(`campaign-comp/EndorseCampaignComp.tsx`), and the inbox composers (`pages/messages.tsx`, the chat pop-up
`components/MessageSingle.tsx`). Voice uses `useDictation.ts` (same `/api/transcribe` / Web Speech fallback as
`FieldAssist`). The AI menu offers "Suggest a comment / reply / reason" when the box is empty, otherwise Improve /
Shorten / Translate to English. The answer goes straight into the box (with Undo) for the person to edit; nothing is
ever sent automatically. Hidden by the same status check. In the inbox composers the notices render in a strip
above the box (`noticeSlotId`), and the icons sit in the box's right padding, so neither ever covers the text.

`POST /api/petition-assistant` with
`{ "mode": "comment", "action": "suggest"|"improve"|"shorten"|"translate_en", "text"?: string,
"context"?: { post?, postType?, replyTo? }, "profile"? }` or
`{ "mode": "message", "action": ..., "text"?: string, "context"?: { messages?: [{ me: boolean, text }] }, "profile"? }`
returns `{ "suggestion" }`. Only what is needed is sent: the post's plain text (≤ 1,500 chars) and the comment being
replied to, or the last 6 text messages marked mine/theirs (no names, ids or files). Code: `src/utils/replyAssist.ts`;
same key check, rate limit and error shapes. Comments ≤ 60 words (600 chars), messages ≤ 120 words (1,200 chars).

## Image generation ("🎨 Generate image with AI")

`POST /api/petition-image` with `{ title?, aim?, body?, target?, style?: "illustration"|"poster"|"symbolic", extra? }`
returns `{ "image": "data:image/jpeg;base64,..." }` (png/webp if configured). `title` or `body` is required; each field
is capped at 2,000 characters, `extra` ("Anything to include?") at 300. `GET /api/petition-assistant` also returns
`image: true|false`, and the button is only shown when it is `true`.

How it works:
1. The text model (`AI_PROVIDER` / `AI_MODEL`) turns the petition into a short visual description (≤ 60 words) under
   strict rules. If that fails, or the description contains unsafe terms, a keyword-based template is used instead
   (it never copies the user's words).
2. The description is wrapped in a fixed prompt: flat/editorial illustration, poster or symbolic style, never
   photorealistic; no real, identifiable or named people, public figures or police officers' faces (generic,
   stylised African community figures seen from behind, or symbolic objects); no violence, blood, injuries, weapons,
   nudity or children in distress; no text, logos or party flags; nothing that could pass as evidence of a real
   event; hopeful palette with civic green `#0B6E4F` and amber `#F4A300`; Nigerian/African setting where relevant.
3. OpenAI Images (`/v1/images/generations`, `size 1536x1024`, `n 1`) generates the image. Both `b64_json` and `url`
   responses are handled; the result is returned as a data URL.

In the form, **Use this image** puts the data URL exactly where a normal upload goes (`filePreview.file` on
`/startcamp` and `/editcamp`; appended to the cover images `{ url, type: "image" }` in the petition modal), so the
submission code is unchanged. The preview carries the caption "AI-generated illustration. It does not show real
people or events." Content-policy rejections (`upstream_400:moderation_blocked` etc.) show "Try describing the issue
differently".

Limits: 5 images per IP per hour and `AI_IMAGE_DAILY_CAP` per day (in-memory, best-effort, like the text limits).
Errors: `400` validation, `429 rate_limited|daily_cap_reached`, `503 image_unavailable`,
`502 { error: "image_error", code: "upstream_<status>:<code>" | "timeout" }`.

**Cost (approximate, check the OpenAI pricing page):** `gpt-image-1` at medium quality, 1536×1024 is listed at about
**$0.063 per image** (low ≈ $0.016, high ≈ $0.25), plus a small text-model call for the description. At the default
cap of 100 images/day that is up to ≈ $6.30/day per instance. `dall-e-3` standard 1792×1024 is about $0.08.

**Model note:** OpenAI's model and deprecation pages (checked December 2026) say `gpt-image-1` was shut down on
23 October 2026 (also `gpt-image-1.5` / `gpt-image-1-mini` on 1 December 2026; `gpt-image-2` is deprecated). The
default is kept at `gpt-image-1` as specified, but in production set `AI_IMAGE_MODEL` to a current image model
listed on https://developers.openai.com/api/docs/models and check its sizes, quality values and price. A retired
model shows up as `502` with a code like `upstream_404:model_not_found`.

**Function duration on Vercel:** one image takes about 15–60 s (the route allows up to 90 s). The default Vercel
function timeout can be shorter, depending on the plan. The route exports `maxDuration`, but Next.js 12 does not pass
it to Vercel, so set it in `vercel.json` (allowed maximum depends on the plan):

```json
{ "functions": { "src/pages/api/petition-image.ts": { "maxDuration": 120 } } }
```

The response can be a few MB, so the route sets `responseLimit: "8mb"`; the request body is limited to 32 KB.

## Enabling on Vercel

1. Vercel → project `peoples-power-tech-23` → Settings → Environment Variables.
2. Add `AI_API_KEY` (mark as Sensitive) for Production (and Preview if wanted). Optionally add
   `AI_PROVIDER`, `AI_MODEL`, `AI_DAILY_CAP`, `OPENAI_TRANSCRIBE_KEY`, and for images `OPENAI_IMAGE_KEY`,
   `AI_IMAGE_MODEL`, `AI_IMAGE_QUALITY`, `AI_IMAGE_DAILY_CAP`.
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
