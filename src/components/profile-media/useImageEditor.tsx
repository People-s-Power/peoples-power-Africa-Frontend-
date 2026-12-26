import React, { useCallback, useEffect, useRef, useState } from "react"
import { useRecoilState, useSetRecoilState } from "recoil"
import { toast } from "react-toastify"
import { UserAtom } from "atoms/UserAtom"
import { MyOrgsAtom } from "atoms/ActiveAccountAtom"
import useActiveAccount from "hooks/useActiveAccount"
import ImageAdjustModal from "./ImageAdjustModal"
import { MediaOwner, fileToObjectUrl, isCorsFriendly, removeCover, saveAvatar, saveCover, uploadErrorMessage } from "utils/profileImages"

export type ImageTarget = "avatar" | "cover"

/**
 * After a successful save, put the new picture everywhere it is shown: the signed-in member
 * (UserAtom: header picture, profile menu, feed card, Settings) or the organisation (active-account
 * atom + the member's organisation list), so nothing waits for a reload.
 */
export function useApplySavedImage() {
	const [user, setUser] = useRecoilState(UserAtom)
	const setMyOrgs = useSetRecoilState(MyOrgsAtom)
	const { orgId, updateActiveOrg } = useActiveAccount()
	return useCallback(
		(owner: MediaOwner, patch: { image?: string; coverImage?: string }) => {
			if (owner.kind === "user") {
				const me = String((user as any)?.id || (user as any)?._id || "")
				if (!me || me === owner.id) setUser((u) => ({ ...(u || {}), ...patch } as any))
				return
			}
			if (orgId && orgId === owner.id) updateActiveOrg(patch)
			else setMyOrgs((list) => (list ? list.map((o) => (String(o?._id || o?.id) === owner.id ? { ...o, ...patch } : o)) : list))
		},
		[user, setUser, setMyOrgs, orgId, updateActiveOrg]
	)
}

type Options = {
	owner: MediaOwner | null
	target: ImageTarget
	/** Called with the stored URL ("" after removing a member cover). */
	onSaved?: (url: string) => void
}

const LABEL = { avatar: { user: "profile photo", org: "logo" }, cover: { user: "cover photo", org: "cover photo" } }

/**
 * Pick → Adjust (crop/zoom) → upload → refresh, for a profile picture or a cover photo.
 * Render `input` and `modal` somewhere in the component; call `pick()` from a button.
 */
export function useImageEditor({ owner, target, onSaved }: Options) {
	const inputRef = useRef<HTMLInputElement>(null)
	const [src, setSrc] = useState("")
	const [cors, setCors] = useState(false)
	const [saving, setSaving] = useState(false)
	const [error, setError] = useState("")
	const applySaved = useApplySavedImage()
	const what = LABEL[target][owner?.kind || "user"]

	// Free the picked file's memory when it is no longer shown.
	useEffect(() => {
		return () => {
			if (src.startsWith("blob:")) URL.revokeObjectURL(src)
		}
	}, [src])

	const pick = useCallback(() => {
		setError("")
		if (inputRef.current) inputRef.current.value = "" // same file twice still fires onChange
		inputRef.current?.click()
	}, [])

	const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0]
		if (!file) return
		try {
			setError("")
			setCors(false)
			setSrc(fileToObjectUrl(file))
		} catch (err: any) {
			const m = err?.ppMessage || "This photo can't be used."
			setError(m)
			toast.error(m)
		}
	}

	/** Re-adjust the current picture (only for pictures we may draw: Cloudinary). */
	const adjustExisting = useCallback((current: string) => {
		setError("")
		setCors(!/^(data|blob):/i.test(current))
		setSrc(current)
	}, [])

	const close = useCallback(() => {
		if (saving) return
		setSrc("")
		setError("")
	}, [saving])

	const finish = (url: string, okMsg: string) => {
		if (owner) applySaved(owner, target === "avatar" ? { image: url } : { coverImage: url })
		onSaved?.(url)
		toast.success(okMsg)
	}

	const confirm = async (dataUrl: string) => {
		if (!owner?.id) return
		setSaving(true)
		setError("")
		try {
			const url = target === "avatar" ? await saveAvatar(owner, dataUrl) : await saveCover(owner, dataUrl)
			if (!url) throw Object.assign(new Error("empty"), { ppMessage: `The ${what} was not saved. Please try again.` })
			setSrc("")
			finish(url, target === "avatar" ? (owner.kind === "org" ? "Logo updated" : "Profile photo updated") : "Cover photo updated")
		} catch (e: any) {
			console.error(e)
			const m = uploadErrorMessage(e, what)
			setError(m) // shown inside the Adjust window (and next to the button), so no toast on top
		} finally {
			setSaving(false)
		}
	}

	const remove = async (): Promise<boolean> => {
		if (!owner?.id || target !== "cover") return false
		setSaving(true)
		setError("")
		try {
			const url = await removeCover(owner)
			finish(url, "Cover photo removed")
			return true
		} catch (e: any) {
			console.error(e)
			const m = uploadErrorMessage(e, what)
			setError(m)
			toast.error(m)
			return false
		} finally {
			setSaving(false)
		}
	}

	const input = <input ref={inputRef} type="file" accept="image/*" onChange={onFile} hidden style={{ display: "none" }} aria-hidden="true" tabIndex={-1} />

	const modal = (
		<ImageAdjustModal
			open={!!src}
			src={src}
			cors={cors}
			aspect={target === "cover" ? 3 : 1}
			round={target === "avatar"}
			title={target === "cover" ? "Adjust cover photo" : owner?.kind === "org" ? "Adjust logo" : "Adjust profile photo"}
			confirmLabel={target === "cover" ? "Save cover" : owner?.kind === "org" ? "Save logo" : "Save photo"}
			outW={target === "cover" ? 1500 : 600}
			outH={target === "cover" ? 500 : 600}
			saving={saving}
			error={error}
			onCancel={close}
			onConfirm={confirm}
		/>
	)

	return { pick, adjustExisting, remove, saving, error, setError, input, modal, canAdjust: isCorsFriendly }
}

export default useImageEditor
