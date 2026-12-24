import { LegalLayout, LegalSection, P, UL } from "components/legal/LegalLayout"
import React from "react"
import {
	ADDRESS,
	AI_PROVIDER_NAME,
	DPO_EMAIL,
	DPO_NAME,
	ENTITY_NAME,
	PAYMENT_PROVIDER,
	PHONE,
	PRIVACY_EMAIL,
	RETENTION_YEARS,
} from "utils/siteConfig"

/* Launch pack Part C: Privacy Policy (draft), verbatim. Placeholders live in src/utils/siteConfig.ts. */

const PrivacyPage = (): JSX.Element => (
	<LegalLayout
		title="Privacy Policy"
		description="How People Power collects, uses, shares and protects your personal data, and your rights under the Nigeria Data Protection Act 2023."
		path="/privacy"
		draftNote="[DRAFT: insert the legal entity name, RC number and address. Register with, and confirm the obligations under, the Nigeria Data Protection Commission. Confirm the section references against the Nigeria Data Protection Act 2023 before publishing.]"
	>
		<LegalSection id="who-we-are" heading="1. Who we are">
			<P>
				peoplespower.live (&quot;People Power&quot;, &quot;we&quot;, &quot;us&quot;) is operated by {ENTITY_NAME}, {ADDRESS}, Nigeria. We are
				the data controller for personal data collected through the platform. Data Protection Officer: {DPO_NAME}, {DPO_EMAIL}.
			</P>
		</LegalSection>

		<LegalSection id="what-we-collect" heading="2. What we collect">
			<UL
				items={[
					<>
						<strong>Account data:</strong> name, email address, phone number and password (stored encrypted).
					</>,
					<>
						<strong>Complaint and petition data:</strong> your account of events, dates, places, the authorities or persons involved, and any
						documents, photos, audio or video you upload.
					</>,
					<>
						<strong>Sensitive personal data:</strong> complaints often reveal health, sex life, religious or political views, ethnicity, or
						alleged criminal matters. We process this data only with your explicit consent, or where the law otherwise allows, and we protect
						it with extra safeguards.
					</>,
					<>
						<strong>Payment data:</strong> our payment processor ({PAYMENT_PROVIDER}) handles payments. We do not store full card details.
					</>,
					<>
						<strong>Technical data:</strong> device, browser, IP address and usage logs, used for security and to improve the service.
					</>,
				]}
			/>
		</LegalSection>

		<LegalSection id="lawful-basis" heading="3. Why we use it, and our lawful basis">
			<UL
				items={[
					"To create and manage your account (contract).",
					"To prepare, submit and track your complaints and petitions, including sending them to the authority you choose (your consent and contract).",
					"To let partner lawyers or advocates review your case, but only if you ask for it (your consent).",
					"To keep the platform safe, prevent abuse and meet our legal obligations (legal obligation and legitimate interests).",
					"To send updates and newsletters, but only if you opt in. You can withdraw at any time (consent).",
				]}
			/>
		</LegalSection>

		<LegalSection id="public-and-confidential" heading="4. Public and confidential petitions">
			<P>
				If you publish a petition, its title, text and your display name are public and can be shared. If you choose{" "}
				<strong>confidential filing</strong>, your identity is hidden from the public and from the persons named. It is visible only to
				authorised People Power staff and, where you agree, to the authority or the professional handling your case. Do not put your phone
				number or address in the public text of a petition.
			</P>
		</LegalSection>

		<LegalSection id="sharing" heading="5. Who we share data with">
			<UL
				items={[
					<>
						<strong>The authority you direct your complaint to</strong> (for example the National Human Rights Commission or the Public
						Complaints Commission).
					</>,
					<>
						<strong>Partner lawyers and advocates</strong>, but only for cases you ask to have reviewed. They are bound by confidentiality.
					</>,
					<>
						<strong>Service providers</strong> (hosting, email, SMS and payments), under written data processing agreements.
					</>,
					<>
						<strong>Law enforcement or courts</strong>, but only where the law requires it. We will resist requests that are not lawful and,
						where the law permits, tell you about them.
					</>,
				]}
			/>
			<P>
				<strong>AI petition assistant (optional):</strong> if you use the &quot;Help me write my petition (AI)&quot; assistant, what you
				type (and your voice recordings, if you use the microphone and the recording is transcribed on our server) is sent to our AI
				service provider ({AI_PROVIDER_NAME}) solely to generate a draft petition for you. We do not use it to train AI models. Do not enter
				sensitive information you do not want processed in this way. Nothing is published until you review the draft and post it yourself.
				If you use image generation (&quot;Generate image with AI&quot;), your petition text is sent to our AI service provider
				(OpenAI) to create an illustration; the image is only added to your petition if you choose &quot;Use this image&quot;.
			</P>
			<P>
				<strong>Live streams (optional):</strong> if you go live, your video and audio are sent through our live video provider (Agora),
				which processes the stream to deliver it to the people watching. We do not record or store live streams: when a stream ends, it is
				gone. The title, your display name and any petition you link are shown to viewers while you are live and are part of the share
				link. Anyone can watch without an account, and we do not keep a record of who watches a stream; to deliver the video, Agora
				processes viewers&apos; connection data such as their IP address. If you report a stream, the report goes to our moderators
				without your IP address or account. Signed-in members can comment on, reply to and react to a live stream: comments and
				reactions are shown live to everyone watching, together with your display name and profile picture. They are kept only in our
				server&apos;s memory while the stream is live and are not saved after the stream ends.
			</P>
			<P>We never sell your personal data.</P>
		</LegalSection>

		<LegalSection id="international-transfers" heading="6. International transfers">
			<P>
				Some of our service providers store data outside Nigeria. We transfer data only where the Nigeria Data Protection Act 2023 allows it,
				for example to a country with adequate protection or under appropriate contractual safeguards.
			</P>
		</LegalSection>

		<LegalSection id="retention" heading="7. How long we keep it">
			<P>
				We keep account data while your account is active. We keep complaint records for {RETENTION_YEARS} years after a case is closed, for
				follow-up and accountability, unless you ask us to delete them earlier and the law allows it. Anonymised statistics may be kept
				indefinitely.
			</P>
		</LegalSection>

		<LegalSection id="your-rights" heading="8. Your rights">
			<P>
				You can ask to access, correct or delete your data, to restrict or object to its use, to withdraw consent, or to receive your data in a
				portable format. Write to {DPO_EMAIL}. If you are not satisfied with our response, you may complain to the Nigeria Data Protection
				Commission.
			</P>
		</LegalSection>

		<LegalSection id="security" heading="9. Security">
			<P>
				We use encryption in transit and at rest, role-based access control, and access logs for staff who handle confidential cases. If a
				personal data breach is likely to put your rights at risk, we will notify the Nigeria Data Protection Commission within the time the law
				requires, and tell you without undue delay.
			</P>
		</LegalSection>

		<LegalSection id="children" heading="10. Children">
			<P>
				You must be 18 or older to open an account. A parent, guardian or recognised organisation may file a complaint on behalf of a child. We
				apply extra protection to information about children and never publish their identities.
			</P>
		</LegalSection>

		<LegalSection id="changes-and-contact" heading="11. Changes and contact">
			<P>
				We will post any changes here and tell you about significant ones. Contact: {PRIVACY_EMAIL}, {ADDRESS}, {PHONE}.
			</P>
		</LegalSection>
	</LegalLayout>
)

export default PrivacyPage
