import { assertSessionStart, type SessionStartRecord } from './mandatory-session-mandate-lifecycle';

export type AutomationTaskStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'CHECKPOINT'
  | 'COMPLETED'
  | 'FAILED_RETRYABLE'
  | 'RETRY'
  | 'BLOCKED';

export type AutomationBlockReason = 'AUTH_REQUIRED' | 'POLICY_REQUIRED' | 'DEPENDENCY_BLOCKED' | 'UNKNOWN';

export type AutomationPlanStatus = 'RUNNING' | 'COMPLETED' | 'CONTINUE_INDEPENDENT_TASKS' | 'BLOCKED';

export type AutomationTaskRecord = {
  taskId: string;
  mandateId?: string;
  executorId?: string;
  authority?: string;
  protocolVersion?: string;
  protocolSource?: string;
  status: AutomationTaskStatus;
  attempts: number;
  checkpoint?: string;
  result?: 'PASS' | 'FAIL' | 'BLOCKED' | 'UNKNOWN';
  evidenceRef?: string;
  outputRef?: string;
  lastError?: string;
  blockedReason?: AutomationBlockReason;
  updatedAt: string;
  completedAt?: string;
};

export type AutomationStore = Pick<Storage, 'getItem' | 'setItem'>;
export const AGM_AUTONOMOUS_PROTOCOL_SEQUENCE = [
  'READ-ONLY', 'KNOWN-GOOD', 'ROOT CAUSE', 'MINIMAL PATCH', 'STATIC PASS',
  'RUNTIME PASS', 'HEALTH PASS', 'STABILITY', 'RESTART TEST', 'FINAL VERDICT',
] as const;
export type AutomationProtocol = {
  version: 'AGM_Protocol_Operational_Autonom_v1.0';
  source: string;
  sequence: readonly string[];
};
export type AutomationMandate = { mandateId: string; approvedBy: string; authority: string; protocol: AutomationProtocol; sessionStart: SessionStartRecord };
export type RunnerMode = 'TEST_ONLY' | 'RECOVERY_ONLY' | 'BREAK_GLASS' | 'OPERATIONAL_GOVERNED' | 'INVALID';
export type AutomationTaskContext = { taskId: string; attempt: number; checkpoint?: string; mandateId?: string; executorId?: string; authority?: string };
export type AutomationTaskResult = { checkpoint?: string; result?: AutomationTaskRecord['result']; evidenceRef?: string; outputRef?: string };
export type AutomationTask = {
  taskId: string;
  executorId?: string;
  authority?: string;
  dependsOn?: string[];
  maxRetries?: number;
  run: (context: AutomationTaskContext) => Promise<AutomationTaskResult | void>;
};

export class RetryableAutomationError extends Error {
  readonly retryable = true;
}

export class BlockedAutomationError extends Error {
  readonly blocked = true;
}

/** A privileged task is paused without persisting a PIN, bearer, or session. */
export class AuthRequiredAutomationError extends BlockedAutomationError {
  readonly authRequired = true;
}

export type AutomationPlanResult = {
  status: AutomationPlanStatus;
  records: AutomationTaskRecord[];
  resumed: string[];
  skipped: string[];
};

function now() { return new Date().toISOString(); }

export class TurnAutonomousRunner {
  private readonly records = new Map<string, AutomationTaskRecord>();
  private readonly tasks = new Map<string, AutomationTask>();
  private readonly resumed: string[] = [];
  private readonly skipped: string[] = [];

  constructor(private readonly store: AutomationStore, private readonly storageKey: string, private readonly mandate?: AutomationMandate, private readonly mode: RunnerMode = mandate ? 'OPERATIONAL_GOVERNED' : 'INVALID') {
    if (!mandate && !['TEST_ONLY', 'RECOVERY_ONLY', 'BREAK_GLASS'].includes(mode)) {
      throw new BlockedAutomationError('RUNNER_MODE_NOT_AUTHORIZED');
    }
    if (mandate && mode !== 'OPERATIONAL_GOVERNED') {
      throw new BlockedAutomationError('MANDATE_RUNNER_MODE_MISMATCH');
    }
    if (mandate) {
      assertSessionStart(mandate.sessionStart);
      const validSequence = mandate.protocol?.sequence?.length === AGM_AUTONOMOUS_PROTOCOL_SEQUENCE.length
        && mandate.protocol.sequence.every((step, index) => step === AGM_AUTONOMOUS_PROTOCOL_SEQUENCE[index]);
      const validSource = /AGM_Protocol_Operational_Autonom_v1\.0\.(txt|docx)$/i.test(mandate.protocol?.source ?? '');
      if (mandate.protocol?.version !== 'AGM_Protocol_Operational_Autonom_v1.0' || !validSequence || !validSource) {
        throw new BlockedAutomationError('PROTOCOL_PREFLIGHT_REQUIRED');
      }
    }
  }

  register(tasks: readonly AutomationTask[]) {
    for (const task of tasks) {
      if (this.tasks.has(task.taskId)) throw new Error(`DUPLICATE_TASK:${task.taskId}`);
      this.tasks.set(task.taskId, task);
    }
    this.load();
    return this;
  }

  private load() {
    const raw = this.store.getItem(this.storageKey);
    if (!raw) return;
    const parsed = JSON.parse(raw) as AutomationTaskRecord[];
    for (const record of parsed) {
      if (!this.tasks.has(record.taskId)) continue;
      // A process that stopped after RUNNING/RETRY must resume from its last
      // durable checkpoint; it must never be treated as completed.
      if (record.status === 'RUNNING' || record.status === 'RETRY') {
        this.records.set(record.taskId, { ...record, status: 'PENDING', updatedAt: now() });
      } else {
        this.records.set(record.taskId, record);
      }
    }
    this.persist();
  }

