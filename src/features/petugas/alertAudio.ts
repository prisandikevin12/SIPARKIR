const MUTE_STORAGE_KEY = 'siparkir_gate_audio_muted';

export function isGateAudioMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setGateAudioMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
  } catch {
    // Abaikan bila localStorage tidak tersedia
  }
}

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function playToneSequence(
  steps: Array<{ freq: number; startOffset: number; duration: number; type: OscillatorType }>,
): void {
  if (isGateAudioMuted()) return;
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const baseTime = ctx.currentTime;
    let maxEnd = baseTime;

    for (const step of steps) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = step.type;
      osc.frequency.setValueAtTime(step.freq, baseTime + step.startOffset);

      gain.gain.setValueAtTime(0.001, baseTime + step.startOffset);
      gain.gain.exponentialRampToValueAtTime(0.16, baseTime + step.startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        baseTime + step.startOffset + step.duration,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      const start = baseTime + step.startOffset;
      const end = start + step.duration;
      if (end > maxEnd) maxEnd = end;

      osc.start(start);
      osc.stop(end);
    }

    const totalMs = Math.ceil((maxEnd - baseTime) * 1000) + 120;
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, totalMs);
  } catch {
    // Abaikan jika browser memblokir autoplay audio sebelum interaksi
  }
}

export function playAnomalyAlertSound(): void {
  playToneSequence([
    { freq: 880, startOffset: 0, duration: 0.16, type: 'triangle' },
    { freq: 620, startOffset: 0.19, duration: 0.22, type: 'triangle' },
  ]);
}

export function playSuccessGateSound(): void {
  playToneSequence([
    { freq: 523.25, startOffset: 0, duration: 0.11, type: 'sine' },
    { freq: 659.25, startOffset: 0.13, duration: 0.14, type: 'sine' },
  ]);
}

export function playQrScanBeep(): void {
  playToneSequence([
    { freq: 1046.5, startOffset: 0, duration: 0.09, type: 'sine' },
  ]);
}
