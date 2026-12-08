import type { AnalysisMode, KeyAnalysis, ModeDefinition, SolfaMapping } from '../src/types/music.js';

export const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export const ANALYSIS_MODES: ModeDefinition[] = [
  {
    id: 'standard',
    label: 'Standard Studio',
    regionOrTradition: 'Universal MIR',
    description: 'Balanced Western, jazz, pop, and acoustic harmonic priors.',
  },
  {
    id: 'african_gospel',
    label: 'African Gospel',
    regionOrTradition: 'Pan-African Worship',
    description: 'Prioritizes IV/V gospel dominants, passing dim7 chords, 9ths, 11ths, 13ths, and slash inversions.',
  },
  {
    id: 'hausa_gospel',
    label: 'Hausa Gospel',
    regionOrTradition: 'Northern Nigerian Worship',
    description: 'Tuned for pentatonic-inflected melodies over I–IV–V, vi–IV–I–V, and sus4/add9 choral cadences.',
  },
  {
    id: 'makossa',
    label: 'Makossa',
    regionOrTradition: 'Cameroonian Groove',
    description: 'Tracks syncopated bass ostinatos, dominant 7th/9th horn stabs, and upbeat I–IV–V–IV cycles.',
  },
  {
    id: 'afro_gospel',
    label: 'Afro Gospel',
    regionOrTradition: 'Contemporary Afro-Praise',
    description: 'Handles Afrobeats-influenced 7th/9th/m11 voicings, 6/8 or 4/4 syncopation, and bVII substitutions.',
  },
  {
    id: 'ethiopian_gospel',
    label: 'Ethiopian Gospel',
    regionOrTradition: 'Tizita / Ambassel / Bati',
    description: 'Accounts for Ethiopian pentatonic modal phrasing, minor-6th/add9 drone harmonies, and 6/8 compound pulses.',
  },
  {
    id: 'highlife',
    label: 'Highlife',
    regionOrTradition: 'West African Guitar & Brass',
    description: 'Emphasizes two-guitar I–IV–I–V / I–ii–V–I progressions, 6th chords, and melodic bass counterpoint.',
  },
  {
    id: 'worship',
    label: 'Worship Music',
    regionOrTradition: 'Contemporary Praise',
    description: 'Detects ambient pad add9/sus4 swells, 1st-inversion bass lines (I/3), and key-change lifts.',
  },
  {
    id: 'choir',
    label: 'Choir Harmonies',
    regionOrTradition: 'SATB Vocal Ensemble',
    description: 'Captures close vocal triads, extended 7th/9th/11th choral clusters, and voice-led bass inversions.',
  },
];

export interface ChordTemplate {
  quality: string;
  suffix: string;
  formula: string;
  intervals: number[]; // semitones from root (mod 12)
  weights: number[]; // salience weights per interval
  complexityPenalty: number; // prevents over-predicting 13ths on simple triads
  gospelBoost: number; // extra log-prior in gospel/African modes
}

