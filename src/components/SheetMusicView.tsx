import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  FileText,
  ImageUp,
  PanelRightOpen,
  Plus,
  Printer,
  QrCode,
  ScrollText,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { BoTongHopSong, NotNhacMidi } from '../types/project';
import {
  A4_CONTENT_WIDTH,
  A4_PAGE_WIDTH,
  BuocLuongTuHienThi,
  CLEF_HEADER_WIDTH,
  CheDoKhoaNhac,
  FA_BOTTOM_STEP,
  SOL_BOTTOM_STEP,
  STAFF_HALF_STEP,
  STAFF_HEIGHT,
  STAFF_LINE_SPACING,
  SheetMeasureLayout,
  SheetNoteSegment,
  SheetSystemLayout,
  dungBanNhacSheet,
  tinhDongKePhu,
  tinhYTuDiatonic,
} from '../audio/sheetNotation';
import { audioEngine } from '../audio/audioEngine';
import { midiSangTenNot } from '../audio/scaleUtils';
import { xuatClipRaMusicXml } from '../audio/midiFileIO';
import { taiXuongFile } from '../storage/localStore';
import { SheetQrExportModal } from './SheetQrExportModal';

interface SheetMusicViewProps {
  tieuDeBai: string;
  tenClip: string;
  bpm: number;
  nhipPhach: '4/4' | '3/4' | '6/8';
  notes: NotNhacMidi[];
  synth: BoTongHopSong;
  onCapNhatNotNhac: (notes: NotNhacMidi[]) => void;
  onNhapMidiFile?: (file: File) => void;
  onNhapMusicXmlFile?: (file: File) => void;
  onNhapQrImages?: (files: File[]) => void;
  onXuatClipMidi?: () => void;
  moPdfDoiChieu?: boolean;
  onTogglePdfDoiChieu?: () => void;
}

const SOL_TOP_Y = 24;
const GRAND_SOL_TOP_Y = 22;
const GRAND_FA_TOP_Y = 82;

function renderKhuong5Dong(
  xStart: number,
  width: number,
  topY: number,
  stroke = '#1F2937'
) {
  return Array.from({ length: 5 }).map((_, i) => (
    <line
      key={`line_${topY}_${i}`}
      x1={xStart}
      y1={topY + i * STAFF_LINE_SPACING}
      x2={xStart + width}
      y2={topY + i * STAFF_LINE_SPACING}
      stroke={stroke}
      strokeWidth={0.9}
    />
  ));
}

function renderTimeSignature(
  x: number,
  topY: number,
  nhipPhach: '4/4' | '3/4' | '6/8'
) {
  const [top, bottom] = nhipPhach.split('/');
  return (
    <g fill="#111827" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700">
      <text x={x} y={topY + STAFF_LINE_SPACING * 1.85} fontSize={15} textAnchor="middle">
        {top}
      </text>
      <text x={x} y={topY + STAFF_LINE_SPACING * 3.85} fontSize={15} textAnchor="middle">
        {bottom}
      </text>
    </g>
  );
}

function renderClefGlyph(staff: 'sol' | 'fa', x: number, topY: number) {
  if (staff === 'sol') {
    return (
      <text
        x={x}
        y={topY + STAFF_HEIGHT + 2}
        fontSize={44}
        fill="#111827"
        fontFamily="'Noto Music', 'Bravura', 'Apple Symbols', 'Segoe UI Symbol', serif"
      >
        𝄞
      </text>
    );
  }
  return (
    <text
      x={x}
      y={topY + STAFF_HEIGHT - 4}
      fontSize={34}
      fill="#111827"
      fontFamily="'Noto Music', 'Bravura', 'Apple Symbols', 'Segoe UI Symbol', serif"
    >
      𝄢
    </text>
  );
}

