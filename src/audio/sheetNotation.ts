import { NotNhacMidi } from '../types/project';

export type CheDoKhoaNhac = 'sol' | 'fa' | 'grand';
export type BuocLuongTuHienThi = 1 | 0.5 | 0.25; // 1/4, 1/8, 1/16 note (theo phách 4/4)
export type LoaiHinhNot = 'whole' | 'half' | 'quarter' | 'eighth' | 'sixteenth';

export interface SheetNoteSegment {
  segId: string;
  sourceId: string;
  midi: number;
  diatonicStep: number; // C4 = 28, D4 = 29, E4 = 30...
  accidental: '#' | null;
  staff: 'sol' | 'fa';
  voice: 1 | 2;
  startInMeasure: number; // tính theo phách
  durationBeats: number;
  shape: LoaiHinhNot;
  dotted: boolean;
  tieFromPrev: boolean;
  tieToNext: boolean;
  showLyric: boolean;
  lyric: string;
  x: number; // tọa độ X cục bộ trong ô nhịp (px)
  width: number; // độ rộng vùng chiếm (bao gồm chữ lời hát)
}

export interface SheetMeasureLayout {
  measureIndex: number; // 0-indexed
  measureNumber: number; // 1-indexed
  startBeat: number;
  durationBeats: number;
  notes: SheetNoteSegment[];
  width: number;
  x: number; // tọa độ X trong hệ khuông
}

export interface SheetSystemLayout {
  systemIndex: number;
  measures: SheetMeasureLayout[];
  width: number;
  y: number;
}

export interface SheetPageLayout {
  pageNumber: number;
  totalPages: number;
  systems: SheetSystemLayout[];
}

const PC_TO_DIATONIC: Array<{ offset: number; accidental: '#' | null }> = [
  { offset: 0, accidental: null }, // C
  { offset: 0, accidental: '#' },  // C#
  { offset: 1, accidental: null }, // D
  { offset: 1, accidental: '#' },  // D#
  { offset: 2, accidental: null }, // E
  { offset: 3, accidental: null }, // F
  { offset: 3, accidental: '#' },  // F#
  { offset: 4, accidental: null }, // G
  { offset: 4, accidental: '#' },  // G#
  { offset: 5, accidental: null }, // A
  { offset: 5, accidental: '#' },  // A#
  { offset: 6, accidental: null }, // B
];

export const STAFF_LINE_SPACING = 8.5; // khoảng cách giữa 2 dòng kẻ khuông (px)
export const STAFF_HALF_STEP = STAFF_LINE_SPACING / 2; // 1 bậc nốt (px)
export const STAFF_HEIGHT = STAFF_LINE_SPACING * 4; // 34px

// Bậc diatonic dòng kẻ dưới cùng (line 1) của mỗi khóa:
// Khóa Sol (G clef): E4 = 4 * 7 + 2 = 30
// Khóa Fa (F clef): G2 = 2 * 7 + 4 = 18
export const SOL_BOTTOM_STEP = 30;
export const FA_BOTTOM_STEP = 18;

export const A4_PAGE_WIDTH = 794;
export const A4_PAGE_HEIGHT = 1123;
export const A4_MARGIN_X = 48;
export const A4_CONTENT_WIDTH = A4_PAGE_WIDTH - A4_MARGIN_X * 2; // 698px
export const CLEF_HEADER_WIDTH = 58; // vùng khóa + số chỉ nhịp ở đầu mỗi hệ khuông

export function midiSangDiatonic(midi: number): { step: number; accidental: '#' | null } {
  const m = Math.max(24, Math.min(108, Math.round(midi)));
  const octave = Math.floor(m / 12) - 1;
  const pc = ((m % 12) + 12) % 12;
  const info = PC_TO_DIATONIC[pc];
  return { step: octave * 7 + info.offset, accidental: info.accidental };
}

