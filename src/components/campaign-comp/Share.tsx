import ShareModal from 'components/modals/ShareModal';
import React, { useState } from 'react';
import {
  FacebookShareButton,
  TwitterShareButton,
  WhatsappShareButton,
} from "react-share";
import { useActingProfile } from "hooks/use-acting-profile";
import { countExternalShare, ShareNetwork, shareUrlOf } from "utils/interactions";


export const CampaignShareMenuList = ({
  camp,
  children,
  onTimelineShare,
  onExternalShare,
  orgs: _orgs,
  ...props
}: {
  camp: any;
  children: React.ReactChild;
  /** After the item was shared on the timeline. */
  onTimelineShare?: () => void;
  /** With the new total, when the server counted a Facebook, X or WhatsApp share. */
  onExternalShare?: (shares: number) => void;
  /** No longer needed: the share box loads the member's organisations itself. */
  orgs?: any;
}): JSX.Element => {
  const [open, setOpen] = useState(false)
  const { actor } = useActingProfile()
  const url = shareUrlOf(camp)

  // Returns nothing on purpose: react-share waits for a promise before it opens the
  // share window, and browsers then block that window as a pop-up.
  const count = (network: ShareNetwork) => () => {
    void countExternalShare(camp, network, actor).then((shares) => {
      if (shares !== null) onExternalShare?.(shares)
    })
  }

  return (
    <div className="dropdown d-flex align-items-center">
      <span className="d-inline-flex align-items-center" data-bs-toggle="dropdown" {...props}>
        {children}
      </span>
      <ul className="dropdown-menu m-0 ">
        <li className="dropdown-menu-item mb-2 ">
          <button className="btn py-0 d-flex justify-start" onClick={() => setOpen(!open)}>
            <img src="/images/logo.svg" className='w-6 h-6 me-2' alt="" />
            <span>Timeline</span>
          </button>
        </li>
        <li className="dropdown-menu-item mb-2 ">
          <FacebookShareButton url={url} beforeOnClick={count("facebook")}>
            <span className="btn py-0 ">
              <i className="fab fa-facebook-f text-facebook me-2"></i>
              Facebook
            </span>
          </FacebookShareButton>
        </li>
        <li className="dropdown-menu-item mb-2 ">
          <TwitterShareButton url={url} beforeOnClick={count("twitter")}>
            <span className="btn py-0 ">
              <i className="fab fa-twitter text-twitter me-2"></i> Twitter
            </span>
          </TwitterShareButton>
        </li>
        <li className="dropdown-menu-item mb-2 ">
          <WhatsappShareButton url={url} beforeOnClick={count("whatsapp")}>
            <span className="btn py-0 ">
              <i className="fab fa-whatsapp text-whatsapp me-2 "></i>
              Whatsapp
            </span>
          </WhatsappShareButton>
        </li>

      </ul>
      <ShareModal open={open} handelClick={() => setOpen(!open)} single={camp} onShared={onTimelineShare} />
    </div>
  );
};
