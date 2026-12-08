import type { AnalysisResult } from '../src/types/music.js';

const TPQN = 480; // Ticks per quarter note

function writeVarLen(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes: number[] = [v & 0x7f];
  while ((v >>= 7) > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
  }
  return bytes;
}

function pushAscii(arr: number[], text: string): void {
  for (let i = 0; i < text.length; i++) {
    arr.push(text.charCodeAt(i) & 0x7f);
  }
}

function buildTrackChunk(events: Array<{ tick: number; bytes: number[] }>): Buffer {
  // Sort chronologically by tick
  events.sort((a, b) => a.tick - b.tick);

  const body: number[] = [];
  let prevTick = 0;

  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    body.push(...writeVarLen(delta), ...ev.bytes);
  }

  // End of Track meta-event
  body.push(0x00, 0xff, 0x2f, 0x00);

  const header = Buffer.alloc(8);
  header.write('MTrk', 0, 4, 'ascii');
  header.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, Buffer.from(body)]);
}

function keyToMidiSfMi(displayName: string, mode: 'Major' | 'Minor'): { sf: number; mi: number } {
  const majorMap: Record<string, number> = {
    'Cb Major': -7,
    'Gb Major': -6,
    'Db Major': -5,
    'Ab Major': -4,
    'Eb Major': -3,
    'Bb Major': -2,
    'F Major': -1,
    'C Major': 0,
    'G Major': 1,
    'D Major': 2,
    'A Major': 3,
    'E Major': 4,
    'B Major': 5,
    'F# Major': 6,
    'C# Major': 7,
  };
  const minorMap: Record<string, number> = {
    'Ab Minor': -7,
    'Eb Minor': -6,
    'Bb Minor': -5,
    'F Minor': -4,
    'C Minor': -3,
    'G Minor': -2,
    'D Minor': -1,
    'A Minor': 0,
    'E Minor': 1,
    'B Minor': 2,
    'F# Minor': 3,
    'C# Minor': 4,
    'G# Minor': 5,
    'D# Minor': 6,
    'A# Minor': 7,
  };
  const sf = mode === 'Major' ? (majorMap[displayName] ?? 0) : (minorMap[displayName] ?? 0);
  return { sf: sf & 0xff, mi: mode === 'Minor' ? 1 : 0 };
}

function parseTimeSignature(ts: string): { num: number; denPow: number } {
  const [nStr, dStr] = ts.split('/');
  const num = Math.max(1, Math.min(16, parseInt(nStr || '4', 10) || 4));
  const den = parseInt(dStr || '4', 10) || 4;
  const denPow = Math.max(0, Math.round(Math.log2(den)));
  return { num, denPow };
}