/**
 * Đổi bậc diatonic sang tọa độ Y so với dòng kẻ TRÊN CÙNG (topLineY = 0) của khuông 5 dòng.
 */
export function tinhYTuDiatonic(step: number, staff: 'sol' | 'fa', topLineY: number): number {
  const bottomStep = staff === 'sol' ? SOL_BOTTOM_STEP : FA_BOTTOM_STEP;
  const bottomLineY = topLineY + STAFF_HEIGHT;
  return bottomLineY - (step - bottomStep) * STAFF_HALF_STEP;
}

/**
 * Tính các dòng kẻ phụ (ledger lines) cần vẽ cho nốt vượt ngoài khuông 5 dòng.
 */
export function tinhDongKePhu(step: number, staff: 'sol' | 'fa'): number[] {
  const bottomStep = staff === 'sol' ? SOL_BOTTOM_STEP : FA_BOTTOM_STEP;
  const topStep = bottomStep + 8; // dòng kẻ thứ 5
  const lines: number[] = [];
  if (step < bottomStep) {
    for (let s = bottomStep - 2; s >= step; s -= 2) lines.push(s);
  } else if (step > topStep) {
    for (let s = topStep + 2; s <= step; s += 2) lines.push(s);
  }
  return lines;
}

export function phanTichHinhNot(beats: number): { shape: LoaiHinhNot; dotted: boolean } {
  if (beats >= 3.5) return { shape: 'whole', dotted: false };
  if (beats >= 2.6) return { shape: 'half', dotted: true };
  if (beats >= 1.75) return { shape: 'half', dotted: false };
  if (beats >= 1.25) return { shape: 'quarter', dotted: true };
  if (beats >= 0.8) return { shape: 'quarter', dotted: false };
  if (beats >= 0.65) return { shape: 'eighth', dotted: true };
  if (beats >= 0.37) return { shape: 'eighth', dotted: false };
  return { shape: 'sixteenth', dotted: false };
}

function uocLuongDoRongLoi(lyric: string): number {
  if (!lyric) return 0;
  return lyric.trim().length * 6.9 + 14;
}

/**
 * Chuyển danh sách nốt MIDI gốc sang cấu trúc ô nhịp + hệ khuông + trang A4.
 * Lưu ý: KHÔNG chỉnh sửa mảng nốt gốc (lượng tử hóa chỉ áp dụng ở tầng hiển thị).
 */
