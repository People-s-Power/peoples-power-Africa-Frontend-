/* eslint-disable @typescript-eslint/no-var-requires */
require("dotenv").config();
const axios = require("axios");

const SERVER_URL = process.env.SERVER_URL;

const meta = async () => {
    try {
        // const { data } = await axios.get(STRAPI_URL + "/meta");

        // return data;
    } catch (error) {
        console.log(error);
    }
};
meta();

const config = () => {
    return {
        // SWC minifier (as on experthubllc.com): the organisation workspace pulls in packages that
        // ship modern syntax (class static blocks) which the old Terser minifier cannot parse.
        swcMinify: true,
        // The organisation workspace makes /mycamp heavier; give page-data collection more time.
        staticPageGenerationTimeout: 300,
        env: {
            SERVER_URL,
            BASE_URL: process.env.BASE_URL,
            NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
            NEXT_PUBLIC_FX_EXCHANGE_API_KEY: process.env.NEXT_PUBLIC_FX_EXCHANGE_API_KEY,
            NEXT_PUBLIC_FX_ACCESS_KEY: process.env.NEXT_PUBLIC_FX_ACCESS_KEY,
        },
        // The installed app starts at /feeds?source=app: /app decides between the timeline and log in.
        async redirects() {
            return [{ source: "/feeds", has: [{ type: "query", key: "source", value: "app" }], destination: "/app", permanent: false }];
        },
        eslint: {
            ignoreDuringBuilds: true,
        },
        publicRuntimeConfig: {
            // Will be available on both server and client
            NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
            NEXT_PUBLIC_FX_EXCHANGE_API_KEY: process.env.NEXT_PUBLIC_FX_EXCHANGE_API_KEY,
            NEXT_PUBLIC_FX_ACCESS_KEY: process.env.NEXT_PUBLIC_FX_ACCESS_KEY,
            META: meta(),
        },
    };
};

module.exports = config();