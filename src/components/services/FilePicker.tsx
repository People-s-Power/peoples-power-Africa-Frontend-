/**
 * Attachment picker for service requests: up to 3 files, PDF/JPG/PNG/WEBP/DOCX, each <= 3 MB (contract).
 * Files stay in the browser until the request is created; the page then uploads them one per call so each
 * JSON body stays under the API's 5 MB limit.
 */
import { Paperclip } from "lucide-react"
import React, { useRef, useState } from "react"
import { ACCEPT_FILES, fileProblem, MAX_FILES } from "utils/ppServices"

export const kb = (n: number): string => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

const FilePicker = ({ files, onChange, disabled }: { files: File[]; onChange: (f: File[]) => void; disabled?: boolean }): JSX.Element => {
	const ref = useRef<HTMLInputElement>(null)
	const [err, setErr] = useState("")
	const add = (list: FileList | null) => {
		if (!list) return
		const next = [...files]
		const problems: string[] = []
		Array.from(list).forEach((f) => {
			const p = fileProblem(f)
			if (p) problems.push(p)
			else if (next.length >= MAX_FILES) problems.push(`You can add up to ${MAX_FILES} files.`)
			else if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f)
		})
		setErr(Array.from(new Set(problems)).join(" "))
		onChange(next)
		if (ref.current) ref.current.value = ""
	}
	return (
		<div className="field">
			<span className="lbl">
				Documents <span className="opt">(optional, up to {MAX_FILES})</span>
			</span>
			<p className="help">Photos, letters you received, receipts. PDF, JPG, PNG, WEBP or DOCX, up to 3 MB each. Only our team can see them.</p>
			{files.length > 0 && (
				<ul className="files">
					{files.map((f, i) => (
						<li className="file" key={f.name + i}>
							<Paperclip size={16} aria-hidden="true" style={{ color: "#0B6E4F", flex: "none" }} />
							<span className="fn">{f.name}</span>
							<span className="fs">{kb(f.size)}</span>
							<button type="button" disabled={disabled} onClick={() => onChange(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>
								Remove
							</button>
						</li>
					))}
				</ul>
			)}
			{files.length < MAX_FILES && (
				<div>
					<input ref={ref} type="file" accept={ACCEPT_FILES} multiple hidden onChange={(e) => add(e.target.files)} />
					<button type="button" className="pbtn ghost sm" disabled={disabled} onClick={() => ref.current?.click()} style={{ marginTop: 4 }}>
						<Paperclip size={15} aria-hidden="true" /> Add a document
					</button>
				</div>
			)}
			{err && <p className="err-msg">{err}</p>}
		</div>
	)
}

export default FilePicker