  private persist() {
    this.store.setItem(this.storageKey, JSON.stringify([...this.records.values()]));
  }

  private record(taskId: string, patch: Partial<AutomationTaskRecord>): AutomationTaskRecord {
    const next = { taskId, status: 'PENDING' as AutomationTaskStatus, attempts: 0, updatedAt: now(), ...this.records.get(taskId), ...patch };
    this.records.set(taskId, next);
    this.persist();
    return next;
  }

  resume(taskId: string) {
    const current = this.records.get(taskId);
    if (!current || current.status !== 'BLOCKED') return false;
    this.record(taskId, { status: 'PENDING', lastError: undefined, updatedAt: now() });
    this.resumed.push(taskId);
    return true;
  }

  /** Called by the official session adapter after it validates a fresh session. */
  resumeAuthorized(taskId: string) {
    const current = this.records.get(taskId);
    if (!current || current.status !== 'BLOCKED' || current.blockedReason !== 'AUTH_REQUIRED') return false;
    return this.resume(taskId);
  }

  private dependencyState(task: AutomationTask) {
    return (task.dependsOn ?? []).map((id) => this.records.get(id));
  }

  private async execute(task: AutomationTask) {
    const existing = this.records.get(task.taskId);
    if (existing?.status === 'COMPLETED') {
      this.skipped.push(task.taskId);
      return;
    }
    const maxRetries = task.maxRetries ?? 2;
    const attempts = existing?.attempts ?? 0;
    if (existing?.status === 'BLOCKED') return;
    const nextAttempt = attempts + 1;
    this.record(task.taskId, { status: 'RUNNING', attempts: nextAttempt, mandateId: this.mandate?.mandateId, executorId: task.executorId, authority: task.authority ?? this.mandate?.authority, protocolVersion: this.mandate?.protocol.version, protocolSource: this.mandate?.protocol.source, updatedAt: now() });
    try {
      const result = await task.run({ taskId: task.taskId, attempt: nextAttempt, checkpoint: existing?.checkpoint, mandateId: this.mandate?.mandateId, executorId: task.executorId, authority: task.authority ?? this.mandate?.authority });
      if (this.mandate && !result?.evidenceRef?.trim()) throw new BlockedAutomationError('EVIDENCE_REQUIRED_FOR_MANDATED_TASK');
      this.record(task.taskId, { status: 'CHECKPOINT', checkpoint: result?.checkpoint ?? existing?.checkpoint, result: result?.result ?? 'PASS', evidenceRef: result?.evidenceRef, outputRef: result?.outputRef, updatedAt: now() });
      this.record(task.taskId, { status: 'COMPLETED', completedAt: now(), updatedAt: now() });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const isRetryable = error instanceof RetryableAutomationError || Boolean((error as { retryable?: boolean })?.retryable);
      const isBlocked = error instanceof BlockedAutomationError || Boolean((error as { blocked?: boolean })?.blocked);
      const isAuthRequired = error instanceof AuthRequiredAutomationError || Boolean((error as { authRequired?: boolean })?.authRequired);
      if (isRetryable && nextAttempt <= maxRetries) {
        this.record(task.taskId, { status: 'FAILED_RETRYABLE', lastError: message, updatedAt: now() });
        this.record(task.taskId, { status: 'RETRY', updatedAt: now() });
        await this.execute(task);
        return;
      }
      this.record(task.taskId, {
        status: 'BLOCKED',
        lastError: isBlocked ? `AUTH_OR_POLICY_REQUIRED:${message}` : message,
        blockedReason: isAuthRequired ? 'AUTH_REQUIRED' : isBlocked ? 'POLICY_REQUIRED' : 'UNKNOWN',
        updatedAt: now(),
      });
    }
  }

  async run(): Promise<AutomationPlanResult> {
    const taskList = [...this.tasks.values()];
    const roundsLimit = Math.max(1, taskList.length * 2);
    for (let round = 0; round < roundsLimit; round += 1) {
      let progressed = false;
      for (const task of taskList) {
        const current = this.records.get(task.taskId);
        if (current?.status === 'COMPLETED') { this.skipped.push(task.taskId); continue; }
        if (current?.status === 'BLOCKED') continue;
        const dependencies = this.dependencyState(task);
        if (dependencies.some((record) => record?.status === 'BLOCKED')) {
          this.record(task.taskId, { status: 'BLOCKED', blockedReason: 'DEPENDENCY_BLOCKED', lastError: 'DEPENDENCY_BLOCKED', updatedAt: now() });
          progressed = true;
          continue;
        }
        if (dependencies.some((record) => record?.status !== 'COMPLETED')) continue;
        await this.execute(task);
        progressed = true;
      }
      if ([...this.tasks.keys()].every((id) => this.records.get(id)?.status === 'COMPLETED' || this.records.get(id)?.status === 'BLOCKED')) break;
      if (!progressed) break;
    }
    const records = [...this.records.values()];
    const blocked = records.some((record) => record.status === 'BLOCKED');
    const completed = records.length === taskList.length && records.every((record) => record.status === 'COMPLETED');
    return { status: completed ? 'COMPLETED' : blocked ? 'CONTINUE_INDEPENDENT_TASKS' : 'RUNNING', records, resumed: [...this.resumed], skipped: [...this.skipped] };
  }
}

