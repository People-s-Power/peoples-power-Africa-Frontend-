import React from "react"
import { BILLING_PERIOD, COMPLAINTS_EMAIL, GOVERNING_VENUE, PAYMENT_PROVIDER, REFUND_POLICY, TAKEDOWN_DAYS } from "utils/siteConfig"
import { LegalSection, OL, P } from "./LegalLayout"

/*
 * Launch pack Part D: Terms of Use and Petition Rules (draft), verbatim.
 * Placeholders come from src/utils/siteConfig.ts.
 */

export const TERMS_DRAFT_NOTE = "[DRAFT: insert the entity details. Review with counsel before publishing.]"

export const TermsSection1 = (): JSX.Element => (
	<LegalSection id="service" heading="1. The service">
		<P>
			People Power provides tools to write, file, publish, sign and track complaints and petitions, and to connect with professionals.{" "}
			<strong>People Power is not a law firm, a court or a government agency.</strong> Information on the platform is not legal advice
			unless a qualified lawyer has given it to you in writing. We do not guarantee that any authority will respond or that any complaint
			will succeed.
		</P>
	</LegalSection>
)

export const TermsSection2 = (): JSX.Element => (
	<LegalSection id="account" heading="2. Your account">
		<P>You must be at least 18 and give accurate information. Keep your password secure. You are responsible for activity on your account.</P>
	</LegalSection>
)

/** Sections 3–5 form the stand-alone Petition Rules page. */
export const PetitionRulesSections = (): JSX.Element => (
	<>
		<LegalSection id="petition-rules" heading="3. Petition Rules">
			<P>By filing or publishing a petition, you confirm that:</P>
			<OL
				items={[
					"what you have written is true to the best of your knowledge, and you have not exaggerated or invented facts;",
					"you will not publish anything defamatory, abusive, hateful, or intended to incite violence or discrimination;",
					"you will not publish the private details of any individual (phone numbers, home addresses, photos of children, medical details) without lawful authority;",
					"where you allege wrongdoing by a named person, you will describe what happened, not insult them, and you will attach any evidence you have;",
					"you will not upload content that you do not have the right to share; and",
					"you will not use the platform to harass, blackmail or extort anyone.",
				]}
			/>
		</LegalSection>
		<LegalSection id="moderation" heading="4. Moderation">
			<P>
				Every petition that names a private individual or a specific officer, or that alleges a crime, is reviewed by a moderator before it is
				published. We may edit petitions for clarity or safety (for example by removing personal details), decline to publish them, or remove
				them, and we will tell you why. Confidential complaints are not published. They go only to the authority or professional you choose.
			</P>
		</LegalSection>
		<LegalSection id="right-of-reply" heading="5. Right of reply and takedown">
			<P>
				Anyone named in a published petition may ask to reply, or ask for the petition to be reviewed or removed, by writing to{" "}
				{COMPLAINTS_EMAIL}. We aim to act on such requests within {TAKEDOWN_DAYS} working days, and we will act immediately where there is a
				risk to someone&apos;s safety or a court order.
			</P>
		</LegalSection>
	</>
)

export const TermsSections6to9 = (): JSX.Element => (
	<>
		<LegalSection id="plans" heading="6. Premium and Organisation plans">
			<P>
				Paid plans are billed {BILLING_PERIOD} through {PAYMENT_PROVIDER}. You may cancel at any time, and cancellation takes effect at the end
				of the current billing period. {REFUND_POLICY} Professional review under a Premium plan is provided by independent professionals. Any
				lawyer-client relationship exists only if the lawyer confirms it to you in writing.
			</P>
		</LegalSection>
		<LegalSection id="content" heading="7. Your content">
			<P>
				You keep ownership of what you post. By publishing a petition, you allow People Power to display, share and promote it in connection
				with the campaign. You can remove your own petition at any time, but signatures already collected, and copies already sent to
				authorities, cannot be withdrawn.
			</P>
		</LegalSection>
		<LegalSection id="liability" heading="8. Liability">
			<P>
				To the extent the law allows, People Power is not liable for the actions of authorities, other users or independent professionals, or
				for losses resulting from the outcome of a complaint. Nothing in these terms limits rights you have under the Federal Competition and
				Consumer Protection Act 2018 that cannot be excluded.
			</P>
		</LegalSection>
		<LegalSection id="governing-law" heading="9. Governing law">
			<P>
				These terms are governed by the laws of the Federal Republic of Nigeria. Disputes go first to good-faith negotiation, then mediation,
				and then the courts of {GOVERNING_VENUE}.
			</P>
		</LegalSection>
	</>
)
