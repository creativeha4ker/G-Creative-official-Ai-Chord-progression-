import fs from 'node:fs';
import path from 'node:path';
import type { AnalysisResult, SavedRecordingSummary } from '../src/types/music.js';

const STORAGE_ROOT = path.resolve(process.env.STORAGE_ROOT || path.join(process.cwd(), 'storage'));
const AUDIO_DIR = path.join(STORAGE_ROOT, 'audio');
const ANALYSES_DIR = path.join(STORAGE_ROOT, 'analyses');
const LIBRARY_INDEX_PATH = path.join(STORAGE_ROOT, 'library.json');

export interface StoredRecordingMeta extends SavedRecordingSummary {
  storedFilePath: string;
  mimeType: string;
}

export function ensureStorageDirs(): void {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.mkdirSync(ANALYSES_DIR, { recursive: true });
  if (!fs.existsSync(LIBRARY_INDEX_PATH)) {
    fs.writeFileSync(LIBRARY_INDEX_PATH, JSON.stringify([], null, 2), 'utf8');
  }
}

export function getAudioStorageDir(): string {
  ensureStorageDirs();
  return AUDIO_DIR;
}

function readLibraryIndex(): StoredRecordingMeta[] {
  ensureStorageDirs();
  try {
    const raw = fs.readFileSync(LIBRARY_INDEX_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLibraryIndex(items: StoredRecordingMeta[]): void {
  ensureStorageDirs();
  fs.writeFileSync(LIBRARY_INDEX_PATH, JSON.stringify(items, null, 2), 'utf8');
}

export function saveRecordingAndAnalysis(
  meta: StoredRecordingMeta,
  analysis: AnalysisResult
): void {
  ensureStorageDirs();
  const analysisPath = path.join(ANALYSES_DIR, `${meta.id}.json`);
  fs.writeFileSync(analysisPath, JSON.stringify(analysis, null, 2), 'utf8');

  const items = readLibraryIndex().filter((i) => i.id !== meta.id);
  items.unshift(meta);
  writeLibraryIndex(items);
}

export function listRecordings(): SavedRecordingSummary[] {
  return readLibraryIndex().map(({ storedFilePath: _p, mimeType: _m, ...summary }) => summary);
}

export function getRecordingMeta(id: string): StoredRecordingMeta | null {
  const safeId = path.basename(id);
  return readLibraryIndex().find((i) => i.id === safeId) ?? null;
}

export function getSavedAnalysis(id: string): AnalysisResult | null {
  ensureStorageDirs();
  const safeId = path.basename(id);
  const analysisPath = path.join(ANALYSES_DIR, `${safeId}.json`);
  if (!fs.existsSync(analysisPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(analysisPath, 'utf8')) as AnalysisResult;
  } catch {
    return null;
  }
}

export function renameRecording(id: string, newTitle: string): SavedRecordingSummary | null {
  const items = readLibraryIndex();
  const idx = items.findIndex((i) => i.id === id);
  if (idx === -1) return null;
  items[idx].title = newTitle.trim().slice(0, 120) || items[idx].title;
  writeLibraryIndex(items);
  const { storedFilePath: _p, mimeType: _m, ...summary } = items[idx];
  return summary;
}

export function deleteRecording(id: string): boolean {
  const safeId = path.basename(id);
  const items = readLibraryIndex();
  const target = items.find((i) => i.id === safeId);
  if (!target) return false;

  if (target.storedFilePath && fs.existsSync(target.storedFilePath)) {
    try {
      fs.unlinkSync(target.storedFilePath);
    } catch {
      // ignore if already removed
    }
  }

  const analysisPath = path.join(ANALYSES_DIR, `${safeId}.json`);
  if (fs.existsSync(analysisPath)) {
    try {
      fs.unlinkSync(analysisPath);
    } catch {
      // ignore
    }
  }

  writeLibraryIndex(items.filter((i) => i.id !== safeId));
  return true;
}
