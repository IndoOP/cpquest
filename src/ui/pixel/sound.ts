// Tiny 8-bit chiptune WebAudio synthesizer (muted by default in Settings).

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  return audioCtx;
}

function playTone(freq: number, startOffset: number, duration: number, type: OscillatorType = 'square', gainVal = 0.06) {
  const ctx = getCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(gainVal, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration);
}

export function playQuestCompleteSound(enabled: boolean): void {
  if (!enabled) return;
  // 4-note 8-bit victory arpeggio (C5 - E5 - G5 - C6)
  playTone(523.25, 0, 0.08);
  playTone(659.25, 0.08, 0.08);
  playTone(783.99, 0.16, 0.08);
  playTone(1046.5, 0.24, 0.18);
}

export function playClickSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(440, 0, 0.04, 'square', 0.03);
}
