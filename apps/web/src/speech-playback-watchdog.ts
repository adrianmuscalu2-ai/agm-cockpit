const MIN_SPEECH_PLAYBACK_TIMEOUT_MS = 12_000;
const MAX_SPEECH_PLAYBACK_TIMEOUT_MS = 2_147_000_000;
const PLAYBACK_CANCELLATION_TIMEOUT_MS = 2_000;

export function speechPlaybackTimeoutMs(text: string) {
  return Math.min(
    MAX_SPEECH_PLAYBACK_TIMEOUT_MS,
    Math.max(MIN_SPEECH_PLAYBACK_TIMEOUT_MS, 10_000 + text.trim().length * 70),
  );
}

export function awaitSpeechPlayback<T>(
  playback: Promise<T>,
  timeoutMs: number,
  stop: () => Promise<unknown>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let state: 'pending' | 'timing-out' | 'settled' = 'pending';
    let cancellationDeadlineTimer: ReturnType<typeof setTimeout> | undefined;

    const timer = setTimeout(() => {
      if (state !== 'pending') return;
      state = 'timing-out';

      const cancellation = Promise.resolve().then(stop).then(
        () => true,
        () => false,
      );
      const cancellationDeadline = new Promise<boolean>(resolveDeadline => {
        cancellationDeadlineTimer = setTimeout(() => resolveDeadline(false), PLAYBACK_CANCELLATION_TIMEOUT_MS);
      });

      void Promise.race([cancellation, cancellationDeadline]).then(confirmed => {
        if (state !== 'timing-out') return;
        state = 'settled';
        if (cancellationDeadlineTimer) clearTimeout(cancellationDeadlineTimer);
        reject(new Error(confirmed ? 'TTS_PLAYBACK_TIMEOUT' : 'TTS_PLAYBACK_CANCEL_UNCONFIRMED'));
      });
    }, timeoutMs);

    playback.then(
      value => {
        if (state !== 'pending') return;
        state = 'settled';
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        if (state !== 'pending') return;
        state = 'settled';
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
