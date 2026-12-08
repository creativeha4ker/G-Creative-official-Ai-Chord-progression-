// Lightweight Web Audio API polyphonic warm electric piano synthesizer for auditioning detected chords & piano keys

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext {
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function playSingleNote(midi: number, duration = 0.75, gainLevel = 0.16): void {
  const ctx = getCtx();
  const now = ctx.currentTime;

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  const freq = midiToFreq(midi);
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(freq, now);

  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(freq * 2, now);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(4500, freq * 6), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 2), now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainLevel, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  const osc2Gain = ctx.createGain();
  osc2Gain.gain.value = 0.25;

  osc1.connect(filter);
  osc2.connect(osc2Gain);
  osc2Gain.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + duration + 0.05);
  osc2.stop(now + duration + 0.05);
}

export function auditionChord(midiNotes: number[], bassMidi?: number): void {
  const unique = Array.from(new Set(midiNotes)).sort((a, b) => a - b);
  if (bassMidi && bassMidi > 0) {
    playSingleNote(bassMidi, 1.35, 0.17);
  }
  unique.forEach((m, idx) => {
    setTimeout(() => {
      playSingleNote(m, 1.25, 0.11);
    }, idx * 24);
  });
}
