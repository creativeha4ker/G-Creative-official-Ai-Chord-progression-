import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { AnalysisResult, ChordSegment } from '../types/music';
import { formatTime, PITCH_CLASS_LABELS } from '../utils/formatters';

interface HarmonicTelemetryGridProps {
  analysis: AnalysisResult;
  activeChord: ChordSegment | null;
}

const MAJOR_SCALE_OFFSETS = [
  { semi: 0, solfa: 'Do', deg: '1' },
  { semi: 2, solfa: 'Re', deg: '2' },
  { semi: 4, solfa: 'Mi', deg: '3' },
  { semi: 5, solfa: 'Fa', deg: '4' },
  { semi: 7, solfa: 'Sol', deg: '5' },
  { semi: 9, solfa: 'La', deg: '6' },
  { semi: 11, solfa: 'Ti', deg: '7' },
];

const MINOR_SCALE_OFFSETS = [
  { semi: 0, solfa: 'La', deg: '1' },
  { semi: 2, solfa: 'Ti', deg: '2' },
  { semi: 3, solfa: 'Do', deg: 'b3' },
  { semi: 5, solfa: 'Re', deg: '4' },
  { semi: 7, solfa: 'Mi', deg: '5' },
  { semi: 8, solfa: 'Fa', deg: 'b6' },
  { semi: 10, solfa: 'Sol', deg: 'b7' },
];

const TONIC_TO_PC: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

