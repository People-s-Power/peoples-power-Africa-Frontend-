/**
 * Mutations behind the published-content row actions.
 *
 * Collected in one file because the five content types are only superficially
 * alike: each has its own delete mutation, with its own argument name, and two of
 * them return something other than the object they acted on. Spreading these
 * across five query files is how a call site ends up guessing an argument name —
 * which is exactly how three of these five mutations came to be broken in
 * production (`deletePetition` and `removeVictory` read arguments the schema did
 * not declare, and `deleteAd` had no resolver at all).
 *
 * Keep the argument names here matched to the SDL, not to the local variable that
 * happens to hold the id.
 */

import { gql } from "@apollo/client"

// ─── Delete ────────────────────────────────────────────────────────────────

export const DELETE_PETITION = gql`
	mutation deletePetition($id: ID!) {
		deletePetition(id: $id) {
			_id
		}
	}
`

/**
 * `authorId` is deliberately not sent. It is still accepted by the schema for
 * older clients, but the server now takes the actor from the session — it used to
 * trust this argument, which made any post deletable by anyone who could read its
 * author id from a feed.
 */
export const DELETE_POST_CONTENT = gql`
	mutation deletePost($postId: ID!) {
		deletePost(postId: $postId) {
			_id
		}
	}
`

/** Returns `String`, not `Event` — no selection set. */
export const DELETE_EVENT = gql`
	mutation deleteEvent($eventId: ID!) {
		deleteEvent(eventId: $eventId)
	}
`

export const DELETE_ADVERT_CONTENT = gql`
	mutation deleteAd($advertId: ID!) {
		deleteAd(advertId: $advertId) {
			_id
		}
	}
`

export const DELETE_VICTORY_CONTENT = gql`
	mutation removeVictory($id: ID!) {
		removeVictory(id: $id) {
			_id
		}
	}
`

// ─── Pause / resume ────────────────────────────────────────────────────────

/**
 * `status` accepts only "Active" or "Paused"; the server rejects anything else
 * rather than storing it. `status` is selected back so the table can render the
 * new state from the server's answer instead of assuming the write landed.
 */
export const SET_PETITION_STATUS = gql`
	mutation setPetitionStatus($petitionId: ID!, $status: String!) {
		setPetitionStatus(petitionId: $petitionId, status: $status) {
			_id
			status
		}
	}
`

export const SET_POST_STATUS = gql`
	mutation setPostStatus($postId: ID!, $status: String!) {
		setPostStatus(postId: $postId, status: $status) {
			_id
			status
		}
	}
`
