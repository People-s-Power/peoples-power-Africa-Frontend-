# Go Live (live streaming)

Any logged-in member can stream live video from their phone or computer browser. Anyone can watch, and watching does not need an account. Streams are **not recorded or saved**. When a stream ends, it is gone. The /live page says "Replays are coming soon".

The feature turns itself off when any of the environment variables below is missing: `GET /api/live/status` returns `{ "enabled": false }`, and the Go Live buttons and the /live pages hide themselves or show "Live streaming is not available right now".

## What is built

- **Go Live entry points** (they appear only when the feature is on):
  - the feed action row ("Find Expert", "Events", "Make a Post", **Go Live**) in `src/components/PostActionCard.tsx`, which appears on /feeds, /user and /org;
  - the left sidebar on /feeds: **Go Live** (start) and **Live now** (watch, links to /live). /user and /org have no such sidebar;
  - a **🔴 Go Live** button on each petition page (`/campaigns/[slug]`) for logged-in members. It fills in a link to that petition.
  - Logged-out people are sent to log in. Email verification is not required (owner decision, 24 Dec 2026).
- **Host studio** (`/live/studio`): camera and microphone preview, a title (required, up to 100 characters), an optional petition link, a safety notice the host must tick, mute or unmute, camera on or off, switch camera (shown when the device has more than one camera, for example front and back on a phone), End stream, and a share link with a copy button. It works in mobile browsers that support WebRTC (current Chrome, Safari and Firefox).
- **Safety notice** (the host must tick it before going live): do not show people's faces or private details without consent; do not accuse a named person of being guilty of a crime; do not film children; the stream is not recorded or saved and moderators may end it at any time; in an emergency, call 112 (`EMERGENCY_NUMBER` in `src/utils/siteConfig.ts`).
- **/live**: "Live now" list (title, host's first name, number of viewers, Watch button). Refreshes every 30 seconds.
- **/live/[channel]**: the watch page with the live video, viewer count, the petition link (when the host's share link was used), **live comments and reactions** (see below) and **Report this stream**.
- **Moderation**: a moderator can end any stream with `POST /api/live/admin` (see below).
- **Live badge and notifications** (see the next section): a "Live now" strip on /feeds, a red LIVE badge with the number of streams in the /feeds sidebar, a "<Name> is live" notice for the host's followers, and a small "is live" message on /feeds when a new stream starts.

## Comments and reactions

Both the watch page and the host studio (while live) show live comments and reactions. On desktop they are in a side panel next to the video; on phones the reactions bar sits under the video and a **💬 Comments** button opens a bottom sheet.

- **Comments and replies**: newest at the bottom. Each comment has a **Reply** button; replies are shown under the comment they answer (one level: a reply to a reply goes under the same comment). Up to 500 characters; emoji are allowed. The 😊 button opens a small built-in emoji grid (no emoji library). Comments show the member's display name and profile picture, the time, and a **Host** label for the host.
- **Reactions**: 👍 Like, ❤️ Love, 😂 Haha, 😮 Wow, 😢 Sad, 😡 Angry, ✊ Support. Each button shows how many **people** have used that reaction on this stream (for example "❤️ 23"); the tooltip says "Love: 23 people". Members can tap as often as they like; every tap makes an emoji float up over the video for everyone watching. The backend also counts total taps per reaction.
- **Signed-out viewers** can read comments and see the counts. Instead of the comment box they see **Log in to comment and react** (link to /login), and the reaction buttons are disabled.
- **Deleting**: authors can delete their own comments; the host can delete any comment on their stream (this needs `LIVE_CHAT_SECRET`, below). Deleting a comment also deletes its replies. **Report this stream** is unchanged.
- **Not saved**: comments and reaction counts are kept only in the backend's memory while the stream is live (at most the 300 most recent comments). They are never written to a database and are not saved after the stream ends: a stream's comments are dropped when nobody has been connected and nothing has happened for 30 minutes, and in any case 6 hours after the first comment or reaction. The panel says "Comments are not saved after the stream ends."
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

Test-only overrides (leave them unset in production): `AGORA_API_BASE` (default `https://api.agora.io`) and `LIVE_BACKEND_URL` (default `https://people-powapi-v5-5ifxz.ondigitalocean.app/api/v5`).

## Setup

### Agora

1. Create an account at [console.agora.io](https://console.agora.io) and create a project with **Secured mode: APP ID + Token** (not "Testing mode"). In secured mode nobody can join a channel without a token from our server.
2. Copy the **App ID** to `AGORA_APP_ID` and the **Primary Certificate** to `AGORA_APP_CERTIFICATE`.
3. Go to **Developer Toolkit > RESTful API**, add a secret, and copy the **Customer ID** and **Customer Secret** to `AGORA_CUSTOMER_ID` and `AGORA_CUSTOMER_SECRET`. The secret is only shown once.
4. Set a usage alert or budget in the Agora console. Agora bills per minute of video for the host and for every viewer.

No other Agora product is used (no Cloud Recording, no Media Push).

### Vercel

Add the five required variables above (and `LIVE_CHAT_SECRET`) and redeploy. `vercel.json` sets a 30-second limit for each `/api/live/*` route.

## How it works

The site has no database of its own, so the feature is **stateless**: nothing about a stream is stored by the site. (The only thing stored anywhere is the optional follower notice in the backend, described above. Live comments are kept in the backend's memory only while the stream is live; see "Comments and reactions".)

1. **Start** (`POST /api/live/start`). The studio sends the member's sign-in token (the `__ed_KEY` cookie, as `Authorization: Bearer ...`). The server asks the backend who the token belongs to (`GET /auth/me`, the call the site already makes on load) and allows the stream only if the account has `emailVerified: true` and is not deactivated (`isActive` is not `false`). Nothing the browser says about the user is trusted. The server then returns:
   - a new **channel name** (see below);
   - a signed **ticket** with the full title, the host's display name, the petition slug and the start time;
   - an Agora **host token** (publisher, uid 1001, valid for 4 hours) for that channel only.
2. The studio joins the Agora channel as the host (live-broadcast mode, VP8) and publishes the camera and microphone.
3. **Viewers** get a token from `GET /api/live/token?channel=...`. It is only issued while the host is in the channel, and it can only join and watch (subscriber role, random uid of 100000 or above).
4. **End**: the host presses End stream (or closes the page) and leaves the channel. Because nothing is stored, there is nothing to clean up on the server. When the host is no longer in the channel, the stream drops off "Live now" and viewers see "This stream is not live at the moment".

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
| `GET /api/live/status` | anyone | | `{ enabled }` |
| `POST /api/live/start` | logged-in member (Bearer sign-in token or cookie) | `{ title, petition?, acceptedRules: true }` | `{ channel, ticket, appId, uid, token, expiresIn, hostProof? }` (`hostProof` only when `LIVE_CHAT_SECRET` is set) |
| `GET /api/live/token?channel=` | anyone | | `{ appId, channel, uid, token, role: "audience", expiresIn }` or 409 `not_live` |
| `GET /api/live/list` | anyone | | `{ live: [{ id, title, hostName, viewers }] }` |
| `GET /api/live/stream?channel=&t=` | anyone | | `{ stream: { id, title, hostName, petitionSlug, startedAt, live, viewers } }` |
| `POST /api/live/report` | anyone | `{ channel, reason, details? }` | `{ ok: true }` |
| `POST /api/live/admin` | `x-live-admin-secret` header | `{ channel }` | `{ ok: true, bannedMinutes: 60 }` |
| `POST {backend}/live/notify` (backend, `/api/v5/live/notify`) | logged-in member (Bearer sign-in token) | `{ title, link }` | `{ ok: true, notified, link }`; 400 for a bad title or link, 401 when signed out, 403 for a deactivated account, 429 when already sent in the last 10 minutes |

Errors are short codes such as `login_required`, `email_not_verified`, `account_inactive`, `rate_limited`, `invalid_channel`, `live_unavailable`. Responses and logs never contain the certificate, the Customer Secret, the admin secret or sign-in tokens.

## Testing

`ppfe/test_badge_unit.js` checks the strip and message logic (`src/utils/live/feedLive.ts`: which streams are new, own streams, notice links) and `ppfe/test_badge_render.js` renders the strip and badge. The backend tests are in `src/live/live-notify.service.spec.ts`, `src/live/live-chat.service.spec.ts` and `src/live/live-chat.gateway.spec.ts` (`npx jest src/live`). `ppfe/test_live_chat_socket.js` connects real socket.io clients to the built backend gateway (`dist/live`, no database needed): signed-out read, comments, replies, reactions, host proof and deletes.

`ppfe/test_live_unit.js` checks the token builder against Agora's published AccessToken2 test vectors and against Agora's reference implementation, plus the channel-name and ticket code. `ppfe/test_live.py` runs the built site (`next start`) against a mock backend and a mock Agora REST API (`ppfe/mock_live.py`, using the test-only overrides above).

<!-- redeploy 2026-12-24T19:15:23Z -->

<!-- redeploy 2026-12-24T19:42:14Z -->
