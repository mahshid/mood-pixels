import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { energyByMood } from '@/app/lib/mood-defaults';
import { db } from '@/db';
import { moodEntries, moodEnum, user, verification } from '@/db/schema';
import { presented, reply } from '../access';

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
	const today = new Date(Date.now() - offset * 60_000)
		.toISOString()
		.slice(0, 10);
	if (entryDate !== today)
		return reply({ error: 'Refresh the widget for today' }, 422);

	try {
		// Hold the credential until the insert completes so disconnect and save cannot cross.
		return await db.transaction(async (tx) => {
			const [owner] = await tx
				.select({ id: user.id })
				.from(verification)
				.innerJoin(user, eq(user.id, verification.value))
				.where(match)
				.limit(1)
				.for('share', { of: verification });
			if (!owner) return invalid();
			const [created] = await tx
				.insert(moodEntries)
				.values({
					userId: owner.id,
					entryDate,
					mood,
					energy: energyByMood[mood],
				})
				.onConflictDoNothing({
					target: [moodEntries.userId, moodEntries.entryDate],
				})
				.returning({ id: moodEntries.id });
			return created
				? reply({ saved: true }, 201)
				: reply({ alreadySaved: true }, 409);
		});
	} catch {
		return reply({ error: 'Could not save today' }, 503);
	}
}
