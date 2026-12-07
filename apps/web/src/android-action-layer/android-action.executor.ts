import { routeAndroidAction } from './android-action.router';
import { readApplicationAccess } from '../application-access/application-access.storage';
import { applicationOpeningStillAuthorized } from '../application-access/application-access.effective';
import { evaluateApplicationAction, normalizeEntry } from '../application-access/application-access.policy';
import { inspectAndroidApplication } from '../device-capability-router/device-capability.runtime';
import {
  launchAndroidAssistant,
  openAndroidAssistantSettings,
  performAndroidDeviceHandoff,
  resolveAndroidContactForDial,
  type DeviceHandoffAction,
} from '../premium-capabilities/android-assistant.gateway';
import type { AndroidActionReceipt, AndroidActionResolution } from './android-action.contract';
import { evaluatePermissionRequest } from './permission-guardian.client';
import { readContacts } from '../contact-manager/contact-manager.storage';
import { resolvePersonalContactAction } from '../contact-manager/personal-contact';

const RECEIPTS_KEY = 'agm.android-action.receipts.v2';
const capabilityNames: Record<NonNullable<AndroidActionResolution['action']>, string> = {
  READ_CONTEXT: 'READ_CONTEXT', ASSISTANT: 'ANDROID_ASSISTANT', NAVIGATION: 'NAVIGATION', DIAL: 'DIALER',
  OPEN_APP: 'OPEN_APP', CALENDAR: 'CALENDAR_INSERT', REMINDER: 'REMINDER', ALARM: 'ALARM',
  SHARE: 'SHARE', EMAIL_DRAFT: 'EMAIL_DRAFT', MESSENGER_CHAT: 'MESSENGER_CHAT', SETTINGS: 'ANDROID_ASSISTANT_SETTINGS',
};

type GuardianLink = { evidenceId?: string; correlationId?: string };