export const HarmonicTelemetryGrid: React.FC<HarmonicTelemetryGridProps> = ({
  analysis,
  activeChord,
}) => {
  const { key, rhythm, modulations, instruments, dsp, analysisNotes } = analysis;
  const tonicPc = TONIC_TO_PC[key.tonic] ?? 0;
  const useFlats = key.accidentalsType === 'flats';
  const FLAT_MAP = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const SHARP_MAP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  const scaleOffsets = key.mode === 'Major' ? MAJOR_SCALE_OFFSETS : MINOR_SCALE_OFFSETS;

  return (
    <div className="space-y-4">
      {/* 4 Primary Studio Readouts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Detected Musical Key */}
        <div className="bg-[#11151E] border border-[#222938] rounded-xl p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[#9AA3B5]">
            <span>Detected Musical Key</span>
            <span className="font-mono tabular-nums text-[#34D399]">
              {key.confidence}% conf.
            </span>
          </div>
          <div>
            <div className="font-display text-3xl font-bold text-[#F4F5F7] tracking-tight">
              {key.displayName}
            </div>
            <div className="text-xs text-[#9AA3B5] mt-1">
              Relative: <span className="text-[#F4F5F7] font-medium">{key.relativeKey}</span>
            </div>
          </div>
          <div className="pt-2 border-t border-[#1E2534] flex items-center justify-between text-xs font-mono tabular-nums text-[#7C869B]">
            <span>{key.sharpsOrFlats}</span>
            <span>{key.tonalCenterHz} Hz</span>
          </div>
        </div>

        {/* Card 2: Current / Selected Chord */}
        <div className="bg-[#11151E] border border-[#222938] rounded-xl p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[#9AA3B5]">
            <span>Active Harmony</span>
            {activeChord ? (
              activeChord.uncertain ? (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#F59E0B]">
                  <AlertTriangle className="w-3 h-3" />
                  Uncertain {activeChord.confidence}%
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#34D399]">
                  <CheckCircle2 className="w-3 h-3" />
                  {activeChord.confidence}% conf.
                </span>
              )
            ) : null}
          </div>
          <div>
            <div className="font-display text-3xl font-bold text-[#E5A93C] tracking-tight">
              {activeChord ? activeChord.displayChord : '—'}
            </div>
            <div className="text-xs text-[#9AA3B5] mt-1">
              {activeChord
                ? `${activeChord.quality} · Bass ${activeChord.bassNote}`
                : 'Select or play timeline'}
            </div>
          </div>
          <div className="pt-2 border-t border-[#1E2534] flex items-center justify-between text-xs font-mono tabular-nums text-[#7C869B]">
            <span>{activeChord ? activeChord.inversion : '—'}</span>
            <span>
              {activeChord
                ? `${formatTime(activeChord.startTime)}–${formatTime(activeChord.endTime)}`
                : '00:00'}
            </span>
          </div>
        </div>

        {/* Card 3: Tempo & Rhythm */}
        <div className="bg-[#11151E] border border-[#222938] rounded-xl p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[#9AA3B5]">
            <span>Tempo & Meter</span>
            <span className="font-mono tabular-nums text-[#CBD5E1]">
              {rhythm.bpmConfidence}% lock
            </span>
          </div>
          <div>
            <div className="font-display text-3xl font-bold text-[#F4F5F7] tabular-nums tracking-tight">
              {rhythm.bpm} <span className="text-base font-mono text-[#9AA3B5] font-normal">BPM</span>
            </div>
            <div className="text-xs text-[#9AA3B5] mt-1 truncate" title={rhythm.rhythmPattern}>
              {rhythm.rhythmPattern}
            </div>
          </div>
          <div className="pt-2 border-t border-[#1E2534] flex items-center justify-between text-xs font-mono tabular-nums text-[#7C869B]">
            <span>Meter: {rhythm.timeSignature}</span>
            <span>{rhythm.subdivision}</span>
          </div>
        </div>

        {/* Card 4: Movable-Do Solfa & Modulations */}
        <div className="bg-[#11151E] border border-[#222938] rounded-xl p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-[#9AA3B5]">
            <span>Movable-Do Solfa</span>
            <span className="font-mono text-[#38BDF8]">
              {key.mode === 'Major' ? 'Major (Do)' : 'Minor (La)'}
            </span>
          </div>
          <div>
            <div className="font-display text-3xl font-bold text-[#38BDF8] tracking-tight">
              {activeChord ? activeChord.solfa.rootSolfa : 'Do'}
            </div>
            <div className="text-xs text-[#9AA3B5] mt-1">
              {activeChord
                ? `${activeChord.solfa.romanNumeral} · ${activeChord.solfa.harmonicRole}`
                : 'Scale tonal degree'}
            </div>
          </div>
          <div className="pt-2 border-t border-[#1E2534] flex items-center justify-between text-xs font-mono tabular-nums text-[#7C869B]">
            <span>Modulations: {modulations.length}</span>
            <span>Runner-up: {key.runnerUpKey}</span>
          </div>
        </div>
      </div>

      {/* Movable-Do Scale Map + Simultaneous Instruments + Chroma Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Movable-Do Scale Strip & Modulations */}
        <div className="lg:col-span-5 bg-[#11151E] border border-[#222938] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#9AA3B5]">
              Movable-Do Scale Map ({key.displayName})
            </h4>
            <span className="text-[11px] font-mono text-[#7C869B]">
              A4 = {dsp.tuningA4Hz} Hz
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {scaleOffsets.map((item) => {
              const pc = (tonicPc + item.semi) % 12;
              const note = useFlats ? FLAT_MAP[pc] : SHARP_MAP[pc];
              const isInActiveChord = activeChord?.notes.includes(note);
              return (
                <div
                  key={item.solfa}
                  className={`rounded-lg border p-2 text-center transition-colors ${
                    isInActiveChord
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8]/60'
                      : 'bg-[#0D1017] border-[#1E2534]'
                  }`}
                >
                  <div className="font-mono text-xs font-bold text-[#38BDF8]">{item.solfa}</div>
                  <div className="font-display text-sm font-semibold text-[#F4F5F7] mt-0.5">{note}</div>
                  <div className="font-mono text-[10px] text-[#7C869B]">{item.deg}</div>
                </div>
              );
            })}
          </div>

          {modulations.length > 0 && (
            <div className="pt-2 border-t border-[#1E2534] space-y-1.5">
              <div className="text-xs font-medium text-[#E5A93C]">Detected Key Changes / Modulations</div>
              <div className="space-y-1">
                {modulations.map((m, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between text-xs font-mono tabular-nums bg-[#0D1017] border border-[#1E2534] rounded px-2.5 py-1.5"
                  >
                    <span className="text-[#9AA3B5]">{formatTime(m.timestamp)}</span>
                    <span className="text-[#F4F5F7]">
                      {m.fromKey} → <span className="text-[#E5A93C]">{m.toKey}</span>
                    </span>
                    <span className="text-[#34D399]">{m.confidence}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Simultaneous Instruments & HPSS Spectral Separation */}
        <div className="lg:col-span-4 bg-[#11151E] border border-[#222938] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#9AA3B5]">
              Simultaneous Instruments & HPSS
            </h4>
            <span className="text-[11px] font-mono tabular-nums text-[#7C869B]">
              Harm {dsp.harmonicEnergyRatio}% / Perc {dsp.percussiveEnergyRatio}%
            </span>
          </div>

          <div className="space-y-2.5">
            {instruments.map((inst) => (
              <div key={inst.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#F4F5F7] font-medium">{inst.name}</span>
                  <span className="font-mono tabular-nums text-[#9AA3B5]">
                    {inst.presence}% · {inst.detected ? 'Active' : 'Low'}
                  </span>
                </div>
                <div className="h-1.5 bg-[#0D1017] rounded-full overflow-hidden border border-[#1E2534]">
                  <div
                    className={`h-full rounded-full ${
                      inst.detected ? 'bg-[#E5A93C]' : 'bg-[#334155]'
                    }`}
                    style={{ width: `${inst.presence}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 12-Bin Chroma Vector for Active Chord */}
        <div className="lg:col-span-3 bg-[#11151E] border border-[#222938] rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium text-[#9AA3B5]">
              12-TET Chroma Salience
            </h4>
            <span className="text-[11px] font-mono tabular-nums text-[#7C869B]">
              CQT {dsp.cqtBins} bins
            </span>
          </div>

          <div className="flex items-end justify-between gap-1 h-24 pt-2">
            {PITCH_CLASS_LABELS.map((label, idx) => {
              const val = activeChord?.chromaVector?.[idx] ?? 0;
              const pct = Math.min(100, Math.round(val * 100));
              const isChordTone = activeChord?.notes.some(
                (n) => (TONIC_TO_PC[n] ?? -1) === idx
              );
              return (
                <div key={label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-full bg-[#0D1017] rounded-sm h-full flex items-end overflow-hidden border border-[#1E2534]">
                    <div
                      className={`w-full transition-all duration-150 ${
                        isChordTone ? 'bg-[#E5A93C]' : 'bg-[#3B4761]'
                      }`}
                      style={{ height: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-[#7C869B]">{label}</span>
                </div>
              );
            })}
          </div>

          <div className="text-[11px] font-mono tabular-nums text-[#7C869B] pt-1 border-t border-[#1E2534]">
            FFT {dsp.fftSize} · Hop {dsp.hopSize} · {dsp.framesAnalyzed} frames
          </div>
        </div>
      </div>

      {/* Honest Analysis Diagnostics / Engine Transparency */}
      {analysisNotes.length > 0 && (
        <div className="bg-[#11151E] border border-[#222938] rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-[#9AA3B5]">
          <Info className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {analysisNotes.map((note, idx) => (
              <div key={idx}>{note}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
