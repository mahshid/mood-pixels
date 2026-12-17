'use client';

import Link from 'next/link';
import { useState } from 'react';
import { authClient } from '../lib/auth-client';
import MoodFace from '../ui/MoodFace';

import Pairing from './Pairing';

export default function WidgetSetup() {
	const { data: session, isPending, error } = authClient.useSession();
	const [failed, setFailed] = useState(false);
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
				Tap a face to save today’s mood and its usual energy level. If you’ve
				already checked in, your entry stays as it is.
			</p>
			<ol className="mb-5 list-decimal space-y-3 pl-5 text-sm leading-6">
				<li>
					On iOS 17 or later, update{' '}
					<a
						className="underline"
						href="https://apps.apple.com/app/id1405459188"
					>
						Scriptable
					</a>
					.{' '}
					<a
						className="underline font-semibold"
						href="/Mood-Pixels-Direct.scriptable"
						download
					>
						Download Mood Pixels Direct
					</a>{' '}
					and open the file in Scriptable.
				</li>
				<li>
					Get a code below and copy it. Run <strong>Mood Pixels Direct</strong>{' '}
					in Scriptable, choose <strong>Paste pairing code</strong> and paste
					it.
				</li>
				<li>
					Add a small or medium Scriptable widget to your Home Screen. Hold it,
					choose <strong>Edit Widget</strong> and select{' '}
					<strong>Mood Pixels Direct</strong>.
				</li>
			</ol>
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
