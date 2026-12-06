import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { recordRoutingMetric, routeDeviceOperation } from './device-capability-router/device-capability.runtime';
import { normalizeSpeechText } from './speech-semantics';
import { awaitSpeechPlayback, speechPlaybackTimeoutMs } from './speech-playback-watchdog';

export type MicrophonePermissionState = 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';

export type NativeAudioStopReceipt = {
  stoppedTurnId?: string;
  stoppedAtElapsedRealtimeMs: number;
  queueFlushed: boolean;
  stopAccepted: boolean;
  stopAcknowledged: boolean;
  activeAudioStopped: boolean;
  authorityGeneration: number;
};

interface NativeAudioPlugin {
  checkMicrophonePermission(): Promise<{ state: MicrophonePermissionState }>;
  requestMicrophonePermission(): Promise<{ state: MicrophonePermissionState }>;
  startListening(options: { language: string; cycleId: string }): Promise<{
    text: string;
    timing?: {
      startToSpeechMs: number;
      speechToEndMs: number;
      silenceToEndMs: number;
      endToResultMs: number;
      totalRecognitionMs: number;
    };
  }>;
  stopListening(): Promise<void>;
  speak(options: { text: string; language: string; turnId: string }): Promise<void>;
  stopSpeaking(): Promise<NativeAudioStopReceipt>;
  openAppSettings(): Promise<void>;
  addListener(eventName: 'speechState', listener: (event: { state: 'listening' | 'speechDetected' | 'processing'; cycleId: string; detectedAtElapsedRealtimeMs?: number; oldAudioStoppedAtElapsedRealtimeMs?: number; oldAudioStopLatencyMs?: number; stoppedTurnId?: string }) => void): Promise<PluginListenerHandle>;
  addListener(eventName: 'ttsState', listener: (event: { state: 'speaking' | 'completed' | 'stopped'; turnId: string; requestToAudioStartMs?: number }) => void): Promise<PluginListenerHandle>;
}

interface NativeAudioBridge extends Omit<NativeAudioPlugin, 'startListening'> {
  startListening(options: { language: string; cycleId: string; preferOnDevice?: boolean }): ReturnType<NativeAudioPlugin['startListening']>;
}

const nativeAudioBridge = registerPlugin<NativeAudioBridge>('AgmAudio');
let ttsCommandGeneration = 0;
let cancelBrowserSpeech: (() => void) | undefined;

