import type { ApplicationAccessEntry, ApplicationAction, ApplicationAccessProfile } from './application-access.types';
import type { AndroidActionReceipt } from '../android-action-layer/android-action.contract';
import { evaluateApplicationAction } from './application-access.policy';
import { readApplicationAccess, type ApplicationAccessStorage } from './application-access.storage';

export type EffectiveApplicationStatus = 'AUTHORIZED_FUNCTIONAL' | 'AUTHORIZED_UNAVAILABLE' | 'UNAUTHORIZED' | 'REVOKED' | 'AUTHORIZED_UNVERIFIED';

/** A profile grant is not an execution receipt. Only OPEN_APP has a generic
 * per-application executor. Dedicated Gmail/calendar/contact integrations keep
 * their own official authorization and must not be inferred from this grant. */
export function effectiveApplicationAccess(entry:ApplicationAccessEntry, action:ApplicationAction, profile:ApplicationAccessProfile,
  evidence:{android:boolean;receipts?:AndroidActionReceipt[]}):{status:EffectiveApplicationStatus;reason:string} {
  if ((!entry.enabled && entry.revokedAt) || (!entry.allowedActions.includes(action) && entry.revokedActions?.includes(action))) return {status:'REVOKED',reason:'USER_REVOKED'};
  if (!entry.enabled || !entry.allowedActions.includes(action) || entry.safetyClass === 'HARD_BLOCKED' || entry.sensitive) return {status:'UNAUTHORIZED',reason:'PROFILE_NOT_AUTHORIZED'};
  const policy=evaluateApplicationAction(entry,action,{driverSafetyMode:profile.driverSafetyMode});
  if(policy.result!=='ALLOW')return {status:'AUTHORIZED_UNAVAILABLE',reason:policy.reason};
  if(action!=='OPEN_APP')return {status:'AUTHORIZED_UNAVAILABLE',reason:'NO_GENERIC_CONTENT_OR_ACTION_CONNECTOR'};
  if(!evidence.android)return {status:'AUTHORIZED_UNAVAILABLE',reason:'ANDROID_REQUIRED'};
  const opened=evidence.receipts?.some(receipt=>receipt.result==='OPENED' && receipt.resolution.action==='OPEN_APP' && receipt.resolution.payload?.value===entry.packageName
    && Date.parse(receipt.observedAt)>=Math.max(Date.now()-300_000,Date.parse(entry.authorizationUpdatedAt??'')||0) && Date.parse(receipt.observedAt)<=Date.now());
  return opened ? {status:'AUTHORIZED_FUNCTIONAL',reason:'NATIVE_OPEN_RECEIPT'} : {status:'AUTHORIZED_UNVERIFIED',reason:'NATIVE_EXECUTION_NOT_YET_OBSERVED'};
}

export function changeApplicationEnabled(entry:ApplicationAccessEntry,enabled:boolean):ApplicationAccessEntry {
  const now=new Date().toISOString();
  return {...entry,enabled,authorizationUpdatedAt:now,revokedAt:enabled?undefined:now,state:enabled?'ON':'OFF'};
}
export function changeApplicationGrant(entry:ApplicationAccessEntry,action:ApplicationAction,granted:boolean):ApplicationAccessEntry {
  return {...entry,authorizationUpdatedAt:new Date().toISOString(),allowedActions:granted?[...new Set([...entry.allowedActions,action])]:entry.allowedActions.filter(item=>item!==action),
    revokedActions:granted?(entry.revokedActions??[]).filter(item=>item!==action):[...new Set([...(entry.revokedActions??[]),action])]};
}

/** Reread immediately before native execution, including after async guardian
 * checks. A removed entry is a revocation when the command began with a grant. */
export function applicationOpeningStillAuthorized(storage:ApplicationAccessStorage,packageName:string,fallback?:ApplicationAccessEntry):boolean {
  const current=readApplicationAccess(storage);
  const entry=current.entries.find(item=>item.packageName===packageName)??fallback;
  return evaluateApplicationAction(entry,'OPEN_APP',{driverSafetyMode:current.driverSafetyMode}).result==='ALLOW';
}