export const CHORD_TEMPLATES: ChordTemplate[] = [
  {
    quality: 'Major',
    suffix: '',
    formula: '1 - 3 - 5',
    intervals: [0, 4, 7],
    weights: [1.0, 0.85, 0.8],
    complexityPenalty: 0.0,
    gospelBoost: 0.0,
  },
  {
    quality: 'Minor',
    suffix: 'm',
    formula: '1 - b3 - 5',
    intervals: [0, 3, 7],
    weights: [1.0, 0.88, 0.8],
    complexityPenalty: 0.0,
    gospelBoost: 0.0,
  },
  {
    quality: 'Sus2',
    suffix: 'sus2',
    formula: '1 - 2 - 5',
    intervals: [0, 2, 7],
    weights: [1.0, 0.82, 0.82],
    complexityPenalty: 0.035,
    gospelBoost: 0.02,
  },
  {
    quality: 'Sus4',
    suffix: 'sus4',
    formula: '1 - 4 - 5',
    intervals: [0, 5, 7],
    weights: [1.0, 0.84, 0.82],
    complexityPenalty: 0.03,
    gospelBoost: 0.03,
  },
  {
    quality: 'Diminished',
    suffix: 'dim',
    formula: '1 - b3 - b5',
    intervals: [0, 3, 6],
    weights: [1.0, 0.85, 0.85],
    complexityPenalty: 0.045,
    gospelBoost: 0.025,
  },
  {
    quality: 'Augmented',
    suffix: 'aug',
    formula: '1 - 3 - #5',
    intervals: [0, 4, 8],
    weights: [1.0, 0.85, 0.85],
    complexityPenalty: 0.055,
    gospelBoost: 0.025,
  },
  {
    quality: 'Dominant 7th',
    suffix: '7',
    formula: '1 - 3 - 5 - b7',
    intervals: [0, 4, 7, 10],
    weights: [1.0, 0.8, 0.72, 0.82],
    complexityPenalty: 0.04,
    gospelBoost: 0.04,
  },
  {
    quality: 'Major 7th',
    suffix: 'maj7',
    formula: '1 - 3 - 5 - 7',
    intervals: [0, 4, 7, 11],
    weights: [1.0, 0.82, 0.72, 0.82],
    complexityPenalty: 0.045,
    gospelBoost: 0.045,
  },
  {
    quality: 'Minor 7th',
    suffix: 'm7',
    formula: '1 - b3 - 5 - b7',
    intervals: [0, 3, 7, 10],
    weights: [1.0, 0.84, 0.72, 0.82],
    complexityPenalty: 0.04,
    gospelBoost: 0.045,
  },
  {
    quality: 'Half-Diminished 7th',
    suffix: 'm7b5',
    formula: '1 - b3 - b5 - b7',
    intervals: [0, 3, 6, 10],
    weights: [1.0, 0.82, 0.82, 0.8],
    complexityPenalty: 0.06,
    gospelBoost: 0.035,
  },
  {
    quality: 'Diminished 7th',
    suffix: 'dim7',
    formula: '1 - b3 - b5 - bb7',
    intervals: [0, 3, 6, 9],
    weights: [1.0, 0.82, 0.82, 0.82],
    complexityPenalty: 0.06,
    gospelBoost: 0.045,
  },
  {
    quality: 'Major 6th',
    suffix: '6',
    formula: '1 - 3 - 5 - 6',
    intervals: [0, 4, 7, 9],
    weights: [1.0, 0.8, 0.72, 0.76],
    complexityPenalty: 0.055,
    gospelBoost: 0.035,
  },
  {
    quality: 'Minor 6th',
    suffix: 'm6',
    formula: '1 - b3 - 5 - 6',
    intervals: [0, 3, 7, 9],
    weights: [1.0, 0.82, 0.72, 0.76],
    complexityPenalty: 0.06,
    gospelBoost: 0.035,
  },
  {
    quality: 'Add 9th',
    suffix: 'add9',
    formula: '1 - 3 - 5 - 9',
    intervals: [0, 4, 7, 2],
    weights: [1.0, 0.8, 0.72, 0.78],
    complexityPenalty: 0.055,
    gospelBoost: 0.045,
  },
  {
    quality: 'Dominant 9th',
    suffix: '9',
    formula: '1 - 3 - 5 - b7 - 9',
    intervals: [0, 4, 7, 10, 2],
    weights: [1.0, 0.75, 0.65, 0.78, 0.78],
    complexityPenalty: 0.07,
    gospelBoost: 0.055,
  },
  {
    quality: 'Major 9th',
    suffix: 'maj9',
    formula: '1 - 3 - 5 - 7 - 9',
    intervals: [0, 4, 7, 11, 2],
    weights: [1.0, 0.75, 0.65, 0.78, 0.78],
    complexityPenalty: 0.075,
    gospelBoost: 0.055,
  },
  {
    quality: 'Minor 9th',
    suffix: 'm9',
    formula: '1 - b3 - 5 - b7 - 9',
    intervals: [0, 3, 7, 10, 2],
    weights: [1.0, 0.78, 0.65, 0.78, 0.78],
    complexityPenalty: 0.07,
    gospelBoost: 0.055,
  },
  {
    quality: '7th Sus4 (Gospel)',
    suffix: '7sus4',
    formula: '1 - 4 - 5 - b7',
    intervals: [0, 5, 7, 10],
    weights: [1.0, 0.82, 0.74, 0.82],
    complexityPenalty: 0.05,
    gospelBoost: 0.055,
  },
  {
    quality: '9th Sus4 (Gospel)',
    suffix: '9sus4',
    formula: '1 - 4 - 5 - b7 - 9',
    intervals: [0, 5, 7, 10, 2],
    weights: [1.0, 0.78, 0.68, 0.78, 0.78],
    complexityPenalty: 0.07,
    gospelBoost: 0.065,
  },
  {
    quality: 'Minor 11th',
    suffix: 'm11',
    formula: '1 - b3 - 5 - b7 - 9 - 11',
    intervals: [0, 3, 7, 10, 2, 5],
    weights: [1.0, 0.74, 0.62, 0.74, 0.72, 0.75],
    complexityPenalty: 0.088,
    gospelBoost: 0.06,
  },
  {
    quality: 'Dominant 11th',
    suffix: '11',
    formula: '1 - (3) - 5 - b7 - 9 - 11',
    intervals: [0, 7, 10, 2, 5],
    weights: [1.0, 0.68, 0.76, 0.74, 0.78],
    complexityPenalty: 0.085,
    gospelBoost: 0.055,
  },
  {
    quality: 'Dominant 13th',
    suffix: '13',
    formula: '1 - 3 - 5 - b7 - 9 - 13',
    intervals: [0, 4, 7, 10, 2, 9],
    weights: [1.0, 0.74, 0.6, 0.76, 0.7, 0.78],
    complexityPenalty: 0.095,
    gospelBoost: 0.065,
  },
  {
    quality: 'Major 13th',
    suffix: 'maj13',
    formula: '1 - 3 - 5 - 7 - 9 - 13',
    intervals: [0, 4, 7, 11, 2, 9],
    weights: [1.0, 0.74, 0.6, 0.76, 0.7, 0.78],
    complexityPenalty: 0.098,
    gospelBoost: 0.06,
  },
  {
    quality: 'Minor 13th',
    suffix: 'm13',
    formula: '1 - b3 - 5 - b7 - 9 - 13',
    intervals: [0, 3, 7, 10, 2, 9],
    weights: [1.0, 0.76, 0.6, 0.76, 0.7, 0.76],
    complexityPenalty: 0.095,
    gospelBoost: 0.055,
  },
];

