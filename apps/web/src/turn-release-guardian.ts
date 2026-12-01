export type TurnGuardianVerdict = 'ALLOW' | 'BLOCK';

export type TurnGuardianInput = {
  version: string;
  artifact: string;
  source: string;
  status: 'PASS' | 'PARTIAL' | 'FAIL' | 'BLOCKED' | 'UNKNOWN';
  physicalStatus?: 'PASS' | 'PARTIAL' | 'FAIL' | 'BLOCKED' | 'UNKNOWN';
  incidentIds: string[];
  evidenceRefs: string[];
  retestEvidence?: boolean;
  backupEvidence?: boolean;
  unresolvedRegressions?: boolean;
  contradictoryDocumentation?: boolean;
  criticalOpenIncident?: boolean;
};

export type TurnGuardianResult = { verdict: TurnGuardianVerdict; reasons: string[] };

/** Read-only promotion gate; it fails closed and never mutates device or journals. */
export function evaluateTurnRelease(input: TurnGuardianInput): TurnGuardianResult {
  const reasons: string[] = [];
  if (!input.artifact.trim() || /NECONSEMNAT|UNKNOWN/i.test(input.artifact)) reasons.push('ARTIFACT_IDENTITY_MISSING');
  if (!input.source.trim() || /NECONSEMNAT|UNKNOWN/i.test(input.source)) reasons.push('SOURCE_IDENTITY_MISSING');
  if (!input.incidentIds.length || !input.evidenceRefs.length) reasons.push('INCIDENT_OR_EVIDENCE_MISSING');
  if (input.status !== 'PASS') reasons.push(`STATUS_${input.status}`);
  if (input.status === 'PASS' && input.physicalStatus !== 'PASS') reasons.push('PASS_WITHOUT_PHYSICAL_EVIDENCE');
  if (input.status === 'PASS' && input.retestEvidence !== true) reasons.push('RETEST_MISSING');
  if (input.unresolvedRegressions === true) reasons.push('UNRESOLVED_REGRESSIONS');
  if (input.contradictoryDocumentation === true) reasons.push('CONTRADICTORY_DOCUMENTATION');
  if (input.criticalOpenIncident === true) reasons.push('CRITICAL_OPEN_INCIDENT');
  if (input.status === 'PASS' && input.backupEvidence !== true) reasons.push('BACKUP_EVIDENCE_MISSING');
  return { verdict: reasons.length ? 'BLOCK' : 'ALLOW', reasons };
}
