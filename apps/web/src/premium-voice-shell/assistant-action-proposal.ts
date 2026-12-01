import { validateAssistantProposal } from '@agm/shared';
import type { AndroidActionResolution } from '../android-action-layer/android-action.contract';

/** A model proposal is never a native command: validation and confirmation come first. */
export function proposalResolution(value: unknown, now = Date.now()): AndroidActionResolution | null {
  const proposal = validateAssistantProposal(value, now);
  if (!proposal) return null;
  const args = proposal.arguments;
  return {
    contractVersion: 'android-action-resolution.v1', proposalId: proposal.id,
    status: 'RESOLVED', action: args.action, reason: 'SEMANTIC_PROPOSAL_REQUIRES_CONFIRMATION', source: 'REQUEST', confirmation: 'AGM_REQUIRED',
    payload: { expiresAtEpochMs: proposal.expiresAtEpochMs,
      ...(args.value !== null ? { value: args.value } : args.action === 'ALARM' ? { value: 'AGMa' } : {}),
      ...(args.contextText !== null ? { contextText: args.contextText } : {}),
      ...(args.subject !== null ? { subject: args.subject } : {}),
      ...(args.contactName !== null ? { contactName: args.contactName } : {}),
      ...(args.startIso !== null ? { startEpochMs: Date.parse(args.startIso) } : {}),
      ...(args.hour !== null ? { hour: args.hour, minute: args.minute! } : {}),
    },
  };
}
