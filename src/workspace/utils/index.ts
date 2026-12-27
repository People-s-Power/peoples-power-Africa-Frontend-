import { v4 } from "public-ip"
import { Facebook, Instagram, Twitter, Linkedin, Music, Youtube } from "lucide-react"
import { GoogleBusinessIcon, TikTokIcon } from "@/components/icon/platforms"

export const SERVER_URL = "https://api.experthub.social/"
export const truncateWord = (word: string, length = 20): string => {
	const newWord = word?.split(" ").splice(0, length).join(" ")
	return newWord
}

export const getIP = async (): Promise<string | null> => {
	try {
		const ip = await v4()

		return ip
	} catch (error) {
		console.log(error)
		return null
	}
}

export const GTMPageView = (url: string) => {
	interface PageEventProps {
		event: string
		page: string
	}

	const pageEvent: PageEventProps = {
		event: "pageview",
		page: url,
	}
	//@ts-ignore
	window && window.dataLayer && window.dataLayer.push(pageEvent)
	return pageEvent
}

// export const SOCIALS = [
// 	{ name: "Facebook", key: "facebook", color: "#1877F2", logo: "/icons/facebook.png", Icon: Facebook },
// 	{ name: "Instagram", key: "instagram", color: "#E4405F", logo: "/icons/instagram.avif", Icon: Instagram },
// 	{ name: "Twitter / X", key: "twitter", color: "#000000", logo: "/icons/x.png" , Icon: Twitter },
// 	{ name: "LinkedIn", key: "linkedin", color: "#0A66C2", logo: "/icons/linkedin.jpeg", Icon: Linkedin ,},
// 	{ name: "TikTok", key: "tiktok", color: "#010101", logo: "/icons/tiktok.png", Icon: Music },
// ]

export const SOCIALS = [
	{
		name: "Twitter / X",
		key: "twitter",
		color: "#000000",
		Icon: Twitter,
		logo: "/icons/x.png",
		supportsText: true,
		supportsImage: true,
		supportsVideo: true,
		showMultiple: false,
	},
	{
		name: "Facebook",
		key: "facebook",
		color: "#1877F2",
		Icon: Facebook,
		logo: "/icons/facebook.png",
		supportsText: true,
		supportsImage: true,
		supportsVideo: true,
		showMultiple: true, // Multiple pages
	},
	{
		name: "Instagram",
		key: "instagram",
		color: "#E1306C",
		Icon: Instagram,
		logo: "/icons/instagram.avif",
		supportsText: false, // IG requires media (image or video)
		supportsImage: true,
		supportsVideo: true, // Reels
		showMultiple: true, // Multiple IG business accounts
	},
	{
		name: "LinkedIn",
		key: "linkedin",
		color: "#0A66C2",
		Icon: Linkedin,
		logo: "/icons/linkedin.jpeg",
		supportsText: true,
		supportsImage: true,
		supportsVideo: false,
		showMultiple: true, // Personal + business pages
	},
	{
		name: "TikTok",
		key: "tiktok",
		color: "#FF0050",
		Icon: TikTokIcon,
		logo: "/icons/tiktok.png",
		supportsText: false, // video-only
		supportsImage: false, // video-only (no image→video conversion)
		supportsVideo: true,
		showMultiple: false,
	},
	{
		name: "YouTube",
		key: "youtube",
		color: "#FF0000",
		Icon: Youtube,
		logo: "/icons/youtube.webp",
		supportsText: false, // video-only
		supportsImage: false, // video-only (no image→video conversion)
		supportsVideo: true,
		showMultiple: false,
	},
	{
		name: "Google Business",
		key: "google-business",
		color: "#4285F4",
		Icon: GoogleBusinessIcon,
		logo: "/icons/google-business.png",
		supportsText: true,
		supportsImage: true,
		supportsVideo: false,
		showMultiple: true, // Multiple business locations
	},
]
