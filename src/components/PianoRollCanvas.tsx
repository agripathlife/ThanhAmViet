import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileText,
  ImageUp,
  Lock,
  Music2,
  PanelRightOpen,
  Play,
  Plus,
  Square,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  BoTongHopSong,
  LoaiThangAm,
  MauDaLuu,
  NotNhacMidi,
  SuKienAmThanh,
} from '../types/project';
import {
  DANH_SACH_THANG_AM,
  khoaNotTheoThangAm,
  laNotTrongThangAm,
  midiSangTenNguCung,
  midiSangTenNot,
} from '../audio/scaleUtils';
import { audioEngine } from '../audio/audioEngine';
import { NHAC_CU_SYNTH_PRESETS, timPresetTheoSynth } from '../audio/instrumentPresets';
import { SheetMusicView } from './SheetMusicView';
import { PdfReferencePanel } from './PdfReferencePanel';

interface PianoRollCanvasProps {
  suKien: SuKienAmThanh | null;
  synth: BoTongHopSong;
  thangAm: LoaiThangAm;
  khoaThangAm: boolean;
  thietBiMidi: string | null;
  bpm?: number;
  tenDuAn?: string;
  nhipPhach?: '4/4' | '3/4' | '6/8';
  mauDaLuu?: MauDaLuu[];
  onCapNhatSynth?: (synth: BoTongHopSong, tenNhacCu?: string) => void;
  onThayDoiThangAm: (t: LoaiThangAm) => void;
  onToggleKhoaThangAm: () => void;
  onCapNhatNotNhac: (notes: NotNhacMidi[]) => void;
  onTaoClipMidiMoi: () => void;
  onLuuMauMidi?: (ten: string, notes: NotNhacMidi[], synth: BoTongHopSong) => void;
  onDuaMauVaoTimeline?: (mau: MauDaLuu) => void;
  onDuaHienTaiVaoTimeline?: (notes: NotNhacMidi[], ten?: string) => void;
  onXoaMauDaLuu?: (id: string) => void;
  onNhapMidiFile?: (file: File) => void;
  onNhapMusicXmlFile?: (file: File) => void;
  onNhapQrImages?: (files: File[]) => void;
  onXuatClipMidi?: () => void;
}

const ROW_HEIGHT = 22;
const BEAT_WIDTH = 64;
const QWERTY_MAP = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', "'"];

