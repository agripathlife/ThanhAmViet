import { NotNhacMidi } from '../types/project';
import { CheDoKhoaNhac } from './sheetNotation';

export interface TavSheetPagePayload {
  songId: string;
  title: string;
  bpm: number;
  timeSignature: '4/4' | '3/4' | '6/8';
  clef: CheDoKhoaNhac;
  pageNumber: number; // 1-based
  totalPages: number;
  beatOffset: number; // phách bắt đầu của trang này trong bài gốc
  notes: NotNhacMidi[]; // tọa độ vi_tri_phach TƯƠNG ĐỐI so với beatOffset
}

export interface EncodedSheetQrResult {
  code: string;
  rawBytes: number;
  charLength: number;
  isUrl: boolean;
  level: 'tot' | 'hoi_day' | 'qua_tai';
}

export interface MergedSheetResult {
  songId: string;
  title: string;
  bpm: number;
  timeSignature: '4/4' | '3/4' | '6/8';
  clef: CheDoKhoaNhac;
  notes: NotNhacMidi[];
  importedPages: number[];
  missingPages: number[];
  totalPages: number;
}

const MAGIC = [0x54, 0x41, 0x56, 0x31]; // "TAV1"
const TICKS_PER_BEAT = 16; // độ mịn 1/16 phách (đủ gọn & giữ chắc nhịp cơ bản)
const TIME_SIGS: Array<'4/4' | '3/4' | '6/8'> = ['4/4', '3/4', '6/8'];
const CLEFS: CheDoKhoaNhac[] = ['sol', 'fa', 'grand'];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/** Ngưỡng an toàn để QR còn dễ quét sau khi mạng xã hội nén JPEG/WebP */
export const QR_SAFE_URL_CHARS = 1500;
export const QR_MAX_CHARS = 2200;

export function taoSongIdNgan(): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  const arr = new Uint8Array(8);
  crypto.getRandomValues(arr);
  for (let i = 0; i < arr.length; i++) {
    out += chars[arr[i] % chars.length];
  }
  return out;
}

