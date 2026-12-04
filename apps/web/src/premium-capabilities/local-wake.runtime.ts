import {localWakeCopy,localWakePhrase,localWakeState} from './local-wake-copy';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { evaluatePermissionRequest } from '../android-action-layer/permission-guardian.client';
import './local-wake.css';

type WakeStatus = { state: string; armed: boolean; selectedAssistant: boolean; failure: string; detections: number; assistantName?: string };
const wake = registerPlugin<{ status(): Promise<WakeStatus>; prepare(): Promise<{ microphone: string }>; arm(): Promise<void>; stop(): Promise<void>; pause(): Promise<void>; resume(): Promise<void> }>('AgmWake');

/** Native capability, available only when the Android wake plugin is packaged. */
export function bindLocalWakeControls(root: HTMLElement, language: string) {
  if (!Capacitor.isPluginAvailable('AgmWake')) return () => undefined;
  const m = localWakeCopy(language);
  const section = document.createElement('section');
  section.className = 'local-wake-panel';
  section.dataset.localWake = '';
  section.innerHTML = `<div class="premium-module-content"><h2>${m.title+": "+localWakePhrase}</h2>
    <p>${m.hint}</p>
    <button type="button" data-wake-arm>${m.enable+" "+localWakePhrase}</button>
    <button type="button" data-wake-stop>${m.stop}</button>
    <p role="status" aria-live="polite" data-wake-status></p></div>`;
  (root.querySelector<HTMLElement>('[data-agma-home]') ?? root).append(section);
  const status = section.querySelector<HTMLElement>('[data-wake-status]')!;
  let disposed = false;
  let busy = false;
  let idleSince = 0;
  const idle = () => root.querySelector('[data-assistant-start]')?.getAttribute('aria-pressed') !== 'true' && !root.dataset.activeVoiceTurn && !root.querySelector('[data-active-voice-turn]');
  const refresh = async () => {
    if (disposed || busy) return;
    busy = true;
    try {
      const value = await wake.status();
      if (disposed) return;
      status.textContent = !value.selectedAssistant
        ? (m.select.replace("{name}",()=>value.assistantName ?? "AGMa"))
        : `${localWakeState(value.state,language)}${value.failure ? ` · ${m.unavailable}` : ''} · ${m.detections}: ${value.detections}`;
      if (value.armed && value.state === 'PAUSED' && idle() && document.visibilityState === 'visible') {
        if (!idleSince) idleSince = Date.now();
        if (Date.now() - idleSince >= 2500) { await wake.resume(); idleSince = 0; }
      } else idleSince = 0;
    } catch { if (!disposed) status.textContent = m.unavailable; }
    finally { busy = false; }
  };
  section.querySelector('[data-wake-arm]')!.addEventListener('click', () => void (async () => {
    if (!idle()) { status.textContent = m.stopConversation; return; }
    const approval = await evaluatePermissionRequest({ phase:'REQUEST', requestedCapability:'MICROPHONE_STT', requestedPermissionOrScope:'android.permission.RECORD_AUDIO', requestor:'agm.local-wake', reason:'User enables local-only keyword detector with a visible foreground notification', risk:'MEDIUM', currentAuthority:'NOT_PROVEN', evidence:'explicit-local-wake-button' });
    if (!approval?.authorityGranted) { status.textContent = m.blocked; return; }
    try {
      const prepared = await wake.prepare();
      const execution = await evaluatePermissionRequest({ phase:'EXECUTION', requestedCapability:'MICROPHONE_STT', requestedPermissionOrScope:'android.permission.RECORD_AUDIO', requestor:'agm.local-wake', reason:'Arm local keyword detector after Android permissions', risk:'MEDIUM', currentAuthority:prepared.microphone === 'granted' ? 'AUTHORIZED' : 'NOT_PROVEN', evidence:`local-wake-permission:${prepared.microphone}` });
      if (!execution?.authorityGranted) { status.textContent = m.blocked; return; }
      await wake.arm(); await refresh();
    }
    catch (error) { status.textContent = m.unavailable; }
  })());
  section.querySelector('[data-wake-stop]')!.addEventListener('click', () => void wake.stop().then(refresh));
  const timer = window.setInterval(() => void refresh(), 1000);
  void refresh();
  return () => { disposed = true; window.clearInterval(timer); section.remove(); };
}