export function dungBanNhacSheet(
  rawNotes: NotNhacMidi[],
  options: {
    nhipPhach: '4/4' | '3/4' | '6/8';
    clef: CheDoKhoaNhac;
    quantizeStep: BuocLuongTuHienThi;
    cheDoA4: boolean;
    maxSystemWidth?: number;
  }
): {
  measures: SheetMeasureLayout[];
  pages: SheetPageLayout[];
  totalMeasures: number;
} {
  const measureBeats =
    options.nhipPhach === '3/4' ? 3 : options.nhipPhach === '6/8' ? 3 : 4;
  const qStep = options.quantizeStep || 0.5;
  const snap = (v: number) => Math.max(0, Math.round(v / qStep) * qStep);

  // Tạo bản sao hiển thị đã lượng tử hóa (không chạm vào micro-timing/Swing thật)
  const displayNotes = [...rawNotes]
    .map((n) => ({
      src: n,
      qStart: snap(n.vi_tri_phach),
      qDur: Math.max(qStep, snap(n.do_dai_phach)),
    }))
    .sort((a, b) => a.qStart - b.qStart || a.src.cao_do_midi - b.src.cao_do_midi);

  const maxEnd = displayNotes.reduce(
    (mx, d) => Math.max(mx, d.qStart + d.qDur),
    measureBeats * 2
  );
  const totalMeasures = Math.max(2, Math.ceil(maxEnd / measureBeats));

  const measures: SheetMeasureLayout[] = Array.from({ length: totalMeasures }, (_, i) => ({
    measureIndex: i,
    measureNumber: i + 1,
    startBeat: i * measureBeats,
    durationBeats: measureBeats,
    notes: [],
    width: 140,
    x: 0,
  }));

  // Tách nốt qua vạch nhịp & gán cờ tieFromPrev / tieToNext
  for (const item of displayNotes) {
    const { src, qStart, qDur } = item;
    const { step, accidental } = midiSangDiatonic(src.cao_do_midi);
    const staff: 'sol' | 'fa' =
      options.clef === 'sol'
        ? 'sol'
        : options.clef === 'fa'
        ? 'fa'
        : src.voice === 2
        ? 'fa'
        : src.voice === 1
        ? 'sol'
        : src.cao_do_midi < 60
        ? 'fa'
        : 'sol';
    const voice: 1 | 2 = src.voice ?? (staff === 'fa' ? 2 : 1);

    let remaining = qDur;
    let curBeat = qStart;
    let segIdx = 0;

    while (remaining > 0.01) {
      const mIdx = Math.floor(curBeat / measureBeats);
      if (mIdx >= totalMeasures) break;
      const mEnd = (mIdx + 1) * measureBeats;
      const chunkDur = Math.min(remaining, mEnd - curBeat);
      const isLastChunk = remaining - chunkDur <= 0.01;
      const shapeInfo = phanTichHinhNot(chunkDur);

      measures[mIdx].notes.push({
        segId: `${src.id}_s${segIdx}`,
        sourceId: src.id,
        midi: src.cao_do_midi,
        diatonicStep: step,
        accidental,
        staff,
        voice,
        startInMeasure: Number((curBeat - mIdx * measureBeats).toFixed(3)),
        durationBeats: Number(chunkDur.toFixed(3)),
        shape: shapeInfo.shape,
        dotted: shapeInfo.dotted,
        tieFromPrev: segIdx > 0,
        tieToNext: !isLastChunk || Boolean(src.tieNext),
        showLyric: segIdx === 0 && Boolean(src.lyric && src.lyric.trim()),
        lyric: segIdx === 0 ? (src.lyric || '').trim() : '',
        x: 0,
        width: 0,
      });

      remaining -= chunkDur;
      curBeat += chunkDur;
      segIdx++;
    }
  }

  // Sắp xếp nốt & tự giãn chiều rộng ô nhịp theo độ dài lời hát tiếng Việt để KHÔNG đè chữ
  for (const m of measures) {
    m.notes.sort((a, b) => a.startInMeasure - b.startInMeasure || a.midi - b.midi);

    if (m.notes.length === 0) {
      m.width = 112;
      continue;
    }

    // Nhóm theo mốc startInMeasure (nốt hợp âm xếp cùng cột X)
    const timeSlots: Array<{ beat: number; segs: SheetNoteSegment[] }> = [];
    for (const seg of m.notes) {
      const last = timeSlots[timeSlots.length - 1];
      if (last && Math.abs(last.beat - seg.startInMeasure) < 0.01) {
        last.segs.push(seg);
      } else {
        timeSlots.push({ beat: seg.startInMeasure, segs: [seg] });
      }
    }

    let cursorX = 20;
    let prevBeat = 0;
    for (let i = 0; i < timeSlots.length; i++) {
      const slot = timeSlots[i];
      const beatGap = Math.max(0, slot.beat - prevBeat);
      if (i > 0) {
        cursorX += Math.max(26, beatGap * 32);
      } else if (slot.beat > 0.05) {
        cursorX += Math.min(36, slot.beat * 18);
      }

      const maxLyricW = slot.segs.reduce(
        (mx, s) => Math.max(mx, s.showLyric ? uocLuongDoRongLoi(s.lyric) : 0),
        0
      );
      const slotMinW = Math.max(28, maxLyricW);
      const noteCenterX = cursorX + slotMinW / 2;

      for (const s of slot.segs) {
        s.x = noteCenterX;
        s.width = slotMinW;
      }

      cursorX += slotMinW;
      prevBeat = slot.beat;
    }

    // Đảm bảo có khoảng đệm bên phải đủ thoáng cho vạch nhịp
    m.width = Math.max(128, Math.ceil(cursorX + 16));
  }

  // Dàn hệ khuông (wrapping) cho trang A4 hoặc cuộn ngang liên tục
  const targetWidth = options.cheDoA4
    ? options.maxSystemWidth || A4_CONTENT_WIDTH
    : Number.MAX_SAFE_INTEGER;
  const usableMeasuresWidth = Math.max(260, targetWidth - CLEF_HEADER_WIDTH);

  const systemRowHeight = options.clef === 'grand' ? 168 : 112;
  const firstPageSystemsCap = options.clef === 'grand' ? 5 : 7;
  const nextPageSystemsCap = options.clef === 'grand' ? 5 : 8;

  const allSystems: SheetSystemLayout[] = [];
  let curRow: SheetMeasureLayout[] = [];
  let curRowWidth = 0;

  for (const m of measures) {
    const fits = curRow.length === 0 || curRowWidth + m.width <= usableMeasuresWidth;
    if (!fits) {
      // Giãn nhẹ các ô nhịp để căn đều lề phải chuẩn trang A4
      const scale =
        options.cheDoA4 && curRowWidth > 0 ? usableMeasuresWidth / curRowWidth : 1;
      let runX = CLEF_HEADER_WIDTH;
      const stretched = curRow.map((rm) => {
        const nw = rm.width * scale;
        const scaledNotes = rm.notes.map((n) => ({
          ...n,
          x: n.x * scale,
          width: n.width * scale,
        }));
        const out: SheetMeasureLayout = {
          ...rm,
          x: runX,
          width: nw,
          notes: scaledNotes,
        };
        runX += nw;
        return out;
      });
      allSystems.push({
        systemIndex: allSystems.length,
        measures: stretched,
        width: runX,
        y: 0,
      });
      curRow = [m];
      curRowWidth = m.width;
    } else {
      curRow.push(m);
      curRowWidth += m.width;
    }
  }

  if (curRow.length > 0) {
    const shouldStretch = options.cheDoA4 && curRow.length >= 2 && curRowWidth > usableMeasuresWidth * 0.72;
    const scale = shouldStretch ? usableMeasuresWidth / curRowWidth : 1;
    let runX = CLEF_HEADER_WIDTH;
    const finalRow = curRow.map((rm) => {
      const nw = rm.width * scale;
      const scaledNotes = rm.notes.map((n) => ({
        ...n,
        x: n.x * scale,
        width: n.width * scale,
      }));
      const out: SheetMeasureLayout = {
        ...rm,
        x: runX,
        width: nw,
        notes: scaledNotes,
      };
      runX += nw;
      return out;
    });
    allSystems.push({
      systemIndex: allSystems.length,
      measures: finalRow,
      width: runX,
      y: 0,
    });
  }

  // Gom các hệ khuông thành từng trang A4
  const pages: SheetPageLayout[] = [];
  if (!options.cheDoA4) {
    pages.push({
      pageNumber: 1,
      totalPages: 1,
      systems: allSystems.map((sys, idx) => ({ ...sys, y: idx * systemRowHeight })),
    });
  } else {
    let idx = 0;
    let pageNum = 1;
    while (idx < allSystems.length) {
      const cap = pageNum === 1 ? firstPageSystemsCap : nextPageSystemsCap;
      const slice = allSystems.slice(idx, idx + cap).map((sys, si) => ({
        ...sys,
        y: si * systemRowHeight,
      }));
      pages.push({ pageNumber: pageNum, totalPages: 0, systems: slice });
      idx += cap;
      pageNum++;
    }
    const total = pages.length;
    pages.forEach((p) => {
      p.totalPages = total;
    });
  }

  return { measures, pages, totalMeasures };
}
