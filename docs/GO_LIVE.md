# Go Live (live streaming)

Verified members can stream live video from their phone or computer browser. Anyone can watch, and watching does not need an account. Streams are **not recorded or saved**. When a stream ends, it is gone. The /live page says "Replays are coming soon".

The feature turns itself off when any of the environment variables below is missing: `GET /api/live/status` returns `{ "enabled": false }`, and the Go Live buttons and the /live pages hide themselves or show "Live streaming is not available right now".

## What is built

- **Go Live entry points** (they appear only when the feature is on):
  - the feed action row ("Find Expert", "Events", "Make a Post", **Go Live**) in `src/components/PostActionCard.tsx`, which appears on /feeds, /user and /org;
  - the left sidebar on /feeds: **Go Live** (start) and **Live now** (watch, links to /live). /user and /org have no such sidebar;
  - a **🔴 Go Live** button on each petition page (`/campaigns/[slug]`) for logged-in members. It fills in a link to that petition.
  - Logged-out people are sent to log in. Members whose email is not verified see a message asking them to verify it, with a link to the verification page (`/login?mode=verify token`).
- **Host studio** (`/live/studio`): camera and microphone preview, a title (required, up to 100 characters), an optional petition link, a safety notice the host must tick, mute or unmute, camera on or off, switch camera (shown when the device has more than one camera, for example front and back on a phone), End stream, and a share link with a copy button. It works in mobile browsers that support WebRTC (current Chrome, Safari and Firefox).
- **Safety notice** (the host must tick it before going live): do not show people's faces or private details without consent; do not accuse a named person of being guilty of a crime; do not film children; the stream is not recorded or saved and moderators may end it at any time; in an emergency, call 112 (`EMERGENCY_NUMBER` in `src/utils/siteConfig.ts`).
- **/live**: "Live now" list (title, host's first name, number of viewers, Watch button). Refreshes every 30 seconds.
- **/live/[channel]**: the watch page with the live video, viewer count, the petition link (when the host's share link was used) and **Report this stream**.
- **Moderation**: a moderator can end any stream with `POST /api/live/admin` (see below).

## Environment variables (Vercel > Project > Settings > Environment Variables)

All are server-side only. Never add a `NEXT_PUBLIC_` prefix. Redeploy after changing them.

| Variable | Required | What it is |
| --- | --- | --- |
| `AGORA_APP_ID` | yes | App ID of the Agora project (32 characters). It is also sent to browsers by the token routes, which is normal for Agora. |
| `AGORA_APP_CERTIFICATE` | yes | Primary certificate of the same project. Used to sign RTC tokens and share links. Secret. |
| `AGORA_CUSTOMER_ID` | yes | Agora RESTful API Customer ID. Used to list channels, count viewers and end streams. |
| `AGORA_CUSTOMER_SECRET` | yes | Agora RESTful API Customer Secret. Secret. |
| `LIVE_ADMIN_SECRET` | yes | A long random string (for example 40+ characters from a password manager). Moderators send it to `/api/live/admin`. Secret. |

Test-only overrides (leave them unset in production): `AGORA_API_BASE` (default `https://api.agora.io`) and `LIVE_BACKEND_URL` (default `https://people-powapi-v5-5ifxz.ondigitalocean.app/api/v5`).

## Setup

### Agora

1. Create an account at [console.agora.io](https://console.agora.io) and create a project with **Secured mode: APP ID + Token** (not "Testing mode"). In secured mode nobody can join a channel without a token from our server.
2. Copy the **App ID** to `AGORA_APP_ID` and the **Primary Certificate** to `AGORA_APP_CERTIFICATE`.
3. Go to **Developer Toolkit > RESTful API**, add a secret, and copy the **Customer ID** and **Customer Secret** to `AGORA_CUSTOMER_ID` and `AGORA_CUSTOMER_SECRET`. The secret is only shown once.
4. Set a usage alert or budget in the Agora console. Agora bills per minute of video for the host and for every viewer.

No other Agora product is used (no Cloud Recording, no Media Push).

### Vercel

Add the five variables above and redeploy. `vercel.json` sets a 30-second limit for each `/api/live/*` route.

## How it works

The site has no database of its own and the backend cannot be changed, so the feature is **stateless**: nothing about a stream is stored by the site.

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
| `POST /api/live/start` | verified member (Bearer sign-in token or cookie) | `{ title, petition?, acceptedRules: true }` | `{ channel, ticket, appId, uid, token, expiresIn }` |
| `GET /api/live/token?channel=` | anyone | | `{ appId, channel, uid, token, role: "audience", expiresIn }` or 409 `not_live` |
| `GET /api/live/list` | anyone | | `{ live: [{ id, title, hostName, viewers }] }` |
| `GET /api/live/stream?channel=&t=` | anyone | | `{ stream: { id, title, hostName, petitionSlug, startedAt, live, viewers } }` |
| `POST /api/live/report` | anyone | `{ channel, reason, details? }` | `{ ok: true }` |
| `POST /api/live/admin` | `x-live-admin-secret` header | `{ channel }` | `{ ok: true, bannedMinutes: 60 }` |

Errors are short codes such as `login_required`, `email_not_verified`, `account_inactive`, `rate_limited`, `invalid_channel`, `live_unavailable`. Responses and logs never contain the certificate, the Customer Secret, the admin secret or sign-in tokens.

## Testing

`ppfe/test_live_unit.js` checks the token builder against Agora's published AccessToken2 test vectors and against Agora's reference implementation, plus the channel-name and ticket code. `ppfe/test_live.py` runs the built site (`next start`) against a mock backend and a mock Agora REST API (`ppfe/mock_live.py`, using the test-only overrides above).

<!-- redeploy 2026-12-24T19:15:23Z -->

<!-- redeploy 2026-12-24T19:42:14Z -->