export async function executeAndroidAction(text: string, resolution: AndroidActionResolution, options: { agmConfirmed?: boolean; stillAuthorized?: () => boolean } = {}): Promise<AndroidActionReceipt> {
  let applicationStillAuthorized = () => true;
  const stillAuthorized = () => applicationStillAuthorized() && (!options.stillAuthorized || options.stillAuthorized()) && (resolution.payload?.expiresAtEpochMs === undefined || resolution.payload.expiresAtEpochMs > Date.now());
  if (!stillAuthorized()) return receipt(text, resolution, 'CLARIFICATION_REQUIRED', null, 'ACTION_CONTEXT_EXPIRED_OR_CANCELLED');
  if (resolution.payload?.expiresAtEpochMs !== undefined && resolution.payload.expiresAtEpochMs <= Date.now()) return receipt(text, resolution, 'CLARIFICATION_REQUIRED', null, 'ACTION_CONTEXT_EXPIRED');
  if (resolution.status !== 'RESOLVED' || !resolution.action) {
    const result = resolution.status === 'UNSUPPORTED' ? 'UNSUPPORTED' : 'CLARIFICATION_REQUIRED';
    return receipt(text, resolution, result, null, resolution.reason);
  }
  const literal = routeAndroidAction(text, null);
  const boundResolution = resolution.action==='DIAL' && literal.action==='DIAL' && literal.payload?.value
    ? {...resolution,payload:{...resolution.payload,value:literal.payload.value,contactName:undefined,contactSource:undefined}}
    : resolution;
  let effectiveResolution = resolveStoredPersonalContact(boundResolution);
  // The model proposal has no provider field. Preserve an explicit provider from
  // the trusted current user request without changing its reviewed destination.
  if (effectiveResolution.action === 'NAVIGATION') {
    const explicit = routeAndroidAction(text, null);
    if (explicit.action === 'NAVIGATION' && explicit.payload?.navigationApp) {
      effectiveResolution = {...effectiveResolution,payload:{...effectiveResolution.payload,navigationApp:explicit.payload.navigationApp}};
    }
  }
  if (effectiveResolution.status !== 'RESOLVED' || !effectiveResolution.action) {
    return receipt(text, effectiveResolution, 'CLARIFICATION_REQUIRED', null, effectiveResolution.reason);
  }
  if (effectiveResolution.action === 'READ_CONTEXT') return receipt(text, effectiveResolution, 'READ', null, null);

  const capabilityName = capabilityNames[effectiveResolution.action];
  let payload = effectiveResolution.payload ?? {};
  let contactGuardian: GuardianLink | undefined;

  if (effectiveResolution.action === 'DIAL' && payload.contactName && !payload.value) {
    const contact = await resolveAndroidContactForDial(payload.contactName);
    contactGuardian = { evidenceId: contact.guardianEvidenceId, correlationId: contact.guardianCorrelationId };
    if (contact.status !== 'RESOLVED' || !contact.phoneNumber) {
      const result = contact.status === 'PERMISSION_DENIED'
        ? 'AUTH_PERMISSION_FAILURE'
        : contact.status === 'NOT_FOUND' || contact.status === 'AMBIGUOUS' || contact.status === 'INVALID_INPUT'
          ? 'CLARIFICATION_REQUIRED'
          : 'UNAVAILABLE';
      return receipt(text, effectiveResolution, result, null, contact.reason, undefined, undefined, contactGuardian);
    }
    payload = {
      ...payload,
      contactName: contact.displayName?.trim() || payload.contactName,
      contactSource: 'ANDROID_CONTACTS',
      value: contact.phoneNumber,
    };
    effectiveResolution = { ...effectiveResolution, reason: 'CONTACT_PHONE_RESOLVED', payload };
  }

  // Bind confirmation to the actual locally resolved name and number, never to
  // a claim that a contact was found before the phone book has been queried.
  if (!stillAuthorized()) return receipt(text, effectiveResolution, 'CLARIFICATION_REQUIRED', null, 'ACTION_CONTEXT_EXPIRED_OR_CANCELLED');
  if (effectiveResolution.confirmation === 'AGM_REQUIRED' && !options.agmConfirmed) return receipt(text, effectiveResolution, 'CONFIRMATION_REQUIRED', null, 'AGM_CONFIRMATION_REQUIRED');

  // Model and legacy label routes must respect the same saved profile grant.
  const profileTarget = effectiveResolution.action === 'OPEN_APP' ? readApplicationAccess(globalThis.localStorage).entries.find(item =>
    item.packageName === payload.value || item.appName.toLocaleLowerCase() === payload.value?.toLocaleLowerCase()) : undefined;
  if(profileTarget){payload={...payload,value:profileTarget.packageName};effectiveResolution={...effectiveResolution,payload};}
  if (effectiveResolution.action === 'OPEN_APP' && (profileTarget || ['PROFILE_APPLICATION_SELECTED','INSTALLED_APPLICATION_SELECTED'].includes(effectiveResolution.reason))) {
    const access = readApplicationAccess(globalThis.localStorage);
    const savedEntry = access.entries.find(item => item.packageName === payload.value);
    const entry = savedEntry ?? (effectiveResolution.reason==='INSTALLED_APPLICATION_SELECTED' ? normalizeEntry({packageName:payload.value,appName:payload.value,enabled:true,allowedActions:['OPEN_APP'],availability:'AVAILABLE'}) : undefined);
    const initial = evaluateApplicationAction(entry, 'OPEN_APP', {driverSafetyMode:access.driverSafetyMode});
    if (initial.result !== 'ALLOW') return receipt(text,effectiveResolution,'AUTH_PERMISSION_FAILURE',null,initial.reason);
    const installed = await inspectAndroidApplication(entry!.packageName);
    if (!installed) return receipt(text,effectiveResolution,'UNAVAILABLE',null,'APPLICATION_IDENTITY_UNVERIFIED');
    const current = readApplicationAccess(globalThis.localStorage);
    const saved = current.entries.find(item => item.packageName === installed.packageName) ?? (effectiveResolution.reason==='INSTALLED_APPLICATION_SELECTED' ? entry : undefined);
    const verified = saved ? normalizeEntry({...saved,appName:installed.appName,packageName:installed.packageName,availability:installed.availability}) : undefined;
    const decision = evaluateApplicationAction(verified,'OPEN_APP',{driverSafetyMode:current.driverSafetyMode});
    if (decision.result !== 'ALLOW') return receipt(text,effectiveResolution,'AUTH_PERMISSION_FAILURE',null,decision.reason);
    const explicitCommandFallback = !savedEntry && effectiveResolution.reason==='INSTALLED_APPLICATION_SELECTED' ? verified : undefined;
    applicationStillAuthorized = () => applicationOpeningStillAuthorized(globalThis.localStorage,installed.packageName,explicitCommandFallback);
  }

  const sensitivity = effectiveResolution.source === 'ACTIVE_GMAIL_CONTEXT' || Boolean(payload.contextText) || Boolean(payload.contactName)
    || effectiveResolution.action === 'SHARE' || effectiveResolution.action === 'EMAIL_DRAFT'
    || effectiveResolution.action === 'MESSENGER_CHAT' || effectiveResolution.action === 'DIAL'
    ? 'USER_TEXT' : 'PUBLIC';
  const native = effectiveResolution.action === 'SETTINGS'
    ? await openAndroidAssistantSettings()
    : effectiveResolution.action === 'ASSISTANT'
      ? await launchAndroidAssistant({ moduleId: 'android-action-layer', sensitivity, contextText: payload.contextText, draft: text, draftSelector: '[data-assistant-transcript]', stillAuthorized })
      : await performAndroidDeviceHandoff({ action: effectiveResolution.action as DeviceHandoffAction, ...payload }, {
        moduleId: `android-action-${effectiveResolution.action!.toLowerCase()}`, sensitivity,
        captureContext: effectiveResolution.source !== 'ACTIVE_GMAIL_CONTEXT', stillAuthorized,
      });
  const value = receipt(
    text, effectiveResolution,
    native.status === 'OPENED' ? 'OPENED' : native.status === 'UNSUPPORTED' ? 'UNSUPPORTED' : native.reason?.startsWith('GUARDIAN_') ? 'AUTH_PERMISSION_FAILURE' : 'UNAVAILABLE',
    native.target ?? null, native.status === 'OPENED' ? (native.fallback && native.fallback !== 'NONE' ? native.fallback : null) : native.reason ?? 'NATIVE_HANDLER_UNAVAILABLE',
    native.guardianEvidenceId, native.guardianCorrelationId, contactGuardian,
  );
  void evaluatePermissionRequest({
    phase: 'OBSERVATION', requestedCapability: capabilityName, requestedPermissionOrScope: 'NOT_REQUIRED',
    requestor: 'agm.android-action-layer', reason: 'Record native intent result', risk: 'LOW', currentAuthority: 'NOT_REQUIRED',
    evidence: `receipt:${native.requestId ?? 'no-native-id'}:${native.status}:${native.target ?? 'no-target'}`,
  });
  return value;
}

