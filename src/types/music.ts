export type AnalysisMode =
  | 'standard'
  | 'african_gospel'
  | 'hausa_gospel'
  | 'makossa'
  | 'afro_gospel'
  | 'ethiopian_gospel'
  | 'highlife'
  | 'worship'
  | 'choir';

export interface ModeDefinition {
  id: AnalysisMode;
  label: string;
  regionOrTradition: string;
  description: string;
}

export interface KeyAnalysis {
  tonic: string;
  mode: 'Major' | 'Minor';
  displayName: string;
  relativeKey: string;
  sharpsOrFlats: string;
  accidentalsCount: number;
  accidentalsType: 'sharps' | 'flats' | 'natural';
  tonalCenterHz: number;
  confidence: number; // 0-100
  runnerUpKey: string;
  runnerUpConfidence: number;
}

export interface KeyModulation {
  timestamp: number; // seconds
  fromKey: string;
  toKey: string;
  confidence: number;
}

export interface SolfaMapping {
  rootSolfa: string;
  bassSolfa: string;
  noteSolfas: string[];
  romanNumeral: string;
  scaleSystem: 'Major (Do-based)' | 'Minor (La-based)';
  harmonicRole: string;
}

export interface ChordSegment {
  id: string;
  startTime: number;
  endTime: number;
  duration: number;
  chordName: string;
  displayChord: string;
  root: string;
  quality: string;
  bassNote: string;
  inversion: string;
  isSlashChord: boolean;
  notes: string[];
  midiNotes: number[];
  bassMidi: number;
  formula: string;
  confidence: number; // 0-100
  uncertain: boolean;
  uncertaintyReason?: string;
  runnerUpChord?: string;
  runnerUpConfidence?: number;
  solfa: SolfaMapping;
  gospelTag?: string;
  chromaVector: number[]; // 12 pitch classes C..B
}

export interface BeatPosition {
  time: number;
  bar: number;
  beatInBar: number;
  isDownbeat: boolean;
  strength: number;
}

export interface RhythmAnalysis {
  bpm: number;
  bpmConfidence: number;
  timeSignature: string;
  beatsPerBar: number;
  subdivision: string;
  rhythmPattern: string;
  beats: BeatPosition[];
  onsetsCount: number;
}

export interface InstrumentPresence {
  name: string;
  presence: number; // 0-100
  detected: boolean;
  detail: string;
}

export interface WaveformData {
  peaks: number[]; // normalized 0..1 amplitude peaks for full timeline
  rmsEnvelope: number[];
  duration: number;
  sampleRate: number;
}

export interface DspMetrics {
  engineName: string;
  pythonLibrosaAvailable: boolean;
  fftSize: number;
  hopSize: number;
  cqtBins: number;
  tuningOffsetCents: number;
  tuningA4Hz: number;
  harmonicEnergyRatio: number;
  percussiveEnergyRatio: number;
  meanSignalRmsDb: number;
  framesAnalyzed: number;
}

export interface AnalysisResult {
  recordingId: string;
  fileName: string;
  createdAt: string;
  mode: AnalysisMode;
  duration: number;
  audioUrl: string;
  key: KeyAnalysis;
  modulations: KeyModulation[];
  rhythm: RhythmAnalysis;
  chords: ChordSegment[];
  instruments: InstrumentPresence[];
  waveform: WaveformData;
  dsp: DspMetrics;
  overallConfidence: number;
  hasUncertainSegments: boolean;
  analysisNotes: string[];
}

export interface SavedRecordingSummary {
  id: string;
  title: string;
  fileName: string;
  sourceType: 'microphone' | 'upload';
  mode: AnalysisMode;
  duration: number;
  createdAt: string;
  audioUrl: string;
  detectedKey: string;
  bpm: number;
  chordCount: number;
  overallConfidence: number;
}

export interface EngineStatus {
  dspReady: boolean;
  ffmpegAvailable: boolean;
  pythonAvailable: boolean;
  pythonLibrosaAvailable: boolean;
  activeEngine: string;
  geminiConfigured: boolean;
  supportedFormats: string[];
}
