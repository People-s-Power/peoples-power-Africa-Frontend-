import axios from "axios"

/**
 * Profile pictures and cover photos for members and organisations (People Power).
 *
 * Why this file exists: the API's JSON body limit is 5 MB and images travel as base64 data URLs
 * (base64 adds a third), so an unresized phone photo (3.5 MB+) was refused with 413
 * "request entity too large" and the page only said "Could not upload the photo" (or nothing).
 * Every picture is now cropped/resized in the browser first (cropImage), so uploads stay
 * around 100–500 KB.
 *
 * Routes (CRM API, REST under /api/v5, Authorization: Bearer <token> from axios defaults):
 *   member photo      POST /user/upload                    { image }        -> "<url>"
 *   member cover      POST /user/cover-image-upload        { image, id }    -> user document
 *   member cover off  PUT  /user/update                    { coverImage: "" } -> user id
 *   org logo          POST /organization/uploadimg/:orgId  { image }        -> organisation document
 *   org cover         POST /organization/upload-cover/:orgId { image }      -> organisation document
 *   org cover off     POST /organization/upload-cover/:orgId { image: DEFAULT_ORG_COVER }
 *                     (the API has no field to clear an organisation cover, and it already shows this
 *                      standard cover for organisations without one, so "remove" = back to the standard cover)
 */

export type MediaOwner = { kind: "user" | "org"; id: string }

/** Standard organisation cover the API substitutes when an organisation has none. */
export const DEFAULT_ORG_COVER = "https://res.cloudinary.com/peoples-power-technology/image/upload/v1758627165/dfvskg948magn5hvzvz5.jpg"
export const DEFAULT_AVATAR = "/images/user.png"
export const DEFAULT_ORG_LOGO = "/images/logo.svg"

/** Keep a data URL comfortably under the API's 5 MB body limit. */
export const MAX_UPLOAD_CHARS = 3_800_000

/** A value that can actually be shown in <img> (old records hold placeholders such as "Upload Image"). */
export const isUsableImage = (src?: string | null): boolean => {
	const s = String(src || "").trim()
	return /^https?:\/\//i.test(s) || /^data:image\//i.test(s) || /^blob:/i.test(s) || (s.startsWith("/") && !s.startsWith("//"))
}

export const avatarSrc = (src?: string | null, kind: "user" | "org" = "user") =>
	isUsableImage(src) ? String(src).trim() : kind === "org" ? DEFAULT_ORG_LOGO : DEFAULT_AVATAR

/** Cloudinary serves `Access-Control-Allow-Origin: *`, so its images can be drawn into a canvas (Adjust). */
export const isCorsFriendly = (src?: string | null) => /^https:\/\/res\.cloudinary\.com\//i.test(String(src || "")) || /^(data|blob):/i.test(String(src || ""))

/** Human message for a failed upload/save: the real reason instead of axios's "status code 4xx". */
export const uploadErrorMessage = (e: any, what = "photo"): string => {
	const status = e?.response?.status
	const data = e?.response?.data
	const gqlMsg = data?.errors?.[0]?.message
	const msg = gqlMsg || (Array.isArray(data?.message) ? data.message.join(", ") : data?.message) || ""
	if (status === 413 || /too large/i.test(msg)) return `That ${what} is too big to upload. Please choose a smaller one.`
	if (status === 401) return "Your session has ended. Please log in again and retry."
	if (status === 403 || /not allowed/i.test(msg)) return `You don't have permission to change this ${what}.`
	if (!e?.response && (e?.message === "Network Error" || e?.code === "ERR_NETWORK")) return "No connection to People Power. Check your internet and try again."
	if (e?.code === "ECONNABORTED") return "The upload took too long. Check your connection and try again."
	if (e?.ppMessage) return e.ppMessage
	if (msg && !/internal server error/i.test(msg)) return `Could not save the ${what}: ${msg}`
	return `Could not save the ${what}. Please try again.`
}

const fail = (ppMessage: string) => Object.assign(new Error(ppMessage), { ppMessage })

/** Loads an image for drawing. Remote images need CORS (Cloudinary has it). */
export const loadImage = (src: string, cors = false): Promise<HTMLImageElement> =>
	new Promise((resolve, reject) => {
		const img = new Image()
		if (cors) img.crossOrigin = "anonymous"
		img.decoding = "async"
		img.onload = () => resolve(img)
		img.onerror = () =>
			reject(fail(cors ? "This picture can't be adjusted here. Choose a new photo instead." : "This photo can't be opened. Please choose a JPG or PNG picture."))
		img.src = src
	})

