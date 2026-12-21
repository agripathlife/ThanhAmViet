import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  GripVertical,
  MoreHorizontal,
  Power,
  RotateCcw,
  Snowflake,
  Trash2,
} from 'lucide-react';
import {
  DiemEQ,
  HieuUngChuoi,
  KhongGianVang,
  RanhAmThanh,
} from '../types/project';
import { audioEngine, EQ_TAN_SO } from '../audio/audioEngine';
import { taoChuoiHieuUngMacDinh } from '../audio/defaultProject';
import { ContextMenuState } from './ContextMenu';

interface MixerFXRackProps {
  ranhList: RanhAmThanh[];
  ranhDangChon: RanhAmThanh;
  dangPhat: boolean;
  thuGon: boolean;
  onToggleThuGon: () => void;
  onChonRanh: (id: string) => void;
  onCapNhatRanh: (id: string, patch: Partial<RanhAmThanh>) => void;
  onCapNhatFX: (id: string, fx: HieuUngChuoi) => void;
  onNhanDoiRanh?: (id: string) => void;
  onXoaRanh?: (id: string) => void;
  onDongBangRanh?: (id: string) => void;
  onGoDongBangRanh?: (id: string) => void;
  onOpenContextMenu?: (menu: ContextMenuState) => void;
  cheDoMobile?: boolean;
}

const FX_LABELS: Record<'eq' | 'compressor' | 'reverb' | 'ducking', string> = {
  eq: 'EQ 8 Dải',
  compressor: 'Nén Độ Động',
  reverb: 'Không Gian & Delay',
  ducking: 'Hạ Nền Tự Động',
};

const KHONG_GIAN_OPTIONS: Array<{ id: KhongGianVang; ten: string }> = [
  { id: 'phong_nho', ten: 'Phòng nhỏ' },
  { id: 'hang_dong', ten: 'Hang động' },
  { id: 'rung_sau', ten: 'Rừng sâu' },
  { id: 'vu_tru', ten: 'Không gian vũ trụ' },
];

const EQ_PRESETS: Array<{
  id: string;
  ten: string;
  hpf80: boolean;
  gains: number[];
}> = [
  { id: 'phang', ten: 'Phẳng (0 dB)', hpf80: false, gains: [0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'giong_doc', ten: 'Giọng đọc rõ nét', hpf80: true, gains: [-4, -1.5, 0, 1.5, 3.5, 2.5, 1, -1] },
  { id: 'lam_am', ten: 'Làm ấm nhạc nền', hpf80: false, gains: [2.5, 3, 1.5, -1, -2, -1.5, -2.5, -3] },
  { id: 'giam_choi', ten: 'Giảm chói', hpf80: false, gains: [0, 0.5, 0, -1, -2.5, -4, -3, -2] },
  { id: 'radio_lofi', ten: 'Radio / Lo-Fi', hpf80: true, gains: [-10, -6, 2, 4.5, 3.5, -4, -9, -12] },
];

const MIN_FREQ = 30;
const MAX_FREQ = 18000;

function freqToX(freq: number, width: number): number {
  const clamped = Math.max(MIN_FREQ, Math.min(MAX_FREQ, freq));
  const norm = Math.log10(clamped / MIN_FREQ) / Math.log10(MAX_FREQ / MIN_FREQ);
  return norm * width;
}

function xToFreq(x: number, width: number): number {
  const norm = Math.max(0, Math.min(1, x / Math.max(1, width)));
  return Math.round(MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, norm));
}

function gainToY(gain: number, height: number): number {
  const clamped = Math.max(-12, Math.min(12, gain));
  return height / 2 - (clamped / 12) * (height / 2 - 12);
}

function yToGain(y: number, height: number): number {
  const raw = ((height / 2 - y) / Math.max(1, height / 2 - 12)) * 12;
  return Number(Math.max(-12, Math.min(12, raw)).toFixed(1));
}

function chuanHoaDiemEQ(fx: HieuUngChuoi): DiemEQ[] {
  if (fx.eq_tham_so && fx.eq_tham_so.length === 8) {
    return fx.eq_tham_so;
  }
  return EQ_TAN_SO.map((freq, idx) => ({
    freq,
    gain: fx.eq_8_dai[idx] ?? 0,
    q: 1.2,
  }));
}

