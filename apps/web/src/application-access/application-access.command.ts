import type { AndroidActionResolution } from '../android-action-layer/android-action.contract';
import { readApplicationAccess, type ApplicationAccessStorage } from './application-access.storage';
import { applicationOpeningName, normalizeApplicationName } from './application-opening';

export function resolveProfileApplicationCommand(text: string, storage: ApplicationAccessStorage): AndroidActionResolution | null {
  const name = applicationOpeningName(text);
  if (!name) return null;
  const entries = readApplicationAccess(storage).entries.filter(entry => normalizeApplicationName(entry.appName) === name || normalizeApplicationName(entry.packageName) === name);
  if (!entries.length) return null;
  if (entries.length > 1) return {contractVersion:'android-action-resolution.v1',status:'CLARIFICATION_REQUIRED',reason:'APPLICATION_NAME_AMBIGUOUS',source:'REQUEST',confirmation:'NONE'};
  return {contractVersion:'android-action-resolution.v1',status:'RESOLVED',action:'OPEN_APP',reason:'PROFILE_APPLICATION_SELECTED',source:'REQUEST',confirmation:'USER_COMMAND',payload:{value:entries[0]!.packageName}};
}
