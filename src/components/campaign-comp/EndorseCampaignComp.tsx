import { gql, useMutation } from "@apollo/client"
import { UserAtom } from "atoms/UserAtom"
import React, { useState } from "react"
import ReactMde from "react-mde"
import { useRecoilValue } from "recoil"
import { Loader } from "rsuite"
import { ICampaign } from "types/Applicant.types"
import { useRouter } from "next/router"
import Link from "next/link"
import { apollo } from "apollo"
import axios from "axios"
import { COMMENT, LIKE } from "apollo/queries/generalQuery"
import { SERVER_URL } from "utils/constants"
import { print } from "graphql"
import CompactAssist, { plainText } from "components/petition-assistant/CompactAssist"

// const CREATE_ENDORSEMENT = gql`
// 	mutation CreateEndorsement($input: EndorsementInput) {
// 		createEndorsement(input: $input) {
// 			id
// 			body
// 		}
// 	}
// `;

const EndorseCampaignComp = ({ camp }: { camp: ICampaign }): JSX.Element => {
	const [body, setBody] = useState("")
	const router = useRouter()
	const [id, setId] = useState(camp?._id)
	const [loading, setLoading] = useState(false)
	const user = useRecoilValue(UserAtom)

	// const [addEndorsement, { loading, error: endorseError }] = useMutation(CREATE_ENDORSEMENT);

	const endorse = async () => {
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(LIKE),
				variables: {
					authorId: user.id,
					itemId: id,
				},
			})
		} catch (e) {
			console.log(e)
		}
	}

	const handleSubmit = async () => {
		setLoading(true)
		try {
			const { data } = await axios.post(SERVER_URL + "/graphql", {
				query: print(COMMENT),
				variables: {
					authorId: user.id,
					itemId: id,
					content: body,
				},
			})
			endorse()
			console.log(data)
			router.push(`/promote?slug=${camp.slug}`)
		} catch (error) {
			console.log(error)
		}



		// axios
		// .post("/endorsement", {
		// 	body: body,
		// 	petition: id,
		// })
		// 	.then(function (response) {
		// 	console.log(response)
		// 	router.push(`/promote?slug=${camp.slug}`)
		// })
		// .catch(function (error) {
		// 	console.log(error)
		// })

		// if (!body) return;
		// try {
		// 	const { data } = await addEndorsement({
		// 		client: apollo,
		// 		variables: { input: { body, campaign: id } },
		// 	});
		// 	console.log(data.createEndorsement);
		// 	router.push(`/campaigns/promote?slug=${camp.slug}`)
		// } catch (error) {
		// 	console.log(error);
		// 	if (endorseError) {
		// 		endorseError?.graphQLErrors?.map((err) => alert(err));
		// 	}
		// }
	}

	return (
		<section className="comment">
			<div className="card border-1 rounded-3">
				<div className="card-body">
					{user ? (
						<div className="comment-profile d-flex flex-column align-items-sm-center flex-sm-row">
							<div className="comment-profile-img position-relative">
								<img src={user?.image} alt="" className="position-absolute" />
							</div>
							<div className="comment-profile-txt fw-bold text-muted">
								{user?.firstName} {user?.lastName} || {user?.country} || {user?.city} ||{" "}
								<Link href="/mycamp/profile">
									<i className="fa fa-pen fa-2"></i>
								</Link>
							</div>
						</div>
					) : (
						<div></div>
					)}
					<hr />

					<div className="d-flex align-items-center justify-content-between gap-2 mb-1">
						<small>Why do you endorse? (Optional)</small>
						{/* Voice + AI help: suggests a reason from the petition; the person edits it before endorsing. */}
						<CompactAssist
							mode="comment"
							label="reason"
							value={body}
							onChange={setBody}
							context={{ post: plainText(camp?.title, (camp as any)?.aim, camp?.excerpt, camp?.body), postType: "petition" }}
							profile={{ country: user?.country, city: (user as any)?.city }}
						/>
					</div>
					<ReactMde
						toolbarCommands={[]}
						value={body}
						onChange={(txt) => {
							setBody(txt)
						}}
						maxEditorHeight={50}
					/>
				</div>
			</div>

			<div className="d-flex align-items-center justify-content-between">
				<button className="bg-warning text-white my-3 p-2 rounded-full" onClick={handleSubmit} disabled={loading}>
					{loading ? <Loader content="Processing" /> : "Endorse Peititon"}
				</button>
			</div>
		</section>
	)
}

export default EndorseCampaignComp
