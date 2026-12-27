/**
 * Opens the right editor for a row of published content.
 *
 * WHY A DISPATCHER
 * ----------------
 * The five content types are edited by five different modals, each of which doubles
 * as its own create form: pass the existing item and it switches to update mode.
 * Reusing them is deliberate — a separate edit form is how the two drift apart until
 * one of them starts writing a field the other does not know about.
 *
 * Without this component, every table that wants an Edit action has to import all
 * five modals, hold five pieces of open state, and repeat the mapping from
 * `__typename` to modal. That mapping is the part worth having in exactly one place.
 *
 * WHAT THE CALLER MUST GUARANTEE
 * ------------------------------
 * All five update paths are full replacements, not patches: they resend every field
 * and overwrite whatever they were not given. So the row handed to `camp` must come
 * from a query that selected everything its modal resends. The `MY_*` queries were
 * widened for precisely this reason — before that, saving a retitled event blanked
 * the link its attendees join by, and saving a post dropped all of its hashtags.
 *
 * Mount this only while a row is actually being edited. Each modal seeds its form
 * state from props on first render, so a modal kept mounted across two different
 * rows would show the first row's values for the second — hence the `key` on the
 * returned element rather than a permanently mounted set.
 */

import React from "react"

import CreateAdvert from "@/workspace/components/modals/CreateAdvert"
import CreateEvent from "@/workspace/components/modals/CreateEvent"
import CreatePost from "@/workspace/components/modals/CreatePost"
import CreateVictories from "@/workspace/components/modals/CreateVictories"
import StartPetition from "@/workspace/components/modals/StartPetition"
import { kindOfContent } from "@/utils/contentActions"

export interface EditContentModalProps {
	/** The row being edited, or null when nothing is. */
	camp: any | null
	onClose: () => void
	/** Organisations the signed-in user can post as, forwarded to the modals unchanged. */
	orgs?: any
	/** The profile currently being acted as, so an org's content stays the org's. */
	activeProfile?: any
}

const EditContentModal: React.FC<EditContentModalProps> = ({ camp, onClose, orgs, activeProfile }) => {
	const kind = kindOfContent(camp)
	if (!camp || !kind) return null

	// Remounts whenever the row changes, so the form never shows a previous row's
	// values. See the note above about seeded state.
	const key = `${kind}-${camp?._id ?? "unknown"}`

	switch (kind) {
		case "Petition":
			return <StartPetition key={key} open handelClick={onClose} data={camp} orgs={orgs} activeProfile={activeProfile} />
		case "Post":
			return (
				<CreatePost
					key={key}
					open
					handelClick={onClose}
					post={camp}
					// Editing a post must not offer "start a petition instead" — that branch
					// exists for the create flow. Closing is the honest no-op here.
					handelPetition={onClose}
					orgs={orgs}
					activeProfile={activeProfile}
				/>
			)
		case "Event":
			return <CreateEvent key={key} open handelClick={onClose} event={camp} orgs={orgs} activeProfile={activeProfile} />
		case "Advert":
			return <CreateAdvert key={key} open handelClick={onClose} advert={camp} />
		case "Victory":
			return <CreateVictories key={key} open handelClick={onClose} victory={camp} />
		default:
			return null
	}
}

export default EditContentModal
