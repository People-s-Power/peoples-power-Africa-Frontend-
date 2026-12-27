import React from 'react';
import { MsalProvider as MsalReactProvider } from '@azure/msal-react';
import { PublicClientApplication } from '@azure/msal-browser';
import msalConfig from './msalConfig';

// Ported from experthubllc.com, where it wraps the whole app in _app. People Power only
// needs it around the online-meeting picker (Content Calendar -> Create Event), so the
// instance is created lazily in the browser, with the redirect URI of the current site.
let msalInstance = null;
function getMsalInstance() {
  if (!msalInstance) {
    const redirectUri =
      process.env.NEXT_PUBLIC_MSAL_REDIRECT_URI ||
      (typeof window !== 'undefined' ? `${window.location.origin}/` : msalConfig.auth.redirectUri);
    msalInstance = new PublicClientApplication({
      ...msalConfig,
      auth: { ...msalConfig.auth, redirectUri },
    });
  }
  return msalInstance;
}

const MsalProvider = ({ children }) => {
  if (typeof window === 'undefined') return <>{children}</>;
  return <MsalReactProvider instance={getMsalInstance()}>{children}</MsalReactProvider>;
};

export default MsalProvider;
