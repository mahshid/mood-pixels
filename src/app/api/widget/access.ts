import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { db } from '@/db';
import { verification } from '@/db/schema';

// A pending replacement and an active connection have separate lifetimes.
const prefix = { pair: 'mood-pair:', save: 'mood-widget:' };

export function widgetId(userId: string, kind: 'pair' | 'save') {
	return prefix[kind] + userId;
}

export function credential(kind: 'pair' | 'save') {
	const secret = randomBytes(kind === 'pair' ? 18 : 32).toString('base64url');
	return {
		secret,
		identifier: fingerprint(kind, secret),
		expiresAt: new Date(
			Date.now() + (kind === 'pair' ? 10 * 60_000 : 90 * 86_400_000)
		),
	};
}

function fingerprint(kind: 'pair' | 'save', secret: string) {
	return (
		'mood-widget:' +
		kind +
		':' +
		createHash('sha256').update(secret).digest('hex')
	);
}

export function presented(request: Request, kind: 'pair' | 'save') {
	const secret = /^Bearer ([A-Za-z0-9_-]+)$/.exec(
		request.headers.get('authorization') ?? ''
	)?.[1];
	if (secret?.length !== (kind === 'pair' ? 24 : 43)) return null;
	return and(
		eq(verification.identifier, fingerprint(kind, secret)),
		eq(verification.id, sql`${prefix[kind]} || ${verification.value}`),
		gt(verification.expiresAt, new Date())
	);
}

export async function issueCode(userId: string) {
	const { secret, identifier, expiresAt } = credential('pair');
	await db
		.insert(verification)
		.values({
			id: widgetId(userId, 'pair'),
			identifier,
			value: userId,
			expiresAt,
		})
		.onConflictDoUpdate({
			target: verification.id,
			set: { identifier, expiresAt, updatedAt: new Date() },
		});
	return { code: secret, expiresAt: expiresAt.toISOString() };
}

export function reply(data: Record<string, string | boolean>, status = 200) {
	return Response.json(data, {
		status,
		headers: { 'Cache-Control': 'private, no-store' },
	});
}
