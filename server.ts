import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import {
  analyzeAudioFile,
  checkFfmpegAvailable,
  checkPythonLibrosaAvailable,
} from './server/dsp.js';
import { generateMidiBuffer } from './server/midiExport.js';
import { ANALYSIS_MODES } from './server/musicTheory.js';
import {
  deleteRecording,
  ensureStorageDirs,
  getAudioStorageDir,
  getRecordingMeta,
  getSavedAnalysis,
  listRecordings,
  renameRecording,
  saveRecordingAndAnalysis,
} from './server/storage.js';
import type { AnalysisMode } from './src/types/music.js';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

// Allow the bundled Capacitor Android WebView and explicitly configured web origins.
const allowedOrigins = new Set([
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  ...(process.env.CORS_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean),
]);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (!origin || allowedOrigins.has(origin)) {
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(403).end();
    return;
  }
  next();
});

app.use(express.json({ limit: '4mb' }));

ensureStorageDirs();

const ALLOWED_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.webm', '.ogg', '.mp4']);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, getAudioStorageDir());
    },
    filename: (_req, file, cb) => {
      const id = crypto.randomUUID();
      const ext = path.extname(file.originalname || '').toLowerCase() || '.webm';
      cb(null, `${id}${ALLOWED_EXTENSIONS.has(ext) ? ext : '.audio'}`);
    },
  }),
  limits: {
    fileSize: 60 * 1024 * 1024, // 60 MB max song upload
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isAudioMime = file.mimetype.startsWith('audio/') || file.mimetype === 'video/webm' || file.mimetype === 'application/octet-stream';
    if (ALLOWED_EXTENSIONS.has(ext) || isAudioMime) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Please upload MP3, WAV, M4A, AAC, FLAC, or WebM audio.'));
    }
  },
});

function validateMode(raw: unknown): AnalysisMode {
  const valid = ANALYSIS_MODES.map((m) => m.id);
  if (typeof raw === 'string' && valid.includes(raw as AnalysisMode)) {
    return raw as AnalysisMode;
  }
  return 'standard';
}

app.get('/health', (_req, res) => res.json({ ok: true, service: 'G-Creative Official AI Chord Detector' }));

app.get('/api/engine-status', async (_req, res) => {
  try {
    const [ffmpegAvailable, py] = await Promise.all([
      checkFfmpegAvailable(),
      checkPythonLibrosaAvailable(),
    ]);
    res.json({
      dspReady: ffmpegAvailable,
      ffmpegAvailable,
      pythonAvailable: py.pythonAvailable,
      pythonLibrosaAvailable: py.librosaAvailable,
      activeEngine: 'FFmpeg + Native TypeScript STFT/CQT/HPSS/Viterbi DSP',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      supportedFormats: ['MP3', 'WAV', 'M4A', 'AAC', 'FLAC', 'WebM', 'OGG'],
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to inspect audio engine.' });
  }
});

app.get('/api/modes', (_req, res) => {
  res.json(ANALYSIS_MODES);
});

app.post('/api/analyze', (req, res) => {
  upload.single('audio')(req, res, async (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || 'Audio upload failed.' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'No audio file was provided.' });
      return;
    }

    const mode = validateMode(req.body?.mode);
    const sourceType = req.body?.sourceType === 'microphone' ? 'microphone' : 'upload';
    const customTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const recordingId = path.parse(req.file.filename).name;
    const displayFileName = req.file.originalname || req.file.filename;
    const title = customTitle || path.parse(displayFileName).name || 'Untitled Recording';
    const audioUrl = `/api/recordings/${recordingId}/audio`;

    try {
      const analysis = await analyzeAudioFile(
        req.file.path,
        displayFileName,
        recordingId,
        audioUrl,
        mode
      );

      saveRecordingAndAnalysis(
        {
          id: recordingId,
          title,
          fileName: displayFileName,
          sourceType,
          mode,
          duration: analysis.duration,
          createdAt: analysis.createdAt,
          audioUrl,
          detectedKey: analysis.key.displayName,
          bpm: analysis.rhythm.bpm,
          chordCount: analysis.chords.filter((c) => c.chordName !== 'N.C.').length,
          overallConfidence: analysis.overallConfidence,
          storedFilePath: req.file.path,
          mimeType: req.file.mimetype || 'audio/webm',
        },
        analysis
      );

      res.json(analysis);
    } catch (err) {
      // Remove orphan file if analysis fails completely
      try {
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      } catch {
        // ignore cleanup error
      }
      res.status(422).json({
        error: err instanceof Error ? err.message : 'Signal processing analysis failed.',
      });
    }
  });
});

app.post('/api/recordings/:id/reanalyze', async (req, res) => {
  try {
    const meta = getRecordingMeta(req.params.id);
    if (!meta || !fs.existsSync(meta.storedFilePath)) {
      res.status(404).json({ error: 'Saved recording audio file not found.' });
      return;
    }
    const mode = validateMode(req.body?.mode);
    const analysis = await analyzeAudioFile(
      meta.storedFilePath,
      meta.fileName,
      meta.id,
      meta.audioUrl,
      mode
    );

    saveRecordingAndAnalysis(
      {
        ...meta,
        mode,
        duration: analysis.duration,
        detectedKey: analysis.key.displayName,
        bpm: analysis.rhythm.bpm,
        chordCount: analysis.chords.filter((c) => c.chordName !== 'N.C.').length,
        overallConfidence: analysis.overallConfidence,
      },
      analysis
    );

    res.json(analysis);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Re-analysis failed.' });
  }
});

