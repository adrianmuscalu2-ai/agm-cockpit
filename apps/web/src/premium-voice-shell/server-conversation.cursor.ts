type Turn = { role: 'user' | 'assistant'; text: string; occurredAt?: string };
type Request = { moduleId: string; tripId?: string; operationalCaseId?: string; situationId?: string; savedPlanId?: string; confirmedText: string; history: readonly Turn[] };
type Snapshot = { boundary: string; expiresAt: number; turns: Turn[] };
type Storage = Pick<globalThis.Storage, 'getItem'> & Partial<Pick<globalThis.Storage, 'setItem' | 'removeItem'>>;

/** Lookup cursor only. The API still restores exclusively its own observed turns. */
export class ServerConversationCursor {
  private memory = new Map<string, Snapshot>();
  constructor(private readonly storage: Storage, private readonly apiBase: string, private readonly now = Date.now) {}

  historyFor(request: Request, token: string | null): readonly Turn[] {
    const identity = this.identity(token);
    const boundary = this.boundary(request);
    const key = `${identity ?? 'memory-only'}:${boundary}`;
    let snapshot = this.memory.get(key);
    if (!snapshot && identity) {
      try { snapshot = JSON.parse(this.storage.getItem(identity) ?? 'null') as Snapshot | undefined; } catch { /* no cursor */ }
    }
    if (!snapshot || snapshot.boundary !== boundary || !Number.isFinite(snapshot.expiresAt) || snapshot.expiresAt <= this.now() || snapshot.expiresAt > this.now() + 1800000
      || !Array.isArray(snapshot.turns) || snapshot.turns.length > 20 || !snapshot.turns.every(t => t && ['user', 'assistant'].includes(t.role) && typeof t.text === 'string' && t.text.length <= 12000)) return request.history;
    return snapshot.turns.map(t => ({ ...t }));
  }

  remember(request: Request, answer: string, token: string | null): void {
    if (answer.length > 12000) return;
    const identity = this.identity(token);
    const boundary = this.boundary(request);
    const turns: Turn[] = [...request.history, { role: 'user' as const, text: request.confirmedText }, { role: 'assistant' as const, text: answer }].slice(-20);
    const snapshot = { boundary, expiresAt: this.now() + 1800000, turns };
    const key = `${identity ?? 'memory-only'}:${boundary}`;
    this.memory.delete(key); this.memory.set(key, snapshot);
    while (this.memory.size > 8) this.memory.delete(this.memory.keys().next().value!);
    if (identity) { try { this.storage.setItem?.(identity, JSON.stringify(snapshot)); } catch { /* memory remains available */ } }
  }

  private identity(token: string | null): string | null {
    try {
      const part = token?.split('.')[1]; if (!part) return null;
      const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
      if (typeof claims.sub !== 'string' || typeof claims.companyId !== 'string') return null;
      // Claims namespace local storage; they never grant access or execution authority.
      return 'agma.server-conversation.v1:' + JSON.stringify([this.apiBase, claims.companyId, claims.sub]);
    } catch { return null; }
  }
  private boundary(request: Request): string {
    return JSON.stringify([request.moduleId, request.tripId ?? null, request.operationalCaseId ?? null, request.situationId ?? null, request.savedPlanId ?? null]);
  }
}
