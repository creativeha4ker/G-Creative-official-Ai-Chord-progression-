import React, { useMemo } from 'react';
import type { ChordSegment } from '../types/music';
import { solveGuitarVoicing } from '../utils/guitarChords';

interface GuitarDiagramProps {
  chord: ChordSegment | null;
}

const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];

export const GuitarDiagram: React.FC<GuitarDiagramProps> = ({ chord }) => {
  const voicing = useMemo(() => {
    if (!chord || chord.chordName === 'N.C.' || chord.notes.length === 0) return null;
    return solveGuitarVoicing(chord.root, chord.bassNote, chord.notes);
  }, [chord]);

  const fretsToShow = 5;
  const width = 220;
  const height = 210;
  const padLeft = 36;
  const padTop = 36;
  const gridWidth = 150;
  const gridHeight = 145;
  const stringGap = gridWidth / 5;
  const fretGap = gridHeight / fretsToShow;

  return (
    <div className="bg-[#11151E] border border-[#222938] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
      <div>
        <div className="text-xs font-medium text-[#9AA3B5]">Guitar Fretboard Voicing</div>
        <div className="flex items-baseline justify-between gap-2 mt-1">
          <h3 className="font-display text-lg font-semibold text-[#F4F5F7]">
            {chord ? chord.displayChord : '—'}
          </h3>
          {voicing && (
            <span className="text-xs font-mono text-[#9AA3B5] tabular-nums">
              {voicing.baseFret === 1 ? 'Open / 1st Pos' : `Fret ${voicing.baseFret}`}
            </span>
          )}
        </div>
      </div>

      {voicing ? (
        <div className="flex flex-col items-center justify-center">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full max-w-[230px] h-auto"
            role="img"
            aria-label={`Guitar chord diagram for ${chord?.displayChord}`}
          >
            {/* Nut or Base Fret Indicator */}
            {voicing.baseFret === 1 ? (
              <rect
                x={padLeft - 1}
                y={padTop - 3}
                width={gridWidth + 2}
                height={5}
                fill="#F4F5F7"
                rx={1}
              />
            ) : (
              <text
                x={padLeft - 14}
                y={padTop + fretGap * 0.65}
                fill="#E5A93C"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
                textAnchor="end"
              >
                {voicing.baseFret}fr
              </text>
            )}

            {/* Fret Horizontal Lines */}
            {Array.from({ length: fretsToShow + 1 }).map((_, fIdx) => (
              <line
                key={`fret-${fIdx}`}
                x1={padLeft}
                y1={padTop + fIdx * fretGap}
                x2={padLeft + gridWidth}
                y2={padTop + fIdx * fretGap}
                stroke="#2E374D"
                strokeWidth={1.2}
              />
            ))}

            {/* 6 String Vertical Lines */}
            {STRING_NAMES.map((sName, sIdx) => {
              const x = padLeft + sIdx * stringGap;
              return (
                <g key={`str-${sName}`}>
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + gridHeight}
                    stroke="#47536E"
                    strokeWidth={1.6 - sIdx * 0.14}
                  />
                  <text
                    x={x}
                    y={padTop + gridHeight + 18}
                    fill="#7C869B"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {sName}
                  </text>
                </g>
              );
            })}

            {/* Finger Dots, Open Strings (O), Muted Strings (X) */}
            {voicing.frets.map((fret, sIdx) => {
              const x = padLeft + sIdx * stringGap;
              const isRoot = voicing.rootStringIndices.includes(sIdx);
              const isBass = voicing.bassStringIndex === sIdx && chord?.isSlashChord;

              if (fret === null) {
                return (
                  <text
                    key={`mark-${sIdx}`}
                    x={x}
                    y={padTop - 12}
                    fill="#7C869B"
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    ×
                  </text>
                );
              }

              if (fret === 0) {
                return (
                  <circle
                    key={`mark-${sIdx}`}
                    cx={x}
                    cy={padTop - 16}
                    r={5}
                    fill="none"
                    stroke={isBass ? '#38BDF8' : isRoot ? '#E5A93C' : '#9AA3B5'}
                    strokeWidth={2}
                  />
                );
              }

              const relFret = fret - voicing.baseFret + 1;
              if (relFret < 1 || relFret > fretsToShow) return null;
              const cy = padTop + (relFret - 0.5) * fretGap;

              const fill = isBass ? '#38BDF8' : isRoot ? '#E5A93C' : '#F4F5F7';
              const textFill = '#090B10';

              return (
                <g key={`dot-${sIdx}`}>
                  <circle cx={x} cy={cy} r={8.5} fill={fill} />
                  <text
                    x={x}
                    y={cy + 3.5}
                    fill={textFill}
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                    textAnchor="middle"
                  >
                    {isBass ? 'B' : isRoot ? 'R' : fret}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="flex items-center gap-4 text-[11px] font-mono text-[#9AA3B5] mt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E5A93C] inline-block" />
              Root ({chord?.root})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8] inline-block" />
              Bass ({chord?.bassNote})
            </span>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center min-h-[180px] text-xs text-[#7C869B] text-center px-4">
          {chord?.chordName === 'N.C.'
            ? 'No guitar voicing for silent / unpitched segment.'
            : 'Guitar diagram updates automatically for any detected chord.'}
        </div>
      )}
    </div>
  );
};