function writeVarint(buf: number[], value: number) {
  let v = Math.max(0, Math.round(value));
  while (v >= 0x80) {
    buf.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  buf.push(v);
}

function readVarint(bytes: Uint8Array, offsetRef: { pos: number }): number {
  let result = 0;
  let shift = 0;
  while (offsetRef.pos < bytes.length) {
    const b = bytes[offsetRef.pos++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return result;
    shift += 7;
    if (shift > 28) throw new Error('Varint vượt giới hạn.');
  }
  throw new Error('Dữ liệu QR bị cắt cụt.');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const clean = str.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    await writer.write(input as Uint8Array<ArrayBuffer>);
    await writer.close();
    const outBuf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(outBuf);
  } catch {
    return null;
  }
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ giải nén deflate-raw.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  await writer.write(input as Uint8Array<ArrayBuffer>);
  await writer.close();
  const outBuf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(outBuf);
}

function serializePayloadBody(payload: TavSheetPagePayload): {
  body: Uint8Array;
  hasLyrics: boolean;
} {
  const out: number[] = [];

  const songIdBytes = textEncoder.encode(payload.songId.slice(0, 24));
  out.push(songIdBytes.length, ...songIdBytes);

  out.push(
    Math.max(1, Math.min(255, Math.round(payload.pageNumber))),
    Math.max(1, Math.min(255, Math.round(payload.totalPages)))
  );

  const beatOffsetQ = Math.max(0, Math.min(65535, Math.round(payload.beatOffset * TICKS_PER_BEAT)));
  out.push((beatOffsetQ >> 8) & 0xff, beatOffsetQ & 0xff);

  const bpm = Math.max(30, Math.min(300, Math.round(payload.bpm || 104)));
  out.push((bpm >> 8) & 0xff, bpm & 0xff);

  const timeIdx = Math.max(0, TIME_SIGS.indexOf(payload.timeSignature));
  const clefIdx = Math.max(0, CLEFS.indexOf(payload.clef));
  out.push(timeIdx, clefIdx);

  const titleBytes = textEncoder.encode((payload.title || 'Bản nhạc').trim()).slice(0, 72);
  out.push(titleBytes.length, ...titleBytes);

  const sorted = [...payload.notes].sort(
    (a, b) => a.vi_tri_phach - b.vi_tri_phach || a.cao_do_midi - b.cao_do_midi
  );
  writeVarint(out, sorted.length);

  let prevTick = 0;
  let hasLyrics = false;

  for (const n of sorted) {
    const startTick = Math.max(0, Math.round(n.vi_tri_phach * TICKS_PER_BEAT));
    const deltaTick = Math.max(0, startTick - prevTick);
    prevTick = startTick;

    const durTick = Math.max(1, Math.round(n.do_dai_phach * TICKS_PER_BEAT));
    const midi = Math.max(0, Math.min(127, Math.round(n.cao_do_midi)));
    const velBucket = Math.max(
      0,
      Math.min(15, Math.round((n.luc_bam ?? 0.85) * 15))
    );
    const lyricText = (n.lyric || '').trim();
    const lyricBytes = lyricText ? textEncoder.encode(lyricText).slice(0, 64) : null;
    if (lyricBytes && lyricBytes.length > 0) hasLyrics = true;

    let meta = velBucket & 0x0f;
    if (n.tieNext) meta |= 0x10;
    if (n.voice === 2) meta |= 0x20;
    if (lyricBytes && lyricBytes.length > 0) meta |= 0x40;

    writeVarint(out, deltaTick);
    out.push(midi);
    writeVarint(out, durTick);
    out.push(meta);
    if (lyricBytes && lyricBytes.length > 0) {
      out.push(lyricBytes.length, ...lyricBytes);
    }
  }

  return { body: new Uint8Array(out), hasLyrics };
}

function deserializePayloadBody(body: Uint8Array): TavSheetPagePayload {
  const ptr = { pos: 0 };
  const readByte = () => {
    if (ptr.pos >= body.length) throw new Error('Dữ liệu QR thiếu byte.');
    return body[ptr.pos++];
  };

  const songIdLen = readByte();
  if (ptr.pos + songIdLen > body.length) throw new Error('Dữ liệu QR sai độ dài songId.');
  const songId = textDecoder.decode(body.subarray(ptr.pos, ptr.pos + songIdLen)) || 'sheet';
  ptr.pos += songIdLen;

  const pageNumber = Math.max(1, readByte());
  const totalPages = Math.max(pageNumber, readByte());

  const beatOffsetQ = (readByte() << 8) | readByte();
  const beatOffset = beatOffsetQ / TICKS_PER_BEAT;

  const bpm = Math.max(30, Math.min(300, (readByte() << 8) | readByte()));
  const timeIdx = readByte();
  const clefIdx = readByte();
  const timeSignature = TIME_SIGS[timeIdx] || '4/4';
  const clef = CLEFS[clefIdx] || 'sol';

  const titleLen = readByte();
  if (ptr.pos + titleLen > body.length) throw new Error('Dữ liệu QR sai độ dài tiêu đề.');
  const title = textDecoder.decode(body.subarray(ptr.pos, ptr.pos + titleLen)) || 'Bản nhạc QR';
  ptr.pos += titleLen;

  const noteCount = readVarint(body, ptr);
  if (noteCount > 4000) throw new Error('Số nốt trong QR không hợp lệ.');

  const notes: NotNhacMidi[] = [];
  let runningTick = 0;
  const stamp = Date.now().toString(36);

  for (let i = 0; i < noteCount; i++) {
    const deltaTick = readVarint(body, ptr);
    runningTick += deltaTick;
    const midi = readByte();
    const durTick = Math.max(1, readVarint(body, ptr));
    const meta = readByte();

    const velBucket = meta & 0x0f;
    const tieNext = (meta & 0x10) !== 0;
    const voice: 1 | 2 = (meta & 0x20) !== 0 ? 2 : 1;
    const hasLyric = (meta & 0x40) !== 0;

    let lyric: string | undefined;
    if (hasLyric) {
      const lLen = readByte();
      if (ptr.pos + lLen > body.length) throw new Error('Dữ liệu lời hát bị cắt cụt.');
      lyric = textDecoder.decode(body.subarray(ptr.pos, ptr.pos + lLen));
      ptr.pos += lLen;
    }

    notes.push({
      id: `qr_${songId}_p${pageNumber}_${i}_${stamp}`,
      cao_do_midi: Math.max(0, Math.min(127, midi)),
      vi_tri_phach: Number((runningTick / TICKS_PER_BEAT).toFixed(4)),
      do_dai_phach: Number((durTick / TICKS_PER_BEAT).toFixed(4)),
      luc_bam: Number(Math.max(0.15, Math.min(1, velBucket / 15)).toFixed(2)),
      ...(lyric ? { lyric } : {}),
      ...(tieNext ? { tieNext: true } : {}),
      ...(voice === 2 ? { voice: 2 } : {}),
    });
  }

  return {
    songId,
    title,
    bpm,
    timeSignature,
    clef,
    pageNumber,
    totalPages,
    beatOffset,
    notes,
  };
}

export function layUrlGocChoQr(): string {
  const origin = window.location.origin;
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${origin}${normalizedBase}`;
}

/**
 * Mã hóa 1 trang Sheet A4 thành chuỗi QR gọn (`TAV1` + deflate-raw).
 * - Khi `preferUrl = true`: tạo link `#s=<base64url>` để camera điện thoại quét mở thẳng web.
 * - Khi `preferUrl = false`: tạo chuỗi `TAV1:<base64url>` ngắn hơn để ăn thêm dung lượng.
 */
export async function maHoaTrangSheetRaQr(
  payload: TavSheetPagePayload,
  options: { preferUrl?: boolean; baseUrl?: string } = {}
): Promise<EncodedSheetQrResult> {
  const preferUrl = options.preferUrl !== false;
  const { body, hasLyrics } = serializePayloadBody(payload);
  const compressed = await deflateBytes(body);
  const useCompressed = compressed !== null && compressed.length < body.length;
  const packedBody = useCompressed ? compressed : body;

  let flags = 0;
  if (useCompressed) flags |= 0x01;
  if (hasLyrics) flags |= 0x02;
  if (payload.totalPages > 1) flags |= 0x04;

  const packet = new Uint8Array(MAGIC.length + 1 + packedBody.length);
  packet.set(MAGIC, 0);
  packet[4] = flags;
  packet.set(packedBody, 5);

  const encoded = bytesToBase64Url(packet);
  const baseUrl = options.baseUrl || layUrlGocChoQr();
  const code = preferUrl ? `${baseUrl}#s=${encoded}` : `TAV1:${encoded}`;
  const charLength = code.length;

  let level: 'tot' | 'hoi_day' | 'qua_tai' = 'tot';
  if (charLength > QR_MAX_CHARS) level = 'qua_tai';
  else if (charLength > QR_SAFE_URL_CHARS) level = 'hoi_day';

  return {
    code,
    rawBytes: packet.length,
    charLength,
    isUrl: preferUrl,
    level,
  };
}

/**
 * Giải mã chuỗi lấy từ mã QR hoặc từ `window.location.hash` (`#s=...`).
 */
export async function giaiMaChuoiQrSheet(raw: string): Promise<TavSheetPagePayload | null> {
  if (!raw || typeof raw !== 'string') return null;
  let token = raw.trim();

  const hashIdx = token.indexOf('#s=');
  if (hashIdx >= 0) {
    token = token.slice(hashIdx + 3);
    const ampIdx = token.indexOf('&');
    if (ampIdx >= 0) token = token.slice(0, ampIdx);
  } else if (token.startsWith('s=')) {
    token = token.slice(2);
  } else if (token.startsWith('TAV1:')) {
    token = token.slice(5);
  } else {
    return null;
  }

  if (!token || token.length < 10) return null;

  try {
    const packet = base64UrlToBytes(token);
    if (packet.length < 6) return null;
    for (let i = 0; i < MAGIC.length; i++) {
      if (packet[i] !== MAGIC[i]) return null;
    }
    const flags = packet[4];
    const isCompressed = (flags & 0x01) !== 0;
    const rawBody = packet.subarray(5);
    const body = isCompressed ? await inflateBytes(rawBody) : rawBody;
    return deserializePayloadBody(body);
  } catch {
    return null;
  }
}

/**
 * Ghép các trang Sheet cùng `songId` thành 1 bản nhạc liền mạch theo đúng thứ tự trang.
 * Loại trùng nếu người dùng kéo 2 ảnh của cùng 1 trang.
 */
export function ghepCacTrangSheet(pages: TavSheetPagePayload[]): MergedSheetResult {
  const byPage = new Map<number, TavSheetPagePayload>();
  for (const p of pages) {
    byPage.set(p.pageNumber, p);
  }

  const ordered = Array.from(byPage.values()).sort((a, b) => a.pageNumber - b.pageNumber);
  const first = ordered[0];
  const totalPages = ordered.reduce((mx, p) => Math.max(mx, p.totalPages), first.totalPages);
  const importedPages = ordered.map((p) => p.pageNumber);
  const missingPages: number[] = [];
  for (let i = 1; i <= totalPages; i++) {
    if (!byPage.has(i)) missingPages.push(i);
  }

  // Nếu chỉ nhập 1 trang lẻ (VD trang 2), kéo mốc về phách 0 để dễ nghe/chỉnh ngay;
  // nếu ghép nhiều trang, dùng beatOffset của trang đầu tiên làm mốc gốc.
  const baseBeatOffset = first.beatOffset;
  const mergedNotes: NotNhacMidi[] = [];
  const stamp = Date.now().toString(36);

  ordered.forEach((page) => {
    const shift = Math.max(0, page.beatOffset - baseBeatOffset);
    page.notes.forEach((n, idx) => {
      mergedNotes.push({
        ...n,
        id: `n_qr_${page.songId}_p${page.pageNumber}_${idx}_${stamp}`,
        vi_tri_phach: Number((shift + n.vi_tri_phach).toFixed(4)),
      });
    });
  });

  mergedNotes.sort((a, b) => a.vi_tri_phach - b.vi_tri_phach || a.cao_do_midi - b.cao_do_midi);

  return {
    songId: first.songId,
    title: first.title,
    bpm: first.bpm,
    timeSignature: first.timeSignature,
    clef: first.clef,
    notes: mergedNotes,
    importedPages,
    missingPages,
    totalPages,
  };
}