// Key Signature Metadata (Circle of Fifths)
const KEY_SIGNATURES: Record<
  string,
  { accidentalsCount: number; accidentalsType: 'sharps' | 'flats' | 'natural'; description: string; useFlats: boolean }
> = {
  'C Major': { accidentalsCount: 0, accidentalsType: 'natural', description: 'No sharps or flats', useFlats: false },
  'G Major': { accidentalsCount: 1, accidentalsType: 'sharps', description: '1 sharp (F#)', useFlats: false },
  'D Major': { accidentalsCount: 2, accidentalsType: 'sharps', description: '2 sharps (F#, C#)', useFlats: false },
  'A Major': { accidentalsCount: 3, accidentalsType: 'sharps', description: '3 sharps (F#, C#, G#)', useFlats: false },
  'E Major': { accidentalsCount: 4, accidentalsType: 'sharps', description: '4 sharps (F#, C#, G#, D#)', useFlats: false },
  'B Major': { accidentalsCount: 5, accidentalsType: 'sharps', description: '5 sharps (F#, C#, G#, D#, A#)', useFlats: false },
  'F# Major': { accidentalsCount: 6, accidentalsType: 'sharps', description: '6 sharps (F#, C#, G#, D#, A#, E#)', useFlats: false },
  'F Major': { accidentalsCount: 1, accidentalsType: 'flats', description: '1 flat (Bb)', useFlats: true },
  'Bb Major': { accidentalsCount: 2, accidentalsType: 'flats', description: '2 flats (Bb, Eb)', useFlats: true },
  'Eb Major': { accidentalsCount: 3, accidentalsType: 'flats', description: '3 flats (Bb, Eb, Ab)', useFlats: true },
  'Ab Major': { accidentalsCount: 4, accidentalsType: 'flats', description: '4 flats (Bb, Eb, Ab, Db)', useFlats: true },
  'Db Major': { accidentalsCount: 5, accidentalsType: 'flats', description: '5 flats (Bb, Eb, Ab, Db, Gb)', useFlats: true },
  'Gb Major': { accidentalsCount: 6, accidentalsType: 'flats', description: '6 flats (Bb, Eb, Ab, Db, Gb, Cb)', useFlats: true },

  'A Minor': { accidentalsCount: 0, accidentalsType: 'natural', description: 'No sharps or flats', useFlats: false },
  'E Minor': { accidentalsCount: 1, accidentalsType: 'sharps', description: '1 sharp (F#)', useFlats: false },
  'B Minor': { accidentalsCount: 2, accidentalsType: 'sharps', description: '2 sharps (F#, C#)', useFlats: false },
  'F# Minor': { accidentalsCount: 3, accidentalsType: 'sharps', description: '3 sharps (F#, C#, G#)', useFlats: false },
  'C# Minor': { accidentalsCount: 4, accidentalsType: 'sharps', description: '4 sharps (F#, C#, G#, D#)', useFlats: false },
  'G# Minor': { accidentalsCount: 5, accidentalsType: 'sharps', description: '5 sharps (F#, C#, G#, D#, A#)', useFlats: false },
  'D Minor': { accidentalsCount: 1, accidentalsType: 'flats', description: '1 flat (Bb)', useFlats: true },
  'G Minor': { accidentalsCount: 2, accidentalsType: 'flats', description: '2 flats (Bb, Eb)', useFlats: true },
  'C Minor': { accidentalsCount: 3, accidentalsType: 'flats', description: '3 flats (Bb, Eb, Ab)', useFlats: true },
  'F Minor': { accidentalsCount: 4, accidentalsType: 'flats', description: '4 flats (Bb, Eb, Ab, Db)', useFlats: true },
  'Bb Minor': { accidentalsCount: 5, accidentalsType: 'flats', description: '5 flats (Bb, Eb, Ab, Db, Gb)', useFlats: true },
  'Eb Minor': { accidentalsCount: 6, accidentalsType: 'flats', description: '6 flats (Bb, Eb, Ab, Db, Gb, Cb)', useFlats: true },
};