app.get('/api/recordings', (_req, res) => {
  res.json(listRecordings());
});

app.get('/api/recordings/:id', (req, res) => {
  const analysis = getSavedAnalysis(req.params.id);
  if (!analysis) {
    res.status(404).json({ error: 'Recording analysis not found.' });
    return;
  }
  res.json(analysis);
});

app.patch('/api/recordings/:id', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title : '';
  if (!title.trim()) {
    res.status(400).json({ error: 'Title cannot be empty.' });
    return;
  }
  const updated = renameRecording(req.params.id, title);
  if (!updated) {
    res.status(404).json({ error: 'Recording not found.' });
    return;
  }
  res.json(updated);
});

app.delete('/api/recordings/:id', (req, res) => {
  const ok = deleteRecording(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Recording not found.' });
    return;
  }
  res.json({ deleted: true });
});

app.get('/api/recordings/:id/audio', (req, res) => {
  const meta = getRecordingMeta(req.params.id);
  if (!meta || !fs.existsSync(meta.storedFilePath)) {
    res.status(404).json({ error: 'Audio file not found.' });
    return;
  }

  const stat = fs.statSync(meta.storedFilePath);
  const fileSize = stat.size;
  const ext = path.extname(meta.storedFilePath).toLowerCase();
  const mimeByExt: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.flac': 'audio/flac',
    '.webm': 'audio/webm',
    '.ogg': 'audio/ogg',
  };
  const contentType = mimeByExt[ext] || meta.mimeType || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (isNaN(start) || start >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    });
    fs.createReadStream(meta.storedFilePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
    });
    fs.createReadStream(meta.storedFilePath).pipe(res);
  }
});

app.get('/api/recordings/:id/midi', (req, res) => {
  const analysis = getSavedAnalysis(req.params.id);
  if (!analysis) {
    res.status(404).json({ error: 'Analysis not found for MIDI export.' });
    return;
  }

  const midiBuffer = generateMidiBuffer(analysis);
  const safeBase = path.parse(analysis.fileName).name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'gcreative_chords';
  res.setHeader('Content-Type', 'audio/midi');
  res.setHeader('Content-Disposition', `attachment; filename="${safeBase}_GCreative.mid"`);
  res.setHeader('Content-Length', midiBuffer.length);
  res.send(midiBuffer);
});

app.post('/api/harmony-insights', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in Secrets. DSP chord detection continues to operate without it.',
    });
    return;
  }

  const { recordingId } = req.body as { recordingId?: string };
  if (!recordingId) {
    res.status(400).json({ error: 'recordingId is required.' });
    return;
  }

  const analysis = getSavedAnalysis(recordingId);
  if (!analysis) {
    res.status(404).json({ error: 'Analysis record not found.' });
    return;
  }

  const modeMeta = ANALYSIS_MODES.find((m) => m.id === analysis.mode);
  const compactProgression = analysis.chords
    .filter((c) => c.chordName !== 'N.C.')
    .slice(0, 48)
    .map(
      (c) =>
        `${c.startTime.toFixed(1)}s: ${c.displayChord} [Solfa: ${c.solfa.rootSolfa}, Roman: ${c.solfa.romanNumeral}, Conf: ${c.confidence}%${c.uncertain ? ' UNCERTAIN' : ''}]`
    )
    .join('\n');

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze ONLY the following DSP-extracted musical data from "${analysis.fileName}" in ${modeMeta?.label ?? analysis.mode} mode. Do NOT invent new timestamps or replace detected chords; interpret the harmony, suggest gospel/regional piano voicings, choir harmony parts, and bass movement tips based strictly on what was detected.

Detected Key: ${analysis.key.displayName} (Relative: ${analysis.key.relativeKey}, Confidence: ${analysis.key.confidence}%)
BPM: ${analysis.rhythm.bpm} (${analysis.rhythm.timeSignature}, ${analysis.rhythm.rhythmPattern})
Modulations: ${analysis.modulations.length > 0 ? analysis.modulations.map((m) => `${m.timestamp}s ${m.fromKey}->${m.toKey}`).join(', ') : 'None detected'}

Detected Chord Sequence:
${compactProgression}`,
      config: {
        systemInstruction:
          'You are a senior Gospel, African, and studio music director. Provide concise, practical harmonic analysis, piano/guitar voicing tips, choir SATB harmonization ideas, and bass movement notes grounded strictly in the provided DSP chord sequence.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            harmonicSummary: { type: Type.STRING },
            styleAnalysis: { type: Type.STRING },
            voicingSuggestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            choirAndBassNotes: { type: Type.STRING },
            substitutionIdeas: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['harmonicSummary', 'styleAnalysis', 'voicingSuggestions', 'choirAndBassNotes', 'substitutionIdeas'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to generate AI harmonic arrangement notes.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`G-Creative Official AI Chord Detector running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
