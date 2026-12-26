/**
 * Who may see replays. Safe to import in browser code (no secrets, no server modules); re-exported by
 * utils/live/recording.ts for the API routes.
 *
 * REPLAY_LIST_PUBLIC: do signed-out visitors see the Replays list on /live? Owner decision: yes ("Show replay list").
 *   true (current):  signed-out visitors get the list (metadata only: no media URLs, member ids or channels) with
 *                    a "Sign up free to watch replays" line; the cards open /live/replay/<id>, where the
 *                    "Sign up to watch this replay" pop-up covers the video.
 *   false:           GET /api/live/replays needs a signed-in member (401 login_required otherwise) and the
 *                    /live Replays section shows a "Log in to watch replays" card to signed-out visitors.
 * Watching a replay always needs a signed-in member, whatever this says.
 */
export const REPLAY_LIST_PUBLIC = true
