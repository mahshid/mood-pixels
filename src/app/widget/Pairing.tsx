'use client';

import { useEffect, useRef, useState } from 'react';

type Connection = {
	connectedUntil: string;
	codeUntil: string;
	editZone: string;
};

const empty: Connection = { connectedUntil: '', codeUntil: '', editZone: '' };
const localTime = (date: string) =>
	new Date(date).toLocaleTimeString([], {
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
	});

export default function Pairing({ email }: { email: string }) {
	const [connection, setConnection] = useState<Connection | null>(null);
	const [issued, setIssued] = useState<{
		code: string;
		expiresAt: string;
	} | null>(null);
	const [message, setMessage] = useState('');
	const [busy, setBusy] = useState(false);
	const [confirm, setConfirm] = useState(false);
	const [failed, setFailed] = useState(false);
	const request = useRef<AbortController | null>(null);
	const active = connection?.connectedUntil;
	const pending = connection?.codeUntil;
	const zone = connection?.editZone;
	const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const code = issued && issued.expiresAt === pending ? issued.code : '';

	useEffect(() => {
		if (busy) return;
		// Returning from Scriptable should show whether the exchange succeeded.
		async function refresh() {
			if (document.visibilityState === 'hidden') return;
			request.current?.abort();
			const controller = new AbortController();
			request.current = controller;
			try {
				const result = await fetch('/api/widget', {
					cache: 'no-store',
					signal: controller.signal,
				});
				if (!result.ok) throw new Error();
				const info: Connection = await result.json();
				if (controller.signal.aborted) return;
				setConnection(info);
				setFailed(false);
				if (issued && issued.expiresAt !== info.codeUntil) {
					setIssued(null);
					setMessage(
						info.codeUntil
							? 'A newer code was issued. Use that code instead.'
							: Date.parse(issued.expiresAt) <= Date.now()
								? 'That code has expired.'
								: info.connectedUntil
									? 'Connected. Tap a face on your Home Screen to save.'
									: 'This code is no longer valid.'
					);
				}
			} catch {
				if (!controller.signal.aborted) setFailed(true);
			}
		}
		void refresh();
		document.addEventListener('visibilitychange', refresh);
		window.addEventListener('focus', refresh);
		const poll = pending ? window.setInterval(refresh, 10000) : undefined;
		return () => {
			request.current?.abort();
			document.removeEventListener('visibilitychange', refresh);
			window.removeEventListener('focus', refresh);
			window.clearInterval(poll);
		};
	}, [busy, issued, pending]);

	useEffect(() => {
		if (!pending) return;
		const timer = window.setTimeout(
			() => {
				setIssued(null);
				setConnection((current) =>
					current ? { ...current, codeUntil: '' } : null
				);
				setMessage('That code has expired. Get another code to continue.');
			},
			Math.max(0, Date.parse(pending) - Date.now())
		);
		return () => window.clearTimeout(timer);
	}, [pending]);

	async function manage(
		method: 'POST' | 'DELETE' | 'PATCH',
		allowEdits = true
	) {
		if (busy) return;
		request.current?.abort();
		setBusy(true);
		setConfirm(false);
		setMessage('');
		try {
			const result = await fetch('/api/widget', {
				method,
				headers: {
					'X-Mood-Widget': 'manage',
					...(method !== 'DELETE' && allowEdits
						? { 'X-Mood-Edit-Zone': localZone }
						: {}),
					...(method === 'PATCH' && active
						? { 'X-Widget-Expiry': active }
						: {}),
				},
			});
			if (!result.ok) {
				setMessage(
					result.status === 401
						? 'Sign in again to continue.'
						: 'Could not update the connection. Please try again.'
				);
				return;
			}
			if (method === 'PATCH') {
				const data = await result.json();
				setConnection((current) =>
					current ? { ...current, editZone: data.editZone } : current
				);
				setMessage(
					data.editZone
						? 'Mood changes enabled. Tap any face to update today’s mood.'
						: 'Your widget can only add a new check-in now.'
				);
			} else if (method === 'DELETE') {
				setIssued(null);
				setConnection(empty);
				setMessage(
					'Disconnected. All widget access and pending codes have been revoked.'
				);
			} else {
				const data = await result.json();
				setIssued(data);
				setConnection({ ...(connection || empty), codeUntil: data.expiresAt });
			}
			setFailed(false);
		} catch {
			setMessage('Check your connection and try again.');
		} finally {
			setBusy(false);
		}
	}

	async function copy() {
		if (!code) return;
		try {
			await navigator.clipboard.writeText(code);
			setMessage(
				'Copied. Paste it in Mood Pixels on Android or Mood Pixels Direct in Scriptable on iPhone.'
			);
		} catch {
			setMessage('Select the code and copy it manually.');
		}
	}

	return (
		<section className="card">
			<h2 className="font-semibold">
				{active ? 'Widget connected' : 'Connect your account'}
			</h2>
			<p className="small break-all">{email}</p>
			{active && (
				<p className="mt-3 text-sm">
					Connected until{' '}
					{new Date(active).toLocaleDateString(undefined, {
						dateStyle: 'long',
					})}
					. Your current widget stays connected until you pair a replacement or
					disconnect it.
				</p>
			)}
			{active && (
				<div className="mt-4">
					<p className="text-sm">
						{zone ? (
							<>
								One-tap changes are on for today in <strong>{zone}</strong>.
							</>
						) : (
							'Your widget can add a check-in. Allow it to change today’s mood, including a mood saved on the website.'
						)}
					</p>
					{zone && localZone !== zone && (
						<button
							disabled={busy}
							type="button"
							className="primary"
							onClick={() => manage('PATCH')}
						>
							Use {localZone} time
						</button>
					)}
					<button
						type="button"
						className={zone ? 'account-sign-out' : 'primary'}
						disabled={busy}
						onClick={() => manage('PATCH', !zone)}
					>
						{zone ? 'Turn off mood changes' : 'Enable mood changes'}
					</button>
				</div>
			)}
			{failed && (
				<p role="alert" className="error">
					Could not refresh the connection status. Reload the page to check
					again.
				</p>
			)}
			{code && pending ? (
				<>
					<p className="mt-3 text-sm">
						Use this private code by <strong>{localTime(pending)}</strong>.
					</p>
					<input
						className="mt-3 text-center font-mono"
						aria-label="One-time pairing code"
						readOnly
						value={code}
						onFocus={(e) => e.currentTarget.select()}
					/>
					<button
						type="button"
						className="primary"
						disabled={busy}
						onClick={copy}
					>
						Copy pairing code
					</button>
				</>
			) : pending ? (
				<p className="mt-3 text-sm">
					A code is pending until {localTime(pending)}. Get a new code if you
					lost it.
				</p>
			) : (
				<p className="mt-3 text-sm">
					Pairing allows your widget to add or change today’s mood in{' '}
					{localZone}. Each code works once and expires after 10 minutes.
				</p>
			)}
			<button
				type="button"
				className={code || active ? 'account-sign-out' : 'primary'}
				disabled={busy}
				onClick={() => manage('POST')}
			>
				{pending
					? 'Replace code'
					: active
						? 'Pair another widget'
						: 'Get pairing code'}
			</button>
			{(active || pending) &&
				(confirm ? (
					<div className="mt-3">
						<p className="text-sm">
							Revoke the current connection and any unused code? Your saved
							moods will stay in your account.
						</p>
						<div className="flex gap-2">
							<button
								type="button"
								className="account-sign-out"
								onClick={() => setConfirm(false)}
							>
								Cancel
							</button>
							<button
								type="button"
								className="account-sign-out"
								onClick={() => manage('DELETE')}
							>
								Confirm
							</button>
						</div>
					</div>
				) : (
					<button
						type="button"
						className="account-sign-out"
						disabled={busy}
						onClick={() => setConfirm(true)}
					>
						{active ? 'Disconnect widget' : 'Cancel code'}
					</button>
				))}
			<p className="status" role="status">
				{busy ? 'Updating…' : message}
			</p>
			<p className="small">
				Pairing a new phone replaces the previous connection. Access lasts 90
				days, even after sign-out. The widget can’t read your history, edit
				other days or delete entries.
			</p>
		</section>
	);
}
