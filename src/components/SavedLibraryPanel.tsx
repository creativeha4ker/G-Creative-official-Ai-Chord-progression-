import React, { useState } from 'react';
import { Trash2, FolderOpen, Download, RefreshCw, Edit3, Check, X } from 'lucide-react';
import type { AnalysisMode, ModeDefinition, SavedRecordingSummary } from '../types/music';
import { formatDateShort, formatTime } from '../utils/formatters';

interface SavedLibraryPanelProps {
  recordings: SavedRecordingSummary[];
  activeRecordingId: string | null;
  modes: ModeDefinition[];
  isBusy: boolean;
  onLoadRecording: (id: string) => void;
  onReanalyzeRecording: (id: string, mode: AnalysisMode) => void;
  onRenameRecording: (id: string, title: string) => void;
  onDeleteRecording: (id: string) => void;
}

export const SavedLibraryPanel: React.FC<SavedLibraryPanelProps> = ({
  recordings,
  activeRecordingId,
  modes,
  isBusy,
  onLoadRecording,
  onReanalyzeRecording,
  onRenameRecording,
  onDeleteRecording,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const beginEdit = (rec: SavedRecordingSummary) => {
    setEditingId(rec.id);
    setDraftTitle(rec.title);
  };

  const commitEdit = (id: string) => {
    if (draftTitle.trim()) {
      onRenameRecording(id, draftTitle.trim());
    }
    setEditingId(null);
  };

  return (
    <section id="library" className="bg-[#11151E] border border-[#222938] rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#F4F5F7]">
            Saved Recordings & Analysis Library
          </h3>
          <p className="text-xs text-[#9AA3B5] mt-0.5">
            Stored audio sessions on server filesystem with instant playback, mode re-analysis, and MIDI export
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-[#7C869B]">
          {recordings.length} {recordings.length === 1 ? 'session' : 'sessions'}
        </span>
      </div>

      {recordings.length === 0 ? (
        <div className="bg-[#0D1017] border border-[#1E2534] rounded-lg p-6 text-center text-xs text-[#7C869B]">
          No recordings saved yet. Record from your microphone or upload an audio file above to analyze and store your first session.
        </div>
      ) : (
        <div className="divide-y divide-[#1E2534] border border-[#1E2534] rounded-lg overflow-hidden">
          {recordings.map((rec) => {
            const isActive = rec.id === activeRecordingId;
            const modeLabel = modes.find((m) => m.id === rec.mode)?.label ?? rec.mode;
            return (
              <div
                key={rec.id}
                className={`p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                  isActive ? 'bg-[#E5A93C]/10' : 'bg-[#0D1017] hover:bg-[#131823]'
                }`}
              >
                <div className="space-y-1 min-w-0 flex-1">
                  {editingId === rec.id ? (
                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit(rec.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        className="flex-1 bg-[#11151E] border border-[#E5A93C] rounded px-2.5 py-1 text-sm text-[#F4F5F7] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => commitEdit(rec.id)}
                        className="p-1.5 rounded bg-[#1A202E] text-[#34D399] cursor-pointer"
                        aria-label="Save title"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded bg-[#1A202E] text-[#9AA3B5] cursor-pointer"
                        aria-label="Cancel rename"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="font-display font-semibold text-sm text-[#F4F5F7] truncate">
                        {rec.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => beginEdit(rec)}
                        className="text-[#616B80] hover:text-[#CBD5E1] transition-colors cursor-pointer"
                        title="Rename recording"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-[#9AA3B5]">
                    <span>{rec.sourceType === 'microphone' ? 'Mic Capture' : 'Uploaded File'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#E5A93C]">{rec.detectedKey}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rec.bpm} BPM</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTime(rec.duration)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rec.chordCount} chords ({rec.overallConfidence}% conf.)</span>
                    <span aria-hidden="true">·</span>
                    <span>{modeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#616B80]">{formatDateShort(rec.createdAt)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLoadRecording(rec.id)}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-xs font-medium text-[#F4F5F7] hover:border-[#E5A93C] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{isActive ? 'Loaded' : 'Open'}</span>
                  </button>

                  <select
                    aria-label={`Re-analyze ${rec.title} with mode`}
                    value={rec.mode}
                    onChange={(e) => onReanalyzeRecording(rec.id, e.target.value as AnalysisMode)}
                    disabled={isBusy}
                    className="bg-[#161B26] border border-[#2A3245] rounded-lg px-2.5 py-2 min-h-[38px] text-xs text-[#CBD5E1] focus:outline-none focus:border-[#E5A93C]"
                  >
                    {modes.map((m) => (
                      <option key={m.id} value={m.id}>
                        Re-analyze: {m.label}
                      </option>
                    ))}
                  </select>

                  <a
                    href={`/api/recordings/${rec.id}/midi`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-xs font-medium text-[#E5A93C] hover:border-[#E5A93C] transition-colors whitespace-nowrap"
                    title="Download MIDI"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>MIDI</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => onDeleteRecording(rec.id)}
                    disabled={isBusy}
                    className="inline-flex items-center justify-center p-2 min-h-[38px] min-w-[38px] rounded-lg bg-[#161B26] border border-[#2A3245] text-[#9AA3B5] hover:text-[#EF4444] hover:border-[#EF4444]/40 transition-colors disabled:opacity-50 cursor-pointer"
                    title="Delete recording"
                    aria-label="Delete recording"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
