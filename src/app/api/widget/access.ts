import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, like, or, sql } from 'drizzle-orm';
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

// A missing suffix preserves the original create-only grant. The authenticated
// browser chooses the time zone so the widget cannot choose another day to edit.
export function editZone(identifier: string) {
	return identifier.split('|')[1] ?? '';
}

export function withEditZone(identifier: string, zone: string) {
	const digest = identifier.split('|')[0];
	return zone ? digest + '|' + zone : digest;
}

export function presented(request: Request, kind: 'pair' | 'save') {
	const secret = /^Bearer ([A-Za-z0-9_-]+)$/.exec(
		request.headers.get('authorization') ?? ''
	)?.[1];
	if (secret?.length !== (kind === 'pair' ? 24 : 43)) return null;
	const digest = fingerprint(kind, secret);
	return and(
		or(
			eq(verification.identifier, digest),
			like(verification.identifier, digest + '|%')
		),
		eq(verification.id, sql`${prefix[kind]} || ${verification.value}`),
		gt(verification.expiresAt, new Date())
	);
}

export async function issueCode(userId: string, zone: string) {
	const { secret, identifier: digest, expiresAt } = credential('pair');
	const identifier = withEditZone(digest, zone);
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
