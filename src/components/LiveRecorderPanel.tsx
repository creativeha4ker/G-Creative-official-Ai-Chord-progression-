import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Pause,
  Play,
  Square,
  Upload,
  Sparkles,
  Loader2,
  AlertCircle,
  Save,
  RotateCcw,
} from 'lucide-react';
import type { AnalysisMode, ModeDefinition } from '../types/music';
import { formatTime } from '../utils/formatters';

interface LiveRecorderPanelProps {
  modes: ModeDefinition[];
  selectedMode: AnalysisMode;
  onModeChange: (mode: AnalysisMode) => void;
  isAnalyzing: boolean;
  onAnalyzeAudioBlob: (blob: Blob, fileName: string, sourceType: 'microphone' | 'upload', title?: string) => Promise<void>;
  errorBanner: string | null;
  onClearError: () => void;
}

type RecordState = 'idle' | 'recording' | 'paused' | 'recorded';

export const LiveRecorderPanel: React.FC<LiveRecorderPanelProps> = ({
  modes,
  selectedMode,
  onModeChange,
  isAnalyzing,
  onAnalyzeAudioBlob,
  errorBanner,
  onClearError,
}) => {
  const [recordState, setRecordState] = useState<RecordState>('idle');
  const [durationSec, setDurationSec] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordingTitle, setRecordingTitle] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [inputLevel, setInputLevel] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef(0);
  const startStampRef = useRef(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopLiveVisualizer = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const cleanupStream = () => {
    stopLiveVisualizer();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupStream();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, []);

  const drawWaveformFrame = () => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.fftSize;
    const dataArray = new Float32Array(bufferLength);

    const render = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getFloatTimeDomainData(dataArray);

      let rms = 0;
      for (let i = 0; i < bufferLength; i++) rms += dataArray[i] * dataArray[i];
      rms = Math.sqrt(rms / bufferLength);
      setInputLevel(Math.min(100, Math.round(rms * 320)));

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#0D1017';
      ctx.fillRect(0, 0, w, h);

      // Center reference line
      ctx.strokeStyle = '#1E2534';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Live audio waveform
      ctx.strokeStyle = '#E5A93C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const sliceWidth = w / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i];
        const y = h / 2 + v * (h * 0.44);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.stroke();

      rafRef.current = requestAnimationFrame(render);
    };

    rafRef.current = requestAnimationFrame(render);
  };

  const drawIdleCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0D1017';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#1E2534';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height / 2);
    ctx.lineTo(canvas.width, canvas.height / 2);
    ctx.stroke();
  };

  useEffect(() => {
    if (recordState === 'idle') {
      drawIdleCanvas();
    }
  }, [recordState]);

  const startRecording = async () => {
    onClearError();
    setMicError(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    setRecordedBlob(null);
    setIsPlayingPreview(false);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Microphone capture is not supported in this browser context.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      mediaStreamRef.current = stream;

      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      analyserRef.current = analyser;

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ];
      const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const mime = recorder.mimeType || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedUrl(url);
        setRecordState('recorded');
        setInputLevel(0);
        cleanupStream();

        if (autoAnalyze && blob.size > 0) {
          const defaultTitle = recordingTitle.trim() || `Live Session ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
          await onAnalyzeAudioBlob(blob, `live_recording.${ext}`, 'microphone', defaultTitle);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      accumulatedMsRef.current = 0;
      startStampRef.current = performance.now();
      setDurationSec(0);
      setRecordState('recording');

      timerRef.current = window.setInterval(() => {
        const totalMs = accumulatedMsRef.current + (performance.now() - startStampRef.current);
        setDurationSec(totalMs / 1000);
      }, 100);

      drawWaveformFrame();
    } catch (err) {
      cleanupStream();
      setMicError(
        err instanceof Error
          ? `Microphone permission denied or unavailable: ${err.message}`
          : 'Unable to access microphone.'
      );
    }
  };

  const pauseRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'recording') return;
    rec.pause();
    accumulatedMsRef.current += performance.now() - startStampRef.current;
    stopLiveVisualizer();
    setInputLevel(0);
    setRecordState('paused');
  };

  const resumeRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'paused') return;
    rec.resume();
    startStampRef.current = performance.now();
    setRecordState('recording');
    timerRef.current = window.setInterval(() => {
      const totalMs = accumulatedMsRef.current + (performance.now() - startStampRef.current);
      setDurationSec(totalMs / 1000);
    }, 100);
    drawWaveformFrame();
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      accumulatedMsRef.current += performance.now() - startStampRef.current;
      setDurationSec(accumulatedMsRef.current / 1000);
    }
    if (rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const togglePreviewPlayback = () => {
    const el = previewAudioRef.current;
    if (!el || !recordedUrl) return;
    if (el.paused) {
      el.play().then(() => setIsPlayingPreview(true)).catch(() => {});
    } else {
      el.pause();
      setIsPlayingPreview(false);
    }
  };

  const handleManualSaveAndAnalyze = async () => {
    if (!recordedBlob) return;
    const mime = recordedBlob.type || 'audio/webm';
    const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
    const title = recordingTitle.trim() || `Live Recording ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    await onAnalyzeAudioBlob(recordedBlob, `live_recording.${ext}`, 'microphone', title);
  };

  const resetRecorder = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedBlob(null);
    setRecordedUrl(null);
    setDurationSec(0);
    setIsPlayingPreview(false);
    setRecordState('idle');
    setMicError(null);
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onClearError();
    setMicError(null);
    const file = files[0];
    await onAnalyzeAudioBlob(file, file.name, 'upload', file.name.replace(/\.[^.]+$/, ''));
  };

  const activeModeMeta = modes.find((m) => m.id === selectedMode);

  return (
    <section className="bg-[#11151E] border border-[#222938] rounded-xl p-4 sm:p-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Live Microphone Capture Deck */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                Live Microphone & Audio Capture
              </h2>
              <p className="text-xs text-[#9AA3B5] mt-0.5">
                Capture live instruments, choir rehearsals, or room audio via Web Audio API
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#9AA3B5]">
              <span>
                {recordState === 'recording'
                  ? '● Recording'
                  : recordState === 'paused'
                  ? 'Paused'
                  : recordState === 'recorded'
                  ? 'Captured'
                  : 'Standby'}
              </span>
              <span className="text-[#F4F5F7] text-sm font-semibold">{formatTime(durationSec, true)}</span>
            </div>
          </div>

          {/* Live Oscilloscope Canvas */}
          <div className="relative bg-[#0D1017] border border-[#1E2534] rounded-lg overflow-hidden">
            <canvas
              ref={canvasRef}
              width={720}
              height={110}
              className="w-full h-[96px] sm:h-[110px] block"
            />
            <div className="flex items-center justify-between px-3 py-1.5 border-t border-[#1A202E] text-[11px] font-mono tabular-nums text-[#7C869B]">
              <span>Input Signal Meter</span>
              <div className="flex items-center gap-2">
                <div className="w-24 h-1.5 bg-[#1B2130] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#E5A93C] transition-[width] duration-75"
                    style={{ width: `${inputLevel}%` }}
                  />
                </div>
                <span className="w-8 text-right">{inputLevel}%</span>
              </div>
            </div>
          </div>

          {/* Transport & Save Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {recordState === 'idle' && (
              <button
                type="button"
                onClick={startRecording}
                disabled={isAnalyzing}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#E5A93C] text-[#090B10] font-semibold text-sm hover:bg-[#EEB955] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>Start Recording</span>
              </button>
            )}

            {recordState === 'recording' && (
              <>
                <button
                  type="button"
                  onClick={pauseRecording}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-[#F4F5F7] font-medium text-sm hover:bg-[#232A3C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                  <span>Pause</span>
                </button>
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#DC2626] text-white font-semibold text-sm hover:bg-[#EF4444] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>Stop & Capture</span>
                </button>
              </>
            )}

            {recordState === 'paused' && (
              <>
                <button
                  type="button"
                  onClick={resumeRecording}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#E5A93C] text-[#090B10] font-semibold text-sm hover:bg-[#EEB955] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>Resume</span>
                </button>
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#DC2626] text-white font-semibold text-sm hover:bg-[#EF4444] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>Stop & Capture</span>
                </button>
              </>
            )}

            {recordState === 'recorded' && recordedUrl && (
              <>
                <audio
                  ref={previewAudioRef}
                  src={recordedUrl}
                  onEnded={() => setIsPlayingPreview(false)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={togglePreviewPlayback}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-[#F4F5F7] text-sm font-medium hover:bg-[#232A3C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPlayingPreview ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlayingPreview ? 'Pause Take' : 'Play Take'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleManualSaveAndAnalyze}
                  disabled={isAnalyzing}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#E5A93C] text-[#090B10] text-sm font-semibold hover:bg-[#EEB955] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Save & Analyze</span>
                </button>
                <button
                  type="button"
                  onClick={resetRecorder}
                  disabled={isAnalyzing}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-lg bg-[#161B26] border border-[#262E40] text-[#9AA3B5] text-sm hover:text-[#F4F5F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>New Take</span>
                </button>
              </>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-[#9AA3B5] ml-auto cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoAnalyze}
                onChange={(e) => setAutoAnalyze(e.target.checked)}
                className="accent-[#E5A93C] w-4 h-4 rounded"
              />
              <span>Analyze & save automatically</span>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              value={recordingTitle}
              onChange={(e) => setRecordingTitle(e.target.value)}
              placeholder="Optional take title (e.g., Sunday Worship Bridge)"
              className="flex-1 bg-[#0D1017] border border-[#222938] rounded-lg px-3 py-2 text-sm text-[#F4F5F7] placeholder:text-[#616B80] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>
        </div>

        {/* Right: Song Upload + Musical Tradition Mode */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 lg:border-l lg:border-[#222938] lg:pl-6">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label htmlFor="analysis-mode-select" className="text-xs font-medium text-[#9AA3B5]">
                Musical Tradition & Harmonic Mode
              </label>
              <span className="text-[11px] text-[#E5A93C] font-medium">
                {activeModeMeta?.regionOrTradition}
              </span>
            </div>
            <select
              id="analysis-mode-select"
              value={selectedMode}
              onChange={(e) => onModeChange(e.target.value as AnalysisMode)}
              disabled={isAnalyzing}
              className="w-full bg-[#0D1017] border border-[#252D3E] rounded-lg px-3 py-2.5 min-h-[44px] text-sm text-[#F4F5F7] focus:outline-none focus:border-[#E5A93C]"
            >
              {modes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.regionOrTradition}
                </option>
              ))}
            </select>
            {activeModeMeta && (
              <p className="text-xs text-[#7C869B] mt-1.5 leading-relaxed">
                {activeModeMeta.description}
              </p>
            )}
          </div>

          {/* Drag & Drop Full-Song Uploader */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilesSelected(e.dataTransfer.files);
            }}
            className={`border border-dashed rounded-lg p-4 text-center transition-colors ${
              isDragging
                ? 'border-[#E5A93C] bg-[#E5A93C]/10'
                : 'border-[#2B3347] bg-[#0D1017] hover:border-[#424E6A]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.flac,.webm,.ogg,audio/*"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="flex flex-col items-center gap-2">
              <Upload className="w-5 h-5 text-[#E5A93C]" />
              <div className="text-sm font-medium text-[#F4F5F7]">
                Upload Full Song or Stem
              </div>
              <p className="text-xs text-[#7C869B]">
                MP3, WAV, M4A, AAC, FLAC up to 60 MB
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isAnalyzing}
                className="mt-1 inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#1A202E] border border-[#2D364B] text-xs font-semibold text-[#F4F5F7] hover:bg-[#232A3C] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5A93C]" />
                    <span>Running STFT / CQT Analysis…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#E5A93C]" />
                    <span>Choose Audio File</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {(micError || errorBanner) && (
        <div className="mt-4 flex items-start gap-2.5 bg-[#DC2626]/10 border border-[#DC2626]/30 rounded-lg px-3.5 py-2.5 text-xs text-[#FCA5A5]">
          <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
          <span className="flex-1">{micError || errorBanner}</span>
        </div>
      )}
    </section>
  );
};
