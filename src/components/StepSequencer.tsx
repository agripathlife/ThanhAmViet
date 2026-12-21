import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Grid3X3,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { HangLuoiNhip, MauDaLuu } from '../types/project';
import { audioEngine } from '../audio/audioEngine';
import { transportClock } from '../audio/transportClock';

interface StepSequencerProps {
  rows: HangLuoiNhip[];
  dangPhat: boolean;
  bpm: number;
  swing?: number;
  tenRanhDangChon?: string;
  dangSuaPatternClipTen?: string | null;
  mauDaLuu?: MauDaLuu[];
  onQuayLaiLuoiChinh?: () => void;
  onThayDoiSwing?: (swing: number) => void;
  onThayDoiBuoc: (rowId: string, stepIdx: number) => void;
  onThayDoiLucBam: (rowId: string, stepIdx: number, vel: number) => void;
  onThayDoiSoBuoc: (soBuoc: 8 | 16 | 32) => void;
  onThayDoiAmLuong: (rowId: string, vol: number) => void;
  onToggleRowProp?: (rowId: string, prop: 'tat_tieng' | 'doc_tau') => void;
  onThemHangMoi: (ten: string, nguonId: string) => void;
  onXoaHang: (rowId: string) => void;
  onNapMauNhip: (preset: 'co_dien' | 'trong_hoi' | 'lofi' | 'xoa') => void;
  onLuuPattern?: (ten: string, rows: HangLuoiNhip[], swing: number) => void;
  onDuaPatternVaoTimeline?: (rows: HangLuoiNhip[], swing: number, ten?: string) => void;
  onDuaMauVaoTimeline?: (mau: MauDaLuu) => void;
  onXoaMauDaLuu?: (id: string) => void;
}

const NHAC_CU_THEM_NHANH = [
  { ten: 'Chuông Đồng', id: 'chuong_chua_khanh' },
  { ten: 'Mõ Gỗ Nhịp', id: 'core_mo_go_nhip' },
  { ten: 'Vỗ Tay (Clap)', id: 'drum_clap_nhom' },
  { ten: 'Snare Đanh', id: 'drum_snare_danh' },
  { ten: 'Trống Taiko', id: 'core_trong_taiko_tran' },
  { ten: 'Sub 808', id: 'drum_sub_808' },
];