export function generateMidiBuffer(analysis: AnalysisResult): Buffer {
  const bpm = Math.max(30, Math.min(260, analysis.rhythm.bpm || 100));
  const usPerQuarter = Math.round(60_000_000 / bpm);

  const secToTick = (sec: number): number => Math.max(0, Math.round((sec * bpm * TPQN) / 60));

  // Track 0: Conductor (Tempo, Time Signature, Key Signature)
  const conductorEvents: Array<{ tick: number; bytes: number[] }> = [];
  const conductorName = 'G-Creative Official Tempo & Key';
  conductorEvents.push({
    tick: 0,
    bytes: [0xff, 0x03, conductorName.length, ...Array.from(Buffer.from(conductorName, 'ascii'))],
  });

  // Tempo Meta Event 0xFF 0x51 0x03 tttttt
  conductorEvents.push({
    tick: 0,
    bytes: [
      0xff,
      0x51,
      0x03,
      (usPerQuarter >> 16) & 0xff,
      (usPerQuarter >> 8) & 0xff,
      usPerQuarter & 0xff,
    ],
  });

  // Time Signature Meta Event 0xFF 0x58 0x04 nn dd cc bb
  const { num, denPow } = parseTimeSignature(analysis.rhythm.timeSignature);
  conductorEvents.push({
    tick: 0,
    bytes: [0xff, 0x58, 0x04, num, denPow, 24, 8],
  });

  // Key Signature Meta Event 0xFF 0x59 0x02 sf mi
  const { sf, mi } = keyToMidiSfMi(analysis.key.displayName, analysis.key.mode);
  conductorEvents.push({
    tick: 0,
    bytes: [0xff, 0x59, 0x02, sf, mi],
  });

  // Track 1: Chord Progression (Channel 0, Electric Piano 1 = Program 4)
  const chordEvents: Array<{ tick: number; bytes: number[] }> = [];
  const chordTrackName = 'Chord Progression';
  chordEvents.push({
    tick: 0,
    bytes: [0xff, 0x03, chordTrackName.length, ...Array.from(Buffer.from(chordTrackName, 'ascii'))],
  });
  chordEvents.push({ tick: 0, bytes: [0xc0, 4] }); // Program change ch 0 -> Electric Piano

  // Track 2: Bass Line (Channel 1, Fingered Bass = Program 33)
  const bassEvents: Array<{ tick: number; bytes: number[] }> = [];
  const bassTrackName = 'Bass Notes';
  bassEvents.push({
    tick: 0,
    bytes: [0xff, 0x03, bassTrackName.length, ...Array.from(Buffer.from(bassTrackName, 'ascii'))],
  });
  bassEvents.push({ tick: 0, bytes: [0xc1, 33] }); // Program change ch 1 -> Electric Bass

  // Track 3: Individual Notes / Voicing Arpeggio (Channel 2, Acoustic Grand Piano = Program 0)
  const notesEvents: Array<{ tick: number; bytes: number[] }> = [];
  const notesTrackName = 'Individual Chord Notes';
  notesEvents.push({
    tick: 0,
    bytes: [0xff, 0x03, notesTrackName.length, ...Array.from(Buffer.from(notesTrackName, 'ascii'))],
  });
  notesEvents.push({ tick: 0, bytes: [0xc2, 0] }); // Program change ch 2 -> Grand Piano

  for (const seg of analysis.chords) {
    if (seg.chordName === 'N.C.' || seg.midiNotes.length === 0) continue;

    const startTick = secToTick(seg.startTime);
    const endTick = Math.max(startTick + 60, secToTick(seg.endTime) - 10);
    const vel = seg.uncertain ? 62 : 84;

    // Marker in Conductor track for DAW chord display
    const markerBytes: number[] = [];
    pushAscii(markerBytes, seg.displayChord);
    conductorEvents.push({
      tick: startTick,
      bytes: [0xff, 0x06, markerBytes.length, ...markerBytes],
    });

    // Track 1: Sustained block chord
    for (const note of seg.midiNotes) {
      const clamped = Math.max(24, Math.min(108, note));
      chordEvents.push({ tick: startTick, bytes: [0x90, clamped, vel] });
      chordEvents.push({ tick: endTick, bytes: [0x80, clamped, 0] });
    }

    // Track 2: Bass note
    if (seg.bassMidi > 0) {
      const bassClamped = Math.max(24, Math.min(60, seg.bassMidi));
      bassEvents.push({ tick: startTick, bytes: [0x91, bassClamped, Math.min(110, vel + 12)] });
      bassEvents.push({ tick: endTick, bytes: [0x81, bassClamped, 0] });
    }

    // Track 3: Individual notes stepped sequentially inside the chord span
    const span = endTick - startTick;
    const step = Math.min(120, Math.max(30, Math.floor(span / Math.max(1, seg.midiNotes.length))));
    seg.midiNotes.forEach((note, nIdx) => {
      const nStart = Math.min(endTick - 20, startTick + nIdx * step);
      const clamped = Math.max(36, Math.min(108, note + 12));
      notesEvents.push({ tick: nStart, bytes: [0x92, clamped, Math.max(50, vel - 8)] });
      notesEvents.push({ tick: endTick, bytes: [0x82, clamped, 0] });
    });
  }

  const tracks = [
    buildTrackChunk(conductorEvents),
    buildTrackChunk(chordEvents),
    buildTrackChunk(bassEvents),
    buildTrackChunk(notesEvents),
  ];

  // MThd Header: Format 1, 4 tracks, TPQN
  const header = Buffer.alloc(14);
  header.write('MThd', 0, 4, 'ascii');
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(1, 8);
  header.writeUInt16BE(tracks.length, 10);
  header.writeUInt16BE(TPQN, 12);

  return Buffer.concat([header, ...tracks]);
}
