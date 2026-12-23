import { LegalLayout } from "components/legal/LegalLayout"
import { TERMS_DRAFT_NOTE, TermsSection1, TermsSection2, PetitionRulesSections, TermsSections6to9 } from "components/legal/TermsContent"
import React from "react"

/* Launch pack Part D: Terms of Use and Petition Rules (draft), all sections. */

const TermsPage = (): JSX.Element => (
	<LegalLayout
		title="Terms of Use"
		description="The terms for using People Power, including the Petition Rules, moderation, right of reply, paid plans and liability."
		path="/terms"
		draftNote={TERMS_DRAFT_NOTE}
	>
		<TermsSection1 />
		<TermsSection2 />
		<PetitionRulesSections />
		<TermsSections6to9 />
	</LegalLayout>
)

export default TermsPage