export const StepSequencer: React.FC<StepSequencerProps> = React.memo(({
  rows,
  dangPhat,
  bpm,
  swing = 0,
  tenRanhDangChon,
  dangSuaPatternClipTen,
  mauDaLuu = [],
  onQuayLaiLuoiChinh,
  onThayDoiSwing,
  onThayDoiBuoc,
  onThayDoiLucBam,
  onThayDoiSoBuoc,
  onThayDoiAmLuong,
  onToggleRowProp,
  onThemHangMoi,
  onXoaHang,
  onNapMauNhip,
  onLuuPattern,
  onDuaPatternVaoTimeline,
  onDuaMauVaoTimeline,
  onXoaMauDaLuu,
}) => {
  const soBuoc = (rows[0]?.cac_buoc.length || 16) as 8 | 16 | 32;
  const [hienLucBam, setHienLucBam] = useState(false);
  const [moKhayPattern, setMoKhayPattern] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewStep, setPreviewStep] = useState(-1);
  const [buocDangChay, setBuocDangChay] = useState(-1);

  const previewTimerRef = useRef<number | null>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const swingRef = useRef(swing);
  swingRef.current = swing;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const savedPatternList = useMemo(() => mauDaLuu.filter((m) => m.loai === 'pattern'), [mauDaLuu]);
  const anyRowSolo = useMemo(() => rows.some((r) => r.doc_tau), [rows]);

  useEffect(() => {
    if (!dangPhat) {
      setBuocDangChay(-1);
      return;
    }
    const stepDur = 60 / Math.max(40, bpm) / 4;
    const pairDur = stepDur * 2;
    return transportClock.dangKy((sec) => {
      const swingAmt = Math.max(0, Math.min(60, swingRef.current)) / 100;
      const oddOffset = stepDur + stepDur * swingAmt * 0.5;
      const pairIdx = Math.floor(sec / pairDur);
      const inPair = sec - pairIdx * pairDur;
      const rawIdx = pairIdx * 2 + (inPair >= oddOffset ? 1 : 0);
      const idx = rawIdx % soBuoc;
      setBuocDangChay((prev) => (prev === idx ? prev : idx));
    });
  }, [dangPhat, bpm, soBuoc]);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) window.clearInterval(previewTimerRef.current);
    };
  }, []);

  const toggleNgheThuMauNhip = async () => {
    if (previewPlaying) {
      if (previewTimerRef.current) window.clearInterval(previewTimerRef.current);
      previewTimerRef.current = null;
      audioEngine.dungPhat();
      setPreviewPlaying(false);
      setPreviewStep(-1);
      return;
    }

    const ctx = await audioEngine.khoiTao();
    const uniqueIds = Array.from(new Set(rowsRef.current.map((r) => r.nguon_am_id)));
    await Promise.all(uniqueIds.map((id) => audioEngine.napLazyBuffer(id).catch(() => null)));

    setPreviewPlaying(true);
    let nextStepIdx = 0;
    let nextNoteTime = ctx.currentTime + 0.04;
    const lookaheadSec = 0.1;

    previewTimerRef.current = window.setInterval(() => {
      const now = audioEngine.layThoiGianAudio();
      const baseStepDur = 60 / Math.max(40, bpmRef.current) / 4;
      const swingAmt = Math.max(0, Math.min(60, swingRef.current)) / 100;
      const deltaSec = baseStepDur * swingAmt * 0.5;

      while (nextNoteTime < now + lookaheadSec) {
        const idx = nextStepIdx % soBuoc;
        const when = nextNoteTime;
        const curRows = rowsRef.current;
        const hasSolo = curRows.some((r) => r.doc_tau);

        curRows.forEach((r) => {
          if (r.tat_tieng || (hasSolo && !r.doc_tau)) return;
          if (!r.cac_buoc[idx]) return;
          const vel = r.luc_bam?.[idx] ?? 0.9;
          const gain = Math.max(0.05, Math.min(1.2, (r.am_luong ?? 0.75) * vel));
          audioEngine.phatMauHenGio(r.nguon_am_id, when, gain);
        });

        const delayVisualMs = Math.max(0, Math.round((when - now) * 1000));
        window.setTimeout(() => {
          setPreviewStep((cur) => (cur === idx ? cur : idx));
        }, delayVisualMs);

        const stepWait = idx % 2 === 0 ? baseStepDur + deltaSec : Math.max(0.035, baseStepDur - deltaSec);
        nextNoteTime += stepWait;
        nextStepIdx = (nextStepIdx + 1) % soBuoc;
      }
    }, 25);
  };

  const activeStep = dangPhat ? buocDangChay % soBuoc : previewPlaying ? previewStep : -1;

  return (
    <div className="flex flex-col h-full bg-[#0E1117] p-3 md:p-4 overflow-y-auto select-none">
      {dangSuaPatternClipTen && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FFCD00]/45 bg-[#4B5E3B]/25 px-3 py-2">
          <div className="text-xs text-[#FFCD00] min-w-0">
            Đang chỉnh sửa mẫu nhịp riêng cho Clip: <strong className="text-white">{dangSuaPatternClipTen}</strong>
          </div>
          {onQuayLaiLuoiChinh && (
            <button
              type="button"
              onClick={onQuayLaiLuoiChinh}
              className="rounded border border-[#6E8758] bg-[#161A23] px-2.5 py-1 text-[11px] font-medium text-[#C5DBB2] hover:text-white transition-colors whitespace-nowrap"
            >
              Quay lại Lưới Gõ Nhịp tổng
            </button>
          )}
        </div>
      )}

      {/* Header Lưới Gõ Nhịp (8/16/32 bước, lực bấm, Swing, M/S, Lưu/Đưa vào Timeline) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 mb-3 border-b border-[#232834]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-slate-100 font-display">
              {dangSuaPatternClipTen ? `Clip Pattern (${soBuoc} Bước)` : `Lưới Gõ Nhịp (${soBuoc} Bước)`}
            </h2>
            {tenRanhDangChon && (
              <span className="text-[11px] text-amber-300 truncate max-w-[200px]">
                · Rãnh đích: {tenRanhDangChon}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Đồng bộ {bpm} BPM · Chạm ô bật/tắt · Dùng M/S nghe tách từng nhạc cụ và kéo Swing để lơi nhịp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Đổi độ dài 8 / 16 / 32 bước */}
          <div className="flex items-center gap-0.5 rounded-md bg-[#0C0E12] p-0.5 border border-[#252A36]">
            {([8, 16, 32] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onThayDoiSoBuoc(n)}
                className={`px-2.5 py-1.5 rounded text-xs font-mono-tabular font-semibold transition-colors ${
                  soBuoc === n ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {n} bước
              </button>
            ))}
          </div>

          {/* Thanh trượt Swing (%) */}
          {onThayDoiSwing && (
            <div
              className="flex items-center gap-1.5 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 min-h-[36px]"
              title="Độ lơi nhịp Swing (0% cứng đều — 60% phiêu mạnh)"
            >
              <span className="text-[11px] text-slate-400">Swing</span>
              <input
                type="range"
                min={0}
                max={60}
                step={2}
                value={swing}
                onChange={(e) => onThayDoiSwing(parseInt(e.target.value, 10))}
                className="w-16 studio-slider"
              />
              <span className="text-[11px] font-mono-tabular text-[#FFCD00] w-7 text-right">
                {swing}%
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setHienLucBam((v) => !v)}
            className={`flex items-center gap-1 rounded-md border px-2.5 min-h-[36px] text-xs font-medium transition-colors whitespace-nowrap ${
              hienLucBam
                ? 'bg-[#4B5E3B]/35 border-[#6E8758] text-[#C5DBB2]'
                : 'border-[#2B3140] bg-[#161A23] text-slate-200 hover:border-[#6E8758]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Lực bấm</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleNgheThuMauNhip()}
            className={`flex items-center gap-1 rounded-md px-3 min-h-[36px] text-xs font-semibold transition-colors whitespace-nowrap ${
              previewPlaying
                ? 'bg-[#DA251D] text-white'
                : 'bg-[#4B5E3B]/30 border border-[#6E8758]/70 text-[#C5DBB2] hover:bg-[#4B5E3B]/50'
            }`}
          >
            {previewPlaying ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Dừng thử</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Nghe thử</span>
              </>
            )}
          </button>

          {onLuuPattern && (
            <button
              type="button"
              onClick={() => {
                onLuuPattern(dangSuaPatternClipTen || `Mẫu Nhịp ${soBuoc}b (${bpm} BPM)`, rows, swing);
                setMoKhayPattern(true);
              }}
              title="Lưu mẫu nhịp hiện tại vào khay mẫu"
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 min-h-[36px] text-xs font-medium text-[#FFCD00] hover:border-[#FFCD00]/60 transition-colors whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Lưu Pattern</span>
            </button>
          )}

          {onDuaPatternVaoTimeline && (
            <button
              type="button"
              onClick={() => onDuaPatternVaoTimeline(rows, swing, dangSuaPatternClipTen || `Mẫu Nhịp ${soBuoc} bước`)}
              title="Chèn mẫu nhịp này thành clip trên Dòng Thời Gian tại vị trí snap"
              className="flex items-center gap-1 rounded-md border border-[#FFCD00]/55 bg-[#FFCD00]/15 px-2.5 min-h-[36px] text-xs font-semibold text-[#FFCD00] hover:bg-[#FFCD00] hover:text-[#1C0F0D] transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Đưa vào Dòng T.Gian</span>
            </button>
          )}

          {savedPatternList.length > 0 && (
            <button
              type="button"
              onClick={() => setMoKhayPattern((v) => !v)}
              className={`rounded-md border px-2.5 min-h-[36px] text-xs font-medium whitespace-nowrap ${
                moKhayPattern
                  ? 'border-[#FFCD00]/60 bg-[#252116] text-[#FFCD00]'
                  : 'border-[#2B3140] bg-[#161A23] text-slate-300 hover:text-white'
              }`}
            >
              Đã lưu ({savedPatternList.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => onNapMauNhip('trong_hoi')}
            className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 min-h-[36px] text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#FFCD00]" />
            <span>Trống Hội</span>
          </button>
          <button
            type="button"
            onClick={() => onNapMauNhip('lofi')}
            className="rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 min-h-[36px] text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60 transition-colors whitespace-nowrap"
          >
            Lo-Fi
          </button>
          <button
            type="button"
            onClick={() => onNapMauNhip('co_dien')}
            className="rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 min-h-[36px] text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60 transition-colors whitespace-nowrap"
          >
            Phòng Thu
          </button>
          <button
            type="button"
            onClick={() => onNapMauNhip('xoa')}
            className="flex items-center gap-1 rounded-md border border-[#DA251D]/45 bg-[#DA251D]/15 px-2.5 min-h-[36px] text-xs font-medium text-red-300 hover:bg-[#DA251D] hover:text-white transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Xóa lưới</span>
          </button>
        </div>
      </div>

      {/* Khay Pattern đã lưu (kéo thả lên Dòng T.Gian trên PC, chạm Đưa vào trên Phone) */}
      {moKhayPattern && savedPatternList.length > 0 && (
        <div className="mb-3 flex items-center gap-2 overflow-x-auto rounded-lg border border-[#232834] bg-[#11151D] px-3 py-2 shrink-0">
          <span className="text-[11px] font-medium text-slate-400 shrink-0">Khay Pattern:</span>
          {savedPatternList.map((m) => (
            <div
              key={m.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/thanham-saved-item', JSON.stringify(m));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              title="Kéo thả lên Dòng Thời Gian hoặc bấm Đưa vào"
              className="flex items-center gap-1.5 rounded-md border border-[#5F744B]/60 bg-[#171E19] px-2 py-1 text-[11px] text-slate-100 shrink-0 cursor-grab active:cursor-grabbing"
            >
              <Grid3X3 className="w-3 h-3 text-[#FFCD00] shrink-0" />
              <span className="max-w-[150px] truncate font-medium">{m.ten}</span>
              <span className="text-[10px] font-mono-tabular text-slate-400">
                {m.swing_phan_tram ? `SW ${m.swing_phan_tram}%` : `${m.bpm} BPM`}
              </span>
              {onDuaMauVaoTimeline && (
                <button
                  type="button"
                  onClick={() => onDuaMauVaoTimeline(m)}
                  className="rounded bg-[#FFCD00] px-1.5 py-0.5 text-[10px] font-bold text-[#1C0F0D] hover:bg-[#FFD933]"
                >
                  Đưa vào
                </button>
              )}
              {onXoaMauDaLuu && (
                <button
                  type="button"
                  onClick={() => onXoaMauDaLuu(m.id)}
                  title="Xóa Pattern đã lưu"
                  className="p-0.5 text-slate-500 hover:text-[#EF4444]"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Header số bước 1..N (mở rộng cột nhạc cụ lên 268px để không cắt chữ tiếng Việt) */}
      <div className="space-y-2.5">
        <div className="hidden md:grid grid-cols-[268px_1fr] gap-3 items-center px-1">
          <span className="text-[11px] font-medium text-slate-500">Nhạc cụ / M·S / Âm lượng</span>
          <div
            className="grid gap-1"
            style={{ gridTemplateColumns: `repeat(${Math.min(soBuoc, 16)}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: Math.min(soBuoc, 16) }).map((_, idx) => (
              <div
                key={idx}
                className={`text-center text-[11px] font-mono-tabular py-0.5 rounded ${
                  activeStep === idx || (soBuoc === 32 && activeStep === idx + 16)
                    ? 'bg-[#FFCD00] text-[#1C0F0D] font-bold'
                    : idx % 4 === 0
                    ? 'text-[#FFCD00] font-semibold'
                    : 'text-slate-500'
                }`}
              >
                {idx + 1}
              </div>
            ))}
          </div>
        </div>

        {/* Các hàng trống/SFX */}
        {rows.map((row) => {
          const isMuted = !!row.tat_tieng || (anyRowSolo && !row.doc_tau);
          return (
            <div
              key={row.id}
              className={`flex flex-col md:grid md:grid-cols-[268px_1fr] gap-2 md:gap-3 md:items-center rounded-lg border border-[#202531] bg-[#14171F] p-2.5 md:p-2 transition-opacity ${
                isMuted ? 'opacity-55' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    void audioEngine
                      .ngheThuMau(row.nguon_am_id, undefined, Math.max(0.12, row.am_luong))
                      .catch(() => {})
                  }
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-100 hover:text-[#FFCD00] min-w-0 flex-1 min-h-[38px] text-left"
                  title={`Nghe thử: ${row.ten_hang} (${Math.round(row.am_luong * 100)}%)`}
                >
                  <Play className="w-3.5 h-3.5 text-[#FFCD00] shrink-0 fill-current" />
                  <span className="truncate">{row.ten_hang}</span>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {onToggleRowProp && (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggleRowProp(row.id, 'tat_tieng')}
                        title="Tắt tiếng hàng (Mute)"
                        className={`min-w-[26px] min-h-[26px] rounded text-[10px] font-bold transition-colors ${
                          row.tat_tieng
                            ? 'bg-[#DA251D] text-white'
                            : 'bg-[#1D222E] text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleRowProp(row.id, 'doc_tau')}
                        title="Độc tấu hàng (Solo)"
                        className={`min-w-[26px] min-h-[26px] rounded text-[10px] font-bold transition-colors ${
                          row.doc_tau
                            ? 'bg-[#FFCD00] text-[#1C0F0D]'
                            : 'bg-[#1D222E] text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        S
                      </button>
                    </>
                  )}
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={row.am_luong}
                    onChange={(e) => onThayDoiAmLuong(row.id, parseFloat(e.target.value))}
                    className="w-12 sm:w-14 studio-slider shrink-0"
                    title={`Âm lượng: ${Math.round(row.am_luong * 100)}%`}
                  />
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onXoaHang(row.id)}
                      title="Xóa hàng này"
                      className="p-1 text-slate-500 hover:text-[#EF4444]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-8 md:grid-cols-16 gap-1.5 md:gap-1">
                {row.cac_buoc.slice(0, soBuoc).map((active, stepIdx) => {
                  const isGroupAlt = Math.floor(stepIdx / 4) % 2 === 1;
                  const isCurrent = activeStep === stepIdx;
                  const vel = row.luc_bam?.[stepIdx] ?? 0.85;
                  return (
                    <div key={stepIdx} className="flex flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onThayDoiBuoc(row.id, stepIdx);
                          if (!active) {
                            void audioEngine
                              .ngheThuMau(row.nguon_am_id, undefined, Math.max(0.12, row.am_luong * vel))
                              .catch(() => {});
                          }
                        }}
                        className={`min-h-[42px] rounded-md border transition-all flex flex-col items-center justify-center gap-0.5 relative overflow-hidden ${
                          active
                            ? isCurrent
                              ? 'bg-[#FFCD00] border-white shadow-[0_0_12px_rgba(255,205,0,0.65)]'
                              : isGroupAlt
                              ? 'bg-[#B91C1C] border-[#DA251D] hover:bg-[#DA251D]'
                              : 'bg-[#FFCD00] border-[#FFE055] hover:bg-[#FFD933]'
                            : isCurrent
                            ? 'bg-[#283044] border-[#FFCD00]/70'
                            : isGroupAlt
                            ? 'bg-[#1B202B] border-[#262C3A] hover:border-slate-500'
                            : 'bg-[#11141B] border-[#222734] hover:border-slate-500'
                        }`}
                        aria-label={`${row.ten_hang} bước ${stepIdx + 1}`}
                      >
                        <span
                          className={`text-[9px] font-mono-tabular ${
                            active ? (isGroupAlt && !isCurrent ? 'text-[#FFCD00] font-bold' : 'text-[#1C0F0D] font-bold') : 'text-slate-500'
                          }`}
                        >
                          {stepIdx + 1}
                        </span>
                        {active && (
                          <div
                            style={{ width: `${Math.round(vel * 100)}%` }}
                            className="h-1 rounded-full bg-slate-950/55 max-w-[80%]"
                          />
                        )}
                      </button>

                      {hienLucBam && active && (
                        <input
                          type="range"
                          min={0.2}
                          max={1}
                          step={0.1}
                          value={vel}
                          onChange={(e) =>
                            onThayDoiLucBam(row.id, stepIdx, parseFloat(e.target.value))
                          }
                          title={`Lực bấm bước ${stepIdx + 1}: ${Math.round(vel * 100)}%`}
                          className="w-full studio-slider"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Thêm nhanh nhạc cụ vào Lưới Gõ Nhịp */}
      <div className="mt-3 pt-3 border-t border-[#232834] flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-400">Thêm ô nhạc cụ:</span>
        {NHAC_CU_THEM_NHANH.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onThemHangMoi(item.ten, item.id)}
            className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs text-slate-200 hover:border-amber-500/50 transition-colors"
          >
            <Plus className="w-3 h-3 text-amber-400" />
            <span>{item.ten}</span>
          </button>
        ))}
      </div>
    </div>
  );
});
