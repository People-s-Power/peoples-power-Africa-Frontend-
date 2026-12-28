import styled from "styled-components"

/**
 * Styles for /promote (landing, promotion steps, callback). Scoped under .pp-promote and explicit
 * about colours and sizes, because the global stylesheet sets `* { color: #000 }` and Bootstrap
 * utilities are !important. Brand: #0B6E4F / #095a41 / #18C73E, text #00401C.
 */
export const PromoteShell = styled.div`
	--g: #0b6e4f;
	--gd: #095a41;
	--gl: #18c73e;
	--ink: #00401c;
	--mut: #5b6b63;
	--line: #e3ebe6;
	--tint: #f3f8f5;
	background: linear-gradient(180deg, #f3f8f5 0%, #ffffff 340px);
	min-height: 100vh;
	padding: 20px 16px 56px;
	& *,
	& *::before,
	& *::after {
		color: inherit;
		box-sizing: border-box;
	}
	& p,
	& h1,
	& h2,
	& h3 {
		font-size: inherit;
	}
	color: var(--ink);
	font-size: 15px;
	line-height: 1.5;

	.wrap {
		max-width: 1080px;
		margin: 0 auto;
	}
	.narrow {
		max-width: 720px;
		margin: 0 auto;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 14px;
		font-weight: 600;
		color: var(--g);
		background: none;
		border: 0;
		padding: 6px 0;
		margin-bottom: 8px;
		cursor: pointer;
	}
	.eyebrow {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--g);
		background: #e2f4ea;
		border-radius: 999px;
		padding: 4px 10px;
	}
	h1.pt {
		font-size: 28px;
		line-height: 1.2;
		font-weight: 800;
		color: var(--ink);
		margin: 10px 0 6px;
	}
	.sub {
		color: var(--mut);
		font-size: 15px;
		margin: 0 0 16px;
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
		gap: 20px;
		align-items: start;
	}
	.card {
		background: #fff;
		border: 1px solid var(--line);
		border-radius: 18px;
		box-shadow: 0 10px 30px rgba(0, 64, 28, 0.06);
		overflow: hidden;
	}
	.pad {
		padding: 20px;
	}
	.petition-media {
		aspect-ratio: 16 / 9;
		background: var(--tint);
		overflow: hidden;
	}
	.petition-media img,
	.petition-media video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.petition-title {
		font-size: 20px;
		letter-spacing: -0.01em;
		font-weight: 800;
		color: var(--ink);
		margin: 0 0 6px;
		line-height: 1.3;
	}
	.meta {
		font-size: 14px;
		color: var(--mut);
		margin: 0;
	}
	.meta b {
		color: var(--ink);
	}
	.stats {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		margin-top: 12px;
	}
	.stat {
		background: var(--tint);
		border-radius: 12px;
		padding: 8px 12px;
		font-size: 13px;
		color: var(--mut);
	}
	.stat b {
		display: block;
		font-size: 17px;
		color: var(--ink);
	}
	.bullets {
		list-style: none;
		padding: 0;
		margin: 14px 0 18px;
		display: grid;
		gap: 10px;
	}
	.bullets li {
		display: flex;
		gap: 10px;
		font-size: 15px;
		color: var(--ink);
	}
	.tick {
		flex: none;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: #e2f4ea;
		color: var(--g);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 13px;
		font-weight: 800;
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 48px;
		padding: 0 22px;
		border-radius: 12px;
		font-weight: 700;
		font-size: 16px;
		border: 0;
		cursor: pointer;
		text-decoration: none;
		transition: background 0.15s, transform 0.1s, box-shadow 0.15s;
	}
	.btn:active {
		transform: scale(0.98);
	}
	.btn.primary {
		background: var(--g);
		color: #fff;
		box-shadow: 0 6px 16px rgba(11, 110, 79, 0.25);
	}
	.btn.primary:hover {
		background: var(--gd);
	}
	.btn.primary[disabled] {
		background: #9bb8ad;
		box-shadow: none;
		cursor: not-allowed;
	}
	.btn.ghost {
		background: #fff;
		color: var(--g);
		border: 1.5px solid #cfe3d8;
	}
	.btn.link {
		background: none;
		color: var(--mut);
		font-weight: 600;
		min-height: 40px;
		text-decoration: underline;
	}
	.btn.block {
		width: 100%;
	}
	.actions {
		display: grid;
		gap: 8px;
	}
	.how {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 12px;
		margin-top: 20px;
	}
	.how-step {
		background: #fff;
		border: 1px solid var(--line);
		border-radius: 14px;
		padding: 14px;
	}
	.how-step .n {
		width: 28px;
		height: 28px;
		border-radius: 50%;
		background: var(--g);
		color: #fff;
		font-weight: 800;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 14px;
	}
	.how-step b {
		display: block;
		margin: 8px 0 2px;
		color: var(--ink);
	}
	.how-step span {
		font-size: 13px;
		color: var(--mut);
	}

	/* carousel */
	.ppc {
		background: #fff;
		border: 1px solid var(--line);
		border-radius: 18px;
		padding: 16px 16px 12px;
		margin-top: 20px;
		box-shadow: 0 10px 30px rgba(0, 64, 28, 0.05);
	}
	.ppc-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin-bottom: 10px;
	}
	.ppc-title {
		line-height: 1.3;
		font-size: 17px;
		font-weight: 800;
		color: var(--ink);
		margin: 0;
	}
	.ppc-arrows {
		display: flex;
		gap: 6px;
	}
	.ppc-arrow {
		width: 36px;
		height: 36px;
		border-radius: 50%;
		border: 1px solid var(--line);
		background: #fff;
		color: var(--g);
		font-size: 22px;
		line-height: 1;
		cursor: pointer;
	}
	.ppc-viewport {
		overflow: hidden;
		border-radius: 14px;
	}
	.ppc-track {
		display: flex;
		list-style: none;
		margin: 0;
		padding: 0;
		will-change: transform;
	}
	.ppc-slide {
		padding: 0 5px;
		min-width: 0;
	}
	.ppc-card {
		display: flex;
		align-items: center;
		gap: 12px;
		background: var(--tint);
		border-radius: 14px;
		padding: 12px;
		min-height: 88px;
	}
	.ppc-avatar {
		flex: none;
		width: 56px;
		height: 56px;
		border-radius: 50%;
		object-fit: cover;
		border: 3px solid #fff;
		box-shadow: 0 0 0 2px var(--gl);
		background: #d8ebe1;
	}
	.ppc-initials {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-weight: 800;
		font-size: 18px;
		color: #fff;
		background: linear-gradient(135deg, var(--g), var(--gl));
	}
	.ppc-text {
		min-width: 0;
	}
	.ppc-name {
		margin: 0;
		font-weight: 800;
		font-size: 15px;
		color: var(--ink);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		text-transform: capitalize;
	}
	.ppc-what {
		margin: 2px 0 0;
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.ppc-pill {
		font-size: 12px;
		font-weight: 700;
		border-radius: 999px;
		padding: 2px 8px;
		background: #dff3e7;
		color: var(--g);
	}
	.ppc-pill.e {
		background: #fff1d6;
		color: #8a5a00;
	}
	.ppc-when {
		font-size: 12px;
		color: var(--mut);
	}
	.ppc-petition {
		display: block;
		margin: 3px 0 0;
		font-size: 12px;
		color: var(--mut);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
		text-decoration: none;
	}
	.ppc-dots {
		display: flex;
		justify-content: center;
		gap: 6px;
		margin-top: 10px;
		flex-wrap: wrap;
	}
	.ppc-dot {
		width: 8px;
		height: 8px;
		border-radius: 999px;
		border: 0;
		padding: 0;
		background: #cfe0d7;
		cursor: pointer;
		transition: width 0.25s, background 0.25s;
	}
	.ppc-dot.on {
		width: 22px;
		background: var(--g);
	}
	.ppc-empty {
		margin: 4px 0 6px;
		color: var(--mut);
		font-size: 14px;
	}
	.ppc-skeleton {
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 12px;
		background: var(--tint);
		border-radius: 14px;
	}
	.ppc-skel-lines {
		display: grid;
		gap: 8px;
		flex: 1;
	}
	.ppc-skel-lines i {
		display: block;
		height: 10px;
		border-radius: 6px;
		background: #e0ece5;
	}
	.ppc-skel-lines i:last-child {
		width: 60%;
	}
	@media (prefers-reduced-motion: reduce) {
		.ppc-dot,
		.btn {
			transition: none;
		}
	}

	/* flow */
	.summary {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px;
	}
	.summary img {
		width: 56px;
		height: 56px;
		border-radius: 12px;
		object-fit: cover;
		flex: none;
		background: var(--tint);
	}
	.summary .t {
		font-weight: 800;
		color: var(--ink);
		font-size: 15px;
		margin: 0;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.summary .s {
		font-size: 13px;
		color: var(--mut);
		margin: 0;
	}
	.seg {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
		background: var(--tint);
		padding: 4px;
		border-radius: 12px;
		margin: 14px 0;
	}
	.seg button {
		min-height: 42px;
		border: 0;
		border-radius: 9px;
		background: transparent;
		font-weight: 700;
		color: var(--mut);
		cursor: pointer;
		font-size: 14px;
	}
	.seg button.on {
		background: #fff;
		color: var(--g);
		box-shadow: 0 2px 8px rgba(0, 64, 28, 0.08);
	}
	.steps {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 4px 0 16px;
		list-style: none;
		padding: 0;
	}
	.steps li {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		font-weight: 700;
		color: var(--mut);
		min-width: 0;
	}
	.steps li .d {
		flex: none;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 2px solid #cfe0d7;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 12px;
		background: #fff;
		color: var(--mut);
	}
	.steps li.on .d {
		border-color: var(--g);
		background: var(--g);
		color: #fff;
	}
	.steps li.past .d {
		border-color: var(--gl);
		background: var(--gl);
		color: #fff;
	}
	.steps li.on {
		color: var(--ink);
	}
	.steps li .bar {
		flex: 1;
		height: 2px;
		background: #e1ebe5;
		border-radius: 2px;
	}
	.steps li:last-child .bar {
		display: none;
	}
	h2.st {
		line-height: 1.3;
		font-size: 19px;
		font-weight: 800;
		color: var(--ink);
		margin: 0 0 4px;
	}
	.help {
		font-size: 13px;
		color: var(--mut);
		margin: 0 0 12px;
	}
	.opt {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		border: 1.5px solid var(--line);
		border-radius: 14px;
		padding: 14px;
		cursor: pointer;
		background: #fff;
		transition: border-color 0.15s, background 0.15s;
		text-align: left;
		width: 100%;
	}
	.opt + .opt {
		margin-top: 10px;
	}
	.opt.on {
		border-color: var(--g);
		background: #f4fbf7;
	}
	.opt.off {
		opacity: 0.6;
	}
	.opt input {
		margin-top: 3px;
		accent-color: #0b6e4f;
		width: 18px;
		height: 18px;
		flex: none;
	}
	.opt b {
		display: block;
		color: var(--ink);
		font-size: 15px;
	}
	.opt small {
		display: block;
		color: var(--mut);
		font-size: 13px;
		margin-top: 2px;
	}
	.opt .right {
		margin-left: auto;
		text-align: right;
		font-weight: 800;
		color: var(--ink);
		white-space: nowrap;
	}
	.field {
		margin-top: 14px;
	}
	.field label,
	.label {
		display: block;
		font-size: 13px;
		font-weight: 700;
		color: var(--ink);
		margin-bottom: 6px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.chip {
		border: 1.5px solid #d6e5dc;
		background: #fff;
		color: var(--ink);
		border-radius: 999px;
		padding: 7px 12px;
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
		min-height: 36px;
	}
	.chip.on {
		background: var(--g);
		border-color: var(--g);
		color: #fff;
	}
	.group-title {
		font-size: 12px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--mut);
		margin: 12px 0 6px;
	}
	.reach {
		display: flex;
		align-items: center;
		gap: 12px;
		background: linear-gradient(135deg, #0b6e4f, #109463);
		color: #fff;
		border-radius: 14px;
		padding: 14px 16px;
		margin-top: 16px;
	}
	.reach * {
		color: #fff;
	}
	.reach .big {
		font-size: 24px;
		font-weight: 800;
		line-height: 1;
	}
	.reach small {
		display: block;
		opacity: 0.9;
		font-size: 13px;
	}
	.reach.zero {
		background: #fff4e5;
		border: 1px solid #ffd8a8;
	}
	.reach.zero * {
		color: #7a4a00;
	}
	.pkgs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}
	.pkg {
		border: 1.5px solid var(--line);
		border-radius: 14px;
		padding: 14px;
		background: #fff;
		cursor: pointer;
		text-align: left;
		position: relative;
	}
	.pkg.on {
		border-color: var(--g);
		background: #f4fbf7;
		box-shadow: 0 0 0 3px rgba(24, 199, 62, 0.15);
	}
	.pkg[disabled] {
		opacity: 0.5;
		cursor: not-allowed;
	}
	.pkg .q {
		font-size: 20px;
		font-weight: 800;
		color: var(--ink);
		display: block;
	}
	.pkg .k {
		font-size: 13px;
		color: var(--mut);
	}
	.pkg .p {
		display: block;
		margin-top: 6px;
		font-size: 16px;
		font-weight: 800;
		color: var(--g);
	}
	.pkg .tag {
		position: absolute;
		top: 10px;
		right: 10px;
		font-size: 11px;
		font-weight: 800;
		background: var(--gl);
		color: #fff;
		border-radius: 999px;
		padding: 2px 8px;
	}
	.custom {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 12px;
		flex-wrap: wrap;
	}
	.custom input {
		width: 140px;
		min-height: 44px;
		border: 1.5px solid #d6e5dc;
		border-radius: 10px;
		padding: 0 12px;
		font-size: 16px;
		color: var(--ink);
	}
	.cur {
		display: flex;
		gap: 10px;
		align-items: center;
		background: var(--tint);
		border-radius: 12px;
		padding: 10px 12px;
		font-size: 13px;
		color: var(--mut);
		margin-bottom: 14px;
	}
	.cur b {
		color: var(--ink);
	}
	.flag {
		font-size: 22px;
		line-height: 1;
	}
	.total {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		border-top: 1px dashed #d6e5dc;
		padding-top: 12px;
		margin-top: 12px;
	}
	.total span {
		color: var(--mut);
		font-weight: 600;
	}
	.total b {
		font-size: 24px;
		font-weight: 800;
		color: var(--ink);
	}
	.rows {
		display: grid;
		gap: 8px;
		font-size: 14px;
	}
	.rows div {
		display: flex;
		justify-content: space-between;
		gap: 12px;
	}
	.rows span {
		color: var(--mut);
	}
	.rows b {
		color: var(--ink);
		text-align: right;
	}
	.alert {
		border-radius: 12px;
		padding: 12px 14px;
		font-size: 14px;
		margin-top: 12px;
	}
	.alert.bad {
		background: #fdecea;
		color: #8a1c13;
	}
	.alert.bad * {
		color: #8a1c13;
	}
	.alert.warn {
		background: #fff4e5;
		color: #7a4a00;
	}
	.alert.warn * {
		color: #7a4a00;
	}
	.alert.info {
		background: #eaf4ff;
		color: #0b3f73;
	}
	.alert a {
		font-weight: 700;
		text-decoration: underline;
	}
	.foot {
		display: flex;
		gap: 10px;
		margin-top: 18px;
	}
	.foot .btn {
		flex: 1;
	}
	.foot .btn.ghost {
		flex: 0 0 auto;
	}
	.secure {
		display: flex;
		gap: 6px;
		align-items: center;
		justify-content: center;
		font-size: 12px;
		color: var(--mut);
		margin-top: 10px;
	}
	.finish {
		text-align: center;
		padding: 28px 20px;
	}
	.finish .ok {
		width: 72px;
		height: 72px;
		border-radius: 50%;
		background: #e2f4ea;
		margin-left: auto !important;
		margin-right: auto !important;
		float: none;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 36px;
		color: var(--gl);
		margin-bottom: 10px;
	}
	.finish .ok.bad {
		background: #fdecea;
		color: #b42318;
	}
	.finish .ok.wait {
		color: var(--g);
	}
	.react-select__control {
		min-height: 46px;
		border-radius: 10px;
		border-color: #d6e5dc;
	}

	@media (max-width: 860px) {
		.grid {
			grid-template-columns: 1fr;
		}
	}
	@media (max-width: 700px) {
		padding: 12px 12px 40px;
		h1.pt {
			font-size: 23px;
		}
		.pad {
			padding: 16px;
		}
		.how {
			grid-template-columns: 1fr;
		}
		.how-step {
			display: grid;
			grid-template-columns: 28px minmax(0, 1fr);
			column-gap: 12px;
			row-gap: 2px;
			align-items: start;
		}
		.how-step .n {
			grid-column: 1;
			grid-row: 1 / span 2;
		}
		.how-step b {
			grid-column: 2;
			grid-row: 1;
			margin: 3px 0 0;
		}
		.how-step span:not(.n) {
			grid-column: 2;
			grid-row: 2;
		}
		.steps li .lbl {
			display: none;
		}
		.steps li.on .lbl {
			display: inline;
		}
		.foot {
			position: sticky;
			bottom: 0;
			background: #fff;
			padding: 10px 0 4px;
		}
	}
`