const NativeAudio: NativeAudioPlugin = {
  checkMicrophonePermission: () => nativeAudioBridge.checkMicrophonePermission(),
  requestMicrophonePermission: () => nativeAudioBridge.requestMicrophonePermission(),
  async startListening(options) {
    const decision = await routeDeviceOperation({ operation: 'STT', sensitivity: 'USER_TEXT' });
    if (decision.authority !== 'LOCAL_DEVICE') throw new Error('SPEECH_RECOGNITION_UNAVAILABLE');
    const startedAt = performance.now();
    try {
      const result = await nativeAudioBridge.startListening({
        ...options,
        preferOnDevice: decision.executionMode === 'ON_DEVICE',
      });
      recordRoutingMetric({
        operation: 'STT', authority: decision.authority, executionMode: decision.executionMode,
        decisionLatencyMs: decision.decisionLatencyMs, executionLatencyMs: performance.now() - startedAt,
        success: true, fallbackUsed: decision.executionMode !== 'ON_DEVICE', atEpochMs: Date.now(),
      });
      return result;
    } catch (error) {
      recordRoutingMetric({
        operation: 'STT', authority: decision.authority, executionMode: decision.executionMode,
        decisionLatencyMs: decision.decisionLatencyMs, executionLatencyMs: performance.now() - startedAt,
        success: false, fallbackUsed: decision.executionMode !== 'ON_DEVICE', atEpochMs: Date.now(),
      });
      throw error;
    }
  },
  stopListening: () => nativeAudioBridge.stopListening(),
  async speak(options) {
    const requestGeneration = ++ttsCommandGeneration;
    cancelBrowserSpeech?.();
    const decision = await routeDeviceOperation({ operation: 'TTS', sensitivity: 'USER_TEXT' });
    if (requestGeneration !== ttsCommandGeneration) throw new Error('TTS_CANCELLED');
    if (decision.authority !== 'LOCAL_DEVICE') throw new Error('TEXT_TO_SPEECH_UNAVAILABLE');
    const startedAt = performance.now();
    const normalizedText = normalizeSpeechText(options.text, options.language);
    try {
      await awaitSpeechPlayback(
        nativeAudioBridge.speak({ ...options, text: normalizedText }),
        speechPlaybackTimeoutMs(normalizedText),
        async () => {
          if (requestGeneration !== ttsCommandGeneration) throw new Error('TTS_CANCELLED');
          await nativeAudioBridge.stopSpeaking();
          // A receipt cannot prove whether a delayed native request already
          // played, or can still start. Never replay it after a timeout.
          throw new Error('TTS_PLAYBACK_CANCEL_UNCONFIRMED');
        },
      );
      if (requestGeneration !== ttsCommandGeneration) throw new Error('TTS_CANCELLED');
      recordRoutingMetric({
        operation: 'TTS', authority: decision.authority, executionMode: decision.executionMode,
        decisionLatencyMs: decision.decisionLatencyMs, executionLatencyMs: performance.now() - startedAt,
        success: true, atEpochMs: Date.now(),
      });
    } catch (error) {
      if (requestGeneration !== ttsCommandGeneration) throw new Error('TTS_CANCELLED');
      const nativeErrorCode = typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message?: unknown }).message)
          : String(error);
      const fallbackMustNotBypassAudioPolicy = [
        'WAKE_MICROPHONE_BUSY',
        'SESSION_ENDED',
        'TTS_AUDIO_FOCUS_DENIED',
        'TTS_AUDIO_FOCUS_LOST',
        'TTS_LIFECYCLE_INTERRUPTED',
        'TTS_CANCELLED',
        'TTS_PLAYBACK_CANCEL_UNCONFIRMED',
      ].includes(nativeErrorCode);
      if (!fallbackMustNotBypassAudioPolicy && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        let browserCancel: (() => void) | undefined;
        const browserPlayback = new Promise<void>((resolve, reject) => {
          let settled = false;
          const finish = (failure?: unknown) => {
            if (settled) return;
            settled = true;
            if (cancelBrowserSpeech === cancel) cancelBrowserSpeech = undefined;
            if (failure) reject(failure);
            else resolve();
          };
          const cancel = () => {
            finish(new Error('TTS_CANCELLED'));
            try { window.speechSynthesis.cancel(); } catch { /* still stop native playback */ }
          };
          window.speechSynthesis.cancel();
          if (requestGeneration !== ttsCommandGeneration) {
            finish(new Error('TTS_CANCELLED'));
            return;
          }
          browserCancel = cancel;
          cancelBrowserSpeech = cancel;
          const utterance = new SpeechSynthesisUtterance(normalizedText);
          utterance.lang = options.language;
          utterance.onend = () => finish();
          utterance.onerror = event => finish(new Error(`BROWSER_TTS_FAILED:${event.error}`));
          window.speechSynthesis.speak(utterance);
        });
        try {
          await awaitSpeechPlayback(
            browserPlayback,
            speechPlaybackTimeoutMs(normalizedText),
            async () => { browserCancel?.(); },
          );
        } finally {
          if (cancelBrowserSpeech === browserCancel) cancelBrowserSpeech = undefined;
        }
        if (requestGeneration !== ttsCommandGeneration) throw new Error('TTS_CANCELLED');
        recordRoutingMetric({
          operation: 'TTS', authority: decision.authority, executionMode: decision.executionMode,
          decisionLatencyMs: decision.decisionLatencyMs, executionLatencyMs: performance.now() - startedAt,
          success: true, fallbackUsed: true, atEpochMs: Date.now(),
        });
        return;
      }
      recordRoutingMetric({
        operation: 'TTS', authority: decision.authority, executionMode: decision.executionMode,
        decisionLatencyMs: decision.decisionLatencyMs, executionLatencyMs: performance.now() - startedAt,
        success: false, atEpochMs: Date.now(),
      });
      throw error;
    }
  },
  stopSpeaking: () => {
    ttsCommandGeneration += 1;
    cancelBrowserSpeech?.();
    return nativeAudioBridge.stopSpeaking();
  },
  openAppSettings: () => nativeAudioBridge.openAppSettings(),
  addListener: nativeAudioBridge.addListener.bind(nativeAudioBridge) as NativeAudioPlugin['addListener'],
};

export function isNativeAudioAvailable() {
  return Capacitor.isNativePlatform();
}

export { NativeAudio };