export const PianoRollCanvas: React.FC<PianoRollCanvasProps> = React.memo(({
  suKien,
  synth,
  thangAm,
  khoaThangAm,
  thietBiMidi,
  bpm = 104,
  tenDuAn = 'Thanh Âm Việt',
  nhipPhach = '4/4',
  mauDaLuu = [],
  onCapNhatSynth,
  onThayDoiThangAm,
  onToggleKhoaThangAm,
  onCapNhatNotNhac,
  onTaoClipMidiMoi,
  onLuuMauMidi,
  onDuaMauVaoTimeline,
  onDuaHienTaiVaoTimeline,
  onXoaMauDaLuu,
  onNhapMidiFile,
  onNhapMusicXmlFile,
  onNhapQrImages,
  onXuatClipMidi,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const [cheDoHienThi, setCheDoHienThi] = useState<'piano_roll' | 'sheet'>('piano_roll');
  const [doDaiMacDinh, setDoDaiMacDinh] = useState(1); // 0.5, 1, 2 phách
  const [cheDoKhoa, setCheDoKhoa] = useState<'lam_mo' | 'an_not_ngoai'>('lam_mo');
  const [octaveShift, setOctaveShift] = useState(0); // -1, 0, +1
  const [activeTouchNote, setActiveTouchNote] = useState<number | null>(null);
  const [cursorMode, setCursorMode] = useState<'crosshair' | 'ew-resize' | 'grab'>('crosshair');
  const [dangNgheLoop, setDangNgheLoop] = useState(false);
  const [moKhayMau, setMoKhayMau] = useState(false);
  const [moVelocity, setMoVelocity] = useState(true);
  const [snapStep, setSnapStep] = useState<number>(0.25); // 0.05 (tự do), 0.25 (1/16), 0.5 (1/8), 1 (1/4)
  const [moPdfDoiChieu, setMoPdfDoiChieu] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(() => new Set());
  const [draftNotes, setDraftNotes] = useState<NotNhacMidi[] | null>(null);

  const loopRafRef = useRef<number>(0);
  const loopTimerRef = useRef<number | null>(null);
  const draftNotesRef = useRef<NotNhacMidi[] | null>(null);
  draftNotesRef.current = draftNotes;
  const notesRef = useRef<NotNhacMidi[]>([]);
  const synthRef = useRef<BoTongHopSong>(synth);
  synthRef.current = synth;

  const dragNoteRef = useRef<{
    noteId: string;
    mode: 'move' | 'resize_left' | 'resize_right';
    startX: number;
    startY: number;
    origBeat: number;
    origDur: number;
    origMidi: number;
    movingSet: Set<string>;
    origMap: Map<string, { beat: number; midi: number; dur: number }>;
    moved: boolean;
  } | null>(null);
  const velocityDragRef = useRef<{ noteId: string; active: boolean } | null>(null);

  const notes = useMemo(() => draftNotes ?? suKien?.not_nhac ?? [], [draftNotes, suKien?.not_nhac]);
  notesRef.current = notes;
  const savedMidiList = useMemo(() => mauDaLuu.filter((m) => m.loai === 'midi'), [mauDaLuu]);
  const presetHienTai = useMemo(() => timPresetTheoSynth(synth), [synth]);

  const totalBeats = useMemo(() => {
    const maxBeat = notes.reduce(
      (max, n) => Math.max(max, n.vi_tri_phach + n.do_dai_phach),
      16
    );
    return Math.max(16, Math.ceil(maxBeat / 4) * 4);
  }, [notes]);
  const loopLengthBeats = useMemo(() => {
    const maxNoteEnd = notes.reduce(
      (max, n) => Math.max(max, n.vi_tri_phach + n.do_dai_phach),
      0
    );
    return Math.max(4, Math.ceil(Math.max(maxNoteEnd, 4) / 4) * 4);
  }, [notes]);
  const isNguCung = thangAm === 'ngu_cung_a_dong' || thangAm === 'ngu_cung_dao_hoc';

  // Dọn vòng lặp nghe thử khi rời tab hoặc đổi clip
  useEffect(() => {
    return () => {
      if (loopTimerRef.current) window.clearTimeout(loopTimerRef.current);
      if (loopRafRef.current) cancelAnimationFrame(loopRafRef.current);
    };
  }, []);

  useEffect(() => {
    if (!dangNgheLoop) return;
    let cancelled = false;
    const secPerBeat = 60 / Math.max(40, bpm);
    const loopBeats = loopLengthBeats;
    const loopMs = loopBeats * secPerBeat * 1000;
    let cycleStart = performance.now();

    const triggerCycle = async () => {
      if (cancelled) return;
      const ctx = await audioEngine.khoiTao();
      if (cancelled) return;
      const baseTime = ctx.currentTime + 0.025;
      cycleStart = performance.now();
      notesRef.current.forEach((n) => {
        if (n.vi_tri_phach >= loopBeats) return;
        const when = baseTime + n.vi_tri_phach * secPerBeat;
        const dur = Math.max(0.1, n.do_dai_phach * secPerBeat);
        audioEngine.phatNotSynth(n.cao_do_midi, synthRef.current, dur, n.luc_bam ?? 0.85, when);
      });
      loopTimerRef.current = window.setTimeout(() => {
        void triggerCycle();
      }, Math.max(250, loopMs));
    };

    const tickVisual = () => {
      if (cancelled) return;
      const elapsedSec = (performance.now() - cycleStart) / 1000;
      const beatPos = (elapsedSec / secPerBeat) % loopBeats;
      if (playheadRef.current) {
        playheadRef.current.style.transform = `translate3d(${beatPos * BEAT_WIDTH}px, 0, 0)`;
      }
      loopRafRef.current = requestAnimationFrame(tickVisual);
    };

    void triggerCycle();
    loopRafRef.current = requestAnimationFrame(tickVisual);

    return () => {
      cancelled = true;
      if (loopTimerRef.current) window.clearTimeout(loopTimerRef.current);
      if (loopRafRef.current) cancelAnimationFrame(loopRafRef.current);
      audioEngine.dungPhat();
      if (playheadRef.current) {
        playheadRef.current.style.transform = 'translate3d(0px, 0, 0)';
      }
    };
  }, [dangNgheLoop, bpm, loopLengthBeats]);

  const midiMin = 48 + octaveShift * 12;
  const midiMax = 79 + octaveShift * 12;

  // Danh sách hàng MIDI hiển thị (từ cao xuống thấp)
  const visibleMidiRows = useMemo(() => {
    const all: number[] = [];
    for (let m = midiMax; m >= midiMin; m--) {
      if (khoaThangAm && cheDoKhoa === 'an_not_ngoai' && !laNotTrongThangAm(m, thangAm)) {
        continue;
      }
      all.push(m);
    }
    return all;
  }, [midiMin, midiMax, khoaThangAm, cheDoKhoa, thangAm]);

  // Các phím cảm ứng bên dưới (2 quãng gần nhất theo octaveShift)
  const keyboardKeys = useMemo(() => {
    const base = 60 + octaveShift * 12;
    return Array.from({ length: 19 }, (_, i) => base + i).filter(
      (m) => !khoaThangAm || laNotTrongThangAm(m, thangAm)
    );
  }, [octaveShift, khoaThangAm, thangAm]);

  // Chỉnh nhanh các nốt đang chọn (dùng cho thanh inspector và phím tắt)
  const dichChuyenNotChon = (dBeat: number, dMidi: number, dDur: number) => {
    if (selectedNoteIds.size === 0 || !suKien || suKien.loai !== 'midi') return;
    let previewMidi: number | null = null;
    const minDur = Math.max(0.05, snapStep);
    const next = notesRef.current.map((n) => {
      if (!selectedNoteIds.has(n.id)) return n;
      const nextBeat = Number(Math.max(0, n.vi_tri_phach + dBeat).toFixed(3));
      const nextDur = Number(Math.max(minDur, Math.min(16, n.do_dai_phach + dDur)).toFixed(3));
      const nextMidi = Math.max(24, Math.min(108, n.cao_do_midi + dMidi));
      if (dMidi !== 0 && previewMidi === null) previewMidi = nextMidi;
      return { ...n, vi_tri_phach: nextBeat, do_dai_phach: nextDur, cao_do_midi: nextMidi };
    });
    onCapNhatNotNhac(next);
    if (previewMidi !== null) {
      void audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(previewMidi!, synth, 0.25, 0.85));
    }
  };

  const datDoDaiNotChon = (dur: number) => {
    if (selectedNoteIds.size === 0 || !suKien || suKien.loai !== 'midi') return;
    const next = notesRef.current.map((n) =>
      selectedNoteIds.has(n.id) ? { ...n, do_dai_phach: dur } : n
    );
    onCapNhatNotNhac(next);
  };

  const nhanDoiNotChon = () => {
    if (selectedNoteIds.size === 0 || !suKien || suKien.loai !== 'midi') return;
    const sel = notesRef.current.filter((n) => selectedNoteIds.has(n.id));
    if (!sel.length) return;
    const minStart = Math.min(...sel.map((n) => n.vi_tri_phach));
    const maxEnd = Math.max(...sel.map((n) => n.vi_tri_phach + n.do_dai_phach));
    const shift = Math.max(snapStep, maxEnd - minStart);
    const clones: NotNhacMidi[] = sel.map((n, idx) => ({
      ...n,
      id: `n_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      vi_tri_phach: Number((n.vi_tri_phach + shift).toFixed(3)),
    }));
    setSelectedNoteIds(new Set(clones.map((c) => c.id)));
    onCapNhatNotNhac([...notesRef.current, ...clones]);
  };

  // Xóa & tinh chỉnh nốt đang chọn bằng bàn phím (chỉ khi đang ở tab Phím Nhạc)
  useEffect(() => {
    const onKeySelected = (e: KeyboardEvent) => {
      if (cheDoHienThi !== 'piano_roll') return;
      if (selectedNoteIds.size === 0 || !suKien || suKien.loai !== 'midi') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        const next = notesRef.current.filter((n) => !selectedNoteIds.has(n.id));
        setSelectedNoteIds(new Set());
        onCapNhatNotNhac(next);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        dichChuyenNotChon(0, e.shiftKey ? 12 : 1, 0);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        dichChuyenNotChon(0, e.shiftKey ? -12 : -1, 0);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.altKey) dichChuyenNotChon(0, 0, -snapStep);
        else dichChuyenNotChon(-snapStep, 0, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.altKey) dichChuyenNotChon(0, 0, snapStep);
        else dichChuyenNotChon(snapStep, 0, 0);
      }
    };
    window.addEventListener('keydown', onKeySelected);
    return () => window.removeEventListener('keydown', onKeySelected);
  });

  const canNhipQuantize = (buocPhach: number) => {
    if (!suKien || suKien.loai !== 'midi' || notes.length === 0) return;
    const targetAll = selectedNoteIds.size === 0;
    const next = notes.map((n) => {
      if (!targetAll && !selectedNoteIds.has(n.id)) return n;
      const snappedBeat = Math.max(0, Math.round(n.vi_tri_phach / buocPhach) * buocPhach);
      const snappedDur = Math.max(buocPhach, Math.round(n.do_dai_phach / buocPhach) * buocPhach);
      return { ...n, vi_tri_phach: snappedBeat, do_dai_phach: snappedDur };
    });
    onCapNhatNotNhac(next);
  };

  // Gán phím máy tính (A S D F G H J K L ; ') để gõ nốt trực tiếp
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const idx = QWERTY_MAP.indexOf(e.key.toLowerCase());
      if (idx === -1 || idx >= keyboardKeys.length) return;
      const midi = keyboardKeys[idx];
      setActiveTouchNote(midi);
      void audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(midi, synth, 0.35, 0.88));
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const idx = QWERTY_MAP.indexOf(e.key.toLowerCase());
      if (idx !== -1) setActiveTouchNote(null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [keyboardKeys, synth]);

  // Vẽ Piano Roll bằng HTML5 Canvas 2D (bỏ qua khi đang mở chế độ Ký Âm / Sheet)
  useEffect(() => {
    if (cheDoHienThi !== 'piano_roll') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const totalRows = Math.max(1, visibleMidiRows.length);
    const width = totalBeats * BEAT_WIDTH;
    const height = totalRows * ROW_HEIGHT;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Nền các hàng nốt
    visibleMidiRows.forEach((m, rowIdx) => {
      const y = rowIdx * ROW_HEIGHT;
      const inScale = laNotTrongThangAm(m, thangAm);
      const isBlack = [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

      if (khoaThangAm && inScale) {
        ctx.fillStyle = m % 12 === 0 ? '#1E2430' : '#151A24';
      } else if (khoaThangAm && !inScale) {
        ctx.fillStyle = '#0A0C10';
      } else {
        ctx.fillStyle = isBlack ? '#0E1117' : '#131720';
      }
      ctx.fillRect(0, y, width, ROW_HEIGHT);

      if (inScale && khoaThangAm) {
        ctx.fillStyle =
          m % 12 === 0 ? 'rgba(245, 158, 11, 0.1)' : 'rgba(245, 158, 11, 0.03)';
        ctx.fillRect(0, y, width, ROW_HEIGHT);
      }

      ctx.strokeStyle = '#1E232E';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + ROW_HEIGHT);
      ctx.lineTo(width, y + ROW_HEIGHT);
      ctx.stroke();
    });

    // Lưới dọc theo phách (1/2 beat) & ô nhịp (4 beats)
    for (let b = 0; b <= totalBeats * 2; b++) {
      const x = b * (BEAT_WIDTH / 2);
      ctx.strokeStyle = b % 8 === 0 ? '#363F52' : b % 2 === 0 ? '#232936' : '#171B24';
      ctx.lineWidth = b % 8 === 0 ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Vẽ các nốt MIDI + tay nắm kéo đuôi
    notes.forEach((n) => {
      const rowIdx = visibleMidiRows.indexOf(n.cao_do_midi);
      if (rowIdx === -1) return;
      const x = n.vi_tri_phach * BEAT_WIDTH + 1;
      const y = rowIdx * ROW_HEIGHT + 2;
      const w = Math.max(14, n.do_dai_phach * BEAT_WIDTH - 2);
      const h = ROW_HEIGHT - 4;
      const valid = laNotTrongThangAm(n.cao_do_midi, thangAm);
      const nguCung = isNguCung ? midiSangTenNguCung(n.cao_do_midi, thangAm) : null;

      const isSel = selectedNoteIds.has(n.id);
      const vel = Math.max(0.15, Math.min(1, n.luc_bam ?? 0.85));
      ctx.globalAlpha = isSel ? 1 : 0.45 + vel * 0.55;
      ctx.fillStyle = isSel ? '#FFE44D' : valid ? '#FFCD00' : '#7F9968';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 4);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (isSel) {
        ctx.strokeStyle = '#DA251D';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Vạch tay nắm đầu và cuối nốt để báo hiệu có thể kéo mép trái/phải đổi độ dài
      ctx.fillStyle = isSel ? 'rgba(218, 37, 29, 0.72)' : 'rgba(12, 14, 18, 0.3)';
      if (w >= 20) {
        ctx.fillRect(x + 2, y + 2, 3, h - 4);
      }
      ctx.fillRect(x + w - 5, y + 2, 3, h - 4);

      ctx.fillStyle = '#0C0E12';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      const pitchLabel = nguCung ? `${midiSangTenNot(n.cao_do_midi, true)} (${nguCung})` : midiSangTenNot(n.cao_do_midi, true);
      const label = n.lyric ? `${pitchLabel} · ${n.lyric}` : pitchLabel;
      ctx.fillText(label, x + 5, y + 13, Math.max(12, w - 12));
    });
  }, [cheDoHienThi, notes, thangAm, khoaThangAm, visibleMidiRows, isNguCung, totalBeats, selectedNoteIds]);

  const timNotTaiToaDo = (
    x: number,
    y: number
  ): { note: NotNhacMidi; edge: 'left' | 'right' | 'body' } | null => {
    const rowIdx = Math.floor(y / ROW_HEIGHT);
    const midiAtY = visibleMidiRows[rowIdx];
    if (midiAtY === undefined) return null;
    const beat = x / BEAT_WIDTH;
    for (const n of notes) {
      if (n.cao_do_midi !== midiAtY) continue;
      if (beat >= n.vi_tri_phach && beat <= n.vi_tri_phach + n.do_dai_phach) {
        const leftEdgePx = n.vi_tri_phach * BEAT_WIDTH;
        const rightEdgePx = (n.vi_tri_phach + n.do_dai_phach) * BEAT_WIDTH;
        const widthPx = rightEdgePx - leftEdgePx;
        if (rightEdgePx - x <= 9) return { note: n, edge: 'right' };
        if (widthPx >= 22 && x - leftEdgePx <= 9) return { note: n, edge: 'left' };
        return { note: n, edge: 'body' };
      }
    }
    return null;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!suKien || e.button === 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const hit = timNotTaiToaDo(x, y);
    if (hit) {
      let nextSelection: Set<string>;
      if (e.shiftKey) {
        nextSelection = new Set(selectedNoteIds);
        if (nextSelection.has(hit.note.id)) {
          nextSelection.delete(hit.note.id);
        } else {
          nextSelection.add(hit.note.id);
        }
        setSelectedNoteIds(nextSelection);
      } else if (selectedNoteIds.has(hit.note.id)) {
        nextSelection = new Set(selectedNoteIds);
      } else {
        nextSelection = new Set([hit.note.id]);
        setSelectedNoteIds(nextSelection);
      }

      void audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(hit.note.cao_do_midi, synth, 0.28, hit.note.luc_bam ?? 0.85));
      const movingSet = nextSelection.has(hit.note.id) ? nextSelection : new Set([hit.note.id]);
      const origMap = new Map<string, { beat: number; midi: number; dur: number }>();
      notes.forEach((n) => {
        if (movingSet.has(n.id)) {
          origMap.set(n.id, { beat: n.vi_tri_phach, midi: n.cao_do_midi, dur: n.do_dai_phach });
        }
      });

      dragNoteRef.current = {
        noteId: hit.note.id,
        mode:
          hit.edge === 'right'
            ? 'resize_right'
            : hit.edge === 'left'
            ? 'resize_left'
            : 'move',
        startX: e.clientX,
        startY: e.clientY,
        origBeat: hit.note.vi_tri_phach,
        origDur: hit.note.do_dai_phach,
        origMidi: hit.note.cao_do_midi,
        movingSet,
        origMap,
        moved: false,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // Thêm nốt mới tại ô vừa click (theo bước lưới snap hiện tại)
    const rowIdx = Math.max(0, Math.min(visibleMidiRows.length - 1, Math.floor(y / ROW_HEIGHT)));
    const rawMidi = visibleMidiRows[rowIdx];
    const step = Math.max(0.05, snapStep);
    const beat = Number(Math.max(0, Math.floor((x / BEAT_WIDTH) / step) * step).toFixed(3));
    const targetMidi = khoaThangAm ? khoaNotTheoThangAm(rawMidi, thangAm) : rawMidi;

    const newNote: NotNhacMidi = {
      id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      cao_do_midi: targetMidi,
      vi_tri_phach: beat,
      do_dai_phach: doDaiMacDinh,
      luc_bam: 0.85,
    };
    setSelectedNoteIds(new Set([newNote.id]));
    onCapNhatNotNhac([...notes, newNote]);
    void audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(targetMidi, synth, 0.3, 0.85));
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const drag = dragNoteRef.current;
    if (!drag) {
      const hit = timNotTaiToaDo(x, y);
      setCursorMode(
        hit ? (hit.edge === 'body' ? 'grab' : 'ew-resize') : 'crosshair'
      );
      return;
    }

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const baseList = suKien?.not_nhac || [];
    const step = Math.max(0.05, snapStep);
    const dBeat = Number((Math.round((dx / BEAT_WIDTH) / step) * step).toFixed(3));

    if (drag.mode === 'resize_right') {
      setDraftNotes(
        baseList.map((n) => {
          const orig = drag.origMap.get(n.id);
          if (!orig) return n;
          return {
            ...n,
            do_dai_phach: Number(Math.max(step, Math.min(16, orig.dur + dBeat)).toFixed(3)),
          };
        })
      );
    } else if (drag.mode === 'resize_left') {
      setDraftNotes(
        baseList.map((n) => {
          const orig = drag.origMap.get(n.id);
          if (!orig) return n;
          const origEnd = orig.beat + orig.dur;
          const nextBeat = Number(
            Math.max(0, Math.min(origEnd - step, orig.beat + dBeat)).toFixed(3)
          );
          const nextDur = Number(Math.max(step, origEnd - nextBeat).toFixed(3));
          return { ...n, vi_tri_phach: nextBeat, do_dai_phach: nextDur };
        })
      );
    } else {
      const dRow = Math.round(dy / ROW_HEIGHT);
      setDraftNotes(
        baseList.map((n) => {
          const orig = drag.origMap.get(n.id);
          if (!orig) return n;
          const nextBeat = Number(
            Math.max(0, Math.min(totalBeats - 0.25, orig.beat + dBeat)).toFixed(3)
          );
          const origIdx = visibleMidiRows.indexOf(orig.midi);
          const nextIdx =
            origIdx === -1
              ? -1
              : Math.max(0, Math.min(visibleMidiRows.length - 1, origIdx + dRow));
          const rawMidi = nextIdx >= 0 ? visibleMidiRows[nextIdx] : orig.midi;
          const nextMidi = khoaThangAm ? khoaNotTheoThangAm(rawMidi, thangAm) : rawMidi;
          return { ...n, vi_tri_phach: nextBeat, cao_do_midi: nextMidi };
        })
      );
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragNoteRef.current;
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    // Chỉ ghi 1 snapshot Hoàn tác khi thả chuột sau khi kéo/đổi độ dài
    if (drag.moved && draftNotesRef.current) {
      onCapNhatNotNhac(draftNotesRef.current);
    }
    setDraftNotes(null);
    dragNoteRef.current = null;
  };

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!suKien) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const hit = timNotTaiToaDo(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) {
      setSelectedNoteIds((prev) => {
        const next = new Set(prev);
        next.delete(hit.note.id);
        return next;
      });
      onCapNhatNotNhac(notes.filter((n) => n.id !== hit.note.id));
    }
  };

  const capNhatVelocityTaiToaDo = (noteId: string, clientY: number, laneEl: HTMLElement) => {
    const rect = laneEl.getBoundingClientRect();
    const rel = 1 - (clientY - rect.top) / Math.max(24, rect.height);
    const vel = Number(Math.max(0.15, Math.min(1, rel)).toFixed(2));
    const base = draftNotesRef.current ?? suKien?.not_nhac ?? [];
    setDraftNotes(base.map((n) => (n.id === noteId ? { ...n, luc_bam: vel } : n)));
  };

  const infoThangAm = DANH_SACH_THANG_AM.find((t) => t.id === thangAm);

  return (
    <div className="flex flex-col h-full bg-[#0C0E12] select-none overflow-hidden sheet-print-host">
      {/* Thanh chuyển chế độ Phím Nhạc / Ký Âm Sheet A4 + Công cụ Khóa Thang Âm (ẩn khi in) */}
      <div className="print-hidden flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#232834] bg-[#14171E]">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Chuyển đổi Phím Nhạc ↔ Ký Âm / Sheet A4 */}
          <div className="flex items-center gap-0.5 rounded-md bg-[#0C0E12] p-0.5 border border-[#FFCD00]/45">
            <button
              type="button"
              onClick={() => setCheDoHienThi('piano_roll')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                cheDoHienThi === 'piano_roll'
                  ? 'bg-[#FFCD00] text-[#1C0F0D]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Music2 className="w-3.5 h-3.5" />
              <span>Phím Nhạc</span>
            </button>
            <button
              type="button"
              onClick={() => setCheDoHienThi('sheet')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                cheDoHienThi === 'sheet'
                  ? 'bg-[#DA251D] text-[#FFCD00]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Ký Âm / Sheet A4</span>
            </button>
          </div>

          <button
            onClick={onToggleKhoaThangAm}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap ${
              khoaThangAm
                ? 'bg-[#B91C1C] text-[#FFCD00] border-[#FFCD00]/45'
                : 'bg-[#1A1F2B] text-slate-300 border-[#2B3140]'
            }`}
          >
            {khoaThangAm ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span>Khóa Thang Âm</span>
          </button>

          {khoaThangAm && (
            <div className="flex items-center gap-0.5 rounded-md bg-[#0C0E12] p-0.5 border border-[#252A36]">
              <button
                type="button"
                onClick={() => setCheDoKhoa('lam_mo')}
                title="Hiển thị đầy đủ phím, làm mờ các hàng ngoài thang âm và tự nắn khi click"
                className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                  cheDoKhoa === 'lam_mo'
                    ? 'bg-[#4B5E3B]/40 text-[#FFCD00]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Làm mờ & khóa
              </button>
              <button
                type="button"
                onClick={() => setCheDoKhoa('an_not_ngoai')}
                title="Ẩn hoàn toàn các nốt không nằm trong thang âm đang chọn"
                className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                  cheDoKhoa === 'an_not_ngoai'
                    ? 'bg-[#4B5E3B]/40 text-[#FFCD00]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Ẩn nốt ngoài
              </button>
            </div>
          )}

          <select
            value={thangAm}
            onChange={(e) => onThayDoiThangAm(e.target.value as LoaiThangAm)}
            className="rounded-md border border-[#2B3140] bg-[#0C0E12] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-[#FFCD00]"
          >
            {DANH_SACH_THANG_AM.map((t) => (
              <option key={t.id} value={t.id}>
                {t.ten}
              </option>
            ))}
          </select>

          <span className="hidden 2xl:inline text-[11px] text-slate-400 truncate max-w-xs">
            {infoThangAm?.mo_ta}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Chọn nhạc cụ đồng bộ rãnh */}
          {onCapNhatSynth && (
            <select
              value={presetHienTai}
              onChange={(e) => {
                const preset = NHAC_CU_SYNTH_PRESETS.find((p) => p.id === e.target.value);
                if (!preset) return;
                onCapNhatSynth(preset.synth, preset.ten);
                void audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(60, preset.synth, 0.42, 0.85));
              }}
              title="Chọn nhạc cụ phát cho rãnh đang chọn"
              className="rounded-md border border-[#5F744B]/70 bg-[#182018] px-2 py-1.5 text-xs font-medium text-[#C5DBB2] focus:outline-none focus:border-[#FFCD00]"
            >
              <option value="">Nhạc cụ: Tùy chỉnh</option>
              <optgroup label="Nhạc cụ hiện đại">
                {NHAC_CU_SYNTH_PRESETS.filter((p) => p.nhom === 'hien_dai').map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.ten}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Nhạc cụ Việt Nam">
                {NHAC_CU_SYNTH_PRESETS.filter((p) => p.nhom === 'truyen_thong').map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.ten}
                  </option>
                ))}
              </optgroup>
            </select>
          )}

          {/* Nghe thử / Loop đoạn đang soạn */}
          {suKien && suKien.loai === 'midi' && (
            <button
              type="button"
              onClick={() => setDangNgheLoop((v) => !v)}
              disabled={!notes.length}
              title={`Nghe thử lặp đoạn nhạc hiện tại (${loopLengthBeats} phách · ${bpm} BPM)`}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap disabled:opacity-40 ${
                dangNgheLoop
                  ? 'bg-[#DA251D] text-white border-[#FFCD00]/60'
                  : 'bg-[#4B5E3B]/35 text-[#FFCD00] border-[#6E8758]/80 hover:bg-[#4B5E3B]/55'
              }`}
            >
              {dangNgheLoop ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  <span>Dừng đoạn</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current" />
                  <span>Nghe / Loop</span>
                </>
              )}
            </button>
          )}

          {thietBiMidi && (
            <span className="text-[11px] text-[#9FC084] font-medium whitespace-nowrap">
              MIDI: {thietBiMidi}
            </span>
          )}

          {/* Chuyển quãng Oct - / + */}
          <div className="flex items-center gap-1 rounded-md bg-[#0C0E12] px-1.5 py-0.5 border border-[#252A36]">
            <button
              type="button"
              onClick={() => setOctaveShift((o) => Math.max(-1, o - 1))}
              disabled={octaveShift <= -1}
              title="Hạ 1 quãng tám (Oct -)"
              className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-35"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono-tabular text-slate-200 whitespace-nowrap">
              Quãng {octaveShift === 0 ? 'Chuẩn' : octaveShift > 0 ? `+${octaveShift}` : octaveShift}
            </span>
            <button
              type="button"
              onClick={() => setOctaveShift((o) => Math.min(1, o + 1))}
              disabled={octaveShift >= 1}
              title="Nâng 1 quãng tám (Oct +)"
              className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-35"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Cụm độ dài phách */}
          <div className="flex items-center gap-1 rounded-md bg-[#0C0E12] p-0.5 border border-[#252A36]">
            {[0.5, 1, 2].map((d) => (
              <button
                key={d}
                onClick={() => setDoDaiMacDinh(d)}
                className={`px-2 py-1 rounded text-[11px] font-mono-tabular whitespace-nowrap ${
                  doDaiMacDinh === d
                    ? 'bg-[#252C3D] text-amber-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {d === 0.5 ? '1/2' : d} phách
              </button>
            ))}
          </div>

          {/* Lưu khối MIDI & Đưa vào Dòng T.Gian */}
          {suKien && suKien.loai === 'midi' && onLuuMauMidi && (
            <button
              type="button"
              disabled={!notes.length}
              onClick={() => {
                onLuuMauMidi(suKien.ten_su_kien || 'Câu nhạc MIDI', notes, synth);
                setMoKhayMau(true);
              }}
              title="Lưu câu nhạc hiện tại vào khay mẫu để dùng lại"
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs font-medium text-[#FFCD00] hover:border-[#FFCD00]/60 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Lưu khối</span>
            </button>
          )}

          {suKien && suKien.loai === 'midi' && onDuaHienTaiVaoTimeline && (
            <button
              type="button"
              disabled={!notes.length}
              onClick={() => onDuaHienTaiVaoTimeline(notes, suKien.ten_su_kien)}
              title="Chèn một bản sao câu nhạc này vào Dòng Thời Gian tại vị trí snap"
              className="flex items-center gap-1 rounded-md border border-[#FFCD00]/55 bg-[#FFCD00]/15 px-2.5 py-1.5 text-xs font-semibold text-[#FFCD00] hover:bg-[#FFCD00] hover:text-[#1C0F0D] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Đưa vào Dòng T.Gian</span>
            </button>
          )}

          {savedMidiList.length > 0 && (
            <button
              type="button"
              onClick={() => setMoKhayMau((v) => !v)}
              className={`rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap ${
                moKhayMau
                  ? 'border-[#FFCD00]/60 bg-[#252116] text-[#FFCD00]'
                  : 'border-[#2B3140] bg-[#161A23] text-slate-300 hover:text-white'
              }`}
            >
              Mẫu đã lưu ({savedMidiList.length})
            </button>
          )}

          {/* Bộ chọn lưới snap khi kéo / thêm nốt */}
          <label
            title="Độ mịn lưới khi kéo, đổi độ dài hoặc thêm nốt mới (Tự do giúp chỉnh lệch micro-timing)"
            className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#0C0E12] px-2 py-1 text-[11px] text-slate-300 whitespace-nowrap"
          >
            <span className="text-slate-400">Lưới</span>
            <select
              value={snapStep}
              onChange={(e) => setSnapStep(Number(e.target.value))}
              className="bg-transparent text-[11px] font-mono-tabular text-[#FFCD00] focus:outline-none cursor-pointer"
            >
              <option value={0.05} className="bg-[#14171E]">Tự do</option>
              <option value={0.25} className="bg-[#14171E]">1/16</option>
              <option value={0.5} className="bg-[#14171E]">1/8</option>
              <option value={1} className="bg-[#14171E]">1/4</option>
            </select>
          </label>

          {/* Nút bật/tắt khung xem PDF gốc đối chiếu song song */}
          <button
            type="button"
            onClick={() => setMoPdfDoiChieu((v) => !v)}
            title="Mở bản PDF gốc (như IMSLP) cạnh bên để đối chiếu và sửa nốt lệch"
            className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              moPdfDoiChieu
                ? 'border-[#FFCD00] bg-[#FFCD00] text-[#1C0F0D]'
                : 'border-[#5F744B]/70 bg-[#182018] text-[#C5DBB2] hover:border-[#FFCD00]/60'
            }`}
          >
            <PanelRightOpen className="w-3.5 h-3.5" />
            <span>Đối chiếu PDF</span>
          </button>

          {onNhapMusicXmlFile && (
            <label
              title="Nhập tệp MusicXML (.musicxml / .xml / .mxl) đa bè từ MuseScore hoặc Audiveris"
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60 hover:text-[#FFCD00] cursor-pointer transition-colors whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#9FC084]" />
              <span>Nhập XML</span>
              <input
                type="file"
                accept=".musicxml,.mxl,.xml,application/xml,text/xml"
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
              title="Nhập tệp .mid (Standard MIDI File)"
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60 hover:text-[#FFCD00] cursor-pointer transition-colors whitespace-nowrap"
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

          {suKien && suKien.loai === 'midi' && onXuatClipMidi && (
            <button
              type="button"
              onClick={onXuatClipMidi}
              disabled={!suKien.not_nhac?.length}
              title={`Xuất clip hiện tại ra tệp .mid (${bpm} BPM)`}
              className="flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs font-medium text-[#9FC084] hover:border-[#6E8758] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất .mid</span>
            </button>
          )}

          {suKien && (
            <div className="pl-2 border-l border-[#252A36] flex items-center gap-1">
              <button
                type="button"
                onClick={() => canNhipQuantize(0.5)}
                disabled={!notes.length}
                title={selectedNoteIds.size > 0 ? 'Căn nhịp 1/2 phách cho các nốt đang chọn' : 'Căn nhịp 1/2 phách cho toàn bộ nốt'}
                className="rounded-md border border-[#2B3140] bg-[#161A23] px-2 py-1.5 text-[11px] font-medium text-[#C5DBB2] hover:border-[#FFCD00]/60 disabled:opacity-40 whitespace-nowrap"
              >
                Căn 1/2
              </button>
              <button
                type="button"
                onClick={() => canNhipQuantize(0.25)}
                disabled={!notes.length}
                title={selectedNoteIds.size > 0 ? 'Căn nhịp 1/4 phách cho các nốt đang chọn' : 'Căn nhịp 1/4 phách cho toàn bộ nốt'}
                className="rounded-md border border-[#2B3140] bg-[#161A23] px-2 py-1.5 text-[11px] font-medium text-[#C5DBB2] hover:border-[#FFCD00]/60 disabled:opacity-40 whitespace-nowrap"
              >
                Căn 1/4
              </button>
              <button
                type="button"
                onClick={() => setMoVelocity((v) => !v)}
                title="Ẩn/hiện làn chỉnh lực bấm (Velocity)"
                className={`rounded-md border px-2 py-1.5 text-[11px] font-medium whitespace-nowrap ${
                  moVelocity
                    ? 'border-[#FFCD00]/55 bg-[#252116] text-[#FFCD00]'
                    : 'border-[#2B3140] bg-[#161A23] text-slate-400 hover:text-slate-200'
                }`}
              >
                Lực bấm
              </button>
              {selectedNoteIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onCapNhatNotNhac(notes.filter((n) => !selectedNoteIds.has(n.id)));
                    setSelectedNoteIds(new Set());
                  }}
                  title="Xóa các nốt nhạc đang chọn (Delete)"
                  className="flex items-center gap-1 rounded-md border border-[#FFCD00]/45 bg-[#252116] px-2 py-1.5 text-xs font-medium text-[#FFCD00] hover:bg-[#B91C1C] hover:text-white transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa ({selectedNoteIds.size})</span>
                </button>
              )}
              <button
                onClick={() => {
                  setSelectedNoteIds(new Set());
                  onCapNhatNotNhac([]);
                }}
                title="Xóa toàn bộ nốt nhạc trong đoạn MIDI này"
                className="flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500 hover:text-white transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa hết</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Khay mẫu MIDI đã lưu (kéo thả lên Dòng T.Gian trên PC, bấm nút trên Phone) */}
      {moKhayMau && savedMidiList.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-[#232834] bg-[#11151D] px-3 py-1.5 shrink-0">
          <span className="text-[11px] font-medium text-slate-400 shrink-0">Khay khối MIDI:</span>
          {savedMidiList.map((m) => (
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
              <Music2 className="w-3 h-3 text-[#FFCD00] shrink-0" />
              <span className="max-w-[140px] truncate font-medium">{m.ten}</span>
              <span className="text-[10px] font-mono-tabular text-slate-400">
                {m.not_nhac?.length || 0} nốt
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
                  title="Xóa mẫu đã lưu"
                  className="p-0.5 text-slate-500 hover:text-[#EF4444]"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Thanh tinh chỉnh chính xác nốt đang chọn (chỉ hiện ở Piano Roll) */}
      {cheDoHienThi === 'piano_roll' && suKien?.loai === 'midi' && selectedNoteIds.size > 0 && (() => {
        const selArr = notes.filter((n) => selectedNoteIds.has(n.id));
        const single = selArr.length === 1 ? selArr[0] : null;
        return (
          <div className="print-hidden flex flex-wrap items-center gap-2 border-b border-[#252A36] bg-[#161B25] px-3 py-1.5 text-[11px] shrink-0">
            <span className="font-semibold text-[#FFCD00] whitespace-nowrap">
              {single
                ? `Nốt ${midiSangTenNot(single.cao_do_midi, true)} · Phách ${single.vi_tri_phach.toFixed(2)} · Dài ${single.do_dai_phach.toFixed(2)}`
                : `Đang chọn ${selArr.length} nốt`}
            </span>

            <div className="flex items-center gap-0.5 rounded bg-[#0C0E12] border border-[#2B3140] p-0.5">
              <span className="px-1 text-slate-400">Dịch</span>
              <button
                type="button"
                onClick={() => dichChuyenNotChon(-snapStep, 0, 0)}
                title={`Dịch trái ${snapStep} phách (←)`}
                className="px-1.5 py-0.5 rounded text-slate-200 hover:bg-[#232A38]"
              >
                ◀
              </button>
              <button
                type="button"
                onClick={() => dichChuyenNotChon(snapStep, 0, 0)}
                title={`Dịch phải ${snapStep} phách (→)`}
                className="px-1.5 py-0.5 rounded text-slate-200 hover:bg-[#232A38]"
              >
                ▶
              </button>
            </div>

            <div className="flex items-center gap-0.5 rounded bg-[#0C0E12] border border-[#2B3140] p-0.5">
              <span className="px-1 text-slate-400">Cao độ</span>
              <button
                type="button"
                onClick={() => dichChuyenNotChon(0, -12, 0)}
                title="Hạ 1 quãng tám (Shift+↓)"
                className="px-1.5 py-0.5 rounded text-slate-200 hover:bg-[#232A38]"
              >
                -8
              </button>
              <button
                type="button"
                onClick={() => dichChuyenNotChon(0, -1, 0)}
                title="Hạ 1 bán cung (↓)"
                className="px-1.5 py-0.5 rounded text-slate-200 hover:bg-[#232A38]"
              >
                ♭-1
              </button>
              <button
                type="button"
                onClick={() => dichChuyenNotChon(0, 1, 0)}
                title="Tăng 1 bán cung (↑)"
                className="px-1.5 py-0.5 rounded text-slate-200 hover:bg-[#232A38]"
              >
                ♯+1
              </button>
              <button
                type="button"
                onClick={() => dichChuyenNotChon(0, 12, 0)}
                title="Tăng 1 quãng tám (Shift+↑)"
                className="px-1.5 py-0.5 rounded text-slate-200 hover:bg-[#232A38]"
              >
                +8
              </button>
            </div>

            <div className="flex items-center gap-0.5 rounded bg-[#0C0E12] border border-[#2B3140] p-0.5">
              <span className="px-1 text-slate-400">Trường độ</span>
              {[
                { label: '1/16', val: 0.25 },
                { label: '1/8', val: 0.5 },
                { label: '1/4', val: 1 },
                { label: '1.5', val: 1.5 },
                { label: '1/2', val: 2 },
                { label: '1', val: 4 },
              ].map((d) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => datDoDaiNotChon(d.val)}
                  className={`px-1.5 py-0.5 rounded font-mono-tabular ${
                    single && Math.abs(single.do_dai_phach - d.val) < 0.01
                      ? 'bg-[#FFCD00] text-[#1C0F0D] font-bold'
                      : 'text-slate-300 hover:bg-[#232A38]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={nhanDoiNotChon}
              title="Nhân đôi các nốt đang chọn ngay kế sau"
              className="flex items-center gap-1 rounded border border-[#5F744B]/70 bg-[#182018] px-2 py-0.5 text-[#C5DBB2] hover:border-[#FFCD00]"
            >
              <Copy className="w-3 h-3" />
              <span>Nhân đôi</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCapNhatNotNhac(notes.filter((n) => !selectedNoteIds.has(n.id)));
                setSelectedNoteIds(new Set());
              }}
              title="Xóa nốt đang chọn (Delete)"
              className="flex items-center gap-1 rounded border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-rose-200 hover:bg-rose-600 hover:text-white"
            >
              <Trash2 className="w-3 h-3" />
              <span>Xóa</span>
            </button>
            <span className="hidden xl:inline text-[10px] text-slate-400">
              Gợi ý: ←/→ dịch · Alt+←/→ kéo dài · ↑/↓ đổi cao độ (Shift ±8)
            </span>
          </div>
        );
      })()}

      {/* Khu vực nội dung chính + khung PDF đối chiếu song song */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden sheet-print-host">
        <div className="flex-1 flex flex-col overflow-hidden min-w-0 sheet-print-host">
      {/* chỉ render Sheet khi đang mở tab Ký Âm để giữ hiệu năng mượt */}
      {cheDoHienThi === 'sheet' && suKien && suKien.loai === 'midi' ? (
        <div className="flex-1 overflow-hidden sheet-print-host">
          <SheetMusicView
            tieuDeBai={tenDuAn}
            tenClip={suKien.ten_su_kien}
            bpm={bpm}
            nhipPhach={nhipPhach}
            notes={notes}
            synth={synth}
            onCapNhatNotNhac={onCapNhatNotNhac}
            onNhapMidiFile={onNhapMidiFile}
            onNhapMusicXmlFile={onNhapMusicXmlFile}
            onNhapQrImages={onNhapQrImages}
            onXuatClipMidi={onXuatClipMidi}
            moPdfDoiChieu={moPdfDoiChieu}
            onTogglePdfDoiChieu={() => setMoPdfDoiChieu((v) => !v)}
          />
        </div>
      ) : !suKien || suKien.loai !== 'midi' ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <Music2 className="w-10 h-10 text-amber-400/80" />
          <div className="space-y-1 max-w-md">
            <h3 className="text-sm font-semibold text-slate-100 font-display">
              Chưa chọn đoạn MIDI để biên tập nốt nhạc
            </h3>
            <p className="text-xs text-slate-400">
              Nhấp đúp vào một khối MIDI trên Dòng thời gian (ví dụ &ldquo;Dạo Đầu — Cháu Lên Ba&rdquo;) hoặc tạo mới / nhập tệp .mid chuẩn SMF.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={onTaoClipMidiMoi}
              className="rounded-md bg-[#FFCD00] px-4 py-2 text-xs font-semibold text-[#1C0F0D] hover:bg-[#FFD933] transition-colors"
            >
              Tạo đoạn MIDI mới trên rãnh đang chọn
            </button>
            {onNhapQrImages && (
              <label className="rounded-md border border-[#5F744B]/80 bg-[#182418] px-4 py-2 text-xs font-semibold text-[#C5DBB2] hover:border-[#FFCD00]/60 cursor-pointer transition-colors flex items-center gap-1.5">
                <ImageUp className="w-3.5 h-3.5 text-[#FFCD00]" />
                <span>Nhập từ ảnh QR</span>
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
            {onNhapMidiFile && (
              <label className="rounded-md border border-[#2B3140] bg-[#161A23] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#FFCD00]/60 cursor-pointer transition-colors flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-[#FFCD00]" />
                <span>Nhập tệp .mid từ máy</span>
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
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-auto relative">
          <div style={{ width: 80 + totalBeats * BEAT_WIDTH }}>
            {/* Thước nhịp / số ô dính trên đầu lưới */}
            <div className="sticky top-0 z-20 flex border-b border-[#252A36] bg-[#12151C]">
              <div className="sticky left-0 z-30 w-20 shrink-0 px-2 py-1 border-r border-[#232834] bg-[#141822] text-[10px] font-medium text-slate-400 flex items-center justify-between">
                <span>Cao độ</span>
                {isNguCung && <span className="text-amber-300">5 cung</span>}
              </div>
              <div
                className="relative h-6 bg-[#10131A]"
                style={{ width: totalBeats * BEAT_WIDTH }}
              >
                {Array.from({ length: totalBeats }).map((_, b) => {
                  const isBar = b % 4 === 0;
                  const barNum = Math.floor(b / 4) + 1;
                  const beatInBar = (b % 4) + 1;
                  return (
                    <div
                      key={b}
                      style={{ left: b * BEAT_WIDTH, width: BEAT_WIDTH }}
                      className={`absolute top-0 bottom-0 border-l pl-1.5 flex items-center text-[10px] font-mono-tabular ${
                        isBar
                          ? 'border-[#384155] text-amber-300 font-semibold'
                          : 'border-[#1E2430] text-slate-500'
                      }`}
                    >
                      {isBar ? `Ô ${barNum}` : `${barNum}.${beatInBar}`}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex">
              {/* Cột phím đàn bên trái kèm chú thích Hò Xự Xang Xê Cống */}
              <div className="sticky left-0 z-10 w-20 shrink-0 bg-[#12151C] border-r border-[#232834]">
                {visibleMidiRows.map((m) => {
                  const inScale = laNotTrongThangAm(m, thangAm);
                  const isBlack = [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
                  const nguCung = isNguCung ? midiSangTenNguCung(m, thangAm) : null;
                  return (
                    <button
                      key={m}
                      onClick={() => {
                        void audioEngine
                          .khoiTao()
                          .then(() => audioEngine.phatNotSynth(m, synth, 0.35, 0.85));
                      }}
                      style={{ height: ROW_HEIGHT }}
                      className={`w-full px-1.5 flex items-center justify-between text-[10px] font-mono-tabular border-b border-[#1E232E] transition-colors ${
                        khoaThangAm && inScale
                          ? 'bg-[#1D2330] text-amber-300 font-semibold hover:bg-amber-500 hover:text-slate-950'
                          : isBlack
                          ? 'bg-[#0C0E12] text-slate-500 hover:bg-[#1E232E]'
                          : 'bg-[#151922] text-slate-300 hover:bg-[#1E232E]'
                      }`}
                    >
                      <span>{midiSangTenNot(m, true)}</span>
                      <span className="text-[9px] opacity-75">
                        {nguCung || midiSangTenNot(m, false)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Canvas lưới nốt: click thêm/xóa, kéo đuôi đổi trường độ, chuột phải xóa */}
              <div className="relative">
                <canvas
                  ref={canvasRef}
                  style={{ cursor: cursorMode }}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onContextMenu={handleCanvasContextMenu}
                  className="block"
                />
                {dangNgheLoop && (
                  <div
                    ref={playheadRef}
                    style={{ transform: 'translate3d(0px, 0, 0)' }}
                    className="pointer-events-none absolute top-0 bottom-0 left-0 w-0.5 bg-[#DA251D] shadow-[0_0_8px_rgba(255,205,0,0.85)]"
                  />
                )}
              </div>
            </div>

            {/* Làn chỉnh lực bấm (Velocity Lane) đồng bộ theo vị trí từng nốt */}
            {moVelocity && (
              <div className="sticky bottom-0 z-10 flex border-t border-[#2B3140] bg-[#0F1219]">
                <div className="sticky left-0 z-20 w-20 shrink-0 border-r border-[#232834] bg-[#141822] px-2 flex flex-col justify-center">
                  <span className="text-[10px] font-semibold text-[#FFCD00]">Lực bấm</span>
                  <span className="text-[9px] text-slate-500 font-mono-tabular">15–100%</span>
                </div>
                <div
                  className="relative h-14 bg-[#0B0E14]"
                  style={{ width: totalBeats * BEAT_WIDTH }}
                  onPointerMove={(e) => {
                    const vd = velocityDragRef.current;
                    if (!vd?.active) return;
                    capNhatVelocityTaiToaDo(vd.noteId, e.clientY, e.currentTarget);
                  }}
                  onPointerUp={(e) => {
                    if (!velocityDragRef.current?.active) return;
                    velocityDragRef.current = null;
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    if (draftNotesRef.current) {
                      onCapNhatNotNhac(draftNotesRef.current);
                    }
                    setDraftNotes(null);
                  }}
                >
                  {/* Vạch lưới mờ */}
                  {Array.from({ length: totalBeats }).map((_, b) => (
                    <div
                      key={b}
                      style={{ left: b * BEAT_WIDTH }}
                      className={`pointer-events-none absolute top-0 bottom-0 border-l ${
                        b % 4 === 0 ? 'border-[#2E3648]' : 'border-[#171C26]'
                      }`}
                    />
                  ))}
                  {notes.map((n) => {
                    const vel = Math.max(0.15, Math.min(1, n.luc_bam ?? 0.85));
                    const isSel = selectedNoteIds.has(n.id);
                    return (
                      <div
                        key={n.id}
                        style={{
                          left: n.vi_tri_phach * BEAT_WIDTH + 2,
                          width: Math.max(10, Math.min(18, n.do_dai_phach * BEAT_WIDTH - 4)),
                        }}
                        title={`${midiSangTenNot(n.cao_do_midi, true)}: ${Math.round(vel * 100)}% (Kéo dọc để chỉnh lực bấm)`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (!e.shiftKey && !selectedNoteIds.has(n.id)) {
                            setSelectedNoteIds(new Set([n.id]));
                          }
                          velocityDragRef.current = { noteId: n.id, active: true };
                          const parent = e.currentTarget.parentElement;
                          if (parent) {
                            parent.setPointerCapture(e.pointerId);
                            capNhatVelocityTaiToaDo(n.id, e.clientY, parent);
                          }
                        }}
                        className="absolute top-0 bottom-0 flex items-end cursor-ns-resize group"
                      >
                        <div
                          style={{ height: `${Math.round(vel * 100)}%` }}
                          className={`w-full rounded-t-xs transition-colors ${
                            isSel
                              ? 'bg-[#DA251D] border-t-2 border-[#FFCD00]'
                              : 'bg-[#FFCD00]/75 group-hover:bg-[#FFCD00] border-t border-white/40'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
        </div>

        {/* Khung xem PDF gốc đối chiếu song song (ẩn khi in A4) */}
        {moPdfDoiChieu && (
          <div className="print-hidden h-[45%] lg:h-full lg:w-[42%] lg:max-w-[640px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#2B3140] overflow-hidden">
            <PdfReferencePanel onClose={() => setMoPdfDoiChieu(false)} />
          </div>
        )}
      </div>

      {/* Bàn gõ / Phím cảm ứng thông minh + Phím tắt QWERTY (ẩn khi xem Sheet / In) */}
      {cheDoHienThi === 'piano_roll' && (
      <div className="print-hidden border-t border-[#232834] bg-[#12151C] p-2">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 px-1">
          <span className="text-[11px] font-medium text-slate-400">
            Bàn phím cảm ứng & Phím máy tính (A–L){' '}
            {khoaThangAm ? '· Chỉ hiện các nốt đúng thang âm' : '· Đầy đủ 12 bán cung'}
          </span>
          <span className="text-[11px] text-amber-300 font-mono-tabular">
            {suKien?.loai === 'midi'
              ? 'Shift+Click chọn nhiều · Kéo giữa/mép trái/phải · Phím mũi tên tinh chỉnh · Del xóa'
              : 'Chế độ chơi trực tiếp'}
          </span>
        </div>
        <div className="flex gap-1 overflow-x-auto pb-1">
          {keyboardKeys.map((m, idx) => {
            const isActive = activeTouchNote === m;
            const nguCung = isNguCung ? midiSangTenNguCung(m, thangAm) : null;
            const keyHint = QWERTY_MAP[idx]?.toUpperCase();
            return (
              <button
                key={m}
                onPointerDown={() => {
                  setActiveTouchNote(m);
                  void audioEngine
                    .khoiTao()
                    .then(() => audioEngine.phatNotSynth(m, synth, 0.4, 0.9));
                }}
                onPointerUp={() => setActiveTouchNote(null)}
                onPointerLeave={() => setActiveTouchNote(null)}
                className={`min-w-[48px] flex-1 min-h-[50px] rounded-md border flex flex-col items-center justify-center transition-transform active:scale-95 relative ${
                  isActive
                    ? 'bg-amber-400 border-white text-slate-950'
                    : m % 12 === 0
                    ? 'bg-[#202634] border-amber-500/40 text-amber-300 hover:bg-[#2A3244]'
                    : 'bg-[#171B24] border-[#262C3A] text-slate-200 hover:bg-[#212735]'
                }`}
              >
                {keyHint && (
                  <span className="absolute top-0.5 right-1 text-[9px] font-mono-tabular opacity-45">
                    {keyHint}
                  </span>
                )}
                <span className="text-xs font-semibold">{midiSangTenNot(m, true)}</span>
                <span className="text-[10px] font-mono-tabular opacity-75">
                  {nguCung || midiSangTenNot(m, false)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
});

