import { eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { energyByMood } from '@/app/lib/mood-defaults';
import { db } from '@/db';
import { moodEntries, moodEnum, user, verification } from '@/db/schema';
import { editZone, presented, reply } from '../access';

const checkIn = z.strictObject({
	mood: z.enum(moodEnum.enumValues),
	entryDate: z.iso.date(),
	// JavaScript's getTimezoneOffset() is UTC minus local time in minutes.
	offset: z.number().int().min(-840).max(720),
});

export async function POST(request: Request) {
	const match = presented(request, 'save');
	const invalid = () => reply({ error: 'Pair your widget again' }, 401);
	if (!match) return invalid();
	const result = checkIn.safeParse(await request.json().catch(() => null));
	if (!result.success) return reply({ error: 'Invalid check-in' }, 400);
	const { mood, entryDate, offset } = result.data;
	const now = new Date();
	const today = new Date(now.getTime() - offset * 60_000)
		.toISOString()
		.slice(0, 10);
	if (entryDate !== today)
		return reply({ error: 'Refresh the widget for today' }, 422);

	try {
		// Hold the credential until the insert completes so disconnect and save cannot cross.
		return await db.transaction(async (tx) => {
			const [owner] = await tx
				.select({ id: user.id, grant: verification.identifier })
				.from(verification)
				.innerJoin(user, eq(user.id, verification.value))
				.where(match)
				.limit(1)
				.for('share', { of: verification });
			if (!owner) return invalid();
			const zone = editZone(owner.grant);
			if (zone) {
				const localDay = new Intl.DateTimeFormat('sv-SE', {
					timeZone: zone,
					year: 'numeric',
					month: '2-digit',
					day: '2-digit',
				}).format(now);
				if (entryDate !== localDay)
					return reply({ error: 'Check your widget time zone' }, 422);
			}
			const target = [moodEntries.userId, moodEntries.entryDate];
			const insert = tx.insert(moodEntries).values({
				userId: owner.id,
				entryDate,
				mood,
				energy: energyByMood[mood],
			});
			if (zone) {
				// A repeated tap is a no-op. Never replace energy or the user's nudge.
				await insert.onConflictDoUpdate({
					target,
					set: { mood, updatedAt: now },
					setWhere: ne(moodEntries.mood, mood),
				});
				// Existing Android and Scriptable clients only move the checkmark on 201.
				return reply({ saved: true }, 201);
			}
			const [created] = await insert
				.onConflictDoNothing({ target })
				.returning({ id: moodEntries.id });
			return created
				? reply({ saved: true }, 201)
				: reply({ alreadySaved: true }, 409);
		});
	} catch {
		return reply({ error: 'Could not save today' }, 503);
	}
}
