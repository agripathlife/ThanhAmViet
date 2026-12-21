import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlignStartVertical,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Edit3,
  Grid3X3,
  Layers,
  Magnet,
  Maximize2,
  Mic,
  MoreHorizontal,
  Music2,
  Plus,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DiemTuDong,
  DuAnThanhAm,
  LoaiThongSoTuDong,
  MauDaLuu,
  RanhAmThanh,
  SuKienAmThanh,
} from '../types/project';
import { MucDanhMucAmThanh } from '../types/soundCatalog';
import { ContextMenuState } from './ContextMenu';
import { dbToGain } from '../audio/audioEngine';
import { transportClock } from '../audio/transportClock';

interface TimelineCanvasProps {
  duAn: DuAnThanhAm;
  ranhDangChonId: string;
  suKienDangChonId: string | null;
  dangThuAm: boolean;
  pxPerSec: number;
  snapBat: boolean;
  coDuLieuTuDongSaoChep?: boolean;
  onSetPxPerSec: (next: number | ((prev: number) => number)) => void;
  onToggleSnap: () => void;
  onChonRanh: (ranhId: string) => void;
  onChonSuKien: (ranhId: string, suKienId: string | null) => void;
  onTuaThoiGian: (sec: number) => void;
  onDiChuyenSuKien: (ranhId: string, suKienId: string, mocMoi: number) => void;
  onCapNhatSuKien: (
    ranhId: string,
    suKienId: string,
    patch: Partial<SuKienAmThanh>,
    luuLichSu?: boolean
  ) => void;
  onCatSuKienTaiKimPhat: (ranhId: string, suKienId: string) => void;
  onNhanDoiSuKien: (ranhId: string, suKienId: string) => void;
  onTachLopThanhRanh: (ranhId: string, suKienId: string) => void;
  onXoaSuKien: (ranhId: string, suKienId: string) => void;
  onCanChinhTransient: (ranhId: string, suKienId: string) => void;
  onMoTrinhBienTapClip?: (ranhId: string, sk: SuKienAmThanh) => void;
  onTaoClipMidiTrong?: (ranhId: string, mocGiay?: number) => void;
  onTaoClipPattern?: (ranhId: string, mocGiay?: number) => void;
  onDongBangRanh?: (ranhId: string) => void;
  onGoDongBangRanh?: (ranhId: string) => void;
  onGhepTakeRanh?: (ranhId: string) => void;
  onSaoChepTuDong?: (points: DiemTuDong[]) => void;
  onDanTuDong?: (ranhId: string, param: LoaiThongSoTuDong) => void;
  onThemRanhMoi: (loai: 'linh_hoat' | 'nhom') => void;
  onDoiTenRanh: (ranhId: string, tenMoi: string) => void;
  onNhanDoiRanh: (ranhId: string) => void;
  onDoiMauRanh: (ranhId: string, mauMoi: string) => void;
  onGanBusRanh: (ranhId: string, busId: string | null) => void;
  onXoaRanh: (ranhId: string) => void;
  onToggleRanhProp: (ranhId: string, prop: 'tat_tieng' | 'doc_tau' | 'thu_am') => void;
  onChonThongSoTuDong: (ranhId: string, param: LoaiThongSoTuDong | null) => void;
  onCapNhatDiemTuDong: (
    ranhId: string,
    param: LoaiThongSoTuDong,
    points: DiemTuDong[],
    luuLichSu?: boolean
  ) => void;
  onChupAnhLichSu?: () => void;
  onThaMauVaoTimeline: (ranhId: string, item: MucDanhMucAmThanh, mocGiay: number) => void;
  onThaMauDaLuuVaoTimeline?: (ranhId: string, mau: MauDaLuu, mocGiay: number) => void;
  onBatDungThuAm: (ranhId: string) => void;
  onOpenContextMenu: (menu: ContextMenuState) => void;
}

const THONG_SO_TU_DONG_LABELS: Record<LoaiThongSoTuDong, string> = {
  am_luong_db: 'Âm lượng (dB)',
  vi_tri_pan: 'Trái–Phải (Pan)',
  do_vang: 'Độ vang (Reverb)',
  tan_so_cat: 'Tần số cắt (Filter)',
};

const MAU_RANH_CHUAN = ['#38BDF8', '#F59E0B', '#10B981', '#A78BFA', '#FB923C', '#F472B6', '#EF4444'];

const ClipWaveformCanvas: React.FC<{
  suKien: SuKienAmThanh;
  width: number;
  height: number;
  color: string;
  selected: boolean;
  bpm: number;
}> = React.memo(({ suKien, width, height, color, selected, bpm }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || width <= 2 || height <= 4) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const clipGainDb = suKien.am_luong_db ?? 0;
    const gainScale = Math.max(0.14, Math.min(1.85, dbToGain(clipGainDb)));
    const effDur = Math.max(0.1, suKien.thoi_luong / Math.max(0.5, suKien.toc_do_thoi_gian || 1));

    // Đường tham chiếu 0 dB
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (suKien.la_pattern_nhip && suKien.pattern_rows && suKien.pattern_rows.length > 0) {
      const rows = suKien.pattern_rows;
      const totalCols = Math.max(8, rows[0]?.cac_buoc.length || 16);
      const rowH = Math.max(3, (height - 6) / rows.length);
      const colW = width / totalCols;
      ctx.fillStyle = selected ? '#FFCD00' : color;
      ctx.globalAlpha = Math.max(0.35, Math.min(1, gainScale * 0.85));
      rows.forEach((r, rIdx) => {
        for (let c = 0; c < totalCols; c++) {
          if (!r.cac_buoc[c % r.cac_buoc.length]) continue;
          ctx.fillRect(c * colW + 1, 3 + rIdx * rowH, Math.max(2, colW - 2), Math.max(2, rowH - 1));
        }
      });
      ctx.globalAlpha = 1;
    } else if (suKien.loai === 'midi' && suKien.not_nhac) {
      const notes = suKien.not_nhac;
      const minM = 48;
      const maxM = 79;
      const secPerBeat = 60 / Math.max(40, bpm || 104);
      ctx.fillStyle = selected ? '#FFCD00' : color;
      ctx.globalAlpha = Math.max(0.3, Math.min(1, gainScale * 0.9));
      notes.forEach((n) => {
        const nx = ((n.vi_tri_phach * secPerBeat) / effDur) * width;
        const nw = Math.max(4, ((n.do_dai_phach * secPerBeat) / effDur) * width);
        const ny =
          height -
          6 -
          ((Math.min(maxM, Math.max(minM, n.cao_do_midi)) - minM) / (maxM - minM)) * (height - 14);
        ctx.fillRect(nx, ny, nw, 4);
      });
      ctx.globalAlpha = 1;
    } else {
      const peaks =
        suKien.peaks && suKien.peaks.length > 0 ? suKien.peaks : [0.2, 0.5, 0.8, 0.4, 0.6, 0.3];
      const renderPeaks = suKien.dao_nguoc ? [...peaks].reverse() : peaks;
      const midY = height / 2;
      const barCount = Math.max(8, Math.floor(width / 2.5));

      ctx.fillStyle = selected ? 'rgba(255, 205, 0, 0.92)' : `${color}CC`;
      for (let i = 0; i < barCount; i++) {
        const pIdx = Math.min(renderPeaks.length - 1, Math.floor((i / barCount) * renderPeaks.length));
        const amp = Math.max(0.05, Math.min(1.0, renderPeaks[pIdx] * gainScale));
        const barH = amp * Math.max(10, height - 8);
        const x = (i / barCount) * width;
        ctx.fillRect(x, midY - barH / 2, 1.5, barH);
      }
    }

    // Vẽ đường dốc Fade In / Out trực quan cho mọi loại clip
    const fadeInW = Math.min(width * 0.45, ((suKien.noi_cheo_vao || 0) / effDur) * width);
    const fadeOutW = Math.min(width * 0.45, ((suKien.noi_cheo_ra || 0) / effDur) * width);

    if (fadeInW > 2) {
      ctx.fillStyle = 'rgba(12, 14, 18, 0.52)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(fadeInW, 0);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#FFCD00';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(fadeInW, 0);
      ctx.stroke();
    }
    if (fadeOutW > 2) {
      ctx.fillStyle = 'rgba(12, 14, 18, 0.52)';
      ctx.beginPath();
      ctx.moveTo(width - fadeOutW, 0);
      ctx.lineTo(width, 0);
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#FFCD00';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(width - fadeOutW, 0);
      ctx.lineTo(width, height);
      ctx.stroke();
    }
  }, [
    suKien.peaks,
    suKien.am_luong_db,
    suKien.noi_cheo_vao,
    suKien.noi_cheo_ra,
    suKien.dao_nguoc,
    suKien.thoi_luong,
    suKien.toc_do_thoi_gian,
    suKien.loai,
    suKien.la_pattern_nhip,
    suKien.not_nhac,
    suKien.pattern_rows,
    width,
    height,
    color,
    selected,
    bpm,
  ]);

  return <canvas ref={ref} style={{ width, height }} className="block pointer-events-none" />;
});

type ClipDragMode =
  | {
      kind: 'move';
      ranhId: string;
      suKienId: string;
      startX: number;
      origMoc: number;
    }
  | {
      kind: 'trim_left';
      ranhId: string;
      suKienId: string;
      startX: number;
      origMoc: number;
      origDur: number;
      origCatDau: number;
    }
  | {
      kind: 'trim_right';
      ranhId: string;
      suKienId: string;
      startX: number;
      origDur: number;
    }
  | {
      kind: 'fade_in';
      ranhId: string;
      suKienId: string;
      startX: number;
      origFade: number;
      maxFade: number;
    }
  | {
      kind: 'fade_out';
      ranhId: string;
      suKienId: string;
      startX: number;
      origFade: number;
      maxFade: number;
    }
  | {
      kind: 'clip_gain';
      ranhId: string;
      suKienId: string;
      startY: number;
      origDb: number;
      moved: boolean;
    }
  | {
      kind: 'auto_point';
      ranhId: string;
      param: LoaiThongSoTuDong;
      pointId: string;
      startX: number;
      startY: number;
      origTime: number;
      origVal: number;
      laneHeight: number;
    };

