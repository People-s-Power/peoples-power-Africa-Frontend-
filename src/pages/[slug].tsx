import React, { useState, useEffect, Fragment } from 'react';
import FrontLayout from 'layout/FrontLayout';
import AdvertsComp from 'components/AdvertsCard';
import EventsCard from 'components/EventsCard';
import PetitionComp from 'components/PetitionCard';
import VictoryCard from 'components/VictoryCard';
import CampComp from 'components/CampComp';
import Updates from 'components/updates';
import axios from 'axios';
import { BASEURL, SERVER_URL } from 'utils/constants';
import { ADVERT } from 'apollo/queries/advertsQuery';
import { VICTORY } from 'apollo/queries/victories';
import { GET_POST } from 'apollo/queries/postQuery';
import { EVENT } from 'apollo/queries/eventQuery';
import { print } from "graphql"
import { UPDATES } from 'apollo/queries/generalQuery';
import { SINGLE_PETITION_ID } from 'apollo/queries/petitionQuery';
import { GetServerSideProps } from 'next';
import Head from "next/head"

/** The pages a shared link can open: /Post?page=<id>, /Event?page=<id> and so on. */
const KINDS = {
  Advert: { query: ADVERT, variable: "advertId", field: "advert" },
  Event: { query: EVENT, variable: "eventId", field: "event" },
  Petition: { query: SINGLE_PETITION_ID, variable: "id", field: "getPetitionByID" },
  Post: { query: GET_POST, variable: "id", field: "getPost" },
  Update: { query: UPDATES, variable: "id", field: "getUpdate" },
  Victory: { query: VICTORY, variable: "id", field: "victory" },
}

type Kind = keyof typeof KINDS

// "Cannot read properties of null" is how older servers answer an unknown event or advert.
const MISSING = /not found|cannot read propert|cast to objectid/i

/** The item, or null when it does not exist. Throws when the API can't answer. */
const loadItem = async (kind: Kind, id: string) => {
  const { query, variable, field } = KINDS[kind]
  const { data } = await axios.post(SERVER_URL + "/graphql", { query: print(query), variables: { [variable]: id } })
  const item = data?.data?.[field]
  if (item) return item
  const message = data?.errors?.[0]?.message
  if (message && !MISSING.test(message)) throw new Error(message)
  return null
}

interface IProps {
  kind: Kind;
  id: string;
  /** Null when the API could not be reached: the page then loads the item in the browser. */
  repo: any;
}

export const getServerSideProps: GetServerSideProps<IProps> = async (ctx) => {
  const kind = String(ctx.params?.slug || "") as Kind
  const id = String(ctx.query?.page || "")
  if (!Object.prototype.hasOwnProperty.call(KINDS, kind) || !/^[a-f0-9]{24}$/i.test(id)) return { notFound: true }

  try {
    const repo = await loadItem(kind, id)
    return repo ? { props: { kind, id, repo } } : { notFound: true }
  } catch (error: any) {
    console.log(`${kind} ${id}: ${error?.message}`)
    return { props: { kind, id, repo: null } }
  }
}

const Single = ({ kind, id, repo }: IProps) => {
  // Cards are drawn in the browser only: their dates and menus depend on it.
  const [single, setData] = useState<any>(null)
  const [message, setMessage] = useState("")

  const load = async () => {
    setMessage("")
    try {
      const item = await loadItem(kind, id)
      setData(item)
      if (!item) setMessage("This item is no longer available.")
    } catch (e) {
      setMessage("We couldn't load this. Please check your connection.")
    }
  }

  useEffect(() => {
    if (repo) {
      setMessage("")
      setData(repo)
    } else {
      setData(null)
      load()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, id, repo])

  const title = `${kind} || ${String(repo?.title || repo?.name || repo?.caption || repo?.body || "").slice(0, 120)}`
  const description = String(repo?.body || repo?.description || repo?.message || "").slice(0, 300)
  const image = repo?.asset?.[0]?.url

  return (
    <Fragment>
      <Head>
        {repo ? (
          <>
            <title key="title">{title}</title>
            <meta key="og:type" property="og:type" content="website" />
            <meta key="og:title" property="og:title" content={title} />
            <meta key="og:description" property="og:description" content={description} />
            {image ? <meta key="og:image" property="og:image" content={image} /> : null}
            <meta key="og:url" property="og:url" content={`${BASEURL}/${kind}?page=${id}`} />
            <meta key="twitter:title" name="twitter:title" content={title} />
            <meta key="twitter:description" name="twitter:description" content={description} />
            {image ? <meta key="twitter:image" name="twitter:image" content={image} /> : null}
          </>
        ) : null}
      </Head>
      <FrontLayout showFooter={false}>
        <div className='lg:w-1/2 sm:p-6 mx-auto'>
          {message ? (
            <div className="p-10 text-center text-sm text-gray-600">
              <p>{message}</p>
              <button onClick={load} className="mt-4 rounded-full bg-warning px-6 py-2 text-white">Try again</button>
            </div>
          ) : null}
          {single ? (() => {
            switch (kind) {
              case "Advert":
                return <AdvertsComp key={id} advert={single} />
              case "Event":
                return <EventsCard key={id} event={single} />
              case "Petition":
                return <PetitionComp key={id} petition={single} />
              case "Victory":
                return <VictoryCard key={id} post={single} />
              case "Post":
                return <CampComp key={id} post={single} />
              case "Update":
                return <Updates key={id} updates={single} />
            }
          })() : null}
        </div>
      </FrontLayout>
    </Fragment>
  );
};

export default Single;
