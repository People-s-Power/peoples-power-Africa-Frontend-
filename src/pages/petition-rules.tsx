import { LegalLayout } from "components/legal/LegalLayout"
import { PetitionRulesSections, TERMS_DRAFT_NOTE } from "components/legal/TermsContent"
import Link from "next/link"
import React from "react"

/* Launch pack Part D, sections 3–5 (Petition Rules, Moderation, Right of reply and takedown). */

const PetitionRulesPage = (): JSX.Element => (
	<LegalLayout
		title="Petition Rules"
		description="The rules every petition on People Power must follow, how moderation works, and how to request a reply or takedown."
		path="/petition-rules"
		draftNote={TERMS_DRAFT_NOTE}
	>
		<p className="mt-0 mb-8 text-base leading-relaxed text-gray-700">
			These rules are sections 3 to 5 of our{" "}
			<Link href="/terms">
				<a className="font-semibold text-[#0B6E4F]">Terms of Use</a>
			</Link>
			.
		</p>
		<PetitionRulesSections />
	</LegalLayout>
)

export default PetitionRulesPage
