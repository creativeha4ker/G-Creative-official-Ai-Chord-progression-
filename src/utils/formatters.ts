export function formatTime(seconds: number, includeTenths = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) return includeTenths ? '00:00.0' : '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (!includeTenths) return `${mm}:${ss}`;
  const tenths = Math.floor((seconds % 1) * 10);
  return `${mm}:${ss}.${tenths}`;
}

export function formatDateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const PITCH_CLASS_LABELS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
