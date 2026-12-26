/**
 * Who may see replays. Safe to import in browser code (no secrets, no server modules); re-exported by
 * utils/live/recording.ts for the API routes.
 *
 * REPLAY_LIST_PUBLIC: owner has not decided yet whether signed-out visitors see the Replays list on /live.
 *   false (default): GET /api/live/replays needs a signed-in member (401 login_required otherwise) and the
 *                    /live Replays section shows "Log in to watch replays" to signed-out visitors.
 *   true:            signed-out visitors get the list (metadata only) and the cards open /live/replay/<id>,
 *                    where the "Sign up to watch this replay" pop-up covers the video.
 * Watching a replay always needs a signed-in member, whatever this says.
 */
export const REPLAY_LIST_PUBLIC = false
