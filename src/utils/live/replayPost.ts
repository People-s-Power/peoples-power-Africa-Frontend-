/**
 * The host's automatic timeline post for a replay ("Also, automatically post it on your timeline").
 * Created by the studio at End with the feed's own createPost mutation (apollo/queries/postQuery CREATE_POST,
 * the same call and shape the feed's CreatePost and the old Go Live recorder use), on the host's PERSONAL
 * account (never an organisation), then saved in the replay metadata with POST /api/live/record
 * { action: "post", rec, postId } so it is never posted twice. Browser-safe.
 */
import { SITE_URL } from "utils/siteConfig"

/** Same category the Go Live recorder posts with (components/GoLive.tsx). */
export const REPLAY_POST_CATEGORY = "Human Rights Action"

export const replayLink = (id: string) => `${SITE_URL}/live/replay/${encodeURIComponent(id)}`

/** Stable public link of the cover picture: /api/live/poster redirects to a fresh poster URL. */
export const stablePosterUrl = (id: string) => `${SITE_URL}/api/live/poster?id=${encodeURIComponent(id)}`

/** Link to a feed post on the site (the [slug] page). */
export const postHref = (postId: string) => `/Post?page=${encodeURIComponent(postId)}`

export const replayPostBody = (title: string, id: string) => `🔴 Live replay: ${(title || "Live stream").trim().slice(0, 200)}\n${replayLink(id)}`

/** Variables for CREATE_POST. autoPostEnabled is false (no automatic sharing to other social networks). */
export function replayPostVariables(authorId: string, title: string, id: string, withImage: boolean) {
	return {
		authorId,
		body: replayPostBody(title, id),
		assets: withImage ? [{ url: stablePosterUrl(id), type: "image" }] : [],
		categories: [REPLAY_POST_CATEGORY],
		autoPostEnabled: false,
	}
}

/** Short, plain reason for the end screen when posting failed. */
export function postFailText(e: any): string {
	const msg = e?.response?.data?.errors?.[0]?.message || e?.response?.data?.message || e?.message || ""
	const clean = String(msg).replace(/[^A-Za-z0-9 .,:'()_-]/g, "").trim().slice(0, 120)
	return clean || "The post could not be created."
}
