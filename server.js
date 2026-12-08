// server.ts
import "dotenv/config";
import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs3 from "node:fs";
import path2 from "node:path";
import { GoogleGenAI, Type } from "@google/genai";

// server/dsp.ts
import { spawn } from "node:child_process";
import fs from "node:fs";

// server/musicTheory.ts
var SHARP_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
var FLAT_NOTES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
var ANALYSIS_MODES = [
  {
    id: "standard",
    label: "Standard Studio",
    regionOrTradition: "Universal MIR",
    description: "Balanced Western, jazz, pop, and acoustic harmonic priors."
  },
  {
    id: "african_gospel",
    label: "African Gospel",
    regionOrTradition: "Pan-African Worship",
    description: "Prioritizes IV/V gospel dominants, passing dim7 chords, 9ths, 11ths, 13ths, and slash inversions."
  },
  {
    id: "hausa_gospel",
    label: "Hausa Gospel",
    regionOrTradition: "Northern Nigerian Worship",
    description: "Tuned for pentatonic-inflected melodies over I\u2013IV\u2013V, vi\u2013IV\u2013I\u2013V, and sus4/add9 choral cadences."
  },
  {
    id: "makossa",
    label: "Makossa",
    regionOrTradition: "Cameroonian Groove",
    description: "Tracks syncopated bass ostinatos, dominant 7th/9th horn stabs, and upbeat I\u2013IV\u2013V\u2013IV cycles."
  },
  {
    id: "afro_gospel",
    label: "Afro Gospel",
    regionOrTradition: "Contemporary Afro-Praise",
    description: "Handles Afrobeats-influenced 7th/9th/m11 voicings, 6/8 or 4/4 syncopation, and bVII substitutions."
  },
  {
    id: "ethiopian_gospel",
    label: "Ethiopian Gospel",
    regionOrTradition: "Tizita / Ambassel / Bati",
    description: "Accounts for Ethiopian pentatonic modal phrasing, minor-6th/add9 drone harmonies, and 6/8 compound pulses."
  },
  {
    id: "highlife",
    label: "Highlife",
    regionOrTradition: "West African Guitar & Brass",
    description: "Emphasizes two-guitar I\u2013IV\u2013I\u2013V / I\u2013ii\u2013V\u2013I progressions, 6th chords, and melodic bass counterpoint."
  },
  {
    id: "worship",
    label: "Worship Music",
    regionOrTradition: "Contemporary Praise",
    description: "Detects ambient pad add9/sus4 swells, 1st-inversion bass lines (I/3), and key-change lifts."
  },
  {
    id: "choir",
    label: "Choir Harmonies",
    regionOrTradition: "SATB Vocal Ensemble",
    description: "Captures close vocal triads, extended 7th/9th/11th choral clusters, and voice-led bass inversions."
  }
];
var CHORD_TEMPLATES = [
  {
    quality: "Major",
    suffix: "",
    formula: "1 - 3 - 5",
    intervals: [0, 4, 7],
    weights: [1, 0.85, 0.8],
    complexityPenalty: 0,
    gospelBoost: 0
  },
  {
    quality: "Minor",
    suffix: "m",
    formula: "1 - b3 - 5",
    intervals: [0, 3, 7],
    weights: [1, 0.88, 0.8],
    complexityPenalty: 0,
    gospelBoost: 0
  },
  {
    quality: "Sus2",
    suffix: "sus2",
    formula: "1 - 2 - 5",
    intervals: [0, 2, 7],
    weights: [1, 0.82, 0.82],
    complexityPenalty: 0.035,
    gospelBoost: 0.02
  },
  {
    quality: "Sus4",
    suffix: "sus4",
    formula: "1 - 4 - 5",
    intervals: [0, 5, 7],
    weights: [1, 0.84, 0.82],
    complexityPenalty: 0.03,
    gospelBoost: 0.03
  },
  {
    quality: "Diminished",
    suffix: "dim",
    formula: "1 - b3 - b5",
    intervals: [0, 3, 6],
    weights: [1, 0.85, 0.85],
    complexityPenalty: 0.045,
    gospelBoost: 0.025
  },
  {
    quality: "Augmented",
    suffix: "aug",
    formula: "1 - 3 - #5",
    intervals: [0, 4, 8],
    weights: [1, 0.85, 0.85],
    complexityPenalty: 0.055,
    gospelBoost: 0.025
  },
  {
    quality: "Dominant 7th",
    suffix: "7",
    formula: "1 - 3 - 5 - b7",
    intervals: [0, 4, 7, 10],
    weights: [1, 0.8, 0.72, 0.82],
    complexityPenalty: 0.04,
    gospelBoost: 0.04
  },
  {
    quality: "Major 7th",
    suffix: "maj7",
    formula: "1 - 3 - 5 - 7",
    intervals: [0, 4, 7, 11],
    weights: [1, 0.82, 0.72, 0.82],
    complexityPenalty: 0.045,
    gospelBoost: 0.045
  },
  {
    quality: "Minor 7th",
    suffix: "m7",
    formula: "1 - b3 - 5 - b7",
    intervals: [0, 3, 7, 10],
    weights: [1, 0.84, 0.72, 0.82],
    complexityPenalty: 0.04,
    gospelBoost: 0.045
  },
  {
    quality: "Half-Diminished 7th",
    suffix: "m7b5",
    formula: "1 - b3 - b5 - b7",
    intervals: [0, 3, 6, 10],
    weights: [1, 0.82, 0.82, 0.8],
    complexityPenalty: 0.06,
    gospelBoost: 0.035
  },
  {
    quality: "Diminished 7th",
    suffix: "dim7",
    formula: "1 - b3 - b5 - bb7",
    intervals: [0, 3, 6, 9],
    weights: [1, 0.82, 0.82, 0.82],
    complexityPenalty: 0.06,
    gospelBoost: 0.045
  },
  {
    quality: "Major 6th",
    suffix: "6",
    formula: "1 - 3 - 5 - 6",
    intervals: [0, 4, 7, 9],
    weights: [1, 0.8, 0.72, 0.76],
    complexityPenalty: 0.055,
    gospelBoost: 0.035
  },
  {
    quality: "Minor 6th",
    suffix: "m6",
    formula: "1 - b3 - 5 - 6",
    intervals: [0, 3, 7, 9],
    weights: [1, 0.82, 0.72, 0.76],
    complexityPenalty: 0.06,
    gospelBoost: 0.035
  },
  {
    quality: "Add 9th",
    suffix: "add9",
    formula: "1 - 3 - 5 - 9",
    intervals: [0, 4, 7, 2],
    weights: [1, 0.8, 0.72, 0.78],
    complexityPenalty: 0.055,
    gospelBoost: 0.045
  },
  {
    quality: "Dominant 9th",
    suffix: "9",
    formula: "1 - 3 - 5 - b7 - 9",
    intervals: [0, 4, 7, 10, 2],
    weights: [1, 0.75, 0.65, 0.78, 0.78],
    complexityPenalty: 0.07,
    gospelBoost: 0.055
  },
  {
    quality: "Major 9th",
    suffix: "maj9",
    formula: "1 - 3 - 5 - 7 - 9",
    intervals: [0, 4, 7, 11, 2],
    weights: [1, 0.75, 0.65, 0.78, 0.78],
    complexityPenalty: 0.075,
    gospelBoost: 0.055
  },
  {
    quality: "Minor 9th",
    suffix: "m9",
    formula: "1 - b3 - 5 - b7 - 9",
    intervals: [0, 3, 7, 10, 2],
    weights: [1, 0.78, 0.65, 0.78, 0.78],
    complexityPenalty: 0.07,
    gospelBoost: 0.055
  },
  {
    quality: "7th Sus4 (Gospel)",
    suffix: "7sus4",
    formula: "1 - 4 - 5 - b7",
    intervals: [0, 5, 7, 10],
    weights: [1, 0.82, 0.74, 0.82],
    complexityPenalty: 0.05,
    gospelBoost: 0.055
  },
  {
    quality: "9th Sus4 (Gospel)",
    suffix: "9sus4",
    formula: "1 - 4 - 5 - b7 - 9",
    intervals: [0, 5, 7, 10, 2],
    weights: [1, 0.78, 0.68, 0.78, 0.78],
    complexityPenalty: 0.07,
    gospelBoost: 0.065
  },
  {
    quality: "Minor 11th",
    suffix: "m11",
    formula: "1 - b3 - 5 - b7 - 9 - 11",
    intervals: [0, 3, 7, 10, 2, 5],
    weights: [1, 0.74, 0.62, 0.74, 0.72, 0.75],
    complexityPenalty: 0.088,
    gospelBoost: 0.06
  },
  {
    quality: "Dominant 11th",
    suffix: "11",
    formula: "1 - (3) - 5 - b7 - 9 - 11",
    intervals: [0, 7, 10, 2, 5],
    weights: [1, 0.68, 0.76, 0.74, 0.78],
    complexityPenalty: 0.085,
    gospelBoost: 0.055
  },
  {
    quality: "Dominant 13th",
    suffix: "13",
    formula: "1 - 3 - 5 - b7 - 9 - 13",
    intervals: [0, 4, 7, 10, 2, 9],
    weights: [1, 0.74, 0.6, 0.76, 0.7, 0.78],
    complexityPenalty: 0.095,
    gospelBoost: 0.065
  },
  {
    quality: "Major 13th",
    suffix: "maj13",
    formula: "1 - 3 - 5 - 7 - 9 - 13",
    intervals: [0, 4, 7, 11, 2, 9],
    weights: [1, 0.74, 0.6, 0.76, 0.7, 0.78],
    complexityPenalty: 0.098,
    gospelBoost: 0.06
  },
  {
    quality: "Minor 13th",
    suffix: "m13",
    formula: "1 - b3 - 5 - b7 - 9 - 13",
    intervals: [0, 3, 7, 10, 2, 9],
    weights: [1, 0.76, 0.6, 0.76, 0.7, 0.76],
    complexityPenalty: 0.095,
    gospelBoost: 0.055
  }
];
var KEY_SIGNATURES = {
  "C Major": { accidentalsCount: 0, accidentalsType: "natural", description: "No sharps or flats", useFlats: false },
  "G Major": { accidentalsCount: 1, accidentalsType: "sharps", description: "1 sharp (F#)", useFlats: false },
  "D Major": { accidentalsCount: 2, accidentalsType: "sharps", description: "2 sharps (F#, C#)", useFlats: false },
  "A Major": { accidentalsCount: 3, accidentalsType: "sharps", description: "3 sharps (F#, C#, G#)", useFlats: false },
  "E Major": { accidentalsCount: 4, accidentalsType: "sharps", description: "4 sharps (F#, C#, G#, D#)", useFlats: false },
  "B Major": { accidentalsCount: 5, accidentalsType: "sharps", description: "5 sharps (F#, C#, G#, D#, A#)", useFlats: false },
  "F# Major": { accidentalsCount: 6, accidentalsType: "sharps", description: "6 sharps (F#, C#, G#, D#, A#, E#)", useFlats: false },
  "F Major": { accidentalsCount: 1, accidentalsType: "flats", description: "1 flat (Bb)", useFlats: true },
  "Bb Major": { accidentalsCount: 2, accidentalsType: "flats", description: "2 flats (Bb, Eb)", useFlats: true },
  "Eb Major": { accidentalsCount: 3, accidentalsType: "flats", description: "3 flats (Bb, Eb, Ab)", useFlats: true },
  "Ab Major": { accidentalsCount: 4, accidentalsType: "flats", description: "4 flats (Bb, Eb, Ab, Db)", useFlats: true },
  "Db Major": { accidentalsCount: 5, accidentalsType: "flats", description: "5 flats (Bb, Eb, Ab, Db, Gb)", useFlats: true },
  "Gb Major": { accidentalsCount: 6, accidentalsType: "flats", description: "6 flats (Bb, Eb, Ab, Db, Gb, Cb)", useFlats: true },
  "A Minor": { accidentalsCount: 0, accidentalsType: "natural", description: "No sharps or flats", useFlats: false },
  "E Minor": { accidentalsCount: 1, accidentalsType: "sharps", description: "1 sharp (F#)", useFlats: false },
  "B Minor": { accidentalsCount: 2, accidentalsType: "sharps", description: "2 sharps (F#, C#)", useFlats: false },
  "F# Minor": { accidentalsCount: 3, accidentalsType: "sharps", description: "3 sharps (F#, C#, G#)", useFlats: false },
  "C# Minor": { accidentalsCount: 4, accidentalsType: "sharps", description: "4 sharps (F#, C#, G#, D#)", useFlats: false },
  "G# Minor": { accidentalsCount: 5, accidentalsType: "sharps", description: "5 sharps (F#, C#, G#, D#, A#)", useFlats: false },
  "D Minor": { accidentalsCount: 1, accidentalsType: "flats", description: "1 flat (Bb)", useFlats: true },
  "G Minor": { accidentalsCount: 2, accidentalsType: "flats", description: "2 flats (Bb, Eb)", useFlats: true },
  "C Minor": { accidentalsCount: 3, accidentalsType: "flats", description: "3 flats (Bb, Eb, Ab)", useFlats: true },
  "F Minor": { accidentalsCount: 4, accidentalsType: "flats", description: "4 flats (Bb, Eb, Ab, Db)", useFlats: true },
  "Bb Minor": { accidentalsCount: 5, accidentalsType: "flats", description: "5 flats (Bb, Eb, Ab, Db, Gb)", useFlats: true },
  "Eb Minor": { accidentalsCount: 6, accidentalsType: "flats", description: "6 flats (Bb, Eb, Ab, Db, Gb, Cb)", useFlats: true }
};
var MAJOR_TONICS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
var MINOR_TONICS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];
function getPitchName(pc, useFlats) {
  const norm = (pc % 12 + 12) % 12;
  return useFlats ? FLAT_NOTES[norm] : SHARP_NOTES[norm];
}
function shouldUseFlatsForKey(tonicPc, mode) {
  const name = mode === "Major" ? `${MAJOR_TONICS[tonicPc]} Major` : `${MINOR_TONICS[tonicPc]} Minor`;
  return KEY_SIGNATURES[name]?.useFlats ?? false;
}
function buildKeyMetadata(tonicPc, mode, confidence, runnerUpKey, runnerUpConfidence) {
  const tonic = mode === "Major" ? MAJOR_TONICS[tonicPc] : MINOR_TONICS[tonicPc];
  const displayName = `${tonic} ${mode}`;
  const relPc = mode === "Major" ? (tonicPc + 9) % 12 : (tonicPc + 3) % 12;
  const relMode = mode === "Major" ? "Minor" : "Major";
  const relTonic = relMode === "Major" ? MAJOR_TONICS[relPc] : MINOR_TONICS[relPc];
  const relativeKey = `${relTonic} ${relMode}`;
  const sig = KEY_SIGNATURES[displayName] ?? {
    accidentalsCount: 0,
    accidentalsType: "natural",
    description: "No sharps or flats",
    useFlats: false
  };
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
    runnerUpConfidence: Math.round(runnerUpConfidence)
  };
}
var MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
var MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function detectKeyFromChroma(chromaSum, bassChromaSum) {
  const total = chromaSum.reduce((a, b) => a + b, 0) || 1;
  const norm = chromaSum.map((v) => v / total);
  const bassTotal = bassChromaSum ? bassChromaSum.reduce((a, b) => a + b, 0) : 0;
  const bassNorm = bassChromaSum && bassTotal > 0 ? bassChromaSum.map((v) => v / bassTotal) : new Array(12).fill(0);
  const candidates = [];
  for (let pc = 0; pc < 12; pc++) {
    for (const mode of ["Major", "Minor"]) {
      const profile = mode === "Major" ? MAJOR_PROFILE : MINOR_PROFILE;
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
      const bassAnchor = bassNorm[pc] * 0.14 + bassNorm[(pc + 7) % 12] * 0.06;
      const tonic = mode === "Major" ? MAJOR_TONICS[pc] : MINOR_TONICS[pc];
      candidates.push({
        pc,
        mode,
        score: corr + bassAnchor,
        label: `${tonic} ${mode}`
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const second = candidates[1];
  const rawConf = Math.max(0, Math.min(1, (best.score + 0.25) / 1.15));
  const margin = Math.max(0, best.score - second.score);
  const confidence = Math.max(25, Math.min(99, rawConf * 75 + Math.min(margin * 180, 24)));
  const runnerUpConfidence = Math.max(15, Math.min(95, (second.score + 0.25) / 1.15 * 75));
  return buildKeyMetadata(best.pc, best.mode, confidence, second.label, runnerUpConfidence);
}
var SOLFA_FROM_DO = ["Do", "Di", "Re", "Me", "Mi", "Fa", "Fi", "Sol", "Le", "La", "Te", "Ti"];
function toSolfaSyllable(pitchPc, keyTonicPc, keyMode) {
  const doPc = keyMode === "Major" ? keyTonicPc : (keyTonicPc + 3) % 12;
  const rel = ((pitchPc - doPc) % 12 + 12) % 12;
  return SOLFA_FROM_DO[rel];
}
var MAJOR_ROMAN = {
  0: "I",
  1: "bII",
  2: "ii",
  3: "bIII",
  4: "iii",
  5: "IV",
  6: "#iv",
  7: "V",
  8: "bVI",
  9: "vi",
  10: "bVII",
  11: "vii\xB0"
};
var MINOR_ROMAN = {
  0: "i",
  1: "bII",
  2: "ii\xB0",
  3: "III",
  4: "iii",
  5: "iv",
  6: "#iv\xB0",
  7: "v",
  8: "VI",
  9: "vi",
  10: "VII",
  11: "vii\xB0"
};
function buildSolfaMapping(rootPc, bassPc, chordNotePcs, qualitySuffix, keyTonicPc, keyMode) {
  const rootSolfa = toSolfaSyllable(rootPc, keyTonicPc, keyMode);
  const bassSolfa = toSolfaSyllable(bassPc, keyTonicPc, keyMode);
  const noteSolfas = chordNotePcs.map((pc) => toSolfaSyllable(pc, keyTonicPc, keyMode));
  const degree = ((rootPc - keyTonicPc) % 12 + 12) % 12;
  let romanBase = keyMode === "Major" ? MAJOR_ROMAN[degree] : MINOR_ROMAN[degree];
  const isMinorQuality = qualitySuffix.startsWith("m") && !qualitySuffix.startsWith("maj");
  const isDimQuality = qualitySuffix.includes("dim") || qualitySuffix.includes("m7b5");
  const isMajorQuality = !isMinorQuality && !isDimQuality;
  if (isMinorQuality) {
    romanBase = romanBase.toLowerCase();
  } else if (isMajorQuality && romanBase === romanBase.toLowerCase() && !romanBase.includes("\xB0")) {
    romanBase = romanBase.toUpperCase();
  }
  let romanNumeral = `${romanBase}${qualitySuffix === "m" ? "" : qualitySuffix}`;
  if (bassPc !== rootPc) {
    const bassDeg = toSolfaSyllable(bassPc, keyTonicPc, keyMode);
    romanNumeral = `${romanNumeral} (${bassDeg} bass)`;
  }
  let harmonicRole = "Diatonic harmony";
  if (keyMode === "Major") {
    if (degree === 0) harmonicRole = "Tonic resolution (Home / Do)";
    else if (degree === 5 && (bassPc - keyTonicPc + 12) % 12 === 7) harmonicRole = "Gospel IV/V dominant pedal";
    else if (degree === 5) harmonicRole = "Subdominant lift (Fa)";
    else if (degree === 7) harmonicRole = "Dominant tension (Sol)";
    else if (degree === 2) harmonicRole = "Pre-dominant ii movement (Re)";
    else if (degree === 9) harmonicRole = "Relative minor vi color (La)";
    else if (degree === 4) harmonicRole = "Mediant iii passing harmony (Mi)";
    else if (degree === 10) harmonicRole = "Mixolydian bVII Afro-Gospel cadence (Te)";
    else if (isDimQuality) harmonicRole = "Chromatic passing diminished bridge";
    else if (degree === 6) harmonicRole = "Raised #IV gospel passing chord (Fi)";
  } else {
    if (degree === 0) harmonicRole = "Minor tonic center (La)";
    else if (degree === 5) harmonicRole = "Minor subdominant (Re)";
    else if (degree === 7) harmonicRole = "Dominant / Harmonic minor V (Mi)";
    else if (degree === 3) harmonicRole = "Relative major III (Do)";
    else if (degree === 8) harmonicRole = "Submediant VI lift (Fa)";
    else if (degree === 10) harmonicRole = "Natural minor VII cadence (Sol)";
  }
  return {
    rootSolfa,
    bassSolfa,
    noteSolfas,
    romanNumeral,
    scaleSystem: keyMode === "Major" ? "Major (Do-based)" : "Minor (La-based)",
    harmonicRole
  };
}
function classifyGospelOrAfricanTag(rootPc, bassPc, qualitySuffix, keyTonicPc, keyMode, mode) {
  if (mode === "standard") return void 0;
  const deg = ((rootPc - keyTonicPc) % 12 + 12) % 12;
  const bassDeg = ((bassPc - keyTonicPc) % 12 + 12) % 12;
  if (keyMode === "Major") {
    if (deg === 5 && bassDeg === 7) return "Gospel IV/V Pedal Dominant";
    if (deg === 3 && bassDeg === 5) return "Afro-Gospel bIII/IV Suspension";
    if (deg === 0 && bassDeg === 4) return "1st Inversion I/3 Choir Walk-Up";
    if (deg === 7 && bassDeg === 11) return "V/7 Leading-Tone Walk-Up";
    if (deg === 6 && qualitySuffix.includes("dim")) return "#iv\xB07 Gospel Passing Chord";
    if (deg === 1 && qualitySuffix.includes("dim")) return "#i\xB07 Chromatic Approach to ii";
    if (deg === 10 && !qualitySuffix.startsWith("m")) return "bVII Afro-Gospel / Highlife Lift";
    if ((qualitySuffix === "9sus4" || qualitySuffix === "7sus4") && deg === 7) return "Gospel Choir Suspended Dominant";
    if (qualitySuffix === "13" || qualitySuffix === "maj9" || qualitySuffix === "m11") return "Extended Gospel Voicing";
    if (mode === "makossa" && (deg === 0 || deg === 5 || deg === 7)) return "Makossa Groove Anchor";
    if (mode === "highlife" && (deg === 0 || deg === 2 || deg === 5 || deg === 7)) return "Highlife Cadential Harmony";
    if (mode === "ethiopian_gospel" && (qualitySuffix === "m6" || qualitySuffix === "add9" || deg === 8))
      return "Ethiopian Pentatonic Harmonic Color";
  } else {
    if (deg === 7 && qualitySuffix.includes("7")) return "Harmonic Minor V7 Pull";
    if (deg === 8 && (qualitySuffix === "maj7" || qualitySuffix === "")) return "VI Major Choir Swell";
    if (deg === 10 && qualitySuffix === "") return "bVII Minor-Mode Cadence";
  }
  return void 0;
}
function isModeGospelOrAfrican(mode) {
  return mode !== "standard";
}

// server/dsp.ts
var SAMPLE_RATE = 22050;
var FFT_SIZE = 8192;
var HALF_FFT = FFT_SIZE / 2;
var HANN_WINDOW = new Float64Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) {
  HANN_WINDOW[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (FFT_SIZE - 1)));
}
var BIT_REV = new Uint32Array(FFT_SIZE);
{
  const bits = Math.log2(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    let rev = 0;
    for (let j = 0; j < bits; j++) {
      if (i >> j & 1) rev |= 1 << bits - 1 - j;
    }
    BIT_REV[i] = rev;
  }
}
var COS_TABLE = new Float64Array(HALF_FFT);
var SIN_TABLE = new Float64Array(HALF_FFT);
for (let i = 0; i < HALF_FFT; i++) {
  const angle = -2 * Math.PI * i / FFT_SIZE;
  COS_TABLE[i] = Math.cos(angle);
  SIN_TABLE[i] = Math.sin(angle);
}
function fftMagnitude(frame, offset, magOut, re, im) {
  for (let i = 0; i < FFT_SIZE; i++) {
    const rev = BIT_REV[i];
    re[rev] = (offset + i < frame.length ? frame[offset + i] : 0) * HANN_WINDOW[i];
    im[rev] = 0;
  }
  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = FFT_SIZE / size;
    for (let start = 0; start < FFT_SIZE; start += size) {
      for (let k = 0; k < half; k++) {
        const twIdx = k * step;
        const wr = COS_TABLE[twIdx];
        const wi = SIN_TABLE[twIdx];
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const tr = wr * re[oddIdx] - wi * im[oddIdx];
        const ti = wr * im[oddIdx] + wi * re[oddIdx];
        re[oddIdx] = re[evenIdx] - tr;
        im[oddIdx] = im[evenIdx] - ti;
        re[evenIdx] += tr;
        im[evenIdx] += ti;
      }
    }
  }
  const norm = 2 / FFT_SIZE;
  for (let b = 0; b <= HALF_FFT; b++) {
    const r = re[b];
    const m = im[b];
    magOut[b] = Math.sqrt(r * r + m * m) * norm;
  }
}
function medianOfArray(arr, len) {
  const copy = Array.from(arr.slice(0, len)).sort((a, b) => a - b);
  const mid = Math.floor(len / 2);
  return len % 2 === 1 ? copy[mid] : 0.5 * (copy[mid - 1] + copy[mid]);
}
async function checkFfmpegAvailable() {
  return new Promise((resolve) => {
    const proc = spawn("ffmpeg", ["-version"]);
    proc.on("error", () => resolve(false));
    proc.on("close", (code) => resolve(code === 0));
  });
}
async function checkPythonLibrosaAvailable() {
  return new Promise((resolve) => {
    const proc = spawn("python3", ["-c", 'import librosa, scipy, numpy; print("OK")']);
    let out = "";
    proc.stdout.on("data", (d) => out += d.toString());
    proc.on("error", () => resolve({ pythonAvailable: false, librosaAvailable: false }));
    proc.on("close", (code) => {
      resolve({
        pythonAvailable: true,
        librosaAvailable: code === 0 && out.includes("OK")
      });
    });
  });
}
async function decodeAudioToPCM(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error("Audio file not found on server storage.");
  }
  return new Promise((resolve, reject) => {
    const args = [
      "-v",
      "error",
      "-i",
      filePath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      String(SAMPLE_RATE),
      "-f",
      "f32le",
      "pipe:1"
    ];
    const proc = spawn("ffmpeg", args);
    const chunks = [];
    let stderrText = "";
    proc.stdout.on("data", (chunk) => chunks.push(chunk));
    proc.stderr.on("data", (chunk) => stderrText += chunk.toString());
    proc.on("error", (err) => {
      reject(new Error(`FFmpeg failed to launch: ${err.message}`));
    });
    proc.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Audio decoding failed (FFmpeg exit ${code}): ${stderrText.trim() || "Unsupported or corrupted audio stream."}`));
        return;
      }
      const raw = Buffer.concat(chunks);
      const byteLength = raw.byteLength - raw.byteLength % 4;
      if (byteLength < SAMPLE_RATE * 0.4 * 4) {
        reject(new Error("Audio is too short (minimum 0.4 seconds required for spectral analysis)."));
        return;
      }
      const aligned = new ArrayBuffer(byteLength);
      new Uint8Array(aligned).set(raw.subarray(0, byteLength));
      const samples = new Float32Array(aligned);
      const duration = samples.length / SAMPLE_RATE;
      resolve({ samples, duration });
    });
  });
}
function buildLogFreqBank(tuningCents) {
  const bins = [];
  const df = SAMPLE_RATE / FFT_SIZE;
  const a4Hz = 440 * Math.pow(2, tuningCents / 1200);
  for (let midi = 24; midi <= 95; midi++) {
    const centerHz = a4Hz * Math.pow(2, (midi - 69) / 12);
    const bandwidthHz = Math.max(df * 1.4, centerHz * 0.05946);
    const lowHz = centerHz - bandwidthHz * 1.4;
    const highHz = centerHz + bandwidthHz * 1.4;
    const startBin = Math.max(1, Math.floor(lowHz / df));
    const endBin = Math.min(HALF_FFT - 1, Math.ceil(highHz / df));
    const weights = [];
    let wSum = 0;
    for (let b = startBin; b <= endBin; b++) {
      const freq = b * df;
      const dist = (freq - centerHz) / (bandwidthHz * 0.65);
      const w = Math.exp(-0.5 * dist * dist);
      weights.push(w);
      wSum += w;
    }
    if (wSum > 0) {
      for (let i = 0; i < weights.length; i++) weights[i] /= wSum;
    }
    bins.push({ midi, centerHz, startBin, endBin, weights });
  }
  return bins;
}
function estimateTuningCents(stftMags, sampleFrames) {
  const df = SAMPLE_RATE / FFT_SIZE;
  const candidateCents = [-40, -30, -20, -10, 0, 10, 20, 30, 40];
  let bestCents = 0;
  let bestScore = -1;
  for (const cents of candidateCents) {
    const a4 = 440 * Math.pow(2, cents / 1200);
    let score = 0;
    for (const fIdx of sampleFrames) {
      const mag = stftMags[fIdx];
      for (let midi = 48; midi <= 84; midi++) {
        const hz = a4 * Math.pow(2, (midi - 69) / 12);
        const bin = Math.round(hz / df);
        if (bin > 1 && bin < HALF_FFT - 1) {
          score += mag[bin] * 1 - 0.35 * (mag[bin - 1] + mag[bin + 1]);
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCents = cents;
    }
  }
  return bestCents;
}
function normalizeChroma(v) {
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  if (norm <= 1e-9) return new Array(12).fill(0);
  return v.map((x) => x / norm);
}
function estimateTempoAndBeats(odf, frameDt, mode) {
  const numFrames = odf.length;
  if (numFrames < 20) {
    return {
      bpm: 0,
      bpmConfidence: 0,
      beats: [],
      timeSignature: "4/4",
      beatsPerBar: 4,
      subdivision: "16th / Quarter",
      rhythmPattern: "Insufficient duration for tempo lock",
      onsetsCount: 0
    };
  }
  let odfMean = 0;
  for (let i = 0; i < numFrames; i++) odfMean += odf[i];
  odfMean /= numFrames;
  const onsetTimes = [];
  for (let i = 2; i < numFrames - 2; i++) {
    const localWin = 8;
    const s = Math.max(0, i - localWin);
    const e = Math.min(numFrames, i + localWin + 1);
    let localSum = 0;
    for (let j = s; j < e; j++) localSum += odf[j];
    const localThresh = localSum / (e - s) * 1.45 + odfMean * 0.25;
    if (odf[i] > localThresh && odf[i] >= odf[i - 1] && odf[i] >= odf[i + 1] && odf[i] > 1e-5) {
      const t = i * frameDt;
      if (onsetTimes.length === 0 || t - onsetTimes[onsetTimes.length - 1] > 0.08) {
        onsetTimes.push(t);
      }
    }
  }
  const odfCentered = new Float64Array(numFrames);
  for (let i = 0; i < numFrames; i++) {
    const s = Math.max(0, i - 16);
    const e = Math.min(numFrames, i + 17);
    let m = 0;
    for (let j = s; j < e; j++) m += odf[j];
    odfCentered[i] = Math.max(0, odf[i] - m / (e - s));
  }
  const preferredBpm = mode === "makossa" || mode === "highlife" ? 116 : mode === "worship" || mode === "ethiopian_gospel" ? 76 : 104;
  const bpmScores = [];
  for (let bpm2 = 56; bpm2 <= 184; bpm2 += 0.5) {
    const periodFrames = 60 / bpm2 / frameDt;
    const lag = Math.round(periodFrames);
    if (lag < 2 || lag >= numFrames - 2) continue;
    let corr = 0;
    let normA = 0;
    let normB = 0;
    const count = numFrames - lag;
    for (let i = 0; i < count; i++) {
      const a = odfCentered[i];
      const b = odfCentered[i + lag];
      corr += a * b;
      normA += a * a;
      normB += b * b;
    }
    const rawCorr = normA > 0 && normB > 0 ? corr / Math.sqrt(normA * normB) : 0;
    const lag2 = lag * 2;
    let corr2 = 0;
    if (lag2 < numFrames - 2) {
      let c2 = 0;
      let n2 = 0;
      for (let i = 0; i < numFrames - lag2; i++) {
        c2 += odfCentered[i] * odfCentered[i + lag2];
        n2 += odfCentered[i + lag2] * odfCentered[i + lag2];
      }
      corr2 = normA > 0 && n2 > 0 ? c2 / Math.sqrt(normA * n2) : 0;
    }
    const logDist = Math.log2(bpm2 / preferredBpm);
    const prior = Math.exp(-0.5 * (logDist / 0.65) ** 2);
    const combined = (0.72 * rawCorr + 0.28 * corr2) * (0.8 + 0.2 * prior);
    bpmScores.push({ bpm: bpm2, score: combined, rawCorr });
  }
  bpmScores.sort((a, b) => b.score - a.score);
  const topBpm = bpmScores[0] ?? { bpm: 100, score: 0, rawCorr: 0 };
  const secondDistinct = bpmScores.find((x) => Math.abs(x.bpm - topBpm.bpm) > 6) ?? { bpm: topBpm.bpm, score: 0, rawCorr: 0 };
  const bpm = Math.round(topBpm.bpm);
  const bpmConfidence = Math.round(
    Math.max(15, Math.min(98, topBpm.rawCorr * 120 + Math.max(0, topBpm.score - secondDistinct.score) * 140))
  );
  const beatPeriod = 60 / bpm / frameDt;
  const cumScore = new Float64Array(numFrames);
  const backPtr = new Int32Array(numFrames).fill(-1);
  const minLag = Math.max(2, Math.round(beatPeriod * 0.55));
  const maxLag = Math.min(numFrames - 1, Math.round(beatPeriod * 1.65));
  for (let t = 0; t < numFrames; t++) {
    let bestPrevScore = 0;
    let bestPrev = -1;
    const startP = Math.max(0, t - maxLag);
    const endP = t - minLag;
    for (let p = startP; p <= endP; p++) {
      const dt = t - p;
      const ratio = dt / beatPeriod;
      const penalty = -3.2 * Math.log(ratio) ** 2;
      const cand = cumScore[p] + penalty;
      if (cand > bestPrevScore) {
        bestPrevScore = cand;
        bestPrev = p;
      }
    }
    cumScore[t] = odfCentered[t] + bestPrevScore;
    backPtr[t] = bestPrev;
  }
  let bestEnd = numFrames - 1;
  let bestEndVal = -Infinity;
  const tailStart = Math.max(0, numFrames - Math.round(beatPeriod * 1.5) - 1);
  for (let t = tailStart; t < numFrames; t++) {
    if (cumScore[t] > bestEndVal) {
      bestEndVal = cumScore[t];
      bestEnd = t;
    }
  }
  const beatFrames = [];
  let cur = bestEnd;
  while (cur >= 0) {
    beatFrames.push(cur);
    cur = backPtr[cur];
  }
  beatFrames.reverse();
  const beatStrengths = beatFrames.map((f) => odf[f]);
  const evaluateMeter = (beatsPerBar2) => {
    let bestOffset = 0;
    let bestContrast = -Infinity;
    for (let offset = 0; offset < beatsPerBar2; offset++) {
      let downSum = 0;
      let downCnt = 0;
      let otherSum = 0;
      let otherCnt = 0;
      for (let i = 0; i < beatStrengths.length; i++) {
        if ((i - offset + beatsPerBar2) % beatsPerBar2 === 0) {
          downSum += beatStrengths[i];
          downCnt++;
        } else {
          otherSum += beatStrengths[i];
          otherCnt++;
        }
      }
      const diff = (downCnt > 0 ? downSum / downCnt : 0) - (otherCnt > 0 ? otherSum / otherCnt : 0);
      if (diff > bestContrast) {
        bestContrast = diff;
        bestOffset = offset;
      }
    }
    return { offset: bestOffset, contrast: bestContrast };
  };
  const m4 = evaluateMeter(4);
  const m3 = evaluateMeter(3);
  let beatsPerBar = 4;
  let downbeatOffset = m4.offset;
  let timeSignature = "4/4";
  let subdivision = "Eighth / Sixteenth Groove";
  let rhythmPattern = "Steady 4/4 Pulse";
  if (m3.contrast > m4.contrast * 1.25 && beatFrames.length >= 6) {
    beatsPerBar = 3;
    downbeatOffset = m3.offset;
    timeSignature = bpm >= 100 ? "6/8" : "3/4";
    subdivision = "Triple Compound Subdivision";
    rhythmPattern = timeSignature === "6/8" ? "6/8 Compound Gospel / Praise Groove" : "3/4 Triple Meter";
  } else if (mode === "afro_gospel" || mode === "african_gospel" || mode === "ethiopian_gospel") {
    let tripletEnergy = 0;
    let dupleEnergy = 0;
    for (let i = 0; i < beatFrames.length - 1; i++) {
      const f0 = beatFrames[i];
      const f1 = beatFrames[i + 1];
      const span = f1 - f0;
      if (span >= 6) {
        const half = Math.round(f0 + span * 0.5);
        const t1 = Math.round(f0 + span / 3);
        const t2 = Math.round(f0 + 2 * span / 3);
        dupleEnergy += odf[half];
        tripletEnergy += 0.5 * (odf[t1] + odf[t2]);
      }
    }
    if (tripletEnergy > dupleEnergy * 1.12) {
      timeSignature = "12/8";
      subdivision = "Triplet Compound (12/8)";
      rhythmPattern = "12/8 Afro-Gospel / Compound Worship Sway";
    } else {
      rhythmPattern = "4/4 Contemporary Gospel / Praise Groove";
    }
  } else if (mode === "makossa") {
    rhythmPattern = "Syncopated 4/4 Makossa Dance Groove";
  } else if (mode === "highlife") {
    rhythmPattern = "4/4 West African Highlife Pulse";
  }
  const maxStr = Math.max(...beatStrengths, 1e-6);
  const beats = beatFrames.map((f, idx) => {
    const rel = ((idx - downbeatOffset) % beatsPerBar + beatsPerBar) % beatsPerBar;
    const bar = Math.floor((idx - downbeatOffset + beatsPerBar) / beatsPerBar);
    return {
      time: Number((f * frameDt).toFixed(3)),
      bar: Math.max(1, bar),
      beatInBar: rel + 1,
      isDownbeat: rel === 0,
      strength: Number((beatStrengths[idx] / maxStr).toFixed(3))
    };
  });
  return {
    bpm,
    bpmConfidence,
    beats,
    timeSignature,
    beatsPerBar,
    subdivision,
    rhythmPattern,
    onsetsCount: onsetTimes.length
  };
}
async function analyzeAudioFile(filePath, fileName, recordingId, audioUrl, mode) {
  const { samples, duration } = await decodeAudioToPCM(filePath);
  const pyStatus = await checkPythonLibrosaAvailable();
  const hopSize = duration > 210 ? 1536 : 1024;
  const frameDt = hopSize / SAMPLE_RATE;
  const numFrames = Math.max(1, Math.floor((samples.length - FFT_SIZE) / hopSize) + 1);
  const stftMags = new Array(numFrames);
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const numWaveBins = Math.min(360, Math.max(60, Math.round(duration * 6)));
  const wavePeaks = new Array(numWaveBins).fill(0);
  const waveRms = new Array(numWaveBins).fill(0);
  const samplesPerWaveBin = Math.max(1, Math.floor(samples.length / numWaveBins));
  for (let b = 0; b < numWaveBins; b++) {
    const start = b * samplesPerWaveBin;
    const end = Math.min(samples.length, start + samplesPerWaveBin);
    let pk = 0;
    let sq = 0;
    for (let s = start; s < end; s++) {
      const v = Math.abs(samples[s]);
      if (v > pk) pk = v;
      sq += v * v;
    }
    wavePeaks[b] = Number(Math.min(1, pk).toFixed(4));
    waveRms[b] = Number(Math.sqrt(sq / Math.max(1, end - start)).toFixed(4));
  }
  const frameRms = new Float64Array(numFrames);
  let totalRmsSq = 0;
  for (let f = 0; f < numFrames; f++) {
    const offset = f * hopSize;
    const mag = new Float64Array(HALF_FFT + 1);
    fftMagnitude(samples, offset, mag, re, im);
    stftMags[f] = mag;
    let sq = 0;
    const end = Math.min(samples.length, offset + FFT_SIZE);
    for (let s = offset; s < end; s++) sq += samples[s] * samples[s];
    const rms = Math.sqrt(sq / Math.max(1, end - offset));
    frameRms[f] = rms;
    totalRmsSq += rms * rms;
  }
  const meanRms = Math.sqrt(totalRmsSq / numFrames);
  const meanSignalRmsDb = Number((20 * Math.log10(Math.max(1e-7, meanRms))).toFixed(1));
  const activeIndices = [];
  for (let f = 0; f < numFrames; f += Math.max(1, Math.floor(numFrames / 40))) {
    if (frameRms[f] > meanRms * 0.4) activeIndices.push(f);
  }
  const tuningOffsetCents = activeIndices.length > 0 ? estimateTuningCents(stftMags, activeIndices) : 0;
  const tuningA4Hz = Number((440 * Math.pow(2, tuningOffsetCents / 1200)).toFixed(2));
  const cqtBank = buildLogFreqBank(tuningOffsetCents);
  const numCqtBins = cqtBank.length;
  const cqtSpec = new Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const mag = stftMags[f];
    const row = new Float64Array(numCqtBins);
    for (let b = 0; b < numCqtBins; b++) {
      const spec = cqtBank[b];
      let e = 0;
      for (let k = spec.startBin, w = 0; k <= spec.endBin; k++, w++) {
        e += mag[k] * spec.weights[w];
      }
      row[b] = e;
    }
    cqtSpec[f] = row;
  }
  const hRadius = 5;
  const pRadius = 5;
  const harmonicSpec = new Array(numFrames);
  const percussiveSpec = new Array(numFrames);
  const tempTime = new Float64Array(hRadius * 2 + 1);
  const tempFreq = new Float64Array(pRadius * 2 + 1);
  let totalHarmonicEnergy = 0;
  let totalPercussiveEnergy = 0;
  for (let f = 0; f < numFrames; f++) {
    const hRow = new Float64Array(numCqtBins);
    const pRow = new Float64Array(numCqtBins);
    const cur = cqtSpec[f];
    for (let b = 0; b < numCqtBins; b++) {
      let tLen = 0;
      for (let dt = -hRadius; dt <= hRadius; dt++) {
        const fi = Math.min(numFrames - 1, Math.max(0, f + dt));
        tempTime[tLen++] = cqtSpec[fi][b];
      }
      const hMed = medianOfArray(tempTime, tLen);
      let fLen = 0;
      for (let db = -pRadius; db <= pRadius; db++) {
        const bi = Math.min(numCqtBins - 1, Math.max(0, b + db));
        tempFreq[fLen++] = cur[bi];
      }
      const pMed = medianOfArray(tempFreq, fLen);
      const h2 = hMed * hMed;
      const p2 = pMed * pMed;
      const denom = h2 + p2 + 1e-18;
      const hVal = cur[b] * (h2 / denom);
      const pVal = cur[b] * (p2 / denom);
      hRow[b] = hVal;
      pRow[b] = pVal;
      totalHarmonicEnergy += hVal * hVal;
      totalPercussiveEnergy += pVal * pVal;
    }
    harmonicSpec[f] = hRow;
    percussiveSpec[f] = pRow;
  }
  const totalHp = totalHarmonicEnergy + totalPercussiveEnergy + 1e-18;
  const harmonicEnergyRatio = Number((totalHarmonicEnergy / totalHp * 100).toFixed(1));
  const percussiveEnergyRatio = Number((totalPercussiveEnergy / totalHp * 100).toFixed(1));
  const odf = new Float64Array(numFrames);
  for (let f = 1; f < numFrames; f++) {
    let flux = 0;
    const prevP = percussiveSpec[f - 1];
    const curP = percussiveSpec[f];
    const prevC = cqtSpec[f - 1];
    const curC = cqtSpec[f];
    for (let b = 0; b < numCqtBins; b++) {
      const dp = Math.log1p(curP[b] * 50) - Math.log1p(prevP[b] * 50);
      const dc = Math.log1p(curC[b] * 50) - Math.log1p(prevC[b] * 50);
      if (dp > 0) flux += dp * 0.7;
      if (dc > 0) flux += dc * 0.3;
    }
    odf[f] = flux;
  }
  const rhythm = estimateTempoAndBeats(odf, frameDt, mode);
  const frameChroma = new Array(numFrames);
  const frameBassChroma = new Array(numFrames);
  const globalChroma = new Array(12).fill(0);
  const globalBassChroma = new Array(12).fill(0);
  let bassBandEnergy = 0;
  let midHarmonicEnergy = 0;
  let highHarmonicEnergy = 0;
  for (let f = 0; f < numFrames; f++) {
    const hRow = harmonicSpec[f];
    const chroma = new Array(12).fill(0);
    const bass = new Array(12).fill(0);
    for (let b = 4; b <= 59; b++) {
      const midi = b + 24;
      const pc = midi % 12;
      const val = Math.log1p(hRow[b] * 120);
      const octWeight = midi >= 48 && midi <= 71 ? 1.15 : midi < 36 ? 0.65 : 0.85;
      chroma[pc] += val * octWeight;
    }
    for (let b = 0; b <= 31; b++) {
      const midi = b + 24;
      const pc = midi % 12;
      const fund = Math.log1p(hRow[b] * 140);
      const harm2 = b + 12 < numCqtBins ? Math.log1p(hRow[b + 12] * 100) : 0;
      const bassWeight = midi <= 48 ? 1.2 : 0.75;
      const salience = (0.72 * fund + 0.28 * Math.min(fund * 1.5, harm2)) * bassWeight;
      bass[pc] += salience;
      bassBandEnergy += hRow[b] * hRow[b];
    }
    for (let b = 24; b <= 55; b++) midHarmonicEnergy += hRow[b] * hRow[b];
    for (let b = 56; b < numCqtBins; b++) highHarmonicEnergy += hRow[b] * hRow[b];
    const normC = normalizeChroma(chroma);
    const normB = normalizeChroma(bass);
    frameChroma[f] = normC;
    frameBassChroma[f] = normB;
    const w = frameRms[f] > meanRms * 0.15 ? 1 : 0.1;
    for (let i = 0; i < 12; i++) {
      globalChroma[i] += normC[i] * w;
      globalBassChroma[i] += normB[i] * w;
    }
  }
  const primaryKey = detectKeyFromChroma(globalChroma, globalBassChroma);
  const keyTonicPc = (primaryKey.mode === "Major" ? ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] : ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"]).indexOf(primaryKey.tonic);
  const resolvedKeyTonicPc = keyTonicPc >= 0 ? keyTonicPc : 0;
  const useFlats = shouldUseFlatsForKey(resolvedKeyTonicPc, primaryKey.mode);
  const modulations = [];
  if (duration >= 16) {
    const winFrames = Math.max(10, Math.round(10 / frameDt));
    const stepFrames = Math.max(4, Math.round(4 / frameDt));
    let currentStableKey = primaryKey.displayName;
    let pendingKey = null;
    let pendingCount = 0;
    for (let start = 0; start + winFrames <= numFrames; start += stepFrames) {
      const winChroma = new Array(12).fill(0);
      const winBass = new Array(12).fill(0);
      let winRms = 0;
      for (let f = start; f < start + winFrames; f++) {
        winRms += frameRms[f];
        for (let i = 0; i < 12; i++) {
          winChroma[i] += frameChroma[f][i];
          winBass[i] += frameBassChroma[f][i];
        }
      }
      if (winRms / winFrames < meanRms * 0.25) continue;
      const winKey = detectKeyFromChroma(winChroma, winBass);
      if (winKey.displayName !== currentStableKey && winKey.confidence >= 68) {
        if (pendingKey === winKey.displayName) {
          pendingCount++;
        } else {
          pendingKey = winKey.displayName;
          pendingCount = 1;
        }
        if (pendingCount >= 2) {
          modulations.push({
            timestamp: Number((start * frameDt).toFixed(2)),
            fromKey: currentStableKey,
            toKey: winKey.displayName,
            confidence: winKey.confidence
          });
          currentStableKey = winKey.displayName;
          pendingKey = null;
          pendingCount = 0;
        }
      } else {
        pendingKey = null;
        pendingCount = 0;
      }
    }
  }
  const gospelMode = isModeGospelOrAfrican(mode);
  const templateVectors = CHORD_TEMPLATES.map((tpl) => {
    const vec = new Array(12).fill(0);
    tpl.intervals.forEach((interval, idx) => {
      vec[interval % 12] = tpl.weights[idx];
    });
    return normalizeChroma(vec);
  });
  const stepDuration = 0.25;
  const framesPerStep = Math.max(1, Math.round(stepDuration / frameDt));
  const numSteps = Math.max(1, Math.ceil(numFrames / framesPerStep));
  const stepChroma = [];
  const stepBass = [];
  const stepRms = [];
  for (let s = 0; s < numSteps; s++) {
    const fStart = s * framesPerStep;
    const fEnd = Math.min(numFrames, fStart + framesPerStep);
    const avgC = new Array(12).fill(0);
    const avgB = new Array(12).fill(0);
    let rmsSum = 0;
    for (let f = fStart; f < fEnd; f++) {
      rmsSum += frameRms[f];
      for (let i = 0; i < 12; i++) {
        avgC[i] += frameChroma[f][i];
        avgB[i] += frameBassChroma[f][i];
      }
    }
    stepChroma.push(normalizeChroma(avgC));
    stepBass.push(normalizeChroma(avgB));
    stepRms.push(rmsSum / Math.max(1, fEnd - fStart));
  }
  const numTemplates = CHORD_TEMPLATES.length;
  const totalChordStates = 12 * numTemplates;
  const NC_STATE = totalChordStates;
  const totalStates = totalChordStates + 1;
  const majorScaleOffsets = /* @__PURE__ */ new Set([0, 2, 4, 5, 7, 9, 11]);
  const minorScaleOffsets = /* @__PURE__ */ new Set([0, 2, 3, 5, 7, 8, 10, 11]);
  const activeScaleSet = primaryKey.mode === "Major" ? majorScaleOffsets : minorScaleOffsets;
  const emissionScores = new Array(numSteps);
  const rawCosineScores = new Array(numSteps);
  const silenceThreshold = Math.max(25e-4, meanRms * 0.08);
  for (let s = 0; s < numSteps; s++) {
    const eRow = new Float64Array(totalStates);
    const cRow = new Float64Array(totalStates);
    const cVec = stepChroma[s];
    const bVec = stepBass[s];
    const isSilent = stepRms[s] < silenceThreshold;
    if (isSilent) {
      for (let st = 0; st < totalChordStates; st++) {
        eRow[st] = -1;
        cRow[st] = 0;
      }
      eRow[NC_STATE] = 0.9;
      cRow[NC_STATE] = 0.9;
    } else {
      eRow[NC_STATE] = 0.28;
      cRow[NC_STATE] = 0.25;
      for (let root = 0; root < 12; root++) {
        const rootRel = ((root - resolvedKeyTonicPc) % 12 + 12) % 12;
        const isDiatonicRoot = activeScaleSet.has(rootRel);
        const bassRootMatch = bVec[root];
        for (let tIdx = 0; tIdx < numTemplates; tIdx++) {
          const st = root * numTemplates + tIdx;
          const tpl = CHORD_TEMPLATES[tIdx];
          const tVec = templateVectors[tIdx];
          let dot = 0;
          let bassToneSupport = 0;
          for (let i = 0; i < 12; i++) {
            const pc = (root + i) % 12;
            dot += cVec[pc] * tVec[i];
            if (tVec[i] > 0.4) {
              bassToneSupport = Math.max(bassToneSupport, bVec[pc] * (i === 0 ? 1 : 0.72));
            }
          }
          cRow[st] = dot;
          const modeAdjust = gospelMode ? tpl.gospelBoost : 0;
          const diatonicAdjust = isDiatonicRoot ? 0.025 : 0;
          const bassAdjust = 0.07 * bassRootMatch + 0.04 * bassToneSupport;
          eRow[st] = dot - tpl.complexityPenalty + modeAdjust + diatonicAdjust + bassAdjust;
        }
      }
    }
    emissionScores[s] = eRow;
    rawCosineScores[s] = cRow;
  }
  const viterbiPrev = new Int32Array(numSteps * totalStates);
  let prevDp = new Float64Array(emissionScores[0]);
  let curDp = new Float64Array(totalStates);
  const changePenalty = 0.13;
  for (let s = 1; s < numSteps; s++) {
    let bestGlobalScore = -Infinity;
    let bestGlobalState = 0;
    for (let p = 0; p < totalStates; p++) {
      if (prevDp[p] > bestGlobalScore) {
        bestGlobalScore = prevDp[p];
        bestGlobalState = p;
      }
    }
    const eRow = emissionScores[s];
    for (let st = 0; st < totalStates; st++) {
      const stayScore = prevDp[st];
      const switchScore = bestGlobalScore - changePenalty;
      if (stayScore >= switchScore) {
        curDp[st] = stayScore + eRow[st];
        viterbiPrev[s * totalStates + st] = st;
      } else {
        curDp[st] = switchScore + eRow[st];
        viterbiPrev[s * totalStates + st] = bestGlobalState;
      }
    }
    const tmp = prevDp;
    prevDp = curDp;
    curDp = tmp;
  }
  let bestFinalState = 0;
  let bestFinalScore = -Infinity;
  for (let st = 0; st < totalStates; st++) {
    if (prevDp[st] > bestFinalScore) {
      bestFinalScore = prevDp[st];
      bestFinalState = st;
    }
  }
  const statePath = new Int32Array(numSteps);
  let trace = bestFinalState;
  for (let s = numSteps - 1; s >= 0; s--) {
    statePath[s] = trace;
    trace = viterbiPrev[s * totalStates + trace];
  }
  const rawSegments = [];
  for (let s = 0; s < numSteps; s++) {
    const st = statePath[s];
    const last = rawSegments[rawSegments.length - 1];
    if (last && last.state === st) {
      last.endStep = s;
    } else {
      rawSegments.push({ state: st, startStep: s, endStep: s });
    }
  }
  const chords = [];
  const actualStepDt = duration / numSteps;
  for (let idx = 0; idx < rawSegments.length; idx++) {
    const seg = rawSegments[idx];
    const startTime = Number((seg.startStep * actualStepDt).toFixed(2));
    const endTime = Number(Math.min(duration, (seg.endStep + 1) * actualStepDt).toFixed(2));
    const segDuration = Number((endTime - startTime).toFixed(2));
    const segChroma = new Array(12).fill(0);
    const segBass = new Array(12).fill(0);
    let segRms = 0;
    let countSteps = 0;
    for (let s = seg.startStep; s <= seg.endStep; s++) {
      segRms += stepRms[s];
      countSteps++;
      for (let i = 0; i < 12; i++) {
        segChroma[i] += stepChroma[s][i];
        segBass[i] += stepBass[s][i];
      }
    }
    const normSegChroma = normalizeChroma(segChroma);
    const normSegBass = normalizeChroma(segBass);
    const avgSegRms = segRms / Math.max(1, countSteps);
    if (seg.state === NC_STATE || avgSegRms < silenceThreshold) {
      chords.push({
        id: `seg-${idx}`,
        startTime,
        endTime,
        duration: segDuration,
        chordName: "N.C.",
        displayChord: "N.C. (Silence / Unpitched)",
        root: "\u2014",
        quality: "No Chord",
        bassNote: "\u2014",
        inversion: "None",
        isSlashChord: false,
        notes: [],
        midiNotes: [],
        bassMidi: 0,
        formula: "\u2014",
        confidence: 0,
        uncertain: true,
        uncertaintyReason: "Insufficient harmonic energy (silence, breath, or pure percussion).",
        solfa: {
          rootSolfa: "\u2014",
          bassSolfa: "\u2014",
          noteSolfas: [],
          romanNumeral: "\u2014",
          scaleSystem: primaryKey.mode === "Major" ? "Major (Do-based)" : "Minor (La-based)",
          harmonicRole: "No tonal harmony detected"
        },
        chromaVector: normSegChroma.map((v) => Number(v.toFixed(3)))
      });
      continue;
    }
    const rootPc = Math.floor(seg.state / numTemplates);
    const tIdx = seg.state % numTemplates;
    const tpl = CHORD_TEMPLATES[tIdx];
    const rankedCandidates = [];
    for (let r = 0; r < 12; r++) {
      for (let ti = 0; ti < numTemplates; ti++) {
        const tv = templateVectors[ti];
        let dot = 0;
        for (let i = 0; i < 12; i++) dot += normSegChroma[(r + i) % 12] * tv[i];
        const adj = dot - CHORD_TEMPLATES[ti].complexityPenalty + (gospelMode ? CHORD_TEMPLATES[ti].gospelBoost : 0);
        rankedCandidates.push({ state: r * numTemplates + ti, score: adj, cosine: dot });
      }
    }
    rankedCandidates.sort((a, b) => b.score - a.score);
    const chosenCand = rankedCandidates.find((c) => c.state === seg.state) ?? rankedCandidates[0];
    const runnerUpCand = rankedCandidates.find((c) => c.state !== seg.state) ?? rankedCandidates[1];
    const runnerRoot = Math.floor(runnerUpCand.state / numTemplates);
    const runnerTpl = CHORD_TEMPLATES[runnerUpCand.state % numTemplates];
    const runnerUpChord = `${getPitchName(runnerRoot, useFlats)}${runnerTpl.suffix}`;
    let bestBassPc = rootPc;
    let bestBassVal = normSegBass[rootPc];
    for (let pc = 0; pc < 12; pc++) {
      if (normSegBass[pc] > bestBassVal) {
        bestBassVal = normSegBass[pc];
        bestBassPc = pc;
      }
    }
    const hasSlashBass = bestBassPc !== rootPc && bestBassVal > normSegBass[rootPc] * 1.18 && bestBassVal > 0.36;
    const bassPc = hasSlashBass ? bestBassPc : rootPc;
    const rootName = getPitchName(rootPc, useFlats);
    const bassName = getPitchName(bassPc, useFlats);
    const baseChordName = `${rootName}${tpl.suffix}`;
    const displayChord = hasSlashBass ? `${baseChordName}/${bassName}` : baseChordName;
    let inversion = "Root Position";
    if (hasSlashBass) {
      const bassInterval = ((bassPc - rootPc) % 12 + 12) % 12;
      const toneIndex = tpl.intervals.indexOf(bassInterval);
      if (toneIndex === 1) inversion = "1st Inversion";
      else if (toneIndex === 2) inversion = "2nd Inversion";
      else if (toneIndex === 3) inversion = "3rd Inversion";
      else inversion = `Slash Bass (${bassName} pedal)`;
    }
    const chordPcs = tpl.intervals.map((iv) => (rootPc + iv) % 12);
    const notes = chordPcs.map((pc) => getPitchName(pc, useFlats));
    const rootMidi = 48 + rootPc;
    const midiNotes = tpl.intervals.map((iv) => rootMidi + iv);
    const bassMidi = 36 + bassPc;
    const margin = Math.max(0, chosenCand.score - runnerUpCand.score);
    const rawConf = Math.max(0, Math.min(1, (chosenCand.cosine - 0.35) / 0.6));
    const confidence = Math.round(Math.max(12, Math.min(99, rawConf * 80 + Math.min(margin * 220, 19))));
    const runnerUpConfidence = Math.round(
      Math.max(10, Math.min(96, Math.max(0, (runnerUpCand.cosine - 0.35) / 0.6) * 80))
    );
    let uncertain = false;
    let uncertaintyReason;
    if (chosenCand.cosine < 0.52) {
      uncertain = true;
      uncertaintyReason = `Low harmonic template match (${Math.round(chosenCand.cosine * 100)}% spectral cosine) \u2014 noisy, percussive, or polytonal passage.`;
    } else if (margin < 0.025 && confidence < 68) {
      uncertain = true;
      uncertaintyReason = `Ambiguous voicing \u2014 close match with ${runnerUpChord} (${runnerUpConfidence}%).`;
    }
    const solfa = buildSolfaMapping(rootPc, bassPc, chordPcs, tpl.suffix, resolvedKeyTonicPc, primaryKey.mode);
    const gospelTag = classifyGospelOrAfricanTag(
      rootPc,
      bassPc,
      tpl.suffix,
      resolvedKeyTonicPc,
      primaryKey.mode,
      mode
    );
    chords.push({
      id: `seg-${idx}`,
      startTime,
      endTime,
      duration: segDuration,
      chordName: baseChordName,
      displayChord,
      root: rootName,
      quality: tpl.quality,
      bassNote: bassName,
      inversion,
      isSlashChord: hasSlashBass,
      notes,
      midiNotes,
      bassMidi,
      formula: tpl.formula,
      confidence,
      uncertain,
      uncertaintyReason,
      runnerUpChord,
      runnerUpConfidence,
      solfa,
      gospelTag,
      chromaVector: normSegChroma.map((v) => Number(v.toFixed(3)))
    });
  }
  const totalBand = bassBandEnergy + midHarmonicEnergy + highHarmonicEnergy + 1e-18;
  const bassPresence = Math.min(100, Math.round(bassBandEnergy / totalBand * 260));
  const midPresence = Math.min(100, Math.round(midHarmonicEnergy / totalBand * 180));
  const percPresence = Math.min(100, Math.round(percussiveEnergyRatio * 1.45));
  const highPresence = Math.min(100, Math.round(highHarmonicEnergy / totalBand * 320));
  const instruments = [
    {
      name: "Bass / Sub-Register",
      presence: bassPresence,
      detected: bassPresence >= 18,
      detail: "32\u2013220 Hz fundamental salience"
    },
    {
      name: "Keys / Guitar / Choir Mid",
      presence: midPresence,
      detected: midPresence >= 25,
      detail: "130\u20132000 Hz harmonic layers"
    },
    {
      name: "Drums / Percussion",
      presence: percPresence,
      detected: percPresence >= 22,
      detail: `${percussiveEnergyRatio}% HPSS transient energy`
    },
    {
      name: "Lead / Upper Harmonics",
      presence: highPresence,
      detected: highPresence >= 15,
      detail: "2000\u20137500 Hz overtones & vocal air"
    }
  ];
  const validChords = chords.filter((c) => c.chordName !== "N.C.");
  const overallConfidence = validChords.length > 0 ? Math.round(validChords.reduce((acc, c) => acc + c.confidence, 0) / validChords.length) : 0;
  const hasUncertainSegments = chords.some((c) => c.uncertain);
  const analysisNotes = [];
  if (meanSignalRmsDb < -40) {
    analysisNotes.push(`Low input signal level (${meanSignalRmsDb} dBFS); quieter chords may show lower confidence.`);
  }
  if (Math.abs(tuningOffsetCents) >= 15) {
    analysisNotes.push(`Detected tuning offset of ${tuningOffsetCents > 0 ? "+" : ""}${tuningOffsetCents} cents (A4 \u2248 ${tuningA4Hz} Hz); CQT filterbank compensated automatically.`);
  }
  if (modulations.length > 0) {
    analysisNotes.push(`Detected ${modulations.length} key modulation${modulations.length > 1 ? "s" : ""} across the timeline.`);
  }
  if (!pyStatus.librosaAvailable) {
    analysisNotes.push(
      "Analyzed using FFmpeg PCM decoder + Native TypeScript STFT/CQT/HPSS DSP engine (Python librosa is not installed on this host)."
    );
  }
  return {
    recordingId,
    fileName,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    mode,
    duration: Number(duration.toFixed(2)),
    audioUrl,
    key: primaryKey,
    modulations,
    rhythm,
    chords,
    instruments,
    waveform: {
      peaks: wavePeaks,
      rmsEnvelope: waveRms,
      duration: Number(duration.toFixed(2)),
      sampleRate: SAMPLE_RATE
    },
    dsp: {
      engineName: "FFmpeg + Native STFT/CQT/HPSS/Viterbi DSP",
      pythonLibrosaAvailable: pyStatus.librosaAvailable,
      fftSize: FFT_SIZE,
      hopSize,
      cqtBins: numCqtBins,
      tuningOffsetCents,
      tuningA4Hz,
      harmonicEnergyRatio,
      percussiveEnergyRatio,
      meanSignalRmsDb,
      framesAnalyzed: numFrames
    },
    overallConfidence,
    hasUncertainSegments,
    analysisNotes
  };
}

// server/midiExport.ts
var TPQN = 480;
function writeVarLen(value) {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 127];
  while ((v >>= 7) > 0) {
    bytes.unshift(v & 127 | 128);
  }
  return bytes;
}
function pushAscii(arr, text) {
  for (let i = 0; i < text.length; i++) {
    arr.push(text.charCodeAt(i) & 127);
  }
}
function buildTrackChunk(events) {
  events.sort((a, b) => a.tick - b.tick);
  const body = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    body.push(...writeVarLen(delta), ...ev.bytes);
  }
  body.push(0, 255, 47, 0);
  const header = Buffer.alloc(8);
  header.write("MTrk", 0, 4, "ascii");
  header.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, Buffer.from(body)]);
}
function keyToMidiSfMi(displayName, mode) {
  const majorMap = {
    "Cb Major": -7,
    "Gb Major": -6,
    "Db Major": -5,
    "Ab Major": -4,
    "Eb Major": -3,
    "Bb Major": -2,
    "F Major": -1,
    "C Major": 0,
    "G Major": 1,
    "D Major": 2,
    "A Major": 3,
    "E Major": 4,
    "B Major": 5,
    "F# Major": 6,
    "C# Major": 7
  };
  const minorMap = {
    "Ab Minor": -7,
    "Eb Minor": -6,
    "Bb Minor": -5,
    "F Minor": -4,
    "C Minor": -3,
    "G Minor": -2,
    "D Minor": -1,
    "A Minor": 0,
    "E Minor": 1,
    "B Minor": 2,
    "F# Minor": 3,
    "C# Minor": 4,
    "G# Minor": 5,
    "D# Minor": 6,
    "A# Minor": 7
  };
  const sf = mode === "Major" ? majorMap[displayName] ?? 0 : minorMap[displayName] ?? 0;
  return { sf: sf & 255, mi: mode === "Minor" ? 1 : 0 };
}
function parseTimeSignature(ts) {
  const [nStr, dStr] = ts.split("/");
  const num = Math.max(1, Math.min(16, parseInt(nStr || "4", 10) || 4));
  const den = parseInt(dStr || "4", 10) || 4;
  const denPow = Math.max(0, Math.round(Math.log2(den)));
  return { num, denPow };
}
function generateMidiBuffer(analysis) {
  const bpm = Math.max(30, Math.min(260, analysis.rhythm.bpm || 100));
  const usPerQuarter = Math.round(6e7 / bpm);
  const secToTick = (sec) => Math.max(0, Math.round(sec * bpm * TPQN / 60));
  const conductorEvents = [];
  const conductorName = "G-Creative Official Tempo & Key";
  conductorEvents.push({
    tick: 0,
    bytes: [255, 3, conductorName.length, ...Array.from(Buffer.from(conductorName, "ascii"))]
  });
  conductorEvents.push({
    tick: 0,
    bytes: [
      255,
      81,
      3,
      usPerQuarter >> 16 & 255,
      usPerQuarter >> 8 & 255,
      usPerQuarter & 255
    ]
  });
  const { num, denPow } = parseTimeSignature(analysis.rhythm.timeSignature);
  conductorEvents.push({
    tick: 0,
    bytes: [255, 88, 4, num, denPow, 24, 8]
  });
  const { sf, mi } = keyToMidiSfMi(analysis.key.displayName, analysis.key.mode);
  conductorEvents.push({
    tick: 0,
    bytes: [255, 89, 2, sf, mi]
  });
  const chordEvents = [];
  const chordTrackName = "Chord Progression";
  chordEvents.push({
    tick: 0,
    bytes: [255, 3, chordTrackName.length, ...Array.from(Buffer.from(chordTrackName, "ascii"))]
  });
  chordEvents.push({ tick: 0, bytes: [192, 4] });
  const bassEvents = [];
  const bassTrackName = "Bass Notes";
  bassEvents.push({
    tick: 0,
    bytes: [255, 3, bassTrackName.length, ...Array.from(Buffer.from(bassTrackName, "ascii"))]
  });
  bassEvents.push({ tick: 0, bytes: [193, 33] });
  const notesEvents = [];
  const notesTrackName = "Individual Chord Notes";
  notesEvents.push({
    tick: 0,
    bytes: [255, 3, notesTrackName.length, ...Array.from(Buffer.from(notesTrackName, "ascii"))]
  });
  notesEvents.push({ tick: 0, bytes: [194, 0] });
  for (const seg of analysis.chords) {
    if (seg.chordName === "N.C." || seg.midiNotes.length === 0) continue;
    const startTick = secToTick(seg.startTime);
    const endTick = Math.max(startTick + 60, secToTick(seg.endTime) - 10);
    const vel = seg.uncertain ? 62 : 84;
    const markerBytes = [];
    pushAscii(markerBytes, seg.displayChord);
    conductorEvents.push({
      tick: startTick,
      bytes: [255, 6, markerBytes.length, ...markerBytes]
    });
    for (const note of seg.midiNotes) {
      const clamped = Math.max(24, Math.min(108, note));
      chordEvents.push({ tick: startTick, bytes: [144, clamped, vel] });
      chordEvents.push({ tick: endTick, bytes: [128, clamped, 0] });
    }
    if (seg.bassMidi > 0) {
      const bassClamped = Math.max(24, Math.min(60, seg.bassMidi));
      bassEvents.push({ tick: startTick, bytes: [145, bassClamped, Math.min(110, vel + 12)] });
      bassEvents.push({ tick: endTick, bytes: [129, bassClamped, 0] });
    }
    const span = endTick - startTick;
    const step = Math.min(120, Math.max(30, Math.floor(span / Math.max(1, seg.midiNotes.length))));
    seg.midiNotes.forEach((note, nIdx) => {
      const nStart = Math.min(endTick - 20, startTick + nIdx * step);
      const clamped = Math.max(36, Math.min(108, note + 12));
      notesEvents.push({ tick: nStart, bytes: [146, clamped, Math.max(50, vel - 8)] });
      notesEvents.push({ tick: endTick, bytes: [130, clamped, 0] });
    });
  }
  const tracks = [
    buildTrackChunk(conductorEvents),
    buildTrackChunk(chordEvents),
    buildTrackChunk(bassEvents),
    buildTrackChunk(notesEvents)
  ];
  const header = Buffer.alloc(14);
  header.write("MThd", 0, 4, "ascii");
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(1, 8);
  header.writeUInt16BE(tracks.length, 10);
  header.writeUInt16BE(TPQN, 12);
  return Buffer.concat([header, ...tracks]);
}

// server/storage.ts
import fs2 from "node:fs";
import path from "node:path";
var STORAGE_ROOT = path.resolve(process.cwd(), "storage");
var AUDIO_DIR = path.join(STORAGE_ROOT, "audio");
var ANALYSES_DIR = path.join(STORAGE_ROOT, "analyses");
var LIBRARY_INDEX_PATH = path.join(STORAGE_ROOT, "library.json");
function ensureStorageDirs() {
  fs2.mkdirSync(AUDIO_DIR, { recursive: true });
  fs2.mkdirSync(ANALYSES_DIR, { recursive: true });
  if (!fs2.existsSync(LIBRARY_INDEX_PATH)) {
    fs2.writeFileSync(LIBRARY_INDEX_PATH, JSON.stringify([], null, 2), "utf8");
  }
}
function getAudioStorageDir() {
  ensureStorageDirs();
  return AUDIO_DIR;
}
function readLibraryIndex() {
  ensureStorageDirs();
  try {
    const raw = fs2.readFileSync(LIBRARY_INDEX_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function writeLibraryIndex(items) {
  ensureStorageDirs();
  fs2.writeFileSync(LIBRARY_INDEX_PATH, JSON.stringify(items, null, 2), "utf8");
}
function saveRecordingAndAnalysis(meta, analysis) {
  ensureStorageDirs();
  const analysisPath = path.join(ANALYSES_DIR, `${meta.id}.json`);
  fs2.writeFileSync(analysisPath, JSON.stringify(analysis, null, 2), "utf8");
  const items = readLibraryIndex().filter((i) => i.id !== meta.id);
  items.unshift(meta);
  writeLibraryIndex(items);
}
function listRecordings() {
  return readLibraryIndex().map(({ storedFilePath: _p, mimeType: _m, ...summary }) => summary);
}
function getRecordingMeta(id) {
  const safeId = path.basename(id);
  return readLibraryIndex().find((i) => i.id === safeId) ?? null;
}
function getSavedAnalysis(id) {
  ensureStorageDirs();
  const safeId = path.basename(id);
  const analysisPath = path.join(ANALYSES_DIR, `${safeId}.json`);
  if (!fs2.existsSync(analysisPath)) return null;
  try {
    return JSON.parse(fs2.readFileSync(analysisPath, "utf8"));
  } catch {
    return null;
  }
}
function renameRecording(id, newTitle) {
  const items = readLibraryIndex();
  const idx = items.findIndex((i) => i.id === id);
  if (idx === -1) return null;
  items[idx].title = newTitle.trim().slice(0, 120) || items[idx].title;
  writeLibraryIndex(items);
  const { storedFilePath: _p, mimeType: _m, ...summary } = items[idx];
  return summary;
}
function deleteRecording(id) {
  const safeId = path.basename(id);
  const items = readLibraryIndex();
  const target = items.find((i) => i.id === safeId);
  if (!target) return false;
  if (target.storedFilePath && fs2.existsSync(target.storedFilePath)) {
    try {
      fs2.unlinkSync(target.storedFilePath);
    } catch {
    }
  }
  const analysisPath = path.join(ANALYSES_DIR, `${safeId}.json`);
  if (fs2.existsSync(analysisPath)) {
    try {
      fs2.unlinkSync(analysisPath);
    } catch {
    }
  }
  writeLibraryIndex(items.filter((i) => i.id !== safeId));
  return true;
}

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var app = express();
app.use(express.json({ limit: "4mb" }));
ensureStorageDirs();
var ALLOWED_EXTENSIONS = /* @__PURE__ */ new Set([".mp3", ".wav", ".m4a", ".aac", ".flac", ".webm", ".ogg", ".mp4"]);
var upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, getAudioStorageDir());
    },
    filename: (_req, file, cb) => {
      const id = crypto.randomUUID();
      const ext = path2.extname(file.originalname || "").toLowerCase() || ".webm";
      cb(null, `${id}${ALLOWED_EXTENSIONS.has(ext) ? ext : ".audio"}`);
    }
  }),
  limits: {
    fileSize: 60 * 1024 * 1024
    // 60 MB max song upload
  },
  fileFilter: (_req, file, cb) => {
    const ext = path2.extname(file.originalname || "").toLowerCase();
    const isAudioMime = file.mimetype.startsWith("audio/") || file.mimetype === "video/webm" || file.mimetype === "application/octet-stream";
    if (ALLOWED_EXTENSIONS.has(ext) || isAudioMime) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported file format. Please upload MP3, WAV, M4A, AAC, FLAC, or WebM audio."));
    }
  }
});
function validateMode(raw) {
  const valid = ANALYSIS_MODES.map((m) => m.id);
  if (typeof raw === "string" && valid.includes(raw)) {
    return raw;
  }
  return "standard";
}
app.get("/api/engine-status", async (_req, res) => {
  try {
    const [ffmpegAvailable, py] = await Promise.all([
      checkFfmpegAvailable(),
      checkPythonLibrosaAvailable()
    ]);
    res.json({
      dspReady: ffmpegAvailable,
      ffmpegAvailable,
      pythonAvailable: py.pythonAvailable,
      pythonLibrosaAvailable: py.librosaAvailable,
      activeEngine: "FFmpeg + Native TypeScript STFT/CQT/HPSS/Viterbi DSP",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"),
      supportedFormats: ["MP3", "WAV", "M4A", "AAC", "FLAC", "WebM", "OGG"]
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to inspect audio engine." });
  }
});
app.get("/api/modes", (_req, res) => {
  res.json(ANALYSIS_MODES);
});
app.post("/api/analyze", (req, res) => {
  upload.single("audio")(req, res, async (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || "Audio upload failed." });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "No audio file was provided." });
      return;
    }
    const mode = validateMode(req.body?.mode);
    const sourceType = req.body?.sourceType === "microphone" ? "microphone" : "upload";
    const customTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const recordingId = path2.parse(req.file.filename).name;
    const displayFileName = req.file.originalname || req.file.filename;
    const title = customTitle || path2.parse(displayFileName).name || "Untitled Recording";
    const audioUrl = `/api/recordings/${recordingId}/audio`;
    try {
      const analysis = await analyzeAudioFile(
        req.file.path,
        displayFileName,
        recordingId,
        audioUrl,
        mode
      );
      saveRecordingAndAnalysis(
        {
          id: recordingId,
          title,
          fileName: displayFileName,
          sourceType,
          mode,
          duration: analysis.duration,
          createdAt: analysis.createdAt,
          audioUrl,
          detectedKey: analysis.key.displayName,
          bpm: analysis.rhythm.bpm,
          chordCount: analysis.chords.filter((c) => c.chordName !== "N.C.").length,
          overallConfidence: analysis.overallConfidence,
          storedFilePath: req.file.path,
          mimeType: req.file.mimetype || "audio/webm"
        },
        analysis
      );
      res.json(analysis);
    } catch (err) {
      try {
        if (fs3.existsSync(req.file.path)) fs3.unlinkSync(req.file.path);
      } catch {
      }
      res.status(422).json({
        error: err instanceof Error ? err.message : "Signal processing analysis failed."
      });
    }
  });
});
app.post("/api/recordings/:id/reanalyze", async (req, res) => {
  try {
    const meta = getRecordingMeta(req.params.id);
    if (!meta || !fs3.existsSync(meta.storedFilePath)) {
      res.status(404).json({ error: "Saved recording audio file not found." });
      return;
    }
    const mode = validateMode(req.body?.mode);
    const analysis = await analyzeAudioFile(
      meta.storedFilePath,
      meta.fileName,
      meta.id,
      meta.audioUrl,
      mode
    );
    saveRecordingAndAnalysis(
      {
        ...meta,
        mode,
        duration: analysis.duration,
        detectedKey: analysis.key.displayName,
        bpm: analysis.rhythm.bpm,
        chordCount: analysis.chords.filter((c) => c.chordName !== "N.C.").length,
        overallConfidence: analysis.overallConfidence
      },
      analysis
    );
    res.json(analysis);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Re-analysis failed." });
  }
});
app.get("/api/recordings", (_req, res) => {
  res.json(listRecordings());
});
app.get("/api/recordings/:id", (req, res) => {
  const analysis = getSavedAnalysis(req.params.id);
  if (!analysis) {
    res.status(404).json({ error: "Recording analysis not found." });
    return;
  }
  res.json(analysis);
});
app.patch("/api/recordings/:id", (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title : "";
  if (!title.trim()) {
    res.status(400).json({ error: "Title cannot be empty." });
    return;
  }
  const updated = renameRecording(req.params.id, title);
  if (!updated) {
    res.status(404).json({ error: "Recording not found." });
    return;
  }
  res.json(updated);
});
app.delete("/api/recordings/:id", (req, res) => {
  const ok = deleteRecording(req.params.id);
  if (!ok) {
    res.status(404).json({ error: "Recording not found." });
    return;
  }
  res.json({ deleted: true });
});
app.get("/api/recordings/:id/audio", (req, res) => {
  const meta = getRecordingMeta(req.params.id);
  if (!meta || !fs3.existsSync(meta.storedFilePath)) {
    res.status(404).json({ error: "Audio file not found." });
    return;
  }
  const stat = fs3.statSync(meta.storedFilePath);
  const fileSize = stat.size;
  const ext = path2.extname(meta.storedFilePath).toLowerCase();
  const mimeByExt = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".flac": "audio/flac",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg"
  };
  const contentType = mimeByExt[ext] || meta.mimeType || "application/octet-stream";
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (isNaN(start) || start >= fileSize) {
      res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunkSize,
      "Content-Type": contentType
    });
    fs3.createReadStream(meta.storedFilePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": fileSize,
      "Accept-Ranges": "bytes",
      "Content-Type": contentType
    });
    fs3.createReadStream(meta.storedFilePath).pipe(res);
  }
});
app.get("/api/recordings/:id/midi", (req, res) => {
  const analysis = getSavedAnalysis(req.params.id);
  if (!analysis) {
    res.status(404).json({ error: "Analysis not found for MIDI export." });
    return;
  }
  const midiBuffer = generateMidiBuffer(analysis);
  const safeBase = path2.parse(analysis.fileName).name.replace(/[^a-zA-Z0-9_-]+/g, "_") || "gcreative_chords";
  res.setHeader("Content-Type", "audio/midi");
  res.setHeader("Content-Disposition", `attachment; filename="${safeBase}_GCreative.mid"`);
  res.setHeader("Content-Length", midiBuffer.length);
  res.send(midiBuffer);
});
app.post("/api/harmony-insights", async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    res.status(503).json({
      error: "GEMINI_API_KEY is not configured in Secrets. DSP chord detection continues to operate without it."
    });
    return;
  }
  const { recordingId } = req.body;
  if (!recordingId) {
    res.status(400).json({ error: "recordingId is required." });
    return;
  }
  const analysis = getSavedAnalysis(recordingId);
  if (!analysis) {
    res.status(404).json({ error: "Analysis record not found." });
    return;
  }
  const modeMeta = ANALYSIS_MODES.find((m) => m.id === analysis.mode);
  const compactProgression = analysis.chords.filter((c) => c.chordName !== "N.C.").slice(0, 48).map(
    (c) => `${c.startTime.toFixed(1)}s: ${c.displayChord} [Solfa: ${c.solfa.rootSolfa}, Roman: ${c.solfa.romanNumeral}, Conf: ${c.confidence}%${c.uncertain ? " UNCERTAIN" : ""}]`
  ).join("\n");
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `Analyze ONLY the following DSP-extracted musical data from "${analysis.fileName}" in ${modeMeta?.label ?? analysis.mode} mode. Do NOT invent new timestamps or replace detected chords; interpret the harmony, suggest gospel/regional piano voicings, choir harmony parts, and bass movement tips based strictly on what was detected.

Detected Key: ${analysis.key.displayName} (Relative: ${analysis.key.relativeKey}, Confidence: ${analysis.key.confidence}%)
BPM: ${analysis.rhythm.bpm} (${analysis.rhythm.timeSignature}, ${analysis.rhythm.rhythmPattern})
Modulations: ${analysis.modulations.length > 0 ? analysis.modulations.map((m) => `${m.timestamp}s ${m.fromKey}->${m.toKey}`).join(", ") : "None detected"}

Detected Chord Sequence:
${compactProgression}`,
      config: {
        systemInstruction: "You are a senior Gospel, African, and studio music director. Provide concise, practical harmonic analysis, piano/guitar voicing tips, choir SATB harmonization ideas, and bass movement notes grounded strictly in the provided DSP chord sequence.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            harmonicSummary: { type: Type.STRING },
            styleAnalysis: { type: Type.STRING },
            voicingSuggestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            choirAndBassNotes: { type: Type.STRING },
            substitutionIdeas: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            }
          },
          required: ["harmonicSummary", "styleAnalysis", "voicingSuggestions", "choirAndBassNotes", "substitutionIdeas"]
        }
      }
    });
    const parsed = JSON.parse((response.text ?? "{}").trim());
    res.json(parsed);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Failed to generate AI harmonic arrangement notes."
    });
  }
});
async function startServer() {
  if (process.env.NODE_ENV === "production") {
    const distDir = path2.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`G-Creative Official AI Chord Detector running on http://0.0.0.0:${PORT}`);
  });
}
startServer();