export const TimelineCanvas: React.FC<TimelineCanvasProps> = React.memo(({
  duAn,
  ranhDangChonId,
  suKienDangChonId,
  dangThuAm,
  pxPerSec,
  snapBat,
  coDuLieuTuDongSaoChep = false,
  onSetPxPerSec,
  onToggleSnap,
  onChonRanh,
  onChonSuKien,
  onTuaThoiGian,
  onDiChuyenSuKien,
  onCapNhatSuKien,
  onCatSuKienTaiKimPhat,
  onNhanDoiSuKien,
  onTachLopThanhRanh,
  onXoaSuKien,
  onCanChinhTransient,
  onMoTrinhBienTapClip,
  onTaoClipMidiTrong,
  onTaoClipPattern,
  onDongBangRanh,
  onGoDongBangRanh,
  onGhepTakeRanh,
  onSaoChepTuDong,
  onDanTuDong,
  onThemRanhMoi,
  onDoiTenRanh,
  onNhanDoiRanh,
  onDoiMauRanh,
  onGanBusRanh,
  onXoaRanh,
  onToggleRanhProp,
  onChonThongSoTuDong,
  onCapNhatDiemTuDong,
  onChupAnhLichSu,
  onThaMauVaoTimeline,
  onThaMauDaLuuVaoTimeline,
  onBatDungThuAm,
  onOpenContextMenu,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const dragUndoSavedRef = useRef(false);
  const [trackHeight, setTrackHeight] = useState(86);
  const [snapBuocGiay, setSnapBuocGiay] = useState<number>(0.25);
  const [dragState, setDragState] = useState<ClipDragMode | null>(null);
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [dragHoverRanhId, setDragHoverRanhId] = useState<string | null>(null);
  const [expandedClips, setExpandedClips] = useState<Record<string, boolean>>({});
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingTrackName, setEditingTrackName] = useState('');
  const [gainPopoverClipId, setGainPopoverClipId] = useState<string | null>(null);
  const [liveDragBadge, setLiveDragBadge] = useState<{
    clipId: string;
    text: string;
  } | null>(null);
  const [touchMenuClip, setTouchMenuClip] = useState<{
    ranhId: string;
    suKien: SuKienAmThanh;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(72);
  const desktopPlayheadRef = useRef<HTMLDivElement>(null);
  const mobilePlayheadRef = useRef<HTMLDivElement>(null);

  // Cập nhật vị trí kim phát (Playhead) trực tiếp qua DOM ở 60–120 FPS (không re-render cây React)
  useEffect(() => {
    return transportClock.dangKy((sec) => {
      if (desktopPlayheadRef.current) {
        desktopPlayheadRef.current.style.left = `${248 + sec * pxPerSec}px`;
      }
      if (mobilePlayheadRef.current) {
        mobilePlayheadRef.current.style.left = `${168 + sec * pxPerSec}px`;
      }
    });
  }, [pxPerSec]);

  const timelineWidth = Math.max(900, Math.ceil(duAn.do_dai_giay * pxPerSec) + 140);
  const busRanhList = useMemo(
    () => duAn.danh_sach_ranh.filter((r) => r.loai_ranh === 'nhom'),
    [duAn.danh_sach_ranh]
  );

  // Thu thập mép các clip khác để bắt dính thông minh (Snap Guide)
  const layCacMocCanhClip = (excludeClipId?: string): number[] => {
    const edges = new Set<number>([0, transportClock.layViTri()]);
    duAn.danh_sach_ranh.forEach((r) => {
      r.danh_sach_su_kien.forEach((sk) => {
        if (sk.id === excludeClipId) return;
        const eff = sk.thoi_luong / Math.max(0.5, sk.toc_do_thoi_gian || 1);
        edges.add(Number(sk.moc_thoi_gian.toFixed(2)));
        edges.add(Number((sk.moc_thoi_gian + eff).toFixed(2)));
      });
    });
    return Array.from(edges);
  };

  const tinhMocSnap = (rawSec: number, excludeClipId?: string): number => {
    const clamped = Math.max(0, rawSec);
    if (!snapBat) return Number(clamped.toFixed(2));
    const edges = layCacMocCanhClip(excludeClipId);
    const magnetThresh = 10 / pxPerSec;
    for (const edge of edges) {
      if (Math.abs(clamped - edge) <= magnetThresh) {
        return Number(edge.toFixed(2));
      }
    }
    const step = snapBuocGiay === 0 ? 60 / duAn.nhip_bpm : snapBuocGiay;
    return Number((Math.round(clamped / step) * step).toFixed(2));
  };

  // Xử lý chống chồng lấn nhãn Marker
  const markersBoTri = useMemo(() => {
    const sorted = [...duAn.the_danh_dau_sfx].sort((a, b) => a.moc_thoi_gian - b.moc_thoi_gian);
    let lastLane0EndPx = -999;
    let lastLane1EndPx = -999;
    return sorted.map((m) => {
      const xPx = m.moc_thoi_gian * pxPerSec;
      const estWidth = Math.min(138, Math.max(68, m.ten_the.length * 6.5 + 24));
      if (xPx >= lastLane0EndPx + 8) {
        lastLane0EndPx = xPx + estWidth;
        return { marker: m, lane: 0 as const, compact: false };
      }
      if (xPx >= lastLane1EndPx + 8) {
        lastLane1EndPx = xPx + estWidth;
        return { marker: m, lane: 1 as const, compact: false };
      }
      return { marker: m, lane: 1 as const, compact: true };
    });
  }, [duAn.the_danh_dau_sfx, pxPerSec]);

  let selectedRanh: RanhAmThanh | null = null;
  let selectedClip: SuKienAmThanh | null = null;
  for (const r of duAn.danh_sach_ranh) {
    const found = r.danh_sach_su_kien.find((s) => s.id === suKienDangChonId);
    if (found) {
      selectedRanh = r;
      selectedClip = found;
      break;
    }
  }

  useEffect(() => {
    if (!dragState) {
      dragUndoSavedRef.current = false;
      return;
    }
    const ensureUndoSnapshot = () => {
      if (!dragUndoSavedRef.current) {
        dragUndoSavedRef.current = true;
        onChupAnhLichSu?.();
      }
    };
    const handleMove = (e: PointerEvent) => {
      if (dragState.kind === 'clip_gain') {
        const dy = dragState.startY - e.clientY;
        const moved = dragState.moved || Math.abs(dy) > 3;
        if (moved && !dragState.moved) {
          setDragState({ ...dragState, moved: true });
        }
        if (moved) {
          ensureUndoSnapshot();
          const nextDb = Number(
            Math.max(-24, Math.min(12, dragState.origDb + dy * 0.22)).toFixed(1)
          );
          setLiveDragBadge({
            clipId: dragState.suKienId,
            text: `${nextDb > 0 ? '+' : ''}${nextDb.toFixed(1)} dB`,
          });
          onCapNhatSuKien(dragState.ranhId, dragState.suKienId, { am_luong_db: nextDb }, false);
        }
        return;
      }

      if (dragState.kind === 'auto_point') {
        ensureUndoSnapshot();
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        const nextTime = Math.max(
          0,
          Math.min(duAn.do_dai_giay, Number((dragState.origTime + dx / pxPerSec).toFixed(2)))
        );
        const nextVal = Math.max(
          0,
          Math.min(1, Number((dragState.origVal - dy / Math.max(32, dragState.laneHeight)).toFixed(2)))
        );
        const targetRanh = duAn.danh_sach_ranh.find((r) => r.id === dragState.ranhId);
        const pts = targetRanh?.duong_cong_tu_dong[dragState.param] || [];
        const updated = pts
          .map((p) =>
            p.id === dragState.pointId ? { ...p, thoi_gian: nextTime, gia_tri: nextVal } : p
          )
          .sort((a, b) => a.thoi_gian - b.thoi_gian);
        setLiveDragBadge({
          clipId: dragState.pointId,
          text: `${nextTime.toFixed(2)}s · ${Math.round(nextVal * 100)}%`,
        });
        onCapNhatDiemTuDong(dragState.ranhId, dragState.param, updated, false);
        return;
      }

      const dx = e.clientX - dragState.startX;
      const dt = dx / pxPerSec;

      if (dragState.kind === 'move') {
        if (Math.abs(dx) > 2) ensureUndoSnapshot();
        const snapped = tinhMocSnap(dragState.origMoc + dt, dragState.suKienId);
        setSnapGuideSec(snapped);
        onDiChuyenSuKien(dragState.ranhId, dragState.suKienId, snapped);
      } else if (dragState.kind === 'trim_right') {
        ensureUndoSnapshot();
        const rawEnd = Math.max(0.25, dragState.origDur + dt);
        const nextDur = Number(rawEnd.toFixed(2));
        onCapNhatSuKien(dragState.ranhId, dragState.suKienId, { thoi_luong: nextDur }, false);
      } else if (dragState.kind === 'trim_left') {
        ensureUndoSnapshot();
        const maxShift = dragState.origDur - 0.25;
        const delta = Math.max(-dragState.origCatDau, Math.min(maxShift, dt));
        const nextMoc = Math.max(0, Number((dragState.origMoc + delta).toFixed(2)));
        const actualDelta = nextMoc - dragState.origMoc;
        setSnapGuideSec(nextMoc);
        onCapNhatSuKien(
          dragState.ranhId,
          dragState.suKienId,
          {
            moc_thoi_gian: nextMoc,
            thoi_luong: Math.max(0.25, Number((dragState.origDur - actualDelta).toFixed(2))),
            cat_dau: Math.max(0, Number((dragState.origCatDau + actualDelta).toFixed(2))),
          },
          false
        );
      } else if (dragState.kind === 'fade_in') {
        ensureUndoSnapshot();
        const nextFade = Math.max(
          0,
          Math.min(dragState.maxFade, Number((dragState.origFade + dt).toFixed(2)))
        );
        setLiveDragBadge({
          clipId: dragState.suKienId,
          text: `Fade In ${nextFade.toFixed(2)}s`,
        });
        onCapNhatSuKien(dragState.ranhId, dragState.suKienId, { noi_cheo_vao: nextFade }, false);
      } else if (dragState.kind === 'fade_out') {
        ensureUndoSnapshot();
        const nextFade = Math.max(
          0,
          Math.min(dragState.maxFade, Number((dragState.origFade - dt).toFixed(2)))
        );
        setLiveDragBadge({
          clipId: dragState.suKienId,
          text: `Fade Out ${nextFade.toFixed(2)}s`,
        });
        onCapNhatSuKien(dragState.ranhId, dragState.suKienId, { noi_cheo_ra: nextFade }, false);
      }
    };
    const handleUp = () => {
      if (dragState.kind === 'clip_gain' && !dragState.moved) {
        setGainPopoverClipId((cur) => (cur === dragState.suKienId ? null : dragState.suKienId));
      }
      dragUndoSavedRef.current = false;
      setDragState(null);
      setSnapGuideSec(null);
      setLiveDragBadge(null);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  });

  // Zoom vừa khung (Fit toàn bộ dự án vào chiều rộng màn hình)
  const xuLyZoomVuaKhung = () => {
    const sc = scrollContainerRef.current;
    const availW = (sc?.clientWidth || 960) - 268;
    const fitPx = Math.max(24, Math.min(180, Math.floor(availW / Math.max(4, duAn.do_dai_giay))));
    onSetPxPerSec(fitPx);
    if (sc) sc.scrollLeft = 0;
  };

  // Ctrl + Con lăn chuột để zoom ngang quanh vị trí Playhead
  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const sc = scrollContainerRef.current;
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const nextPx = Math.max(24, Math.min(240, Math.round(pxPerSec * factor)));
    if (nextPx === pxPerSec) return;

    if (sc) {
      const curSec = transportClock.layViTri();
      const headerW = window.innerWidth < 768 ? 168 : 248;
      const playheadOldScreenX = headerW + curSec * pxPerSec - sc.scrollLeft;
      onSetPxPerSec(nextPx);
      requestAnimationFrame(() => {
        if (!scrollContainerRef.current) return;
        const targetScroll = headerW + curSec * nextPx - playheadOldScreenX;
        scrollContainerRef.current.scrollLeft = Math.max(0, targetScroll);
      });
    } else {
      onSetPxPerSec(nextPx);
    }
  };

  // Pinch-to-Zoom cho Mobile
  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchStartDistRef.current === null) {
        pinchStartDistRef.current = dist;
        pinchStartZoomRef.current = pxPerSec;
      } else {
        const ratio = dist / pinchStartDistRef.current;
        onSetPxPerSec(Math.max(24, Math.min(240, Math.round(pinchStartZoomRef.current * ratio))));
      }
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
  };

  const handleRulerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const sec = Math.max(0, Math.min(duAn.do_dai_giay, x / pxPerSec));
    onTuaThoiGian(sec);
  };

  const moContextMenuRanh = (e: { clientX: number; clientY: number; preventDefault: () => void }, ranh: RanhAmThanh) => {
    e.preventDefault();
    onChonRanh(ranh.id);
    const items: ContextMenuState['items'] = [
      {
        type: 'action',
        label: 'Đổi tên rãnh',
        onClick: () => {
          setEditingTrackId(ranh.id);
          setEditingTrackName(ranh.ten_ranh);
        },
      },
      {
        type: 'action',
        label: 'Nhân đôi rãnh',
        icon: <Copy className="w-3.5 h-3.5" />,
        onClick: () => onNhanDoiRanh(ranh.id),
      },
      {
        type: 'colors',
        label: 'Đổi màu rãnh',
        colors: MAU_RANH_CHUAN,
        activeColor: ranh.mau_sac,
        onSelect: (c) => onDoiMauRanh(ranh.id, c),
      },
    ];

    if (ranh.loai_ranh === 'linh_hoat') {
      items.push({ type: 'separator' });
      if (onTaoClipMidiTrong) {
        items.push({
          type: 'action',
          label: 'Tạo Clip MIDI trống mới',
          icon: <Music2 className="w-3.5 h-3.5 text-[#FFCD00]" />,
          onClick: () => onTaoClipMidiTrong(ranh.id),
        });
      }
      if (onTaoClipPattern) {
        items.push({
          type: 'action',
          label: 'Tạo Clip Pattern nhịp mới',
          icon: <Grid3X3 className="w-3.5 h-3.5 text-[#9FC084]" />,
          onClick: () => onTaoClipPattern(ranh.id),
        });
      }
      if (!ranh.da_dong_bang && onDongBangRanh) {
        items.push({
          type: 'action',
          label: 'Đóng băng rãnh → WAV OPFS (Giảm CPU)',
          icon: <Snowflake className="w-3.5 h-3.5 text-sky-400" />,
          disabled: ranh.danh_sach_su_kien.length === 0,
          onClick: () => onDongBangRanh(ranh.id),
        });
      }
      if (ranh.da_dong_bang && onGoDongBangRanh) {
        items.push({
          type: 'action',
          label: 'Gỡ đóng băng rãnh (Khôi phục clip gốc)',
          icon: <Snowflake className="w-3.5 h-3.5 text-[#FFCD00]" />,
          onClick: () => onGoDongBangRanh(ranh.id),
        });
      }
      if (ranh.danh_sach_su_kien.length >= 2 && onGhepTakeRanh) {
        items.push({
          type: 'action',
          label: 'Ghép Take thu âm / Comping mượt (40ms)',
          icon: <Sparkles className="w-3.5 h-3.5 text-[#9FC084]" />,
          onClick: () => onGhepTakeRanh(ranh.id),
        });
      }
      items.push({ type: 'separator' });
      items.push({
        type: 'action',
        label: 'Đưa thẳng ra Master Bus',
        active: !ranh.ranh_nhom_id,
        onClick: () => onGanBusRanh(ranh.id, null),
      });
      busRanhList.forEach((b) => {
        items.push({
          type: 'action',
          label: `Gán vào nhóm: ${b.ten_ranh}`,
          active: ranh.ranh_nhom_id === b.id,
          onClick: () => onGanBusRanh(ranh.id, b.id),
        });
      });
    }

    items.push({ type: 'separator' });
    items.push({
      type: 'action',
      label: 'Xóa rãnh này',
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      disabled: duAn.danh_sach_ranh.length <= 1,
      onClick: () => onXoaRanh(ranh.id),
    });

    onOpenContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: ranh.ten_ranh,
      items,
    });
  };

  const moContextMenuClip = (
    e: { clientX: number; clientY: number; preventDefault: () => void },
    ranh: RanhAmThanh,
    sk: SuKienAmThanh
  ) => {
    e.preventDefault();
    onChonSuKien(ranh.id, sk.id);
    const hasLayers = !!(sk.lop_am_chong && sk.lop_am_chong.length > 0);
    const isExp = !!expandedClips[sk.id];

    const items: ContextMenuState['items'] = [
      ...((sk.loai === 'midi' || sk.la_pattern_nhip) && onMoTrinhBienTapClip
        ? [
            {
              type: 'action' as const,
              label: sk.la_pattern_nhip
                ? 'Sửa nhịp trong Lưới Gõ Nhịp'
                : 'Sửa nốt / Mở Khung Phím Nhạc',
              icon: <Edit3 className="w-3.5 h-3.5 text-[#FFCD00]" />,
              onClick: () => onMoTrinhBienTapClip(ranh.id, sk),
            },
          ]
        : []),
      {
        type: 'action',
        label: 'Cắt đôi tại kim phát',
        shortcut: 'S',
        icon: <Scissors className="w-3.5 h-3.5" />,
        onClick: () => onCatSuKienTaiKimPhat(ranh.id, sk.id),
      },
      {
        type: 'action',
        label: 'Nhân đôi khối âm',
        icon: <Copy className="w-3.5 h-3.5" />,
        onClick: () => onNhanDoiSuKien(ranh.id, sk.id),
      },
      {
        type: 'action',
        label: 'Đặt lại Clip Gain 0.0 dB',
        icon: <RotateCcw className="w-3.5 h-3.5" />,
        onClick: () => onCapNhatSuKien(ranh.id, sk.id, { am_luong_db: 0 }),
      },
      {
        type: 'action',
        label: 'Xóa Fade In / Out',
        icon: <RotateCcw className="w-3.5 h-3.5" />,
        onClick: () => onCapNhatSuKien(ranh.id, sk.id, { noi_cheo_vao: 0, noi_cheo_ra: 0 }),
      },
      {
        type: 'action',
        label: sk.dao_nguoc ? 'Tắt đảo ngược sóng' : 'Đảo ngược sóng âm',
        icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
        active: sk.dao_nguoc,
        onClick: () => onCapNhatSuKien(ranh.id, sk.id, { dao_nguoc: !sk.dao_nguoc }),
      },
    ];

    if (hasLayers) {
      items.push({ type: 'separator' });
      items.push({
        type: 'action',
        label: isExp ? 'Thu gọn danh sách lớp' : `Mở rộng ${sk.lop_am_chong!.length} lớp âm`,
        icon: <Layers className="w-3.5 h-3.5 text-sky-400" />,
        onClick: () => setExpandedClips((prev) => ({ ...prev, [sk.id]: !prev[sk.id] })),
      });
      items.push({
        type: 'action',
        label: 'Tách các lớp thành rãnh riêng',
        icon: <AlignStartVertical className="w-3.5 h-3.5 text-amber-400" />,
        onClick: () => onTachLopThanhRanh(ranh.id, sk.id),
      });
    }

    items.push({ type: 'separator' });
    items.push({
      type: 'action',
      label: 'Xóa khối âm thanh',
      shortcut: 'Del',
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      onClick: () => onXoaSuKien(ranh.id, sk.id),
    });

    onOpenContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: sk.ten_su_kien,
      items,
    });
  };

  return (
    <div
      className="flex flex-col h-full bg-[#0C0E12] select-none overflow-hidden"
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Thanh công cụ Timeline: Thêm rãnh, Tạo Clip MIDI/Pattern, Zoom, Bám lưới, Sửa Clip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-[#232834] bg-[#14171E]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => onThemRanhMoi('linh_hoat')}
            className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#1A1F2B] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60 hover:text-[#FFCD00] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-[#FFCD00]" />
            <span>Thêm Rãnh</span>
          </button>
          <button
            onClick={() => onThemRanhMoi('nhom')}
            className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#1A1F2B] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-[#6E8758] hover:text-[#C5DBB2] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-[#8BA872]" />
            <span>Nhóm Bus</span>
          </button>
          {onTaoClipMidiTrong && (
            <button
              onClick={() => onTaoClipMidiTrong(ranhDangChonId)}
              title="Tạo khối MIDI trống trên rãnh đang chọn tại vị trí kim phát"
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#1A1F2B] px-2 py-1 text-xs font-medium text-[#FFCD00] hover:border-[#FFCD00]/60 transition-colors whitespace-nowrap"
            >
              <Music2 className="w-3.5 h-3.5" />
              <span>+ MIDI</span>
            </button>
          )}
          {onTaoClipPattern && (
            <button
              onClick={() => onTaoClipPattern(ranhDangChonId)}
              title="Tạo khối Pattern nhịp (Lưới gõ nhịp) trực tiếp trên rãnh đang chọn"
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#1A1F2B] px-2 py-1 text-xs font-medium text-[#9FC084] hover:border-[#6E8758] transition-colors whitespace-nowrap"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>+ Pattern</span>
            </button>
          )}

          <div className="h-4 w-px bg-[#252A36] mx-0.5 hidden sm:block" />

          {/* Cụm Zoom ngang + Fit + Ctrl+Wheel */}
          <div
            className="flex items-center gap-0.5 bg-[#0C0E12] border border-[#252A36] rounded-md p-0.5"
            title="Giữ Ctrl + Cuộn chuột để phóng to/thu nhỏ quanh kim phát"
          >
            <button
              onClick={() => onSetPxPerSec((z) => Math.max(24, z - 16))}
              title="Thu nhỏ dòng thời gian"
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-[#1A1F2B]"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono-tabular text-slate-300 w-11 text-center">
              {Math.round((pxPerSec / 72) * 100)}%
            </span>
            <button
              onClick={() => onSetPxPerSec((z) => Math.min(240, z + 16))}
              title="Phóng to dòng thời gian (Ctrl + Con lăn)"
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-[#1A1F2B]"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={xuLyZoomVuaKhung}
              title="Thu vừa toàn bộ thời lượng dự án vào khung nhìn"
              className="px-1.5 py-0.5 rounded text-[11px] font-medium text-[#FFCD00] hover:bg-[#1A1F2B] flex items-center gap-1 whitespace-nowrap"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Vừa khung</span>
            </button>
          </div>

          {/* Zoom dọc chiều cao rãnh */}
          <div className="hidden sm:flex items-center gap-0.5 bg-[#0C0E12] border border-[#252A36] rounded-md p-0.5">
            <button
              onClick={() => setTrackHeight((h) => Math.max(68, h - 16))}
              title="Thu gọn chiều cao rãnh"
              className="px-1.5 py-0.5 rounded text-[11px] text-slate-300 hover:bg-[#1A1F2B]"
            >
              Cao -
            </button>
            <button
              onClick={() => setTrackHeight((h) => Math.min(148, h + 16))}
              title="Mở rộng chiều cao rãnh"
              className="px-1.5 py-0.5 rounded text-[11px] text-slate-300 hover:bg-[#1A1F2B]"
            >
              Cao +
            </button>
          </div>

          {/* Tách riêng Snap Grid khỏi Lưới Gõ Nhịp */}
          <div className="flex items-center gap-1 bg-[#0C0E12] border border-[#252A36] rounded-md p-0.5">
            <button
              onClick={onToggleSnap}
              title="Bật/tắt Bám lưới & bắt dính mép clip khi kéo thả"
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                snapBat ? 'bg-[#4B5E3B]/40 text-[#C5DBB2] border border-[#6E8758]/60' : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Magnet className="w-3 h-3" />
              <span>Bám lưới</span>
            </button>
            {snapBat && (
              <select
                value={snapBuocGiay}
                onChange={(e) => setSnapBuocGiay(parseFloat(e.target.value))}
                className="bg-transparent text-[10px] font-mono-tabular text-slate-300 pr-1 focus:outline-none"
                title="Bước bám lưới thời gian"
              >
                <option value={0} className="bg-[#14171E]">1 nhịp</option>
                <option value={0.25} className="bg-[#14171E]">0.25s</option>
                <option value={0.5} className="bg-[#14171E]">0.5s</option>
                <option value={1} className="bg-[#14171E]">1.0s</option>
              </select>
            )}
          </div>
        </div>

        {/* Trình Sửa Sóng Âm & Clip Gain Trực Tiếp trên Desktop khi chọn Clip */}
        {selectedClip && selectedRanh ? (
          <div className="hidden xl:flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className="text-[#FFCD00] font-medium truncate max-w-[120px]"
              title={selectedClip.ten_su_kien}
            >
              {selectedClip.ten_su_kien}
            </span>
            {(selectedClip.loai === 'midi' || selectedClip.la_pattern_nhip) && onMoTrinhBienTapClip && (
              <button
                onClick={() => onMoTrinhBienTapClip(selectedRanh!.id, selectedClip!)}
                title="Mở trình biên tập nốt / nhịp cho khối này"
                className="flex items-center gap-1 rounded bg-[#4B5E3B]/45 border border-[#6E8758]/70 px-2 py-1 text-[#FFCD00] hover:bg-[#4B5E3B]/70 transition-colors whitespace-nowrap"
              >
                <Edit3 className="w-3 h-3" />
                <span>{selectedClip.la_pattern_nhip ? 'Sửa nhịp' : 'Sửa nốt'}</span>
              </button>
            )}
            <div
              className="flex items-center gap-1 rounded bg-[#0C0E12] border border-[#252A36] px-1.5 py-0.5"
              title="Chỉnh Gain trực tiếp cho clip (-24 đến +12 dB)"
            >
              <span className="text-[10px] text-slate-400">Gain</span>
              <input
                type="range"
                min={-24}
                max={12}
                step={0.5}
                value={selectedClip.am_luong_db ?? 0}
                onChange={(e) =>
                  onCapNhatSuKien(selectedRanh!.id, selectedClip!.id, {
                    am_luong_db: parseFloat(e.target.value),
                  })
                }
                className="w-16 studio-slider"
              />
              <span className="text-[10px] font-mono-tabular text-[#FFCD00] w-11 text-right">
                {(selectedClip.am_luong_db ?? 0) > 0 ? '+' : ''}
                {(selectedClip.am_luong_db ?? 0).toFixed(1)}dB
              </span>
              <button
                type="button"
                onClick={() => onCapNhatSuKien(selectedRanh!.id, selectedClip!.id, { am_luong_db: 0 })}
                title="Đặt lại Clip Gain 0.0 dB"
                className="px-1 py-0.2 rounded text-[10px] text-slate-300 hover:text-[#FFCD00] bg-[#1A1F2B]"
              >
                0dB
              </button>
            </div>
            <button
              onClick={() => onCatSuKienTaiKimPhat(selectedRanh!.id, selectedClip!.id)}
              title="Cắt đôi sự kiện tại vị trí kim phát (Phím S)"
              className="flex items-center gap-1 rounded bg-[#1E2433] px-2 py-1 text-slate-200 hover:bg-[#FFCD00] hover:text-[#1C0F0D] transition-colors whitespace-nowrap"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Cắt</span>
            </button>
            <button
              onClick={() =>
                onCapNhatSuKien(selectedRanh!.id, selectedClip!.id, {
                  dao_nguoc: !selectedClip!.dao_nguoc,
                })
              }
              title="Đảo ngược sóng âm (Reverse)"
              className={`flex items-center gap-1 rounded px-2 py-1 transition-colors whitespace-nowrap ${
                selectedClip.dao_nguoc
                  ? 'bg-[#4B5E3B] text-[#FFCD00] border border-[#6E8758] font-semibold'
                  : 'bg-[#1E2433] text-slate-200 hover:bg-[#2A3244]'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Đảo</span>
            </button>
            <label className="flex items-center gap-1 text-[11px] text-slate-300 whitespace-nowrap">
              <span>Tốc độ</span>
              <input
                type="number"
                step={0.1}
                min={0.5}
                max={2.0}
                value={selectedClip.toc_do_thoi_gian}
                onChange={(e) =>
                  onCapNhatSuKien(selectedRanh!.id, selectedClip!.id, {
                    toc_do_thoi_gian: Math.max(0.5, Math.min(2.0, parseFloat(e.target.value) || 1)),
                  })
                }
                className="w-11 bg-[#0C0E12] border border-[#2A3140] rounded px-1 py-0.5 font-mono-tabular text-center"
              />
              <span>x</span>
            </label>
            <label className="flex items-center gap-1 text-[11px] text-slate-300 whitespace-nowrap">
              <span>Cao độ</span>
              <input
                type="number"
                step={1}
                min={-12}
                max={12}
                value={selectedClip.cao_do_ban_cung}
                onChange={(e) =>
                  onCapNhatSuKien(selectedRanh!.id, selectedClip!.id, {
                    cao_do_ban_cung: Math.max(-12, Math.min(12, parseInt(e.target.value, 10) || 0)),
                  })
                }
                className="w-10 bg-[#0C0E12] border border-[#2A3140] rounded px-1 py-0.5 font-mono-tabular text-center"
              />
              <span>st</span>
            </label>
            {selectedClip.lop_am_chong && selectedClip.lop_am_chong.length > 0 && (
              <button
                onClick={() => onCanChinhTransient(selectedRanh!.id, selectedClip!.id)}
                title="Căn chỉnh đồng bộ điểm khởi phát (Transient Alignment) cho các lớp âm chồng"
                className="flex items-center gap-1 rounded bg-[#4B5E3B]/35 border border-[#6E8758]/60 px-2 py-1 text-[#C5DBB2] hover:bg-[#4B5E3B]/55 whitespace-nowrap"
              >
                <AlignStartVertical className="w-3.5 h-3.5" />
                <span>Căn Transient</span>
              </button>
            )}
            <button
              onClick={() => onXoaSuKien(selectedRanh!.id, selectedClip!.id)}
              className="p-1.5 rounded bg-[#1E2433] text-[#EF4444] hover:bg-[#DA251D] hover:text-white transition-colors"
              title="Xóa sự kiện đang chọn (Phím Delete)"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-500 hidden xl:inline truncate">
            Nhấp đúp Clip để sửa nốt/nhịp · Kéo dB để chỉnh Gain · Kéo góc trên để Fade
          </span>
        )}
      </div>

      {/* Bảng Dòng thời gian chính */}
      <div
        ref={scrollContainerRef}
        onWheel={handleWheelZoom}
        className="flex-1 overflow-auto relative"
      >
        <div className="relative min-w-full" style={{ width: 248 + timelineWidth }}>
          {/* Hàng thước thời gian & Thẻ đánh dấu SFX chống chồng lấn */}
          <div className="sticky top-0 z-20 flex border-b border-[#252A36] bg-[#12151D]">
            <div className="sticky left-0 z-30 w-[168px] md:w-[248px] shrink-0 px-2.5 md:px-3 py-2 border-r border-[#252A36] bg-[#14171E] flex items-center justify-between text-[11px] font-medium text-slate-400">
              <span className="truncate">Rãnh ({duAn.danh_sach_ranh.length})</span>
              <span className="font-mono-tabular text-[#FFCD00]">{duAn.nhip_phach}</span>
            </div>

            <div
              onClick={handleRulerClick}
              style={{ width: timelineWidth }}
              className="relative h-12 cursor-pointer bg-[#10131A]"
            >
              {Array.from({ length: Math.ceil(duAn.do_dai_giay) + 1 }).map((_, sec) => (
                <div
                  key={sec}
                  style={{ left: sec * pxPerSec }}
                  className="absolute top-0 bottom-0 border-l border-[#282F3E] pl-1 pt-0.5 text-[10px] font-mono-tabular text-slate-400 pointer-events-none"
                >
                  {sec}s
                </div>
              ))}

              {/* Thẻ đánh dấu SFX bố trí 2 tầng chống chồng lấn */}
              {markersBoTri.map(({ marker, lane, compact }) => (
                <div
                  key={marker.id}
                  style={{
                    left: Math.max(4, marker.moc_thoi_gian * pxPerSec),
                    top: lane === 0 ? 15 : 30,
                  }}
                  title={`${marker.ten_the} (${marker.moc_thoi_gian.toFixed(2)}s)${
                    marker.ghi_chu ? ` — ${marker.ghi_chu}` : ''
                  }`}
                  className="absolute flex items-center gap-1 rounded bg-[#B91C1C]/25 border border-[#FFCD00]/45 px-1.5 py-0 text-[10px] leading-4 font-medium text-[#FFCD00] max-w-[136px] pointer-events-auto cursor-help"
                >
                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                  {!compact && <span className="truncate">{marker.ten_the}</span>}
                </div>
              ))}
            </div>
          </div>

          {/* Các hàng Rãnh âm thanh */}
          <div className="divide-y divide-[#1D222D] relative">
            {duAn.danh_sach_ranh.map((ranh) => {
              const isSelected = ranh.id === ranhDangChonId;
              const autoParam = ranh.thong_so_tu_dong_hien_thi;
              const autoPoints = autoParam ? ranh.duong_cong_tu_dong[autoParam] || [] : [];

              // Tính thêm chiều cao nếu có clip đang mở rộng các lớp xếp chồng
              const maxExtraLayers = ranh.danh_sach_su_kien.reduce((acc, sk) => {
                if (expandedClips[sk.id] && sk.lop_am_chong?.length) {
                  return Math.max(acc, sk.lop_am_chong.length);
                }
                return acc;
              }, 0);
              const rowMinHeight = trackHeight + (maxExtraLayers > 0 ? maxExtraLayers * 30 + 14 : 0);

              return (
                <div key={ranh.id} className="flex flex-col">
                  <div className="flex" style={{ minHeight: rowMinHeight }}>
                    {/* Header Rãnh cố định bên trái */}
                    <div
                      onClick={() => onChonRanh(ranh.id)}
                      onContextMenu={(e) => moContextMenuRanh(e, ranh)}
                      className={`sticky left-0 z-10 w-[168px] md:w-[248px] shrink-0 p-2 md:p-2.5 border-r border-[#252A36] cursor-pointer transition-colors flex flex-col justify-between ${
                        isSelected ? 'bg-[#191E2A]' : 'bg-[#12151C] hover:bg-[#161A24]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: ranh.mau_sac }}
                          />
                          {ranh.da_dong_bang && (
                            <span title="Rãnh đã đóng băng WAV OPFS (Giảm CPU)" className="shrink-0">
                              <Snowflake className="w-3 h-3 text-sky-400" />
                            </span>
                          )}
                          {editingTrackId === ranh.id ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingTrackName}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setEditingTrackName(e.target.value)}
                              onBlur={() => {
                                if (editingTrackName.trim()) {
                                  onDoiTenRanh(ranh.id, editingTrackName.trim());
                                }
                                setEditingTrackId(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (editingTrackName.trim()) {
                                    onDoiTenRanh(ranh.id, editingTrackName.trim());
                                  }
                                  setEditingTrackId(null);
                                } else if (e.key === 'Escape') {
                                  setEditingTrackId(null);
                                }
                              }}
                              className="w-full bg-[#0C0E12] border border-amber-500 rounded px-1.5 py-0.5 text-xs text-slate-100 focus:outline-none"
                            />
                          ) : (
                            <span
                              title={ranh.ten_ranh}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                setEditingTrackId(ranh.id);
                                setEditingTrackName(ranh.ten_ranh);
                              }}
                              className="text-xs font-semibold text-slate-100 truncate min-w-0 flex-1"
                            >
                              {ranh.ten_ranh}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span className="hidden md:inline text-[10px] font-mono-tabular text-slate-400">
                            {ranh.loai_ranh === 'nhom' ? 'BUS' : `${ranh.am_luong_db.toFixed(1)}dB`}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              moContextMenuRanh(e, ranh);
                            }}
                            title="Tùy chọn rãnh (Đổi tên, Nhân đôi, Màu, Xóa)"
                            className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#232938]"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1 mt-2">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleRanhProp(ranh.id, 'tat_tieng');
                            }}
                            title="Tắt tiếng (Mute)"
                            className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                              ranh.tat_tieng
                                ? 'bg-[#DA251D] text-white'
                                : 'bg-[#1E2330] text-slate-400 hover:text-slate-100'
                            }`}
                          >
                            {ranh.tat_tieng ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleRanhProp(ranh.id, 'doc_tau');
                            }}
                            title="Độc tấu (Solo)"
                            className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                              ranh.doc_tau
                                ? 'bg-[#FFCD00] text-[#1C0F0D]'
                                : 'bg-[#1E2330] text-slate-400 hover:text-slate-100'
                            }`}
                          >
                            S
                          </button>
                          {ranh.loai_ranh === 'linh_hoat' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onBatDungThuAm(ranh.id);
                              }}
                              title="Thu âm trực tiếp từ Micro vào rãnh này"
                              className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors flex items-center gap-1 ${
                                dangThuAm && ranh.thu_am
                                  ? 'bg-[#DA251D] text-white'
                                  : 'bg-[#1E2330] text-slate-400 hover:text-[#EF4444]'
                              }`}
                            >
                              <Mic className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onChonThongSoTuDong(ranh.id, autoParam ? null : 'am_luong_db');
                          }}
                          title="Mở/Đóng đường cong tự động hóa (Automation Lane)"
                          className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium transition-colors ${
                            autoParam
                              ? 'bg-[#4B5E3B]/35 text-[#C5DBB2] border border-[#6E8758]/60'
                              : 'bg-[#1E2330] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Activity className="w-3 h-3" />
                          <span className="hidden md:inline">Tự động</span>
                        </button>
                      </div>
                    </div>

                    {/* Vùng chứa Clip trên Dòng thời gian */}
                    <div
                      style={{ width: timelineWidth }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        setDragHoverRanhId(ranh.id);
                        const rect = e.currentTarget.getBoundingClientRect();
                        const rawSec = (e.clientX - rect.left) / pxPerSec;
                        setSnapGuideSec(tinhMocSnap(rawSec));
                      }}
                      onDragLeave={() => {
                        setDragHoverRanhId((cur) => (cur === ranh.id ? null : cur));
                        setSnapGuideSec(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragHoverRanhId(null);
                        setSnapGuideSec(null);
                        const rect = e.currentTarget.getBoundingClientRect();
                        const snappedMoc = tinhMocSnap((e.clientX - rect.left) / pxPerSec);
                        const rawSample = e.dataTransfer.getData('application/thanham-sample');
                        if (rawSample) {
                          try {
                            const item = JSON.parse(rawSample) as MucDanhMucAmThanh;
                            onThaMauVaoTimeline(ranh.id, item, snappedMoc);
                          } catch {
                            // ignore
                          }
                          return;
                        }
                        const rawSaved = e.dataTransfer.getData('application/thanham-saved-item');
                        if (rawSaved && onThaMauDaLuuVaoTimeline) {
                          try {
                            const mau = JSON.parse(rawSaved) as MauDaLuu;
                            onThaMauDaLuuVaoTimeline(ranh.id, mau, snappedMoc);
                          } catch {
                            // ignore
                          }
                        }
                      }}
                      onClick={(e) => {
                        if (e.target === e.currentTarget) {
                          onChonRanh(ranh.id);
                          onChonSuKien(ranh.id, null);
                        }
                      }}
                      className={`relative flex-1 transition-colors ${
                        dragHoverRanhId === ranh.id
                          ? 'bg-[#FFCD00]/10 ring-1 ring-inset ring-[#FFCD00]/70'
                          : ranh.loai_ranh === 'nhom'
                          ? 'bg-[#11151F]'
                          : isSelected
                          ? 'bg-[#10141D]'
                          : 'bg-[#0C0F15]'
                      }`}
                    >
                      {/* Đường lưới dọc theo giây */}
                      {Array.from({ length: Math.ceil(duAn.do_dai_giay) + 1 }).map((_, sec) => (
                        <div
                          key={sec}
                          style={{ left: sec * pxPerSec }}
                          className="absolute top-0 bottom-0 border-l border-[#181D27] pointer-events-none"
                        />
                      ))}

                      {ranh.loai_ranh === 'nhom' && ranh.danh_sach_su_kien.length === 0 && (
                        <div className="absolute inset-0 flex items-center px-4 text-[11px] text-slate-500 pointer-events-none">
                          Rãnh Nhóm Bus — Tự động gom tín hiệu & xử lý EQ/Compressor chung cho các rãnh con
                        </div>
                      )}

                      {/* Các khối sự kiện (Audio / MIDI / Layered) */}
                      {ranh.danh_sach_su_kien.map((sk) => {
                        const left = sk.moc_thoi_gian * pxPerSec;
                        const effDur = sk.thoi_luong / Math.max(0.5, sk.toc_do_thoi_gian || 1);
                        const width = Math.max(32, effDur * pxPerSec);
                        const isClipSel = sk.id === suKienDangChonId;
                        const hasLayers = !!(sk.lop_am_chong && sk.lop_am_chong.length > 0);
                        const isExpanded = hasLayers && !!expandedClips[sk.id];
                        const mainClipH = Math.max(54, trackHeight - 12);
                        const waveH = Math.max(28, mainClipH - 24);

                        return (
                          <div
                            key={sk.id}
                            style={{ left, width }}
                            className="absolute top-1.5 flex flex-col gap-1"
                          >
                            {/* Khối Clip chính */}
                            <div
                              style={{
                                height: mainClipH,
                                borderColor: isClipSel ? '#FFCD00' : `${ranh.mau_sac}88`,
                              }}
                              onContextMenu={(e) => moContextMenuClip(e, ranh, sk)}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onMoTrinhBienTapClip?.(ranh.id, sk);
                              }}
                              onPointerDown={(e) => {
                                if (e.button === 2) return;
                                e.stopPropagation();
                                onChonSuKien(ranh.id, sk.id);
                                setDragState({
                                  kind: 'move',
                                  ranhId: ranh.id,
                                  suKienId: sk.id,
                                  startX: e.clientX,
                                  origMoc: sk.moc_thoi_gian,
                                });
                                longPressTimerRef.current = window.setTimeout(() => {
                                  setTouchMenuClip({ ranhId: ranh.id, suKien: sk });
                                }, 550);
                              }}
                              onPointerUp={() => {
                                if (longPressTimerRef.current) {
                                  clearTimeout(longPressTimerRef.current);
                                  longPressTimerRef.current = null;
                                }
                              }}
                              onPointerCancel={() => {
                                if (longPressTimerRef.current) {
                                  clearTimeout(longPressTimerRef.current);
                                  longPressTimerRef.current = null;
                                }
                              }}
                              className={`group relative rounded-md border overflow-hidden cursor-grab active:cursor-grabbing transition-shadow ${
                                isClipSel
                                  ? 'bg-[#212633] ring-1 ring-[#FFCD00]/75'
                                  : 'bg-[#171C27] hover:bg-[#1C2230]'
                              }`}
                            >
                              {/* Thanh tiêu đề clip — kèm Clip Gain trực tiếp (kéo dọc hoặc bấm để mở popover) */}
                              <div
                                className="px-2 py-0.5 text-[11px] font-medium text-slate-100 flex items-center justify-between gap-1 border-b border-black/25"
                                style={{ backgroundColor: `${ranh.mau_sac}26` }}
                              >
                                <span
                                  title={`${sk.ten_su_kien}${
                                    sk.loai === 'midi' || sk.la_pattern_nhip ? ' · Nhấp đúp để chỉnh sửa' : ''
                                  }`}
                                  className="truncate min-w-0 flex-1"
                                >
                                  {sk.ten_su_kien}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      onChonSuKien(ranh.id, sk.id);
                                      setDragState({
                                        kind: 'clip_gain',
                                        ranhId: ranh.id,
                                        suKienId: sk.id,
                                        startY: e.clientY,
                                        origDb: sk.am_luong_db ?? 0,
                                        moved: false,
                                      });
                                    }}
                                    title="Kéo lên/xuống hoặc bấm để chỉnh Clip Gain (dB)"
                                    className={`px-1 py-0 rounded text-[9px] font-mono-tabular border cursor-ns-resize transition-colors ${
                                      (sk.am_luong_db ?? 0) !== 0
                                        ? 'bg-[#FFCD00]/20 border-[#FFCD00]/60 text-[#FFCD00]'
                                        : 'bg-black/35 border-white/10 text-slate-300 hover:border-[#FFCD00]/60 hover:text-[#FFCD00]'
                                    }`}
                                  >
                                    {(sk.am_luong_db ?? 0) > 0 ? '+' : ''}
                                    {(sk.am_luong_db ?? 0).toFixed(1)}dB
                                  </button>
                                  {hasLayers && (
                                    <button
                                      type="button"
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setExpandedClips((prev) => ({
                                          ...prev,
                                          [sk.id]: !prev[sk.id],
                                        }));
                                      }}
                                      title="Bấm để mở/đóng danh sách các lớp âm bên trong"
                                      className="flex items-center gap-0.5 rounded bg-[#4B5E3B]/40 border border-[#6E8758]/60 px-1 py-0 text-[10px] font-mono-tabular text-[#C5DBB2] hover:bg-[#4B5E3B]/60"
                                    >
                                      <span>+{sk.lop_am_chong!.length} lớp</span>
                                      {isExpanded ? (
                                        <ChevronUp className="w-2.5 h-2.5" />
                                      ) : (
                                        <ChevronDown className="w-2.5 h-2.5" />
                                      )}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      moContextMenuClip(e, ranh, sk);
                                    }}
                                    title="Tùy chọn khối âm (Sửa nốt, Cắt, Nhân đôi, Đảo ngược, Xóa)"
                                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-slate-300 hover:text-white hover:bg-black/30 transition-opacity"
                                  >
                                    <MoreHorizontal className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              <ClipWaveformCanvas
                                suKien={sk}
                                width={width}
                                height={waveH}
                                color={ranh.mau_sac}
                                selected={isClipSel}
                                bpm={duAn.nhip_bpm}
                              />

                              {/* Badge hiển thị trực tiếp khi kéo Gain hoặc Fade */}
                              {liveDragBadge?.clipId === sk.id && (
                                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-[#0C0E12]/90 border border-[#FFCD00] px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold text-[#FFCD00] pointer-events-none z-20 whitespace-nowrap">
                                  {liveDragBadge.text}
                                </div>
                              )}

                              {/* Trim mép trái & mép phải */}
                              <div
                                title="Kéo mép trái để cắt bớt phần đầu (Trim Start)"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onChonSuKien(ranh.id, sk.id);
                                  setDragState({
                                    kind: 'trim_left',
                                    ranhId: ranh.id,
                                    suKienId: sk.id,
                                    startX: e.clientX,
                                    origMoc: sk.moc_thoi_gian,
                                    origDur: sk.thoi_luong,
                                    origCatDau: sk.cat_dau || 0,
                                  });
                                }}
                                className="absolute left-0 top-5 bottom-0 w-2 cursor-ew-resize hover:bg-amber-400/50 transition-colors"
                              />
                              <div
                                title="Kéo mép phải để chỉnh độ dài (Trim End)"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onChonSuKien(ranh.id, sk.id);
                                  setDragState({
                                    kind: 'trim_right',
                                    ranhId: ranh.id,
                                    suKienId: sk.id,
                                    startX: e.clientX,
                                    origDur: sk.thoi_luong,
                                  });
                                }}
                                className="absolute right-0 top-5 bottom-0 w-2 cursor-ew-resize hover:bg-amber-400/50 transition-colors"
                              />

                              {/* Handle góc Fade In & Fade Out (luôn hiện mờ và rực lên khi hover) */}
                              <div
                                title={`Kéo ngang để tạo Fade In (${(sk.noi_cheo_vao || 0).toFixed(2)}s)`}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onChonSuKien(ranh.id, sk.id);
                                  setDragState({
                                    kind: 'fade_in',
                                    ranhId: ranh.id,
                                    suKienId: sk.id,
                                    startX: e.clientX,
                                    origFade: sk.noi_cheo_vao || 0,
                                    maxFade: Math.max(0.1, effDur * 0.45),
                                  });
                                }}
                                className="opacity-60 group-hover:opacity-100 absolute left-1 top-6 w-2.5 h-2.5 rounded-full bg-[#FFCD00] border border-[#1C0F0D] cursor-ew-resize hover:scale-125 transition-all"
                              />
                              <div
                                title={`Kéo ngang để tạo Fade Out (${(sk.noi_cheo_ra || 0).toFixed(2)}s)`}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onChonSuKien(ranh.id, sk.id);
                                  setDragState({
                                    kind: 'fade_out',
                                    ranhId: ranh.id,
                                    suKienId: sk.id,
                                    startX: e.clientX,
                                    origFade: sk.noi_cheo_ra || 0,
                                    maxFade: Math.max(0.1, effDur * 0.45),
                                  });
                                }}
                                className="opacity-60 group-hover:opacity-100 absolute right-1 top-6 w-2.5 h-2.5 rounded-full bg-[#FFCD00] border border-[#1C0F0D] cursor-ew-resize hover:scale-125 transition-all"
                              />
                            </div>

                            {/* Popover chỉnh Clip Gain & Fade In/Out nhanh ngay trên clip */}
                            {gainPopoverClipId === sk.id && (
                              <div
                                onPointerDown={(e) => e.stopPropagation()}
                                className="w-[232px] rounded-lg border border-[#FFCD00]/60 bg-[#141822] p-2.5 shadow-2xl z-30 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-[#FFCD00]">
                                    Clip Gain & Fade
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onCapNhatSuKien(ranh.id, sk.id, { am_luong_db: 0 })
                                      }
                                      className="rounded border border-[#2B3140] bg-[#1C2230] px-1.5 py-0.5 text-[10px] text-slate-200 hover:text-[#FFCD00]"
                                    >
                                      0.0 dB
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setGainPopoverClipId(null)}
                                      className="text-[10px] text-slate-400 hover:text-white px-1"
                                    >
                                      Đóng
                                    </button>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="range"
                                    min={-24}
                                    max={12}
                                    step={0.5}
                                    value={sk.am_luong_db ?? 0}
                                    onChange={(e) =>
                                      onCapNhatSuKien(ranh.id, sk.id, {
                                        am_luong_db: parseFloat(e.target.value),
                                      })
                                    }
                                    className="flex-1 studio-slider"
                                  />
                                  <span className="text-[11px] font-mono-tabular text-slate-100 w-12 text-right">
                                    {(sk.am_luong_db ?? 0) > 0 ? '+' : ''}
                                    {(sk.am_luong_db ?? 0).toFixed(1)} dB
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                                  <label className="flex items-center justify-between gap-1 bg-[#0C0E12] border border-[#252A36] rounded px-1.5 py-1">
                                    <span className="text-slate-400">Fade In</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={Number((effDur * 0.45).toFixed(2))}
                                      step={0.05}
                                      value={sk.noi_cheo_vao || 0}
                                      onChange={(e) =>
                                        onCapNhatSuKien(ranh.id, sk.id, {
                                          noi_cheo_vao: Math.max(
                                            0,
                                            Math.min(effDur * 0.45, parseFloat(e.target.value) || 0)
                                          ),
                                        })
                                      }
                                      className="w-11 bg-transparent text-right font-mono-tabular text-slate-200 focus:outline-none"
                                    />
                                  </label>
                                  <label className="flex items-center justify-between gap-1 bg-[#0C0E12] border border-[#252A36] rounded px-1.5 py-1">
                                    <span className="text-slate-400">Fade Out</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={Number((effDur * 0.45).toFixed(2))}
                                      step={0.05}
                                      value={sk.noi_cheo_ra || 0}
                                      onChange={(e) =>
                                        onCapNhatSuKien(ranh.id, sk.id, {
                                          noi_cheo_ra: Math.max(
                                            0,
                                            Math.min(effDur * 0.45, parseFloat(e.target.value) || 0)
                                          ),
                                        })
                                      }
                                      className="w-11 bg-transparent text-right font-mono-tabular text-slate-200 focus:outline-none"
                                    />
                                  </label>
                                </div>
                              </div>
                            )}

                            {/* Các lớp phụ mở rộng (Sub-track Expandable Layers) */}
                            {isExpanded && sk.lop_am_chong && (
                              <div
                                onPointerDown={(e) => e.stopPropagation()}
                                className="rounded-md border border-sky-500/35 bg-[#121722] p-1.5 space-y-1 shadow-lg min-w-[240px] z-10"
                              >
                                {sk.lop_am_chong.map((layer, lIdx) => (
                                  <div
                                    key={layer.id}
                                    className="flex items-center justify-between gap-2 text-[11px] bg-[#181F2D] rounded px-2 py-1"
                                  >
                                    <span
                                      title={layer.ten_lop}
                                      className="text-sky-200 font-medium truncate max-w-[110px]"
                                    >
                                      {layer.ten_lop}
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <label className="flex items-center gap-1 text-[10px] font-mono-tabular text-slate-300">
                                        <span>Lệch</span>
                                        <input
                                          type="number"
                                          step={0.05}
                                          min={-2}
                                          max={2}
                                          value={layer.lech_thoi_gian}
                                          onChange={(e) => {
                                            const val = parseFloat(e.target.value) || 0;
                                            const nextLayers = sk.lop_am_chong!.map((l, i) =>
                                              i === lIdx ? { ...l, lech_thoi_gian: val } : l
                                            );
                                            onCapNhatSuKien(ranh.id, sk.id, {
                                              lop_am_chong: nextLayers,
                                            });
                                          }}
                                          className="w-12 bg-[#0C0E12] border border-[#2B3242] rounded px-1 py-0.5 text-center"
                                        />
                                        <span>s</span>
                                      </label>
                                      <input
                                        type="range"
                                        min={0}
                                        max={1.4}
                                        step={0.05}
                                        value={layer.am_luong}
                                        onChange={(e) => {
                                          const val = parseFloat(e.target.value);
                                          const nextLayers = sk.lop_am_chong!.map((l, i) =>
                                            i === lIdx ? { ...l, am_luong: val } : l
                                          );
                                          onCapNhatSuKien(ranh.id, sk.id, {
                                            lop_am_chong: nextLayers,
                                          });
                                        }}
                                        title={`Âm lượng lớp: ${Math.round(layer.am_luong * 100)}%`}
                                        className="w-14 studio-slider"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextLayers = sk.lop_am_chong!.filter(
                                            (_, i) => i !== lIdx
                                          );
                                          onCapNhatSuKien(ranh.id, sk.id, {
                                            lop_am_chong: nextLayers,
                                          });
                                        }}
                                        title="Gỡ lớp này"
                                        className="text-slate-400 hover:text-rose-400 p-0.5"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Trình Điều Khiển Tự Động (Automation Lane — hỗ trợ kéo điểm mượt, Chép/Dán/Làm mượt) */}
                  {autoParam && (
                    <div className="flex h-20 border-t border-[#1D222D] bg-[#0B0D12]">
                      <div className="sticky left-0 z-10 w-[168px] md:w-[248px] shrink-0 px-2 md:px-2.5 py-1.5 border-r border-[#252A36] bg-[#10131A] flex flex-col justify-between gap-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] text-sky-300 flex items-center gap-1 truncate">
                            <SlidersHorizontal className="w-3 h-3 shrink-0" />
                            <span className="hidden md:inline">Tự động:</span>
                          </span>
                          <select
                            value={autoParam}
                            onChange={(e) =>
                              onChonThongSoTuDong(ranh.id, e.target.value as LoaiThongSoTuDong)
                            }
                            className="bg-[#181C26] border border-[#2B3140] rounded px-1.5 py-0.5 text-[11px] text-slate-200 max-w-[132px]"
                          >
                            {(Object.keys(THONG_SO_TU_DONG_LABELS) as LoaiThongSoTuDong[]).map((k) => (
                              <option key={k} value={k}>
                                {THONG_SO_TU_DONG_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-1 flex-wrap">
                          {onSaoChepTuDong && (
                            <button
                              type="button"
                              onClick={() => onSaoChepTuDong(autoPoints)}
                              disabled={autoPoints.length === 0}
                              title="Sao chép các điểm điều khiển hiện tại"
                              className="flex items-center gap-0.5 rounded border border-[#252A36] bg-[#161B26] px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-[#FFCD00] disabled:opacity-35"
                            >
                              <Copy className="w-2.5 h-2.5" />
                              <span>Chép</span>
                            </button>
                          )}
                          {onDanTuDong && (
                            <button
                              type="button"
                              onClick={() => onDanTuDong(ranh.id, autoParam)}
                              disabled={!coDuLieuTuDongSaoChep}
                              title="Dán điểm điều khiển đã sao chép vào đường cong này"
                              className="flex items-center gap-0.5 rounded border border-[#252A36] bg-[#161B26] px-1.5 py-0.5 text-[10px] text-[#9FC084] hover:text-[#FFCD00] disabled:opacity-35"
                            >
                              <ClipboardPaste className="w-2.5 h-2.5" />
                              <span>Dán</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={autoPoints.length < 3}
                            onClick={() => {
                              const sorted = [...autoPoints].sort((a, b) => a.thoi_gian - b.thoi_gian);
                              const smoothed = sorted.map((pt, idx) => {
                                if (idx === 0 || idx === sorted.length - 1) return pt;
                                const avg =
                                  sorted[idx - 1].gia_tri * 0.25 +
                                  pt.gia_tri * 0.5 +
                                  sorted[idx + 1].gia_tri * 0.25;
                                return { ...pt, gia_tri: Number(avg.toFixed(2)) };
                              });
                              onCapNhatDiemTuDong(ranh.id, autoParam, smoothed);
                            }}
                            title="Làm mượt đường cong (3-point smoothing)"
                            className="flex items-center gap-0.5 rounded border border-[#252A36] bg-[#161B26] px-1.5 py-0.5 text-[10px] text-sky-300 hover:text-[#FFCD00] disabled:opacity-35"
                          >
                            <Wand2 className="w-2.5 h-2.5" />
                            <span>Mượt</span>
                          </button>
                          <button
                            type="button"
                            disabled={autoPoints.length === 0}
                            onClick={() => onCapNhatDiemTuDong(ranh.id, autoParam, [])}
                            title="Xóa toàn bộ điểm trên đường cong này"
                            className="rounded border border-[#252A36] bg-[#161B26] px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-[#DA251D]/30 disabled:opacity-35"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>

                      <div
                        style={{ width: timelineWidth }}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const t = Math.max(0, Number(((e.clientX - rect.left) / pxPerSec).toFixed(2)));
                          const val = Math.max(
                            0,
                            Math.min(1, Number((1 - (e.clientY - rect.top) / rect.height).toFixed(2)))
                          );
                          const next = [
                            ...autoPoints,
                            { id: `ap_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, thoi_gian: t, gia_tri: val },
                          ].sort((a, b) => a.thoi_gian - b.thoi_gian);
                          onCapNhatDiemTuDong(ranh.id, autoParam, next);
                        }}
                        className="relative flex-1 cursor-crosshair"
                      >
                        <svg className="w-full h-full overflow-visible">
                          {autoPoints.length > 0 && (
                            <>
                              <polygon
                                fill="rgba(56, 189, 248, 0.12)"
                                points={[
                                  `${autoPoints[0].thoi_gian * pxPerSec},80`,
                                  ...autoPoints.map((p) => `${p.thoi_gian * pxPerSec},${(1 - p.gia_tri) * 80}`),
                                  `${autoPoints[autoPoints.length - 1].thoi_gian * pxPerSec},80`,
                                ].join(' ')}
                              />
                              <polyline
                                fill="none"
                                stroke="#38BDF8"
                                strokeWidth="2"
                                points={autoPoints
                                  .map((p) => `${p.thoi_gian * pxPerSec},${(1 - p.gia_tri) * 80}`)
                                  .join(' ')}
                              />
                            </>
                          )}
                          {autoPoints.map((pt) => (
                            <g key={pt.id}>
                              <circle
                                cx={pt.thoi_gian * pxPerSec}
                                cy={(1 - pt.gia_tri) * 80}
                                r={5}
                                fill="#FFCD00"
                                stroke="#0C0E12"
                                strokeWidth={1.5}
                                className="cursor-grab active:cursor-grabbing"
                                onPointerDown={(ev) => {
                                  if (ev.button === 2) return;
                                  ev.stopPropagation();
                                  setDragState({
                                    kind: 'auto_point',
                                    ranhId: ranh.id,
                                    param: autoParam,
                                    pointId: pt.id,
                                    startX: ev.clientX,
                                    startY: ev.clientY,
                                    origTime: pt.thoi_gian,
                                    origVal: pt.gia_tri,
                                    laneHeight: 80,
                                  });
                                }}
                                onClick={(ev) => ev.stopPropagation()}
                                onDoubleClick={(ev) => {
                                  ev.stopPropagation();
                                  onCapNhatDiemTuDong(
                                    ranh.id,
                                    autoParam,
                                    autoPoints.filter((p) => p.id !== pt.id)
                                  );
                                }}
                                onContextMenu={(ev) => {
                                  ev.preventDefault();
                                  ev.stopPropagation();
                                  onCapNhatDiemTuDong(
                                    ranh.id,
                                    autoParam,
                                    autoPoints.filter((p) => p.id !== pt.id)
                                  );
                                }}
                              />
                              {liveDragBadge?.clipId === pt.id && (
                                <text
                                  x={pt.thoi_gian * pxPerSec + 8}
                                  y={Math.max(12, (1 - pt.gia_tri) * 80 - 6)}
                                  fill="#FFCD00"
                                  fontSize="10"
                                  fontWeight="700"
                                >
                                  {liveDragBadge.text}
                                </text>
                              )}
                            </g>
                          ))}
                        </svg>
                        {autoPoints.length === 0 && (
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-500 pointer-events-none">
                            Nhấp để thêm điểm {THONG_SO_TU_DONG_LABELS[autoParam]} · Kéo điểm để nắn đường cong · Nhấp đúp/chuột phải điểm để xóa
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Đường gióng dọc (Snap Guide) khi đang kéo thả hoặc di chuyển clip */}
            {snapGuideSec !== null && (
              <>
                <div
                  style={{ left: 248 + snapGuideSec * pxPerSec }}
                  className="hidden md:block absolute top-0 bottom-0 w-px border-l border-dashed border-[#8BA872] z-30 pointer-events-none"
                >
                  <span className="sticky top-14 ml-1 rounded bg-[#4B5E3B] border border-[#8BA872] px-1 py-0.5 text-[10px] font-mono-tabular font-bold text-[#FFCD00]">
                    {snapGuideSec.toFixed(2)}s
                  </span>
                </div>
                <div
                  style={{ left: 168 + snapGuideSec * pxPerSec }}
                  className="md:hidden absolute top-0 bottom-0 w-px border-l border-dashed border-[#8BA872] z-30 pointer-events-none"
                />
              </>
            )}

            {/* Kim phát (Playhead) chạy mượt dọc toàn bộ Dòng thời gian */}
            <div
              ref={desktopPlayheadRef}
              style={{ left: 248 + transportClock.layViTri() * pxPerSec }}
              className="hidden md:block absolute top-0 bottom-0 w-px bg-[#FFCD00] z-20 pointer-events-none shadow-[0_0_8px_rgba(255,205,0,0.85)]"
            />
            <div
              ref={mobilePlayheadRef}
              style={{ left: 168 + transportClock.layViTri() * pxPerSec }}
              className="md:hidden absolute top-0 bottom-0 w-px bg-[#FFCD00] z-20 pointer-events-none"
            />
          </div>
        </div>
      </div>

      {/* Thanh thao tác nhanh vùng ngón tay cái trên Mobile khi đang chọn khối âm */}
      {selectedClip && selectedRanh && (
        <div className="md:hidden flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-t border-[#232834] bg-[#14171E]">
          <span className="text-[11px] font-medium text-[#FFCD00] truncate max-w-[110px]">
            {selectedClip.ten_su_kien}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => onCatSuKienTaiKimPhat(selectedRanh!.id, selectedClip!.id)}
              className="min-h-[38px] px-2.5 rounded bg-[#1E2433] text-[11px] font-semibold text-slate-100 flex items-center gap-1"
            >
              <Scissors className="w-3.5 h-3.5 text-[#FFCD00]" />
              <span>Cắt</span>
            </button>
            <button
              onClick={() =>
                onCapNhatSuKien(selectedRanh!.id, selectedClip!.id, {
                  dao_nguoc: !selectedClip!.dao_nguoc,
                })
              }
              className={`min-h-[38px] px-2.5 rounded text-[11px] font-semibold flex items-center gap-1 ${
                selectedClip.dao_nguoc
                  ? 'bg-[#4B5E3B] text-[#FFCD00]'
                  : 'bg-[#1E2433] text-slate-100'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Đảo</span>
            </button>
            <button
              onClick={() => onXoaSuKien(selectedRanh!.id, selectedClip!.id)}
              className="min-h-[38px] min-w-[38px] rounded bg-[#DA251D]/20 text-red-300 flex items-center justify-center"
              aria-label="Xóa khối"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Menu thao tác nhanh khi nhấn giữ (Long-press) trên điện thoại */}
      {touchMenuClip && (
        <div
          onClick={() => setTouchMenuClip(null)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#2B3140] bg-[#14171E] p-4 space-y-2"
          >
            <div className="w-10 h-1 rounded-full bg-slate-600 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-100 truncate">
              {touchMenuClip.suKien.ten_su_kien}
            </p>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                onClick={() => {
                  onCatSuKienTaiKimPhat(touchMenuClip.ranhId, touchMenuClip.suKien.id);
                  setTouchMenuClip(null);
                }}
                className="min-h-[44px] rounded-lg bg-[#1E2433] text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5"
              >
                <Scissors className="w-4 h-4 text-amber-400" />
                <span>Cắt tại kim phát</span>
              </button>
              <button
                onClick={() => {
                  onCapNhatSuKien(touchMenuClip.ranhId, touchMenuClip.suKien.id, {
                    dao_nguoc: !touchMenuClip.suKien.dao_nguoc,
                  });
                  setTouchMenuClip(null);
                }}
                className="min-h-[44px] rounded-lg bg-[#1E2433] text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5"
              >
                <ArrowLeftRight className="w-4 h-4 text-sky-400" />
                <span>Đảo ngược sóng</span>
              </button>
              <button
                onClick={() => {
                  onNhanDoiSuKien(touchMenuClip.ranhId, touchMenuClip.suKien.id);
                  setTouchMenuClip(null);
                }}
                className="min-h-[44px] rounded-lg bg-[#1E2433] text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5"
              >
                <Copy className="w-4 h-4 text-emerald-400" />
                <span>Nhân đôi khối</span>
              </button>
              <button
                onClick={() => {
                  onXoaSuKien(touchMenuClip.ranhId, touchMenuClip.suKien.id);
                  setTouchMenuClip(null);
                }}
                className="min-h-[44px] rounded-lg bg-rose-500/20 border border-rose-500/40 text-xs font-semibold text-rose-300 flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Xóa khối âm</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