// Preferred enharmonic spelling per pitch class for Major and Minor keys
const MAJOR_TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const MINOR_TONICS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'] as const;

export function getPitchName(pc: number, useFlats: boolean): string {
  const norm = ((pc % 12) + 12) % 12;
  return useFlats ? FLAT_NOTES[norm] : SHARP_NOTES[norm];
}

export function shouldUseFlatsForKey(tonicPc: number, mode: 'Major' | 'Minor'): boolean {
  const name = mode === 'Major' ? `${MAJOR_TONICS[tonicPc]} Major` : `${MINOR_TONICS[tonicPc]} Minor`;
  return KEY_SIGNATURES[name]?.useFlats ?? false;
}

export function buildKeyMetadata(
  tonicPc: number,
  mode: 'Major' | 'Minor',
  confidence: number,
  runnerUpKey: string,
  runnerUpConfidence: number
): KeyAnalysis {
  const tonic = mode === 'Major' ? MAJOR_TONICS[tonicPc] : MINOR_TONICS[tonicPc];
  const displayName = `${tonic} ${mode}`;

  const relPc = mode === 'Major' ? (tonicPc + 9) % 12 : (tonicPc + 3) % 12;
  const relMode = mode === 'Major' ? 'Minor' : 'Major';
  const relTonic = relMode === 'Major' ? MAJOR_TONICS[relPc] : MINOR_TONICS[relPc];
  const relativeKey = `${relTonic} ${relMode}`;

  const sig = KEY_SIGNATURES[displayName] ?? {
    accidentalsCount: 0,
    accidentalsType: 'natural' as const,
    description: 'No sharps or flats',
    useFlats: false,
  };

  // Tonal center frequency in octave 4 (C4 = 261.63 Hz .. B4 = 493.88 Hz)
  const midiC4 = 60 + tonicPc;
  const tonalCenterHz = Number((440 * Math.pow(2, (midiC4 - 69) / 12)).toFixed(2));

  return {
    tonic,
    mode,
    displayName,
    relativeKey,
    sharpsOrFlats: sig.description,
    accidentalsCount: sig.accidentalsCount,
    accidentalsType: sig.accidentalsType,
    tonalCenterHz,
    confidence: Math.round(confidence),
    runnerUpKey,
    runnerUpConfidence: Math.round(runnerUpConfidence),
  };
}

