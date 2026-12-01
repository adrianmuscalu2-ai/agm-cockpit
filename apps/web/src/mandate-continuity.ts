export type ContinuityTerminal = 'PASS' | 'FAIL' | 'REAL_BLOCKER' | 'REVIEW_REQUIRED' | 'INSUFFICIENT_EVIDENCE' | 'AUTHORITY_LIMIT';
export type ContinuityDecision =
  | { action: 'CONTINUE'; realBlocker: false; taskRemaining: true }
  | { action: 'TERMINATE'; state: ContinuityTerminal };

export type ContinuityStep<T> = { decision: ContinuityDecision; task?: T };

/** CONTINUE is executable work, never a terminal result. */
export async function runMandateContinuously<T>(next: () => Promise<ContinuityStep<T> | undefined>, execute: (task: T) => Promise<void>): Promise<ContinuityTerminal> {
  for (;;) {
    const step = await next();
    if (!step) return 'INSUFFICIENT_EVIDENCE';
    if (step.decision.action === 'TERMINATE') return step.decision.state;
    if (!step.decision.taskRemaining || step.decision.realBlocker) return 'REAL_BLOCKER';
    if (!step.task) return 'INSUFFICIENT_EVIDENCE';
    await execute(step.task);
  }
}
