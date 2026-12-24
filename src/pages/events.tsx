import React, { useState } from 'react';
import FrontLayout from "layout/FrontLayout";
import EventCard from 'components/EventCard';
import { GET_EVENTS } from "apollo/queries/eventQuery";
import SEO from "components/SEO";

import { apollo } from "apollo";
import { useQuery } from "@apollo/client";

const EventsPage = (): JSX.Element => {
    const [events, setEvents] = useState<any[]>([])
    const [failed, setFailed] = useState(false)
    const [tab, setTab] = useState<'top' | 'recent'>('top')
    const { loading } = useQuery(GET_EVENTS, {
        client: apollo,
        onCompleted: (data) => {
            // Guard against a null/missing list and null entries from the API.
            const list = Array.isArray(data?.events) ? data.events.filter(Boolean) : []
            setEvents(list)
        },
        onError: (err) => {
            console.log(err)
            setFailed(true)
        },
    });

    return (
        <FrontLayout showFooter={false}>
            <>
                <SEO title="Events" description="Discover community events and campaigns on People Power." path="/events" />
                <div className="lg:mx-20 sm:mx-6">
                    <div className="flex sm:flex-wrap">
                        <div className='text-lg my-auto'>Discover Events</div>
                        <div className='mx-6'>
                            <input type="date" placeholder='Date' aria-label="Filter by date" className='rounded-md' />
                        </div>
                        <div className="flex my-auto justify-between lg:w-32 sm:mt-3 sm:w-1/2">
                            <div onClick={() => setTab('top')} className={tab === 'top' ? 'border-b-2 cursor-pointer border-warning' : 'cursor-pointer'}>Top</div>
                            <div onClick={() => setTab('recent')} className={tab === 'recent' ? 'border-b-2 cursor-pointer border-warning' : 'cursor-pointer'}>Recent</div>
                        </div>
                    </div>
                    <div className='my-8 flex flex-wrap justify-between p-4'>
                        {loading ? <p className="w-full text-center text-base text-gray-600">Loading events…</p> : null}
                        {!loading && failed ? (
                            <p className="w-full text-center text-base text-gray-600">We couldn&apos;t load events right now. Please try again later.</p>
                        ) : null}
                        {!loading && !failed && events.length === 0 ? (
                            <p className="w-full text-center text-base text-gray-600">There are no events yet.</p>
                        ) : null}
                        {[...events].sort((a: any, b: any) => tab === 'top'
                            ? (b?.interested?.length || 0) - (a?.interested?.length || 0) || new Date(b?.createdAt).getTime() - new Date(a?.createdAt).getTime()
                            : new Date(b?.createdAt).getTime() - new Date(a?.createdAt).getTime()
                        ).map((event, index) => (
                            <EventCard event={event} key={event?._id || index} />
                        ))}
                    </div>
                </div>
            </>
        </FrontLayout>
    );
};

export default EventsPage;