// Krumhansl-Kessler / Temperley hybrid pitch-class profiles for Major & Minor
export const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
export const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function detectKeyFromChroma(chromaSum: number[], bassChromaSum?: number[]): KeyAnalysis {
  const total = chromaSum.reduce((a, b) => a + b, 0) || 1;
  const norm = chromaSum.map((v) => v / total);

  // Bass chroma gives strong tonal-center anchoring for root/tonic identification
  const bassTotal = bassChromaSum ? bassChromaSum.reduce((a, b) => a + b, 0) : 0;
  const bassNorm =
    bassChromaSum && bassTotal > 0 ? bassChromaSum.map((v) => v / bassTotal) : new Array(12).fill(0);

  const candidates: Array<{ pc: number; mode: 'Major' | 'Minor'; score: number; label: string }> = [];

  for (let pc = 0; pc < 12; pc++) {
    for (const mode of ['Major', 'Minor'] as const) {
      const profile = mode === 'Major' ? MAJOR_PROFILE : MINOR_PROFILE;
      const pMean = profile.reduce((a, b) => a + b, 0) / 12;
      const cMean = norm.reduce((a, b) => a + b, 0) / 12;

      let num = 0;
      let denP = 0;
      let denC = 0;
      for (let i = 0; i < 12; i++) {
        const cVal = norm[(pc + i) % 12] - cMean;
        const pVal = profile[i] - pMean;
        num += cVal * pVal;
        denC += cVal * cVal;
        denP += pVal * pVal;
      }
      const corr = denC > 0 && denP > 0 ? num / Math.sqrt(denC * denP) : 0;
      // Add subtle bass tonic & dominant anchor boost
      const bassAnchor = bassNorm[pc] * 0.14 + bassNorm[(pc + 7) % 12] * 0.06;
      const tonic = mode === 'Major' ? MAJOR_TONICS[pc] : MINOR_TONICS[pc];
      candidates.push({
        pc,
        mode,
        score: corr + bassAnchor,
        label: `${tonic} ${mode}`,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const second = candidates[1];

  // Calibrated confidence from Pearson correlation + separation margin
  const rawConf = Math.max(0, Math.min(1, (best.score + 0.25) / 1.15));
  const margin = Math.max(0, best.score - second.score);
  const confidence = Math.max(25, Math.min(99, rawConf * 75 + Math.min(margin * 180, 24)));
  const runnerUpConfidence = Math.max(15, Math.min(95, ((second.score + 0.25) / 1.15) * 75));

  return buildKeyMetadata(best.pc, best.mode, confidence, second.label, runnerUpConfidence);
}

// Movable-Do Solfa syllables (relative to Do)
const SOLFA_FROM_DO = ['Do', 'Di', 'Re', 'Me', 'Mi', 'Fa', 'Fi', 'Sol', 'Le', 'La', 'Te', 'Ti'] as const;

export function toSolfaSyllable(pitchPc: number, keyTonicPc: number, keyMode: 'Major' | 'Minor'): string {
  // In La-based minor, Do is 3 semitones above the minor tonic
  const doPc = keyMode === 'Major' ? keyTonicPc : (keyTonicPc + 3) % 12;
  const rel = ((pitchPc - doPc) % 12 + 12) % 12;
  return SOLFA_FROM_DO[rel];
}

const MAJOR_ROMAN: Record<number, string> = {
  0: 'I',
  1: 'bII',
  2: 'ii',
  3: 'bIII',
  4: 'iii',
  5: 'IV',
  6: '#iv',
  7: 'V',
  8: 'bVI',
  9: 'vi',
  10: 'bVII',
  11: 'vii°',
};

const MINOR_ROMAN: Record<number, string> = {
  0: 'i',
  1: 'bII',
  2: 'ii°',
  3: 'III',
  4: 'iii',
  5: 'iv',
  6: '#iv°',
  7: 'v',
  8: 'VI',
  9: 'vi',
  10: 'VII',
  11: 'vii°',
};

export function buildSolfaMapping(
  rootPc: number,
  bassPc: number,
  chordNotePcs: number[],
  qualitySuffix: string,
  keyTonicPc: number,
  keyMode: 'Major' | 'Minor'
): SolfaMapping {
  const rootSolfa = toSolfaSyllable(rootPc, keyTonicPc, keyMode);
  const bassSolfa = toSolfaSyllable(bassPc, keyTonicPc, keyMode);
  const noteSolfas = chordNotePcs.map((pc) => toSolfaSyllable(pc, keyTonicPc, keyMode));

  const degree = ((rootPc - keyTonicPc) % 12 + 12) % 12;
  let romanBase = keyMode === 'Major' ? MAJOR_ROMAN[degree] : MINOR_ROMAN[degree];

  // Adjust Roman numeral casing by detected chord quality
  const isMinorQuality = qualitySuffix.startsWith('m') && !qualitySuffix.startsWith('maj');
  const isDimQuality = qualitySuffix.includes('dim') || qualitySuffix.includes('m7b5');
  const isMajorQuality = !isMinorQuality && !isDimQuality;

  if (isMinorQuality) {
    romanBase = romanBase.toLowerCase();
  } else if (isMajorQuality && romanBase === romanBase.toLowerCase() && !romanBase.includes('°')) {
    romanBase = romanBase.toUpperCase();
  }

  let romanNumeral = `${romanBase}${qualitySuffix === 'm' ? '' : qualitySuffix}`;
  if (bassPc !== rootPc) {
    const bassDeg = toSolfaSyllable(bassPc, keyTonicPc, keyMode);
    romanNumeral = `${romanNumeral} (${bassDeg} bass)`;
  }

  // Functional / Gospel harmonic role description
  let harmonicRole = 'Diatonic harmony';
  if (keyMode === 'Major') {
    if (degree === 0) harmonicRole = 'Tonic resolution (Home / Do)';
    else if (degree === 5 && ((bassPc - keyTonicPc + 12) % 12 === 7)) harmonicRole = 'Gospel IV/V dominant pedal';
    else if (degree === 5) harmonicRole = 'Subdominant lift (Fa)';
    else if (degree === 7) harmonicRole = 'Dominant tension (Sol)';
    else if (degree === 2) harmonicRole = 'Pre-dominant ii movement (Re)';
    else if (degree === 9) harmonicRole = 'Relative minor vi color (La)';
    else if (degree === 4) harmonicRole = 'Mediant iii passing harmony (Mi)';
    else if (degree === 10) harmonicRole = 'Mixolydian bVII Afro-Gospel cadence (Te)';
    else if (isDimQuality) harmonicRole = 'Chromatic passing diminished bridge';
    else if (degree === 6) harmonicRole = 'Raised #IV gospel passing chord (Fi)';
  } else {
    if (degree === 0) harmonicRole = 'Minor tonic center (La)';
    else if (degree === 5) harmonicRole = 'Minor subdominant (Re)';
    else if (degree === 7) harmonicRole = 'Dominant / Harmonic minor V (Mi)';
    else if (degree === 3) harmonicRole = 'Relative major III (Do)';
    else if (degree === 8) harmonicRole = 'Submediant VI lift (Fa)';
    else if (degree === 10) harmonicRole = 'Natural minor VII cadence (Sol)';
  }

  return {
    rootSolfa,
    bassSolfa,
    noteSolfas,
    romanNumeral,
    scaleSystem: keyMode === 'Major' ? 'Major (Do-based)' : 'Minor (La-based)',
    harmonicRole,
  };
}

export function classifyGospelOrAfricanTag(
  rootPc: number,
  bassPc: number,
  qualitySuffix: string,
  keyTonicPc: number,
  keyMode: 'Major' | 'Minor',
  mode: AnalysisMode
): string | undefined {
  if (mode === 'standard') return undefined;

  const deg = ((rootPc - keyTonicPc) % 12 + 12) % 12;
  const bassDeg = ((bassPc - keyTonicPc) % 12 + 12) % 12;

  if (keyMode === 'Major') {
    if (deg === 5 && bassDeg === 7) return 'Gospel IV/V Pedal Dominant';
    if (deg === 3 && bassDeg === 5) return 'Afro-Gospel bIII/IV Suspension';
    if (deg === 0 && bassDeg === 4) return '1st Inversion I/3 Choir Walk-Up';
    if (deg === 7 && bassDeg === 11) return 'V/7 Leading-Tone Walk-Up';
    if (deg === 6 && qualitySuffix.includes('dim')) return '#iv°7 Gospel Passing Chord';
    if (deg === 1 && qualitySuffix.includes('dim')) return '#i°7 Chromatic Approach to ii';
    if (deg === 10 && !qualitySuffix.startsWith('m')) return 'bVII Afro-Gospel / Highlife Lift';
    if ((qualitySuffix === '9sus4' || qualitySuffix === '7sus4') && deg === 7) return 'Gospel Choir Suspended Dominant';
    if (qualitySuffix === '13' || qualitySuffix === 'maj9' || qualitySuffix === 'm11') return 'Extended Gospel Voicing';
    if (mode === 'makossa' && (deg === 0 || deg === 5 || deg === 7)) return 'Makossa Groove Anchor';
    if (mode === 'highlife' && (deg === 0 || deg === 2 || deg === 5 || deg === 7)) return 'Highlife Cadential Harmony';
    if (mode === 'ethiopian_gospel' && (qualitySuffix === 'm6' || qualitySuffix === 'add9' || deg === 8))
      return 'Ethiopian Pentatonic Harmonic Color';
  } else {
    if (deg === 7 && qualitySuffix.includes('7')) return 'Harmonic Minor V7 Pull';
    if (deg === 8 && (qualitySuffix === 'maj7' || qualitySuffix === '')) return 'VI Major Choir Swell';
    if (deg === 10 && qualitySuffix === '') return 'bVII Minor-Mode Cadence';
  }
  return undefined;
}

export function isModeGospelOrAfrican(mode: AnalysisMode): boolean {
  return mode !== 'standard';
}
