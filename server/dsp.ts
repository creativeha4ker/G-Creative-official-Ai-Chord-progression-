import { spawn } from 'node:child_process';
import fs from 'node:fs';
import type {
  AnalysisMode,
  AnalysisResult,
  BeatPosition,
  ChordSegment,
  InstrumentPresence,
  KeyModulation,
} from '../src/types/music.js';
import {
  CHORD_TEMPLATES,
  buildSolfaMapping,
  classifyGospelOrAfricanTag,
  detectKeyFromChroma,
  getPitchName,
  isModeGospelOrAfrican,
  shouldUseFlatsForKey,
} from './musicTheory.js';

const SAMPLE_RATE = 22050;
const FFT_SIZE = 8192;
const HALF_FFT = FFT_SIZE / 2;

// Precompute Hann window and Radix-2 FFT tables once
const HANN_WINDOW = new Float64Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) {
  HANN_WINDOW[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
}

const BIT_REV = new Uint32Array(FFT_SIZE);
{
  const bits = Math.log2(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    let rev = 0;
    for (let j = 0; j < bits; j++) {
      if ((i >> j) & 1) rev |= 1 << (bits - 1 - j);
    }
    BIT_REV[i] = rev;
  }
}

const COS_TABLE = new Float64Array(HALF_FFT);
const SIN_TABLE = new Float64Array(HALF_FFT);
for (let i = 0; i < HALF_FFT; i++) {
  const angle = (-2 * Math.PI * i) / FFT_SIZE;
  COS_TABLE[i] = Math.cos(angle);
  SIN_TABLE[i] = Math.sin(angle);
}

function fftMagnitude(frame: Float32Array, offset: number, magOut: Float64Array, re: Float64Array, im: Float64Array): void {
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

function medianOfArray(arr: Float64Array | number[], len: number): number {
  const copy = Array.from(arr.slice(0, len)).sort((a, b) => a - b);
  const mid = Math.floor(len / 2);
  return len % 2 === 1 ? copy[mid] : 0.5 * (copy[mid - 1] + copy[mid]);
}

export async function checkFfmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version']);
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

export async function checkPythonLibrosaAvailable(): Promise<{ pythonAvailable: boolean; librosaAvailable: boolean }> {
  return new Promise((resolve) => {
    const proc = spawn('python3', ['-c', 'import librosa, scipy, numpy; print("OK")']);
    let out = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.on('error', () => resolve({ pythonAvailable: false, librosaAvailable: false }));
    proc.on('close', (code) => {
      resolve({
        pythonAvailable: true,
        librosaAvailable: code === 0 && out.includes('OK'),
      });
    });
  });
}

export async function decodeAudioToPCM(filePath: string): Promise<{ samples: Float32Array; duration: number }> {
  if (!fs.existsSync(filePath)) {
    throw new Error('Audio file not found on server storage.');
  }

  return new Promise((resolve, reject) => {
    const args = [
      '-v', 'error',
      '-i', filePath,
      '-vn',
      '-ac', '1',
      '-ar', String(SAMPLE_RATE),
      '-f', 'f32le',
      'pipe:1',
    ];

    const proc = spawn('ffmpeg', args);
    const chunks: Buffer[] = [];
    let stderrText = '';

    proc.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    proc.stderr.on('data', (chunk: Buffer) => (stderrText += chunk.toString()));

    proc.on('error', (err) => {
      reject(new Error(`FFmpeg failed to launch: ${err.message}`));
    });

    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Audio decoding failed (FFmpeg exit ${code}): ${stderrText.trim() || 'Unsupported or corrupted audio stream.'}`));
        return;
      }

      const raw = Buffer.concat(chunks);
      const byteLength = raw.byteLength - (raw.byteLength % 4);
      if (byteLength < SAMPLE_RATE * 0.4 * 4) {
        reject(new Error('Audio is too short (minimum 0.4 seconds required for spectral analysis).'));
        return;
      }

      // Copy into aligned Float32Array
      const aligned = new ArrayBuffer(byteLength);
      new Uint8Array(aligned).set(raw.subarray(0, byteLength));
      const samples = new Float32Array(aligned);
      const duration = samples.length / SAMPLE_RATE;

      resolve({ samples, duration });
    });
  });
}

interface CqtBinSpec {
  midi: number;
  centerHz: number;
  startBin: number;
  endBin: number;
  weights: number[];
}

function buildLogFreqBank(tuningCents: number): CqtBinSpec[] {
  const bins: CqtBinSpec[] = [];
  const df = SAMPLE_RATE / FFT_SIZE;
  const a4Hz = 440 * Math.pow(2, tuningCents / 1200);

  for (let midi = 24; midi <= 95; midi++) {
    const centerHz = a4Hz * Math.pow(2, (midi - 69) / 12);
    // Bandwidth roughly 1 semitone (Q ~ 17.3) with minimum floor for low frequencies
    const bandwidthHz = Math.max(df * 1.4, centerHz * 0.05946);
    const lowHz = centerHz - bandwidthHz * 1.4;
    const highHz = centerHz + bandwidthHz * 1.4;
    const startBin = Math.max(1, Math.floor(lowHz / df));
    const endBin = Math.min(HALF_FFT - 1, Math.ceil(highHz / df));

    const weights: number[] = [];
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

function estimateTuningCents(stftMags: Float64Array[], sampleFrames: number[]): number {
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
          score += mag[bin] * 1.0 - 0.35 * (mag[bin - 1] + mag[bin + 1]);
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

function normalizeChroma(v: number[]): number[] {
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  if (norm <= 1e-9) return new Array(12).fill(0);
  return v.map((x) => x / norm);
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 1e-9 ? dot / denom : 0;
}

function estimateTempoAndBeats(
  odf: Float64Array,
  frameDt: number,
  mode: AnalysisMode
): {
  bpm: number;
  bpmConfidence: number;
  beats: BeatPosition[];
  timeSignature: string;
  beatsPerBar: number;
  subdivision: string;
  rhythmPattern: string;
  onsetsCount: number;
} {
  const numFrames = odf.length;
  if (numFrames < 20) {
    return {
      bpm: 0,
      bpmConfidence: 0,
      beats: [],
      timeSignature: '4/4',
      beatsPerBar: 4,
      subdivision: '16th / Quarter',
      rhythmPattern: 'Insufficient duration for tempo lock',
      onsetsCount: 0,
    };
  }

  // Adaptive threshold onset peak counting
  let odfMean = 0;
  for (let i = 0; i < numFrames; i++) odfMean += odf[i];
  odfMean /= numFrames;

  const onsetTimes: number[] = [];
  for (let i = 2; i < numFrames - 2; i++) {
    const localWin = 8;
    const s = Math.max(0, i - localWin);
    const e = Math.min(numFrames, i + localWin + 1);
    let localSum = 0;
    for (let j = s; j < e; j++) localSum += odf[j];
    const localThresh = (localSum / (e - s)) * 1.45 + odfMean * 0.25;
    if (
      odf[i] > localThresh &&
      odf[i] >= odf[i - 1] &&
      odf[i] >= odf[i + 1] &&
      odf[i] > 1e-5
    ) {
      const t = i * frameDt;
      if (onsetTimes.length === 0 || t - onsetTimes[onsetTimes.length - 1] > 0.08) {
        onsetTimes.push(t);
      }
    }
  }

  // Subtract moving mean for clean autocorrelation
  const odfCentered = new Float64Array(numFrames);
  for (let i = 0; i < numFrames; i++) {
    const s = Math.max(0, i - 16);
    const e = Math.min(numFrames, i + 17);
    let m = 0;
    for (let j = s; j < e; j++) m += odf[j];
    odfCentered[i] = Math.max(0, odf[i] - m / (e - s));
  }

  // Tempo search 56..184 BPM
  const preferredBpm =
    mode === 'makossa' || mode === 'highlife' ? 116 : mode === 'worship' || mode === 'ethiopian_gospel' ? 76 : 104;

  const bpmScores: Array<{ bpm: number; score: number; rawCorr: number }> = [];
  for (let bpm = 56; bpm <= 184; bpm += 0.5) {
    const periodFrames = 60 / bpm / frameDt;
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

    // Include 2x harmonic lag support so rhythmic pulses reinforce true beat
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

    const logDist = Math.log2(bpm / preferredBpm);
    const prior = Math.exp(-0.5 * (logDist / 0.65) ** 2);
    const combined = (0.72 * rawCorr + 0.28 * corr2) * (0.8 + 0.2 * prior);
    bpmScores.push({ bpm, score: combined, rawCorr });
  }

  bpmScores.sort((a, b) => b.score - a.score);
  const topBpm = bpmScores[0] ?? { bpm: 100, score: 0, rawCorr: 0 };
  const secondDistinct = bpmScores.find((x) => Math.abs(x.bpm - topBpm.bpm) > 6) ?? { bpm: topBpm.bpm, score: 0, rawCorr: 0 };

  const bpm = Math.round(topBpm.bpm);
  const bpmConfidence = Math.round(
    Math.max(15, Math.min(98, topBpm.rawCorr * 120 + Math.max(0, topBpm.score - secondDistinct.score) * 140))
  );

  // Dynamic Programming Beat Tracking (Ellis 2007 style)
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

  // Find best ending beat in last 1.5 beat periods
  let bestEnd = numFrames - 1;
  let bestEndVal = -Infinity;
  const tailStart = Math.max(0, numFrames - Math.round(beatPeriod * 1.5) - 1);
  for (let t = tailStart; t < numFrames; t++) {
    if (cumScore[t] > bestEndVal) {
      bestEndVal = cumScore[t];
      bestEnd = t;
    }
  }

  const beatFrames: number[] = [];
  let cur = bestEnd;
  while (cur >= 0) {
    beatFrames.push(cur);
    cur = backPtr[cur];
  }
  beatFrames.reverse();

  // Infer meter (4/4 vs 3/4 vs 6/8 or 12/8) from beat strength periodicity
  const beatStrengths = beatFrames.map((f) => odf[f]);
  const evaluateMeter = (beatsPerBar: number) => {
    let bestOffset = 0;
    let bestContrast = -Infinity;
    for (let offset = 0; offset < beatsPerBar; offset++) {
      let downSum = 0;
      let downCnt = 0;
      let otherSum = 0;
      let otherCnt = 0;
      for (let i = 0; i < beatStrengths.length; i++) {
        if ((i - offset + beatsPerBar) % beatsPerBar === 0) {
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
  let timeSignature = '4/4';
  let subdivision = 'Eighth / Sixteenth Groove';
  let rhythmPattern = 'Steady 4/4 Pulse';

  if (m3.contrast > m4.contrast * 1.25 && beatFrames.length >= 6) {
    beatsPerBar = 3;
    downbeatOffset = m3.offset;
    timeSignature = bpm >= 100 ? '6/8' : '3/4';
    subdivision = 'Triple Compound Subdivision';
    rhythmPattern = timeSignature === '6/8' ? '6/8 Compound Gospel / Praise Groove' : '3/4 Triple Meter';
  } else if (mode === 'afro_gospel' || mode === 'african_gospel' || mode === 'ethiopian_gospel') {
    // Check triplet-subdivision energy at 1/3 and 2/3 beat positions for 12/8 Afro-Gospel feel
    let tripletEnergy = 0;
    let dupleEnergy = 0;
    for (let i = 0; i < beatFrames.length - 1; i++) {
      const f0 = beatFrames[i];
      const f1 = beatFrames[i + 1];
      const span = f1 - f0;
      if (span >= 6) {
        const half = Math.round(f0 + span * 0.5);
        const t1 = Math.round(f0 + span / 3);
        const t2 = Math.round(f0 + (2 * span) / 3);
        dupleEnergy += odf[half];
        tripletEnergy += 0.5 * (odf[t1] + odf[t2]);
      }
    }
    if (tripletEnergy > dupleEnergy * 1.12) {
      timeSignature = '12/8';
      subdivision = 'Triplet Compound (12/8)';
      rhythmPattern = '12/8 Afro-Gospel / Compound Worship Sway';
    } else {
      rhythmPattern = '4/4 Contemporary Gospel / Praise Groove';
    }
  } else if (mode === 'makossa') {
    rhythmPattern = 'Syncopated 4/4 Makossa Dance Groove';
  } else if (mode === 'highlife') {
    rhythmPattern = '4/4 West African Highlife Pulse';
  }

  const maxStr = Math.max(...beatStrengths, 1e-6);
  const beats: BeatPosition[] = beatFrames.map((f, idx) => {
    const rel = ((idx - downbeatOffset) % beatsPerBar + beatsPerBar) % beatsPerBar;
    const bar = Math.floor((idx - downbeatOffset + beatsPerBar) / beatsPerBar);
    return {
      time: Number((f * frameDt).toFixed(3)),
      bar: Math.max(1, bar),
      beatInBar: rel + 1,
      isDownbeat: rel === 0,
      strength: Number((beatStrengths[idx] / maxStr).toFixed(3)),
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
    onsetsCount: onsetTimes.length,
  };
}

export async function analyzeAudioFile(
  filePath: string,
  fileName: string,
  recordingId: string,
  audioUrl: string,
  mode: AnalysisMode
): Promise<AnalysisResult> {
  const { samples, duration } = await decodeAudioToPCM(filePath);
  const pyStatus = await checkPythonLibrosaAvailable();

  // Adaptive hop size to keep long full-song analyses snappy while maintaining fine resolution
  const hopSize = duration > 210 ? 1536 : 1024;
  const frameDt = hopSize / SAMPLE_RATE;

  const numFrames = Math.max(1, Math.floor((samples.length - FFT_SIZE) / hopSize) + 1);
  const stftMags: Float64Array[] = new Array(numFrames);
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);

  // Waveform peaks (up to 360 bins) + RMS per frame
  const numWaveBins = Math.min(360, Math.max(60, Math.round(duration * 6)));
  const wavePeaks: number[] = new Array(numWaveBins).fill(0);
  const waveRms: number[] = new Array(numWaveBins).fill(0);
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

  // Sample active frames to estimate tuning offset (A4 = 440 Hz ± cents)
  const activeIndices: number[] = [];
  for (let f = 0; f < numFrames; f += Math.max(1, Math.floor(numFrames / 40))) {
    if (frameRms[f] > meanRms * 0.4) activeIndices.push(f);
  }
  const tuningOffsetCents = activeIndices.length > 0 ? estimateTuningCents(stftMags, activeIndices) : 0;
  const tuningA4Hz = Number((440 * Math.pow(2, tuningOffsetCents / 1200)).toFixed(2));

  // Constant-Q / Log-Frequency 72-bin Semitone Spectrogram (MIDI 24..95)
  const cqtBank = buildLogFreqBank(tuningOffsetCents);
  const numCqtBins = cqtBank.length; // 72
  const cqtSpec: Float64Array[] = new Array(numFrames);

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

  // Harmonic-Percussive Source Separation (HPSS) via median filtering
  const hRadius = 5; // window 11 frames (~0.5s)
  const pRadius = 5; // window 11 semitone bins
  const harmonicSpec: Float64Array[] = new Array(numFrames);
  const percussiveSpec: Float64Array[] = new Array(numFrames);
  const tempTime = new Float64Array(hRadius * 2 + 1);
  const tempFreq = new Float64Array(pRadius * 2 + 1);

  let totalHarmonicEnergy = 0;
  let totalPercussiveEnergy = 0;

  for (let f = 0; f < numFrames; f++) {
    const hRow = new Float64Array(numCqtBins);
    const pRow = new Float64Array(numCqtBins);
    const cur = cqtSpec[f];

    for (let b = 0; b < numCqtBins; b++) {
      // Horizontal (time) median -> Harmonic
      let tLen = 0;
      for (let dt = -hRadius; dt <= hRadius; dt++) {
        const fi = Math.min(numFrames - 1, Math.max(0, f + dt));
        tempTime[tLen++] = cqtSpec[fi][b];
      }
      const hMed = medianOfArray(tempTime, tLen);

      // Vertical (frequency) median -> Percussive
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
  const harmonicEnergyRatio = Number(((totalHarmonicEnergy / totalHp) * 100).toFixed(1));
  const percussiveEnergyRatio = Number(((totalPercussiveEnergy / totalHp) * 100).toFixed(1));

  // Onset Detection Function (Half-wave rectified spectral flux on percussive + broadband)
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

  // Extract Frame-level Harmonic Chroma (MIDI 36..83), Bass Chroma (MIDI 24..55), & Instrument Band Energies
  const frameChroma: number[][] = new Array(numFrames);
  const frameBassChroma: number[][] = new Array(numFrames);
  const globalChroma = new Array(12).fill(0);
  const globalBassChroma = new Array(12).fill(0);

  let bassBandEnergy = 0;
  let midHarmonicEnergy = 0;
  let highHarmonicEnergy = 0;

  for (let f = 0; f < numFrames; f++) {
    const hRow = harmonicSpec[f];
    const chroma = new Array(12).fill(0);
    const bass = new Array(12).fill(0);

    // Mid-harmonic + low-root chroma (MIDI 28..83 -> cqt indices 4..59)
    for (let b = 4; b <= 59; b++) {
      const midi = b + 24;
      const pc = midi % 12;
      const val = Math.log1p(hRow[b] * 120);
      // Weight core harmonic register highest while retaining low root fundamentals (E1-B1)
      const octWeight = midi >= 48 && midi <= 71 ? 1.15 : midi < 36 ? 0.65 : 0.85;
      chroma[pc] += val * octWeight;
    }

    // Bass register pitch salience (MIDI 24..55 -> cqt indices 0..31) with 2nd harmonic support
    for (let b = 0; b <= 31; b++) {
      const midi = b + 24;
      const pc = midi % 12;
      const fund = Math.log1p(hRow[b] * 140);
      const harm2 = b + 12 < numCqtBins ? Math.log1p(hRow[b + 12] * 100) : 0;
      const bassWeight = midi <= 48 ? 1.2 : 0.75; // favor C1..C3 bass fundamentals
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

  // Primary Musical Key Detection
  const primaryKey = detectKeyFromChroma(globalChroma, globalBassChroma);
  const keyTonicPc = (
    primaryKey.mode === 'Major'
      ? ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
      : ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B']
  ).indexOf(primaryKey.tonic);
  const resolvedKeyTonicPc = keyTonicPc >= 0 ? keyTonicPc : 0;
  const useFlats = shouldUseFlatsForKey(resolvedKeyTonicPc, primaryKey.mode);

  // Sliding-Window Key Modulation Detection (for clips >= 16 seconds)
  const modulations: KeyModulation[] = [];
  if (duration >= 16) {
    const winFrames = Math.max(10, Math.round(10 / frameDt));
    const stepFrames = Math.max(4, Math.round(4 / frameDt));
    let currentStableKey = primaryKey.displayName;
    let pendingKey: string | null = null;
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
            confidence: winKey.confidence,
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

  // Build normalized 12-bin chord template vectors
  const gospelMode = isModeGospelOrAfrican(mode);
  const templateVectors: number[][] = CHORD_TEMPLATES.map((tpl) => {
    const vec = new Array(12).fill(0);
    tpl.intervals.forEach((interval, idx) => {
      vec[interval % 12] = tpl.weights[idx];
    });
    return normalizeChroma(vec);
  });

  // Group frames into analysis steps (~0.25s each) for responsive, artifact-free Viterbi chord decoding
  const stepDuration = 0.25;
  const framesPerStep = Math.max(1, Math.round(stepDuration / frameDt));
  const numSteps = Math.max(1, Math.ceil(numFrames / framesPerStep));

  const stepChroma: number[][] = [];
  const stepBass: number[][] = [];
  const stepRms: number[] = [];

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

  // Total chord states: 12 roots * CHORD_TEMPLATES.length + 1 (N.C. Silence state at index totalChords)
  const numTemplates = CHORD_TEMPLATES.length;
  const totalChordStates = 12 * numTemplates;
  const NC_STATE = totalChordStates;
  const totalStates = totalChordStates + 1;

  // Precompute diatonic scale pitch classes for subtle key-informed prior
  const majorScaleOffsets = new Set([0, 2, 4, 5, 7, 9, 11]);
  const minorScaleOffsets = new Set([0, 2, 3, 5, 7, 8, 10, 11]);
  const activeScaleSet = primaryKey.mode === 'Major' ? majorScaleOffsets : minorScaleOffsets;

  // Compute emission scores [step][state]
  const emissionScores: Float64Array[] = new Array(numSteps);
  const rawCosineScores: Float64Array[] = new Array(numSteps);
  const silenceThreshold = Math.max(0.0025, meanRms * 0.08);

  for (let s = 0; s < numSteps; s++) {
    const eRow = new Float64Array(totalStates);
    const cRow = new Float64Array(totalStates);
    const cVec = stepChroma[s];
    const bVec = stepBass[s];
    const isSilent = stepRms[s] < silenceThreshold;

    if (isSilent) {
      for (let st = 0; st < totalChordStates; st++) {
        eRow[st] = -1.0;
        cRow[st] = 0;
      }
      eRow[NC_STATE] = 0.9;
      cRow[NC_STATE] = 0.9;
    } else {
      eRow[NC_STATE] = 0.28; // baseline fallback if audio is completely atonal noise
      cRow[NC_STATE] = 0.25;

      for (let root = 0; root < 12; root++) {
        const rootRel = ((root - resolvedKeyTonicPc) % 12 + 12) % 12;
        const isDiatonicRoot = activeScaleSet.has(rootRel);
        const bassRootMatch = bVec[root];

        for (let tIdx = 0; tIdx < numTemplates; tIdx++) {
          const st = root * numTemplates + tIdx;
          const tpl = CHORD_TEMPLATES[tIdx];
          const tVec = templateVectors[tIdx];

          // Rotate template vector by root
          let dot = 0;
          let bassToneSupport = 0;
          for (let i = 0; i < 12; i++) {
            const pc = (root + i) % 12;
            dot += cVec[pc] * tVec[i];
            if (tVec[i] > 0.4) {
              bassToneSupport = Math.max(bassToneSupport, bVec[pc] * (i === 0 ? 1.0 : 0.72));
            }
          }

          cRow[st] = dot;

          // Adjust by complexity penalty, mode boost, diatonic prior, and bass confirmation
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

  // Viterbi Decoding over steps
  const viterbiPrev = new Int32Array(numSteps * totalStates);
  let prevDp = new Float64Array(emissionScores[0]);
  let curDp = new Float64Array(totalStates);
  const changePenalty = 0.13;

  for (let s = 1; s < numSteps; s++) {
    // Find best previous state globally (O(S) instead of O(S^2))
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

  // Merge consecutive identical Viterbi states into Chord Segments
  interface RawSegment {
    state: number;
    startStep: number;
    endStep: number;
  }

  const rawSegments: RawSegment[] = [];
  for (let s = 0; s < numSteps; s++) {
    const st = statePath[s];
    const last = rawSegments[rawSegments.length - 1];
    if (last && last.state === st) {
      last.endStep = s;
    } else {
      rawSegments.push({ state: st, startStep: s, endStep: s });
    }
  }

  // Helper to build final enriched ChordSegment
  const chords: ChordSegment[] = [];
  const actualStepDt = duration / numSteps;

  for (let idx = 0; idx < rawSegments.length; idx++) {
    const seg = rawSegments[idx];
    const startTime = Number((seg.startStep * actualStepDt).toFixed(2));
    const endTime = Number(Math.min(duration, (seg.endStep + 1) * actualStepDt).toFixed(2));
    const segDuration = Number((endTime - startTime).toFixed(2));

    // Pool chroma, bass chroma, and emission margins over the segment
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
        chordName: 'N.C.',
        displayChord: 'N.C. (Silence / Unpitched)',
        root: '—',
        quality: 'No Chord',
        bassNote: '—',
        inversion: 'None',
        isSlashChord: false,
        notes: [],
        midiNotes: [],
        bassMidi: 0,
        formula: '—',
        confidence: 0,
        uncertain: true,
        uncertaintyReason: 'Insufficient harmonic energy (silence, breath, or pure percussion).',
        solfa: {
          rootSolfa: '—',
          bassSolfa: '—',
          noteSolfas: [],
          romanNumeral: '—',
          scaleSystem: primaryKey.mode === 'Major' ? 'Major (Do-based)' : 'Minor (La-based)',
          harmonicRole: 'No tonal harmony detected',
        },
        chromaVector: normSegChroma.map((v) => Number(v.toFixed(3))),
      });
      continue;
    }

    const rootPc = Math.floor(seg.state / numTemplates);
    const tIdx = seg.state % numTemplates;
    const tpl = CHORD_TEMPLATES[tIdx];

    // Evaluate all chords on pooled segment chroma to get true segment cosine similarity & runner-up
    const rankedCandidates: Array<{ state: number; score: number; cosine: number }> = [];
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

    // Determine Bass Note from pooled bass-register chroma
    let bestBassPc = rootPc;
    let bestBassVal = normSegBass[rootPc];
    for (let pc = 0; pc < 12; pc++) {
      if (normSegBass[pc] > bestBassVal) {
        bestBassVal = normSegBass[pc];
        bestBassPc = pc;
      }
    }

    // Only mark slash chord if bass pitch class clearly beats root in the bass band
    const hasSlashBass = bestBassPc !== rootPc && bestBassVal > normSegBass[rootPc] * 1.18 && bestBassVal > 0.36;
    const bassPc = hasSlashBass ? bestBassPc : rootPc;

    const rootName = getPitchName(rootPc, useFlats);
    const bassName = getPitchName(bassPc, useFlats);
    const baseChordName = `${rootName}${tpl.suffix}`;
    const displayChord = hasSlashBass ? `${baseChordName}/${bassName}` : baseChordName;

    // Inversion classification
    let inversion = 'Root Position';
    if (hasSlashBass) {
      const bassInterval = ((bassPc - rootPc) % 12 + 12) % 12;
      const toneIndex = tpl.intervals.indexOf(bassInterval);
      if (toneIndex === 1) inversion = '1st Inversion';
      else if (toneIndex === 2) inversion = '2nd Inversion';
      else if (toneIndex === 3) inversion = '3rd Inversion';
      else inversion = `Slash Bass (${bassName} pedal)`;
    }

    // Constituent note names & MIDI voicings (octave 3/4 for piano + guitar display)
    const chordPcs = tpl.intervals.map((iv) => (rootPc + iv) % 12);
    const notes = chordPcs.map((pc) => getPitchName(pc, useFlats));
    const rootMidi = 48 + rootPc; // C3..B3 range
    const midiNotes = tpl.intervals.map((iv) => rootMidi + iv);
    const bassMidi = 36 + bassPc; // C2..B2 range

    // Honest confidence scoring & uncertainty detection
    const margin = Math.max(0, chosenCand.score - runnerUpCand.score);
    const rawConf = Math.max(0, Math.min(1, (chosenCand.cosine - 0.35) / 0.6));
    const confidence = Math.round(Math.max(12, Math.min(99, rawConf * 80 + Math.min(margin * 220, 19))));
    const runnerUpConfidence = Math.round(
      Math.max(10, Math.min(96, Math.max(0, (runnerUpCand.cosine - 0.35) / 0.6) * 80))
    );

    let uncertain = false;
    let uncertaintyReason: string | undefined;

    if (chosenCand.cosine < 0.52) {
      uncertain = true;
      uncertaintyReason = `Low harmonic template match (${Math.round(chosenCand.cosine * 100)}% spectral cosine) — noisy, percussive, or polytonal passage.`;
    } else if (margin < 0.025 && confidence < 68) {
      uncertain = true;
      uncertaintyReason = `Ambiguous voicing — close match with ${runnerUpChord} (${runnerUpConfidence}%).`;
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
      chromaVector: normSegChroma.map((v) => Number(v.toFixed(3))),
    });
  }

  // Simultaneous Instrument Presence estimation from real spectral bands & HPSS
  const totalBand = bassBandEnergy + midHarmonicEnergy + highHarmonicEnergy + 1e-18;
  const bassPresence = Math.min(100, Math.round((bassBandEnergy / totalBand) * 260));
  const midPresence = Math.min(100, Math.round((midHarmonicEnergy / totalBand) * 180));
  const percPresence = Math.min(100, Math.round(percussiveEnergyRatio * 1.45));
  const highPresence = Math.min(100, Math.round((highHarmonicEnergy / totalBand) * 320));

  const instruments: InstrumentPresence[] = [
    {
      name: 'Bass / Sub-Register',
      presence: bassPresence,
      detected: bassPresence >= 18,
      detail: '32–220 Hz fundamental salience',
    },
    {
      name: 'Keys / Guitar / Choir Mid',
      presence: midPresence,
      detected: midPresence >= 25,
      detail: '130–2000 Hz harmonic layers',
    },
    {
      name: 'Drums / Percussion',
      presence: percPresence,
      detected: percPresence >= 22,
      detail: `${percussiveEnergyRatio}% HPSS transient energy`,
    },
    {
      name: 'Lead / Upper Harmonics',
      presence: highPresence,
      detected: highPresence >= 15,
      detail: '2000–7500 Hz overtones & vocal air',
    },
  ];

  const validChords = chords.filter((c) => c.chordName !== 'N.C.');
  const overallConfidence =
    validChords.length > 0
      ? Math.round(validChords.reduce((acc, c) => acc + c.confidence, 0) / validChords.length)
      : 0;

  const hasUncertainSegments = chords.some((c) => c.uncertain);

  const analysisNotes: string[] = [];
  if (meanSignalRmsDb < -40) {
    analysisNotes.push(`Low input signal level (${meanSignalRmsDb} dBFS); quieter chords may show lower confidence.`);
  }
  if (Math.abs(tuningOffsetCents) >= 15) {
    analysisNotes.push(`Detected tuning offset of ${tuningOffsetCents > 0 ? '+' : ''}${tuningOffsetCents} cents (A4 ≈ ${tuningA4Hz} Hz); CQT filterbank compensated automatically.`);
  }
  if (modulations.length > 0) {
    analysisNotes.push(`Detected ${modulations.length} key modulation${modulations.length > 1 ? 's' : ''} across the timeline.`);
  }
  if (!pyStatus.librosaAvailable) {
    analysisNotes.push(
      'Analyzed using FFmpeg PCM decoder + Native TypeScript STFT/CQT/HPSS DSP engine (Python librosa is not installed on this host).'
    );
  }

  return {
    recordingId,
    fileName,
    createdAt: new Date().toISOString(),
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
      sampleRate: SAMPLE_RATE,
    },
    dsp: {
      engineName: 'FFmpeg + Native STFT/CQT/HPSS/Viterbi DSP',
      pythonLibrosaAvailable: pyStatus.librosaAvailable,
      fftSize: FFT_SIZE,
      hopSize,
      cqtBins: numCqtBins,
      tuningOffsetCents,
      tuningA4Hz,
      harmonicEnergyRatio,
      percussiveEnergyRatio,
      meanSignalRmsDb,
      framesAnalyzed: numFrames,
    },
    overallConfidence,
    hasUncertainSegments,
    analysisNotes,
  };
}
