/**
 * Browser-safe helper for the studio note shown when the replay recording did not start
 * ("Replay recording didn't start (<code>). Your live stream is not affected.").
 */
/**
 * The code shown in the studio note "Replay recording didn't start (<code>)": the server's safe `reason`
 * (plus Agora's short text when sent), else the error code, else http_<status>. Letters, digits and _ . - only.
 */
export function replayFailText(d: any, status: number): string {
	const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, max) : "")
	const code = clean(d?.reason, 60) || clean(d?.error, 60) || `http_${Number(status) || 0}`
	const detail = clean(d?.detail, 80)
	return detail ? `${code}: ${detail}` : code
}
