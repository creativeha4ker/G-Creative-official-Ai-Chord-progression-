import React from 'react';
import { Volume2 } from 'lucide-react';
import type { ChordSegment } from '../types/music';
import { auditionChord, playSingleNote } from '../utils/chordSynth';
import { noteNameToPc } from '../utils/guitarChords';

interface PianoVisualizerProps {
  chord: ChordSegment | null;
}

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_PCS_AFTER: Record<number, number> = {
  0: 1, // C# after C
  2: 3, // D# after D
  5: 6, // F# after F
  7: 8, // G# after G
  9: 10, // A# after A
};

const NOTE_LABELS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

interface KeyDef {
  midi: number;
  pc: number;
  label: string;
  isBlack: boolean;
  whiteIndex: number;
}

function buildPianoKeys(): { keys: KeyDef[]; totalWhites: number } {
  const keys: KeyDef[] = [];
  let whiteIndex = 0;
  // C3 (48) through E5 (76) => 17 white keys
  for (let midi = 48; midi <= 76; midi++) {
    const pc = midi % 12;
    const octave = Math.floor(midi / 12) - 1;
    const isBlack = !WHITE_PCS.includes(pc);
    if (!isBlack) {
      keys.push({
        midi,
        pc,
        label: `${NOTE_LABELS[pc]}${octave}`,
        isBlack: false,
        whiteIndex,
      });
      if (BLACK_PCS_AFTER[pc] !== undefined && midi + 1 <= 76) {
        const bMidi = midi + 1;
        const bPc = bMidi % 12;
        keys.push({
          midi: bMidi,
          pc: bPc,
          label: `${NOTE_LABELS[bPc]}${octave}`,
          isBlack: true,
          whiteIndex,
        });
      }
      whiteIndex++;
    }
  }
  return { keys, totalWhites: whiteIndex };
}

const { keys: PIANO_KEYS, totalWhites: TOTAL_WHITES } = buildPianoKeys();

