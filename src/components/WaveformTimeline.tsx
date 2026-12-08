import React, { useEffect, useRef } from 'react';
import { Play, Pause, Repeat, AlertTriangle } from 'lucide-react';
import type { AnalysisResult, ChordSegment } from '../types/music';
import { formatTime } from '../utils/formatters';

interface WaveformTimelineProps {
  analysis: AnalysisResult;
  currentTime: number;
  isPlaying: boolean;
  loopSegmentId: string | null;
  selectedChordId: string | null;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onReplayChordSection: (chord: ChordSegment) => void;
  onSelectChord: (chord: ChordSegment) => void;
}

export const WaveformTimeline: React.FC<WaveformTimelineProps> = ({
  analysis,
  currentTime,
  isPlaying,
  loopSegmentId,
  selectedChordId,
  onTogglePlay,
  onSeek,
  onReplayChordSection,
  onSelectChord,
}) => {
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const { waveform, chords, rhythm, duration } = analysis;

  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0D1017';
    ctx.fillRect(0, 0, w, h);

    // Beat grid lines
    if (duration > 0 && rhythm.beats.length > 0) {
      for (const b of rhythm.beats) {
        const bx = (b.time / duration) * w;
        ctx.strokeStyle = b.isDownbeat ? 'rgba(229, 169, 60, 0.28)' : 'rgba(148, 163, 184, 0.1)';
        ctx.lineWidth = b.isDownbeat ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx, h);
        ctx.stroke();

        if (b.isDownbeat && b.bar % 2 === 1) {
          ctx.fillStyle = 'rgba(154, 163, 181, 0.65)';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillText(`B${b.bar}`, bx + 3, 11);
        }
      }
    }

    // Center axis
    ctx.strokeStyle = '#1E2534';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Waveform amplitude bars
    const peaks = waveform.peaks;
    if (peaks.length > 0) {
      const barW = w / peaks.length;
      const playPct = duration > 0 ? currentTime / duration : 0;

      for (let i = 0; i < peaks.length; i++) {
        const x = i * barW;
        const pct = i / peaks.length;
        const amp = Math.max(0.03, peaks[i]) * (h * 0.42);
        ctx.fillStyle = pct <= playPct ? '#E5A93C' : '#3C4861';
        ctx.fillRect(x, h / 2 - amp, Math.max(1.5, barW - 1), amp * 2);
      }
    }

    // Playhead
    if (duration > 0) {
      const px = (currentTime / duration) * w;
      ctx.strokeStyle = '#F4F5F7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }
  }, [waveform, rhythm.beats, duration, currentTime]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = waveCanvasRef.current;
    if (!canvas || duration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(pct * duration);
  };

  return (
    <section id="timeline" className="bg-[#11151E] border border-[#222938] rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[42px] rounded-lg bg-[#E5A93C] text-[#090B10] font-semibold text-sm hover:bg-[#EEB955] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{isPlaying ? 'Pause' : 'Play Audio'}</span>
          </button>

          <div className="font-mono text-sm tabular-nums text-[#F4F5F7]">
            {formatTime(currentTime, true)} <span className="text-[#616B80]">/</span>{' '}
            <span className="text-[#9AA3B5]">{formatTime(duration, true)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[#9AA3B5] font-mono tabular-nums">
          <span>{rhythm.beats.length} beats tracked</span>
          <span aria-hidden="true">·</span>
          <span>{rhythm.onsetsCount} percussive onsets</span>
          <span aria-hidden="true">·</span>
          <span>Click chord block to replay section</span>
        </div>
      </div>

      {/* Waveform Canvas */}
      <div className="bg-[#0D1017] border border-[#1E2534] rounded-lg overflow-hidden">
        <canvas
          ref={waveCanvasRef}
          width={1100}
          height={120}
          onClick={handleCanvasClick}
          className="w-full h-[104px] sm:h-[120px] block cursor-crosshair"
        />
      </div>

      {/* Synchronized Chord Timeline Blocks */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-[#9AA3B5]">
          <span>Synchronized Chord & Beat Timeline</span>
          {loopSegmentId && (
            <span className="text-[#E5A93C] font-mono inline-flex items-center gap-1">
              <Repeat className="w-3 h-3" /> Looping selected chord section
            </span>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-2">
          {chords.map((seg) => {
            const isActive = currentTime >= seg.startTime && currentTime < seg.endTime;
            const isSelected = selectedChordId === seg.id;
            const isLooping = loopSegmentId === seg.id;
            const widthPx = Math.max(88, Math.round(seg.duration * 42));

            return (
              <div
                key={seg.id}
                style={{ minWidth: `${widthPx}px` }}
                onClick={() => onSelectChord(seg)}
                className={`group rounded-lg border p-2.5 flex flex-col justify-between gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-[#E5A93C]/18 border-[#E5A93C]'
                    : isSelected
                    ? 'bg-[#1A202E] border-[#64748B]'
                    : seg.uncertain
                    ? 'bg-[#161922] border-dashed border-[#D97706]/60 hover:border-[#D97706]'
                    : 'bg-[#0D1017] border-[#1E2534] hover:border-[#364159]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-mono tabular-nums text-[#7C869B]">
                    {formatTime(seg.startTime)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReplayChordSection(seg);
                    }}
                    title="Replay this chord section"
                    className={`p-1 rounded hover:bg-[#232A3C] transition-colors cursor-pointer ${
                      isLooping ? 'text-[#E5A93C]' : 'text-[#7C869B] hover:text-[#F4F5F7]'
                    }`}
                  >
                    <Repeat className="w-3 h-3" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-base text-[#F4F5F7] truncate">
                    {seg.chordName === 'N.C.' ? 'N.C.' : seg.displayChord}
                  </span>
                  {seg.uncertain && (
                    <AlertTriangle
                      className="w-3.5 h-3.5 text-[#F59E0B] shrink-0"
                      aria-label="Uncertain detection"
                    />
                  )}
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#9AA3B5]">
                  <span>{seg.solfa.rootSolfa}</span>
                  <span
                    className={
                      seg.uncertain
                        ? 'text-[#F59E0B]'
                        : seg.confidence >= 75
                        ? 'text-[#34D399]'
                        : 'text-[#9AA3B5]'
                    }
                  >
                    {seg.chordName === 'N.C.' ? 'Silence' : `${seg.confidence}%`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
