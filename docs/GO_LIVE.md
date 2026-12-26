# Go Live (live streaming)

Any logged-in member can stream live video from their phone or computer browser. Anyone can watch, and watching does not need an account.

**Recording and replays** depend on the `LIVE_REC_*` settings (see "Replays" below):

- **Replays on** (every `LIVE_REC_*` variable set): every stream is recorded with Agora Cloud Recording into our own S3 bucket, and the replay is shown on People Power under **Replays** on /live (`/live/replay/<id>`). **Watching replays needs a signed-in People Power member** (live streams themselves can still be watched without an account). The safety notice, the studio, the watch page and the Go Live menu say so. Hosts can remove their own replay; moderators can remove any replay.
- **Replays off** (any `LIVE_REC_*` missing): streams are **not recorded or saved**. When a stream ends, it is gone. The /live page says "Replays are coming soon". Everything below works exactly as before.

The feature turns itself off when any of the environment variables below is missing: `GET /api/live/status` returns `{ "enabled": false }`, and the Go Live buttons and the /live pages hide themselves or show "Live streaming is not available right now".

## What is built

- **Go Live entry points** (they appear only when the feature is on):
  - the feed action row ("Find Expert", "Events", "Make a Post", **Go Live**) in `src/components/PostActionCard.tsx`, which appears on /feeds, /user and /org;
  - the left sidebar on /feeds: **Go Live** (start) and **Live now** (watch, links to /live). /user and /org have no such sidebar;
  - a **🔴 Go Live** button on each petition page (`/campaigns/[slug]`) for logged-in members. It fills in a link to that petition.
  - Logged-out people are sent to log in. Email verification is not required (owner decision, 24 Dec 2026).