export const SheetMusicView: React.FC<SheetMusicViewProps> = React.memo(({
  tieuDeBai,
  tenClip,
  bpm,
  nhipPhach,
  notes,
  synth,
  onCapNhatNotNhac,
  onNhapMidiFile,
  onNhapMusicXmlFile,
  onNhapQrImages,
  onXuatClipMidi,
  moPdfDoiChieu = false,
  onTogglePdfDoiChieu,
}) => {
  const [clef, setClef] = useState<CheDoKhoaNhac>('sol');
  const [quantizeStep, setQuantizeStep] = useState<BuocLuongTuHienThi>(0.5);
  const [cheDoA4, setCheDoA4] = useState(true);
  const [cheDoThemNot, setCheDoThemNot] = useState(false);
  const [moXuatQrModal, setMoXuatQrModal] = useState(false);
  const pageRefs = useRef<Map<number, HTMLElement>>(new Map());
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [lyricDraft, setLyricDraft] = useState('');
  const [draftNotes, setDraftNotes] = useState<NotNhacMidi[] | null>(null);
  const draftNotesRef = useRef<NotNhacMidi[] | null>(null);
  draftNotesRef.current = draftNotes;
  const dragRef = useRef<{
    noteId: string;
    startX: number;
    startY: number;
    origBeat: number;
    origMidi: number;
    lastPreviewMidi: number;
    moved: boolean;
  } | null>(null);

  const activeNotes = draftNotes ?? notes;

  const sortedSourceNotes = useMemo(
    () =>
      [...activeNotes].sort(
        (a, b) => a.vi_tri_phach - b.vi_tri_phach || a.cao_do_midi - b.cao_do_midi
      ),
    [activeNotes]
  );

  const selectedSourceNote = useMemo(
    () => sortedSourceNotes.find((n) => n.id === selectedNoteId) || null,
    [sortedSourceNotes, selectedNoteId]
  );

  const layout = useMemo(
    () =>
      dungBanNhacSheet(activeNotes, {
        nhipPhach,
        clef,
        quantizeStep,
        cheDoA4,
        maxSystemWidth: A4_CONTENT_WIDTH,
      }),
    [activeNotes, nhipPhach, clef, quantizeStep, cheDoA4]
  );

  const luuLoiNot = (advanceNext: boolean) => {
    if (!selectedSourceNote) return;
    const trimmed = lyricDraft.trim();
    const nextNotes = notes.map((n) => {
      if (n.id !== selectedSourceNote.id) return n;
      const updated: NotNhacMidi = { ...n };
      if (trimmed) updated.lyric = trimmed;
      else delete updated.lyric;
      return updated;
    });
    onCapNhatNotNhac(nextNotes);

    if (advanceNext) {
      const idx = sortedSourceNotes.findIndex((n) => n.id === selectedSourceNote.id);
      const nextSrc = sortedSourceNotes[idx + 1];
      if (nextSrc) {
        setSelectedNoteId(nextSrc.id);
        setLyricDraft(nextSrc.lyric || '');
        void audioEngine
          .khoiTao()
          .then(() =>
            audioEngine.phatNotSynth(
              nextSrc.cao_do_midi,
              synth,
              0.28,
              nextSrc.luc_bam ?? 0.85
            )
          );
      }
    }
  };

  const toggleTie = () => {
    if (!selectedSourceNote) return;
    const nextNotes = notes.map((n) =>
      n.id === selectedSourceNote.id ? { ...n, tieNext: !n.tieNext } : n
    );
    onCapNhatNotNhac(nextNotes);
  };

  const setVoice = (v: 1 | 2) => {
    if (!selectedSourceNote) return;
    const nextNotes = notes.map((n) =>
      n.id === selectedSourceNote.id ? { ...n, voice: v } : n
    );
    onCapNhatNotNhac(nextNotes);
  };

  const suaNotDangChon = (patch: (n: NotNhacMidi) => NotNhacMidi, audition = true) => {
    if (!selectedSourceNote) return;
    let nextMidi = selectedSourceNote.cao_do_midi;
    const nextNotes = notes.map((n) => {
      if (n.id !== selectedSourceNote.id) return n;
      const updated = patch(n);
      nextMidi = updated.cao_do_midi;
      return updated;
    });
    onCapNhatNotNhac(nextNotes);
    if (audition) {
      void audioEngine
        .khoiTao()
        .then(() => audioEngine.phatNotSynth(nextMidi, synth, 0.25, selectedSourceNote.luc_bam ?? 0.85));
    }
  };

  const xoaNotDangChon = () => {
    if (!selectedSourceNote) return;
    onCapNhatNotNhac(notes.filter((n) => n.id !== selectedSourceNote.id));
    setSelectedNoteId(null);
  };

  const themNotTaiKhuong = (
    e: React.MouseEvent<SVGRectElement>,
    m: SheetMeasureLayout,
    staff: 'sol' | 'fa',
    staffTopY: number
  ) => {
    if (!cheDoThemNot && !e.shiftKey) return;
    e.stopPropagation();
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const local = pt.matrixTransform(ctm.inverse());

    const bottomStep = staff === 'sol' ? SOL_BOTTOM_STEP : FA_BOTTOM_STEP;
    const bottomLineY = staffTopY + STAFF_HEIGHT;
    const diatonicStep = Math.round((bottomLineY - local.y) / STAFF_HALF_STEP) + bottomStep;
    const DIATONIC_PC = [0, 2, 4, 5, 7, 9, 11];
    const octave = Math.floor(diatonicStep / 7);
    const stepInOct = ((diatonicStep % 7) + 7) % 7;
    const midi = Math.max(24, Math.min(96, (octave + 1) * 12 + DIATONIC_PC[stepInOct]));

    const ratioX = Math.max(0, Math.min(0.95, (local.x - m.x) / Math.max(1, m.width)));
    const rawBeat = m.startBeat + ratioX * m.durationBeats;
    const beat = Math.max(0, Math.round(rawBeat / quantizeStep) * quantizeStep);

    const newNote: NotNhacMidi = {
      id: `sh_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      cao_do_midi: midi,
      vi_tri_phach: Number(beat.toFixed(3)),
      do_dai_phach: Math.max(0.5, quantizeStep),
      luc_bam: 0.85,
      voice: staff === 'fa' ? 2 : 1,
    };
    onCapNhatNotNhac([...notes, newNote]);
    setSelectedNoteId(newNote.id);
    setLyricDraft('');
    void audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(midi, synth, 0.3, 0.85));
  };

  const xuatMusicXml = () => {
    const xml = xuatClipRaMusicXml(notes, {
      tieuDe: tenClip || tieuDeBai || 'Thanh Âm Việt',
      bpm,
      nhipPhach,
      clef,
      quantizeStep,
    });
    const slug =
      (tenClip || tieuDeBai || 'sheet_thanh_am')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'sheet_thanh_am';
    taiXuongFile(
      new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml;charset=utf-8' }),
      `${slug}.musicxml`
    );
  };

  const renderNoteSegment = (
    seg: SheetNoteSegment,
    mX: number,
    staffTopY: number,
    lyricY: number
  ) => {
    const cx = mX + seg.x;
    const cy = tinhYTuDiatonic(seg.diatonicStep, seg.staff, staffTopY);
    const middleStep = seg.staff === 'sol' ? 34 : 22;
    const stemUp = seg.diatonicStep < middleStep;
    const isHollow = seg.shape === 'whole' || seg.shape === 'half';
    const hasStem = seg.shape !== 'whole';
    const hasFlag1 = seg.shape === 'eighth' || seg.shape === 'sixteenth';
    const hasFlag2 = seg.shape === 'sixteenth';
    const ledgerSteps = tinhDongKePhu(seg.diatonicStep, seg.staff);
    const isSel = selectedNoteId === seg.sourceId;

    const noteColor = isSel ? '#DA251D' : '#111827';
    const stemX = stemUp ? cx + 4.9 : cx - 4.9;
    const stemY2 = stemUp ? cy - 26 : cy + 26;

    return (
      <g
        key={seg.segId}
        onPointerDown={(e) => {
          e.stopPropagation();
          const src = sortedSourceNotes.find((n) => n.id === seg.sourceId);
          if (!src) return;
          setSelectedNoteId(src.id);
          setLyricDraft(src.lyric || '');
          void audioEngine
            .khoiTao()
            .then(() =>
              audioEngine.phatNotSynth(src.cao_do_midi, synth, 0.25, src.luc_bam ?? 0.85)
            );
          dragRef.current = {
            noteId: src.id,
            startX: e.clientX,
            startY: e.clientY,
            origBeat: src.vi_tri_phach,
            origMidi: src.cao_do_midi,
            lastPreviewMidi: src.cao_do_midi,
            moved: false,
          };
          (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.noteId !== seg.sourceId) return;
          const dx = e.clientX - drag.startX;
          const dy = e.clientY - drag.startY;
          if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
            drag.moved = true;
          }
          if (!drag.moved) return;
          const deltaSteps = Math.round(-dy / 7);
          const nextMidi = Math.max(24, Math.min(96, drag.origMidi + deltaSteps));
          const deltaBeats = Math.round(dx / 24) * quantizeStep;
          const nextBeat = Math.max(0, Number((drag.origBeat + deltaBeats).toFixed(3)));
          if (nextMidi !== drag.lastPreviewMidi) {
            drag.lastPreviewMidi = nextMidi;
            void audioEngine
              .khoiTao()
              .then(() => audioEngine.phatNotSynth(nextMidi, synth, 0.14, 0.75));
          }
          setDraftNotes(
            notes.map((n) =>
              n.id === drag.noteId
                ? { ...n, cao_do_midi: nextMidi, vi_tri_phach: nextBeat }
                : n
            )
          );
        }}
        onPointerUp={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.noteId !== seg.sourceId) return;
          if ((e.currentTarget as SVGGElement).hasPointerCapture(e.pointerId)) {
            (e.currentTarget as SVGGElement).releasePointerCapture(e.pointerId);
          }
          if (drag.moved && draftNotesRef.current) {
            onCapNhatNotNhac(draftNotesRef.current);
          }
          setDraftNotes(null);
          dragRef.current = null;
        }}
        className="cursor-grab active:cursor-grabbing group"
      >
        <title>
          {midiSangTenNot(seg.midi, true)}
          {seg.lyric ? ` · "${seg.lyric}"` : ''} — Bấm để sửa · Kéo lên/xuống đổi cao độ · Kéo trái/phải dịch nhịp
        </title>

        {/* Vùng click rộng để chọn nốt dễ dàng trên cả desktop & cảm ứng */}
        <rect
          x={cx - 12}
          y={cy - 14}
          width={24}
          height={28}
          fill="transparent"
        />

        {/* Dòng kẻ phụ (ledger lines) */}
        {ledgerSteps.map((ls) => {
          const ly = tinhYTuDiatonic(ls, seg.staff, staffTopY);
          return (
            <line
              key={`led_${ls}`}
              x1={cx - 9}
              y1={ly}
              x2={cx + 9}
              y2={ly}
              stroke={noteColor}
              strokeWidth={1}
            />
          );
        })}

        {/* Vòng sáng nhỏ khi đang chọn nốt */}
        {isSel && (
          <circle cx={cx} cy={cy} r={8.5} fill="rgba(255, 205, 0, 0.35)" stroke="#DA251D" strokeWidth={1.2} />
        )}

        {/* Dấu thăng (#) */}
        {seg.accidental === '#' && (
          <text
            x={cx - 11.5}
            y={cy + 4}
            fontSize={13}
            fill={noteColor}
            fontFamily="Georgia, serif"
          >
            ♯
          </text>
        )}

        {/* Đầu nốt (Notehead) */}
        <ellipse
          cx={cx}
          cy={cy}
          rx={5.6}
          ry={4.1}
          transform={seg.shape === 'whole' ? undefined : `rotate(-18 ${cx} ${cy})`}
          fill={isHollow ? '#FFFFFF' : noteColor}
          stroke={noteColor}
          strokeWidth={isHollow ? 1.65 : 0.8}
        />

        {/* Chấm dôi (Dotted note) */}
        {seg.dotted && <circle cx={cx + 9.5} cy={cy - 1.5} r={1.8} fill={noteColor} />}

        {/* Đuôi nốt (Stem) */}
        {hasStem && (
          <line x1={stemX} y1={cy} x2={stemX} y2={stemY2} stroke={noteColor} strokeWidth={1.15} />
        )}

        {/* Móc đơn / móc kép (Flags) */}
        {hasFlag1 && (
          <path
            d={
              stemUp
                ? `M ${stemX} ${stemY2} C ${stemX + 8} ${stemY2 + 4}, ${stemX + 7} ${stemY2 + 12}, ${stemX + 4} ${stemY2 + 16}`
                : `M ${stemX} ${stemY2} C ${stemX + 8} ${stemY2 - 4}, ${stemX + 7} ${stemY2 - 12}, ${stemX + 4} ${stemY2 - 16}`
            }
            fill="none"
            stroke={noteColor}
            strokeWidth={1.35}
          />
        )}
        {hasFlag2 && (
          <path
            d={
              stemUp
                ? `M ${stemX} ${stemY2 + 6} C ${stemX + 7} ${stemY2 + 10}, ${stemX + 6} ${stemY2 + 16}, ${stemX + 3.5} ${stemY2 + 20}`
                : `M ${stemX} ${stemY2 - 6} C ${stemX + 7} ${stemY2 - 10}, ${stemX + 6} ${stemY2 - 16}, ${stemX + 3.5} ${stemY2 - 20}`
            }
            fill="none"
            stroke={noteColor}
            strokeWidth={1.35}
          />
        )}

        {/* Dấu nối âm (Tie curve) */}
        {seg.tieToNext && (
          <path
            d={`M ${cx + 5} ${cy + 5} Q ${cx + 19} ${cy + 14}, ${cx + 32} ${cy + 5}`}
            fill="none"
            stroke={noteColor}
            strokeWidth={1.15}
          />
        )}

        {/* Lời hát tiếng Việt bên dưới khuông */}
        {seg.showLyric && (
          <text
            x={cx}
            y={lyricY}
            fontSize={10.5}
            fontWeight={isSel ? 700 : 500}
            fill={isSel ? '#B91C1C' : '#1F2937'}
            textAnchor="middle"
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
          >
            {seg.lyric}
          </text>
        )}
      </g>
    );
  };

  const renderSystem = (sys: SheetSystemLayout) => {
    const isGrand = clef === 'grand';
    const topY = isGrand ? GRAND_SOL_TOP_Y : SOL_TOP_Y;
    const totalStaffH = isGrand ? GRAND_FA_TOP_Y + STAFF_HEIGHT - GRAND_SOL_TOP_Y : STAFF_HEIGHT;
    const lyricY = isGrand ? GRAND_FA_TOP_Y + STAFF_HEIGHT + 24 : SOL_TOP_Y + STAFF_HEIGHT + 26;
    const sysH = isGrand ? 160 : 104;

    return (
      <svg
        key={`sys_${sys.systemIndex}`}
        data-sheet-svg={sys.systemIndex}
        width={cheDoA4 ? A4_CONTENT_WIDTH : Math.max(A4_CONTENT_WIDTH, sys.width + 20)}
        height={sysH}
        viewBox={`0 0 ${cheDoA4 ? A4_CONTENT_WIDTH : Math.max(A4_CONTENT_WIDTH, sys.width + 20)} ${sysH}`}
        className="block overflow-visible"
      >
        {/* Vạch đứng nối đầu hệ khuông */}
        <line
          x1={0.5}
          y1={topY}
          x2={0.5}
          y2={topY + totalStaffH}
          stroke="#111827"
          strokeWidth={isGrand ? 2.2 : 1.2}
        />

        {/* Dấu ngoặc nhọn đơn giản cho Grand Staff */}
        {isGrand && (
          <path
            d={`M -2 ${topY} C -11 ${topY + totalStaffH * 0.28}, -1 ${topY + totalStaffH * 0.44}, -9 ${topY + totalStaffH * 0.5} C -1 ${topY + totalStaffH * 0.56}, -11 ${topY + totalStaffH * 0.72}, -2 ${topY + totalStaffH}`}
            fill="none"
            stroke="#111827"
            strokeWidth={1.6}
          />
        )}

        {/* Phần đầu hệ: khuông, khóa & số chỉ nhịp */}
        {isGrand ? (
          <>
            {renderKhuong5Dong(0, CLEF_HEADER_WIDTH, GRAND_SOL_TOP_Y)}
            {renderKhuong5Dong(0, CLEF_HEADER_WIDTH, GRAND_FA_TOP_Y)}
            {renderClefGlyph('sol', 7, GRAND_SOL_TOP_Y)}
            {renderClefGlyph('fa', 7, GRAND_FA_TOP_Y)}
            {sys.systemIndex === 0 && (
              <>
                {renderTimeSignature(44, GRAND_SOL_TOP_Y, nhipPhach)}
                {renderTimeSignature(44, GRAND_FA_TOP_Y, nhipPhach)}
              </>
            )}
          </>
        ) : (
          <>
            {renderKhuong5Dong(0, CLEF_HEADER_WIDTH, SOL_TOP_Y)}
            {renderClefGlyph(clef, 7, SOL_TOP_Y)}
            {sys.systemIndex === 0 && renderTimeSignature(44, SOL_TOP_Y, nhipPhach)}
          </>
        )}

        {/* Từng ô nhịp */}
        {sys.measures.map((m: SheetMeasureLayout) => {
          const isFinalBar = m.measureNumber === layout.totalMeasures;
          return (
            <g key={`m_${m.measureNumber}`}>
              {/* Số ô nhịp nhỏ ở đầu ô */}
              <text
                x={m.x + 2}
                y={topY - 7}
                fontSize={8.5}
                fill="#6B7280"
                fontFamily="'JetBrains Mono', monospace"
              >
                {m.measureNumber}
              </text>

              {isGrand ? (
                <>
                  {renderKhuong5Dong(m.x, m.width, GRAND_SOL_TOP_Y)}
                  {renderKhuong5Dong(m.x, m.width, GRAND_FA_TOP_Y)}
                  <rect
                    x={m.x}
                    y={GRAND_SOL_TOP_Y - 12}
                    width={m.width}
                    height={STAFF_HEIGHT + 24}
                    fill="transparent"
                    className={cheDoThemNot ? 'cursor-crosshair' : ''}
                    onClick={(e) => themNotTaiKhuong(e, m, 'sol', GRAND_SOL_TOP_Y)}
                  />
                  <rect
                    x={m.x}
                    y={GRAND_FA_TOP_Y - 12}
                    width={m.width}
                    height={STAFF_HEIGHT + 24}
                    fill="transparent"
                    className={cheDoThemNot ? 'cursor-crosshair' : ''}
                    onClick={(e) => themNotTaiKhuong(e, m, 'fa', GRAND_FA_TOP_Y)}
                  />
                </>
              ) : (
                <>
                  {renderKhuong5Dong(m.x, m.width, SOL_TOP_Y)}
                  <rect
                    x={m.x}
                    y={SOL_TOP_Y - 14}
                    width={m.width}
                    height={STAFF_HEIGHT + 28}
                    fill="transparent"
                    className={cheDoThemNot ? 'cursor-crosshair' : ''}
                    onClick={(e) => themNotTaiKhuong(e, m, clef, SOL_TOP_Y)}
                  />
                </>
              )}

              {/* Vạch nhịp kết thúc ô */}
              <line
                x1={m.x + m.width}
                y1={topY}
                x2={m.x + m.width}
                y2={topY + totalStaffH}
                stroke="#111827"
                strokeWidth={isFinalBar ? 1.2 : 0.9}
              />
              {isFinalBar && (
                <line
                  x1={m.x + m.width - 3.5}
                  y1={topY}
                  x2={m.x + m.width - 3.5}
                  y2={topY + totalStaffH}
                  stroke="#111827"
                  strokeWidth={2.2}
                />
              )}

              {/* Dấu lặng tròn nếu ô trống */}
              {m.notes.length === 0 && (
                <rect
                  x={m.x + m.width / 2 - 5}
                  y={topY + STAFF_LINE_SPACING + 0.5}
                  width={10}
                  height={4}
                  fill="#1F2937"
                />
              )}

              {/* Các nốt nhạc trong ô */}
              {m.notes.map((seg) =>
                renderNoteSegment(
                  seg,
                  m.x,
                  isGrand
                    ? seg.staff === 'fa'
                      ? GRAND_FA_TOP_Y
                      : GRAND_SOL_TOP_Y
                    : SOL_TOP_Y,
                  lyricY
                )
              )}
            </g>
          );
        })}
      </svg>
    );
  };

  return (
    <div className="flex flex-col h-full bg-[#0C0E12] overflow-hidden">
      {/* Thanh công cụ Sheet / Ký Âm (ẩn khi in PDF A4) */}
      <div className="print-hidden flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#232834] bg-[#14171E] shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Chọn khóa nhạc */}
          <div className="flex items-center gap-0.5 rounded-md bg-[#0C0E12] p-0.5 border border-[#252A36]">
            {(
              [
                { id: 'sol', label: 'Khóa Sol' },
                { id: 'fa', label: 'Khóa Fa' },
                { id: 'grand', label: 'Grand (Sol+Fa)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setClef(opt.id)}
                className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                  clef === opt.id
                    ? 'bg-[#4B5E3B]/55 text-[#FFCD00]'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Lượng tử hiển thị (không chạm micro-timing gốc) */}
          <div
            className="flex items-center gap-0.5 rounded-md bg-[#0C0E12] p-0.5 border border-[#252A36]"
            title="Chỉ lượng tử hóa hình vẽ nốt trên khuông nhạc, giữ nguyên micro-timing/Swing thật của clip"
          >
            <span className="px-1.5 text-[10px] text-slate-500">Hiển thị:</span>
            {(
              [
                { v: 1, label: '1/4' },
                { v: 0.5, label: '1/8' },
                { v: 0.25, label: '1/16' },
              ] as const
            ).map((q) => (
              <button
                key={q.v}
                type="button"
                onClick={() => setQuantizeStep(q.v)}
                className={`px-1.5 py-1 rounded text-[11px] font-mono-tabular ${
                  quantizeStep === q.v
                    ? 'bg-[#252C3D] text-[#FFCD00] font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>

          {/* Chế độ Dòng cuộn vs Xem trang A4 */}
          <div className="flex items-center gap-0.5 rounded-md bg-[#0C0E12] p-0.5 border border-[#252A36]">
            <button
              type="button"
              onClick={() => setCheDoA4(false)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                !cheDoA4 ? 'bg-[#252C3D] text-[#FFCD00]' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <ScrollText className="w-3 h-3" />
              <span>Dòng cuộn</span>
            </button>
            <button
              type="button"
              onClick={() => setCheDoA4(true)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                cheDoA4 ? 'bg-[#252C3D] text-[#FFCD00]' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <FileText className="w-3 h-3" />
              <span>Trang A4</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCheDoThemNot((v) => !v)}
            title="Bật để bấm trực tiếp vào khuông nhạc thêm nốt mới (hoặc giữ Shift+Click)"
            className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              cheDoThemNot
                ? 'border-[#FFCD00] bg-[#FFCD00] text-[#1C0F0D] font-bold'
                : 'border-[#2B3140] bg-[#161A23] text-slate-200 hover:border-[#FFCD00]/60'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm nốt</span>
          </button>

          {onTogglePdfDoiChieu && (
            <button
              type="button"
              onClick={onTogglePdfDoiChieu}
              title="Mở khung xem PDF gốc song song để đối chiếu từng ô nhịp"
              className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                moPdfDoiChieu
                  ? 'border-[#FFCD00] bg-[#2D2212] text-[#FFCD00]'
                  : 'border-[#2B3140] bg-[#161A23] text-slate-200 hover:border-[#FFCD00]/60'
              }`}
            >
              <PanelRightOpen className="w-3.5 h-3.5 text-[#FFCD00]" />
              <span>Đối chiếu PDF</span>
            </button>
          )}

          {onNhapMusicXmlFile && (
            <label
              title="Nhập tệp MusicXML (.musicxml / .mxl / .xml) đa bè từ Audiveris / MuseScore"
              className="flex items-center gap-1 rounded-md border border-[#5F744B]/80 bg-[#182418] px-2.5 py-1.5 text-xs font-semibold text-[#C5DBB2] hover:border-[#FFCD00]/60 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#FFCD00]" />
              <span>Nhập XML</span>
              <input
                type="file"
                accept=".musicxml,.mxl,.xml,application/xml"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) onNhapMusicXmlFile(f);
                }}
                className="hidden"
              />
            </label>
          )}

          {onNhapMidiFile && (
            <label
              title="Nhập tệp .mid (kèm lời hát UTF-8 nếu có)"
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#FFCD00]" />
              <span>Nhập .mid</span>
              <input
                type="file"
                accept=".mid,.midi,audio/midi"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) onNhapMidiFile(f);
                }}
                className="hidden"
              />
            </label>
          )}
          {onXuatClipMidi && (
            <button
              type="button"
              onClick={onXuatClipMidi}
              disabled={!notes.length}
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs font-medium text-[#9FC084] hover:border-[#6E8758] disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất .mid</span>
            </button>
          )}
          <button
            type="button"
            onClick={xuatMusicXml}
            disabled={!notes.length}
            title="Xuất bản nhạc chuẩn MusicXML 3.1 (mở được trong MuseScore / Finale / Dorico)"
            className="flex items-center gap-1 rounded-md border border-[#5F744B]/70 bg-[#182018] px-2.5 py-1.5 text-xs font-medium text-[#C5DBB2] hover:border-[#FFCD00]/60 disabled:opacity-40 whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>Xuất XML</span>
          </button>
          {onNhapQrImages && (
            <label
              title="Nhập 1 hoặc nhiều ảnh bản nhạc có mã QR (.png / .jpg / .webp) — tự ghép trang, không lưu ảnh"
              className="flex items-center gap-1 rounded-md border border-[#5F744B]/80 bg-[#182418] px-2.5 py-1.5 text-xs font-medium text-[#C5DBB2] hover:border-[#FFCD00]/60 cursor-pointer whitespace-nowrap"
            >
              <ImageUp className="w-3.5 h-3.5 text-[#FFCD00]" />
              <span>Nhập ảnh QR</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  e.target.value = '';
                  if (files.length) onNhapQrImages(files);
                }}
                className="hidden"
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => setMoXuatQrModal(true)}
            disabled={!notes.length}
            title="Xuất từng trang Sheet A4 thành ảnh PNG kèm mã QR để chia sẻ lên mạng xã hội"
            className="flex items-center gap-1 rounded-md border border-[#FFCD00]/65 bg-[#252116] px-2.5 py-1.5 text-xs font-semibold text-[#FFCD00] hover:bg-[#FFCD00] hover:text-[#1C0F0D] disabled:opacity-40 whitespace-nowrap transition-colors"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Xuất ảnh QR</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!notes.length}
            title="In hoặc xuất PDF khổ A4 sạch (tự ẩn toàn bộ giao diện DAW)"
            className="flex items-center gap-1.5 rounded-md bg-[#DA251D] border border-[#FFCD00]/55 px-3 py-1.5 text-xs font-semibold text-[#FFCD00] hover:bg-[#B91C1C] disabled:opacity-40 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>In / PDF A4</span>
          </button>
        </div>
      </div>

      {/* Thanh biên tập chính xác nốt đang chọn: vị trí nhịp, độ dài, cao độ, lời Việt, dấu nối & bè */}
      {selectedSourceNote && (
        <div className="print-hidden flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-[#FFCD00]/30 bg-[#1D1B14] shrink-0 text-xs">
          <span className="font-mono-tabular font-semibold text-[#FFCD00] flex items-center gap-1 pr-1">
            {midiSangTenNot(selectedSourceNote.cao_do_midi, true)}
            <span className="text-slate-400 font-normal text-[11px]">
              (p.{selectedSourceNote.vi_tri_phach.toFixed(2)} · d.{selectedSourceNote.do_dai_phach.toFixed(2)})
            </span>
          </span>

          <button
            type="button"
            onClick={() =>
              void audioEngine
                .khoiTao()
                .then(() =>
                  audioEngine.phatNotSynth(
                    selectedSourceNote.cao_do_midi,
                    synth,
                    0.35,
                    selectedSourceNote.luc_bam ?? 0.85
                  )
                )
            }
            className="p-1 rounded border border-[#2B3140] bg-[#14171E] text-[#FFCD00] hover:bg-[#232834]"
            title="Nghe thử nốt"
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>

          {/* Dịch vị trí (fix nốt lệch khung) */}
          <div className="flex items-center gap-0.5 rounded border border-[#2B3140] bg-[#0C0E12] p-0.5" title={`Dịch trái/phải theo bước ${quantizeStep} phách`}>
            <button
              type="button"
              onClick={() =>
                suaNotDangChon((n) => ({
                  ...n,
                  vi_tri_phach: Math.max(0, Number((n.vi_tri_phach - quantizeStep).toFixed(3))),
                }), false)
              }
              className="p-0.5 rounded text-slate-300 hover:text-[#FFCD00] hover:bg-[#1E2430]"
              title="Dịch sớm hơn"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] text-slate-400 px-1">Nhịp</span>
            <button
              type="button"
              onClick={() =>
                suaNotDangChon((n) => ({
                  ...n,
                  vi_tri_phach: Number((n.vi_tri_phach + quantizeStep).toFixed(3)),
                }), false)
              }
              className="p-0.5 rounded text-slate-300 hover:text-[#FFCD00] hover:bg-[#1E2430]"
              title="Dịch trễ hơn"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Kéo dài / rút ngắn nhanh */}
          <div className="flex items-center gap-0.5 rounded border border-[#2B3140] bg-[#0C0E12] p-0.5" title="Đổi trường độ nốt">
            {[
              { v: 0.25, label: '1/16' },
              { v: 0.5, label: '1/8' },
              { v: 1, label: '1/4' },
              { v: 1.5, label: '1.5' },
              { v: 2, label: '1/2' },
              { v: 4, label: '1' },
            ].map((d) => (
              <button
                key={d.v}
                type="button"
                onClick={() => suaNotDangChon((n) => ({ ...n, do_dai_phach: d.v }), false)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular ${
                  Math.abs(selectedSourceNote.do_dai_phach - d.v) < 0.05
                    ? 'bg-[#FFCD00] text-[#1C0F0D] font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          {/* Chỉnh cao độ bán cung / quãng 8 */}
          <div className="flex items-center gap-0.5 rounded border border-[#2B3140] bg-[#0C0E12] p-0.5">
            <button
              type="button"
              onClick={() => suaNotDangChon((n) => ({ ...n, cao_do_midi: Math.max(24, n.cao_do_midi - 12) }))}
              className="px-1.5 py-0.5 rounded text-[10px] font-mono-tabular text-slate-300 hover:text-[#FFCD00]"
              title="Hạ 1 quãng tám"
            >
              -8
            </button>
            <button
              type="button"
              onClick={() => suaNotDangChon((n) => ({ ...n, cao_do_midi: Math.max(24, n.cao_do_midi - 1) }))}
              className="px-1.5 py-0.5 rounded text-[10px] text-slate-300 hover:text-[#FFCD00]"
              title="Giảm nửa cung (♭)"
            >
              ♭
            </button>
            <button
              type="button"
              onClick={() => suaNotDangChon((n) => ({ ...n, cao_do_midi: Math.min(96, n.cao_do_midi + 1) }))}
              className="px-1.5 py-0.5 rounded text-[10px] text-slate-300 hover:text-[#FFCD00]"
              title="Tăng nửa cung (♯)"
            >
              ♯
            </button>
            <button
              type="button"
              onClick={() => suaNotDangChon((n) => ({ ...n, cao_do_midi: Math.min(96, n.cao_do_midi + 12) }))}
              className="px-1.5 py-0.5 rounded text-[10px] font-mono-tabular text-slate-300 hover:text-[#FFCD00]"
              title="Nâng 1 quãng tám"
            >
              +8
            </button>
          </div>

          <form
            className="flex items-center gap-1 flex-1 min-w-[160px] max-w-xs"
            onSubmit={(e) => {
              e.preventDefault();
              luuLoiNot(true);
            }}
          >
            <input
              type="text"
              value={lyricDraft}
              onChange={(e) => setLyricDraft(e.target.value)}
              placeholder="Lời hát..."
              className="flex-1 min-w-0 rounded border border-[#FFCD00]/50 bg-[#0C0E12] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#FFCD00]"
            />
            <button
              type="submit"
              title="Lưu lời & chuyển sang nốt tiếp theo (Enter)"
              className="flex items-center gap-0.5 rounded bg-[#FFCD00] px-2 py-1 text-[11px] font-semibold text-[#1C0F0D] hover:bg-[#FFD933] whitespace-nowrap"
            >
              <span>Lưu</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </form>

          <button
            type="button"
            onClick={toggleTie}
            title="Đánh dấu nối âm (Tie) sang nốt kế tiếp"
            className={`rounded border px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
              selectedSourceNote.tieNext
                ? 'border-[#FFCD00] bg-[#FFCD00]/20 text-[#FFCD00]'
                : 'border-[#2B3140] bg-[#14171E] text-slate-300'
            }`}
          >
            Tie
          </button>

          <div className="flex items-center gap-0.5 rounded border border-[#2B3140] bg-[#0C0E12] p-0.5">
            {([1, 2] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVoice(v)}
                className={`px-1.5 py-0.5 rounded text-[10px] ${
                  (selectedSourceNote.voice ?? (selectedSourceNote.cao_do_midi < 60 ? 2 : 1)) === v
                    ? 'bg-[#4B5E3B]/60 text-[#FFCD00] font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                B{v}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={xoaNotDangChon}
            className="p-1 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500 hover:text-white"
            title="Xóa nốt đang chọn"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setSelectedNoteId(null)}
            className="ml-auto p-1 text-slate-400 hover:text-white"
            title="Đóng thanh sửa nốt"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Vùng hiển thị Sheet / Trang A4 (giữ nền giấy trắng sắc nét khi in PDF) */}
      <div className="flex-1 overflow-auto bg-[#171A21] p-4 sm:p-6 sheet-scroll-wrapper">
        {!notes.length ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
            <span>Clip MIDI hiện tại chưa có nốt nào để ký âm.</span>
            <span className="text-[11px] text-slate-500">
              Chuyển sang chế độ Phím Nhạc để thêm nốt hoặc bấm Nhập .mid.
            </span>
          </div>
        ) : (
          <div className="sheet-print-area flex flex-col items-center gap-6">
            {layout.pages.map((page) => (
              <div
                key={`page_${page.pageNumber}`}
                data-sheet-page={page.pageNumber}
                ref={(el) => {
                  if (el) pageRefs.current.set(page.pageNumber, el);
                  else pageRefs.current.delete(page.pageNumber);
                }}
                style={cheDoA4 ? { width: A4_PAGE_WIDTH, minHeight: 1050 } : { minWidth: A4_PAGE_WIDTH }}
                className="sheet-a4-page bg-white text-[#111827] rounded-sm shadow-2xl px-12 py-10 flex flex-col"
              >
                {/* Tiêu đề bài hát chỉ hiện lớn ở trang 1 */}
                {page.pageNumber === 1 ? (
                  <div className="text-center mb-6 pb-3 border-b border-gray-200">
                    <h2 className="text-2xl font-bold font-display tracking-tight text-gray-900">
                      {tieuDeBai || tenClip}
                    </h2>
                    {tenClip && tenClip !== tieuDeBai && (
                      <p className="text-xs text-gray-600 mt-1">{tenClip}</p>
                    )}
                    <div className="mt-2 flex items-center justify-between text-[11px] text-gray-700 font-mono-tabular">
                      <span>♩ = {Math.round(bpm)} BPM</span>
                      <span>
                        Nhịp {nhipPhach} ·{' '}
                        {clef === 'grand' ? 'Grand Staff (Sol + Fa)' : clef === 'fa' ? 'Khóa Fa' : 'Khóa Sol'}
                      </span>
                      <span>Thanh Âm Việt</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[11px] text-gray-500 mb-5 pb-2 border-b border-gray-100">
                    <span className="font-medium text-gray-700">{tieuDeBai || tenClip}</span>
                    <span className="font-mono-tabular">Trang {page.pageNumber}/{page.totalPages}</span>
                  </div>
                )}

                {/* Các hệ khuông 5 dòng */}
                <div className="flex-1 flex flex-col gap-3">
                  {page.systems.map((sys) => renderSystem(sys))}
                </div>

                {/* Chân trang A4 */}
                <div className="mt-6 pt-2 border-t border-gray-100 flex items-center justify-between text-[10px] text-gray-400">
                  <span>Nhấp nốt trên bản nhạc để nhập lời tiếng Việt · Không ảnh hưởng micro-timing gốc</span>
                  <span className="font-mono-tabular">
                    Trang {page.pageNumber}/{page.totalPages}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <SheetQrExportModal
        open={moXuatQrModal}
        onClose={() => setMoXuatQrModal(false)}
        title={tieuDeBai || tenClip}
        subtitle={tenClip !== tieuDeBai ? tenClip : undefined}
        bpm={bpm}
        timeSignature={nhipPhach}
        clef={clef}
        pages={layout.pages}
        sourceNotes={notes}
        getPageElement={(pageNumber) => pageRefs.current.get(pageNumber) ?? null}
      />
    </div>
  );
});
