import Document, {
	DocumentContext,
	Html,
	Main,
	Head,
	NextScript,
} from "next/document";

import React from "react";
import { ServerStyleSheet } from "styled-components";

export default class MyDocument extends Document {
	// eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
	static async getInitialProps(ctx: DocumentContext) {
		const sheet = new ServerStyleSheet();
		const originalRenderPage = ctx.renderPage;

		try {
			ctx.renderPage = () =>
				originalRenderPage({
					enhanceApp: (App) => (props: any) =>
						sheet.collectStyles(<App {...props} />),
				});

			const initialProps = await Document.getInitialProps(ctx);
			return {
				...initialProps,
				styles: (
					<>
						{initialProps.styles}
						{sheet.getStyleElement()}
					</>
				),
			};
		} finally {
			sheet.seal();
		}
	}

	render(): JSX.Element {
		return (
			<Html lang="en">
				<Head>
					{/* The installed app never opens on the public landing page: timeline or log in (see pages/app.tsx). */}
					<script
						dangerouslySetInnerHTML={{
							__html: `try{if(location.pathname==="/"&&(navigator.standalone===true||matchMedia("(display-mode: standalone)").matches))location.replace("/app")}catch(e){}`,
						}}
					/>
					<link rel="stylesheet" href="/nprogress.css" />
					<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
					<link rel="icon" href="/favicon.ico" sizes="any" />
					<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
					<meta name="theme-color" content="#0B6E4F" />
					{/* People Power app (installable, with its own notifications) */}
					<link rel="manifest" href="/manifest.webmanifest" />
					<meta name="mobile-web-app-capable" content="yes" />
					<meta name="apple-mobile-web-app-capable" content="yes" />
					<meta name="apple-mobile-web-app-title" content="People Power" />
					<meta name="apple-mobile-web-app-status-bar-style" content="default" />
					<script src="/pp-app.js" data-api="https://people-powapi-v5-5ifxz.ondigitalocean.app/api/v5" defer />
				</Head>
				<body>
					<Main />
					<NextScript />
				</body>
			</Html>
		);
	}
}
