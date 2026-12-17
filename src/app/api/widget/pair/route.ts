import { db } from '@/db';
import { verification } from '@/db/schema';
import { credential, presented, reply, widgetId } from '../access';

export async function POST(request: Request) {
	const match = presented(request, 'pair');
	const invalid = () => reply({ error: 'Invalid or expired code' }, 401);
	if (!match) return invalid();
	const { secret, identifier, expiresAt } = credential('save');
	try {
		// Consume the code and swap credentials together. A failed exchange
		// rolls back both operations and keeps the existing connection valid.
		const paired = await db.transaction(async (tx) => {
			const [pending] = await tx
				.delete(verification)
				.where(match)
				.returning({ userId: verification.value });
			if (!pending) return false;
			await tx
				.insert(verification)
				.values({
					id: widgetId(pending.userId, 'save'),
					identifier,
					value: pending.userId,
					expiresAt,
				})
				.onConflictDoUpdate({
					target: verification.id,
					set: { identifier, expiresAt, updatedAt: new Date() },
				});
			return true;
		});
		return paired
			? reply({ token: secret, expiresAt: expiresAt.toISOString() })
			: invalid();
	} catch {
		return reply({ error: 'Could not pair the widget' }, 503);
	}
}
