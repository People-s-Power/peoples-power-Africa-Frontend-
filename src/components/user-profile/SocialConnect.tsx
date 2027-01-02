import axios from "axios";
import { useRouter } from "next/router";
import React, { useCallback, useEffect, useState } from "react";
import styled from "styled-components";
import { toast } from "react-toastify";

/**
 * Settings > Social connect.
 *  - Connect / pause / disconnect the member's own social accounts (same API as ExpertHub Social).
 *  - Auto-share switches: new petitions and new posts go out to the connected accounts.
 * The provider sends the member back to /mycamp/profile?tab=social&success=...&platform=...
 * With `orgId` (an organisation is the active account) it lists, connects and manages the
 * organisation's accounts instead (the API's ?orgId= scope); auto-share stays a personal setting.
 */

type Platform = { id: string; name: string; note?: string; requiresImage?: boolean };
type Connection = {
	id: string;
	platform: string;
	platformUsername?: string;
	pageName?: string;
	profilePicture?: string;
	isActive: boolean;
	lastError?: string;
	reconnectBy?: string | null;
};
type AutoShare = { petitions: boolean; posts: boolean };

const FB = "face" + "bo" + "ok";
const SHOWN = ["twitter", FB, "instagram", "linkedin", "tiktok", "youtube"];
const LOOK: Record<string, { icon: string; color: string; label?: string; glyph?: string }> = {
	twitter: { icon: "fab fa-twitter", color: "#111827", label: "X (Twitter)" },
	[FB]: { icon: `fab fa-${FB}-f`, color: "#1877F2" },
	instagram: { icon: "fab fa-instagram", color: "#E1306C" },
	linkedin: { icon: "fab fa-linkedin-in", color: "#0A66C2" },
	tiktok: { icon: "", glyph: "♪", color: "#000000" }, // the site's Font Awesome has no TikTok logo
	youtube: { icon: "fab fa-youtube", color: "#FF0000" },
};
const FALLBACK: Platform[] = SHOWN.map((id) => ({ id, name: LOOK[id]?.label || id.charAt(0).toUpperCase() + id.slice(1) }));

// The provider rejected the saved login (expired / revoked): the member must sign in to it again.
const needsReconnect = (c: Connection) => !!c.lastError && /authori[sz]|reconnect|expired|revoked|token|permission/i.test(c.lastError);

// LinkedIn logins last about 60 days: days left once it is within two weeks, otherwise null.
const daysLeft = (c?: Connection) => {
	if (!c?.reconnectBy) return null;
	const days = Math.ceil((new Date(c.reconnectBy).getTime() - Date.now()) / 86400000);
	return days <= 14 ? days : null;
};

const errText = (e: any, d: string) => e?.response?.data?.message || e?.response?.data?.error || d;

