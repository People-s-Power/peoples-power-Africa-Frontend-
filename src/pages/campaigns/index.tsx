import { apollo } from "apollo";
import { GET_ACTIVE_PETITION, GET_PETITION } from "apollo/queries/petitionQuery";
import CampaignCard from "components/home/CampCard";
import FrontLayout from "layout/FrontLayout";
import { NextPage } from "next";
import React, { useState, useEffect } from "react";
import styled from "styled-components";
import { ICampaign } from "types/Applicant.types";
import Link from "next/link";
import { useRouter } from 'next/router'
import CampaignSlider from "../../components/camp-slider/Slider"
// import { ApolloProvider } from "@apollo/client";
import { useQuery } from "@apollo/client";
import { dedupePetitions } from "utils/dedupe";
import SEO from "components/SEO";
import jscookie from "js-cookie";
import { TOKEN_NAME } from "utils/constants";


const CampaignPage: () => JSX.Element = () => {
	const [campaigns, setCamp] = useState<ICampaign[]>([])
	const [searchTerm, setSearchTerm] = useState("");
	const [queryCampaigns, setQueryCampaigns] = useState<ICampaign[]>([]);
	// Campaign lists are only shown to signed-in members (from their country and people they follow).
	const [signedIn, setSignedIn] = useState(true);
	useEffect(() => {
		const t = jscookie.get(TOKEN_NAME);
		setSignedIn(!!t && t !== "undefined" && t !== "null");
	}, []);

	useQuery(GET_PETITION, {
		client: apollo,
		onCompleted: (data) => {
			console.log(data)
			const unique = dedupePetitions<ICampaign>(data?.getPetitions)
			setCamp(unique)
			setQueryCampaigns(unique)
		},
		onError: (err) => console.log(err),
	});

	useEffect(() => {
		setQueryCampaigns(campaigns)
	}, [])

	const categories = [
		{
			title: 'All',
			cate: 'All'
		},
		{
			title: 'Human Rights',
			cate: 'Human Right awareness'
		},
		{
			title: 'Social policy',
			cate: 'Social policy'
		},
		{
			title: 'Criminal',
			cate: 'Criminal Justice'
		},
		{
			title: 'Environment',
			cate: 'Environment'
		},
		{
			title: 'Development',
			cate: 'Development'
		},
		{
			title: 'Health',
			cate: 'Health'
		},
		// {
		// 	title: 'Human Right P',
		// 	cate: 'Human Right Preceeding'
		// },
		{
			title: 'Politics',
			cate: 'Politics'
		},
		{
			title: 'Disability',
			cate: 'Disability'
		},
		{
			title: 'Equality',
			cate: 'Equality'
		},
		{
			title: 'Others',
			cate: 'Others'
		}
	]
	const router = useRouter()
	const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
		e.preventDefault()
		router.push('/startcamp')
	}
	const changeCategory = (event: React.MouseEvent<HTMLDivElement>): void => {
		const item: any = event.currentTarget
		const text = item?.lastChild?.innerText
		if (text === 'All') {
			setQueryCampaigns(campaigns)
			return
		}
		const results = campaigns.filter(itemCamp => itemCamp.category === text)
		setQueryCampaigns(results)
	}
	return (
				<FrontLayout showFooter={false}>

			<Wrapper>
				<SEO title="Petitions" description="Browse petitions on People Power and endorse the ones you'd like to support." path="/campaigns" />
				<div className="explore py-5 animate__animated animate__fadeIn">
					<div className="container">
						<h1 className="ex-title mb-3 fw-bold fs-3">Explore Campaign</h1>
						<p className="">
							Browse petitions and endorse the ones you&apos;d like to support.
						</p>
						<div className="ex-bar d-flex">
							<div className="ex-input d-flex mb-3">
								<div className="_ex-input">
									<input
										type="search"
										className="form-control rounded-pill"
										placeholder="Search"
										onChange={(event) => {
											setSearchTerm(event.target.value);
										}}
									/>
									<div className="flex sm:hidden">
										{categories.map((item, index) => {
											return <div onClick={changeCategory} className="p-2 m-2 rounded-lg  cursor-pointer text-sm" key={index}>{item.title} <span className="hidden">{item.cate}</span></div>
										})}
									</div>
								</div>
							</div>
							<div>
								<select name="options" id="" className="lg:ml-4 rounded-md border-gray-200">
									<option value="">All</option>
									<option value="">Images</option>
									<option value="">Videos</option>
								</select>
							</div>
						</div>
						{/* <CampaignSlider /> */}
						{!signedIn && (
							<p className="text-center text-sm text-gray-600 my-4">
								<Link href="/login?mode=login"><a className="text-warning font-semibold underline">Log in</a></Link> to see campaigns from your country and from people you follow.
							</p>
						)}
						<div className="flex justify-between flex-wrap">
							{(queryCampaigns || [])
								.filter((camp) =>
									camp.title
										?.toLocaleLowerCase()
										.includes(searchTerm.toLocaleLowerCase()),
								)
								.map((campaign, i) => (
									<CampaignCard key={(campaign as any)?._id || campaign?.slug || i} camp={campaign} />
								))}
						</div>

						<div
							className='px-20 lg:w-1/2 text-center py-3 rounded-xl mt-5 text-black m-auto bg-gray-200 cursor-pointer'
						>
							Do you think you have a social concern? <br />
							Start writing your own Campaign...  <span>&#x270E;</span>

						</div>
					</div>
				</div>
			</Wrapper>
		</FrontLayout>
	);
};

export default CampaignPage;

const Wrapper = styled.div`
	.campaign-list {
	}
`;