/** Object URL for a picked file, after basic checks. */
export const fileToObjectUrl = (file?: File | null): string => {
	if (!file) throw fail("No photo was chosen.")
	if (file.type && !/^image\//i.test(file.type)) throw fail("Please choose a picture (JPG or PNG).")
	if (file.size > 40 * 1024 * 1024) throw fail("That photo is over 40 MB. Please choose a smaller one.")
	return URL.createObjectURL(file)
}

export type CropBox = { sx: number; sy: number; sw: number; sh: number }

/**
 * Draws the chosen part of the picture onto a canvas of at most outW x outH and returns a JPEG
 * data URL small enough for the API (quality steps down if needed).
 */
export const cropImage = (img: HTMLImageElement, box: CropBox, outW: number, outH: number): string => {
	const scale = Math.min(1, outW / box.sw, outH / box.sh) // never upscale a small picture
	const w = Math.max(1, Math.round(box.sw * scale))
	const h = Math.max(1, Math.round(box.sh * scale))
	const canvas = document.createElement("canvas")
	canvas.width = w
	canvas.height = h
	const ctx = canvas.getContext("2d")
	if (!ctx) throw fail("Your browser couldn't prepare the photo. Please try another browser.")
	ctx.fillStyle = "#ffffff" // transparent PNGs become white, not black, as JPEG
	ctx.fillRect(0, 0, w, h)
	ctx.imageSmoothingQuality = "high"
	ctx.drawImage(img, box.sx, box.sy, box.sw, box.sh, 0, 0, w, h)
	let out = ""
	for (const q of [0.86, 0.75, 0.62, 0.5]) {
		try {
			out = canvas.toDataURL("image/jpeg", q)
		} catch (e) {
			throw fail("This picture can't be adjusted here. Choose a new photo instead.")
		}
		if (out.length < MAX_UPLOAD_CHARS) return out
	}
	throw fail("That photo is too big to upload. Please choose a smaller one.")
}

/** Whole picture, longest side at most maxSide px, as a small JPEG data URL (for flows without the Adjust step). */
export async function shrinkImageFile(file: File, maxSide = 1200): Promise<string> {
	const url = fileToObjectUrl(file)
	try {
		const img = await loadImage(url)
		const iw = img.naturalWidth || 1
		const ih = img.naturalHeight || 1
		const k = Math.min(1, maxSide / Math.max(iw, ih))
		return cropImage(img, { sx: 0, sy: 0, sw: iw, sh: ih }, Math.round(iw * k), Math.round(ih * k))
	} finally {
		URL.revokeObjectURL(url)
	}
}

const imageOf = (data: any): string => (typeof data === "string" ? data : data?.image || data?.user?.image || "")
const coverOf = (data: any): string => (typeof data === "string" ? data : data?.coverImage || data?.user?.coverImage || "")

/** Saves a new profile picture / organisation logo. Returns the stored URL. */
export async function saveAvatar(owner: MediaOwner, dataUrl: string): Promise<string> {
	if (owner.kind === "org") {
		const { data } = await axios.post(`/organization/uploadimg/${owner.id}`, { image: dataUrl })
		return imageOf(data)
	}
	const { data } = await axios.post("/user/upload", { image: dataUrl })
	return imageOf(data)
}

/** Saves a new cover photo. Returns the stored URL. */
export async function saveCover(owner: MediaOwner, dataUrl: string): Promise<string> {
	if (owner.kind === "org") {
		const { data } = await axios.post(`/organization/upload-cover/${owner.id}`, { image: dataUrl })
		return coverOf(data)
	}
	const { data } = await axios.post("/user/cover-image-upload", { image: dataUrl, id: owner.id })
	return coverOf(data)
}

/** Removes the cover. Members: cleared (""). Organisations: back to the standard cover. Returns the new value. */
export async function removeCover(owner: MediaOwner): Promise<string> {
	if (owner.kind === "org") {
		const { data } = await axios.post(`/organization/upload-cover/${owner.id}`, { image: DEFAULT_ORG_COVER })
		return coverOf(data) || DEFAULT_ORG_COVER
	}
	await axios.put("/user/update", { coverImage: "" })
	return ""
}