const SocialConnect = ({ orgId, orgName }: { orgId?: string; orgName?: string } = {}): JSX.Element => {
	// Every call is scoped to the organisation while one is active.
	const scope = orgId ? `?orgId=${encodeURIComponent(orgId)}` : "";
	const router = useRouter();
	const [platforms, setPlatforms] = useState<Platform[]>(FALLBACK);
	const [connections, setConnections] = useState<Connection[]>([]);
	const [share, setShare] = useState<AutoShare>({ petitions: false, posts: false });
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState<string>("");

	const load = useCallback(async () => {
		try {
			const [p, c, s] = await Promise.allSettled([
				axios.get("/social/platforms"),
				axios.get(`/social/connections${scope}`),
				orgId ? Promise.reject(new Error("personal only")) : axios.get("/social-share/settings"),
			]);
			if (p.status === "fulfilled" && Array.isArray(p.value.data?.data)) {
				const list = (p.value.data.data as Platform[]).filter((x) => SHOWN.includes(x.id));
				if (list.length) setPlatforms(SHOWN.map((id) => list.find((x) => x.id === id)).filter(Boolean) as Platform[]);
			}
			if (c.status === "fulfilled" && Array.isArray(c.value.data?.data)) setConnections(c.value.data.data);
			if (s.status === "fulfilled" && s.value.data) setShare({ petitions: !!s.value.data.petitions, posts: !!s.value.data.posts });
		} finally {
			setLoading(false);
		}
	}, [scope]);

	useEffect(() => {
		load();
	}, [load]);

	// Coming back from the provider's consent screen.
	useEffect(() => {
		const { success, platform, error } = router.query as Record<string, string>;
		if (!success) return;
		const name = platforms.find((p) => p.id === platform)?.name || LOOK[platform]?.label || platform || "Account";
		if (success === "true") toast.success(`${name} connected`);
		else toast.error(error ? decodeURIComponent(error) : `Could not connect ${name}`);
		const q = { ...router.query };
		delete q.success;
		delete q.platform;
		delete q.error;
		router.replace({ pathname: router.pathname, query: q }, undefined, { shallow: true });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [router.query.success]);

	const connect = async (id: string) => {
		setBusy(id);
		try {
			const { data } = await axios.get(`/social/connect/${id}${scope}`);
			if (data?.data) window.location.href = data.data;
			else toast.error(data?.message || "Could not start the connection");
		} catch (e) {
			toast.error(errText(e, "Could not start the connection"));
		} finally {
			setBusy("");
		}
	};

	const toggle = async (c: Connection) => {
		setBusy(c.id);
		try {
			await axios.patch(`/social/connections/${c.id}/toggle${scope}`);
			setConnections((all) => all.map((x) => (x.id === c.id ? { ...x, isActive: !x.isActive } : x)));
		} catch (e) {
			toast.error(errText(e, "Could not update"));
		} finally {
			setBusy("");
		}
	};

	const disconnect = async (c: Connection, name: string) => {
		if (!window.confirm(`Disconnect ${name}? Nothing will be posted there any more.`)) return;
		setBusy(c.id);
		try {
			await axios.delete(`/social/connections/${c.id}${scope}`);
			setConnections((all) => all.filter((x) => x.id !== c.id));
			toast.success(`${name} disconnected`);
		} catch (e) {
			toast.error(errText(e, "Could not disconnect"));
		} finally {
			setBusy("");
		}
	};

	const setSwitch = async (key: keyof AutoShare, value: boolean) => {
		const before = share;
		setShare({ ...share, [key]: value });
		try {
			const { data } = await axios.put("/social-share/settings", { [key]: value });
			setShare({ petitions: !!data.petitions, posts: !!data.posts });
			toast.success(value ? "Auto-share switched on" : "Auto-share switched off");
		} catch (e) {
			setShare(before);
			toast.error(errText(e, "Could not save"));
		}
	};

	const active = connections.filter((c) => c.isActive && SHOWN.includes(c.platform));

	return (
		<Box>
			{orgId ? (
				<section className="card-pp">
					<div className="card-head">
						<div>
							<h3>{orgName || "Organisation"}&apos;s social accounts</h3>
							<p>
								Accounts connected here belong to the organisation, not to your personal profile. Auto-share of the
								petitions and posts you start is set on your personal account.
							</p>
						</div>
					</div>
				</section>
			) : (
			<section className="card-pp">
				<div className="card-head">
					<div>
						<h3>Auto-share</h3>
						<p>Post to your connected accounts automatically, so more people see and sign.</p>
					</div>
				</div>
				<label className={`switch-row ${!active.length ? "off" : ""}`}>
					<span className="sw-ico"><i className="fas fa-bullhorn"></i></span>
					<span className="sw-text">
						<b>New petitions I start</b>
						<small>Shares the title, a short summary, the cover image and the sign link.</small>
					</span>
					<input
						type="checkbox"
						role="switch"
						checked={share.petitions}
						disabled={loading || (!active.length && !share.petitions)}
						onChange={(e) => setSwitch("petitions", e.target.checked)}
					/>
					<i className="knob" aria-hidden="true"></i>
				</label>
				<label className={`switch-row ${!active.length ? "off" : ""}`}>
					<span className="sw-ico"><i className="fas fa-pen"></i></span>
					<span className="sw-text">
						<b>New posts I make</b>
						<small>Posts you make on your own timeline, with their photos and videos.</small>
					</span>
					<input
						type="checkbox"
						role="switch"
						checked={share.posts}
						disabled={loading || (!active.length && !share.posts)}
						onChange={(e) => setSwitch("posts", e.target.checked)}
					/>
					<i className="knob" aria-hidden="true"></i>
				</label>
				{!loading && !active.length && <p className="hint">Connect at least one account below to switch these on.</p>}
			</section>
			)}

			<section className="card-pp">
				<div className="card-head">
					<div>
						<h3>Connected accounts</h3>
						<p>
							{orgId
								? `Connect ${orgName || "the organisation"}'s pages and profiles. You can pause or disconnect any time.`
								: "We only post what you switch on above. You can pause or disconnect any time."}
						</p>
					</div>
				</div>
				<ul className="plat-list">
					{platforms.map((p) => {
						const look = LOOK[p.id] || { icon: "fas fa-globe", color: "#00401c" };
						const name = look.label || p.name;
						// One row per connected page, so each can be paused or disconnected on its own.
						const mine = connections.filter((c) => c.platform === p.id);
						return (mine.length ? mine : [undefined]).map((conn) => {
						const left = daysLeft(conn);
						const expired = !!conn && (needsReconnect(conn) || (left !== null && left <= 0));
						return (
							<li key={conn?.id || p.id} className="plat">
								<span className="plat-ico" style={{ background: look.color }}>
									{look.icon ? <i className={look.icon}></i> : <b className="glyph">{(look as any).glyph}</b>}
								</span>
								<span className="plat-text">
									<b>{name}</b>
									{conn ? (
										<small className={conn.isActive ? "ok" : "paused"}>
											{conn.isActive ? "Connected" : "Paused"}
											{conn.pageName || conn.platformUsername ? ` · ${conn.pageName || conn.platformUsername}` : ""}
										</small>
									) : (
										<small>{p.requiresImage ? "Shares posts that have a photo" : "Not connected"}</small>
									)}
									{expired ? (
										<small className="err">Sign-in expired. Tap Reconnect.</small>
									) : conn?.lastError ? (
										<small className="err">{`Last post failed: ${conn.lastError}`}</small>
									) : left !== null ? (
										<small className="err">{`Sign-in ends in ${left} day${left === 1 ? "" : "s"}. Tap Reconnect to keep sharing.`}</small>
									) : null}
								</span>
								<span className="plat-actions">
									{conn ? (
										<>
											{expired || left !== null ? (
												<button className="btn-pp" disabled={!!busy || loading} onClick={() => connect(p.id)}>
													{busy === p.id ? "Opening…" : "Reconnect"}
												</button>
											) : (
												<button className="btn-pp ghost" disabled={busy === conn.id} onClick={() => toggle(conn)}>
													{conn.isActive ? "Pause" : "Resume"}
												</button>
											)}
											<button className="btn-pp danger" disabled={busy === conn.id} onClick={() => disconnect(conn, name)} aria-label={`Disconnect ${name}`}>
												<i className="fas fa-unlink"></i>
											</button>
										</>
									) : (
										<button className="btn-pp" disabled={!!busy || loading} onClick={() => connect(p.id)}>
											{busy === p.id ? "Opening…" : "Connect"}
										</button>
									)}
								</span>
							</li>
						);
						});
					})}
				</ul>
			</section>
		</Box>
	);
};

export default SocialConnect;

const Box = styled.div`
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 16px;
	min-width: 0;
	.card-pp {
		background: #fff;
		border: 1px solid #e7ebe8;
		border-radius: 14px;
		padding: 18px;
	}
	.card-head {
		margin-bottom: 10px;
		h3 {
			margin: 0 0 2px;
			font-size: 17px;
			font-weight: 700;
			color: #00401c;
		}
		p {
			margin: 0;
			font-size: 13px;
			color: #6b7280;
		}
	}
	.switch-row {
		position: relative;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 4px;
		border-top: 1px solid #f0f2f1;
		cursor: pointer;
		input {
			position: absolute;
			opacity: 0;
			right: 4px;
			width: 46px;
			height: 26px;
			margin: 0;
			cursor: pointer;
		}
		.knob {
			flex: none;
			position: relative;
			width: 46px;
			height: 26px;
			border-radius: 26px;
			background: #d1d5db;
			transition: background 0.15s;
			pointer-events: none;
		}
		.knob::after {
			content: "";
			position: absolute;
			top: 3px;
			left: 3px;
			width: 20px;
			height: 20px;
			border-radius: 50%;
			background: #fff;
			box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
			transition: transform 0.15s;
		}
		input:checked + .knob {
			background: #0b6e4f;
		}
		input:checked + .knob::after {
			transform: translateX(20px);
		}
		input:focus-visible + .knob {
			outline: 2px solid #18C73E;
			outline-offset: 2px;
		}
		input:disabled {
			cursor: not-allowed;
		}
		&.off .sw-text,
		&.off .sw-ico {
			opacity: 0.55;
		}
	}
	.sw-ico {
		width: 38px;
		height: 38px;
		flex: none;
		display: grid;
		place-items: center;
		border-radius: 10px;
		background: #fff6e5;
		color: #0B6E4F;
	}
	.sw-text {
		flex: 1;
		min-width: 0;
		b {
			display: block;
			font-size: 14px;
			color: #1f2937;
		}
		small {
			font-size: 12px;
			color: #6b7280;
		}
	}
	.hint {
		margin: 6px 0 0;
		font-size: 12px;
		color: #b91c1c;
	}
	.plat-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.plat {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 0;
		border-top: 1px solid #f0f2f1;
	}
	.plat-ico {
		width: 40px;
		height: 40px;
		flex: none;
		display: grid;
		place-items: center;
		border-radius: 50%;
		color: #fff;
		font-size: 17px;
		.glyph {
			font-size: 22px;
			line-height: 1;
			color: #fff;
			text-shadow: -1.5px -1px 0 #25f4ee, 1.5px 1px 0 #fe2c55;
		}
	}
	.plat-text {
		flex: 1;
		min-width: 0;
		b {
			display: block;
			font-size: 14px;
			color: #1f2937;
		}
		small {
			display: block;
			font-size: 12px;
			color: #6b7280;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.ok {
			color: #0b6e4f;
			font-weight: 600;
		}
		.paused {
			color: #b91c1c;
			font-weight: 600;
		}
		.err {
			color: #b42318;
			white-space: normal;
		}
	}
	.plat-actions {
		display: flex;
		gap: 6px;
		flex: none;
	}
	.btn-pp {
		min-width: 84px;
		height: 34px;
		padding: 0 14px;
		border: 0;
		border-radius: 999px;
		background: #00401c;
		color: #fff;
		font-size: 13px;
		font-weight: 600;
		&:disabled {
			opacity: 0.6;
		}
		&.ghost {
			background: #eef5f0;
			color: #00401c;
		}
		&.danger {
			min-width: 34px;
			width: 34px;
			padding: 0;
			background: #fdecea;
			color: #b42318;
		}
	}
	@media (max-width: 420px) {
		.card-pp {
			padding: 14px;
		}
		.btn-pp {
			min-width: 72px;
			padding: 0 10px;
		}
	}
`;