export const PianoVisualizer: React.FC<PianoVisualizerProps> = ({ chord }) => {
  const rootPc = chord ? noteNameToPc(chord.root) : -1;
  const bassPc = chord ? noteNameToPc(chord.bassNote) : -1;
  const chordNotePcs = new Set(
    (chord?.notes ?? []).map(noteNameToPc).filter((pc) => pc >= 0)
  );
  const exactMidiSet = new Set(chord?.midiNotes ?? []);

  const whiteKeys = PIANO_KEYS.filter((k) => !k.isBlack);
  const blackKeys = PIANO_KEYS.filter((k) => k.isBlack);

  return (
    <div className="bg-[#11151E] border border-[#222938] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-[#9AA3B5]">Piano Voicing & Keyboard Map</div>
          <div className="flex flex-wrap items-baseline gap-2.5 mt-1">
            <h3 className="font-display text-2xl font-bold text-[#F4F5F7]">
              {chord ? chord.displayChord : 'No Chord Selected'}
            </h3>
            {chord && chord.chordName !== 'N.C.' && (
              <span className="text-xs font-mono text-[#E5A93C] tabular-nums">
                {chord.quality} · {chord.inversion}
              </span>
            )}
          </div>
        </div>

        {chord && chord.midiNotes.length > 0 && (
          <button
            type="button"
            onClick={() => auditionChord(chord.midiNotes, chord.bassMidi)}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-xs font-medium text-[#F4F5F7] hover:border-[#E5A93C] hover:text-[#E5A93C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Audition Chord</span>
          </button>
        )}
      </div>

      {/* Piano Keyboard */}
      <div className="relative w-full select-none overflow-x-auto pb-1">
        <div className="relative min-w-[460px] h-[148px] bg-[#090B10] border border-[#252D3E] rounded-lg p-1.5">
          <div className="relative w-full h-full flex">
            {whiteKeys.map((k) => {
              const isExact = exactMidiSet.has(k.midi);
              const isChordPc = chordNotePcs.has(k.pc);
              const isRoot = k.pc === rootPc && (isExact || isChordPc);
              const isBass = k.pc === bassPc && chord?.isSlashChord;

              let bgClass = 'bg-[#ECEEF2] hover:bg-white text-[#3F4756]';
              if (isExact) {
                bgClass = isRoot
                  ? 'bg-[#E5A93C] text-[#090B10] font-bold'
                  : 'bg-[#F5D38E] text-[#090B10] font-semibold';
              } else if (isBass) {
                bgClass = 'bg-[#38BDF8] text-[#090B10] font-bold';
              } else if (isChordPc) {
                bgClass = 'bg-[#E5A93C]/28 text-[#090B10] border-b-4 border-[#E5A93C]';
              }

              return (
                <button
                  key={k.midi}
                  type="button"
                  onClick={() => playSingleNote(k.midi)}
                  title={`Play ${k.label}`}
                  className={`relative flex-1 h-full mx-[1px] rounded-b-md border border-[#1E2534] flex flex-col justify-end items-center pb-1.5 transition-colors cursor-pointer ${bgClass}`}
                >
                  {(isRoot || isBass) && (
                    <span className="text-[9px] font-mono font-bold uppercase mb-0.5 px-1 rounded bg-[#090B10]/80 text-white">
                      {isBass ? 'B' : 'R'}
                    </span>
                  )}
                  <span className="text-[10px] font-mono leading-none">{k.label.replace(/\d/, '')}</span>
                </button>
              );
            })}

            {/* Black keys overlaid proportionally */}
            {blackKeys.map((k) => {
              const isExact = exactMidiSet.has(k.midi);
              const isChordPc = chordNotePcs.has(k.pc);
              const isRoot = k.pc === rootPc && (isExact || isChordPc);
              const isBass = k.pc === bassPc && chord?.isSlashChord;

              const leftPct = ((k.whiteIndex + 0.68) / TOTAL_WHITES) * 100;
              const widthPct = (0.64 / TOTAL_WHITES) * 100;

              let bgClass = 'bg-[#161A23] hover:bg-[#232938] text-[#9AA3B5] border-[#090B10]';
              if (isExact) {
                bgClass = isRoot
                  ? 'bg-[#D99118] text-[#090B10] border-[#F6D38D] font-bold'
                  : 'bg-[#E5A93C] text-[#090B10] border-[#F6D38D] font-semibold';
              } else if (isBass) {
                bgClass = 'bg-[#0EA5E9] text-white border-[#7DD3FC] font-bold';
              } else if (isChordPc) {
                bgClass = 'bg-[#7A591F] text-[#FDE68A] border-[#E5A93C]';
              }

              return (
                <button
                  key={k.midi}
                  type="button"
                  onClick={() => playSingleNote(k.midi)}
                  title={`Play ${k.label}`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-0 h-[62%] z-10 rounded-b-md border flex flex-col justify-end items-center pb-1.5 shadow-md transition-colors cursor-pointer ${bgClass}`}
                >
                  {(isRoot || isBass) && (
                    <span className="text-[8px] font-mono font-bold mb-0.5">
                      {isBass ? 'B' : 'R'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Chord Metadata Breakdown */}
      {chord && chord.chordName !== 'N.C.' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#1E2534] text-xs">
          <div>
            <div className="text-[#7C869B]">Root & Bass</div>
            <div className="font-mono text-[#F4F5F7] font-medium mt-0.5">
              Root {chord.root} / Bass {chord.bassNote}
            </div>
          </div>
          <div>
            <div className="text-[#7C869B]">Chord Formula</div>
            <div className="font-mono text-[#F4F5F7] font-medium mt-0.5 tabular-nums">
              {chord.formula}
            </div>
          </div>
          <div>
            <div className="text-[#7C869B]">Detected Notes</div>
            <div className="font-mono text-[#E5A93C] font-medium mt-0.5">
              {chord.notes.join(' · ')}
            </div>
          </div>
          <div>
            <div className="text-[#7C869B]">Movable-Do Solfa</div>
            <div className="font-mono text-[#38BDF8] font-medium mt-0.5">
              {chord.solfa.noteSolfas.join(' - ')}
            </div>
          </div>
        </div>
      ) : (
        <div className="pt-2 border-t border-[#1E2534] text-xs text-[#7C869B]">
          Select any chord on the timeline or record/upload audio to inspect exact keyboard voicings.
        </div>
      )}
    </div>
  );
};