- **Host studio** (`/live/studio`): camera and microphone preview, a title (required, up to 100 characters), an optional petition link, a safety notice the host must tick, mute or unmute, camera on or off, switch camera (shown when the device has more than one camera, for example front and back on a phone), End stream, and a share link with a copy button. It works in mobile browsers that support WebRTC (current Chrome, Safari and Firefox). Setup screen: while the camera is off, a **"Turn on your camera"** pop-up slides in at the side of the screen (desktop: a 320 px card at the bottom-right corner, clear of the setup form; phones: from the right edge near the bottom, above the chat bubble and the safe area) with a pulsing camera icon (no animation with reduced motion), "You need your camera and microphone to go live. Your browser will ask for permission.", **Turn on camera** and **Not now**. Camera errors (blocked permission, camera in use) are shown inside it with **Try again**; it comes back when the host taps **Go live now** without the camera on and goes away once the preview is on (never while live or on the end screen). Under the title: **Speak** (say the title; the petition form's mic, `/api/transcribe` or the browser's speech recognition) and **Suggest a title** (AI: up to 4 short titles from the draft, what was said and the petition link, shown as chips; tapping one fills the title, still editable; see `docs/PETITION_ASSISTANT.md`, "Go Live modes"). Both are hidden when the AI assistant is off. The safety notice is one short line: a checkbox "I agree to the **Go Live rules**", where "Go Live rules" drops the full rules down under the line (and folds them up again; collapsed by default). Ticking is still required to go live; it does not require opening the rules.
- **Safety notice** (the host must tick it before going live): do not show people's faces or private details without consent; do not accuse a named person of being guilty of a crime; do not film children; the stream is not recorded or saved and moderators may end it at any time (with replays on: "Your stream is recorded, and the replay is shown on People Power after it ends. You can remove your replay. Moderators may end a stream or remove a replay at any time."); in an emergency, call 112 (`EMERGENCY_NUMBER` in `src/utils/siteConfig.ts`).
- **/live**: "Live now" list (title, host's first name, number of viewers, Watch button). Refreshes every 30 seconds. Below it, **Replays** (only when replays are on).
- **/live/[channel]**: the watch page with the live video, viewer count, the petition link (when the host's share link was used), **live comments and reactions** (see below) and **Report this stream**.
- **Moderation**: a moderator can end any stream with `POST /api/live/admin` (see below).
- **Live badge and notifications** (see the next section): a "Live now" strip on /feeds, a red LIVE badge with the number of streams in the /feeds sidebar, a "<Name> is live" notice for the host's followers, and a small "is live" message on /feeds when a new stream starts.

## Comments and reactions

Both the watch page and the host studio (while live) show live comments and reactions. On desktop they are in a side panel next to the video; on phones the live comments card sits under the video with ONE reactions row, directly under the comment box (owner decision: no row under the video; when the comments are hidden the row stays visible in the card). The same goes for the host studio while live, and for the reaction counts of the replay page's live chat replay on phones.

- **Comments and replies**: newest at the bottom. Each comment has a **Reply** button; replies are shown under the comment they answer (one level: a reply to a reply goes under the same comment). Up to 500 characters; emoji are allowed. The 😊 button opens a small built-in emoji grid (no emoji library). Next to the input, a small **mic** (say the comment; the petition form's voice input) and a small **AI** button ("Suggest a comment" when the box is empty, "Improve my comment" when it has text; the stream title and the comment being replied to are the context) put text in the box to edit; nothing is sent automatically, and the 500-character limit applies (see `docs/PETITION_ASSISTANT.md`, "Go Live modes"). Hidden when the AI assistant is off; for signed-out viewers they open the log-in popover. Comments show the member's display name and profile picture, the time, and a **Host** label for the host.
- **Reactions**: 👍 Like, ❤️ Love, 😂 Haha, 😮 Wow, 😢 Sad, 😡 Angry, ✊ Support. Each button shows how many **people** have used that reaction on this stream (for example "❤️ 23"); the tooltip says "Love: 23 people". Members can tap as often as they like; every tap makes an emoji float up over the video for everyone watching. The backend also counts total taps per reaction.
- **Signed-out viewers** can read comments and see the counts, and see the normal comment box ("Write a comment…") and reaction buttons. Nothing pops up by itself and the video is never covered (owner decision). Tapping the comment box (it does not type) opens a small popover right on the box (above it, with a little arrow pointing at it; below it when there is no room above; on phones inside the comments card under the video): "Log in to comment and react", "Join the conversation on this live stream. It's free.", a green **Log in** button (`/login?mode=login&next=<this page incl. its ?t= ticket>`) and "New here? **Sign up**" (`/login?mode=signup&next=...`), with a × (also Escape or tapping elsewhere). Tapping the box again opens it again. Tapping a reaction opens the same popover on the reactions row (above it on phones, where the row is under the comment box; below it in the desktop side panel; never over the video). Only one popover is open at a time. "Signed out" is the comments connection's answer (so an expired sign-in counts), or no sign-in token when comments are unavailable. The host studio and signed-in viewers are unchanged.
- **Deleting**: authors can delete their own comments; the host can delete any comment on their stream (this needs `LIVE_CHAT_SECRET`, below). Deleting a comment also deletes its replies. **Report this stream** is unchanged.
- **Not saved**: comments and reaction counts are kept only in the backend's memory while the stream is live (at most the 300 most recent comments). They are never written to a database and are not saved after the stream ends: a stream's comments are dropped when nobody has been connected and nothing has happened for 30 minutes, and in any case 6 hours after the first comment or reaction. The panel says "Comments are not saved after the stream ends." When replays are on, the host studio keeps its own copy for the replay instead (see Replays step 8), and the panel says "Comments and reactions may be shown with the stream's replay."
- **Limits** (per member, checked by the backend): 1 comment every 2 seconds and 30 per minute; 10 reaction taps per second. Reaction updates are sent to viewers at most every 0.4 seconds per stream (grouped). Line breaks, control characters and text-direction override characters are removed; text is always shown as plain text (no HTML).
- If the backend cannot be reached, the panel says "Comments are not available right now." and the stream itself keeps working.

### How it works

The site's browser code opens its own socket.io connection to the backend namespace **`/live`** (`{SERVER_URL}/live`, people-powApi-v5 `src/live/live-chat.gateway.ts` and `live-chat.service.ts`). This namespace accepts signed-out connections (the main namespace used for notifications and messages does not). The sign-in token (`__ed_KEY`) is sent at connect time as `auth.token`; the backend checks it (same JWT secret as the rest of the API) and loads the member's name and picture. Everything the server sends about the author is stamped by the server; nothing the browser says about the user is trusted.

Events (client to server, each answered through the socket.io acknowledgement with `{ ok: true, ... }` or `{ ok: false, error }`):

| Event | Who | Payload | Answer |
| --- | --- | --- | --- |
| `live:join` | anyone | `{ channel, hostProof? }` | `{ ok, comments, counts, hostUserId, me, isHost }` |
| `live:leave` | anyone | `{ channel }` | `{ ok }` |
| `live:comment` | signed in | `{ channel, text, parentId? }` | `{ ok, comment }` |
| `live:delete` | author or host | `{ channel, id }` | `{ ok, ids }` |
| `live:react` | signed in | `{ channel, type }` (`like`, `love`, `haha`, `wow`, `sad`, `angry`, `support`) | `{ ok }` |

Server to everyone in the stream's room `live:<channel>`: `live:comment` (the comment with `id`, `parentId`, `text`, `author { id, name, avatar }`, `createdAt`), `live:deleted { ids }`, `live:reactions { counts: { love: { taps, people }, ... }, burst: { love: 3 } }` and `live:host { hostUserId }`. Channel names must match `^[A-Za-z0-9_-]{1,64}$`. A connection is in one stream room at a time. Errors: `invalid_channel`, `login_required`, `not_joined`, `invalid_text`, `parent_not_found`, `forbidden`, `not_found`, `invalid_reaction`, `rate_limited`, `busy`.

**Host identity.** When `LIVE_CHAT_SECRET` is set, `POST /api/live/start` also returns `hostProof`: `<expiry>.<HMAC-SHA256(LIVE_CHAT_SECRET, "pp-live-host|<channel>|<member id>|<expiry>")>` (expiry = 5 hours). The studio sends it with `live:join`. The backend checks it with the same secret and only for the signed-in member it names, then remembers that member as the stream's host (in memory). Without the secret on both sides no proof is issued or accepted: comments and reactions still work, but the host can only delete their own comments.

**One server instance.** The backend's socket.io server has no Redis adapter (like the existing notification and chat sockets), so this works while the API runs as one instance. If the API is scaled to several instances, add the socket.io Redis adapter and move the store to Redis first.

### Deploy order (comments)

1. Generate one long random value (for example `openssl rand -base64 48`) and set it as **`LIVE_CHAT_SECRET`** in DigitalOcean (people-powApi-v5 app, as an encrypted environment variable) and in Vercel (this project, Production). Use the same value in both.
2. Deploy the backend (`src/live/live-chat.gateway.ts`). It works on its own: it accepts no host proofs until the secret is set.
3. Deploy this site. Before the backend is deployed the panel shows "Comments are not available right now." and nothing else changes.

## Live badge and notifications

- **"Live now" strip on /feeds** (`src/components/live/LiveNow.tsx`): just below the action row (Find Expert, Events, Make a Post, Go Live). One card per stream with a pulsing red LIVE badge, the short title, the host's first name and the number of viewers. The cards scroll sideways and open `/live/<channel>`. It reads `GET /api/live/list` every 30 seconds while the tab is visible (it pauses in a background tab and refreshes when the tab comes back). It is hidden when nobody is live or when the feature is off.
- **Sidebar badge**: the **Live now** row in the /feeds sidebar shows a red "LIVE 2" badge (the number of streams) when at least one stream is live.
- **"<Name> is live" message on /feeds** (signed-in members only): when a refresh finds a stream that this browser tab has not seen before, a small message appears at the bottom of the page: "<Name> is live: <title>" with a **Watch** button. It closes after 15 seconds. Streams that are already live when the member first opens /feeds in a tab are shown in the strip but not announced. A host is not told about their own stream (the studio remembers the last 10 channels it started in this browser). No browser push and no service worker are used.
- **Notice to followers**: when a stream has started, the host studio calls the backend once: `POST {backend}/live/notify` with `{ title, link }` (the share link) and the member's sign-in token (`Authorization: Bearer ...`, the `__ed_KEY` cookie). If this call fails for any reason, including a 404 while the backend does not have the endpoint yet, it is ignored and the stream carries on. When it works, the studio shows "We let your N followers know that you are live."
  - The backend stores **one** notice (`event: "Created-Live"`, author = the host, `itemId` = the channel, `metadata.liveLink` = the link, message "<Name> is live: <title>"). Followers see it on /notifications because the backend already shows members the notices of the people they follow. No email and no web push is sent.
  - The backend also sends the notice straight away to each follower's notification socket room as `notificationCreated`. The bell count in the header goes up by one when such a message arrives.
  - On /notifications the notice has a red LIVE badge and a **Watch** button. Both open the stream. After the stream has ended, the watch page says "This stream is not live at the moment".
  - Limits: the link must be `https://peoplespower.live/live/<channel>` (or `www.`, or a relative `/live/<channel>`); other links are refused. The title is cut to 100 characters. Each member can notify at most once every 10 minutes (checked in memory and with a fixed notice id per 10-minute period, so a second server cannot store a duplicate). A second call returns 429 and the studio ignores it.

### Deploy order

1. Deploy the backend first (`people-powApi-v5`: `src/live/live-notify.service.ts`, `POST /api/v5/live/notify`).
2. Then deploy this site. The site works without the backend change: the notify call gets a 404 and is ignored, and the strip, badge and /feeds message work on their own because they only use `/api/live/list`.

## Replays (recording)

Only when every `LIVE_REC_*` variable is set. Otherwise none of this runs, no Replays UI shows, and the wording stays "not recorded". A recording failure never stops or delays a live stream: the host is simply not told about a replay.

**What people see**

- **Studio**: the safety notice says the stream is recorded. While live: "This stream is being recorded…". End screen: "Saving your replay… It will be ready on People Power in a few minutes", **Open your replay** (`/live/replay/<id>`) and **Remove replay**. If recording did not start, the end screen says "Your stream was not recorded or saved." as before.
- **Login required**: watching a replay needs a signed-in member.
  - **/live list**: public (owner decision "Show replay list": `REPLAY_LIST_PUBLIC = true` in `src/utils/live/replayAccess.ts`). Signed-out visitors see the list (title, host's first name, date, length; metadata only: no media URLs, member ids or channels) with a small line "**Sign up free** to watch replays. Already a member? **Log in**" (back to /live). Tapping a card opens the replay page with the sign-up pop-up. Setting it to `false` makes the list members-only again (`GET /api/live/replays` 401 for signed-out callers, and a "Replays are for People Power members" / **Log in to watch replays** card on /live).
  - **/live/replay/[id]** signed out (or expired session, or the sign-in check unavailable): the page keeps its layout (the dark video frame in the replay's portrait/landscape shape with a faint play glyph and title, then the title, host's first name, date and length) and a pop-up sits on top of the video frame (dimmed, blurred backdrop over the video area): "Sign up to watch this replay", "Replays of People Power live streams are for members. It's free.", a green **Sign up** button (`/login?mode=signup&next=%2Flive%2Freplay%2F<id>`) and "Already a member? **Log in**" (`/login?mode=login&next=%2Flive%2Freplay%2F<id>`). The pop-up has no close button; there is no `<video>` element and no media URL on the page until the person is signed in. Sign-up keeps `next` through email verification and the profile steps (sessionStorage `pp_onboarding_next`, checked with `safeNext`), so the new member lands back on the replay.
- **/live**: a **Replays** section under Live now (newest first, up to 50): title, host's first name, date, length.
- **/live/replay/[id]**: the MP4 in `<video controls playsInline preload="metadata">` (portrait or landscape frame), title, host's first name, date, length, petition link, **Report this replay** and **Back to Live**. Before the MP4 has reached S3 it shows "Saving this replay…" and checks again every 20 seconds. The browser that started the stream also shows **Remove my replay** (its recording ticket is kept in localStorage for 7 days).

**How it works** (no database; state is in signed tickets and small JSON files in S3)

1. `POST /api/live/start` also returns a **host key** (HMAC, key derived from `AGORA_APP_CERTIFICATE`; `{ channel, member id, expiry 30 min }`), only when replays are on.
2. Once the studio has published, it calls `POST /api/live/record { action: "start", channel, ticket, hostKey, layout }`. `layout` is `portrait` when the camera picture is taller than wide (else `landscape`). The server derives the replay id from the channel and the ticket's start time (`r` + inverted start time + 8 HMAC characters: letters and digits only, newest sorts first, the same stream can never get two recordings), then calls Agora:
   - `POST /v1/apps/{appid}/cloud_recording/acquire` `{ cname, uid: "1002", clientRequest: { scene: 0, resourceExpiredHour: 24, region: "EU" } }`
   - `POST .../resourceid/{resourceId}/mode/mix/start` with `recordingConfig { channelType: 1, streamTypes: 2, maxIdleTime: 60, audioProfile: 1, videoStreamType: 0, subscribeAudioUids/subscribeVideoUids: ["1001"], transcodingConfig { 720x1280 or 1280x720, fps 15, bitrate 1130, mixedVideoLayout 3, one full-canvas fit window for uid 1001 } }`, `recordingFileConfig { avFileType: ["hls","mp4"] }`, `storageConfig { vendor: 1 (Amazon S3), region: 4 (EU_WEST_1), bucket, accessKey, secretKey, fileNamePrefix: ["pp", <id>] }` and an RTC token for the recorder uid 1002 (host is 1001, viewers are 100000+).
   - Then it writes `meta/<id>.json` (title, host first name, host member id, petition slug and link, channel, layout, startedAt, endedAt, resourceId, sid, files, removed). If that write fails, the recording is stopped again. The studio gets a signed **recording ticket** `{ id, channel, resourceId, sid, member id }` (7 days).
3. **End stream** (or closing the page, via `navigator.sendBeacon`) calls `{ action: "stop", rec }`: Agora `POST .../sid/{sid}/mode/mix/stop { cname, uid: "1002", clientRequest: { async_stop: false } }` (Agora answers after uploading, normally within 20 s), then endedAt, the file list and `uploadingStatus` are saved. If the host's browser dies, Agora leaves by itself 60 s after the host has gone (`maxIdleTime`) and still uploads the files.
4. Files land in `pp/<id>/` as `<sid>_<channel>.m3u8`, `<sid>_<channel>_<utc>.ts` and `<sid>_<channel>_<n>.mp4` (a new MP4 part after about 3 hours). The list and replay routes look in S3 for MP4s that are not in the metadata yet (recordings from the last 2 days) and save them.
5. Playback: presigned S3 GET links valid for 6 hours, or `https://REPLAY_CDN_DOMAIN/<key>` once CloudFront exists. Both replay routes check the sign-in token (`Authorization: Bearer <token>`, sent by the pages, or the `__ed_KEY` cookie) with the backend's `/auth/me`. `GET /api/live/replays` does it before the list cache and S3 (unless `REPLAY_LIST_PUBLIC`): signed out or expired 401 `login_required`, backend unreachable 502 `auth_unavailable`. `GET /api/live/replay` checks before any presigned link or file lookup; signed out, expired or backend unreachable get 200 `{ replay: { id, title, hostName, petitionSlug, startedAt, endedAt, durationSec, layout, locked: true, url: null, parts: [] } }` (only the metadata file is read; never a media URL, the host's member id or the channel). Removed or unknown replays are 404 either way. A presigned link handed to a member still works for anyone who has it until it expires (6 hours); with CloudFront, the URL is public unless signed URLs are added.
6. **Remove**: the host (`{ action: "remove", rec }`) or a moderator (`POST /api/live/admin { replay: "<id>" }` with the admin secret) sets `removed: true` in the metadata. Files are never deleted by the site.
7. **Cover picture (poster)**: `poster/<replay id>.jpg` in the bucket (Content-Type `image/jpeg`). While live, the studio keeps up to 6 candidate frames from the host's own camera in memory (the first about 15 s after the recording starts, then one every ~45 s; the first plus the most recent 5; a black frame, e.g. camera off, is skipped and retried every 10 s). The first one is uploaded automatically as the cover (or one taken at End if the stream was shorter). **Use this moment as cover** (studio controls, while recording) grabs the current frame and uploads it straight away ("Cover saved"). The end screen shows **Choose your cover picture**: the candidates in a row (scrolls sideways on phones), the current cover marked; tapping one uploads it. Frames are never stored anywhere except the chosen one. Upload: `POST /api/live/record { action: "poster", rec, image: "data:image/jpeg;base64,..." }` (rec ticket of the replay's host; JPEG magic bytes `FF D8 FF`; at most 200 KB decoded, the studio aims below 120 KB at max 640 px wide; each upload overwrites the file and sets `poster: true` and `posterV + 1` in the metadata; at most 20 uploads per replay and 60 per IP an hour; route body limit 400 KB). Showing it: list items and the replay answer carry `posterUrl` when the replay has a poster (`meta.poster`, or found by listing `poster/` once per list build / one listing for a single replay, so posters made by hand without the flag also show). `posterUrl` is a presigned GET signed at the start of the hour minus `posterV` seconds (the same link for an hour, so browsers cache it; a new cover gives a new link; valid about 5-6 h), or `https://REPLAY_CDN_DOMAIN/poster/<id>.jpg?v=<posterV>`. It is public (also in the public list and the locked replay answer), but those never carry media URLs, member ids or channels. Cards show the picture (cover-fit) under the white play button, falling back to the light-grey box; the replay page uses it as `<video poster>` for members and, dimmed and blurred, behind the sign-up pop-up for signed-out visitors. To backfill by hand: `ffmpeg -ss 15 -i <replay>.mp4 -frames:v 1 -vf scale=640:-2 -q:v 4 poster.jpg` then upload it as `poster/<id>.jpg` with `--content-type image/jpeg`.
8. **Live chat replay**: comments, replies, emoji and reactions continue with the replay. The backend still keeps live comments in memory only (unchanged); the **host studio**, which receives every `live:comment`, `live:deleted` and `live:reactions` event, keeps a transcript in memory: `{ v: 1, comments: [{ id, parentId, text, author: { name, avatar }, t, host? }], reactions: { <key>: { taps, people } } (final counts), timeline: [{ t, r: { <key>: taps } }] (taps per 10 s bucket) }`, where `t` is seconds since the replay recording started. Deleted comments (and their replies) are removed from it. It is uploaded with `POST /api/live/record { action: "chat", rec, chat }` about every 30 s while live (only when something changed) and once at End, overwriting **`chat/<replay id>.json`**; the server checks the shape and keeps only those fields (ids letters/digits/`_-`, text at most 500 characters without control characters, avatar links `https://` only, known reaction keys, at most 2000 comments and 300 KB; the studio trims to about 270 KB by dropping avatar links, then the latest comments), sets `chat: true` in the metadata, and allows 150 uploads per replay and 300 per IP an hour. Errors (`invalid_chat` 400, `too_large` 413, `removed` 409, `chat_failed` 502) are ignored by the studio; the stream is never affected. **Replay page (members only)**: `GET /api/live/replay-chat?id=` (sign-in checked before any S3 call; never sent to signed-out visitors) returns the transcript; the page shows **💬 Live chat replay**: comments with `t` up to the video's current time, newest at the bottom, auto-scrolling (unless the member has scrolled up), replies under their parent, a **Host** label, the final reaction counts, and the reactions floating over the video at the moments they happened (from the 10 s buckets; not when seeking). Side panel on desktop (700 px and up), under the video on phones.
9. **Timeline post**: when the host ends a stream that produced a replay, the studio automatically posts it on the **host's own timeline** (personal account, never an organisation) with the feed's `createPost` mutation (`CREATE_POST`, same call as the feed's Create Post and the old Go Live recorder; category "Human Rights Action", `autoPostEnabled: false`). Body: `🔴 Live replay: <title>` and a line with `https://peoplespower.live/live/replay/<id>`. Image: `https://peoplespower.live/api/live/poster?id=<id>` (a stable public link: `GET /api/live/poster` 302-redirects to a fresh poster link, `Cache-Control: public, max-age=300`; 404 without a poster or for a removed replay); no image when no cover was uploaded (the studio waits up to 10 s for the cover upload). Never twice: the studio first asks `POST /api/live/record { action: "post", rec }` for the saved `postId`, and after creating the post saves it with `{ action: "post", rec, postId }` (24 hex characters; once; a different id later gets 409 `already_posted`). The end screen says **Posted to your timeline. See the post** (`/Post?page=<postId>`), or "Not posted to your timeline: <reason>." with a **Post it** button. Removing the replay does not delete the post; the replay page (and so the post's link) then says "This replay was removed." (`/api/live/replay` answers 404 `removed`). The exact mutation and variables are in `pp-replay-post-mutation.json` (handover). **Comment on this replay**: on the replay page, members see the post's likes and comments with the feed's own post interactions (`components/Interaction`: like, comment, reply, emoji), loaded with `GET_POST`; if the post cannot be loaded, its counts and a button to the post.

**Moderation**: "Report this replay" writes the usual `live_report` log line with an extra `replay` field. Remove it with:

```bash
curl -X POST https://peoplespower.live/api/live/admin \
  -H "content-type: application/json" \
  -H "x-live-admin-secret: $LIVE_ADMIN_SECRET" \
  -d '{"replay":"r8233300000abcdefgh"}'
```

**Setup**: S3 bucket `experthub-live-replays-9658` (eu-west-1, private, SSE-S3). IAM user `pp-live-recorder` with `s3:PutObject`, `s3:GetObject`, `s3:AbortMultipartUpload`, `s3:ListMultipartUploadParts` on `arn:aws:s3:::experthub-live-replays-9658/*` and `s3:ListBucket` on the bucket (the same keys are given to Agora for the upload and used by the site). Enable Cloud Recording in the Agora Console. Then set the four `LIVE_REC_*` variables in Vercel and redeploy. Agora bills Cloud Recording per minute (composite 720p), on top of the live minutes.

## Environment variables (Vercel > Project > Settings > Environment Variables)

All are server-side only. Never add a `NEXT_PUBLIC_` prefix. Redeploy after changing them.

| Variable | Required | What it is |
| --- | --- | --- |
| `AGORA_APP_ID` | yes | App ID of the Agora project (32 characters). It is also sent to browsers by the token routes, which is normal for Agora. |
| `AGORA_APP_CERTIFICATE` | yes | Primary certificate of the same project. Used to sign RTC tokens and share links. Secret. |
| `AGORA_CUSTOMER_ID` | yes | Agora RESTful API Customer ID. Used to list channels, count viewers and end streams. |
| `AGORA_CUSTOMER_SECRET` | yes | Agora RESTful API Customer Secret. Secret. |
| `LIVE_ADMIN_SECRET` | yes | A long random string (for example 40+ characters from a password manager). Moderators send it to `/api/live/admin`. Secret. |
| `LIVE_CHAT_SECRET` | no (needed for host comment deletion) | A long random string (at least 16 characters; use 40+). **The same value must also be set on the backend (DigitalOcean).** Signs the host proof for live comments. Secret. |
| `LIVE_REC_AWS_KEY_ID` | no (replays) | Access key id of the IAM user `pp-live-recorder`. |
| `LIVE_REC_AWS_SECRET` | no (replays) | Its secret access key. Sent only to Agora (in the recording request) and used to sign S3 requests. Secret. |
| `LIVE_REC_BUCKET` | no (replays) | `experthub-live-replays-9658` |
| `LIVE_REC_REGION` | no (replays) | `eu-west-1` (must be an AWS region in Agora's list; see `AGORA_S3_REGION` in `src/utils/live/recording.ts`). |
| `REPLAY_CDN_DOMAIN` | no | CloudFront domain in front of the bucket (e.g. `d123.cloudfront.net`). When set, replays play from `https://<domain>/<key>` instead of presigned S3 links. |

Replays are on only when the four `LIVE_REC_*` variables are all set (and live streaming is on); `GET /api/live/status` then returns `replays: true`. Values are never returned.

Test-only overrides (leave them unset in production): `AGORA_API_BASE` (default `https://api.agora.io`), `LIVE_BACKEND_URL` (default `https://people-powapi-v5-5ifxz.ondigitalocean.app/api/v5`) and `LIVE_REC_S3_HOST` (default `<bucket>.s3.<region>.amazonaws.com`).

## Setup

### Agora

1. Create an account at [console.agora.io](https://console.agora.io) and create a project with **Secured mode: APP ID + Token** (not "Testing mode"). In secured mode nobody can join a channel without a token from our server.
2. Copy the **App ID** to `AGORA_APP_ID` and the **Primary Certificate** to `AGORA_APP_CERTIFICATE`.
3. Go to **Developer Toolkit > RESTful API**, add a secret, and copy the **Customer ID** and **Customer Secret** to `AGORA_CUSTOMER_ID` and `AGORA_CUSTOMER_SECRET`. The secret is only shown once.
4. Set a usage alert or budget in the Agora console. Agora bills per minute of video for the host and for every viewer.

No other Agora product is used (no Media Push). **Cloud Recording** is used only when replays are configured: enable it for the project in the Agora Console (Products & Usage > Cloud Recording) before setting the `LIVE_REC_*` variables.

### Vercel

Add the five required variables above (and `LIVE_CHAT_SECRET`) and redeploy. `vercel.json` sets a 30-second limit for each `/api/live/*` route.

## How it works

The site has no database of its own, so the feature is **stateless**: nothing about a stream is stored by the site (with replays on, the recording and one small metadata file per stream are kept in S3; see "Replays"). (The only thing stored anywhere is the optional follower notice in the backend, described above. Live comments are kept in the backend's memory only while the stream is live; see "Comments and reactions".)

1. **Start** (`POST /api/live/start`). The studio sends the member's sign-in token (the `__ed_KEY` cookie, as `Authorization: Bearer ...`). The server asks the backend who the token belongs to (`GET /auth/me`, the call the site already makes on load) and allows the stream only if the account has `emailVerified: true` and is not deactivated (`isActive` is not `false`). Nothing the browser says about the user is trusted. The server then returns:
   - a new **channel name** (see below);
   - a signed **ticket** with the full title, the host's display name, the petition slug and the start time;
   - an Agora **host token** (publisher, uid 1001, valid for 4 hours) for that channel only.
2. The studio joins the Agora channel as the host (live-broadcast mode, VP8) and publishes the camera and microphone.
3. **Viewers** get a token from `GET /api/live/token?channel=...`. It is only issued while the host is in the channel, and it can only join and watch (subscriber role, random uid of 100000 or above).
4. **End**: the host presses End stream (or closes the page) and leaves the channel. Without replays nothing is stored, so there is nothing to clean up on the server. (With replays, the studio also stops the recording; see "Replays".) When the host is no longer in the channel, the stream drops off "Live now" and viewers see "This stream is not live at the moment".

### Channel names and share links (why a list works without a database)

- The channel name carries a short version of the title and the host's first name: `pp1` + 6 random characters + base64url(title, a separator, first name). Agora allows 64 bytes in a channel name, so there is room for about 40 bytes of text (around 30 to 40 Latin characters; fewer for other scripts). Longer titles are shortened and end in "..." (the name then starts with `pp2`).
- **"Live now"** is built from Agora's RESTful channel list (`GET /dev/v1/channel/{appid}`), keeping only channel names in this format whose host (uid 1001) is present (`GET /dev/v1/channel/user/{appid}/{channel}`, which also gives the viewer count). The list is cached for 15 seconds per server instance. In secured mode only our server can create channels, so names in this format are ours.
- **The share link** from the studio is `/live/<channel>?t=<ticket>`. The ticket is signed with HMAC-SHA256 using a key derived from `AGORA_APP_CERTIFICATE`, so the watch page can show the full title, the host's full name and the petition link, and nobody can forge them. People who open a stream from the "Live now" list (without a ticket) see the short title and first name, and no petition link.

### Limits

- A stream can last up to 4 hours (the token lifetime). Token renewal is not built.
- One host video per stream. Viewers cannot speak or show video.
- The "Live now" list shows up to 30 streams.
- Rate limits (best effort, per server instance, like the AI routes): start 10 per IP and 5 per member per hour; viewer tokens 30 per IP per 10 minutes; stream info 120 per IP per 10 minutes; reports 10 per IP per hour; wrong admin secret 20 per IP per hour.

## Reports and moderation

**Reports.** "Report this stream" asks for a reason (private details or faces, accusing a named person, children, violence or hate, something else) and optional details (up to 500 characters). Nothing is stored by the site: the report is written to the server log as one line that starts with `live_report` and contains the channel, the short title, the reason, the details and the time. The reporter's IP address and account are not logged. Moderators find reports in **Vercel > Project > Logs** (search for `live_report`). Vercel keeps logs for a limited time, depending on the plan, so check them while streams are live or connect a log drain.

**Ending a stream.** Send the channel name (the part of the watch link after `/live/`, without `?t=...`):

```bash
curl -X POST https://peoplespower.live/api/live/admin \
  -H "content-type: application/json" \
  -H "x-live-admin-secret: $LIVE_ADMIN_SECRET" \
  -d '{"channel":"pp1abc123..."}'
```

This uses Agora's kicking rule (`POST /dev/v1/kicking-rule`): everyone in the channel, host and viewers, is removed, and nobody can join that channel for 60 minutes. The host's studio shows "A moderator ended this stream". The host can start a new stream (with a new channel name) if their account still qualifies. To stop a member from streaming again, deal with their account in the backend (for example deactivate it: `isActive: false` blocks Go Live).

## API reference

| Route | Who | Request | Response |
| --- | --- | --- | --- |
| `GET /api/live/status` | anyone | | `{ enabled, replays }` |
| `POST /api/live/start` | logged-in member (Bearer sign-in token or cookie) | `{ title, petition?, acceptedRules: true }` | `{ channel, ticket, appId, uid, token, expiresIn, hostProof? }` (`hostProof` only when `LIVE_CHAT_SECRET` is set) |
| `GET /api/live/token?channel=` | anyone | | `{ appId, channel, uid, token, role: "audience", expiresIn }` or 409 `not_live` |
| `GET /api/live/list` | anyone | | `{ live: [{ id, title, hostName, viewers }] }` |
| `GET /api/live/stream?channel=&t=` | anyone | | `{ stream: { id, title, hostName, petitionSlug, startedAt, live, viewers } }` |
| `POST /api/live/report` | anyone | `{ channel, reason, details?, replay? }` | `{ ok: true }` |
| `POST /api/live/admin` | `x-live-admin-secret` header | `{ channel }` | `{ ok: true, bannedMinutes: 60 }` |
| `POST /api/live/admin` | `x-live-admin-secret` header | `{ replay: "<replay id>" }` | `{ ok: true, removed }` (replays on) |
| `POST /api/live/record` | host (hostKey / rec ticket) | `{ action: "start", channel, ticket, hostKey, layout }` / `{ action: "stop", rec }` / `{ action: "remove", rec }` | `{ replay: { id, rec } }` / `{ ok, id, files }` / `{ ok, id }`; a failed start adds `reason` (and maybe `detail`), see the codes below. Also `{ action: "poster", rec, image }` -> `{ ok, id, v }` (cover picture, see Replays step 7), `{ action: "chat", rec, chat }` -> `{ ok, id, comments }` (step 8), `{ action: "post", rec, postId? }` -> `{ ok, id, postId }` (step 9) |
| `GET /api/live/replays` | anyone (`REPLAY_LIST_PUBLIC = true`; members only when `false`) | | `{ replays: [{ id, title, hostName, petitionSlug, startedAt, endedAt, durationSec, layout, posterUrl? }] }` |
| `GET /api/live/replay?id=` | anyone (media only for a signed-in member) | | member: `{ replay: { ..., posterUrl?, channel, locked: false, ready, url, parts, hasChat, postId } }`; signed out: `{ replay: { public fields, posterUrl?, locked: true, url: null, parts: [] } }`; removed: 404 `removed` |
| `GET /api/live/replay-chat?id=` | signed-in member | | `{ chat: { v, comments, reactions, timeline } \| null }` (step 8) |
| `GET /api/live/poster?id=` | anyone | | 302 to the cover picture (step 9); 404 without one |
| `POST {backend}/live/notify` (backend, `/api/v5/live/notify`) | logged-in member (Bearer sign-in token) | `{ title, link }` | `{ ok: true, notified, link }`; 400 for a bad title or link, 401 when signed out, 403 for a deactivated account, 429 when already sent in the last 10 minutes |

Errors are short codes such as `login_required`, `email_not_verified`, `account_inactive`, `rate_limited`, `invalid_channel`, `live_unavailable`. Responses and logs never contain the certificate, the Customer Secret, the admin secret or sign-in tokens.

## Testing

`ppfe/test_badge_unit.js` checks the strip and message logic (`src/utils/live/feedLive.ts`: which streams are new, own streams, notice links) and `ppfe/test_badge_render.js` renders the strip and badge. The backend tests are in `src/live/live-notify.service.spec.ts`, `src/live/live-chat.service.spec.ts` and `src/live/live-chat.gateway.spec.ts` (`npx jest src/live`). `ppfe/test_live_chat_socket.js` connects real socket.io clients to the built backend gateway (`dist/live`, no database needed): signed-out read, comments, replies, reactions, host proof and deletes.

If a replay recording does not start, the studio shows the host a small grey note while live: "Replay recording didn't start (<code>). Your live stream is not affected." The same code is logged (`live_record_start_failed {...}`) and returned as `reason` (plus `detail`, Agora's short error text, when it sends one; never secrets or bodies).

Every failed start is also written to the bucket as **`diag/<ISO time>-<replay id>.json`** (best effort, never blocks or breaks anything; at most 10 files per IP and 100 per server instance an hour; nothing is written when S3 itself is not configured or the start was rate limited):

```json
{ "at": "2026-12-26T09:12:03.120Z", "id": "r8233296399a1b2c3d4", "step": "acquire", "httpStatus": 400, "agoraCode": 62,
  "reason": "agora_acquire_400_code_62: cloud recording not enabled", "code": "agora_acquire_400_code_62",
  "agoraReason": "cloud recording not enabled", "channel": "pp1..." }
```

`step` is `acquire`, `start`, `meta` (S3 metadata read/write), `auth` (channel, host key or ticket did not verify; `id` is `unknown` when it cannot be worked out) or `config`. `httpStatus` and `agoraCode` are `null` when there is none. `reason` is at most 200 characters; `agoraReason` is Agora's own short `reason`/`message` field (letters, digits, spaces, `._-` only). No keys, tokens, tickets or response bodies are stored. Read them with `aws s3 ls s3://experthub-live-replays-9658/diag/` and `aws s3 cp s3://experthub-live-replays-9658/diag/<file> -`.

| Code | Meaning / what to check |
|---|---|
| `not_configured` | A `LIVE_REC_*` variable is missing or not usable on the server. |
| `invalid_host_key`, `invalid_ticket`, `invalid_channel` | The studio's signed data did not verify (e.g. a very old studio tab). Start the stream again. |
| `already_recording` | This stream already has a recording by someone else. |
| `rate_limited` | Too many starts from this network in an hour. |
| `s3_meta_read_<http>` | Reading `meta/<id>.json` failed before Agora was called. `403`: the IAM user lacks `s3:ListBucket` on the bucket ARN (a missing key then answers 403), lacks `s3:GetObject`, or the key/secret/region is wrong. |
| `agora_acquire_<http>[_code_<n>]` | Agora acquire refused. `400_code_62`: Cloud Recording is not enabled for the project in the Agora Console. `401`: Customer ID / Secret wrong. |
| `agora_start_<http>[_code_<n>]` | Agora start refused (e.g. `code_2` invalid parameter, `code_110` bad recorder token, `code_53` already running; see Agora's common errors). |
| `agora_<step>_timeout`, `agora_<step>_network` | Agora did not answer in time / could not be reached. |
| `agora_acquire_no_resource`, `agora_start_no_sid`, `recorder_token_failed` | Unexpected Agora answer / the recorder token could not be built. |
| `s3_meta_<http>` | Writing `meta/<id>.json` failed after Agora started (the recording is stopped again). |
| `network`, `http_<status>`, `bad_response` | Studio side: the request to `/api/live/record` itself failed. |

`node tests/live/replays.test.js` (in this repo, Node 18+, no extra packages) checks replays with fetch mocked for Agora, S3 and the backend: the SigV4 signer against AWS's published S3 example signatures (presigned URL, GET, PUT, lifecycle, list), the Agora acquire/start/stop bodies, replay ids, tickets, and the status, start, record, replays, replay, admin and report routes, including the "replays off" case and the login requirement (list: 401 when signed out or expired, before the cache and S3, 502 when the backend is down, and the `REPLAY_LIST_PUBLIC` switch both ways; replay: locked public metadata without URL, member id or channel when signed out, expired or the backend is down; sign-up/login return links; the recording start failure codes, the `diag/` files in S3 and that neither leaks secrets; the public list showing metadata only to signed-out callers; the watch page log-in pop-up helpers and its ?t= return link).

`ppfe/test_live_unit.js` checks the token builder against Agora's published AccessToken2 test vectors and against Agora's reference implementation, plus the channel-name and ticket code. `ppfe/test_live.py` runs the built site (`next start`) against a mock backend and a mock Agora REST API (`ppfe/mock_live.py`, using the test-only overrides above).

<!-- redeploy 2026-12-24T19:15:23Z -->

<!-- redeploy 2026-12-24T19:42:14Z -->
