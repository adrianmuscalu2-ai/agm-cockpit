import { createHash } from 'node:crypto';

type Turn = { role: 'user' | 'assistant'; text: string };
type Boundary = { companyId: string; userId: string; moduleId: string; tripId?: string; operationalCaseId?: string; situationId?: string; savedPlanId?: string };
type Snapshot = { turns: Turn[]; expiresAt: number };

/** Ephemeral continuity, not a durable task store or execution receipt.
 * Client history is only a lookup key: its contents never become model context.
 * Only successful ordinary provider conversations may be remembered here.
 */
export class ConversationContinuity {
  private readonly snapshots = new Map<string, Snapshot>();
  constructor(private readonly now = Date.now, private readonly capacity = 128, private readonly ttlMs = 30 * 60_000) {}

  restore(boundary: Boundary, history: readonly Turn[]): Turn[] {
    this.expire();
    const pair = history.slice(-2);
    if (pair.length !== 2 || pair[0].role !== 'user' || pair[1].role !== 'assistant') return [];
    const found = this.snapshots.get(this.key(boundary, history.slice(-20)));
    return found?.turns.map(turn => ({ ...turn })) ?? [];
  }

  remember(boundary: Boundary, previous: readonly Turn[], question: string, answer: string, observedHistory: readonly Turn[] = previous): void {
    this.expire();
    const pair: Turn[] = [{ role: 'user', text: question }, { role: 'assistant', text: answer }];
    // Never truncate the latest exchange into a misleading statement.
    if (question.length + answer.length > 16_000 || this.capacity < 1) return;
    const turns = [...previous, ...pair].slice(-20).map(turn => ({ ...turn }));
    while (turns.length > 2 && turns.reduce((size, turn) => size + turn.text.length, 0) > 16_000) turns.splice(0, 2);
    const key = this.key(boundary, [...observedHistory, ...pair].slice(-20));
    this.snapshots.delete(key);
    this.snapshots.set(key, { turns, expiresAt: this.now() + this.ttlMs });
    while (this.snapshots.size > this.capacity) this.snapshots.delete(this.snapshots.keys().next().value!);
  }

  private key(boundary: Boundary, pair: readonly Turn[]) {
    return createHash('sha256').update(JSON.stringify([
      boundary.companyId, boundary.userId, boundary.moduleId,
      boundary.tripId ?? null, boundary.operationalCaseId ?? null, boundary.situationId ?? null,
      boundary.savedPlanId ?? null,
      pair.map(turn => [turn.role, turn.text]),
    ])).digest('hex');
  }

  private expire() {
    const now = this.now();
    for (const [key, snapshot] of this.snapshots) if (snapshot.expiresAt <= now) this.snapshots.delete(key);
  }
}