function receipt(
  text: string,
  resolution: AndroidActionResolution,
  result: AndroidActionReceipt['result'],
  target: string | null,
  fallback: string | null,
  guardianEvidenceId?: string,
  guardianCorrelationId?: string,
  contactGuardian?: GuardianLink,
): AndroidActionReceipt {
  const value: AndroidActionReceipt = {
    contractVersion: 'android-action-receipt.v1', request: { text: text.slice(0, 500), action: resolution.action }, resolution,
    target, result, fallback, observedAt: new Date().toISOString(),
    ...(guardianEvidenceId ? { guardianEvidenceId } : {}),
    ...(guardianCorrelationId ? { guardianCorrelationId } : {}),
    ...(contactGuardian?.evidenceId ? { contactGuardianEvidenceId: contactGuardian.evidenceId } : {}),
    ...(contactGuardian?.correlationId ? { contactGuardianCorrelationId: contactGuardian.correlationId } : {}),
  };
  if (resolution.source === 'ACTIVE_GMAIL_CONTEXT') return value;
  try {
    const existing = JSON.parse(sessionStorage.getItem(RECEIPTS_KEY) ?? '[]');
    const rows = Array.isArray(existing) ? existing : [];
    rows.push(value);
    sessionStorage.setItem(RECEIPTS_KEY, JSON.stringify(rows.slice(-100)));
    window.dispatchEvent(new CustomEvent('agm-android-action-receipt', { detail: value }));
  } catch {}
  return value;
}

export function readAndroidActionReceipts(): AndroidActionReceipt[] {
  try { const value = JSON.parse(sessionStorage.getItem(RECEIPTS_KEY) ?? '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
}

function resolveStoredPersonalContact(resolution: AndroidActionResolution): AndroidActionResolution {
  if (resolution.payload?.contactSource && resolution.payload.value) return resolution;
  try {
    return resolvePersonalContactAction(resolution, readContacts(localStorage));
  } catch {
    return resolution;
  }
}
