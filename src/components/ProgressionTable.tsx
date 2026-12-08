import React, { useMemo, useState } from 'react';
import { Play, AlertTriangle, Download, Sparkles, Loader2 } from 'lucide-react';
import type { AnalysisResult, ChordSegment } from '../types/music';
import { formatTime } from '../utils/formatters';

interface ProgressionTableProps {
  analysis: AnalysisResult;
  currentTime: number;
  selectedChordId: string | null;
  onReplayChordSection: (chord: ChordSegment) => void;
  onSelectChord: (chord: ChordSegment) => void;
}

type FilterKind = 'all' | 'uncertain' | 'gospel';

export const ProgressionTable: React.FC<ProgressionTableProps> = ({
  analysis,
  currentTime,
  selectedChordId,
  onReplayChordSection,
  onSelectChord,
}) => {
  const [filter, setFilter] = useState<FilterKind>('all');
  const [aiInsights, setAiInsights] = useState<{
    harmonicSummary: string;
    styleAnalysis: string;
    voicingSuggestions: string[];
    choirAndBassNotes: string;
    substitutionIdeas: string[];
  } | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const filteredChords = useMemo(() => {
    if (filter === 'uncertain') return analysis.chords.filter((c) => c.uncertain);
    if (filter === 'gospel') return analysis.chords.filter((c) => Boolean(c.gospelTag) || c.isSlashChord);
    return analysis.chords;
  }, [analysis.chords, filter]);

  const handleFetchInsights = async () => {
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const resp = await fetch('/api/harmony-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recordingId: analysis.recordingId }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Unable to generate arrangement notes.');
      }
      setAiInsights(data);
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : 'Failed to fetch AI harmonic insights.');
    } finally {
      setInsightsLoading(false);
    }
  };

  const handleDownloadChordSheet = () => {
    const lines = [
      `G-CREATIVE OFFICIAL AI CHORD DETECTOR — ANALYSIS REPORT`,
      `Title / File: ${analysis.fileName}`,
      `Mode: ${analysis.mode}`,
      `Detected Key: ${analysis.key.displayName} (Relative: ${analysis.key.relativeKey}, Confidence: ${analysis.key.confidence}%)`,
      `Key Signature: ${analysis.key.sharpsOrFlats}`,
      `BPM: ${analysis.rhythm.bpm} BPM (${analysis.rhythm.timeSignature} — ${analysis.rhythm.rhythmPattern})`,
      ``,
      `TIMESTAMPED CHORD PROGRESSION & MOVABLE-DO SOLFA:`,
      ...analysis.chords.map(
        (c) =>
          `${formatTime(c.startTime)} - ${formatTime(c.endTime)} | ${c.displayChord.padEnd(10)} | Bass: ${c.bassNote.padEnd(3)} | Solfa: ${c.solfa.rootSolfa.padEnd(4)} (${c.solfa.romanNumeral}) | Conf: ${c.confidence}%${c.uncertain ? ' [UNCERTAIN]' : ''}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analysis.fileName.replace(/\.[^.]+$/, '')}_chord_sheet.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="bg-[#11151E] border border-[#222938] rounded-xl p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#F4F5F7]">
            Exact Timestamped Progression & Solfa Ledger
          </h3>
          <p className="text-xs text-[#9AA3B5] mt-0.5">
            {analysis.chords.length} segments detected · {analysis.key.mode === 'Major' ? 'Do-based Major' : 'La-based Minor'} movable-Do solfa
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented filter tabs */}
          <div className="inline-flex items-center gap-1 p-1 bg-[#0D1017] border border-[#222938] rounded-lg">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'all' ? 'bg-[#1D2434] text-[#F4F5F7]' : 'text-[#7C869B] hover:text-[#F4F5F7]'
              }`}
            >
              All ({analysis.chords.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('gospel')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'gospel' ? 'bg-[#1D2434] text-[#F4F5F7]' : 'text-[#7C869B] hover:text-[#F4F5F7]'
              }`}
            >
              Slash / Gospel
            </button>
            <button
              type="button"
              onClick={() => setFilter('uncertain')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'uncertain' ? 'bg-[#1D2434] text-[#F59E0B]' : 'text-[#7C869B] hover:text-[#F4F5F7]'
              }`}
            >
              Uncertain ({analysis.chords.filter((c) => c.uncertain).length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadChordSheet}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-xs font-medium text-[#F4F5F7] hover:border-[#475569] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Chord Sheet (.txt)</span>
          </button>

          <a
            href={`/api/recordings/${analysis.recordingId}/midi`}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[#E5A93C] text-[#090B10] text-xs font-semibold hover:bg-[#EEB955] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export MIDI (.mid)</span>
          </a>
        </div>
      </div>

      {/* Progression Table */}
      <div className="overflow-x-auto border border-[#1E2534] rounded-lg">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="bg-[#0D1017] border-b border-[#1E2534] text-[11px] font-mono text-[#7C869B]">
              <th className="py-2.5 px-3 font-medium">Timestamp</th>
              <th className="py-2.5 px-3 font-medium">Chord</th>
              <th className="py-2.5 px-3 font-medium">Bass / Inversion</th>
              <th className="py-2.5 px-3 font-medium">Movable-Do Solfa</th>
              <th className="py-2.5 px-3 font-medium">Roman / Role</th>
              <th className="py-2.5 px-3 font-medium text-right">Confidence</th>
              <th className="py-2.5 px-3 font-medium text-right">Section</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A202E] text-sm">
            {filteredChords.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-xs text-[#7C869B]">
                  No chords match the selected filter.
                </td>
              </tr>
            ) : (
              filteredChords.map((seg) => {
                const isActive = currentTime >= seg.startTime && currentTime < seg.endTime;
                const isSelected = selectedChordId === seg.id;
                return (
                  <tr
                    key={seg.id}
                    onClick={() => onSelectChord(seg)}
                    className={`transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#E5A93C]/12'
                        : isSelected
                        ? 'bg-[#19202F]'
                        : 'hover:bg-[#151A26]'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-[#9AA3B5] whitespace-nowrap">
                      {formatTime(seg.startTime)} – {formatTime(seg.endTime)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-semibold text-[#F4F5F7]">
                          {seg.displayChord}
                        </span>
                        {seg.gospelTag && (
                          <span className="text-[11px] text-[#E5A93C] font-medium">
                            {seg.gospelTag}
                          </span>
                        )}
                      </div>
                      {seg.uncertain && seg.uncertaintyReason && (
                        <div className="text-[11px] text-[#F59E0B] mt-0.5 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{seg.uncertaintyReason}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-[#CBD5E1]">
                      {seg.bassNote} · {seg.inversion}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-[#38BDF8]">
                      <span className="font-semibold">{seg.solfa.rootSolfa}</span>{' '}
                      <span className="text-[#7C869B]">({seg.solfa.noteSolfas.join(' ')})</span>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[#9AA3B5]">
                      <span className="font-mono text-[#F4F5F7] mr-1.5">{seg.solfa.romanNumeral}</span>
                      <span className="text-[#7C869B]">{seg.solfa.harmonicRole}</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right whitespace-nowrap">
                      {seg.chordName === 'N.C.' ? (
                        <span className="text-[#7C869B]">N.C.</span>
                      ) : seg.uncertain ? (
                        <span className="text-[#F59E0B] font-semibold">Uncertain ({seg.confidence}%)</span>
                      ) : (
                        <span className={seg.confidence >= 75 ? 'text-[#34D399]' : 'text-[#E5A93C]'}>
                          {seg.confidence}%
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReplayChordSection(seg);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1A202E] border border-[#2D364B] text-xs text-[#F4F5F7] hover:border-[#E5A93C] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Replay</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Optional AI Arrangement Commentary grounded in the real DSP output */}
      <div className="pt-3 border-t border-[#1E2534] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-[#F4F5F7]">
              AI Arrangement, Choir & Gospel Substitution Notes
            </h4>
            <p className="text-xs text-[#7C869B]">
              Interprets the DSP-detected chords above for piano voicings, choir parts, and bass lines
            </p>
          </div>
          <button
            type="button"
            onClick={handleFetchInsights}
            disabled={insightsLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-xs font-medium text-[#F4F5F7] hover:border-[#E5A93C] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {insightsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5A93C]" /> : <Sparkles className="w-3.5 h-3.5 text-[#E5A93C]" />}
            <span>{insightsLoading ? 'Interpreting Harmony…' : 'Generate Voicing & Choir Notes'}</span>
          </button>
        </div>

        {insightsError && (
          <div className="text-xs text-[#FCA5A5] bg-[#DC2626]/10 border border-[#DC2626]/30 rounded-lg px-3 py-2">
            {insightsError}
          </div>
        )}

        {aiInsights && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#0D1017] border border-[#1E2534] rounded-lg p-4 text-xs leading-relaxed">
            <div className="space-y-2">
              <div className="font-semibold text-[#E5A93C]">Harmonic Structure</div>
              <p className="text-[#CBD5E1]">{aiInsights.harmonicSummary}</p>
              <div className="font-semibold text-[#E5A93C] pt-1">Tradition & Style Context</div>
              <p className="text-[#CBD5E1]">{aiInsights.styleAnalysis}</p>
              <div className="font-semibold text-[#E5A93C] pt-1">Choir SATB & Bass Movement</div>
              <p className="text-[#CBD5E1]">{aiInsights.choirAndBassNotes}</p>
            </div>
            <div className="space-y-2">
              <div className="font-semibold text-[#E5A93C]">Recommended Voicings</div>
              <ul className="list-disc pl-4 space-y-1 text-[#CBD5E1]">
                {aiInsights.voicingSuggestions.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
              <div className="font-semibold text-[#E5A93C] pt-1">Gospel & Substitution Options</div>
              <ul className="list-disc pl-4 space-y-1 text-[#CBD5E1]">
                {aiInsights.substitutionIdeas.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
