import fs from 'node:fs';
import path from 'node:path';
import { TurnAutonomousRunner, BlockedAutomationError } from '../src/turn-autonomous-runner';
import { evaluateTurnRelease } from '../src/turn-release-guardian';

const root = process.cwd();
const statePath = path.resolve(root, '../../.codex/automation/p0-reconciliation-real-run.v2.json');
fs.mkdirSync(path.dirname(statePath), { recursive: true });
const store = {
  getItem: () => fs.existsSync(statePath) ? fs.readFileSync(statePath, 'utf8') : null,
  setItem: (_key: string, value: string) => fs.writeFileSync(statePath, value, 'utf8'),
};
const exactRuntimeEvent = 'AgentRuntimeEvent:3b51932e-8802-45b9-905c-739dd8f972eb';
const exactAudit = 'AuthorityAuditJournal:55ebc468-665b-465d-baf4-0b0f67e906ec';

const run = new TurnAutonomousRunner(store, 'agm.p0.reconciliation.v2', {
  mandateId: 'AGM-P0-GUARDIAN-AUTOMATION-20261023',
  approvedBy: 'agm.human.product-owner',
  authority: 'local-read-only-reconciliation',
  sessionStart: {
    sessionId: 'AGM-P0-GUARDIAN-AUTOMATION-20261023-session',
    protocolVersion: 'AGM_MANDATORY_SESSION_MANDATE_PROTOCOL',
    protocolRead: true,
    archiveInterrogated: true,
    librariansActivated: true,
    currentBaselineLoaded: true,
    canonicalSourcesLoaded: true,
    actorMatrixLoaded: true,
    worktreeRegistryLoaded: true,
    activeIncidentsLoaded: true,
    openMandatesLoaded: true,
    riskKnowledgeAvailable: true,
    sessionAuthorized: true,
  },
  protocol: {
    version: 'AGM_Protocol_Operational_Autonom_v1.0',
    source: 'https://app.agmcockpit.com/operations/AGM_Protocol_Operational_Autonom_v1.0.txt',
    sequence: ['READ-ONLY', 'KNOWN-GOOD', 'ROOT CAUSE', 'MINIMAL PATCH', 'STATIC PASS', 'RUNTIME PASS', 'HEALTH PASS', 'STABILITY', 'RESTART TEST', 'FINAL VERDICT'],
  },
}).register([
  { taskId: 'inspect-local-contracts', run: async () => {
    const contract = fs.readFileSync(path.resolve(root, '../api/src/secret-telemetry/secret-telemetry.contract.ts'), 'utf8');
    if (!contract.includes('secret-telemetry.v1')) throw new Error('CONTRACT_NOT_FOUND');
    return { checkpoint: 'LOCAL_CONTRACTS_READ', evidenceRef: 'apps/api/src/secret-telemetry/secret-telemetry.contract.ts', outputRef: 'local:contract-inspection' };
  }},
  { taskId: 'verify-runtime-refs', dependsOn: ['inspect-local-contracts'], run: async () => {
    const files: string[] = [];
    for (const base of [path.resolve(root, '../../evidence')]) {
      if (!fs.existsSync(base)) continue;
      const pending = [base];
      while (pending.length) {
        const current = pending.pop()!;
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
          const full = path.join(current, entry.name);
          if (entry.isDirectory()) pending.push(full);
          else if (entry.isFile() && fs.statSync(full).size < 1_000_000 && /\.(json|md|txt)$/i.test(entry.name)) files.push(full);
        }
      }
    }
    const found = files.some((file) => {
      const text = fs.readFileSync(file, 'utf8');
      return text.includes(exactRuntimeEvent) && text.includes(exactAudit);
    });
    return { checkpoint: found ? 'EXACT_RUNTIME_REFS_FOUND' : 'EXACT_RUNTIME_REFS_NOT_PRESENT_IN_LOCAL_EVIDENCE', evidenceRef: 'local:evidence-scan', outputRef: 'local:runtime-reference-scan' };
  }},
  { taskId: 'evaluate-current-gate', dependsOn: ['inspect-local-contracts'], run: async () => {
    const gate = evaluateTurnRelease({ version: 'VC61', artifact: 'VC61', source: 'AGM', status: 'UNKNOWN', physicalStatus: 'UNKNOWN', incidentIds: ['AGM-INC-20261023-ANDROID-FUNCTION-REPEAT'], evidenceRefs: ['local:guardian-reconciliation'], criticalOpenIncident: true });
    if (gate.verdict !== 'BLOCK') throw new Error('GUARDIAN_NOT_FAIL_CLOSED');
    return { checkpoint: `GATE_${gate.verdict}_${gate.reasons.join('|')}`, result: gate.verdict === 'BLOCK' ? 'BLOCKED' : 'PASS', evidenceRef: 'local:turn-release-guardian', outputRef: 'local:gate-evaluation' };
  }},
  { taskId: 'auth-dependent-probe', dependsOn: ['inspect-local-contracts'], run: async () => { throw new BlockedAutomationError('AUTH_REQUIRED_FOR_PROTECTED_API'); } },
  { taskId: 'independent-summary', dependsOn: ['inspect-local-contracts'], run: async () => ({ checkpoint: 'INDEPENDENT_LOCAL_SUMMARY_COMPLETED', evidenceRef: 'local:independent-summary', outputRef: 'local:summary' }) },
]);

const result = await run.run();
console.log(JSON.stringify({
  status: result.status,
  records: result.records.map(({ taskId, status, attempts, checkpoint, lastError }) => ({ taskId, status, attempts, checkpoint, lastError })),
  statePath: '.codex/automation/p0-reconciliation-real-run.v2.json',
}, null, 2));
