import { DuAnThanhAm, NotNhacMidi } from '../types/project';

const DEFAULT_PPQN = 480;

export interface ParsedMidiTrack {
  name: string;
  notes: NotNhacMidi[];
  durationBeats: number;
}

export interface ParsedMidiFile {
  format: number;
  ppqn: number;
  bpm: number;
  tracks: ParsedMidiTrack[];
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function writeU32BE(val: number): number[] {
  return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
}

function writeU16BE(val: number): number[] {
  return [(val >>> 8) & 0xff, val & 0xff];
}

function writeVLQ(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function readVLQ(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let value = 0;
  let pos = offset;
  for (let i = 0; i < 4 && pos < bytes.length; i++) {
    const b = bytes[pos++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return { value, next: pos };
}

export function phanTichTepMidi(arrayBuffer: ArrayBuffer): ParsedMidiFile {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < 14) {
    throw new Error('Tệp .mid quá ngắn hoặc không hợp lệ.');
  }

  const headerTag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (headerTag !== 'MThd') {
    throw new Error('Không tìm thấy phần đầu chuẩn SMF (MThd).');
  }

  const headerLen = readU32BE(bytes, 4);
  const format = readU16BE(bytes, 8);
  const numTracks = readU16BE(bytes, 10);
  const division = readU16BE(bytes, 12);
  const ppqn = division & 0x8000 ? DEFAULT_PPQN : Math.max(24, division || DEFAULT_PPQN);

  let pos = 8 + headerLen;
  let detectedBpm = 104;
  const tracks: ParsedMidiTrack[] = [];

  for (let t = 0; t < numTracks && pos + 8 <= bytes.length; t++) {
    const tag = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const trackLen = readU32BE(bytes, pos + 4);
    pos += 8;
    const trackEnd = Math.min(bytes.length, pos + trackLen);
    if (tag !== 'MTrk') {
      pos = trackEnd;
      continue;
    }

    let curTick = 0;
    let runningStatus = 0;
    let trackName = `Rãnh MIDI ${t + 1}`;
    const activeNotes = new Map<string, { tick: number; velocity: number; pitch: number; lyric?: string }>();
    const pendingLyrics = new Map<number, string>();
    const notes: NotNhacMidi[] = [];

    while (pos < trackEnd) {
      const vlq = readVLQ(bytes, pos);
      curTick += vlq.value;
      pos = vlq.next;
      if (pos >= trackEnd) break;

      let status = bytes[pos];
      if (status < 0x80) {
        if (!runningStatus) break;
        status = runningStatus;
      } else {
        pos++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        if (pos >= trackEnd) break;
        const metaType = bytes[pos++];
        const lenInfo = readVLQ(bytes, pos);
        pos = lenInfo.next;
        const dataEnd = Math.min(trackEnd, pos + lenInfo.value);

        if (metaType === 0x03 && lenInfo.value > 0) {
          try {
            trackName = new TextDecoder().decode(bytes.slice(pos, dataEnd)).trim() || trackName;
          } catch {
            // ignore decode error
          }
        } else if (metaType === 0x05 && lenInfo.value > 0) {
          try {
            const lyricText = new TextDecoder().decode(bytes.slice(pos, dataEnd)).trim();
            if (lyricText) pendingLyrics.set(curTick, lyricText);
          } catch {
            // ignore decode error
          }
        } else if (metaType === 0x51 && lenInfo.value >= 3) {
          const mpqn = (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
          if (mpqn > 0) {
            detectedBpm = Math.max(40, Math.min(240, Math.round(60000000 / mpqn)));
          }
        }
        pos = dataEnd;
      } else if (status === 0xf0 || status === 0xf7) {
        const lenInfo = readVLQ(bytes, pos);
        pos = Math.min(trackEnd, lenInfo.next + lenInfo.value);
      } else {
        const msgType = status & 0xf0;
        const ch = status & 0x0f;
        const twoByteMsg = msgType === 0xc0 || msgType === 0xd0;
        const d1 = pos < trackEnd ? bytes[pos++] : 0;
        const d2 = !twoByteMsg && pos < trackEnd ? bytes[pos++] : 0;

        if (msgType === 0x90 && d2 > 0) {
          const key = `${ch}_${d1}`;
          const matchedLyric = pendingLyrics.get(curTick);
          if (matchedLyric) pendingLyrics.delete(curTick);
          activeNotes.set(key, { tick: curTick, velocity: d2, pitch: d1, lyric: matchedLyric });
        } else if (msgType === 0x80 || (msgType === 0x90 && d2 === 0)) {
          const key = `${ch}_${d1}`;
          const start = activeNotes.get(key);
          if (start) {
            activeNotes.delete(key);
            const startBeat = Number((start.tick / ppqn).toFixed(3));
            const durBeats = Math.max(0.125, Number(((curTick - start.tick) / ppqn).toFixed(3)));
            const noteObj: NotNhacMidi = {
              id: `mid_${t}_${notes.length}_${Math.random().toString(36).slice(2, 5)}`,
              cao_do_midi: Math.max(24, Math.min(108, start.pitch)),
              vi_tri_phach: startBeat,
              do_dai_phach: durBeats,
              luc_bam: Math.max(0.15, Math.min(1.0, Number((start.velocity / 127).toFixed(2)))),
            };
            if (start.lyric) noteObj.lyric = start.lyric;
            notes.push(noteObj);
          }
        }
      }
    }

    // Close dangling notes
    for (const start of activeNotes.values()) {
      const startBeat = Number((start.tick / ppqn).toFixed(3));
      const durBeats = Math.max(0.25, Number(((curTick - start.tick) / ppqn).toFixed(3)));
      notes.push({
        id: `mid_${t}_${notes.length}`,
        cao_do_midi: Math.max(24, Math.min(108, start.pitch)),
        vi_tri_phach: startBeat,
        do_dai_phach: durBeats,
        luc_bam: Math.max(0.15, Math.min(1.0, Number((start.velocity / 127).toFixed(2)))),
      });
    }

    if (notes.length > 0) {
      notes.sort((a, b) => a.vi_tri_phach - b.vi_tri_phach || a.cao_do_midi - b.cao_do_midi);
      const durationBeats = notes.reduce(
        (max, n) => Math.max(max, n.vi_tri_phach + n.do_dai_phach),
        4
      );
      tracks.push({ name: trackName, notes, durationBeats });
    }

    pos = trackEnd;
  }

  return { format, ppqn, bpm: detectedBpm, tracks };
}

function encodeTrackChunk(
  name: string,
  events: Array<{ tick: number; bytes: number[] }>,
  bpm?: number
): Uint8Array {
  const out: number[] = [];
  const encoder = new TextEncoder();
  const nameBytes = Array.from(encoder.encode(name.slice(0, 64)));

  // Track Name meta event at tick 0
  out.push(0x00, 0xff, 0x03, ...writeVLQ(nameBytes.length), ...nameBytes);

  // Tempo meta event if provided
  if (bpm && bpm > 0) {
    const mpqn = Math.round(60000000 / bpm);
    out.push(
      0x00,
      0xff,
      0x51,
      0x03,
      (mpqn >>> 16) & 0xff,
      (mpqn >>> 8) & 0xff,
      mpqn & 0xff
    );
  }

  const sorted = [...events].sort((a, b) => {
    if (a.tick !== b.tick) return a.tick - b.tick;
    const aIsMeta = a.bytes[0] === 0xff;
    const bIsMeta = b.bytes[0] === 0xff;
    const aType = (a.bytes[0] ?? 0) & 0xf0;
    const bType = (b.bytes[0] ?? 0) & 0xf0;
    // Note Off (0x80) trước Lyric Meta (0xFF) trước Note On (0x90) khi trùng tick
    const rank = (isMeta: boolean, t: number) => (t === 0x80 ? 0 : isMeta ? 1 : t === 0x90 ? 2 : 3);
    return rank(aIsMeta, aType) - rank(bIsMeta, bType);
  });
  let lastTick = 0;
  for (const ev of sorted) {
    const tick = Math.max(lastTick, Math.round(ev.tick));
    out.push(...writeVLQ(tick - lastTick), ...ev.bytes);
    lastTick = tick;
  }

  // End of Track
  out.push(0x00, 0xff, 0x2f, 0x00);

  return new Uint8Array([
    0x4d,
    0x54,
    0x72,
    0x6b, // MTrk
    ...writeU32BE(out.length),
    ...out,
  ]);
}

function buildSmfFromTracks(chunks: Uint8Array[]): Uint8Array {
  const format = chunks.length > 1 ? 1 : 0;
  const header = new Uint8Array([
    0x4d,
    0x54,
    0x68,
    0x64, // MThd
    ...writeU32BE(6),
    ...writeU16BE(format),
    ...writeU16BE(chunks.length),
    ...writeU16BE(DEFAULT_PPQN),
  ]);
  const totalLen = header.length + chunks.reduce((s, c) => s + c.length, 0);
  const res = new Uint8Array(totalLen);
  res.set(header, 0);
  let offset = header.length;
  for (const c of chunks) {
    res.set(c, offset);
    offset += c.length;
  }
  return res;
}

export function xuatClipRaMidi(
  notes: NotNhacMidi[],
  bpm: number,
  tenTrack = 'Thanh Am Viet MIDI'
): Uint8Array {
  const encoder = new TextEncoder();
  const events: Array<{ tick: number; bytes: number[] }> = [];
  notes.forEach((n) => {
    const startTick = Math.max(0, Math.round(n.vi_tri_phach * DEFAULT_PPQN));
    const durTick = Math.max(60, Math.round(n.do_dai_phach * DEFAULT_PPQN));
    const vel = Math.max(12, Math.min(127, Math.round((n.luc_bam || 0.85) * 127)));
    const pitch = Math.max(0, Math.min(127, Math.round(n.cao_do_midi)));
    if (n.lyric && n.lyric.trim()) {
      const lBytes = Array.from(encoder.encode(n.lyric.trim()));
      events.push({ tick: startTick, bytes: [0xff, 0x05, ...writeVLQ(lBytes.length), ...lBytes] });
    }
    events.push({ tick: startTick, bytes: [0x90, pitch, vel] });
    events.push({ tick: startTick + durTick, bytes: [0x80, pitch, 0x40] });
  });
  const chunk = encodeTrackChunk(tenTrack, events, bpm);
  return buildSmfFromTracks([chunk]);
}

export function xuatDuAnRaMidi(duAn: DuAnThanhAm): Uint8Array {
  const encoder = new TextEncoder();
  const bpm = Math.max(40, Math.min(220, duAn.nhip_bpm || 104));
  const beatsPerSec = bpm / 60;
  const chunks: Uint8Array[] = [];

  // Track 0: Tempo / Project title + Markers (0xFF 0x06) cho tương thích DAW
  const markerEvents: Array<{ tick: number; bytes: number[] }> = [];
  (duAn.the_danh_dau_sfx || []).forEach((mk) => {
    const label = (mk.ten_the || '').trim();
    if (!label) return;
    const tick = Math.max(0, Math.round(mk.moc_thoi_gian * beatsPerSec * DEFAULT_PPQN));
    const mBytes = Array.from(encoder.encode(label));
    markerEvents.push({ tick, bytes: [0xff, 0x06, ...writeVLQ(mBytes.length), ...mBytes] });
  });
  chunks.push(encodeTrackChunk(duAn.ten_du_an || 'Thanh Am Viet', markerEvents, bpm));

  let chIdx = 0;
  duAn.danh_sach_ranh.forEach((ranh) => {
    const midiClips = ranh.danh_sach_su_kien.filter(
      (sk) => sk.not_nhac && sk.not_nhac.length > 0
    );
    if (midiClips.length === 0) return;

    const ch = chIdx % 16;
    chIdx++;
    const events: Array<{ tick: number; bytes: number[] }> = [];

    midiClips.forEach((sk) => {
      const clipOffsetBeats = sk.moc_thoi_gian * beatsPerSec;
      const transpose = sk.cao_do_ban_cung || 0;
      sk.not_nhac?.forEach((n) => {
        const startTick = Math.max(
          0,
          Math.round((clipOffsetBeats + n.vi_tri_phach) * DEFAULT_PPQN)
        );
        const durTick = Math.max(60, Math.round(n.do_dai_phach * DEFAULT_PPQN));
        const vel = Math.max(12, Math.min(127, Math.round((n.luc_bam || 0.85) * 127)));
        const pitch = Math.max(0, Math.min(127, Math.round(n.cao_do_midi + transpose)));
        if (n.lyric && n.lyric.trim()) {
          const lBytes = Array.from(encoder.encode(n.lyric.trim()));
          events.push({ tick: startTick, bytes: [0xff, 0x05, ...writeVLQ(lBytes.length), ...lBytes] });
        }
        events.push({ tick: startTick, bytes: [0x90 | ch, pitch, vel] });
        events.push({ tick: startTick + durTick, bytes: [0x80 | ch, pitch, 0x40] });
      });
    });

    chunks.push(encodeTrackChunk(ranh.ten_ranh, events));
  });

  return buildSmfFromTracks(chunks);
}

const XML_STEP_NAMES: Array<{ step: string; alter: number }> = [
  { step: 'C', alter: 0 },
  { step: 'C', alter: 1 },
  { step: 'D', alter: 0 },
  { step: 'D', alter: 1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'F', alter: 1 },
  { step: 'G', alter: 0 },
  { step: 'G', alter: 1 },
  { step: 'A', alter: 0 },
  { step: 'A', alter: 1 },
  { step: 'B', alter: 0 },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function durationBeatsToXmlType(beats: number): { type: string; dot: boolean } {
  if (beats >= 3.5) return { type: 'whole', dot: false };
  if (beats >= 2.6) return { type: 'half', dot: true };
  if (beats >= 1.75) return { type: 'half', dot: false };
  if (beats >= 1.25) return { type: 'quarter', dot: true };
  if (beats >= 0.8) return { type: 'quarter', dot: false };
  if (beats >= 0.65) return { type: 'eighth', dot: true };
  if (beats >= 0.37) return { type: 'eighth', dot: false };
  return { type: '16th', dot: false };
}

/**
 * Xuất clip MIDI hiện tại sang chuẩn MusicXML 3.1 (mở được trong MuseScore, Finale, Dorico, Sibelius).
 * Hỗ trợ lời hát tiếng Việt UTF-8, dấu nối (tie), phân bè (voice) và khóa Sol / Fa / Grand Staff.
 */
export function xuatClipRaMusicXml(
  notes: NotNhacMidi[],
  options: {
    tieuDe: string;
    bpm: number;
    nhipPhach: '4/4' | '3/4' | '6/8';
    clef: 'sol' | 'fa' | 'grand';
    quantizeStep?: number;
  }
): string {
  const divisions = 4; // 1 phách = 4 đơn vị (hỗ trợ đến nốt móc kép 1/16)
  const [beatsStr, beatTypeStr] = options.nhipPhach.split('/');
  const beatsPerMeasure = Number(beatsStr) || 4;
  const beatType = Number(beatTypeStr) || 4;
  const measureBeats = options.nhipPhach === '6/8' ? 3 : beatsPerMeasure;
  const qStep = options.quantizeStep || 0.25;

  const snap = (v: number) => Math.max(0, Math.round(v / qStep) * qStep);
  const sorted = [...notes]
    .map((n) => ({
      ...n,
      qStart: snap(n.vi_tri_phach),
      qDur: Math.max(qStep, snap(n.do_dai_phach)),
    }))
    .sort((a, b) => a.qStart - b.qStart || a.cao_do_midi - b.cao_do_midi);

  const maxEnd = sorted.reduce((mx, n) => Math.max(mx, n.qStart + n.qDur), measureBeats);
  const totalMeasures = Math.max(1, Math.ceil(maxEnd / measureBeats));

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="3.1">',
    `  <work><work-title>${escapeXml(options.tieuDe)}</work-title></work>`,
    '  <identification><encoding><software>Thanh Âm Việt DAW</software></encoding></identification>',
    '  <part-list>',
    '    <score-part id="P1">',
    `      <part-name>${escapeXml(options.tieuDe)}</part-name>`,
    '    </score-part>',
    '  </part-list>',
    '  <part id="P1">',
  ];

  for (let m = 0; m < totalMeasures; m++) {
    const mStart = m * measureBeats;
    const mEnd = mStart + measureBeats;
    lines.push(`    <measure number="${m + 1}">`);

    if (m === 0) {
      lines.push('      <attributes>');
      lines.push(`        <divisions>${divisions}</divisions>`);
      lines.push('        <key><fifths>0</fifths></key>');
      lines.push(`        <time><beats>${beatsPerMeasure}</beats><beat-type>${beatType}</beat-type></time>`);
      if (options.clef === 'grand') {
        lines.push('        <staves>2</staves>');
        lines.push('        <clef number="1"><sign>G</sign><line>2</line></clef>');
        lines.push('        <clef number="2"><sign>F</sign><line>4</line></clef>');
      } else if (options.clef === 'fa') {
        lines.push('        <clef><sign>F</sign><line>4</line></clef>');
      } else {
        lines.push('        <clef><sign>G</sign><line>2</line></clef>');
      }
      lines.push('      </attributes>');
      lines.push('      <direction placement="above">');
      lines.push('        <direction-type><metronome><beat-unit>quarter</beat-unit>');
      lines.push(`          <per-minute>${Math.round(options.bpm)}</per-minute>`);
      lines.push('        </metronome></direction-type>');
      lines.push(`        <sound tempo="${Math.round(options.bpm)}"/>`);
      lines.push('      </direction>');
    }

    const inMeasure = sorted.filter((n) => n.qStart >= mStart && n.qStart < mEnd);
    let cursor = mStart;

    if (inMeasure.length === 0) {
      lines.push('      <note>');
      lines.push('        <rest/>');
      lines.push(`        <duration>${Math.round(measureBeats * divisions)}</duration>`);
      lines.push('        <voice>1</voice>');
      lines.push('        <type>whole</type>');
      lines.push('      </note>');
    } else {
      for (let i = 0; i < inMeasure.length; i++) {
        const n = inMeasure[i];
        const prev = inMeasure[i - 1];
        const isChord = prev && Math.abs(prev.qStart - n.qStart) < 0.001;

        if (!isChord && n.qStart > cursor + 0.01) {
          const restBeats = n.qStart - cursor;
          const restInfo = durationBeatsToXmlType(restBeats);
          lines.push('      <note>');
          lines.push('        <rest/>');
          lines.push(`        <duration>${Math.max(1, Math.round(restBeats * divisions))}</duration>`);
          lines.push('        <voice>1</voice>');
          lines.push(`        <type>${restInfo.type}</type>`);
          if (restInfo.dot) lines.push('        <dot/>');
          lines.push('      </note>');
        }

        const clampedDur = Math.min(n.qDur, mEnd - n.qStart);
        const info = durationBeatsToXmlType(clampedDur);
        const pc = ((Math.round(n.cao_do_midi) % 12) + 12) % 12;
        const octave = Math.floor(Math.round(n.cao_do_midi) / 12) - 1;
        const pitchInfo = XML_STEP_NAMES[pc];
        const staffNum = options.clef === 'grand' ? (n.voice === 2 || n.cao_do_midi < 60 ? 2 : 1) : 1;
        const voiceNum = n.voice || (staffNum === 2 ? 2 : 1);

        lines.push('      <note>');
        if (isChord) lines.push('        <chord/>');
        lines.push('        <pitch>');
        lines.push(`          <step>${pitchInfo.step}</step>`);
        if (pitchInfo.alter !== 0) lines.push(`          <alter>${pitchInfo.alter}</alter>`);
        lines.push(`          <octave>${octave}</octave>`);
        lines.push('        </pitch>');
        lines.push(`        <duration>${Math.max(1, Math.round(clampedDur * divisions))}</duration>`);
        if (n.tieNext) lines.push('        <tie type="start"/>');
        lines.push(`        <voice>${voiceNum}</voice>`);
        lines.push(`        <type>${info.type}</type>`);
        if (info.dot) lines.push('        <dot/>');
        if (options.clef === 'grand') lines.push(`        <staff>${staffNum}</staff>`);
        if (n.tieNext) lines.push('        <notations><tied type="start"/></notations>');
        if (n.lyric && n.lyric.trim()) {
          lines.push('        <lyric number="1">');
          lines.push('          <syllabic>single</syllabic>');
          lines.push(`          <text>${escapeXml(n.lyric.trim())}</text>`);
          lines.push('        </lyric>');
        }
        lines.push('      </note>');

        if (!isChord) {
          cursor = Math.max(cursor, n.qStart + clampedDur);
        }
      }

      if (cursor < mEnd - 0.01) {
        const rem = mEnd - cursor;
        const restInfo = durationBeatsToXmlType(rem);
        lines.push('      <note>');
        lines.push('        <rest/>');
        lines.push(`        <duration>${Math.max(1, Math.round(rem * divisions))}</duration>`);
        lines.push('        <voice>1</voice>');
        lines.push(`        <type>${restInfo.type}</type>`);
        if (restInfo.dot) lines.push('        <dot/>');
        lines.push('      </note>');
      }
    }

    lines.push('    </measure>');
  }

  lines.push('  </part>', '</score-partwise>');
  return lines.join('\n');
}
