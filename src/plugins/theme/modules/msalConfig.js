



export const config = {
  appId: '65875f4c-eb67-4127-a870-ba4e468d366f',
  // Prefer an explicit env override; otherwise use the current site origin in the browser.
  // The Azure app (appId below) must list https://peoplespower.live/ (and www) as SPA redirect URIs.
  // This prevents production auth flows from redirecting to localhost.
  redirectUri:
    process.env.NEXT_PUBLIC_MSAL_REDIRECT_URI ||
    (typeof window !== "undefined" && window.location?.origin ? `${window.location.origin}/` : "https://peoplespower.live/"),
  // scopes: ['openid', 'profile', 'user.read', 'email'],
  scopes: ['https://graph.microsoft.com/.default'],
  authority: 'https://login.microsoftonline.com/common',
};  

const msalConfig = {
  auth: {
    clientId: config.appId,
    redirectUri: config.redirectUri,
    authority: config.authority,
  },
  cache: {
    cacheLocation: "sessionStorage",
    storeAuthStateInCookie: true,
    // storeAuthStateInCookie: isIE(),
  },
};


export default msalConfig;
