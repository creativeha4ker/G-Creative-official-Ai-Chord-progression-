import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Music2, Sparkles } from 'lucide-react';
import { GuitarDiagram } from './components/GuitarDiagram';
import { HarmonicTelemetryGrid } from './components/HarmonicTelemetryGrid';
import { LiveRecorderPanel } from './components/LiveRecorderPanel';
import { PianoVisualizer } from './components/PianoVisualizer';
import { ProgressionTable } from './components/ProgressionTable';
import { SavedLibraryPanel } from './components/SavedLibraryPanel';
import { WaveformTimeline } from './components/WaveformTimeline';
import { apiUrl } from './utils/api';
import type {
  AnalysisMode,
  AnalysisResult,
  ChordSegment,
  EngineStatus,
  ModeDefinition,
  SavedRecordingSummary,
} from './types/music';

const FALLBACK_MODES: ModeDefinition[] = [
  {
    id: 'standard',
    label: 'Standard Studio',
    regionOrTradition: 'Universal MIR',
    description: 'Balanced Western, jazz, pop, and acoustic harmonic priors.',
  },
  {
    id: 'african_gospel',
    label: 'African Gospel',
    regionOrTradition: 'Pan-African Worship',
    description: 'Prioritizes IV/V gospel dominants, passing dim7 chords, 9ths, 11ths, 13ths, and slash inversions.',
  },
  {
    id: 'hausa_gospel',
    label: 'Hausa Gospel',
    regionOrTradition: 'Northern Nigerian Worship',
    description: 'Tuned for pentatonic-inflected melodies over I–IV–V, vi–IV–I–V, and sus4/add9 choral cadences.',
  },
  {
    id: 'makossa',
    label: 'Makossa',
    regionOrTradition: 'Cameroonian Groove',
    description: 'Tracks syncopated bass ostinatos, dominant 7th/9th horn stabs, and upbeat I–IV–V–IV cycles.',
  },
  {
    id: 'afro_gospel',
    label: 'Afro Gospel',
    regionOrTradition: 'Contemporary Afro-Praise',
    description: 'Handles Afrobeats-influenced 7th/9th/m11 voicings, 6/8 or 4/4 syncopation, and bVII substitutions.',
  },
  {
    id: 'ethiopian_gospel',
    label: 'Ethiopian Gospel',
    regionOrTradition: 'Tizita / Ambassel / Bati',
    description: 'Accounts for Ethiopian pentatonic modal phrasing, minor-6th/add9 drone harmonies, and 6/8 compound pulses.',
  },
  {
    id: 'highlife',
    label: 'Highlife',
    regionOrTradition: 'West African Guitar & Brass',
    description: 'Emphasizes two-guitar I–IV–I–V / I–ii–V–I progressions, 6th chords, and melodic bass counterpoint.',
  },
  {
    id: 'worship',
    label: 'Worship Music',
    regionOrTradition: 'Contemporary Praise',
    description: 'Detects ambient pad add9/sus4 swells, 1st-inversion bass lines (I/3), and key-change lifts.',
  },
  {
    id: 'choir',
    label: 'Choir Harmonies',
    regionOrTradition: 'SATB Vocal Ensemble',
    description: 'Captures close vocal triads, extended 7th/9th/11th choral clusters, and voice-led bass inversions.',
  },
];


type HarmonyInsights = {
  harmonicSummary: string;
  styleAnalysis: string;
  voicingSuggestions: string[];
  choirAndBassNotes: string;
  substitutionIdeas: string[];
};

