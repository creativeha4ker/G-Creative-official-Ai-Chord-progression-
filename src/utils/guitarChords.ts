// Real playable guitar chord voicing solver for standard tuning (E2 A2 D3 G3 B3 E4)
export interface GuitarVoicing {
  baseFret: number;
  frets: Array<number | null>; // 6 strings: low E (index 0) to high e (index 5); null = muted (X), 0 = open (O)
  stringPitchClasses: Array<number | null>;
  bassStringIndex: number | null;
  rootStringIndices: number[];
}

// MIDI note numbers for open strings: E2(40), A2(45), D3(50), G3(55), B3(59), E4(64)
const OPEN_STRINGS_MIDI = [40, 45, 50, 55, 59, 64];

const NOTE_TO_PC: Record<string, number> = {
  C: 0,
  'B#': 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  'E#': 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

export function noteNameToPc(name: string): number {
  return NOTE_TO_PC[name] ?? -1;
}

export function solveGuitarVoicing(
  rootName: string,
  bassName: string,
  chordNotes: string[]
): GuitarVoicing | null {
  const rootPc = noteNameToPc(rootName);
  const bassPc = noteNameToPc(bassName);
  const targetPcs = new Set(chordNotes.map(noteNameToPc).filter((x) => x >= 0));

  if (rootPc < 0 || targetPcs.size === 0) return null;
  if (bassPc >= 0) targetPcs.add(bassPc);

  let bestScore = -Infinity;
  let bestFrets: Array<number | null> = [null, null, null, null, null, null];
  let bestBaseFret = 1;

  // Search compact playable fret windows [winStart .. winStart + 3] plus open strings (fret 0)
  for (let winStart = 1; winStart <= 9; winStart++) {
    const winEnd = winStart + 3;

    // Candidate frets per string: null (mute), 0 (open if chord tone), or fret in [winStart..winEnd] matching chord tone
    const candidates: Array<Array<number | null>> = OPEN_STRINGS_MIDI.map((openMidi, sIdx) => {
      const opts: Array<number | null> = [];
      const openPc = openMidi % 12;
      if (targetPcs.has(openPc)) opts.push(0);

      for (let fret = winStart; fret <= winEnd; fret++) {
        const pc = (openMidi + fret) % 12;
        if (targetPcs.has(pc)) opts.push(fret);
      }

      // Allow muting low E/A or top E if needed, discourage muting middle strings
      if (sIdx <= 1 || sIdx === 5 || opts.length === 0) {
        opts.push(null);
      }
      return opts;
    });

    // Cartesian search across 6 strings (usually <= 3^6 = 729 combinations)
    const cur: Array<number | null> = [null, null, null, null, null, null];

    const dfs = (sIdx: number) => {
      if (sIdx === 6) {
        // Evaluate voicing playability and harmonic completeness
        const playedStrings = cur.filter((f) => f !== null).length;
        if (playedStrings < 3) return;

        // Avoid internal muted strings between played strings
        let firstPlayed = -1;
        let lastPlayed = -1;
        for (let i = 0; i < 6; i++) {
          if (cur[i] !== null) {
            if (firstPlayed === -1) firstPlayed = i;
            lastPlayed = i;
          }
        }
        let hasHole = false;
        for (let i = firstPlayed; i <= lastPlayed; i++) {
          if (cur[i] === null) {
            hasHole = true;
            break;
          }
        }
        if (hasHole) return;

        // Lowest sounding note should match bassPc (or rootPc if bassPc absent)
        const lowestMidi = OPEN_STRINGS_MIDI[firstPlayed] + (cur[firstPlayed] ?? 0);
        const lowestPc = lowestMidi % 12;
        const desiredBass = bassPc >= 0 ? bassPc : rootPc;

        const presentPcs = new Set<number>();
        let nonZeroFrets = 0;
        let minNonZero = 99;
        let maxNonZero = 0;
        for (let i = 0; i < 6; i++) {
          const f = cur[i];
          if (f !== null) {
            presentPcs.add((OPEN_STRINGS_MIDI[i] + f) % 12);
            if (f > 0) {
              nonZeroFrets++;
              if (f < minNonZero) minNonZero = f;
              if (f > maxNonZero) maxNonZero = f;
            }
          }
        }

        // Physical hand stretch check: at most 4 fretted fingers (or barre + 3)
        if (nonZeroFrets > 5) return;
        const span = nonZeroFrets > 0 ? maxNonZero - minNonZero : 0;
        if (span > 3) return;

        let score = 0;
        if (lowestPc === desiredBass) score += 35;
        else if (lowestPc === rootPc) score += 18;
        else score -= 12;

        if (presentPcs.has(rootPc)) score += 20;
        // Reward covering as many distinct chord tones as possible
        let covered = 0;
        targetPcs.forEach((pc) => {
          if (presentPcs.has(pc)) covered++;
        });
        score += covered * 14;
        score += playedStrings * 3;
        // Prefer lower fret positions when equal
        score -= winStart * 0.9;
        // Prefer open strings slightly in low positions
        const openCount = cur.filter((f) => f === 0).length;
        score += openCount * 1.5;

        if (score > bestScore) {
          bestScore = score;
          bestFrets = [...cur];
          bestBaseFret = nonZeroFrets > 0 && maxNonZero > 4 ? minNonZero : 1;
        }
        return;
      }

      for (const opt of candidates[sIdx]) {
        cur[sIdx] = opt;
        dfs(sIdx + 1);
      }
    };

    dfs(0);
  }

  if (bestScore === -Infinity) return null;

  const stringPitchClasses = bestFrets.map((f, i) => (f === null ? null : (OPEN_STRINGS_MIDI[i] + f) % 12));
  const firstSounding = bestFrets.findIndex((f) => f !== null);
  const rootStringIndices: number[] = [];
  stringPitchClasses.forEach((pc, idx) => {
    if (pc === rootPc) rootStringIndices.push(idx);
  });

  return {
    baseFret: bestBaseFret,
    frets: bestFrets,
    stringPitchClasses,
    bassStringIndex: firstSounding >= 0 ? firstSounding : null,
    rootStringIndices,
  };
}
