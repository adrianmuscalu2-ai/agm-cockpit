import { Capacitor, registerPlugin } from '@capacitor/core';
import { NativeAudio } from '../native-audio';
import { evaluatePermissionRequest } from '../android-action-layer/permission-guardian.client';
import { lockedReply } from './commands';

const lock = registerPlugin<{ close(): Promise<void>; unlock(): Promise<void> }>('AgmLockedAssistant');
const status = document.querySelector<HTMLElement>('#status')!;
let generation = 0;
let running = false;
let stopping = false;
let expiry: ReturnType<typeof setTimeout> | undefined;
const message = (text: string) => { status.textContent = text; };
async function stop() {
  const token = ++generation; running = false; stopping = true; clearTimeout(expiry);
  await Promise.allSettled([NativeAudio.stopListening(), NativeAudio.stopSpeaking()]);
  if (token === generation) stopping = false;
}
async function start() {
  if (running || stopping || !Capacitor.isNativePlatform()) return;
  running = true;
  const token = ++generation;
  const current = () => token === generation;
  expiry = setTimeout(() => { void stop(); message('Sesiune terminată. Apasă Vorbește cu AGMa pentru o nouă sesiune.'); }, 60_000);
  try {
    const permission = await NativeAudio.checkMicrophonePermission();
    if (!current()) return;
    if (permission.state !== 'granted') throw new Error('MICROPHONE_NOT_GRANTED');
    // Use the existing Guardian endpoint. No cached approval or offline bypass.
    const authority = await evaluatePermissionRequest({ phase: 'REQUEST', requestedCapability: 'MICROPHONE_STT', requestedPermissionOrScope: 'android.permission.RECORD_AUDIO', requestor: 'agm.locked-assistant', reason: 'Explicit Android assistant invocation; restricted lock-screen voice session', risk: 'MEDIUM', currentAuthority: 'AUTHORIZED', evidence: 'android-assistant-session:locked' });
    if (!current()) return;
    if (!authority?.authorityGranted) throw new Error('GUARDIAN_NOT_PROVEN');
    message('Te ascult. Poți întreba ora sau data.');
    await NativeAudio.speak({ text: 'Sunt aici. Poți întreba ora sau data. Pentru date personale, deblochează telefonul.', language: 'ro-RO', turnId: `locked-intro-${token}` });
    for (let turn = 0; current() && turn < 5; turn++) {
      message('Te ascult…');
      const result = await NativeAudio.startListening({ language: 'ro-RO', cycleId: `locked-${token}-${turn}` });
      if (!current()) return;
      const reply = lockedReply(result.text);
      // Never render, persist, log or send the transcript to the assistant API.
      message(reply.text);
      await NativeAudio.speak({ text: reply.text, language: 'ro-RO', turnId: `locked-reply-${token}-${turn}` });
      if (!current()) return;
      if (reply.kind === 'REQUEST_UNLOCK') { await stop(); await lock.unlock(); return; }
      if (reply.kind !== 'ANSWER') break;
    }
  } catch {
    if (current()) message('Nu pot porni sau continua vocea. Deblochează telefonul pentru verificarea accesului și a microfonului.');
  } finally {
    if (current()) { await stop(); }
  }
}
document.querySelector('#start')!.addEventListener('click', () => void start());
document.querySelector('#stop')!.addEventListener('click', () => void stop().then(() => lock.close()));
document.querySelector('#unlock')!.addEventListener('click', () => void stop().then(() => lock.unlock()));
document.addEventListener('visibilitychange', () => { if (document.hidden) void stop(); });
window.addEventListener('pagehide', () => void stop());
if (Capacitor.isNativePlatform()) void start();
else message('Acest mod este disponibil prin asistentul Android.');
