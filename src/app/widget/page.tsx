'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { authClient } from '../lib/auth-client';
import MoodFace from '../ui/MoodFace';

import Pairing from './Pairing';
import styles from './setup.module.css';

export default function WidgetSetup() {
	const { data: session, isPending, error } = authClient.useSession();
	const [failed, setFailed] = useState(false);
	const androidSteps = useRef<HTMLDetailsElement>(null);
	const iosSteps = useRef<HTMLDetailsElement>(null);
	useEffect(() => {
		const platform = new URLSearchParams(window.location.search).get(
			'platform'
		);
		const steps =
			platform === 'android' || /Android/i.test(navigator.userAgent)
				? androidSteps.current
				: /iPhone|iPad|iPod/i.test(navigator.userAgent)
					? iosSteps.current
					: null;
		if (steps) steps.open = true;
	}, []);
	async function signIn() {
		try {
			const result = await authClient.signIn.social({
				provider: 'google',
				callbackURL: '/widget',
			});
			if (result.error) setFailed(true);
		} catch {
			setFailed(true);
		}
	}
	return (
		<main className="mood-app">
			<header>
				<Link href="/" className="text-sm underline">
					← Mood Pixels
				</Link>
				<span className="flex gap-2" aria-hidden="true">
					{['Sparkly', 'Cozy', 'Tired', 'Sad', 'Frustrated'].map((m) => (
						<span className="w-6" key={m}>
							<MoodFace mood={m} />
						</span>
					))}
				</span>
			</header>
			<h1>Save from your Home Screen</h1>
			<p className="intro">
				Tap a face to save today’s mood. Tap another to change it, even if you
				checked in on the website. Your energy and nudge stay the same.
			</p>
			<section className={styles.install} aria-label="Download the widget">
				<div className={styles.downloads}>
					<a
						href="/Mood-Pixels-Direct.scriptable"
						download="Mood Pixels Direct.scriptable"
					>
						<strong>↓ iPhone</strong>
						<span>Scriptable · iOS 17+</span>
					</a>
					<a href="/MoodPixels.apk" download="MoodPixels.apk">
						<strong>↓ Android</strong>
						<span>APK · Android 8+</span>
					</a>
				</div>
				<details ref={iosSteps}>
					<summary>Set up on iPhone</summary>
					<ol>
						<li>
							Install or update{' '}
							<a href="https://apps.apple.com/app/id1405459188">Scriptable</a>.
							Open the iPhone download in Scriptable.
						</li>
						<li>
							Copy a code below, run <strong>Mood Pixels Direct</strong> and
							choose <strong>Paste pairing code</strong>. If you’re updating a
							connected widget, you can skip pairing.
						</li>
						<li>
							Add a small or medium Scriptable widget. Hold it, choose{' '}
							<strong>Edit Widget</strong> and select the updated script.
						</li>
					</ol>
				</details>
				<details ref={androidSteps}>
					<summary>Set up on Android</summary>
					<ol>
						<li>
							Download the Android APK above. Open it in Downloads and install{' '}
							<strong>Mood Pixels</strong>.
						</li>
						<li>
							Copy a pairing code below. Open Mood Pixels, paste the code and
							tap <strong>Connect widget</strong>.
						</li>
						<li>
							Tap <strong>Add to Home Screen</strong> or hold your Home Screen,
							choose <strong>Widgets</strong> and drag Mood Pixels into place.
						</li>
					</ol>
				</details>
				<p className={styles.note}>
					Already connected? Choose <strong>Enable mood changes</strong> below
					if needed. A green check marks the last mood saved from this widget
					today. It’s visible on your Home Screen. Changes made on the website
					won’t update the check.
				</p>
			</section>
			{isPending ? (
				<p role="status">Checking your account…</p>
			) : session ? (
				<Pairing key={session.user.id} email={session.user.email} />
			) : (
				<section className="card">
					<h2 className="font-semibold">Pair with your Mood Pixels account</h2>
					<button type="button" className="primary" onClick={signIn}>
						Continue with Google
					</button>
					{(failed || error) && (
						<p role="alert" className="error">
							Could not sign in. Please try again.
						</p>
					)}
				</section>
			)}
		</main>
	);
}