export default function App() {
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [modes, setModes] = useState<ModeDefinition[]>(FALLBACK_MODES);
  const [selectedMode, setSelectedMode] = useState<AnalysisMode>('african_gospel');
  const [recordings, setRecordings] = useState<SavedRecordingSummary[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [harmonyInsights, setHarmonyInsights] = useState<HarmonyInsights | null>(null);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);

  // Audio playback & timeline state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedChordId, setSelectedChordId] = useState<string | null>(null);
  const [loopSegment, setLoopSegment] = useState<ChordSegment | null>(null);

  const fetchInitialData = async () => {
    try {
      const [statusResp, modesResp, recResp] = await Promise.all([
        fetch(apiUrl('/api/engine-status')),
        fetch(apiUrl('/api/modes')),
        fetch(apiUrl('/api/recordings')),
      ]);
      if (statusResp.ok) setEngineStatus(await statusResp.json());
      if (modesResp.ok) setModes(await modesResp.json());
      if (recResp.ok) {
        const list: SavedRecordingSummary[] = await recResp.json();
        setRecordings(list);
      }
    } catch {
      setErrorBanner('Unable to reach the audio analysis backend server.');
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  const refreshRecordings = async () => {
    try {
      const resp = await fetch(apiUrl('/api/recordings'));
      if (resp.ok) setRecordings(await resp.json());
    } catch {
      // ignore
    }
  };

  const applyLoadedAnalysis = (result: AnalysisResult) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setLoopSegment(null);
    setAnalysis(result);
    setHarmonyInsights(null);
    const firstValid = result.chords.find((c) => c.chordName !== 'N.C.') ?? result.chords[0] ?? null;
    setSelectedChordId(firstValid?.id ?? null);
  };

  const handleAnalyzeAudioBlob = async (
    blob: Blob,
    fileName: string,
    sourceType: 'microphone' | 'upload',
    title?: string
  ) => {
    setIsAnalyzing(true);
    setErrorBanner(null);
    try {
      const formData = new FormData();
      formData.append('audio', blob, fileName);
      formData.append('mode', selectedMode);
      formData.append('sourceType', sourceType);
      if (title) formData.append('title', title);

      const resp = await fetch(apiUrl('/api/analyze'), {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Audio analysis failed.');
      }
      applyLoadedAnalysis(data as AnalysisResult);
      await refreshRecordings();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to analyze audio.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleLoadRecording = async (id: string) => {
    setIsAnalyzing(true);
    setErrorBanner(null);
    try {
      const resp = await fetch(apiUrl(`/api/recordings/${id}`));
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not load saved recording.');
      applyLoadedAnalysis(data as AnalysisResult);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not load recording.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReanalyzeRecording = async (id: string, mode: AnalysisMode) => {
    setIsAnalyzing(true);
    setErrorBanner(null);
    setSelectedMode(mode);
    try {
      const resp = await fetch(apiUrl(`/api/recordings/${id}/reanalyze`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Re-analysis failed.');
      applyLoadedAnalysis(data as AnalysisResult);
      await refreshRecordings();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Re-analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRenameRecording = async (id: string, title: string) => {
    try {
      const resp = await fetch(apiUrl(`/api/recordings/${id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      if (resp.ok) await refreshRecordings();
    } catch {
      // ignore
    }
  };

  const handleDeleteRecording = async (id: string) => {
    try {
      const resp = await fetch(apiUrl(`/api/recordings/${id}`), { method: 'DELETE' });
      if (resp.ok) {
        if (analysis?.recordingId === id) {
          if (audioRef.current) audioRef.current.pause();
          setIsPlaying(false);
          setAnalysis(null);
          setSelectedChordId(null);
        }
        await refreshRecordings();
      }
    } catch {
      // ignore
    }
  };


  const handleGenerateHarmonyInsights = async () => {
    if (!analysis) return;
    setIsGeneratingInsights(true);
    setErrorBanner(null);
    try {
      const resp = await fetch(apiUrl('/api/harmony-insights'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recordingId: analysis.recordingId }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Gemini harmony insights could not be generated.');
      setHarmonyInsights(data as HarmonyInsights);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Gemini harmony insights could not be generated.');
    } finally {
      setIsGeneratingInsights(false);
    }
  };

  // Sync audio playback time & loop section behavior
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let rafId: number | null = null;
    const tick = () => {
      if (!audio.paused) {
        const t = audio.currentTime;
        if (loopSegment && t >= loopSegment.endTime) {
          audio.currentTime = loopSegment.startTime;
          setCurrentTime(loopSegment.startTime);
        } else {
          setCurrentTime(t);
        }
        rafId = requestAnimationFrame(tick);
      }
    };

    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, loopSegment]);

  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !analysis) return;
    if (audio.paused) {
      setLoopSegment(null);
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handleSeek = (time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    setLoopSegment(null);
    audio.currentTime = time;
    setCurrentTime(time);
  };

  const handleReplayChordSection = (chord: ChordSegment) => {
    const audio = audioRef.current;
    if (!audio) return;
    setSelectedChordId(chord.id);
    if (loopSegment?.id === chord.id && isPlaying) {
      setLoopSegment(null);
      audio.pause();
      setIsPlaying(false);
      return;
    }
    setLoopSegment(chord);
    audio.currentTime = chord.startTime;
    setCurrentTime(chord.startTime);
    audio.play().then(() => setIsPlaying(true)).catch(() => {});
  };

  const handleSelectChord = (chord: ChordSegment) => {
    setSelectedChordId(chord.id);
    setLoopSegment(null);
    if (audioRef.current) {
      audioRef.current.currentTime = chord.startTime;
      setCurrentTime(chord.startTime);
    }
  };

  // Active chord: follows playhead when playing, or manually selected chord when paused
  const activeChord: ChordSegment | null = useMemo(() => {
    if (!analysis || analysis.chords.length === 0) return null;
    if (isPlaying) {
      const match = analysis.chords.find(
        (c) => currentTime >= c.startTime && currentTime < c.endTime
      );
      if (match) return match;
    }
    if (selectedChordId) {
      const sel = analysis.chords.find((c) => c.id === selectedChordId);
      if (sel) return sel;
    }
    return analysis.chords[0] ?? null;
  }, [analysis, isPlaying, currentTime, selectedChordId]);

  return (
    <div className="min-h-screen bg-[#090B10] text-[#F4F5F7] flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#090B10]/95 backdrop-blur-sm border-b border-[#1E2534]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#F4F5F7] whitespace-nowrap shrink-0"
          >
            G-Creative Official
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#9AA3B5]">
            <a href="#capture" className="hover:text-[#F4F5F7] transition-colors whitespace-nowrap shrink-0">
              Capture
            </a>
            <a href="#timeline" className="hover:text-[#F4F5F7] transition-colors whitespace-nowrap shrink-0">
              Timeline
            </a>
            <a href="#instruments" className="hover:text-[#F4F5F7] transition-colors whitespace-nowrap shrink-0">
              Instruments
            </a>
            <a href="#library" className="hover:text-[#F4F5F7] transition-colors whitespace-nowrap shrink-0">
              Library
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {analysis ? (
              <a
                href={apiUrl(`/api/recordings/${analysis.recordingId}/midi`)}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#E5A93C] text-[#090B10] text-xs font-semibold hover:bg-[#EEB955] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export MIDI</span>
              </a>
            ) : (
              <a
                href="#capture"
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-[#F4F5F7] text-xs font-semibold hover:border-[#E5A93C] transition-colors whitespace-nowrap shrink-0"
              >
                <Music2 className="w-3.5 h-3.5 text-[#E5A93C]" />
                <span>Analyze Audio</span>
              </a>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Hero Intro */}
        <section id="capture" className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F5F7]">
                AI Chord Detector & Harmonic Workstation
              </h1>
              <p className="text-sm text-[#9AA3B5] mt-1 max-w-2xl">
                Signal-accurate key detection, extended & Gospel chord recognition, movable-Do solfa, beat tracking, and multi-track MIDI export from real audio.
              </p>
            </div>
            {engineStatus && (
              <div className="text-xs font-mono text-[#7C869B] flex flex-wrap items-center gap-2">
                <span>{engineStatus.dspReady ? 'DSP Engine Ready' : 'DSP Unavailable'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {engineStatus.pythonLibrosaAvailable
                    ? 'Python librosa active'
                    : 'FFmpeg + STFT/CQT/HPSS active'}
                </span>
              </div>
            )}
          </div>

          <LiveRecorderPanel
            modes={modes}
            selectedMode={selectedMode}
            onModeChange={setSelectedMode}
            isAnalyzing={isAnalyzing}
            onAnalyzeAudioBlob={handleAnalyzeAudioBlob}
            errorBanner={errorBanner}
            onClearError={() => setErrorBanner(null)}
          />
        </section>

        {/* Loading Overlay Banner while DSP runs */}
        {isAnalyzing && (
          <div className="bg-[#11151E] border border-[#E5A93C]/50 rounded-xl p-5 flex items-center gap-4">
            <Loader2 className="w-6 h-6 text-[#E5A93C] animate-spin shrink-0" />
            <div>
              <div className="font-display font-semibold text-base text-[#F4F5F7]">
                Analyzing Audio Waveform (STFT · Constant-Q · HPSS · Viterbi Chords)…
              </div>
              <p className="text-xs text-[#9AA3B5] mt-0.5">
                Extracting harmonic chroma, bass frequencies, percussive beat onsets, musical key, and movable-Do solfa.
              </p>
            </div>
          </div>
        )}

        {/* Hidden Audio Player bound to current real server audio stream */}
        {analysis && (
          <audio
            ref={audioRef}
            src={apiUrl(analysis.audioUrl)}
            onEnded={() => {
              setIsPlaying(false);
              setLoopSegment(null);
            }}
            onTimeUpdate={(e) => {
              if (!isPlaying) setCurrentTime(e.currentTarget.currentTime);
            }}
            className="hidden"
          />
        )}

        {/* Analysis Results Workspace (Only shown when real audio has been analyzed) */}
        {analysis ? (
          <div className="space-y-6">
            <HarmonicTelemetryGrid analysis={analysis} activeChord={activeChord} />

            <section className="bg-[#11151E] border border-[#2D364B] rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#F4F5F7] flex items-center gap-2"><Sparkles className="w-4 h-4 text-[#E5A93C]" /> Gemini Gospel & Harmony Insights</h2>
                  <p className="text-xs text-[#9AA3B5] mt-1">AI suggestions based on the chords detected from your recording.</p>
                </div>
                <button type="button" onClick={handleGenerateHarmonyInsights} disabled={isGeneratingInsights} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#E5A93C] text-[#090B10] text-sm font-semibold disabled:opacity-50">
                  {isGeneratingInsights ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {isGeneratingInsights ? 'Generating…' : harmonyInsights ? 'Regenerate Insights' : 'Generate AI Insights'}
                </button>
              </div>
              {harmonyInsights && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-sm">
                  <div className="space-y-1"><h3 className="text-[#E5A93C] font-semibold">Harmonic Summary</h3><p className="text-[#D5D9E2] whitespace-pre-wrap">{harmonyInsights.harmonicSummary}</p></div>
                  <div className="space-y-1"><h3 className="text-[#E5A93C] font-semibold">Style Analysis</h3><p className="text-[#D5D9E2] whitespace-pre-wrap">{harmonyInsights.styleAnalysis}</p></div>
                  <div className="space-y-1"><h3 className="text-[#E5A93C] font-semibold">Piano & Guitar Voicings</h3><ul className="list-disc pl-5 text-[#D5D9E2] space-y-1">{harmonyInsights.voicingSuggestions.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                  <div className="space-y-1"><h3 className="text-[#E5A93C] font-semibold">Choir & Bass Notes</h3><p className="text-[#D5D9E2] whitespace-pre-wrap">{harmonyInsights.choirAndBassNotes}</p></div>
                  <div className="space-y-1 lg:col-span-2"><h3 className="text-[#E5A93C] font-semibold">Chord Substitution Ideas</h3><ul className="list-disc pl-5 text-[#D5D9E2] space-y-1">{harmonyInsights.substitutionIdeas.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                </div>
              )}
            </section>


            <WaveformTimeline
              analysis={analysis}
              currentTime={currentTime}
              isPlaying={isPlaying}
              loopSegmentId={loopSegment?.id ?? null}
              selectedChordId={activeChord?.id ?? null}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onReplayChordSection={handleReplayChordSection}
              onSelectChord={handleSelectChord}
            />

            {/* Dual Instrument Visualization Stage */}
            <section id="instruments" className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-8 flex flex-col">
                <PianoVisualizer chord={activeChord} />
              </div>
              <div className="lg:col-span-4 flex flex-col">
                <GuitarDiagram chord={activeChord} />
              </div>
            </section>

            <ProgressionTable
              analysis={analysis}
              currentTime={currentTime}
              selectedChordId={activeChord?.id ?? null}
              onReplayChordSection={handleReplayChordSection}
              onSelectChord={handleSelectChord}
            />
          </div>
        ) : (
          !isAnalyzing && (
            <section className="bg-[#11151E] border border-[#222938] rounded-xl p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-[#1A202E] border border-[#2D364B] flex items-center justify-center mx-auto">
                <Music2 className="w-6 h-6 text-[#E5A93C]" />
              </div>
              <h2 className="font-display text-xl font-semibold text-[#F4F5F7]">
                Ready for Real Audio Analysis
              </h2>
              <p className="text-sm text-[#9AA3B5] max-w-xl mx-auto">
                Start a live microphone recording or upload any MP3, WAV, M4A, AAC, or FLAC track above. Every key, chord timestamp, bass note, BPM, solfa degree, and MIDI track is calculated directly from your audio waveform.
              </p>
            </section>
          )
        )}

        <SavedLibraryPanel
          recordings={recordings}
          activeRecordingId={analysis?.recordingId ?? null}
          modes={modes}
          isBusy={isAnalyzing}
          onLoadRecording={handleLoadRecording}
          onReanalyzeRecording={handleReanalyzeRecording}
          onRenameRecording={handleRenameRecording}
          onDeleteRecording={handleDeleteRecording}
        />
      </main>

      <footer className="border-t border-[#1E2534] py-4 px-4 sm:px-6 text-xs text-[#616B80]">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>G-Creative Official AI Chord Detector</span>
          <span>Real Audio Signal Processing · Movable-Do Solfa · Standard MIDI Format 1</span>
        </div>
      </footer>
    </div>
  );
}
