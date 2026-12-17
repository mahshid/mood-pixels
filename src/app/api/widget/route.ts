import { and, eq, gt, inArray, like } from 'drizzle-orm';
import { requireUser } from '@/app/lib/require-user';
import { db } from '@/db';
import { verification } from '@/db/schema';
import { editZone, issueCode, reply, widgetId, withEditZone } from './access';

export async function GET(request: Request) {
	const account = await requireUser(request);
	if (!account.ok) return account.response;
	const active = widgetId(account.userId, 'save');
	const pending = widgetId(account.userId, 'pair');
	try {
		const rows = await db
			.select({
				id: verification.id,
				expiresAt: verification.expiresAt,
				grant: verification.identifier,
			})
			.from(verification)
			.where(
				and(
					inArray(verification.id, [active, pending]),
					eq(verification.value, account.userId),
					like(verification.identifier, 'mood-widget:%'),
					gt(verification.expiresAt, new Date())
				)
			);
		// Only the original POST response may contain a code.
		const expiry = (id: string) =>
			rows.find((row) => row.id === id)?.expiresAt.toISOString() ?? '';
		return reply({
			connectedUntil: expiry(active),
			editZone: editZone(rows.find((row) => row.id === active)?.grant ?? ''),
			codeUntil: expiry(pending),
		});
	} catch {
		return reply({ error: 'Could not check widget status' }, 503);
	}
}

async function manage(request: Request) {
	const origin = new URL(process.env.BETTER_AUTH_URL || request.url).origin;
	if (
		request.headers.get('origin') !== origin ||
		request.headers.get('x-mood-widget') !== 'manage'
	) {
		return reply({ error: 'Invalid origin' }, 403);
	}
	const account = await requireUser(request);
	if (!account.ok) return account.response;
	try {
		if (request.method === 'DELETE') {
			// Lock in the same order as the pairing transaction.
			await db.transaction(async (tx) => {
				for (const kind of ['pair', 'save'] as const) {
					await tx
						.delete(verification)
						.where(eq(verification.id, widgetId(account.userId, kind)));
				}
			});
			return reply({ disconnected: true });
		}
		const zone = request.headers.get('x-mood-edit-zone') ?? '';
		if (zone) {
			try {
				if (zone.length > 80 || zone.includes('|')) throw new RangeError();
				new Intl.DateTimeFormat('en', { timeZone: zone });
			} catch {
				return reply({ error: 'Invalid time zone' }, 400);
			}
		}
		if (request.method === 'PATCH') {
			const until = request.headers.get('x-widget-expiry');
			if (!until || !Number.isFinite(Date.parse(until)))
				return reply({ error: 'Missing connection' }, 400);
			const changed = await db.transaction(async (tx) => {
				const [current] = await tx
					.select({ identifier: verification.identifier })
					.from(verification)
					.where(
						and(
							eq(verification.id, widgetId(account.userId, 'save')),
							eq(verification.value, account.userId),
							eq(verification.expiresAt, new Date(until)),
							gt(verification.expiresAt, new Date()),
							like(verification.identifier, 'mood-widget:save:%')
						)
					)
					.for('update');
				if (!current) return false;
				await tx
					.update(verification)
					.set({
						identifier: withEditZone(current.identifier, zone),
						updatedAt: new Date(),
					})
					.where(eq(verification.id, widgetId(account.userId, 'save')));
				return true;
			});
			return changed
				? reply({ editZone: zone })
				: reply({ error: 'Connection changed. Refresh and try again.' }, 409);
		}
		return reply(await issueCode(account.userId, zone), 201);
	} catch {
		return reply({ error: 'Could not update the widget connection' }, 503);
	}
}

export { manage as POST, manage as PATCH, manage as DELETE };
