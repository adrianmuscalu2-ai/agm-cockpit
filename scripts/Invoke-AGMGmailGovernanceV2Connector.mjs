import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const proposalId = 'AGM-GMAIL-OAUTH-READ-RECOVERY-20261126';
const execute = process.argv.includes('--execute');
const decideAccepted = process.argv.includes('--decide-accepted');
const validatorActorId = 'premium.architecture-inspector';
const approverActorId = 'turn-commander-adrian';
const validatorPrincipalId = '3bca0eb6-2051-4c35-89d4-cafe5082c3ab';
const approverPrincipalId = '37d288a2-169b-4532-84b5-6479bd89d581';

const remoteCode = `
const { PrismaClient } = require('@prisma/client');
const { GovernanceV2RuntimeService } = require('./apps/api/dist/governance-v2/governance-v2.runtime.js');
const { GovernanceV2Persistence } = require('./apps/api/dist/governance-v2/governance-v2.persistence.js');

(async () => {
  const prisma = new PrismaClient();
  const runtime = new GovernanceV2RuntimeService(new GovernanceV2Persistence(prisma));
  try {
    const proposal = await runtime.readProposal(${JSON.stringify(proposalId)});
    if (!proposal) throw new Error('PROPOSAL_NOT_FOUND');

    const validator = await runtime.readGovernanceActor(${JSON.stringify(validatorActorId)});
    const approver = await runtime.readGovernanceActor(${JSON.stringify(approverActorId)});
    const validatorBinding = await runtime.readActorIdentityBinding('MACHINE_IDENTITY', ${JSON.stringify(validatorPrincipalId)});
    const approverBinding = await runtime.readActorIdentityBinding('HUMAN_USER', ${JSON.stringify(approverPrincipalId)});

    const validatorRoles = Array.isArray(validator?.roles) ? validator.roles : [];
    const approverRoles = Array.isArray(approver?.roles) ? approver.roles : [];
    if (validator?.status !== 'ACTIVE' || !validatorRoles.includes('VALIDATOR') ||
        validatorBinding?.status !== 'BOUND' || validatorBinding.actor_id !== ${JSON.stringify(validatorActorId)} ||
        approver?.status !== 'ACTIVE' || !approverRoles.includes('APPROVER') ||
        approverBinding?.status !== 'BOUND' || approverBinding.actor_id !== ${JSON.stringify(approverActorId)}) {
      throw new Error('GOVERNANCE_ACTOR_CHAIN_UNAUTHORIZED');
    }

    const assessed = await prisma.$queryRawUnsafe(
      'SELECT assessment_id, verdict, generated_at, evidence_strength, confidence FROM agm_governance.risk_knowledge_assessments WHERE proposal_id=$1 LIMIT 2',
      ${JSON.stringify(proposalId)}
    );
    let assessment = assessed[0] ?? null;
    let assessmentCreated = false;

    if (${execute ? 'true' : 'false'} && !assessment) {
      assessment = await runtime.assessStructuralChange({
        assessmentId: 'gmail-oauth-read-recovery-rk-20261126',
        proposalId: ${JSON.stringify(proposalId)},
        scope: 'AGM-GMAIL-OAUTH-READ-RECOVERY-20261126',
        query: 'Gmail OAuth read-only recovery',
        affectedComponents: ['Gmail OAuth credential custody', 'Gmail REST profile and bounded mailbox read'],
        canonicalFacts: [
          'OWNER confirmed Google Cloud project agm-cockpit-local-validation',
          'OWNER confirmed Desktop OAuth client and Testing test user',
          'Existing production proposal is DRAFT',
          'Probe is limited to gmail.readonly and one recent Inbox message',
          'Historical hold and storage relocation are outside scope'
        ],
        directDependencies: ['Google OAuth token exchange', 'Gmail users/me/profile', 'Gmail users/messages list', 'Gmail users/messages get'],
        dependencyEvidenceComplete: false,
        provenanceComplete: true,
        validationEvidenceComplete: false,
        recoveryEvidenceComplete: false,
        productionValidationPending: true,
        mandatoryTests: ['real OAuth consent', 'functional refresh token', 'Gmail profile HTTP 200', 'bounded recent message list and read', 'AGM integration restart persistence'],
        correlationId: 'gmail-oauth-read-recovery-20261126'
      });
      assessmentCreated = true;
    }

    let reviewed = false;
    if (${execute ? 'true' : 'false'} && proposal.status === 'DRAFT' && assessment) {
      const result = await runtime.transitionProposal(
        ${JSON.stringify(proposalId)},
        'REVIEWED',
        ${JSON.stringify(validatorActorId)},
        ['rk-assessment:gmail-oauth-read-recovery-rk-20261126', 'validator:premium.architecture-inspector']
      );
      reviewed = result.status === 'REVIEWED';
    }

    let currentProposal = await runtime.readProposal(${JSON.stringify(proposalId)});
    let decided = false;
    if (${decideAccepted ? 'true' : 'false'}) {
      if (currentProposal.status !== 'REVIEWED') throw new Error('PROPOSAL_NOT_READY_FOR_COMMANDER_DECISION');
      const decision = await runtime.decideProposal(
        ${JSON.stringify(proposalId)},
        'ACCEPTED_FOR_CHANGE_CONTROL',
        ${JSON.stringify(approverActorId)},
        ['commander-owner-explicit-decision-20261126', 'rk:gmail-oauth-read-recovery-rk-20261126', 'validator:premium.architecture-inspector']
      );
      decided = decision.status === 'ACCEPTED_FOR_CHANGE_CONTROL';
    }

    const finalProposal = await runtime.readProposal(${JSON.stringify(proposalId)});
    console.log(JSON.stringify({
      proposalId: finalProposal?.proposal_id,
      status: finalProposal?.status,
      proposer: finalProposal?.proposer_id,
      validator: ${JSON.stringify(validatorActorId)},
      approver: ${JSON.stringify(approverActorId)},
      assessmentId: assessment?.assessmentId ?? assessment?.assessment_id ?? null,
      assessmentVerdict: assessment?.verdict ?? null,
      evidenceStrength: assessment?.evidenceStrength ?? assessment?.evidence_strength ?? null,
      assessmentCreated,
      reviewed,
      decided,
      commanderDecision: decided ? 'ACCEPTED_FOR_CHANGE_CONTROL' : 'NOT_EXECUTED',
      oauthConsent: 'NOT_STARTED',
      productionMutation: assessmentCreated || reviewed || decided
    }));
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.log(JSON.stringify({ status: 'FAIL', error: error?.message || String(error) }));
  process.exit(1);
});
`;

const identity = join(homedir(), '.ssh', 'agm_release_operations_hetzner_ed25519');
const encoded = Buffer.from(remoteCode, 'utf8').toString('base64');
const remoteCommand = `echo ${encoded} | base64 -d | sudo -n docker exec -i agm-production-api node -`;
const result = spawnSync('ssh.exe', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=accept-new',
  '-i', identity,
  'agmops@167.233.237.253',
  remoteCommand,
], { encoding: 'utf8', maxBuffer: 1024 * 1024 });

if (result.error) {
  console.error(JSON.stringify({ status: 'FAIL', error: 'SSH_EXECUTION_UNAVAILABLE' }));
  process.exit(1);
}
process.stdout.write(result.stdout || '');
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) process.exit(result.status ?? 1);