export const MixerFXRack: React.FC<MixerFXRackProps> = React.memo(({
  ranhList,
  ranhDangChon,
  dangPhat,
  thuGon,
  onToggleThuGon,
  onChonRanh,
  onCapNhatRanh,
  onCapNhatFX,
  onNhanDoiRanh,
  onXoaRanh,
  onDongBangRanh,
  onGoDongBangRanh,
  onOpenContextMenu,
  cheDoMobile = false,
}) => {
  const [activeFxTab, setActiveFxTab] = useState<'eq' | 'compressor' | 'reverb' | 'ducking'>('eq');
  const [mobileSubTab, setMobileSubTab] = useState<'ban_tron' | 'hieu_ung'>('ban_tron');
  const [selectedBandIdx, setSelectedBandIdx] = useState<number>(3);
  const [eqPresetId, setEqPresetId] = useState<string>('');
  const [masterLimiterOn, setMasterLimiterOn] = useState<boolean>(() => audioEngine.layMasterLimiterBat());
  const [masterBypassOn, setMasterBypassOn] = useState<boolean>(() => audioEngine.layMasterBypass());
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);
  const dragBandRef = useRef<number | null>(null);
  const masterBarLRef = useRef<HTMLDivElement>(null);
  const masterBarRRef = useRef<HTMLDivElement>(null);
  const masterClipLRef = useRef<HTMLButtonElement>(null);
  const masterClipRRef = useRef<HTMLButtonElement>(null);
  const masterLufsRef = useRef<HTMLSpanElement>(null);
  const masterPeakRef = useRef<HTMLSpanElement>(null);
  const trackBarRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const trackClipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const masterClipLatchedRef = useRef<{ l: boolean; r: boolean }>({ l: false, r: false });
  const trackClipLatchedRef = useRef<Record<string, boolean>>({});

  const fx = ranhDangChon.hieu_ung_chuoi;
  const eqBands = useMemo(() => chuanHoaDiemEQ(fx), [fx]);
  const eqBandsRef = useRef(eqBands);
  eqBandsRef.current = eqBands;
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const ranhListRef = useRef(ranhList);
  ranhListRef.current = ranhList;

  const groupBuses = ranhList.filter((r) => r.loai_ranh === 'nhom' && r.id !== ranhDangChon.id);
  const anySolo = ranhList.some((r) => r.doc_tau);

  // Vẽ phổ tần số thời gian thực + Parametric EQ 8 node + cập nhật VU Meter / Clip LED / LUFS trực tiếp qua DOM refs
  useEffect(() => {
    if (thuGon) return;
    let rafId = 0;
    let active = true;
    let idleFrames = 0;

    const applyBarStyle = (el: HTMLDivElement | null, lv: number, warnThresh: number, critThresh: number) => {
      if (!el) return;
      const pct = Math.min(100, Math.max(0, Math.round(lv * 100)));
      el.style.height = `${pct}%`;
      el.style.backgroundColor =
        lv > critThresh ? '#DA251D' : lv > warnThresh ? '#FFCD00' : '#7F9968';
    };

    const applyClipLed = (el: HTMLButtonElement | null, clipped: boolean) => {
      if (!el) return;
      el.style.backgroundColor = clipped ? '#DA251D' : '#1E232E';
      el.style.boxShadow = clipped ? '0 0 6px rgba(218,37,29,0.9)' : 'none';
    };

    const render = () => {
      if (!active) return;

      const m = audioEngine.layChiSoMasterThucTe();
      applyBarStyle(masterBarLRef.current, m.l, 0.7, 0.9);
      applyBarStyle(masterBarRRef.current, m.r, 0.7, 0.9);
      if (m.clipL) masterClipLatchedRef.current.l = true;
      if (m.clipR) masterClipLatchedRef.current.r = true;
      applyClipLed(masterClipLRef.current, masterClipLatchedRef.current.l);
      applyClipLed(masterClipRRef.current, masterClipLatchedRef.current.r);

      if (masterLufsRef.current) {
        masterLufsRef.current.textContent = m.lufs <= -55 ? '-- LUFS' : `${m.lufs.toFixed(1)} LUFS`;
      }
      if (masterPeakRef.current) {
        const isHot = m.peakDb > -1.0;
        masterPeakRef.current.textContent = m.peakDb <= -55 ? 'Peak --' : `Peak ${m.peakDb > 0 ? '+' : ''}${m.peakDb.toFixed(1)} dB`;
        masterPeakRef.current.style.color = isHot ? '#EF4444' : '#94A3B8';
      }

      let maxLevel = Math.max(m.l, m.r);
      const list = ranhListRef.current;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        const lv = audioEngine.layMucTinHieuRanh(r.id);
        if (lv > maxLevel) maxLevel = lv;
        applyBarStyle(trackBarRefs.current[r.id] || null, lv, 0.65, 0.88);
        if (lv >= 0.96) trackClipLatchedRef.current[r.id] = true;
        applyClipLed(trackClipRefs.current[r.id] || null, !!trackClipLatchedRef.current[r.id]);
      }

      const canvas = spectrumCanvasRef.current;
      if (canvas && activeFxTab === 'eq') {
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = '#090B0F';
          ctx.fillRect(0, 0, w, h);

          // Lưới tần số logarit & đường 0 dB
          ctx.strokeStyle = '#181E2B';
          ctx.lineWidth = 1;
          [60, 150, 400, 1000, 2400, 6000, 12000].forEach((f) => {
            const x = freqToX(f, w);
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          });
          [-6, 0, 6].forEach((db) => {
            const y = gainToY(db, h);
            ctx.strokeStyle = db === 0 ? '#283040' : '#161B26';
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          });

          // Phổ tần số Master & Rãnh đang chọn (trục log)
          const masterBins = audioEngine.layPhanTichPho(null);
          const trackBins = audioEngine.layPhanTichPho(ranhDangChon.id);
          const sr = audioEngine.laySampleRate();

          if (masterBins.length > 0) {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
            ctx.beginPath();
            ctx.moveTo(0, h);
            for (let px = 0; px <= w; px += 4) {
              const freq = xToFreq(px, w);
              const binIdx = Math.min(
                masterBins.length - 1,
                Math.max(1, Math.round((freq / (sr / 2)) * masterBins.length))
              );
              const val = masterBins[binIdx] / 255;
              ctx.lineTo(px, h - val * (h - 10));
            }
            ctx.lineTo(w, h);
            ctx.closePath();
            ctx.fill();
          }

          if (trackBins.length > 0) {
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            for (let px = 0; px <= w; px += 4) {
              const freq = xToFreq(px, w);
              const binIdx = Math.min(
                trackBins.length - 1,
                Math.max(1, Math.round((freq / (sr / 2)) * trackBins.length))
              );
              const val = trackBins[binIdx] / 255;
              const y = h - val * (h - 10);
              if (px === 0) ctx.moveTo(px, y);
              else ctx.lineTo(px, y);
            }
            ctx.stroke();
          }

          // Vẽ đường cong đáp tuyến tổng hợp Parametric EQ + HPF 80Hz
          const curBands = eqBandsRef.current;
          const curFx = fxRef.current;
          ctx.strokeStyle = curFx.eq_bat ? '#FFCD00' : '#475569';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let px = 0; px <= w; px += 2) {
            const f = xToFreq(px, w);
            let totalDb = 0;
            if (curFx.eq_hpf_80 && f < 110) {
              totalDb -= Math.min(12, Math.pow(Math.max(0, Math.log2(95 / Math.max(20, f))), 1.65) * 9);
            }
            for (let b = 0; b < curBands.length; b++) {
              const band = curBands[b];
              const octDist = Math.log2(Math.max(20, f) / Math.max(20, band.freq));
              const bw = Math.max(0.25, 1.35 / Math.max(0.5, band.q));
              totalDb += band.gain * Math.exp(-(octDist * octDist) / (2 * bw * bw));
            }
            const y = gainToY(totalDb, h);
            if (px === 0) ctx.moveTo(px, y);
            else ctx.lineTo(px, y);
          }
          ctx.stroke();

          // Đường cắt HPF 80Hz nếu đang bật
          if (curFx.eq_hpf_80) {
            const hpfX = freqToX(80, w);
            ctx.save();
            ctx.setLineDash([3, 3]);
            ctx.strokeStyle = '#8BA872';
            ctx.beginPath();
            ctx.moveTo(hpfX, 4);
            ctx.lineTo(hpfX, h - 4);
            ctx.stroke();
            ctx.restore();
          }

          // 8 điểm nút có thể kéo thả trực tiếp
          curBands.forEach((band, idx) => {
            const x = freqToX(band.freq, w);
            const y = gainToY(band.gain, h);
            const isSel = idx === selectedBandIdx;
            ctx.fillStyle = isSel ? '#FFCD00' : curFx.eq_bat ? '#C5DBB2' : '#64748B';
            ctx.beginPath();
            ctx.arc(x, y, isSel ? 5.5 : 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = isSel ? '#DA251D' : '#090B0F';
            ctx.lineWidth = isSel ? 2 : 1;
            ctx.stroke();
          });

          // Nhãn tần số đáy canvas
          ctx.fillStyle = '#64748B';
          ctx.font = '9px monospace';
          [
            { f: 60, t: '60' },
            { f: 250, t: '250' },
            { f: 1000, t: '1k' },
            { f: 4000, t: '4k' },
            { f: 12000, t: '12k' },
          ].forEach((lb) => {
            ctx.fillText(lb.t, Math.min(w - 22, freqToX(lb.f, w) + 2), h - 3);
          });
        }
      }

      if (!dangPhat && maxLevel < 0.008) {
        idleFrames++;
        if (idleFrames > 18) {
          return;
        }
      } else {
        idleFrames = 0;
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
    };
  }, [thuGon, activeFxTab, ranhDangChon.id, dangPhat, eqBands, selectedBandIdx]);

  const capNhatBandEQ = (bandsMoi: DiemEQ[], patchExtra?: Partial<HieuUngChuoi>) => {
    onCapNhatFX(ranhDangChon.id, {
      ...fx,
      eq_bat: true,
      eq_tham_so: bandsMoi,
      eq_8_dai: bandsMoi.map((b) => b.gain),
      ...patchExtra,
    });
  };

  const apDungPresetEQ = (presetId: string) => {
    setEqPresetId(presetId);
    const p = EQ_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    const nextBands: DiemEQ[] = EQ_TAN_SO.map((freq, idx) => ({
      freq,
      gain: p.gains[idx] ?? 0,
      q: 1.2,
    }));
    capNhatBandEQ(nextBands, { eq_hpf_80: p.hpf80 });
  };

  const xuLyCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height;

    let bestIdx = 0;
    let bestDist = Infinity;
    eqBands.forEach((b, idx) => {
      const bx = freqToX(b.freq, canvas.width);
      const by = gainToY(b.gain, canvas.height);
      const d = Math.hypot(px - bx, py - by);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });

    setSelectedBandIdx(bestIdx);
    dragBandRef.current = bestIdx;
    canvas.setPointerCapture(e.pointerId);
  };

  const xuLyCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragBandRef.current === null) return;
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height;

    const newFreq = Math.max(MIN_FREQ, Math.min(MAX_FREQ, xToFreq(px, canvas.width)));
    const newGain = yToGain(py, canvas.height);
    const idx = dragBandRef.current;
    const next = eqBands.map((b, i) => (i === idx ? { ...b, freq: newFreq, gain: newGain } : b));
    setEqPresetId('');
    capNhatBandEQ(next);
  };

  const xuLyCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragBandRef.current !== null) {
      dragBandRef.current = null;
      spectrumCanvasRef.current?.releasePointerCapture(e.pointerId);
    }
  };

  const moMenuKenhMixer = (x: number, y: number, ranh: RanhAmThanh) => {
    onChonRanh(ranh.id);
    onOpenContextMenu?.({
      x,
      y,
      title: `Kênh Mixer: ${ranh.ten_ranh}`,
      items: [
        {
          type: 'action',
          label: 'Đặt lại âm lượng 0.0 dB',
          icon: <RotateCcw className="w-3.5 h-3.5" />,
          onClick: () => onCapNhatRanh(ranh.id, { am_luong_db: 0 }),
        },
        {
          type: 'action',
          label: 'Đặt lại Pan về Giữa',
          icon: <RotateCcw className="w-3.5 h-3.5" />,
          onClick: () => onCapNhatRanh(ranh.id, { vi_tri_pan: 0 }),
        },
        {
          type: 'action',
          label: 'Đặt lại EQ & Chuỗi DSP',
          icon: <RotateCcw className="w-3.5 h-3.5" />,
          onClick: () => onCapNhatFX(ranh.id, taoChuoiHieuUngMacDinh()),
        },
        ...(ranh.loai_ranh === 'linh_hoat' && !ranh.da_dong_bang && onDongBangRanh
          ? [
              {
                type: 'action' as const,
                label: 'Đóng băng rãnh → WAV OPFS',
                icon: <Snowflake className="w-3.5 h-3.5 text-sky-400" />,
                disabled: ranh.danh_sach_su_kien.length === 0,
                onClick: () => onDongBangRanh(ranh.id),
              },
            ]
          : []),
        ...(ranh.da_dong_bang && onGoDongBangRanh
          ? [
              {
                type: 'action' as const,
                label: 'Gỡ đóng băng rãnh (Khôi phục clip gốc)',
                icon: <Snowflake className="w-3.5 h-3.5 text-[#FFCD00]" />,
                onClick: () => onGoDongBangRanh(ranh.id),
              },
            ]
          : []),
        ...(onNhanDoiRanh
          ? [
              {
                type: 'action' as const,
                label: 'Nhân đôi rãnh',
                icon: <Copy className="w-3.5 h-3.5" />,
                onClick: () => onNhanDoiRanh(ranh.id),
              },
            ]
          : []),
        ...(onXoaRanh
          ? [
              { type: 'separator' as const },
              {
                type: 'action' as const,
                label: 'Xóa rãnh này',
                danger: true,
                disabled: ranhList.length <= 1,
                icon: <Trash2 className="w-3.5 h-3.5" />,
                onClick: () => onXoaRanh(ranh.id),
              },
            ]
          : []),
      ],
    });
  };

  const diChuyenThuTuFX = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= fx.thu_tu.length) return;
    const arr = [...fx.thu_tu];
    const [removed] = arr.splice(idx, 1);
    arr.splice(nextIdx, 0, removed);
    onCapNhatFX(ranhDangChon.id, { ...fx, thu_tu: arr });
  };

  if (thuGon && !cheDoMobile) {
    return (
      <div className="h-9 bg-[#14171E] border-t border-[#232834] px-3 flex items-center justify-between">
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="font-semibold text-slate-100">Bàn Trộn & Hiệu Ứng DSP</span>
          <span className="text-slate-500">·</span>
          <span className="text-[#FFCD00] truncate max-w-[200px]">{ranhDangChon.ten_ranh}</span>
        </div>
        <button
          onClick={onToggleThuGon}
          className="flex items-center gap-1 text-xs text-slate-300 hover:text-white px-2 py-1 rounded hover:bg-[#1E2330]"
        >
          <ChevronUp className="w-4 h-4" />
          <span>Mở rộng</span>
        </button>
      </div>
    );
  }

  const activeBand = eqBands[selectedBandIdx] || eqBands[0];

  return (
    <div className="flex flex-col h-full bg-[#11141B] border-t border-[#232834] overflow-hidden select-none">
      {/* Thanh tiêu đề Mixer */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#161A23] border-b border-[#232834] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold text-slate-100 font-display whitespace-nowrap">
            Bàn Trộn & Chuỗi Hiệu Ứng DSP
          </span>
          <span className="text-xs text-slate-400 hidden sm:inline truncate">
            Rãnh đang chỉnh: <strong className="text-[#FFCD00]">{ranhDangChon.ten_ranh}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {cheDoMobile && (
            <div className="flex items-center gap-1 bg-[#0C0E12] p-0.5 rounded-md border border-[#252A36]">
              <button
                onClick={() => setMobileSubTab('ban_tron')}
                className={`min-h-[40px] px-3 py-1 rounded text-xs font-semibold ${
                  mobileSubTab === 'ban_tron' ? 'bg-[#B91C1C] text-[#FFCD00]' : 'text-slate-300'
                }`}
              >
                Bàn Trộn
              </button>
              <button
                onClick={() => setMobileSubTab('hieu_ung')}
                className={`min-h-[40px] px-3 py-1 rounded text-xs font-semibold ${
                  mobileSubTab === 'hieu_ung' ? 'bg-[#B91C1C] text-[#FFCD00]' : 'text-slate-300'
                }`}
              >
                Hiệu Ứng
              </button>
            </div>
          )}
          {!cheDoMobile && (
            <button
              onClick={onToggleThuGon}
              className="flex items-center gap-1 text-xs text-slate-400 hover:text-white px-2 py-1 rounded hover:bg-[#1E2330]"
            >
              <ChevronDown className="w-4 h-4" />
              <span>Thu gọn</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Khu vực A: Channel Strips (Bàn Trộn) */}
        {(!cheDoMobile || mobileSubTab === 'ban_tron') && (
          <div className="flex-1 flex items-stretch gap-1.5 p-2.5 overflow-x-auto border-b lg:border-b-0 lg:border-r border-[#232834]">
            {ranhList.map((ranh) => {
              const isSel = ranh.id === ranhDangChon.id;
              const bypassed = ranh.tat_tieng || (anySolo && !ranh.doc_tau);

              return (
                <div
                  key={ranh.id}
                  onClick={() => onChonRanh(ranh.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    moMenuKenhMixer(e.clientX, e.clientY, ranh);
                  }}
                  className={`${
                    cheDoMobile ? 'w-[152px]' : 'w-[132px]'
                  } shrink-0 rounded-lg border flex flex-col justify-between cursor-pointer transition-colors overflow-hidden ${
                    isSel
                      ? 'bg-[#191E2A] border-[#FFCD00]/70'
                      : 'bg-[#14171F] border-[#222734] hover:border-[#333A4D]'
                  } ${bypassed ? 'opacity-65' : ''}`}
                >
                  {/* Vạch màu đồng bộ Timeline */}
                  <div className="h-1 w-full shrink-0" style={{ backgroundColor: ranh.mau_sac }} />

                  <div className="p-1.5 flex-1 flex flex-col justify-between gap-1 min-h-0">
                    {/* Bus routing + Freeze + Menu nhanh ... */}
                    <div className="space-y-1" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9px] font-mono-tabular text-slate-400 uppercase tracking-wide truncate">
                          {ranh.loai_ranh === 'nhom' ? 'Bus Nhóm' : ranh.da_dong_bang ? 'Đã Freeze' : 'Kênh'}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {ranh.loai_ranh === 'linh_hoat' && (onDongBangRanh || onGoDongBangRanh) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (ranh.da_dong_bang) onGoDongBangRanh?.(ranh.id);
                                else onDongBangRanh?.(ranh.id);
                              }}
                              title={ranh.da_dong_bang ? 'Gỡ đóng băng rãnh (Unfreeze)' : 'Đóng băng rãnh (Freeze giảm RAM/CPU)'}
                              className={`p-0.5 rounded transition-colors ${
                                ranh.da_dong_bang
                                  ? 'text-sky-300 bg-sky-500/20'
                                  : 'text-slate-500 hover:text-sky-300 hover:bg-[#232938]'
                              }`}
                            >
                              <Snowflake className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              moMenuKenhMixer(rect.left, rect.bottom + 4, ranh);
                            }}
                            title="Tùy chọn kênh Mixer"
                            className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-[#232938]"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {ranh.loai_ranh === 'linh_hoat' && (
                        <select
                          value={ranh.ranh_nhom_id || ''}
                          onChange={(e) =>
                            onCapNhatRanh(ranh.id, {
                              ranh_nhom_id: e.target.value || null,
                            })
                          }
                          className="w-full bg-[#0C0E12] border border-[#252A36] rounded px-1 py-0.5 text-[10px] text-slate-300"
                        >
                          <option value="">Ra Master</option>
                          {groupBuses.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.ten_ranh}
                            </option>
                          ))}
                        </select>
                      )}

                      {/* Insert / FX Chips gọn trên từng kênh */}
                      <div className="grid grid-cols-4 gap-0.5">
                        {(
                          [
                            { key: 'eq', label: 'EQ', on: ranh.hieu_ung_chuoi.eq_bat },
                            { key: 'compressor', label: 'CMP', on: ranh.hieu_ung_chuoi.bo_nen_bat },
                            { key: 'reverb', label: 'REV', on: ranh.hieu_ung_chuoi.khong_gian_bat },
                            { key: 'ducking', label: 'DCK', on: ranh.hieu_ung_chuoi.ha_nen_tu_dong.bat },
                          ] as const
                        ).map((chip) => {
                          const isTabOpen = isSel && activeFxTab === chip.key;
                          return (
                            <button
                              key={chip.key}
                              type="button"
                              onClick={() => {
                                if (isTabOpen) {
                                  const fxCur = ranh.hieu_ung_chuoi;
                                  if (chip.key === 'eq') onCapNhatFX(ranh.id, { ...fxCur, eq_bat: !fxCur.eq_bat });
                                  else if (chip.key === 'compressor') onCapNhatFX(ranh.id, { ...fxCur, bo_nen_bat: !fxCur.bo_nen_bat });
                                  else if (chip.key === 'reverb') onCapNhatFX(ranh.id, { ...fxCur, khong_gian_bat: !fxCur.khong_gian_bat });
                                  else
                                    onCapNhatFX(ranh.id, {
                                      ...fxCur,
                                      ha_nen_tu_dong: { ...fxCur.ha_nen_tu_dong, bat: !fxCur.ha_nen_tu_dong.bat },
                                    });
                                } else {
                                  onChonRanh(ranh.id);
                                  setActiveFxTab(chip.key);
                                  if (cheDoMobile) setMobileSubTab('hieu_ung');
                                }
                              }}
                              title={`${FX_LABELS[chip.key]} — ${chip.on ? 'Đang bật' : 'Đang tắt'} (Bấm để mở, bấm lại để bật/tắt)`}
                              className={`rounded py-0.5 text-[8.5px] font-mono-tabular font-bold border transition-colors ${
                                isTabOpen
                                  ? 'border-[#FFCD00] bg-[#4B5E3B]/55 text-[#FFCD00]'
                                  : chip.on
                                  ? 'border-[#5F744B]/70 bg-[#4B5E3B]/25 text-[#9FC084] hover:border-[#FFCD00]/60'
                                  : 'border-[#222734] bg-[#0D1016] text-slate-500 hover:text-slate-300'
                              }`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Send FX (Vang/Delay dùng chung) */}
                      <div className="space-y-0.5" title="Gửi tín hiệu (Send FX) vào Bus Vang/Delay dùng chung">
                        <div className="flex justify-between text-[9px] font-mono-tabular text-slate-400">
                          <span>Send</span>
                          <span>{Math.round((ranh.gui_fx_muc ?? 0) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={ranh.gui_fx_muc ?? 0}
                          onDoubleClick={() => onCapNhatRanh(ranh.id, { gui_fx_muc: 0 })}
                          onChange={(e) =>
                            onCapNhatRanh(ranh.id, { gui_fx_muc: parseFloat(e.target.value) })
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      {/* Pan Trái-Phải (Nhấp đúp hoặc chạm chữ để đặt lại Giữa) */}
                      <div className="space-y-0.5" title="Nhấp đúp để đặt lại Pan về Giữa">
                        <div className="flex justify-between text-[9px] font-mono-tabular text-slate-400">
                          <span>L</span>
                          <button
                            type="button"
                            onClick={() => onCapNhatRanh(ranh.id, { vi_tri_pan: 0 })}
                            className="hover:text-[#FFCD00]"
                            title="Đặt lại Pan về Giữa"
                          >
                            {ranh.vi_tri_pan === 0 ? 'Giữa' : ranh.vi_tri_pan.toFixed(1)}
                          </button>
                          <span>R</span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={ranh.vi_tri_pan}
                          onDoubleClick={() => onCapNhatRanh(ranh.id, { vi_tri_pan: 0 })}
                          onChange={(e) =>
                            onCapNhatRanh(ranh.id, { vi_tri_pan: parseFloat(e.target.value) })
                          }
                          className="w-full studio-slider"
                        />
                      </div>
                    </div>

                    {/* Fader Âm lượng + Thanh VU Meter & Clip LED */}
                    <div
                      className="flex flex-col items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div
                        className="flex items-center justify-center gap-2"
                        title="Nhấp đúp thanh kéo để đặt lại 0.0 dB"
                      >
                        <input
                          type="range"
                          min={-48}
                          max={6}
                          step={0.5}
                          value={ranh.am_luong_db}
                          onDoubleClick={() => onCapNhatRanh(ranh.id, { am_luong_db: 0 })}
                          onChange={(e) =>
                            onCapNhatRanh(ranh.id, { am_luong_db: parseFloat(e.target.value) })
                          }
                          className="h-[68px] studio-fader"
                        />
                        {/* Clip LED + Thanh đo mức tín hiệu VU/Peak */}
                        <div className="flex flex-col items-center gap-0.5 h-[68px]">
                          <button
                            type="button"
                            ref={(el) => {
                              trackClipRefs.current[ranh.id] = el;
                            }}
                            onClick={() => {
                              trackClipLatchedRef.current[ranh.id] = false;
                            }}
                            title="Đèn báo quá ngưỡng (Clip) — bấm để xóa"
                            style={{ backgroundColor: '#1E232E' }}
                            className="w-2.5 h-1.5 rounded-[1px] border border-[#2C3344] shrink-0"
                          />
                          <div className="w-2.5 flex-1 bg-[#0B0D12] rounded-xs border border-[#252A36] overflow-hidden flex flex-col justify-end">
                            <div
                              ref={(el) => {
                                trackBarRefs.current[ranh.id] = el;
                              }}
                              style={{ height: '0%', backgroundColor: '#7F9968' }}
                              className="w-full transition-[height] duration-75"
                            />
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onCapNhatRanh(ranh.id, { am_luong_db: 0 })}
                        title="Nhấp để đặt lại 0.0 dB"
                        className="text-[10px] font-mono-tabular text-slate-200 hover:text-[#FFCD00]"
                      >
                        {ranh.am_luong_db > 0
                          ? `+${ranh.am_luong_db.toFixed(1)}`
                          : ranh.am_luong_db.toFixed(1)}{' '}
                        dB
                      </button>
                    </div>

                    {/* Nút M (Tắt tiếng) & S (Độc tấu) */}
                    <div className="grid grid-cols-2 gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => onCapNhatRanh(ranh.id, { tat_tieng: !ranh.tat_tieng })}
                        className={`${
                          cheDoMobile ? 'min-h-[38px]' : 'min-h-[24px]'
                        } rounded text-[11px] font-semibold transition-colors ${
                          ranh.tat_tieng
                            ? 'bg-[#DA251D] text-white'
                            : 'bg-[#1D222E] text-slate-400 hover:text-slate-200'
                        }`}
                        title="Tắt tiếng rãnh (Mute)"
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() => onCapNhatRanh(ranh.id, { doc_tau: !ranh.doc_tau })}
                        className={`${
                          cheDoMobile ? 'min-h-[38px]' : 'min-h-[24px]'
                        } rounded text-[11px] font-semibold transition-colors ${
                          ranh.doc_tau
                            ? 'bg-[#FFCD00] text-[#1C0F0D]'
                            : 'bg-[#1D222E] text-slate-400 hover:text-slate-200'
                        }`}
                        title="Độc tấu rãnh (Solo)"
                      >
                        S
                      </button>
                    </div>
                  </div>

                  {/* Chân kênh: hiển thị rõ Tên Rãnh không bị mất */}
                  <div
                    title={ranh.ten_ranh}
                    className="px-2 py-1.5 bg-[#0E1118] border-t border-[#202532] flex items-center gap-1.5 shrink-0"
                  >
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: ranh.mau_sac }}
                    />
                    <span className="text-[11px] font-semibold text-slate-100 truncate">
                      {ranh.ten_ranh}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Kênh Master -14 LUFS: Clip LED, LUFS/Peak live, Limiter & A/B Bypass */}
            <div
              className={`${
                cheDoMobile ? 'w-[162px]' : 'w-[158px] lg:w-[164px]'
              } shrink-0 rounded-lg border border-[#DA251D]/55 bg-[#191418] flex flex-col justify-between overflow-hidden`}
            >
              <div className="h-1 w-full bg-[#DA251D] shrink-0" />
              <div className="p-2 flex-1 flex flex-col justify-between gap-1">
                <div>
                  <p className="text-[11px] font-bold text-[#FFCD00] tracking-wide">MASTER BUS</p>
                  <p className="text-[10px] text-slate-400">Trần chuẩn -1.0 dBFS</p>
                </div>

                {/* Thanh đo Stereo + Clip LED bấm để xóa */}
                <div className="flex items-end justify-center gap-3 flex-1 min-h-[76px] my-0.5">
                  {[
                    { label: 'L', barRef: masterBarLRef, clipRef: masterClipLRef, key: 'l' as const },
                    { label: 'R', barRef: masterBarRRef, clipRef: masterClipRRef, key: 'r' as const },
                  ].map((ch) => (
                    <div key={ch.label} className="flex flex-col items-center gap-1 h-full">
                      <button
                        type="button"
                        ref={ch.clipRef}
                        onClick={() => {
                          masterClipLatchedRef.current[ch.key] = false;
                        }}
                        title={`Đèn báo quá ngưỡng kênh ${ch.label} — bấm để đặt lại`}
                        style={{ backgroundColor: '#1E232E' }}
                        className="w-3.5 h-1.5 rounded-[1px] border border-[#343C4F] shrink-0"
                      />
                      <div className="w-3.5 flex-1 bg-[#0C0E12] rounded-sm overflow-hidden flex flex-col justify-end border border-[#252A36]">
                        <div
                          ref={ch.barRef}
                          style={{ height: '0%', backgroundColor: '#7F9968' }}
                          className="w-full transition-[height] duration-75"
                        />
                      </div>
                      <span className="text-[9px] font-mono-tabular text-slate-400">{ch.label}</span>
                    </div>
                  ))}
                </div>

                {/* Nút Limiter ON/OFF & Bypass A/B so sánh trước/sau */}
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !masterLimiterOn;
                      setMasterLimiterOn(next);
                      audioEngine.datMasterLimiterBat(next);
                    }}
                    title="Bật/Tắt bộ giới hạn True-Peak Limiter -1.0 dBFS"
                    className={`rounded border px-1 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                      masterLimiterOn && !masterBypassOn
                        ? 'border-[#6E8758] bg-[#4B5E3B]/45 text-[#C5DBB2]'
                        : 'border-[#2E3545] bg-[#14171F] text-slate-400 hover:text-white'
                    }`}
                  >
                    {masterLimiterOn ? 'LIM Bật' : 'LIM Tắt'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !masterBypassOn;
                      setMasterBypassOn(next);
                      audioEngine.datMasterBypass(next);
                    }}
                    title="So sánh A/B tầng Master: bỏ qua bộ giới hạn Limiter/Worklet (không tắt FX từng rãnh)"
                    className={`rounded border px-1 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                      masterBypassOn
                        ? 'border-[#FFCD00] bg-[#B91C1C] text-[#FFCD00]'
                        : 'border-[#2E3545] bg-[#14171F] text-slate-300 hover:text-[#FFCD00]'
                    }`}
                  >
                    {masterBypassOn ? 'Gốc LIM' : 'LIM A/B'}
                  </button>
                </div>
              </div>

              <div className="px-2 py-1.5 bg-[#0E1118] border-t border-[#DA251D]/30 flex flex-col items-center leading-tight">
                <span ref={masterLufsRef} className="text-[10px] font-mono-tabular font-semibold text-[#9FC084] whitespace-nowrap">
                  -14 LUFS Sẵn sàng
                </span>
                <span ref={masterPeakRef} className="text-[9px] font-mono-tabular text-slate-400 whitespace-nowrap">
                  Peak --
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Khu vực B: Chuỗi Hiệu Ứng DSP & Parametric EQ */}
        {(!cheDoMobile || mobileSubTab === 'hieu_ung') && (
          <div className="w-full lg:w-[590px] xl:w-[640px] shrink-0 flex flex-col md:flex-row overflow-hidden bg-[#12151C]">
            {/* Cột thứ tự chuỗi FX */}
            <div className="w-full md:w-[228px] shrink-0 border-b md:border-b-0 md:border-r border-[#232834] p-2 space-y-1.5 overflow-y-auto">
              <p className="text-[11px] font-medium text-slate-400 px-1">
                Thứ tự xử lý DSP
              </p>
              {fx.thu_tu.map((fxKey, idx) => {
                const isActive = activeFxTab === fxKey;
                const enabled =
                  fxKey === 'eq'
                    ? fx.eq_bat
                    : fxKey === 'compressor'
                    ? fx.bo_nen_bat
                    : fxKey === 'reverb'
                    ? fx.khong_gian_bat
                    : fx.ha_nen_tu_dong.bat;

                const toggleEnable = (e: React.MouseEvent) => {
                  e.stopPropagation();
                  if (fxKey === 'eq') onCapNhatFX(ranhDangChon.id, { ...fx, eq_bat: !fx.eq_bat });
                  else if (fxKey === 'compressor')
                    onCapNhatFX(ranhDangChon.id, { ...fx, bo_nen_bat: !fx.bo_nen_bat });
                  else if (fxKey === 'reverb')
                    onCapNhatFX(ranhDangChon.id, { ...fx, khong_gian_bat: !fx.khong_gian_bat });
                  else
                    onCapNhatFX(ranhDangChon.id, {
                      ...fx,
                      ha_nen_tu_dong: { ...fx.ha_nen_tu_dong, bat: !fx.ha_nen_tu_dong.bat },
                    });
                };

                return (
                  <div
                    key={fxKey}
                    onClick={() => setActiveFxTab(fxKey)}
                    className={`flex items-center justify-between gap-1.5 rounded-md border px-2 py-2 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#B91C1C]/20 border-[#FFCD00]/60'
                        : 'bg-[#151821] border-[#222734] hover:border-[#32394A]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <button
                        onClick={toggleEnable}
                        title="Bật/Tắt hiệu ứng"
                        className={`p-1 rounded shrink-0 ${
                          enabled ? 'text-[#9FC084] bg-[#4B5E3B]/35' : 'text-slate-500 bg-slate-800/60'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                      </button>
                      <span
                        title={FX_LABELS[fxKey]}
                        className="text-xs font-medium text-slate-100 whitespace-nowrap truncate"
                      >
                        {FX_LABELS[fxKey]}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          diChuyenThuTuFX(idx, -1);
                        }}
                        disabled={idx === 0}
                        title="Đẩy lên trước"
                        className="p-0.5 text-slate-400 hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          diChuyenThuTuFX(idx, 1);
                        }}
                        disabled={idx === fx.thu_tu.length - 1}
                        title="Đẩy xuống sau"
                        className="p-0.5 text-slate-400 hover:text-white disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Chi tiết Plugin FX đang chọn */}
            <div className="flex-1 p-2.5 overflow-y-auto min-w-0">
              {activeFxTab === 'eq' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-100 whitespace-nowrap">
                        Parametric EQ 8 Dải
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onCapNhatFX(ranhDangChon.id, {
                            ...fx,
                            eq_bat: true,
                            eq_hpf_80: !fx.eq_hpf_80,
                          })
                        }
                        title="Cắt bớt âm ồm / tiếng gió dưới 80 Hz"
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                          fx.eq_hpf_80
                            ? 'bg-[#4B5E3B]/35 border-[#6E8758] text-[#C5DBB2]'
                            : 'bg-[#0C0E12] border-[#252A36] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        HPF 80Hz
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={eqPresetId}
                        onChange={(e) => apDungPresetEQ(e.target.value)}
                        className="bg-[#0C0E12] border border-[#252A36] rounded px-1.5 py-0.5 text-[11px] text-slate-200"
                      >
                        <option value="">Mẫu EQ...</option>
                        {EQ_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.ten}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => apDungPresetEQ('phang')}
                        className="text-[11px] text-slate-400 hover:text-[#FFCD00] whitespace-nowrap"
                      >
                        0 dB
                      </button>
                    </div>
                  </div>

                  {/* Canvas Parametric EQ tương tác trực tiếp */}
                  <canvas
                    ref={spectrumCanvasRef}
                    width={380}
                    height={112}
                    onPointerDown={xuLyCanvasPointerDown}
                    onPointerMove={xuLyCanvasPointerMove}
                    onPointerUp={xuLyCanvasPointerUp}
                    onPointerCancel={xuLyCanvasPointerUp}
                    onWheel={(e) => {
                      e.preventDefault();
                      const delta = e.deltaY > 0 ? -0.2 : 0.2;
                      const next = eqBands.map((b, i) =>
                        i === selectedBandIdx
                          ? { ...b, q: Number(Math.max(0.5, Math.min(6, b.q + delta)).toFixed(1)) }
                          : b
                      );
                      capNhatBandEQ(next);
                    }}
                    title="Kéo thả điểm EQ (Ngang: Tần số · Dọc: dB · Cuộn chuột: Độ rộng Q)"
                    className="w-full h-[112px] rounded border border-[#252A36] cursor-crosshair touch-none"
                  />

                  {/* Tinh chỉnh chính xác dải đang chọn (Tần số, dB, Độ rộng Q) + 8 nút chọn nhanh */}
                  <div className="rounded-md border border-[#222734] bg-[#0D1016] p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-1 overflow-x-auto pb-0.5">
                      {eqBands.map((band, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedBandIdx(idx)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular whitespace-nowrap border transition-colors ${
                            selectedBandIdx === idx
                              ? 'bg-[#B91C1C]/25 border-[#DA251D] text-[#FFCD00]'
                              : 'bg-[#141822] border-[#252A36] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {band.freq >= 1000 ? `${(band.freq / 1000).toFixed(1)}k` : band.freq}
                          <span className="ml-1 text-slate-300">
                            {band.gain > 0 ? `+${band.gain.toFixed(0)}` : band.gain.toFixed(0)}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-0.5">
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px]">
                          <span className="text-slate-400">Tần số #{selectedBandIdx + 1}</span>
                          <span className="font-mono-tabular text-slate-200">
                            {activeBand.freq >= 1000
                              ? `${(activeBand.freq / 1000).toFixed(2)}k`
                              : `${activeBand.freq}Hz`}
                          </span>
                        </div>
                        <input
                          type="range"
                          className="w-full studio-slider"
                          min={MIN_FREQ}
                          max={MAX_FREQ}
                          step={10}
                          value={activeBand.freq}
                          onChange={(e) => {
                            const freq = parseInt(e.target.value, 10);
                            capNhatBandEQ(
                              eqBands.map((b, i) => (i === selectedBandIdx ? { ...b, freq } : b))
                            );
                          }}
                        />
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px]">
                          <span className="text-slate-400">Biên độ</span>
                          <span className="font-mono-tabular text-[#FFCD00]">
                            {activeBand.gain > 0
                              ? `+${activeBand.gain.toFixed(1)}`
                              : activeBand.gain.toFixed(1)}{' '}
                            dB
                          </span>
                        </div>
                        <input
                          type="range"
                          className="w-full studio-slider"
                          min={-12}
                          max={12}
                          step={0.5}
                          value={activeBand.gain}
                          onChange={(e) => {
                            const gain = parseFloat(e.target.value);
                            capNhatBandEQ(
                              eqBands.map((b, i) => (i === selectedBandIdx ? { ...b, gain } : b))
                            );
                          }}
                        />
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px]">
                          <span className="text-slate-400">Độ rộng Q</span>
                          <span className="font-mono-tabular text-[#9FC084]">
                            {activeBand.q.toFixed(1)}
                          </span>
                        </div>
                        <input
                          type="range"
                          className="w-full studio-slider"
                          min={0.5}
                          max={6.0}
                          step={0.1}
                          value={activeBand.q}
                          onChange={(e) => {
                            const q = parseFloat(e.target.value);
                            capNhatBandEQ(
                              eqBands.map((b, i) => (i === selectedBandIdx ? { ...b, q } : b))
                            );
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeFxTab === 'compressor' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">
                      Bộ Nén Độ Động (Compressor / Limiter)
                    </span>
                    <button
                      onClick={() =>
                        onCapNhatFX(ranhDangChon.id, {
                          ...fx,
                          bo_nen_bat: true,
                          bo_nen: { nguong_db: -20, ty_le: 4.5, tan_cong_ms: 6, nha_ms: 110 },
                        })
                      }
                      className="text-[11px] text-[#FFCD00] hover:underline"
                    >
                      Chuẩn Giọng Nói
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { key: 'nguong_db' as const, label: 'Ngưỡng nén (Threshold)', min: -40, max: 0, step: 1, unit: ' dB' },
                      { key: 'ty_le' as const, label: 'Tỷ lệ nén (Ratio)', min: 1, max: 20, step: 0.5, unit: ':1' },
                      { key: 'tan_cong_ms' as const, label: 'Tấn công (Attack)', min: 1, max: 80, step: 1, unit: ' ms' },
                      { key: 'nha_ms' as const, label: 'Nhả nén (Release)', min: 20, max: 500, step: 10, unit: ' ms' },
                    ].map((c) => (
                      <div key={c.key} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">{c.label}</span>
                          <span className="font-mono-tabular text-slate-200">
                            {fx.bo_nen[c.key]}
                            {c.unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          className="w-full studio-slider"
                          min={c.min}
                          max={c.max}
                          step={c.step}
                          value={fx.bo_nen[c.key]}
                          onChange={(e) =>
                            onCapNhatFX(ranhDangChon.id, {
                              ...fx,
                              bo_nen_bat: true,
                              bo_nen: { ...fx.bo_nen, [c.key]: parseFloat(e.target.value) },
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeFxTab === 'reverb' && (
                <div className="space-y-3">
                  <span className="text-xs font-semibold text-slate-100 block">
                    Mô Phỏng Không Gian (Reverb & Delay)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {KHONG_GIAN_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() =>
                          onCapNhatFX(ranhDangChon.id, {
                            ...fx,
                            khong_gian_bat: true,
                            khong_gian: { ...fx.khong_gian, moi_truong: opt.id },
                          })
                        }
                        className={`py-1.5 px-2 rounded text-xs font-medium border transition-colors ${
                          fx.khong_gian.moi_truong === opt.id
                            ? 'bg-[#B91C1C]/25 border-[#DA251D] text-[#FFCD00]'
                            : 'bg-[#0C0E12] border-[#252A36] text-slate-300'
                        }`}
                      >
                        {opt.ten}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400">Độ vang (Mix)</span>
                      <span className="font-mono-tabular text-slate-200">
                        {Math.round(fx.khong_gian.do_vang * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      className="w-full studio-slider"
                      min={0}
                      max={1}
                      step={0.02}
                      value={fx.khong_gian.do_vang}
                      onChange={(e) =>
                        onCapNhatFX(ranhDangChon.id, {
                          ...fx,
                          khong_gian_bat: true,
                          khong_gian: { ...fx.khong_gian, do_vang: parseFloat(e.target.value) },
                        })
                      }
                    />
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400">Độ trễ (Delay) & Hồi tiếp</span>
                      <span className="font-mono-tabular text-slate-200">
                        {Math.round(fx.khong_gian.do_tre_giay * 1000)} ms ·{' '}
                        {Math.round(fx.khong_gian.hoi_tiep_tre * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      className="w-full studio-slider"
                      min={0}
                      max={0.7}
                      step={0.02}
                      value={fx.khong_gian.hoi_tiep_tre}
                      onChange={(e) =>
                        onCapNhatFX(ranhDangChon.id, {
                          ...fx,
                          khong_gian_bat: true,
                          khong_gian: { ...fx.khong_gian, hoi_tiep_tre: parseFloat(e.target.value) },
                        })
                      }
                    />
                  </div>
                </div>
              )}

              {activeFxTab === 'ducking' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">
                      Hạ Nền Tự Động (RMS Sidechain)
                    </span>
                    <button
                      onClick={() =>
                        onCapNhatFX(ranhDangChon.id, {
                          ...fx,
                          ha_nen_tu_dong: { ...fx.ha_nen_tu_dong, bat: !fx.ha_nen_tu_dong.bat },
                        })
                      }
                      className={`px-2.5 py-1 rounded text-xs font-semibold ${
                        fx.ha_nen_tu_dong.bat
                          ? 'bg-[#4B5E3B] border border-[#6E8758] text-[#FFCD00]'
                          : 'bg-[#1D222E] text-slate-300'
                      }`}
                    >
                      {fx.ha_nen_tu_dong.bat ? 'Đang Bật' : 'Đang Tắt'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Đọc năng lượng RMS thực tế từ một rãnh lẻ hoặc cả Bus nhóm làm chuẩn, tự nén xuống mượt theo Attack/Release.
                  </p>
                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-300">
                      Nguồn kích hoạt (Rãnh hoặc Bus nhóm):
                    </label>
                    <select
                      value={fx.ha_nen_tu_dong.ranh_chuan_id || ''}
                      onChange={(e) =>
                        onCapNhatFX(ranhDangChon.id, {
                          ...fx,
                          ha_nen_tu_dong: {
                            ...fx.ha_nen_tu_dong,
                            bat: !!e.target.value,
                            ranh_chuan_id: e.target.value || null,
                          },
                        })
                      }
                      className="w-full rounded-md border border-[#2B3140] bg-[#0C0E12] px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="">— Chọn rãnh hoặc Bus nhóm —</option>
                      {ranhList
                        .filter((r) => r.id !== ranhDangChon.id)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.loai_ranh === 'nhom' ? `[BUS] ${r.ten_ranh}` : r.ten_ranh}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Mức hạ nền</span>
                        <span className="font-mono-tabular text-[#FFCD00]">
                          {fx.ha_nen_tu_dong.muc_giam_db} dB
                        </span>
                      </div>
                      <input
                        type="range"
                        className="w-full studio-slider"
                        min={-24}
                        max={-3}
                        step={1}
                        value={fx.ha_nen_tu_dong.muc_giam_db}
                        onChange={(e) =>
                          onCapNhatFX(ranhDangChon.id, {
                            ...fx,
                            ha_nen_tu_dong: {
                              ...fx.ha_nen_tu_dong,
                              muc_giam_db: parseInt(e.target.value, 10),
                            },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Ngưỡng RMS</span>
                        <span className="font-mono-tabular text-slate-200">
                          {fx.ha_nen_tu_dong.nguong_db ?? -28} dB
                        </span>
                      </div>
                      <input
                        type="range"
                        className="w-full studio-slider"
                        min={-48}
                        max={-6}
                        step={1}
                        value={fx.ha_nen_tu_dong.nguong_db ?? -28}
                        onChange={(e) =>
                          onCapNhatFX(ranhDangChon.id, {
                            ...fx,
                            ha_nen_tu_dong: {
                              ...fx.ha_nen_tu_dong,
                              nguong_db: parseInt(e.target.value, 10),
                            },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Tấn công (Attack)</span>
                        <span className="font-mono-tabular text-slate-200">
                          {fx.ha_nen_tu_dong.tan_cong_ms ?? 35} ms
                        </span>
                      </div>
                      <input
                        type="range"
                        className="w-full studio-slider"
                        min={5}
                        max={150}
                        step={5}
                        value={fx.ha_nen_tu_dong.tan_cong_ms ?? 35}
                        onChange={(e) =>
                          onCapNhatFX(ranhDangChon.id, {
                            ...fx,
                            ha_nen_tu_dong: {
                              ...fx.ha_nen_tu_dong,
                              tan_cong_ms: parseInt(e.target.value, 10),
                            },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Nhả nén (Release)</span>
                        <span className="font-mono-tabular text-slate-200">
                          {fx.ha_nen_tu_dong.nha_ms ?? 240} ms
                        </span>
                      </div>
                      <input
                        type="range"
                        className="w-full studio-slider"
                        min={60}
                        max={800}
                        step={20}
                        value={fx.ha_nen_tu_dong.nha_ms ?? 240}
                        onChange={(e) =>
                          onCapNhatFX(ranhDangChon.id, {
                            ...fx,
                            ha_nen_tu_dong: {
                              ...fx.ha_nen_tu_dong,
                              nha_ms: parseInt(e.target.value, 10),
                            },
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
