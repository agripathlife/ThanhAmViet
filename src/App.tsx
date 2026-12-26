import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  BookOpen,
  Cpu,
  FileInput,
  FileOutput,
  FolderOpen,
  FolderSync,
  Grid3X3,
  HardDrive,
  Keyboard,
  Library,
  Magnet,
  Menu,
  Mic,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Redo2,
  Repeat,
  Save,
  Sliders,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import {
  BoTongHopSong,
  DiemTuDong,
  DuAnThanhAm,
  HangLuoiNhip,
  HieuUngChuoi,
  KichBanNhapJson,
  LoaiThongSoTuDong,
  MauDaLuu,
  NotNhacMidi,
  RanhAmThanh,
  SuKienAmThanh,
} from './types/project';
import {
  DiskSyncConfig,
  MissingAssetItem,
  ProjectTemplateId,
  RecoveryDraftInfo,
} from './types/openProjectV2';
import { MucDanhMucAmThanh } from './types/soundCatalog';
import { audioEngine } from './audio/audioEngine';
import { transportClock } from './audio/transportClock';
import { audioWorkerPool } from './workers/audioWorkerPool';
import { DANH_MUC_GOI_LOI } from './audio/corePackCatalog';
import { phanTichTepMidi, xuatClipRaMidi, xuatDuAnRaMidi } from './audio/midiFileIO';
import { phanTichTepMusicXml } from './audio/musicXmlImport';
import {
  MergedSheetResult,
  ghepCacTrangSheet,
  giaiMaChuoiQrSheet,
} from './audio/sheetQrCodec';
import { quetVaGhepNhieuAnhQr } from './audio/sheetQrScanner';
import { NHAC_CU_SYNTH_PRESETS } from './audio/instrumentPresets';
import { tinhBienDoSong } from './audio/soundLibrary';
import { taoDuAnMau, taoRanhMoi } from './audio/defaultProject';
import { docDuAnIndexedDB, luuDuAnIndexedDB, luuTepWavOPFS, taiXuongFile, uocLuongDungLuongOPFS } from './storage/localStore';
import { goiAmThanhManager } from './storage/goiAmThanhManager';
import { diskFolderSync } from './storage/diskFolderSync';
import {
  checkRecoveryDraft,
  clearAutosaveDraft,
  getActiveProjectId,
  loadProjectById,
  openProjectFromFile,
  readAssetBytesForSync,
  saveAutosaveDraft,
  saveWorkingCopy,
  scanMissingAssets,
} from './storage/projectRepository';
import { taoDuAnTuMau } from './storage/projectTemplates';
import { migrateRawToDuAnThanhAm } from './storage/projectMigrations';
import { SoundLibraryPanel } from './components/SoundLibraryPanel';
import { TimelineCanvas } from './components/TimelineCanvas';
import { PianoRollCanvas } from './components/PianoRollCanvas';
import { StepSequencer } from './components/StepSequencer';
import { MixerFXRack } from './components/MixerFXRack';
import { ExportMasterModal, ImportScriptModal } from './components/PipelineModals';
import { HelpGuideModal } from './components/HelpGuideModal';
import { ModularPacksModal } from './components/ModularPacksModal';
import { PCPerformanceModal } from './components/PCPerformanceModal';
import { ProjectHubModal, ProjectHubTab } from './components/ProjectHubModal';
import { MissingAssetsModal } from './components/MissingAssetsModal';
import { RecoveryBanner } from './components/RecoveryBanner';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { ContextMenu, ContextMenuState } from './components/ContextMenu';
import { TopMenuBar, TopMenuGroup } from './components/TopMenuBar';

type CenterTab = 'dong_thoi_gian' | 'phim_nhac' | 'luoi_nhip';
type MobileTab = 'xep_nhip' | 'phim_nhac' | 'dong_thoi_gian' | 'ban_tron';

const MAU_RANH_PALETTE = ['#38BDF8', '#F59E0B', '#10B981', '#A78BFA', '#FB923C', '#F472B6'];

function dinhDangThoiGian(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

export default function App() {
  const [duAn, setDuAn] = useState<DuAnThanhAm>(() => taoDuAnMau());
  const [danhMuc, setDanhMuc] = useState<MucDanhMucAmThanh[]>(DANH_MUC_GOI_LOI);
  const [quaKhu, setQuaKhu] = useState<DuAnThanhAm[]>([]);
  const [tuongLai, setTuongLai] = useState<DuAnThanhAm[]>([]);

  const [ranhDangChonId, setRanhDangChonId] = useState<string>('ranh_giai_dieu');
  const [suKienDangChonId, setSuKienDangChonId] = useState<string | null>('sk_clb_cau1');
  const [centerTab, setCenterTab] = useState<CenterTab>('dong_thoi_gian');
  const [mobileTab, setMobileTab] = useState<MobileTab>('dong_thoi_gian');
  const [mobileSubMode, setMobileSubMode] = useState<'kho_am' | 'luoi_nhip'>('luoi_nhip');

  // Trạng thái phát / lặp / thu âm (kim phát dùng transportClock 60–120 FPS không re-render React)
  const [dangPhat, setDangPhat] = useState(false);
  const [lapLai, setLapLai] = useState(true);
  const [dangThuAm, setDangThuAm] = useState(false);
  const [ranhThuAmId, setRanhThuAmId] = useState<string | null>(null);

  // Kích thước 4 vùng Studio (kéo thả linh hoạt & thu gọn Kho Âm trên PC)
  const [sidebarWidth, setSidebarWidth] = useState(296);
  const [desktopKhoAmMo, setDesktopKhoAmMo] = useState(true);
  const [mixerHeight, setMixerHeight] = useState(282);
  const [mixerThuGon, setMixerThuGon] = useState(false);

  // Modals & Thông tin phần cứng thực tế
  const [moImportModal, setMoImportModal] = useState(false);
  const [moExportModal, setMoExportModal] = useState(false);
  const [moHuongDan, setMoHuongDan] = useState(false);
  const [moKhoMoRong, setMoKhoMoRong] = useState(false);
  const [moHieuNangPC, setMoHieuNangPC] = useState(false);
  const [moProjectHub, setMoProjectHub] = useState(false);
  const [projectHubTab, setProjectHubTab] = useState<ProjectHubTab>('gan_day');
  const [moMenuMobile, setMoMenuMobile] = useState(false);
  const [moDrawerKhoAmMobile, setMoDrawerKhoAmMobile] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isReadOnlyFuture, setIsReadOnlyFuture] = useState(false);
  const [recoveryDraft, setRecoveryDraft] = useState<RecoveryDraftInfo | null>(null);
  const [missingAssets, setMissingAssets] = useState<MissingAssetItem[]>([]);
  const [moMissingModal, setMoMissingModal] = useState(false);
  const [isDraggingProjectFile, setIsDraggingProjectFile] = useState(false);
  const [pendingProjectSwitch, setPendingProjectSwitch] = useState<(() => void) | null>(null);
  const [diskConfig, setDiskConfig] = useState<DiskSyncConfig>({
    enabled: false,
    intervalSec: 30,
    includeAssets: true,
    folderName: null,
    lastSyncAt: null,
    lastError: null,
    permission: diskFolderSync.isSupported() ? 'unlinked' : 'unsupported',
    backupCount: 0,
  });
  const [isSyncingDisk, setIsSyncingDisk] = useState(false);
  const [thietBiMidi, setThietBiMidi] = useState<string | null>(null);
  const [thongTinLuuTru, setThongTinLuuTru] = useState({ suDungMB: '0.0', opfsHoTro: true });
  const [ramStats, setRamStats] = useState(() => audioEngine.layThongKeRam());
  const [cpuCores] = useState(() => audioWorkerPool.layThongTinPhanCung().cpuCores);
  const [doTreAudioMs, setDoTreAudioMs] = useState(0);
  const [workletSanSang, setWorkletSanSang] = useState(false);
  const [thongBaoNhanh, setThongBaoNhanh] = useState<string | null>(null);

  const [pxPerSec, setPxPerSec] = useState(72);
  const [snapBat, setSnapBat] = useState(true);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [lanLuuCuoi, setLanLuuCuoi] = useState<string>('Tự động lưu cục bộ');
  const [diemTuDongSaoChep, setDiemTuDongSaoChep] = useState<DiemTuDong[] | null>(null);
  const [dangSuaPatternClipId, setDangSuaPatternClipId] = useState<string | null>(null);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const danhMucRef = useRef(danhMuc);
  danhMucRef.current = danhMuc;

  const playRafRef = useRef<number>(0);
  const playStartWallRef = useRef<number>(0);
  const playStartAudioRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);
  const timecodeSpanRef = useRef<HTMLSpanElement>(null);
  const viTriChenTextRef = useRef<HTMLSpanElement>(null);
  const viTriChenMobileRef = useRef<HTMLSpanElement>(null);
  const snapBatRef = useRef(snapBat);
  snapBatRef.current = snapBat;
  const touchSwipeXRef = useRef<number | null>(null);
  const projectJsonInputRef = useRef<HTMLInputElement>(null);
  const midiFileInputRef = useRef<HTMLInputElement>(null);
  const musicXmlFileInputRef = useRef<HTMLInputElement>(null);
  const qrImageInputRef = useRef<HTMLInputElement>(null);
  const handledHashQrRef = useRef(false);
  const saveDebounceRef = useRef<number | null>(null);
  const pendingSaveProjectRef = useRef<DuAnThanhAm | null>(null);
  const duAnRef = useRef(duAn);
  duAnRef.current = duAn;
  const quaKhuRef = useRef(quaKhu);
  quaKhuRef.current = quaKhu;
  const tuongLaiRef = useRef(tuongLai);
  tuongLaiRef.current = tuongLai;
  const ranhDangChonIdRef = useRef(ranhDangChonId);
  ranhDangChonIdRef.current = ranhDangChonId;

  const hienThongBao = useCallback((msg: string) => {
    setThongBaoNhanh(msg);
    window.setTimeout(() => setThongBaoNhanh((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  const huyLuuCho = useCallback(() => {
    if (saveDebounceRef.current !== null) {
      window.clearTimeout(saveDebounceRef.current);
      saveDebounceRef.current = null;
    }
    pendingSaveProjectRef.current = null;
  }, []);

  const lenLichLuuIndexedDB = useCallback((proj: DuAnThanhAm) => {
    pendingSaveProjectRef.current = proj;
    if (saveDebounceRef.current !== null) {
      window.clearTimeout(saveDebounceRef.current);
    }
    saveDebounceRef.current = window.setTimeout(() => {
      saveDebounceRef.current = null;
      const toSave = pendingSaveProjectRef.current;
      if (!toSave) return;
      pendingSaveProjectRef.current = null;
      void saveAutosaveDraft(toSave).then(() => {
        const d = new Date();
        setLanLuuCuoi(
          `Bản nháp ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
        );
      });
    }, 600);
  }, []);

  // Đẩy dữ liệu chờ lưu xuống OPFS/IndexedDB ngay khi đóng tab hoặc ẩn trang + cảnh báo chưa lưu
  useEffect(() => {
    const flushPendingSave = () => {
      if (saveDebounceRef.current !== null) {
        window.clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = null;
      }
      if (pendingSaveProjectRef.current) {
        const toSave = pendingSaveProjectRef.current;
        pendingSaveProjectRef.current = null;
        void saveAutosaveDraft(toSave);
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      flushPendingSave();
      if (isDirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushPendingSave();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVis);
      flushPendingSave();
    };
  }, []);

  // Cập nhật đồng hồ Timecode & vị trí chèn snap trực tiếp qua DOM (không gây re-render App)
  useEffect(() => {
    return transportClock.dangKy((sec) => {
      const formatted = dinhDangThoiGian(sec);
      if (timecodeSpanRef.current) {
        timecodeSpanRef.current.textContent = formatted;
      }
      const bpmNow = Math.max(40, duAnRef.current.nhip_bpm || 104);
      const stepBeat = 60 / bpmNow / 2;
      const snapped = snapBatRef.current ? Math.round(sec / stepBeat) * stepBeat : sec;
      const snapStr = dinhDangThoiGian(Math.max(0, snapped));
      if (viTriChenTextRef.current) {
        viTriChenTextRef.current.textContent = snapStr;
      }
      if (viTriChenMobileRef.current) {
        viTriChenMobileRef.current.textContent = snapStr;
      }
    });
  }, []);

  const copiedClipRef = useRef<SuKienAmThanh | null>(null);
  const [daSaoChepClip, setDaSaoChepClip] = useState(false);

  const chupAnhLichSu = useCallback(() => {
    setQuaKhu((h) => [...h.slice(-49), duAnRef.current]);
    setTuongLai([]);
  }, []);

  // Cập nhật dự án kèm Undo stack (tối đa 50 bước) & tự động lưu IndexedDB (debounced)
  const capNhatDuAn = useCallback(
    (updater: (prev: DuAnThanhAm) => DuAnThanhAm, luuLichSu = true) => {
      const prev = duAnRef.current;
      const next = updater(prev);
      duAnRef.current = next;
      if (luuLichSu) {
        setQuaKhu((h) => [...h.slice(-49), prev]);
        setTuongLai([]);
      }
      setDuAn(next);
      setIsDirty(true);
      lenLichLuuIndexedDB(next);
    },
    [lenLichLuuIndexedDB]
  );

  const hoanTac = useCallback(() => {
    const history = quaKhuRef.current;
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    const current = duAnRef.current;
    huyLuuCho();
    duAnRef.current = prev;
    setQuaKhu(history.slice(0, -1));
    setTuongLai((f) => [current, ...f.slice(0, 49)]);
    setDuAn(prev);
    void luuDuAnIndexedDB(prev);
  }, [huyLuuCho]);

  const lamLai = useCallback(() => {
    const future = tuongLaiRef.current;
    if (future.length === 0) return;
    const next = future[0];
    const current = duAnRef.current;
    huyLuuCho();
    duAnRef.current = next;
    setTuongLai(future.slice(1));
    setQuaKhu((h) => [...h.slice(-49), current]);
    setDuAn(next);
    void luuDuAnIndexedDB(next);
  }, [huyLuuCho]);

  // Tự mở rộng độ dài Clip MIDI & Dự án khi thêm/kéo nốt vượt mốc thoi_luong gốc
  const capNhatNotNhacClip = useCallback(
    (notes: NotNhacMidi[]) => {
      if (!suKienDangChonId) return;
      capNhatDuAn((prev) => {
        const secPerBeat = 60 / Math.max(40, prev.nhip_bpm || 104);
        const maxNoteEndBeat = notes.reduce(
          (mx, n) => Math.max(mx, n.vi_tri_phach + n.do_dai_phach),
          0
        );
        let maxProjEnd = prev.do_dai_giay;
        const nextTracks = prev.danh_sach_ranh.map((r) => ({
          ...r,
          danh_sach_su_kien: r.danh_sach_su_kien.map((sk) => {
            if (sk.id !== suKienDangChonId) return sk;
            const rate = Math.max(0.5, Math.min(2.0, sk.toc_do_thoi_gian || 1));
            const requiredClipDur = Number((maxNoteEndBeat * secPerBeat).toFixed(2));
            const nextDur =
              requiredClipDur > sk.thoi_luong
                ? Number((Math.ceil((maxNoteEndBeat + 0.01) / 4) * 4 * secPerBeat).toFixed(2))
                : sk.thoi_luong;
            const effEnd = sk.moc_thoi_gian + nextDur / rate + 1;
            if (effEnd > maxProjEnd) maxProjEnd = Number(effEnd.toFixed(1));
            return { ...sk, not_nhac: notes, thoi_luong: nextDur };
          }),
        }));
        return {
          ...prev,
          do_dai_giay: maxProjEnd,
          danh_sach_ranh: nextTracks,
        };
      });
    },
    [suKienDangChonId, capNhatDuAn]
  );

  const dongBoDanhMuc = useCallback(async () => {
    const allCatalog = await goiAmThanhManager.layToanBoDanhMuc();
    setDanhMuc(allCatalog);
    const est = await uocLuongDungLuongOPFS();
    setThongTinLuuTru(est);
    setRamStats(audioEngine.layThongKeRam());
  }, []);

  // Nạp dữ liệu Local-First (OPFS v2 + IndexedDB index + Kiểm tra bản nháp khôi phục & quyền thư mục)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const allCatalog = await goiAmThanhManager.layToanBoDanhMuc();
      if (mounted) setDanhMuc(allCatalog);

      const activeId = getActiveProjectId();
      let loaded = activeId ? await loadProjectById(activeId) : null;

      if (!loaded) {
        const savedLegacy = await docDuAnIndexedDB('du_an_chinh');
        if (savedLegacy && savedLegacy.danh_sach_ranh?.length > 0) {
          const isOldDefault =
            savedLegacy.ten_du_an === 'Ký Ức Phố Cổ — Master Audio' ||
            ((!savedLegacy.phien_ban || savedLegacy.phien_ban === '1.0') &&
              savedLegacy.danh_sach_ranh.some((r) => r.id === 'ranh_nhac_nen'));
          if (isOldDefault) {
            const fresh = taoDuAnMau();
            loaded = {
              duAn: fresh,
              schemaVersion: fresh.phien_ban,
              sourceFormat: 'open_json_v2',
              soMauDaNap: 0,
              missingAssets: [],
              isReadOnlyFutureVersion: false,
              warnings: [],
            };
            void saveWorkingCopy(fresh);
          } else {
            const mig = migrateRawToDuAnThanhAm(savedLegacy);
            loaded = {
              duAn: mig.duAn,
              schemaVersion: mig.sourceVersion,
              sourceFormat: mig.sourceFormat,
              soMauDaNap: 0,
              missingAssets: await scanMissingAssets(mig.duAn),
              isReadOnlyFutureVersion: mig.isReadOnlyFutureVersion,
              warnings: mig.warnings,
            };
          }
        }
      }

      if (mounted && loaded && loaded.duAn.danh_sach_ranh?.length > 0) {
        setDuAn(loaded.duAn);
        setIsReadOnlyFuture(loaded.isReadOnlyFutureVersion);
        setMissingAssets(loaded.missingAssets);
        setRanhDangChonId(loaded.duAn.danh_sach_ranh[0].id);
        setSuKienDangChonId(
          loaded.duAn.danh_sach_ranh[0].danh_sach_su_kien[1]?.id ||
            loaded.duAn.danh_sach_ranh[0].danh_sach_su_kien[0]?.id ||
            null
        );

        const draft = await checkRecoveryDraft(loaded.duAn.id);
        if (mounted && draft && draft.saved_at > (loaded.duAn.ngay_cap_nhat || '')) {
          setRecoveryDraft(draft);
        }
      } else if (mounted) {
        void saveWorkingCopy(duAnRef.current);
      }

      const dStatus = await diskFolderSync.getStatus();
      if (mounted) setDiskConfig(dStatus);

      const est = await uocLuongDungLuongOPFS();
      if (mounted) setThongTinLuuTru(est);

      // Tự động nhận bản nhạc nếu người dùng quét mã QR mở link dạng #s=...
      if (
        mounted &&
        !handledHashQrRef.current &&
        window.location.hash.includes('#s=')
      ) {
        handledHashQrRef.current = true;
        const hashSnapshot = window.location.hash;
        try {
          const decoded = await giaiMaChuoiQrSheet(hashSnapshot);
          if (decoded && mounted) {
            const merged = ghepCacTrangSheet([decoded]);
            const stamp = Date.now();
            const ranhId = `ranh_qr_${stamp}`;
            const clipId = `sk_qr_${stamp}`;
            const secPerBeat = 60 / Math.max(30, merged.bpm || 104);
            const maxEndBeat = merged.notes.reduce(
              (mx, n) => Math.max(mx, n.vi_tri_phach + n.do_dai_phach),
              4
            );
            const durSec = Math.max(2, Number((maxEndBeat * secPerBeat).toFixed(2)));
            const newTrack = taoRanhMoi(ranhId, merged.title, '#FFCD00', 'linh_hoat');
            newTrack.danh_sach_su_kien = [
              {
                id: clipId,
                ten_su_kien:
                  merged.totalPages > 1
                    ? `${merged.title} (Trang ${decoded.pageNumber}/${merged.totalPages})`
                    : merged.title,
                loai: 'midi',
                moc_thoi_gian: 0,
                thoi_luong: durSec,
                cat_dau: 0,
                dao_nguoc: false,
                toc_do_thoi_gian: 1,
                cao_do_ban_cung: 0,
                noi_cheo_vao: 0,
                noi_cheo_ra: 0,
                am_luong_db: 0,
                not_nhac: merged.notes,
              },
            ];
            setDuAn((prev) => ({
              ...prev,
              nhip_bpm: merged.bpm || prev.nhip_bpm,
              nhip_phach: merged.timeSignature || prev.nhip_phach,
              do_dai_giay: Math.max(prev.do_dai_giay, Number((durSec + 2).toFixed(1))),
              danh_sach_ranh: [...prev.danh_sach_ranh, newTrack],
            }));
            setRanhDangChonId(ranhId);
            setSuKienDangChonId(clipId);
            setCenterTab('phim_nhac');
            setMobileTab('phim_nhac');
            hienThongBao(
              `Đã nạp từ mã QR: "${merged.title}" (${merged.notes.length} nốt · Trang ${decoded.pageNumber}/${merged.totalPages})`
            );
          }
        } catch {
          if (mounted) hienThongBao('Liên kết mã QR không hợp lệ hoặc bị cắt cụt.');
        } finally {
          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search
          );
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Kết nối Web MIDI API tự động 1 lần khi mount (Chrome / Edge) + hot-plug
  useEffect(() => {
    const nav = navigator as Navigator & {
      requestMIDIAccess?: () => Promise<{
        inputs: Map<string, { name?: string; onmidimessage: ((ev: { data: Uint8Array | null }) => void) | null }>;
        onstatechange?: (() => void) | null;
      }>;
    };
    if (!nav.requestMIDIAccess) return;

    nav
      .requestMIDIAccess()
      .then((access) => {
        const ganInput = () => {
          const first = Array.from(access.inputs.values())[0];
          if (first) {
            setThietBiMidi(first.name || 'Thiết bị MIDI');
            first.onmidimessage = (ev) => {
              if (!ev.data || ev.data.length < 3) return;
              const [status, note, velocity] = ev.data;
              if ((status & 0xf0) === 0x90 && velocity > 0) {
                const tracks = duAnRef.current.danh_sach_ranh;
                const track =
                  tracks.find((r) => r.id === ranhDangChonIdRef.current) || tracks[0];
                audioEngine
                  .khoiTao()
                  .then(() =>
                    audioEngine.phatNotSynth(note, track.bo_tong_hop, 0.35, velocity / 127)
                  );
              }
            };
          } else {
            setThietBiMidi(null);
          }
        };
        ganInput();
        access.onstatechange = ganInput;
      })
      .catch(() => {
        // Không có MIDI controller hoặc chưa cấp quyền
      });
  }, []);

  const ranhDangChon = useMemo(
    () => duAn.danh_sach_ranh.find((r) => r.id === ranhDangChonId) || duAn.danh_sach_ranh[0],
    [duAn.danh_sach_ranh, ranhDangChonId]
  );

  const suKienDangChon = useMemo(() => {
    for (const r of duAn.danh_sach_ranh) {
      const f = r.danh_sach_su_kien.find((s) => s.id === suKienDangChonId);
      if (f) return f;
    }
    return null;
  }, [duAn.danh_sach_ranh, suKienDangChonId]);

  const patternClipDangSua = useMemo(() => {
    if (!dangSuaPatternClipId) return null;
    for (const r of duAn.danh_sach_ranh) {
      const f = r.danh_sach_su_kien.find((s) => s.id === dangSuaPatternClipId && s.la_pattern_nhip);
      if (f) return f;
    }
    return null;
  }, [duAn.danh_sach_ranh, dangSuaPatternClipId]);

  // Bộ điều khiển Phát / Tạm dừng / Dừng
  const dungPhatHoanToan = useCallback(() => {
    cancelAnimationFrame(playRafRef.current);
    audioEngine.dungPhat();
    setDangPhat(false);
    transportClock.capNhat(0);
  }, []);

  const batDauPhat = useCallback(
    async (tuMocGiay: number) => {
      cancelAnimationFrame(playRafRef.current);
      const curProj = duAnRef.current;
      const baseAudioTime = await audioEngine.phatDuAn(curProj, tuMocGiay);
      setWorkletSanSang(audioEngine.layWorkletTrangThai());
      setDoTreAudioMs(audioEngine.layDoTreMs());
      setRamStats(audioEngine.layThongKeRam());
      setDangPhat(true);
      transportClock.capNhat(tuMocGiay);
      playStartWallRef.current = performance.now();
      playStartAudioRef.current = baseAudioTime;
      playStartOffsetRef.current = tuMocGiay;

      const tick = () => {
        const audioNow = audioEngine.layThoiGianAudio();
        const elapsed =
          baseAudioTime > 0 && audioNow > 0
            ? Math.max(0, audioNow - playStartAudioRef.current)
            : (performance.now() - playStartWallRef.current) / 1000;
        const pos = playStartOffsetRef.current + elapsed;
        if (pos >= duAnRef.current.do_dai_giay) {
          if (lapLai) {
            void batDauPhat(0);
          } else {
            dungPhatHoanToan();
          }
          return;
        }
        transportClock.capNhat(pos);
        playRafRef.current = requestAnimationFrame(tick);
      };
      playRafRef.current = requestAnimationFrame(tick);
    },
    [lapLai, dungPhatHoanToan]
  );

  const togglePhat = useCallback(() => {
    if (dangPhat) {
      cancelAnimationFrame(playRafRef.current);
      audioEngine.dungPhat();
      setDangPhat(false);
    } else {
      const cur = transportClock.layViTri();
      const startFrom = cur >= duAn.do_dai_giay - 0.1 ? 0 : cur;
      void batDauPhat(startFrom);
    }
  }, [dangPhat, duAn.do_dai_giay, batDauPhat]);

  const tinhMocChenHienTai = useCallback(() => {
    const raw = transportClock.layViTri();
    if (!snapBatRef.current) return Number(Math.max(0, raw).toFixed(2));
    const beatSec = 60 / Math.max(40, duAnRef.current.nhip_bpm || 104) / 2;
    return Number(Math.max(0, Math.round(raw / beatSec) * beatSec).toFixed(2));
  }, []);

  // Chèn mẫu âm từ Kho vào Dòng thời gian (Lazy Loading: giải mã đúng lúc cần)
  const chenMauVaoRanh = useCallback(
    async (ranhId: string, item: MucDanhMucAmThanh, mocGiay?: number) => {
      const targetTrack =
        duAnRef.current.danh_sach_ranh.find((r) => r.id === ranhId && r.loai_ranh === 'linh_hoat') ||
        duAnRef.current.danh_sach_ranh.find((r) => r.loai_ranh === 'linh_hoat');
      if (!targetTrack) {
        hienThongBao('Không tìm thấy rãnh Audio/MIDI để chèn.');
        return;
      }
      const { buffer, peaks } = await audioEngine.napLazyBuffer(item, danhMuc);
      setRamStats(audioEngine.layThongKeRam());
      const moc = mocGiay ?? tinhMocChenHienTai();
      const newClip: SuKienAmThanh = {
        id: `sk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ten_su_kien: item.ten_hien_thi,
        loai: 'audio',
        moc_thoi_gian: moc,
        thoi_luong: Number(buffer.duration.toFixed(2)),
        nguon_am_id: item.ma_am,
        tep_wav_opfs:
          typeof item.duong_dan_hoac_tham_so === 'string' ? item.duong_dan_hoac_tham_so : undefined,
        cat_dau: 0,
        dao_nguoc: false,
        toc_do_thoi_gian: 1,
        cao_do_ban_cung: 0,
        noi_cheo_vao: 0.04,
        noi_cheo_ra: 0.08,
        peaks,
      };
      capNhatDuAn((prev) => ({
        ...prev,
        do_dai_giay: Math.max(prev.do_dai_giay, newClip.moc_thoi_gian + newClip.thoi_luong + 2),
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === targetTrack.id
            ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, newClip] }
            : r
        ),
      }));
      setRanhDangChonId(targetTrack.id);
      setSuKienDangChonId(newClip.id);
      hienThongBao(
        `Đã chèn "${item.ten_hien_thi}" vào "${targetTrack.ten_ranh}" @ ${dinhDangThoiGian(moc)}`
      );
    },
    [danhMuc, capNhatDuAn, hienThongBao, tinhMocChenHienTai]
  );

  // Xếp lớp Thông minh (Smart Layering)
  const xepLopVaoSuKien = useCallback(
    (item: MucDanhMucAmThanh) => {
      if (!suKienDangChonId) {
        hienThongBao('Hãy chọn một khối âm thanh trên Dòng thời gian để xếp lớp.');
        return;
      }
      void audioEngine.napLazyBuffer(item, danhMuc).then(() => {
        setRamStats(audioEngine.layThongKeRam());
      });
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) => ({
          ...r,
          danh_sach_su_kien: r.danh_sach_su_kien.map((sk) =>
            sk.id === suKienDangChonId
              ? {
                  ...sk,
                  lop_am_chong: [
                    ...(sk.lop_am_chong || []),
                    {
                      id: `lay_${Date.now()}`,
                      ten_lop: item.ten_hien_thi,
                      nguon_am_id: item.ma_am,
                      lech_thoi_gian: 0,
                      am_luong: 0.8,
                    },
                  ],
                }
              : sk
          ),
        })),
      }));
      hienThongBao(`Đã xếp lớp "${item.ten_hien_thi}" chồng lên khối đang chọn`);
    },
    [suKienDangChonId, danhMuc, capNhatDuAn, hienThongBao]
  );

  // Nạp file âm thanh từ máy người dùng lưu vào OPFS & danh_muc_am_thanh.json
  const taiTepAmThanh = async (file: File) => {
    const added = await goiAmThanhManager.nhapNhieuTepAmThanh([file]);
    await dongBoDanhMuc();
    if (added[0]) {
      hienThongBao(`Đã lưu "${added[0].ten_hien_thi}" vào OPFS (Chỉ nạp RAM khi sử dụng)`);
    }
  };

  // Thu âm từ Micro trực tiếp vào rãnh
  const batDungThuAm = async (ranhId: string) => {
    if (dangThuAm) {
      const rec = await audioEngine.dungThuAm();
      setDangThuAm(false);
      setRanhThuAmId(null);
      capNhatDuAn(
        (prev) => ({
          ...prev,
          danh_sach_ranh: prev.danh_sach_ranh.map((r) => ({ ...r, thu_am: false })),
        }),
        false
      );
      if (rec) {
        const id = `mic_${Date.now()}`;
        audioEngine.dangKyBuffer(id, rec.buffer);
        const { duongDan } = await luuTepWavOPFS(`thu_am_${Date.now()}.wav`, rec.wavBlob);
        const targetTrackId = ranhThuAmId || ranhId;
        const clip: SuKienAmThanh = {
          id: `sk_${Date.now()}`,
          ten_su_kien: 'Bản thu Micro Mộc',
          loai: 'audio',
          moc_thoi_gian: Number(transportClock.layViTri().toFixed(2)),
          thoi_luong: Number(rec.buffer.duration.toFixed(2)),
          nguon_am_id: id,
          tep_wav_opfs: duongDan,
          cat_dau: 0,
          dao_nguoc: false,
          toc_do_thoi_gian: 1,
          cao_do_ban_cung: 0,
          noi_cheo_vao: 0.02,
          noi_cheo_ra: 0.04,
          peaks: rec.peaks,
        };
        capNhatDuAn((prev) => ({
          ...prev,
          danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
            r.id === targetTrackId
              ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, clip] }
              : r
          ),
        }));
        hienThongBao(`Đã ghi xong ${clip.thoi_luong}s âm thanh mộc vào ${duongDan}`);
      }
      return;
    }

    try {
      await audioEngine.batDauThuAm();
      setDangThuAm(true);
      setRanhThuAmId(ranhId);
      capNhatDuAn(
        (prev) => ({
          ...prev,
          danh_sach_ranh: prev.danh_sach_ranh.map((r) => ({
            ...r,
            thu_am: r.id === ranhId,
          })),
        }),
        false
      );
      hienThongBao('Đang thu âm trực tiếp từ Micro (Chế độ mộc)... Bấm lại nút Micro để dừng');
    } catch {
      hienThongBao('Không thể truy cập Micro. Hãy kiểm tra quyền trình duyệt.');
    }
  };

  // Nhập kịch bản JSON vào Timeline
  const apDungKichBanJson = (kb: KichBanNhapJson) => {
    const voiceTrack =
      duAn.danh_sach_ranh.find((r) => r.id === 'ranh_loi_thoai') ||
      taoRanhMoi('ranh_loi_thoai', 'Lời Thoại (CIT Voice)', '#38BDF8');

    const sfxTrack =
      duAn.danh_sach_ranh.find((r) => r.id === 'ranh_sfx_va_dap') ||
      taoRanhMoi('ranh_sfx_va_dap', 'SFX Kịch Bản', '#FB923C');

    const voiceClips: SuKienAmThanh[] = kb.loi_thoai.map((lt, idx) => ({
      id: `sk_kb_v_${Date.now()}_${idx}`,
      ten_su_kien: `${lt.nguoi_noi ? `${lt.nguoi_noi}: ` : ''}${lt.noi_dung.slice(0, 28)}`,
      loai: 'audio',
      moc_thoi_gian: lt.moc_thoi_gian,
      thoi_luong: lt.thoi_luong,
      nguon_am_id: 'sao_truc_chieu',
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0.05,
      noi_cheo_ra: 0.1,
      peaks: tinhBienDoSong(audioEngine.layHoacTaoBuffer('sao_truc_chieu'), 100),
    }));

    const sfxClips: SuKienAmThanh[] = kb.danh_dau_sfx.map((sx, idx) => {
      const nguonId = sx.nguon_am_id || 'sfx_vut_chuyen_canh';
      const buf = audioEngine.layHoacTaoBuffer(nguonId);
      return {
        id: `sk_kb_s_${Date.now()}_${idx}`,
        ten_su_kien: sx.ten_sfx,
        loai: 'audio',
        moc_thoi_gian: sx.moc_thoi_gian,
        thoi_luong: Number(buf.duration.toFixed(2)),
        nguon_am_id: nguonId,
        cat_dau: 0,
        dao_nguoc: false,
        toc_do_thoi_gian: 1,
        cao_do_ban_cung: 0,
        noi_cheo_vao: 0.02,
        noi_cheo_ra: 0.08,
        peaks: tinhBienDoSong(buf, 100),
      };
    });

    const markers = kb.danh_dau_sfx.map((sx, idx) => ({
      id: `mk_kb_${Date.now()}_${idx}`,
      ten_the: sx.ten_sfx,
      moc_thoi_gian: sx.moc_thoi_gian,
      ghi_chu: sx.ghi_chu,
    }));

    const maxEnd = Math.max(
      14,
      ...voiceClips.map((c) => c.moc_thoi_gian + c.thoi_luong + 2),
      ...sfxClips.map((c) => c.moc_thoi_gian + c.thoi_luong + 2)
    );

    capNhatDuAn((prev) => ({
      ...prev,
      ten_du_an: kb.ten_du_an || prev.ten_du_an,
      nhip_bpm: kb.nhip_bpm || prev.nhip_bpm,
      do_dai_giay: Number(maxEnd.toFixed(1)),
      the_danh_dau_sfx: markers,
      danh_sach_ranh: prev.danh_sach_ranh.map((r) => {
        if (r.id === voiceTrack.id) return { ...r, danh_sach_su_kien: voiceClips };
        if (r.id === sfxTrack.id) return { ...r, danh_sach_su_kien: sfxClips };
        return r;
      }),
    }));
    hienThongBao(`Đã rải ${voiceClips.length} đoạn thoại và ${markers.length} thẻ SFX từ kịch bản`);
  };

  // Kéo thả thanh chia kích thước trên PC
  const batDauKeoSidebar = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: PointerEvent) => {
      setSidebarWidth(Math.max(220, Math.min(440, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const batDauKeoMixer = (e: React.PointerEvent) => {
    const startY = e.clientY;
    const startH = mixerHeight;
    const onMove = (ev: PointerEvent) => {
      setMixerHeight(Math.max(180, Math.min(460, startH - (ev.clientY - startY))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Vuốt chuyển Tab trên Mobile
  const MOBILE_ORDER: MobileTab[] = ['xep_nhip', 'phim_nhac', 'dong_thoi_gian', 'ban_tron'];
  const onMobileTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) touchSwipeXRef.current = e.touches[0].clientX;
  };
  const onMobileTouchEnd = (e: React.TouchEvent) => {
    if (touchSwipeXRef.current === null || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchSwipeXRef.current;
    touchSwipeXRef.current = null;
    if (Math.abs(dx) < 80) return;
    const curIdx = MOBILE_ORDER.indexOf(mobileTab);
    if (dx < 0 && curIdx < MOBILE_ORDER.length - 1) setMobileTab(MOBILE_ORDER[curIdx + 1]);
    if (dx > 0 && curIdx > 0) setMobileTab(MOBILE_ORDER[curIdx - 1]);
  };

  // Các handler cho Timeline, Piano Roll, Sequencer, Mixer
  const xuLyCatSuKien = useCallback(
    (ranhId: string, suKienId: string) => {
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) => {
          if (r.id !== ranhId) return r;
          const target = r.danh_sach_su_kien.find((s) => s.id === suKienId);
          if (!target) return r;
          const rel = transportClock.layViTri() - target.moc_thoi_gian;
          const splitOffset =
            rel > 0.15 && rel < target.thoi_luong - 0.15 ? rel : target.thoi_luong / 2;
          const leftClip: SuKienAmThanh = {
            ...target,
            thoi_luong: Number(splitOffset.toFixed(2)),
            noi_cheo_ra: 0.03,
          };
          const rightClip: SuKienAmThanh = {
            ...target,
            id: `sk_${Date.now()}`,
            ten_su_kien: `${target.ten_su_kien} (Phần 2)`,
            moc_thoi_gian: Number((target.moc_thoi_gian + splitOffset).toFixed(2)),
            thoi_luong: Number((target.thoi_luong - splitOffset).toFixed(2)),
            cat_dau: Number(((target.cat_dau || 0) + splitOffset).toFixed(2)),
            noi_cheo_vao: 0.03,
          };
          return {
            ...r,
            danh_sach_su_kien: r.danh_sach_su_kien.flatMap((s) =>
              s.id === suKienId ? [leftClip, rightClip] : [s]
            ),
          };
        }),
      }));
      hienThongBao('Đã cắt đôi khối âm thanh');
    },
    [capNhatDuAn, hienThongBao]
  );

  const xuLyCanChinhTransient = (ranhId: string, suKienId: string) => {
    capNhatDuAn((prev) => ({
      ...prev,
      danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
        r.id === ranhId
          ? {
              ...r,
              danh_sach_su_kien: r.danh_sach_su_kien.map((sk) =>
                sk.id === suKienId && sk.lop_am_chong
                  ? {
                      ...sk,
                      lop_am_chong: sk.lop_am_chong.map((l) => ({ ...l, lech_thoi_gian: 0 })),
                    }
                  : sk
              ),
            }
          : r
      ),
    }));
    hienThongBao('Đã căn chỉnh đồng bộ điểm khởi phát (Transient Alignment) cho các lớp âm');
  };

  const capNhatLuoiNhipMucTieu = useCallback(
    (updater: (rows: HangLuoiNhip[]) => HangLuoiNhip[]) => {
      capNhatDuAn((prev) => {
        if (dangSuaPatternClipId) {
          let found = false;
          const nextRanh = prev.danh_sach_ranh.map((r) => ({
            ...r,
            danh_sach_su_kien: r.danh_sach_su_kien.map((sk) => {
              if (sk.id !== dangSuaPatternClipId || !sk.la_pattern_nhip) return sk;
              found = true;
              const nextRows = updater(sk.pattern_rows || prev.luoi_go_nhip);
              const steps = Math.max(8, nextRows[0]?.cac_buoc.length || 16);
              const dur = Number(((steps * 60) / Math.max(40, prev.nhip_bpm) / 4).toFixed(2));
              return { ...sk, pattern_rows: nextRows, thoi_luong: dur };
            }),
          }));
          if (found) return { ...prev, danh_sach_ranh: nextRanh };
        }
        return { ...prev, luoi_go_nhip: updater(prev.luoi_go_nhip) };
      });
    },
    [dangSuaPatternClipId, capNhatDuAn]
  );

  const xuLyNapMauNhip = (preset: 'co_dien' | 'trong_hoi' | 'lofi' | 'xoa') => {
    const basePatterns: Record<typeof preset, boolean[][]> = {
      co_dien: [
        [true, false, false, false, true, false, false, false, true, false, false, false, true, false, true, false],
        [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
        [true, false, true, false, true, false, true, true, true, false, true, false, true, false, true, true],
        [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false],
      ],
      trong_hoi: [
        [true, false, false, true, false, false, true, false, true, false, true, false, false, true, false, false],
        [false, false, true, false, false, true, false, false, false, false, true, false, true, false, true, false],
        [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true],
        [true, false, false, false, true, false, false, false, true, false, false, false, true, false, true, false],
      ],
      lofi: [
        [true, false, false, false, false, false, false, true, false, false, true, false, false, false, false, false],
        [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, true],
        [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
        [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false],
      ],
      xoa: [
        Array(16).fill(false),
        Array(16).fill(false),
        Array(16).fill(false),
        Array(16).fill(false),
      ],
    };
    capNhatLuoiNhipMucTieu((rows) =>
      rows.map((row, idx) => {
        const len = row.cac_buoc.length || 16;
        const src = basePatterns[preset][idx] || Array(16).fill(false);
        const nextSteps = Array.from({ length: len }, (_, i) => src[i % src.length]);
        return { ...row, cac_buoc: nextSteps };
      })
    );
  };

  // Các handler quản lý Rãnh, Clip, Step Sequencer & Tệp Dự Án
  const themRanhMoi = useCallback(
    (loai: 'linh_hoat' | 'nhom') => {
      const idx = duAn.danh_sach_ranh.length + 1;
      const color = MAU_RANH_PALETTE[idx % MAU_RANH_PALETTE.length];
      const newTrack = taoRanhMoi(
        `ranh_${Date.now()}`,
        loai === 'nhom' ? `Nhóm Bus ${idx}` : `Rãnh Mới ${idx}`,
        color,
        loai
      );
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: [...prev.danh_sach_ranh, newTrack],
      }));
      setRanhDangChonId(newTrack.id);
    },
    [duAn.danh_sach_ranh.length, capNhatDuAn]
  );

  const doiTenRanh = useCallback(
    (ranhId: string, tenMoi: string) => {
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === ranhId ? { ...r, ten_ranh: tenMoi } : r
        ),
      }));
    },
    [capNhatDuAn]
  );

  const nhanDoiRanh = useCallback(
    (ranhId: string) => {
      const src = duAn.danh_sach_ranh.find((r) => r.id === ranhId);
      if (!src) return;
      const copyId = `ranh_${Date.now()}`;
      const cloned: RanhAmThanh = {
        ...src,
        id: copyId,
        ten_ranh: `${src.ten_ranh} (Bản sao)`,
        danh_sach_su_kien: src.danh_sach_su_kien.map((sk, i) => ({
          ...sk,
          id: `sk_${Date.now()}_${i}`,
        })),
      };
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: [...prev.danh_sach_ranh, cloned],
      }));
      setRanhDangChonId(copyId);
      hienThongBao(`Đã nhân đôi rãnh "${src.ten_ranh}"`);
    },
    [duAn.danh_sach_ranh, capNhatDuAn, hienThongBao]
  );

  const doiMauRanh = useCallback(
    (ranhId: string, mauMoi: string) => {
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === ranhId ? { ...r, mau_sac: mauMoi } : r
        ),
      }));
    },
    [capNhatDuAn]
  );

  const ganBusRanh = useCallback(
    (ranhId: string, busId: string | null) => {
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === ranhId ? { ...r, ranh_nhom_id: busId } : r
        ),
      }));
    },
    [capNhatDuAn]
  );

  const xoaRanh = useCallback(
    (ranhId: string) => {
      if (duAn.danh_sach_ranh.length <= 1) {
        hienThongBao('Cần giữ lại ít nhất 1 rãnh trong dự án.');
        return;
      }
      const target = duAn.danh_sach_ranh.find((r) => r.id === ranhId);
      const remaining = duAn.danh_sach_ranh.filter((r) => r.id !== ranhId);
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh
          .filter((r) => r.id !== ranhId)
          .map((r) => (r.ranh_nhom_id === ranhId ? { ...r, ranh_nhom_id: null } : r)),
      }));
      if (ranhDangChonId === ranhId && remaining[0]) {
        setRanhDangChonId(remaining[0].id);
      }
      hienThongBao(`Đã xóa rãnh "${target?.ten_ranh || ''}" (Ctrl+Z để hoàn tác)`);
    },
    [duAn.danh_sach_ranh, ranhDangChonId, capNhatDuAn, hienThongBao]
  );

  const nhanDoiSuKien = useCallback(
    (ranhId: string, suKienId: string) => {
      const ranh = duAn.danh_sach_ranh.find((r) => r.id === ranhId);
      const src = ranh?.danh_sach_su_kien.find((s) => s.id === suKienId);
      if (!src) return;
      const newId = `sk_${Date.now()}`;
      const copy: SuKienAmThanh = {
        ...src,
        id: newId,
        ten_su_kien: `${src.ten_su_kien} (Sao chép)`,
        moc_thoi_gian: Number((src.moc_thoi_gian + src.thoi_luong + 0.1).toFixed(2)),
      };
      capNhatDuAn((prev) => ({
        ...prev,
        do_dai_giay: Math.max(prev.do_dai_giay, copy.moc_thoi_gian + copy.thoi_luong + 1),
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === ranhId ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, copy] } : r
        ),
      }));
      setSuKienDangChonId(newId);
      hienThongBao('Đã nhân đôi clip trên Dòng thời gian');
    },
    [duAn.danh_sach_ranh, capNhatDuAn, hienThongBao]
  );

  const tachLopThanhRanh = useCallback(
    (ranhId: string, suKienId: string) => {
      const ranh = duAn.danh_sach_ranh.find((r) => r.id === ranhId);
      const src = ranh?.danh_sach_su_kien.find((s) => s.id === suKienId);
      if (!src || !src.lop_am_chong || src.lop_am_chong.length === 0) return;

      const newTracks: RanhAmThanh[] = src.lop_am_chong.map((layer, idx) => {
        const t = taoRanhMoi(
          `ranh_lop_${Date.now()}_${idx}`,
          `Lớp: ${layer.ten_lop}`,
          MAU_RANH_PALETTE[(duAn.danh_sach_ranh.length + idx) % MAU_RANH_PALETTE.length]
        );
        const buf = audioEngine.layHoacTaoBuffer(layer.nguon_am_id);
        t.danh_sach_su_kien = [
          {
            id: `sk_lop_${Date.now()}_${idx}`,
            ten_su_kien: layer.ten_lop,
            loai: 'audio',
            moc_thoi_gian: Number(Math.max(0, src.moc_thoi_gian + layer.lech_thoi_gian).toFixed(2)),
            thoi_luong: Number(buf.duration.toFixed(2)),
            nguon_am_id: layer.nguon_am_id,
            cat_dau: 0,
            dao_nguoc: false,
            toc_do_thoi_gian: 1,
            cao_do_ban_cung: 0,
            noi_cheo_vao: 0.03,
            noi_cheo_ra: 0.06,
            peaks: tinhBienDoSong(buf, 120),
          },
        ];
        return t;
      });

      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: [
          ...prev.danh_sach_ranh.map((r) =>
            r.id === ranhId
              ? {
                  ...r,
                  danh_sach_su_kien: r.danh_sach_su_kien.map((sk) =>
                    sk.id === suKienId ? { ...sk, lop_am_chong: [] } : sk
                  ),
                }
              : r
          ),
          ...newTracks,
        ],
      }));
      hienThongBao(`Đã tách ${newTracks.length} lớp âm ra rãnh riêng`);
    },
    [duAn.danh_sach_ranh, capNhatDuAn, hienThongBao]
  );

  const xoaSuKien = useCallback(
    (rId: string, sId: string) => {
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === rId
            ? { ...r, danh_sach_su_kien: r.danh_sach_su_kien.filter((s) => s.id !== sId) }
            : r
        ),
      }));
      setSuKienDangChonId((cur) => (cur === sId ? null : cur));
    },
    [capNhatDuAn]
  );

  const thayDoiSoBuocSequencer = useCallback(
    (soBuocMoi: 8 | 16 | 32) => {
      capNhatLuoiNhipMucTieu((rows) =>
        rows.map((row) => {
          const curSteps = row.cac_buoc;
          const curVel = row.luc_bam || Array(curSteps.length).fill(0.85);
          const nextSteps = Array.from({ length: soBuocMoi }, (_, i) => curSteps[i] ?? false);
          const nextVel = Array.from({ length: soBuocMoi }, (_, i) => curVel[i] ?? 0.85);
          return { ...row, cac_buoc: nextSteps, luc_bam: nextVel };
        })
      );
    },
    [capNhatLuoiNhipMucTieu]
  );

  const thayDoiLucBamSequencer = useCallback(
    (rowId: string, stepIdx: number, vel: number) => {
      capNhatLuoiNhipMucTieu((rows) =>
        rows.map((row) => {
          if (row.id !== rowId) return row;
          const arr = Array.from(
            { length: row.cac_buoc.length },
            (_, i) => row.luc_bam?.[i] ?? 0.85
          );
          arr[stepIdx] = vel;
          return { ...row, luc_bam: arr };
        })
      );
    },
    [capNhatLuoiNhipMucTieu]
  );

  const themHangSequencer = useCallback(
    (ten: string, nguonId: string) => {
      const sourceRows = patternClipDangSua?.pattern_rows || duAn.luoi_go_nhip;
      const len = sourceRows[0]?.cac_buoc.length || 16;
      capNhatLuoiNhipMucTieu((rows) => [
        ...rows,
        {
          id: `seq_${Date.now()}`,
          ten_hang: ten,
          nguon_am_id: nguonId,
          cac_buoc: Array(len).fill(false),
          luc_bam: Array(len).fill(0.85),
          am_luong: 0.75,
        },
      ]);
      hienThongBao(`Đã thêm hàng "${ten}" vào Lưới Gõ Nhịp`);
    },
    [patternClipDangSua, duAn.luoi_go_nhip, capNhatLuoiNhipMucTieu, hienThongBao]
  );

  const xoaHangSequencer = useCallback(
    (rowId: string) => {
      capNhatLuoiNhipMucTieu((rows) => rows.filter((r) => r.id !== rowId));
    },
    [capNhatLuoiNhipMucTieu]
  );

  const toggleRowPropSequencer = useCallback(
    (rowId: string, prop: 'tat_tieng' | 'doc_tau') => {
      capNhatLuoiNhipMucTieu((rows) =>
        rows.map((r) => (r.id === rowId ? { ...r, [prop]: !r[prop] } : r))
      );
    },
    [capNhatLuoiNhipMucTieu]
  );

  const thayDoiSwing = useCallback(
    (swingVal: number) => {
      const clamped = Math.max(0, Math.min(60, Math.round(swingVal)));
      if (dangSuaPatternClipId) {
        capNhatDuAn(
          (prev) => ({
            ...prev,
            danh_sach_ranh: prev.danh_sach_ranh.map((r) => ({
              ...r,
              danh_sach_su_kien: r.danh_sach_su_kien.map((sk) =>
                sk.id === dangSuaPatternClipId ? { ...sk, swing_phan_tram: clamped } : sk
              ),
            })),
          }),
          false
        );
      } else {
        capNhatDuAn((prev) => ({ ...prev, swing_phan_tram: clamped }), false);
      }
    },
    [dangSuaPatternClipId, capNhatDuAn]
  );

  const luuMauMidi = useCallback(
    (ten: string, notes: NotNhacMidi[], synth: BoTongHopSong) => {
      const item: MauDaLuu = {
        id: `mau_midi_${Date.now()}`,
        ten: ten.trim() || `Câu nhạc (${notes.length} nốt)`,
        loai: 'midi',
        ngay_luu: new Date().toISOString(),
        bpm: duAnRef.current.nhip_bpm,
        not_nhac: notes.map((n) => ({ ...n })),
        bo_tong_hop: synth,
      };
      capNhatDuAn((prev) => ({
        ...prev,
        mau_da_luu: [item, ...(prev.mau_da_luu || [])].slice(0, 24),
      }));
      hienThongBao(`Đã lưu khối MIDI "${item.ten}" vào khay mẫu`);
    },
    [capNhatDuAn, hienThongBao]
  );

  const luuPattern = useCallback(
    (ten: string, rows: HangLuoiNhip[], swing: number) => {
      const cloned: HangLuoiNhip[] = rows.map((row) => ({
        ...row,
        cac_buoc: [...row.cac_buoc],
        luc_bam: row.luc_bam ? [...row.luc_bam] : Array(row.cac_buoc.length).fill(0.85),
      }));
      const item: MauDaLuu = {
        id: `mau_pat_${Date.now()}`,
        ten: ten.trim() || 'Mẫu nhịp đã lưu',
        loai: 'pattern',
        ngay_luu: new Date().toISOString(),
        bpm: duAnRef.current.nhip_bpm,
        swing_phan_tram: swing,
        pattern_rows: cloned,
      };
      capNhatDuAn((prev) => ({
        ...prev,
        mau_da_luu: [item, ...(prev.mau_da_luu || [])].slice(0, 24),
      }));
      hienThongBao(`Đã lưu Pattern "${item.ten}" vào khay mẫu`);
    },
    [capNhatDuAn, hienThongBao]
  );

  const xoaMauDaLuu = useCallback(
    (id: string) => {
      capNhatDuAn((prev) => ({
        ...prev,
        mau_da_luu: (prev.mau_da_luu || []).filter((m) => m.id !== id),
      }));
    },
    [capNhatDuAn]
  );

  const duaNotMidiHienTaiVaoTimeline = useCallback(
    (notes: NotNhacMidi[], ten?: string, ranhOverrideId?: string, mocOverride?: number) => {
      const curProj = duAnRef.current;
      const targetTrack =
        curProj.danh_sach_ranh.find(
          (r) => r.id === (ranhOverrideId || ranhDangChonIdRef.current) && r.loai_ranh === 'linh_hoat'
        ) || curProj.danh_sach_ranh.find((r) => r.loai_ranh === 'linh_hoat');
      if (!targetTrack) return;
      const maxBeat = notes.reduce((mx, n) => Math.max(mx, n.vi_tri_phach + n.do_dai_phach), 4);
      const beats = Math.max(4, Math.ceil(maxBeat / 4) * 4);
      const dur = Number(((beats * 60) / Math.max(40, curProj.nhip_bpm)).toFixed(2));
      const moc = mocOverride ?? tinhMocChenHienTai();
      const clip: SuKienAmThanh = {
        id: `sk_midi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        ten_su_kien: ten ? `${ten} (Bản sao)` : `Câu nhạc MIDI (${notes.length} nốt)`,
        loai: 'midi',
        moc_thoi_gian: moc,
        thoi_luong: dur,
        cat_dau: 0,
        dao_nguoc: false,
        toc_do_thoi_gian: 1,
        cao_do_ban_cung: 0,
        noi_cheo_vao: 0,
        noi_cheo_ra: 0,
        am_luong_db: 0,
        not_nhac: notes.map((n, i) => ({ ...n, id: `n_${Date.now()}_${i}` })),
      };
      capNhatDuAn((prev) => ({
        ...prev,
        do_dai_giay: Math.max(prev.do_dai_giay, moc + dur + 2),
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === targetTrack.id ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, clip] } : r
        ),
      }));
      setRanhDangChonId(targetTrack.id);
      setSuKienDangChonId(clip.id);
      hienThongBao(
        `Đã đưa "${clip.ten_su_kien}" vào "${targetTrack.ten_ranh}" @ ${dinhDangThoiGian(moc)}`
      );
    },
    [capNhatDuAn, hienThongBao, tinhMocChenHienTai]
  );

  const duaPatternHienTaiVaoTimeline = useCallback(
    (
      rows: HangLuoiNhip[],
      swingVal: number,
      ten?: string,
      ranhOverrideId?: string,
      mocOverride?: number
    ) => {
      const curProj = duAnRef.current;
      const targetTrack =
        curProj.danh_sach_ranh.find(
          (r) => r.id === (ranhOverrideId || ranhDangChonIdRef.current) && r.loai_ranh === 'linh_hoat'
        ) || curProj.danh_sach_ranh.find((r) => r.loai_ranh === 'linh_hoat');
      if (!targetTrack) return;
      const cloned: HangLuoiNhip[] = rows.map((row) => ({
        ...row,
        cac_buoc: [...row.cac_buoc],
        luc_bam: row.luc_bam ? [...row.luc_bam] : Array(row.cac_buoc.length).fill(0.85),
      }));
      const steps = Math.max(8, cloned[0]?.cac_buoc.length || 16);
      const dur = Number(((steps * 60) / Math.max(40, curProj.nhip_bpm) / 4).toFixed(2));
      const moc = mocOverride ?? tinhMocChenHienTai();
      const clip: SuKienAmThanh = {
        id: `sk_pat_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        ten_su_kien: ten || `Mẫu Nhịp ${steps} bước`,
        loai: 'midi',
        la_pattern_nhip: true,
        pattern_rows: cloned,
        swing_phan_tram: swingVal,
        moc_thoi_gian: moc,
        thoi_luong: dur,
        cat_dau: 0,
        dao_nguoc: false,
        toc_do_thoi_gian: 1,
        cao_do_ban_cung: 0,
        noi_cheo_vao: 0,
        noi_cheo_ra: 0,
        am_luong_db: 0,
      };
      capNhatDuAn((prev) => ({
        ...prev,
        do_dai_giay: Math.max(prev.do_dai_giay, moc + dur + 2),
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === targetTrack.id ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, clip] } : r
        ),
      }));
      setRanhDangChonId(targetTrack.id);
      setSuKienDangChonId(clip.id);
      hienThongBao(
        `Đã đưa Pattern "${clip.ten_su_kien}" vào "${targetTrack.ten_ranh}" @ ${dinhDangThoiGian(moc)}`
      );
    },
    [capNhatDuAn, hienThongBao, tinhMocChenHienTai]
  );

  const duaMauDaLuuVaoTimeline = useCallback(
    (mau: MauDaLuu, ranhOverrideId?: string, mocOverride?: number) => {
      if (mau.loai === 'midi' && mau.not_nhac?.length) {
        duaNotMidiHienTaiVaoTimeline(mau.not_nhac, mau.ten, ranhOverrideId, mocOverride);
      } else if (mau.loai === 'pattern' && mau.pattern_rows?.length) {
        duaPatternHienTaiVaoTimeline(
          mau.pattern_rows,
          mau.swing_phan_tram ?? 0,
          mau.ten,
          ranhOverrideId,
          mocOverride
        );
      }
    },
    [duaNotMidiHienTaiVaoTimeline, duaPatternHienTaiVaoTimeline]
  );

  // Cầu nối Clip ↔ Piano Roll / Step Sequencer + Tạo Clip MIDI/Pattern trống
  const taoClipMidiTrong = useCallback(
    (ranhId: string, mocGiay?: number) => {
      const targetTrack =
        duAn.danh_sach_ranh.find((r) => r.id === ranhId && r.loai_ranh === 'linh_hoat') ||
        duAn.danh_sach_ranh.find((r) => r.loai_ranh === 'linh_hoat');
      if (!targetTrack) return;
      const dur = Number(((8 * 60) / Math.max(40, duAn.nhip_bpm)).toFixed(2));
      const moc = mocGiay ?? Number(transportClock.layViTri().toFixed(2));
      const clip: SuKienAmThanh = {
        id: `sk_midi_${Date.now()}`,
        ten_su_kien: 'Đoạn MIDI trống mới',
        loai: 'midi',
        moc_thoi_gian: moc,
        thoi_luong: dur,
        cat_dau: 0,
        dao_nguoc: false,
        toc_do_thoi_gian: 1,
        cao_do_ban_cung: 0,
        noi_cheo_vao: 0,
        noi_cheo_ra: 0,
        am_luong_db: 0,
        not_nhac: [],
      };
      capNhatDuAn((prev) => ({
        ...prev,
        do_dai_giay: Math.max(prev.do_dai_giay, moc + dur + 1),
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === targetTrack.id ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, clip] } : r
        ),
      }));
      setRanhDangChonId(targetTrack.id);
      setSuKienDangChonId(clip.id);
      setDangSuaPatternClipId(null);
      hienThongBao(`Đã tạo Clip MIDI trống trên "${targetTrack.ten_ranh}" (Nhấp đúp để soạn nốt)`);
    },
    [duAn.danh_sach_ranh, duAn.nhip_bpm, capNhatDuAn, hienThongBao]
  );

  const taoClipPattern = useCallback(
    (ranhId: string, mocGiay?: number) => {
      const targetTrack =
        duAn.danh_sach_ranh.find((r) => r.id === ranhId && r.loai_ranh === 'linh_hoat') ||
        duAn.danh_sach_ranh.find((r) => r.loai_ranh === 'linh_hoat');
      if (!targetTrack) return;
      const clonedRows: HangLuoiNhip[] = duAn.luoi_go_nhip.map((row) => ({
        ...row,
        cac_buoc: [...row.cac_buoc],
        luc_bam: row.luc_bam ? [...row.luc_bam] : Array(row.cac_buoc.length).fill(0.85),
      }));
      const steps = Math.max(8, clonedRows[0]?.cac_buoc.length || 16);
      const dur = Number(((steps * 60) / Math.max(40, duAn.nhip_bpm) / 4).toFixed(2));
      const moc = mocGiay ?? Number(transportClock.layViTri().toFixed(2));
      const clip: SuKienAmThanh = {
        id: `sk_pat_${Date.now()}`,
        ten_su_kien: `Mẫu Nhịp ${steps} Bước`,
        loai: 'midi',
        la_pattern_nhip: true,
        pattern_rows: clonedRows,
        moc_thoi_gian: moc,
        thoi_luong: dur,
        cat_dau: 0,
        dao_nguoc: false,
        toc_do_thoi_gian: 1,
        cao_do_ban_cung: 0,
        noi_cheo_vao: 0,
        noi_cheo_ra: 0,
        am_luong_db: 0,
      };
      capNhatDuAn((prev) => ({
        ...prev,
        do_dai_giay: Math.max(prev.do_dai_giay, moc + dur + 1),
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === targetTrack.id ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, clip] } : r
        ),
      }));
      setRanhDangChonId(targetTrack.id);
      setSuKienDangChonId(clip.id);
      setDangSuaPatternClipId(clip.id);
      hienThongBao(`Đã tạo Clip Pattern trên "${targetTrack.ten_ranh}" (Nhấp đúp để mở Lưới Gõ Nhịp)`);
    },
    [duAn.danh_sach_ranh, duAn.luoi_go_nhip, duAn.nhip_bpm, capNhatDuAn, hienThongBao]
  );

  const moTrinhBienTapClip = useCallback(
    (ranhId: string, sk: SuKienAmThanh) => {
      setRanhDangChonId(ranhId);
      setSuKienDangChonId(sk.id);
      if (sk.la_pattern_nhip) {
        setDangSuaPatternClipId(sk.id);
        setCenterTab('luoi_nhip');
        setMobileTab('xep_nhip');
        setMobileSubMode('luoi_nhip');
        hienThongBao(`Đang chỉnh sửa nhịp cho Clip "${sk.ten_su_kien}"`);
      } else if (sk.loai === 'midi') {
        setDangSuaPatternClipId(null);
        setCenterTab('phim_nhac');
        setMobileTab('phim_nhac');
        hienThongBao(`Đã nạp "${sk.ten_su_kien}" vào Khung Phím Nhạc`);
      } else {
        setDangSuaPatternClipId(null);
        setCenterTab('phim_nhac');
        setMobileTab('phim_nhac');
        hienThongBao(`"${sk.ten_su_kien}" là clip âm thanh. Chọn clip MIDI hoặc tạo đoạn MIDI mới để soạn nốt.`);
      }
    },
    [hienThongBao]
  );

  // Nhập / Xuất chuẩn MIDI (.mid / SMF)
  const xuLyNhapMidiFile = useCallback(
    async (file: File) => {
      try {
        const parsed = phanTichTepMidi(await file.arrayBuffer());
        if (parsed.tracks.length === 0) {
          hienThongBao(`Tệp "${file.name}" không chứa nốt MIDI hợp lệ.`);
          return;
        }
        const bpmMoi = parsed.bpm || duAn.nhip_bpm;
        const secPerBeat = 60 / bpmMoi;
        const createdIds: string[] = [];

        capNhatDuAn((prev) => {
          const targetTrackId =
            prev.danh_sach_ranh.find((r) => r.id === ranhDangChon.id && r.loai_ranh === 'linh_hoat')
              ?.id ||
            prev.danh_sach_ranh.find((r) => r.loai_ranh === 'linh_hoat')?.id;
          let nextTracks = [...prev.danh_sach_ranh];
          let maxEnd = prev.do_dai_giay;

          parsed.tracks.forEach((tr, idx) => {
            const durSec = Math.max(1, Number((tr.durationBeats * secPerBeat).toFixed(2)));
            const moc = idx === 0 ? Number(transportClock.layViTri().toFixed(2)) : 0;
            maxEnd = Math.max(maxEnd, moc + durSec + 2);
            const clipId = `sk_mid_${Date.now()}_${idx}`;
            createdIds.push(clipId);
            const clip: SuKienAmThanh = {
              id: clipId,
              ten_su_kien: `${tr.name || file.name.replace(/\.mid$/i, '')}`,
              loai: 'midi',
              moc_thoi_gian: moc,
              thoi_luong: durSec,
              cat_dau: 0,
              dao_nguoc: false,
              toc_do_thoi_gian: 1,
              cao_do_ban_cung: 0,
              noi_cheo_vao: 0,
              noi_cheo_ra: 0,
              am_luong_db: 0,
              not_nhac: tr.notes,
            };

            if (idx === 0 && targetTrackId) {
              nextTracks = nextTracks.map((r) =>
                r.id === targetTrackId ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, clip] } : r
              );
            } else {
              const newR = taoRanhMoi(
                `ranh_mid_${Date.now()}_${idx}`,
                tr.name || `MIDI Track ${idx + 1}`,
                MAU_RANH_PALETTE[(nextTracks.length + idx) % MAU_RANH_PALETTE.length],
                'linh_hoat'
              );
              newR.danh_sach_su_kien = [clip];
              nextTracks.push(newR);
            }
          });

          return {
            ...prev,
            nhip_bpm: bpmMoi,
            do_dai_giay: Number(maxEnd.toFixed(1)),
            danh_sach_ranh: nextTracks,
          };
        });

        if (createdIds[0]) {
          setSuKienDangChonId(createdIds[0]);
        }
        hienThongBao(
          `Đã nhập ${parsed.tracks.length} rãnh MIDI từ "${file.name}" (${bpmMoi} BPM)`
        );
      } catch {
        hienThongBao('Không thể đọc tệp .mid (SMF). Hãy kiểm tra lại định dạng tệp.');
      }
    },
    [duAn.nhip_bpm, ranhDangChon.id, capNhatDuAn, hienThongBao]
  );

  // Nhập MusicXML (.musicxml / .xml / .mxl) đa bè -> mỗi part thành 1 rãnh riêng
  const xuLyNhapMusicXmlFile = useCallback(
    async (file: File) => {
      try {
        const parsed = await phanTichTepMusicXml(file);
        const validParts = parsed.parts.filter((p) => p.notes.length > 0);
        if (validParts.length === 0) {
          hienThongBao(`Tệp "${file.name}" không chứa nốt nhạc hợp lệ.`);
          return;
        }
        const bpmMoi = parsed.bpm || duAn.nhip_bpm;
        const secPerBeat = 60 / bpmMoi;
        const createdTrackIds: string[] = [];
        const createdClipIds: string[] = [];
        const baseColors = ['#FFCD00', '#DA251D', '#5F744B', '#38BDF8', '#A78BFA', '#FB923C'];
        const pickSynthForPart = (name: string, clef: 'sol' | 'fa' | 'treble_8') => {
          const lower = name.toLowerCase();
          if (clef === 'fa' || lower.includes('bass') || lower.includes('trầm')) {
            return NHAC_CU_SYNTH_PRESETS.find((p) => p.id === 'bass_am')?.synth;
          }
          if (lower.includes('sao') || lower.includes('flute') || lower.includes('soprano')) {
            return NHAC_CU_SYNTH_PRESETS.find((p) => p.id === 'sao_truc_hoi')?.synth;
          }
          if (lower.includes('alto') || lower.includes('tenor')) {
            return NHAC_CU_SYNTH_PRESETS.find((p) => p.id === 'dan_tranh_gay')?.synth;
          }
          return NHAC_CU_SYNTH_PRESETS.find((p) => p.id === 'piano_phong_thu')?.synth;
        };

        capNhatDuAn((prev) => {
          const nextTracks = [...prev.danh_sach_ranh];
          let maxEnd = prev.do_dai_giay;
          const stamp = Date.now();

          validParts.forEach((part, idx) => {
            const durSec = Math.max(2, Number((part.durationBeats * secPerBeat).toFixed(2)));
            maxEnd = Math.max(maxEnd, durSec + 2);
            const ranhId = `ranh_xml_${stamp}_${idx}`;
            const clipId = `sk_xml_${stamp}_${idx}`;
            createdTrackIds.push(ranhId);
            createdClipIds.push(clipId);

            const newTrack = taoRanhMoi(
              ranhId,
              part.name || `Bè ${idx + 1}`,
              baseColors[idx % baseColors.length],
              'linh_hoat'
            );
            const matchedSynth = pickSynthForPart(part.name, part.clef);
            if (matchedSynth) {
              newTrack.bo_tong_hop = matchedSynth;
            }
            const clip: SuKienAmThanh = {
              id: clipId,
              ten_su_kien: part.name || parsed.title || file.name.replace(/\.(musicxml|mxl|xml)$/i, ''),
              loai: 'midi',
              moc_thoi_gian: 0,
              thoi_luong: durSec,
              cat_dau: 0,
              dao_nguoc: false,
              toc_do_thoi_gian: 1,
              cao_do_ban_cung: 0,
              noi_cheo_vao: 0,
              noi_cheo_ra: 0,
              am_luong_db: 0,
              not_nhac: part.notes,
            };
            newTrack.danh_sach_su_kien = [clip];
            nextTracks.push(newTrack);
          });

          return {
            ...prev,
            nhip_bpm: bpmMoi,
            nhip_phach: parsed.timeSignature || prev.nhip_phach,
            do_dai_giay: Number(maxEnd.toFixed(1)),
            danh_sach_ranh: nextTracks,
          };
        });

        if (createdTrackIds[0]) setRanhDangChonId(createdTrackIds[0]);
        if (createdClipIds[0]) setSuKienDangChonId(createdClipIds[0]);

        const warnText = parsed.warnings.length > 0 ? ` · Lưu ý: ${parsed.warnings[0]}` : '';
        hienThongBao(
          `Đã nhập ${validParts.length} bè từ "${file.name}" (${bpmMoi} BPM · ${parsed.timeSignature})${warnText}`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Định dạng không hợp lệ';
        hienThongBao(`Không thể đọc tệp MusicXML: ${msg}`);
      }
    },
    [duAn.nhip_bpm, capNhatDuAn, hienThongBao]
  );

  // Nhập 1 hoặc nhiều ảnh bản nhạc có mã QR (tự ghép đa trang theo songId, không lưu ảnh cục bộ)
  const nhapCacBanNhacTuQr = useCallback(
    (songs: MergedSheetResult[], failedFiles: string[] = []) => {
      if (songs.length === 0) {
        hienThongBao('Không tìm thấy mã QR Thanh Âm Việt hợp lệ trong ảnh vừa chọn.');
        return;
      }

      const stamp = Date.now();
      const createdTrackIds: string[] = [];
      const createdClipIds: string[] = [];
      const qrColors = ['#FFCD00', '#DA251D', '#5F744B', '#38BDF8', '#A78BFA'];

      capNhatDuAn((prev) => {
        const nextTracks = [...prev.danh_sach_ranh];
        let maxEnd = prev.do_dai_giay;
        const primary = songs[0];
        const nextBpm = primary.bpm || prev.nhip_bpm;
        const nextTime = primary.timeSignature || prev.nhip_phach;

        songs.forEach((song, idx) => {
          const secPerBeat = 60 / Math.max(30, song.bpm || nextBpm);
          const maxBeat = song.notes.reduce(
            (mx, n) => Math.max(mx, n.vi_tri_phach + n.do_dai_phach),
            4
          );
          const durSec = Math.max(2, Number((maxBeat * secPerBeat).toFixed(2)));
          maxEnd = Math.max(maxEnd, durSec + 2);

          const ranhId = `ranh_qr_${stamp}_${idx}`;
          const clipId = `sk_qr_${stamp}_${idx}`;
          createdTrackIds.push(ranhId);
          createdClipIds.push(clipId);

          const pageTag =
            song.totalPages > 1
              ? song.missingPages.length === 0
                ? ` (${song.totalPages}/${song.totalPages} trang)`
                : ` (Trang ${song.importedPages.join(', ')}/${song.totalPages})`
              : '';
          const trackName = `${song.title || 'Bản nhạc QR'}${pageTag}`;
          const newTrack = taoRanhMoi(
            ranhId,
            trackName,
            qrColors[idx % qrColors.length],
            'linh_hoat'
          );
          newTrack.danh_sach_su_kien = [
            {
              id: clipId,
              ten_su_kien: trackName,
              loai: 'midi',
              moc_thoi_gian: 0,
              thoi_luong: durSec,
              cat_dau: 0,
              dao_nguoc: false,
              toc_do_thoi_gian: 1,
              cao_do_ban_cung: 0,
              noi_cheo_vao: 0,
              noi_cheo_ra: 0,
              am_luong_db: 0,
              not_nhac: song.notes,
            },
          ];
          nextTracks.push(newTrack);
        });

        return {
          ...prev,
          nhip_bpm: nextBpm,
          nhip_phach: nextTime,
          do_dai_giay: Number(maxEnd.toFixed(1)),
          danh_sach_ranh: nextTracks,
        };
      });

      if (createdTrackIds[0]) setRanhDangChonId(createdTrackIds[0]);
      if (createdClipIds[0]) setSuKienDangChonId(createdClipIds[0]);
      setCenterTab('phim_nhac');
      setMobileTab('phim_nhac');

      const totalNotes = songs.reduce((s, x) => s + x.notes.length, 0);
      const missingNotes = songs
        .filter((x) => x.missingPages.length > 0)
        .map((x) => `"${x.title}" thiếu trang ${x.missingPages.join(', ')}`);
      const parts: string[] = [];
      if (songs.length === 1) {
        const s = songs[0];
        parts.push(
          `Đã nhập "${s.title}" (${s.importedPages.length}/${s.totalPages} trang · ${totalNotes} nốt) — đã bỏ ảnh để nhẹ máy.`
        );
      } else {
        parts.push(
          `Đã ghép ${songs.length} bản nhạc (${totalNotes} nốt) từ mã QR — đã bỏ ảnh để nhẹ máy.`
        );
      }
      if (missingNotes.length > 0) parts.push(`Lưu ý: ${missingNotes.join('; ')}.`);
      if (failedFiles.length > 0) parts.push(`Không đọc được QR từ ${failedFiles.length} ảnh.`);
      hienThongBao(parts.join(' '));
    },
    [capNhatDuAn, hienThongBao]
  );

  const xuLyNhapQrImages = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      hienThongBao(`Đang quét mã QR từ ${files.length} ảnh trong bộ nhớ tạm...`);
      try {
        const report = await quetVaGhepNhieuAnhQr(files);
        nhapCacBanNhacTuQr(report.songs, report.failedFiles);
      } catch {
        hienThongBao('Có lỗi khi đọc ảnh QR. Hãy thử ảnh PNG rõ nét hơn.');
      }
    },
    [nhapCacBanNhacTuQr, hienThongBao]
  );

  const xuLyXuatClipMidi = useCallback(() => {
    if (!suKienDangChon || suKienDangChon.loai !== 'midi' || !suKienDangChon.not_nhac?.length) {
      hienThongBao('Hãy chọn một clip MIDI có nốt nhạc để xuất .mid.');
      return;
    }
    const bytes = xuatClipRaMidi(
      suKienDangChon.not_nhac,
      duAn.nhip_bpm,
      suKienDangChon.ten_su_kien
    );
    const slug =
      suKienDangChon.ten_su_kien
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'giai_dieu';
    taiXuongFile(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'audio/midi' }), `${slug}.mid`);
    hienThongBao(`Đã xuất tệp MIDI "${slug}.mid"`);
  }, [suKienDangChon, duAn.nhip_bpm, hienThongBao]);

  const xuLyXuatDuAnMidi = useCallback(() => {
    const bytes = xuatDuAnRaMidi(duAn);
    const slug =
      duAn.ten_du_an
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'thanh_am_viet';
    taiXuongFile(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'audio/midi' }), `${slug}.mid`);
    hienThongBao(`Đã xuất toàn bộ MIDI đa rãnh "${slug}.mid"`);
  }, [duAn, hienThongBao]);

  // Đóng băng rãnh -> WAV OPFS & Gỡ đóng băng
  const xuLyDongBangRanh = useCallback(
    async (ranhId: string) => {
      const ranh = duAn.danh_sach_ranh.find((r) => r.id === ranhId);
      if (!ranh || ranh.da_dong_bang || ranh.danh_sach_su_kien.length === 0) return;
      hienThongBao(`Đang đóng băng rãnh "${ranh.ten_ranh}" thành WAV OPFS...`);
      try {
        const rendered = await audioEngine.dongBangRanhWav(duAn, ranhId);
        const fileName = `freeze_${ranhId}_${Date.now()}.wav`;
        const { duongDan } = await luuTepWavOPFS(fileName, rendered.wavBlob);
        const frozenId = `frozen_${ranhId}_${Date.now()}`;
        audioEngine.dangKyBuffer(frozenId, rendered.buffer);

        const frozenClip: SuKienAmThanh = {
          id: `sk_frozen_${Date.now()}`,
          ten_su_kien: `[Đóng băng] ${ranh.ten_ranh}`,
          loai: 'audio',
          moc_thoi_gian: 0,
          thoi_luong: rendered.thoiLuongGiay,
          nguon_am_id: frozenId,
          tep_wav_opfs: duongDan,
          cat_dau: 0,
          dao_nguoc: false,
          toc_do_thoi_gian: 1,
          cao_do_ban_cung: 0,
          noi_cheo_vao: 0,
          noi_cheo_ra: 0,
          am_luong_db: 0,
          peaks: rendered.peaks,
        };

        capNhatDuAn((prev) => ({
          ...prev,
          danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
            r.id === ranhId
              ? {
                  ...r,
                  da_dong_bang: true,
                  ten_tep_dong_bang: duongDan,
                  su_kien_goc_truoc_dong_bang: r.danh_sach_su_kien,
                  danh_sach_su_kien: [frozenClip],
                }
              : r
          ),
        }));
        setSuKienDangChonId(frozenClip.id);
        await dongBoDanhMuc();
        hienThongBao(`Đã đóng băng "${ranh.ten_ranh}" → ${duongDan} (Giảm tải CPU)`);
      } catch {
        hienThongBao('Không thể đóng băng rãnh lúc này.');
      }
    },
    [duAn, capNhatDuAn, dongBoDanhMuc, hienThongBao]
  );

  const xuLyGoDongBangRanh = useCallback(
    (ranhId: string) => {
      const ranh = duAn.danh_sach_ranh.find((r) => r.id === ranhId);
      if (!ranh || !ranh.da_dong_bang || !ranh.su_kien_goc_truoc_dong_bang) return;
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === ranhId
            ? {
                ...r,
                da_dong_bang: false,
                ten_tep_dong_bang: undefined,
                danh_sach_su_kien: r.su_kien_goc_truoc_dong_bang || r.danh_sach_su_kien,
                su_kien_goc_truoc_dong_bang: undefined,
              }
            : r
        ),
      }));
      hienThongBao(`Đã gỡ đóng băng & khôi phục các clip gốc trên "${ranh.ten_ranh}"`);
    },
    [duAn.danh_sach_ranh, capNhatDuAn, hienThongBao]
  );

  // Ghép Take thu âm cơ bản (Comping: cắt phần chồng lấn & crossfade 40ms)
  const xuLyGhepTakeRanh = useCallback(
    (ranhId: string) => {
      const ranh = duAn.danh_sach_ranh.find((r) => r.id === ranhId);
      if (!ranh || ranh.danh_sach_su_kien.length < 2) return;
      const sorted = [...ranh.danh_sach_su_kien]
        .sort((a, b) => a.moc_thoi_gian - b.moc_thoi_gian)
        .map((sk) => ({ ...sk }));

      let compedCount = 0;
      for (let i = 0; i < sorted.length - 1; i++) {
        const cur = sorted[i];
        const next = sorted[i + 1];
        const speed = Math.max(0.5, cur.toc_do_thoi_gian || 1);
        const curEnd = cur.moc_thoi_gian + cur.thoi_luong / speed;
        if (curEnd > next.moc_thoi_gian - 0.02) {
          const newDur = Math.max(
            0.25,
            Number(((next.moc_thoi_gian - cur.moc_thoi_gian + 0.04) * speed).toFixed(2))
          );
          cur.thoi_luong = newDur;
          cur.noi_cheo_ra = Math.max(cur.noi_cheo_ra || 0, 0.04);
          next.noi_cheo_vao = Math.max(next.noi_cheo_vao || 0, 0.04);
          cur.take_group = 'Comp';
          next.take_group = 'Comp';
          compedCount++;
        }
      }

      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === ranhId ? { ...r, danh_sach_su_kien: sorted } : r
        ),
      }));
      hienThongBao(
        compedCount > 0
          ? `Đã ghép mượt ${compedCount} đoạn Take chồng lấn với Crossfade 40ms`
          : `Đã sắp xếp sạch ${sorted.length} Take nối tiếp trên "${ranh.ten_ranh}"`
      );
    },
    [duAn.danh_sach_ranh, capNhatDuAn, hienThongBao]
  );

  // Sao chép / Dán điểm điều khiển Automation
  const xuLySaoChepTuDong = useCallback(
    (points: DiemTuDong[]) => {
      if (points.length === 0) return;
      setDiemTuDongSaoChep(points.map((p) => ({ ...p })));
      hienThongBao(`Đã sao chép ${points.length} điểm đường cong Tự động hóa`);
    },
    [hienThongBao]
  );

  const xuLyDanTuDong = useCallback(
    (ranhId: string, param: LoaiThongSoTuDong) => {
      if (!diemTuDongSaoChep || diemTuDongSaoChep.length === 0) return;
      const cloned = diemTuDongSaoChep.map((p, idx) => ({
        ...p,
        id: `ap_${Date.now()}_${idx}`,
      }));
      capNhatDuAn((prev) => ({
        ...prev,
        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
          r.id === ranhId
            ? {
                ...r,
                duong_cong_tu_dong: {
                  ...r.duong_cong_tu_dong,
                  [param]: cloned,
                },
              }
            : r
        ),
      }));
      hienThongBao(`Đã dán ${cloned.length} điểm điều khiển vào rãnh`);
    },
    [diemTuDongSaoChep, capNhatDuAn, hienThongBao]
  );

  const layBufferChoId = useCallback(async (maAm: string): Promise<AudioBuffer> => {
    const res = await audioEngine.napLazyBuffer(maAm, danhMucRef.current);
    return res.buffer;
  }, []);

  const apDungDuAnMoi = useCallback(
    (
      nextProj: DuAnThanhAm,
      opts?: {
        readOnly?: boolean;
        missing?: MissingAssetItem[];
        msg?: string;
      }
    ) => {
      huyLuuCho();
      setQuaKhu([]);
      setTuongLai([]);
      setRecoveryDraft(null);
      setIsReadOnlyFuture(Boolean(opts?.readOnly));
      setIsDirty(false);
      duAnRef.current = nextProj;
      setDuAn(nextProj);
      setRanhDangChonId(nextProj.danh_sach_ranh[0]?.id || '');
      setSuKienDangChonId(
        nextProj.danh_sach_ranh[0]?.danh_sach_su_kien[1]?.id ||
          nextProj.danh_sach_ranh[0]?.danh_sach_su_kien[0]?.id ||
          null
      );
      if (opts?.missing) {
        setMissingAssets(opts.missing);
        if (opts.missing.length > 0) setMoMissingModal(true);
      } else {
        setMissingAssets([]);
      }
      if (!opts?.readOnly) {
        void saveWorkingCopy(nextProj).then(() => {
          const d = new Date();
          setLanLuuCuoi(
            `Đã lưu ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
          );
        });
      }
      if (opts?.msg) hienThongBao(opts.msg);
    },
    [huyLuuCho, hienThongBao]
  );

  const coHoiNeuChuaLuu = useCallback((action: () => void) => {
    if (isDirtyRef.current) {
      setPendingProjectSwitch(() => action);
    } else {
      action();
    }
  }, []);

  const moTrungTamDuAn = useCallback((tab: ProjectHubTab = 'gan_day') => {
    setProjectHubTab(tab);
    setMoProjectHub(true);
  }, []);

  const luuNhanhDuAn = useCallback(async () => {
    if (isReadOnlyFuture) {
      hienThongBao('Dự án dùng schema tương lai (chế độ Chỉ đọc). Hãy đóng gói bản sao mới.');
      return;
    }
    huyLuuCho();
    await saveWorkingCopy(duAnRef.current);
    setIsDirty(false);
    setRecoveryDraft(null);
    const d = new Date();
    const tStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    setLanLuuCuoi(`Đã lưu ${tStr}`);
    void uocLuongDungLuongOPFS().then(setThongTinLuuTru);

    // Nếu đã cấp quyền thư mục cục bộ → đồng bộ ngay ra ổ đĩa
    const status = await diskFolderSync.getStatus();
    if (status.permission === 'granted' && status.enabled) {
      setIsSyncingDisk(true);
      try {
        const res = await diskFolderSync.syncProjectNow(duAnRef.current, {
          readAssetBytes: (id) => readAssetBytesForSync(id, layBufferChoId),
        });
        const nextStatus = await diskFolderSync.getStatus();
        setDiskConfig(nextStatus);
        setLanLuuCuoi(`Đã lưu + thư mục ${tStr}`);
        hienThongBao(`Đã lưu cục bộ & đồng bộ vào "${res.folderName}" (${res.filesWritten} tệp bảo vệ).`);
        return;
      } catch {
        const nextStatus = await diskFolderSync.getStatus();
        setDiskConfig(nextStatus);
      } finally {
        setIsSyncingDisk(false);
      }
    }
    hienThongBao(`Đã lưu nhanh "${duAnRef.current.ten_du_an}" vào OPFS (${tStr}).`);
  }, [isReadOnlyFuture, huyLuuCho, hienThongBao, layBufferChoId]);

  const dongBoThuMucNgay = useCallback(
    async (interactive = true) => {
      setIsSyncingDisk(true);
      try {
        const res = await diskFolderSync.syncProjectNow(duAnRef.current, {
          readAssetBytes: (id) => readAssetBytesForSync(id, layBufferChoId),
          interactive,
        });
        const st = await diskFolderSync.getStatus();
        setDiskConfig(st);
        const d = new Date();
        const tStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        setLanLuuCuoi(`Thư mục ${tStr}`);
        if (interactive) {
          hienThongBao(
            `Đã ghi "${res.folderName}" (${res.filesWritten} tệp JSON/backup${
              res.assetsSynced > 0 ? `, +${res.assetsSynced} audio` : ''
            }).`
          );
        }
      } catch (err) {
        const st = await diskFolderSync.getStatus();
        setDiskConfig(st);
        if (interactive) {
          hienThongBao(err instanceof Error ? err.message : 'Không thể ghi vào thư mục đã chọn.');
        }
      } finally {
        setIsSyncingDisk(false);
      }
    },
    [layBufferChoId, hienThongBao]
  );

  // Tự động đồng bộ định kỳ ra thư mục thật (tránh mất dữ liệu khi cúp điện)
  useEffect(() => {
    if (!diskConfig.enabled || diskConfig.permission !== 'granted') return;
    const ms = Math.max(15, diskConfig.intervalSec) * 1000;
    const timer = window.setInterval(() => {
      if (isDirtyRef.current || !diskConfig.lastSyncAt) {
        void dongBoThuMucNgay(false);
      }
    }, ms);
    return () => window.clearInterval(timer);
  }, [diskConfig.enabled, diskConfig.permission, diskConfig.intervalSec, diskConfig.lastSyncAt, dongBoThuMucNgay]);

  const luuDuAnRaTepJson = useCallback(() => {
    void luuNhanhDuAn();
  }, [luuNhanhDuAn]);

  const xuLyMoTepDuAn = useCallback(
    async (file: File) => {
      try {
        const result = await openProjectFromFile(file);
        await dongBoDanhMuc();
        apDungDuAnMoi(result.duAn, {
          readOnly: result.isReadOnlyFutureVersion,
          missing: result.missingAssets,
          msg: `Đã mở "${result.duAn.ten_du_an}" (v${result.schemaVersion}${
            result.soMauDaNap > 0 ? `, +${result.soMauDaNap} mẫu OPFS` : ''
          })${result.warnings.length > 0 ? ` · ${result.warnings[0]}` : ''}`,
        });
      } catch (err) {
        hienThongBao(err instanceof Error ? err.message : 'Không thể mở tệp dự án.');
      }
    },
    [dongBoDanhMuc, apDungDuAnMoi, hienThongBao]
  );

  const moDuAnTuTepJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    coHoiNeuChuaLuu(() => void xuLyMoTepDuAn(file));
  };

  const taoDuAnTuMauAction = useCallback(
    (
      templateId: ProjectTemplateId,
      opts: { tenDuAn: string; bpm: number; nhipPhach: '4/4' | '3/4' | '6/8' }
    ) => {
      const exec = () => {
        const next = taoDuAnTuMau(templateId, opts);
        apDungDuAnMoi(next, { msg: `Đã tạo dự án mới "${next.ten_du_an}" (${next.nhip_bpm} BPM)` });
      };
      coHoiNeuChuaLuu(exec);
    },
    [apDungDuAnMoi, coHoiNeuChuaLuu]
  );

  const moDuAnGanDay = useCallback(
    (projectId: string) => {
      const exec = () => {
        void loadProjectById(projectId).then((res) => {
          if (!res) {
            hienThongBao('Không tìm thấy dữ liệu dự án trong bộ nhớ cục bộ.');
            return;
          }
          apDungDuAnMoi(res.duAn, {
            readOnly: res.isReadOnlyFutureVersion,
            missing: res.missingAssets,
            msg: `Đã mở lại "${res.duAn.ten_du_an}"`,
          });
        });
      };
      coHoiNeuChuaLuu(exec);
    },
    [apDungDuAnMoi, coHoiNeuChuaLuu, hienThongBao]
  );

  const chonThuMucLuu = useCallback(async () => {
    try {
      const st = await diskFolderSync.chooseFolderAndGrant();
      setDiskConfig(st);
      hienThongBao(`Đã cấp quyền thư mục "${st.folderName}" — đang ghi bản sao đầu tiên...`);
      await dongBoThuMucNgay(true);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      hienThongBao(err instanceof Error ? err.message : 'Không thể gắn thư mục lưu.');
    }
  }, [dongBoThuMucNgay, hienThongBao]);

  const capQuyenLaiThuMuc = useCallback(async () => {
    try {
      const st = await diskFolderSync.requestPermissionAgain();
      setDiskConfig(st);
      if (st.permission === 'granted') {
        hienThongBao(`Đã cấp lại quyền ghi cho "${st.folderName}".`);
        await dongBoThuMucNgay(true);
      }
    } catch (err) {
      hienThongBao(err instanceof Error ? err.message : 'Không thể cấp lại quyền thư mục.');
    }
  }, [dongBoThuMucNgay, hienThongBao]);

  const napTuThuMucLienKet = useCallback(async () => {
    const found = await diskFolderSync.loadLatestFromLinkedFolder(duAnRef.current.id);
    if (!found) {
      hienThongBao('Không tìm thấy tệp dự án hợp lệ trong thư mục liên kết.');
      return;
    }
    const missing = await scanMissingAssets(found);
    apDungDuAnMoi(found, {
      missing,
      msg: `Đã nạp bản mới nhất từ thư mục "${diskConfig.folderName}".`,
    });
  }, [apDungDuAnMoi, diskConfig.folderName, hienThongBao]);

  const saoChepClipDangChon = useCallback(() => {
    if (!suKienDangChonId) return;
    for (const r of duAnRef.current.danh_sach_ranh) {
      const found = r.danh_sach_su_kien.find((s) => s.id === suKienDangChonId);
      if (found) {
        copiedClipRef.current = JSON.parse(JSON.stringify(found)) as SuKienAmThanh;
        setDaSaoChepClip(true);
        hienThongBao(`Đã sao chép clip "${found.ten_su_kien}"`);
        return;
      }
    }
  }, [suKienDangChonId, hienThongBao]);

  const danClipTaiKimPhat = useCallback(() => {
    const src = copiedClipRef.current;
    if (!src) return;
    const targetTrack =
      duAnRef.current.danh_sach_ranh.find((r) => r.id === ranhDangChonId && r.loai_ranh === 'linh_hoat') ||
      duAnRef.current.danh_sach_ranh.find((r) => r.loai_ranh === 'linh_hoat');
    if (!targetTrack) return;

    const rawSec = transportClock.layViTri();
    const stepBeat = 60 / Math.max(40, duAnRef.current.nhip_bpm) / 2;
    const mocGiay = Number((snapBat ? Math.round(rawSec / stepBeat) * stepBeat : rawSec).toFixed(2));
    const newId = `sk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const pasted: SuKienAmThanh = {
      ...(JSON.parse(JSON.stringify(src)) as SuKienAmThanh),
      id: newId,
      moc_thoi_gian: Math.max(0, mocGiay),
    };
    capNhatDuAn((prev) => ({
      ...prev,
      do_dai_giay: Math.max(prev.do_dai_giay, pasted.moc_thoi_gian + pasted.thoi_luong + 2),
      danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
        r.id === targetTrack.id
          ? { ...r, danh_sach_su_kien: [...r.danh_sach_su_kien, pasted] }
          : r
      ),
    }));
    setRanhDangChonId(targetTrack.id);
    setSuKienDangChonId(newId);
    hienThongBao(`Đã dán clip vào "${targetTrack.ten_ranh}" tại ${dinhDangThoiGian(mocGiay)}`);
  }, [ranhDangChonId, snapBat, capNhatDuAn, hienThongBao]);

  // Phím tắt toàn cục: Space, S (cắt), Del (xóa), Ctrl+Z/Y, Ctrl+D (nhân đôi), Ctrl+C/V (sao chép/dán), +/- (zoom)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;

      const isDesktop = window.innerWidth >= 1024;
      const inPianoRoll = isDesktop ? centerTab === 'phim_nhac' : mobileTab === 'phim_nhac';
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();

      if (e.code === 'Space') {
        e.preventDefault();
        togglePhat();
      } else if (mod && k === 's') {
        e.preventDefault();
        if (e.shiftKey) moTrungTamDuAn('dong_goi');
        else void luuNhanhDuAn();
      } else if (mod && k === 'o') {
        e.preventDefault();
        moTrungTamDuAn('gan_day');
      } else if (mod && k === 'n') {
        e.preventDefault();
        moTrungTamDuAn('tao_moi');
      } else if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) lamLai();
        else hoanTac();
      } else if (mod && k === 'y') {
        e.preventDefault();
        lamLai();
      } else if (mod && k === 'd') {
        if (suKienDangChonId) {
          e.preventDefault();
          const ownerTrack = duAn.danh_sach_ranh.find((r) =>
            r.danh_sach_su_kien.some((s) => s.id === suKienDangChonId)
          );
          if (ownerTrack) nhanDoiSuKien(ownerTrack.id, suKienDangChonId);
        }
      } else if (mod && k === 'c') {
        if (!window.getSelection()?.toString() && suKienDangChonId) {
          e.preventDefault();
          saoChepClipDangChon();
        }
      } else if (mod && k === 'v') {
        if (copiedClipRef.current) {
          e.preventDefault();
          danClipTaiKimPhat();
        }
      } else if (!mod && (e.key === '+' || e.key === '=')) {
        if (inPianoRoll) return;
        e.preventDefault();
        setPxPerSec((p) => Math.min(240, Math.round(p * 1.2)));
      } else if (!mod && e.key === '-') {
        if (inPianoRoll) return;
        e.preventDefault();
        setPxPerSec((p) => Math.max(24, Math.round(p / 1.2)));
      } else if (!mod && k === 's') {
        if (inPianoRoll) return;
        if (suKienDangChonId) {
          e.preventDefault();
          const ownerTrack = duAn.danh_sach_ranh.find((r) =>
            r.danh_sach_su_kien.some((s) => s.id === suKienDangChonId)
          );
          if (ownerTrack) xuLyCatSuKien(ownerTrack.id, suKienDangChonId);
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (inPianoRoll) return;
        if (suKienDangChonId) {
          e.preventDefault();
          const ownerTrack = duAn.danh_sach_ranh.find((r) =>
            r.danh_sach_su_kien.some((s) => s.id === suKienDangChonId)
          );
          if (ownerTrack) xoaSuKien(ownerTrack.id, suKienDangChonId);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    togglePhat,
    luuNhanhDuAn,
    moTrungTamDuAn,
    hoanTac,
    lamLai,
    suKienDangChonId,
    duAn.danh_sach_ranh,
    xoaSuKien,
    xuLyCatSuKien,
    nhanDoiSuKien,
    saoChepClipDangChon,
    danClipTaiKimPhat,
    centerTab,
    mobileTab,
  ]);

  const menuGroups: TopMenuGroup[] = useMemo(
    () => [
      {
        id: 'tep',
        label: 'Tệp',
        items: [
          {
            label: 'Tạo dự án mới (Mẫu)...',
            shortcut: 'Ctrl+N',
            onClick: () => moTrungTamDuAn('tao_moi'),
          },
          {
            label: 'Mở dự án / Gần đây...',
            shortcut: 'Ctrl+O',
            onClick: () => moTrungTamDuAn('gan_day'),
          },
          {
            label: 'Lưu nhanh dự án',
            shortcut: 'Ctrl+S',
            onClick: () => void luuNhanhDuAn(),
          },
          {
            label: 'Lưu bản sao / Đóng gói .thanham...',
            shortcut: 'Ctrl+Shift+S',
            onClick: () => moTrungTamDuAn('dong_goi'),
          },
          {
            label: 'Thư mục tự lưu định kỳ (Chống cúp điện)...',
            onClick: () => moTrungTamDuAn('dong_bo_thu_muc'),
          },
          {
            label: 'Mở tệp nhanh (.thanham / .json)...',
            separatorBefore: true,
            onClick: () => projectJsonInputRef.current?.click(),
          },
          {
            label: 'Nạp bản mẫu: Cháu Lên Ba (Full)',
            onClick: () =>
              coHoiNeuChuaLuu(() => {
                const mau = taoDuAnMau();
                apDungDuAnMoi(mau, {
                  msg: 'Đã nạp bản mẫu đầy đủ: Cháu Lên Ba (104 BPM)',
                });
              }),
          },
          {
            label: 'Nhập tệp MIDI chuẩn (.mid)...',
            separatorBefore: true,
            onClick: () => midiFileInputRef.current?.click(),
          },
          {
            label: 'Nhập bản nhạc MusicXML (.musicxml / .mxl)...',
            onClick: () => musicXmlFileInputRef.current?.click(),
          },
          {
            label: 'Nhập từ ảnh có mã QR (.png / .jpg)...',
            onClick: () => qrImageInputRef.current?.click(),
          },
          {
            label: 'Xuất MIDI đa rãnh (.mid)',
            onClick: xuLyXuatDuAnMidi,
          },
          {
            label: 'Nhập Kịch Bản JSON (CIT Voice)...',
            separatorBefore: true,
            onClick: () => setMoImportModal(true),
          },
          {
            label: 'Xuất Master (WAV / MP3 / Stems .zip)...',
            onClick: () => setMoExportModal(true),
          },
          {
            label: 'Kho Gói Mở Rộng OPFS & .zip',
            separatorBefore: true,
            onClick: () => setMoKhoMoRong(true),
          },
        ],
      },
      {
        id: 'chinh_sua',
        label: 'Chỉnh sửa',
        items: [
          {
            label: 'Hoàn tác',
            shortcut: 'Ctrl+Z',
            disabled: quaKhu.length === 0,
            onClick: hoanTac,
          },
          {
            label: 'Làm lại',
            shortcut: 'Ctrl+Y',
            disabled: tuongLai.length === 0,
            onClick: lamLai,
          },
          {
            label: 'Cắt clip đang chọn tại kim phát',
            shortcut: 'S',
            separatorBefore: true,
            disabled: !suKienDangChonId,
            onClick: () => {
              if (!suKienDangChonId) return;
              const owner = duAn.danh_sach_ranh.find((r) =>
                r.danh_sach_su_kien.some((s) => s.id === suKienDangChonId)
              );
              if (owner) xuLyCatSuKien(owner.id, suKienDangChonId);
            },
          },
          {
            label: 'Sao chép clip đang chọn',
            shortcut: 'Ctrl+C',
            disabled: !suKienDangChonId,
            onClick: saoChepClipDangChon,
          },
          {
            label: 'Dán clip tại kim phát',
            shortcut: 'Ctrl+V',
            disabled: !daSaoChepClip,
            onClick: danClipTaiKimPhat,
          },
          {
            label: 'Nhân đôi clip đang chọn',
            shortcut: 'Ctrl+D',
            disabled: !suKienDangChonId,
            onClick: () => {
              if (!suKienDangChonId) return;
              const owner = duAn.danh_sach_ranh.find((r) =>
                r.danh_sach_su_kien.some((s) => s.id === suKienDangChonId)
              );
              if (owner) nhanDoiSuKien(owner.id, suKienDangChonId);
            },
          },
          {
            label: 'Xóa clip đang chọn',
            shortcut: 'Del',
            danger: true,
            disabled: !suKienDangChonId,
            onClick: () => {
              if (!suKienDangChonId) return;
              const owner = duAn.danh_sach_ranh.find((r) =>
                r.danh_sach_su_kien.some((s) => s.id === suKienDangChonId)
              );
              if (owner) xoaSuKien(owner.id, suKienDangChonId);
            },
          },
        ],
      },
      {
        id: 'ranh',
        label: 'Rãnh',
        items: [
          {
            label: 'Thêm Rãnh Linh Hoạt (Audio / MIDI)',
            onClick: () => themRanhMoi('linh_hoat'),
          },
          {
            label: 'Thêm Rãnh Nhóm (Bus)',
            onClick: () => themRanhMoi('nhom'),
          },
          {
            label: 'Nhân đôi rãnh đang chọn',
            separatorBefore: true,
            onClick: () => nhanDoiRanh(ranhDangChon.id),
          },
          {
            label: 'Xóa rãnh đang chọn',
            danger: true,
            disabled: duAn.danh_sach_ranh.length <= 1,
            onClick: () => xoaRanh(ranhDangChon.id),
          },
        ],
      },
      {
        id: 'hien_thi',
        label: 'Hiển thị',
        items: [
          {
            label: 'Phóng to Dòng thời gian',
            shortcut: 'Ctrl+Cuộn',
            onClick: () => setPxPerSec((z) => Math.min(220, z + 18)),
          },
          {
            label: 'Thu nhỏ Dòng thời gian',
            onClick: () => setPxPerSec((z) => Math.max(24, z - 18)),
          },
          {
            label: 'Bám lưới theo nhịp (Snap Grid)',
            checked: snapBat,
            separatorBefore: true,
            onClick: () => setSnapBat((s) => !s),
          },
          {
            label: 'Hiện Bàn Trộn & DSP',
            checked: !mixerThuGon,
            onClick: () => setMixerThuGon((v) => !v),
          },
          {
            label: 'Tối ưu phần cứng PC (CPU / RAM / Worker)...',
            separatorBefore: true,
            onClick: () => setMoHieuNangPC(true),
          },
          {
            label: 'Mở Cẩm Nang Hướng Dẫn',
            onClick: () => setMoHuongDan(true),
          },
        ],
      },
    ],
    [
      duAn,
      quaKhu.length,
      tuongLai.length,
      suKienDangChonId,
      ranhDangChon.id,
      snapBat,
      mixerThuGon,
      hoanTac,
      lamLai,
      moTrungTamDuAn,
      luuNhanhDuAn,
      coHoiNeuChuaLuu,
      apDungDuAnMoi,
      xuLyXuatDuAnMidi,
      themRanhMoi,
      nhanDoiRanh,
      xoaRanh,
      nhanDoiSuKien,
      xoaSuKien,
      xuLyCatSuKien,
      saoChepClipDangChon,
      danClipTaiKimPhat,
      daSaoChepClip,
      hienThongBao,
    ]
  );

  return (
    <div
      className="h-screen w-screen flex flex-col bg-[#0C0E12] text-[#ECEFF4] overflow-hidden sheet-print-host relative"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          if (!isDraggingProjectFile) setIsDraggingProjectFile(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingProjectFile(false);
      }}
      onDrop={(e) => {
        const droppedFiles = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
        setIsDraggingProjectFile(false);
        if (!droppedFiles.length) return;

        // Ưu tiên gom nhiều ảnh có mã QR để tự ghép đa trang & bỏ ảnh ngay tránh phình bộ nhớ
        const imageFiles = droppedFiles.filter((f) => {
          const lower = f.name.toLowerCase();
          return (
            f.type.startsWith('image/') ||
            lower.endsWith('.png') ||
            lower.endsWith('.jpg') ||
            lower.endsWith('.jpeg') ||
            lower.endsWith('.webp')
          );
        });
        if (imageFiles.length > 0 && imageFiles.length === droppedFiles.length) {
          e.preventDefault();
          void xuLyNhapQrImages(imageFiles);
          return;
        }

        const file = droppedFiles[0];
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.thanham') || lower.endsWith('.json')) {
          e.preventDefault();
          coHoiNeuChuaLuu(() => void xuLyMoTepDuAn(file));
        } else if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
          e.preventDefault();
          void xuLyNhapMidiFile(file);
        } else if (
          lower.endsWith('.musicxml') ||
          lower.endsWith('.mxl') ||
          lower.endsWith('.xml')
        ) {
          e.preventDefault();
          void xuLyNhapMusicXmlFile(file);
        }
      }}
    >
      <input
        ref={projectJsonInputRef}
        type="file"
        accept=".thanham,.zip,.json,application/json,application/zip"
        onChange={moDuAnTuTepJson}
        className="hidden"
      />
      <input
        ref={midiFileInputRef}
        type="file"
        accept=".mid,.midi"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void xuLyNhapMidiFile(f);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={musicXmlFileInputRef}
        type="file"
        accept=".musicxml,.mxl,.xml,application/xml,text/xml"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void xuLyNhapMusicXmlFile(f);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={qrImageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length) void xuLyNhapQrImages(files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {isDraggingProjectFile && (
        <div className="print-hidden pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/65 border-4 border-dashed border-[#FFCD00] backdrop-blur-xs">
          <div className="rounded-xl bg-[#161A23] border border-[#FFCD00]/60 px-6 py-4 text-center shadow-2xl">
            <p className="text-sm font-bold text-[#FFCD00]">Thả tệp để mở ngay</p>
            <p className="text-xs text-slate-300 mt-1">
              Hỗ trợ dự án .thanham, .json, MIDI .mid, MusicXML hoặc 1–nhiều ảnh bản nhạc có mã QR
            </p>
          </div>
        </div>
      )}

      {/* THANH ĐIỀU KHIỂN TRÊN CÙNG (PC Studio Bar + Compact Mobile Bar) */}
      <header className="print-hidden h-12 lg:h-13 shrink-0 border-b border-[#232834] bg-[#12151C] px-2.5 lg:px-3 flex items-center justify-between gap-2 min-w-0">
        {/* Khu vực 1: Thương hiệu & Tên dự án co giãn linh hoạt */}
        <div className="flex items-center gap-2 min-w-0 flex-1 max-w-[360px]">
          <div className="flex items-center gap-2 shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/B__bi_u_t__ng_Thanh__m_Vi_t_r_c_r__e2c119d0.png`}
              alt="Thanh Âm Việt"
              className="w-7 h-7 lg:w-8 lg:h-8 rounded-lg object-cover shrink-0"
            />
            <span className="font-display text-sm font-bold tracking-tight text-[#FFCD00] whitespace-nowrap">
              Thanh Âm Việt
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-1 flex-1 min-w-0">
            {isDirty && (
              <span
                title="Có thay đổi chưa lưu"
                className="w-2 h-2 rounded-full bg-[#FFCD00] shrink-0"
              />
            )}
            <input
              type="text"
              value={duAn.ten_du_an}
              onChange={(e) =>
                capNhatDuAn((prev) => ({ ...prev, ten_du_an: e.target.value }), false)
              }
              aria-label="Tên dự án"
              title={duAn.ten_du_an}
              className="flex-1 min-w-0 bg-transparent border border-transparent hover:border-[#2A3140] focus:border-[#FFCD00]/60 focus:bg-[#0C0E12] rounded px-2 py-1 text-xs font-medium text-slate-200 truncate focus:outline-none"
            />
          </div>
        </div>

        {/* Khu vực 2: Bộ Điều Khiển Transport (Phát / Dừng / Lặp / Ghi / Timecode / BPM) */}
        <div className="flex items-center gap-1.5 lg:gap-2">
          <div className="flex items-center gap-1 bg-[#0C0E12] p-1 rounded-lg border border-[#232834]">
            <button
              onClick={togglePhat}
              title="Phát / Tạm dừng (Phím Space)"
              className={`min-w-[36px] min-h-[34px] px-2.5 rounded-md flex items-center justify-center gap-1.5 text-xs font-semibold border transition-colors ${
                dangPhat
                  ? 'bg-[#B91C1C] text-[#FFCD00] border-[#FFCD00]/55'
                  : 'bg-[#1B1618] text-[#FFCD00] border-[#B91C1C]/45 hover:bg-[#B91C1C] hover:text-[#FFCD00]'
              }`}
            >
              {dangPhat ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span className="hidden xl:inline">{dangPhat ? 'Tạm dừng' : 'Phát'}</span>
            </button>

            <button
              onClick={dungPhatHoanToan}
              title="Dừng hẳn & về đầu dòng thời gian"
              className="min-w-[34px] min-h-[34px] rounded-md bg-[#1A1F2B] text-slate-300 hover:text-white flex items-center justify-center"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>

            <button
              onClick={() => setLapLai((v) => !v)}
              title="Bật/Tắt lặp lại đoạn dự án"
              className={`min-w-[34px] min-h-[34px] rounded-md flex items-center justify-center transition-colors ${
                lapLai
                  ? 'bg-[#4B5E3B]/35 text-[#B9D1A5] border border-[#6E8758]/70'
                  : 'bg-[#1A1F2B] text-slate-400 hover:text-[#B9D1A5]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => void batDungThuAm(ranhDangChon.id)}
              title="Thu âm trực tiếp từ Micro"
              className={`min-w-[34px] min-h-[34px] rounded-md flex items-center justify-center transition-colors ${
                dangThuAm ? 'bg-[#DA251D] text-white' : 'bg-[#1A1F2B] text-[#EF4444] hover:bg-[#DA251D]/20'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Đồng hồ Timecode & BPM */}
          <div className="hidden md:flex items-center gap-2 bg-[#0C0E12] border border-[#232834] rounded-lg px-2.5 py-1.5">
            <span
              ref={timecodeSpanRef}
              className="font-mono-tabular text-xs font-semibold text-[#FFCD00] w-16"
            >
              00:00.00
            </span>
            <span className="text-slate-600">·</span>
            <label className="flex items-center gap-1 text-xs text-slate-300">
              <input
                type="number"
                min={40}
                max={220}
                value={duAn.nhip_bpm}
                onChange={(e) =>
                  capNhatDuAn((prev) => ({
                    ...prev,
                    nhip_bpm: Math.max(40, Math.min(220, parseInt(e.target.value, 10) || 100)),
                  }))
                }
                className="w-11 bg-transparent font-mono-tabular font-semibold text-slate-100 text-right focus:outline-none"
              />
              <span className="text-[11px] text-slate-400">BPM</span>
            </label>
            <select
              value={duAn.nhip_phach}
              onChange={(e) =>
                capNhatDuAn((prev) => ({
                  ...prev,
                  nhip_phach: e.target.value as '4/4' | '3/4' | '6/8',
                }))
              }
              className="bg-[#161A23] border border-[#252A36] rounded px-1.5 py-0.5 text-[11px] font-mono-tabular text-slate-200"
            >
              <option value="4/4">4/4</option>
              <option value="3/4">3/4</option>
              <option value="6/8">6/8</option>
            </select>
          </div>

          {/* Hoàn tác / Làm lại */}
          <div className="hidden lg:flex items-center gap-1">
            <button
              onClick={hoanTac}
              disabled={quaKhu.length === 0}
              title="Hoàn tác (Ctrl+Z)"
              className="p-2 rounded-md border border-[#252A36] bg-[#161A23] text-slate-300 hover:text-white disabled:opacity-35"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={lamLai}
              disabled={tuongLai.length === 0}
              title="Làm lại (Ctrl+Y)"
              className="p-2 rounded-md border border-[#252A36] bg-[#161A23] text-slate-300 hover:text-white disabled:opacity-35"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Khu vực 3: Tài nguyên thực, Pipeline Nhập/Xuất & PWA */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          <OfflineBanner />

          <button
            onClick={() => setMoHieuNangPC(true)}
            title="Tối ưu phần cứng PC: CPU đa luồng Worker, RAM đệm & độ trễ AudioWorklet"
            className="hidden xl:flex items-center gap-1.5 text-[11px] font-mono-tabular text-slate-400 hover:text-slate-100 px-1.5 py-1 rounded hover:bg-[#191E2A] transition-colors"
          >
            <HardDrive className="w-3.5 h-3.5 text-[#8BA872]" />
            <span>
              {thongTinLuuTru.opfsHoTro ? 'OPFS' : 'IDB'} {thongTinLuuTru.suDungMB} MB
            </span>
            <span>·</span>
            <Cpu className="w-3.5 h-3.5 text-[#FFCD00]" />
            <span>
              {cpuCores}T · RAM {ramStats.suDungMB}/{ramStats.gioiHanMB} MB
            </span>
            {doTreAudioMs > 0 && (
              <>
                <span>·</span>
                <span className={workletSanSang ? 'text-[#9FC084]' : 'text-slate-300'}>
                  {workletSanSang ? 'Worklet' : 'WebAudio'} {doTreAudioMs}ms
                </span>
              </>
            )}
          </button>

          <button
            onClick={() => moTrungTamDuAn('dong_bo_thu_muc')}
            title="Quản lý dự án & tự lưu định kỳ ra thư mục thật (chống mất dữ liệu khi cúp điện)"
            className={`hidden lg:flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              diskConfig.permission === 'granted' && diskConfig.enabled
                ? 'border-[#6E8758] bg-[#4B5E3B]/30 text-[#D4E8C4] hover:bg-[#4B5E3B]/45'
                : diskConfig.permission === 'prompt'
                  ? 'border-[#FFCD00]/65 bg-[#312312] text-[#FFCD00] hover:bg-[#402E17]'
                  : 'border-[#2B3140] bg-[#161A23] text-slate-200 hover:border-[#FFCD00]/60'
            }`}
          >
            {diskConfig.permission === 'granted' && diskConfig.enabled ? (
              <FolderSync className="w-3.5 h-3.5 text-[#9FC084]" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 text-[#FFCD00]" />
            )}
            <span>
              {diskConfig.permission === 'prompt' ? 'Cấp quyền lưu' : 'Dự án'}
            </span>
          </button>

          <button
            onClick={() => void luuNhanhDuAn()}
            title="Lưu nhanh dự án (Ctrl+S)"
            className="hidden xl:flex items-center gap-1 rounded-md border border-[#2B3140] bg-[#161A23] px-2 py-1.5 text-xs font-medium text-slate-200 hover:border-[#8BA872] hover:text-[#C5DBB2] transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5 text-[#8BA872]" />
            <span>Lưu</span>
          </button>

          <button
            onClick={() => setMoKhoMoRong(true)}
            title="Quản lý Gói Mở Rộng, Thư mục cá nhân & Đóng gói .thanham"
            className="hidden lg:flex items-center gap-1.5 rounded-md border border-[#5F744B]/60 bg-[#4B5E3B]/20 px-2.5 py-1.5 text-xs font-medium text-[#C5DBB2] hover:border-[#8BA872] hover:bg-[#4B5E3B]/35 transition-colors whitespace-nowrap"
          >
            <PackagePlus className="w-3.5 h-3.5 text-[#9FC084]" />
            <span>Kho Mở Rộng</span>
          </button>

          <button
            onClick={() => setMoHuongDan(true)}
            title="Hướng dẫn sử dụng & Từ điển âm thanh cho người mới"
            className="hidden lg:flex items-center gap-1.5 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60 hover:text-[#FFCD00] transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#FFCD00]" />
            <span>Hướng dẫn</span>
          </button>

          <button
            onClick={() => setMoImportModal(true)}
            className="hidden lg:flex items-center gap-1.5 rounded-md border border-[#2B3140] bg-[#161A23] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#DA251D]/60 hover:text-red-200 transition-colors whitespace-nowrap"
          >
            <FileInput className="w-3.5 h-3.5 text-[#EF4444]" />
            <span>Nhập Kịch Bản</span>
          </button>

          <button
            onClick={() => setMoExportModal(true)}
            className="min-h-[38px] lg:min-h-0 flex items-center gap-1.5 rounded-md bg-[#FFCD00] px-2.5 lg:px-3 py-1.5 text-xs font-bold text-[#1C0F0D] hover:bg-[#FFD933] transition-colors whitespace-nowrap"
          >
            <FileOutput className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Xuất WAV</span>
            <span className="sm:hidden">Xuất</span>
          </button>

          <button
            onClick={() => setMoMenuMobile(true)}
            aria-label="Mở bảng công cụ điện thoại"
            className="lg:hidden min-w-[40px] min-h-[38px] rounded-md border border-[#2B3140] bg-[#161A23] text-slate-200 flex items-center justify-center"
          >
            <Menu className="w-4 h-4" />
          </button>

          <div className="hidden lg:block">
            <PWAInstallButton />
          </div>
        </div>
      </header>

      {/* Thanh Menu Gọn (Tệp / Chỉnh sửa / Rãnh / Hiển thị) */}
      <div className="print-hidden">
        <TopMenuBar groups={menuGroups} autoSaveText={lanLuuCuoi} />
      </div>

      {/* Banner khôi phục bản nháp sau sự cố / cúp điện */}
      {recoveryDraft && (
        <RecoveryBanner
          draft={recoveryDraft}
          onRestore={() => {
            const draftProj = recoveryDraft.du_an;
            setRecoveryDraft(null);
            apDungDuAnMoi(draftProj, {
              msg: `Đã khôi phục bản nháp "${draftProj.ten_du_an}".`,
            });
          }}
          onDismiss={() => {
            void clearAutosaveDraft(recoveryDraft.project_id);
            setRecoveryDraft(null);
          }}
        />
      )}

      {/* Thanh cảnh báo nếu có tệp âm thanh bị thiếu */}
      {missingAssets.length > 0 && !moMissingModal && (
        <div className="print-hidden flex items-center justify-between gap-2 px-3 py-1.5 bg-[#2A1D12] border-b border-[#FFCD00]/40 text-xs">
          <span className="text-[#FFCD00] truncate">
            Thiếu {missingAssets.length} tệp âm thanh gốc trong kho OPFS cục bộ.
          </span>
          <button
            type="button"
            onClick={() => setMoMissingModal(true)}
            className="rounded px-2 py-0.5 bg-[#FFCD00] text-[#1C0F0D] font-bold hover:bg-[#FFD933] shrink-0"
          >
            Xem &amp; tìm lại
          </button>
        </div>
      )}

      {/* Thông báo thao tác nổi gọn nhẹ */}
      {thongBaoNhanh && (
        <div className="print-hidden fixed top-20 right-4 z-50 rounded-lg border border-[#FFCD00]/55 bg-[#1C1214]/95 px-3.5 py-2 text-xs font-medium text-[#FFCD00] shadow-lg backdrop-blur-xs">
          {thongBaoNhanh}
        </div>
      )}

      {/* BỐ CỤC PC (CHẾ ĐỘ PHÒNG THU 4 VÙNG KÉO THẢ LINH HOẠT) */}
      <div className="hidden lg:flex flex-1 flex-col overflow-hidden sheet-print-host">
        <div className="flex-1 flex overflow-hidden sheet-print-host">
          {/* Vùng trái: Kho Âm & Bộ Tổng Hợp (có thể thu gọn/mở rộng linh hoạt) */}
          {desktopKhoAmMo && (
            <>
              <div style={{ width: sidebarWidth }} className="print-hidden shrink-0 h-full overflow-hidden">
                <SoundLibraryPanel
                  danhMuc={danhMuc}
                  synth={ranhDangChon.bo_tong_hop}
                  tenRanhDangChon={ranhDangChon.ten_ranh}
                  onDongDrawer={() => setDesktopKhoAmMo(false)}
                  onChenMauVaoRanh={(item) => void chenMauVaoRanh(ranhDangChon.id, item)}
                  onXepLopMau={xepLopVaoSuKien}
                  onTaiTepAmThanh={taiTepAmThanh}
                  onMoQuanLyGoi={() => setMoKhoMoRong(true)}
                  onDongBoDanhMuc={dongBoDanhMuc}
                  onThongBao={hienThongBao}
                  onCapNhatSynth={(synth) =>
                    capNhatDuAn((prev) => ({
                      ...prev,
                      danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                        r.id === ranhDangChon.id ? { ...r, bo_tong_hop: synth } : r
                      ),
                    }))
                  }
                />
              </div>

              {/* Thanh kéo thay đổi độ rộng Sidebar */}
              <div
                onPointerDown={batDauKeoSidebar}
                title="Kéo để thay đổi chiều rộng Kho Âm"
                className="print-hidden w-1 bg-[#1B202B] hover:bg-[#FFCD00]/70 cursor-col-resize transition-colors shrink-0"
              />
            </>
          )}

          {/* Vùng trung tâm: Dòng thời gian / Khung Phím Nhạc / Lưới Gõ Nhịp */}
          <div className="flex-1 flex flex-col overflow-hidden min-w-0 sheet-print-host">
            <div className="print-hidden flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-[#232834] bg-[#12151C] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setDesktopKhoAmMo((v) => !v)}
                  title={desktopKhoAmMo ? 'Ẩn Kho Âm để mở rộng khung soạn thảo' : 'Mở Kho Âm bên cạnh'}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    desktopKhoAmMo
                      ? 'border-[#5F744B]/70 bg-[#4B5E3B]/25 text-[#C5DBB2] hover:border-[#FFCD00]/60'
                      : 'border-[#FFCD00]/60 bg-[#252116] text-[#FFCD00]'
                  }`}
                >
                  {desktopKhoAmMo ? (
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelLeftOpen className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden xl:inline">Kho Âm</span>
                </button>

                <div className="flex items-center gap-1 bg-[#0C0E12] p-0.5 rounded-md border border-[#232834]">
                  {(
                    [
                      { id: 'dong_thoi_gian', label: 'Dòng Thời Gian', icon: AudioWaveform },
                      { id: 'phim_nhac', label: 'Khung Phím Nhạc', icon: Keyboard },
                      { id: 'luoi_nhip', label: 'Lưới Gõ Nhịp', icon: Grid3X3 },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setCenterTab(t.id)}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                          centerTab === t.id
                            ? 'bg-[#B91C1C]/35 text-[#FFCD00] border border-[#DA251D]/55'
                            : 'text-slate-400 hover:text-[#FFCD00] border border-transparent'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Thanh ghim: Rãnh đích & vị trí chèn (snap nhịp) */}
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex items-center gap-1.5 rounded-md border border-[#252A36] bg-[#0C0E12] px-2 py-1 text-[11px] min-w-0">
                  <span className="text-slate-400 shrink-0">Rãnh đích:</span>
                  <select
                    value={ranhDangChon.id}
                    onChange={(e) => setRanhDangChonId(e.target.value)}
                    title="Chọn rãnh đích khi chèn mẫu âm / MIDI / Pattern"
                    className="bg-transparent font-semibold text-[#FFCD00] max-w-[170px] truncate focus:outline-none cursor-pointer"
                  >
                    {duAn.danh_sach_ranh
                      .filter((r) => r.loai_ranh === 'linh_hoat')
                      .map((r) => (
                        <option key={r.id} value={r.id} className="bg-[#14171F] text-slate-100">
                          {r.ten_ranh}
                        </option>
                      ))}
                  </select>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400 shrink-0">Chèn tại</span>
                  <span
                    ref={viTriChenTextRef}
                    className="font-mono-tabular font-semibold text-[#9FC084] w-[58px]"
                  >
                    00:00.00
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSnapBat((s) => !s)}
                  title="Bật/Tắt bám lưới theo nhịp (Snap Grid)"
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    snapBat
                      ? 'border-[#6E8758] bg-[#4B5E3B]/35 text-[#C5DBB2]'
                      : 'border-[#252A36] bg-[#14171F] text-slate-400 hover:text-white'
                  }`}
                >
                  <Magnet className="w-3 h-3" />
                  <span>Snap {snapBat ? 'Bật' : 'Tắt'}</span>
                </button>

                <span className="hidden 2xl:inline text-[11px] text-slate-400 whitespace-nowrap">
                  <strong className="font-mono-tabular text-slate-200">{duAn.do_dai_giay}s</strong>
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-hidden sheet-print-host">
              {centerTab === 'dong_thoi_gian' && (
                <TimelineCanvas
                  duAn={duAn}
                  ranhDangChonId={ranhDangChon.id}
                  suKienDangChonId={suKienDangChonId}
                  dangThuAm={dangThuAm}
                  pxPerSec={pxPerSec}
                  snapBat={snapBat}
                  coDuLieuTuDongSaoChep={!!diemTuDongSaoChep?.length}
                  onSetPxPerSec={setPxPerSec}
                  onToggleSnap={() => setSnapBat((s) => !s)}
                  onChonRanh={setRanhDangChonId}
                  onChonSuKien={(rId, sId) => {
                    setRanhDangChonId(rId);
                    setSuKienDangChonId(sId);
                  }}
                  onTuaThoiGian={(sec) => {
                    transportClock.capNhat(sec);
                    if (dangPhat) void batDauPhat(sec);
                  }}
                  onDiChuyenSuKien={(rId, sId, mocMoi) => {
                    capNhatDuAn(
                      (prev) => ({
                        ...prev,
                        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                          r.id === rId
                            ? {
                                ...r,
                                danh_sach_su_kien: r.danh_sach_su_kien.map((sk) =>
                                  sk.id === sId ? { ...sk, moc_thoi_gian: mocMoi } : sk
                                ),
                              }
                            : r
                        ),
                      }),
                      false
                    );
                  }}
                  onCapNhatSuKien={(rId, sId, patch, luuLichSu = true) => {
                    capNhatDuAn(
                      (prev) => ({
                        ...prev,
                        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                          r.id === rId
                            ? {
                                ...r,
                                danh_sach_su_kien: r.danh_sach_su_kien.map((sk) =>
                                  sk.id === sId ? { ...sk, ...patch } : sk
                                ),
                              }
                            : r
                        ),
                      }),
                      luuLichSu
                    );
                  }}
                  onCatSuKienTaiKimPhat={xuLyCatSuKien}
                  onNhanDoiSuKien={nhanDoiSuKien}
                  onTachLopThanhRanh={tachLopThanhRanh}
                  onXoaSuKien={xoaSuKien}
                  onCanChinhTransient={xuLyCanChinhTransient}
                  onMoTrinhBienTapClip={moTrinhBienTapClip}
                  onTaoClipMidiTrong={taoClipMidiTrong}
                  onTaoClipPattern={taoClipPattern}
                  onDongBangRanh={(id) => void xuLyDongBangRanh(id)}
                  onGoDongBangRanh={xuLyGoDongBangRanh}
                  onGhepTakeRanh={xuLyGhepTakeRanh}
                  onSaoChepTuDong={xuLySaoChepTuDong}
                  onDanTuDong={xuLyDanTuDong}
                  onThemRanhMoi={themRanhMoi}
                  onDoiTenRanh={doiTenRanh}
                  onNhanDoiRanh={nhanDoiRanh}
                  onDoiMauRanh={doiMauRanh}
                  onGanBusRanh={ganBusRanh}
                  onXoaRanh={xoaRanh}
                  onToggleRanhProp={(rId, prop) => {
                    capNhatDuAn((prev) => ({
                      ...prev,
                      danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                        r.id === rId ? { ...r, [prop]: !r[prop] } : r
                      ),
                    }));
                    if (dangPhat) audioEngine.capNhatRanhTrucTiep(duAnRef.current, rId);
                  }}
                  onChonThongSoTuDong={(rId, param: LoaiThongSoTuDong | null) => {
                    capNhatDuAn(
                      (prev) => ({
                        ...prev,
                        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                          r.id === rId ? { ...r, thong_so_tu_dong_hien_thi: param } : r
                        ),
                      }),
                      false
                    );
                  }}
                  onCapNhatDiemTuDong={(rId, param, points: DiemTuDong[], luuLichSu = true) => {
                    capNhatDuAn(
                      (prev) => ({
                        ...prev,
                        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                          r.id === rId
                            ? {
                                ...r,
                                duong_cong_tu_dong: {
                                  ...r.duong_cong_tu_dong,
                                  [param]: points,
                                },
                              }
                            : r
                        ),
                      }),
                      luuLichSu
                    );
                  }}
                  onChupAnhLichSu={chupAnhLichSu}
                  onThaMauVaoTimeline={(rId, item, moc) => void chenMauVaoRanh(rId, item, moc)}
                  onThaMauDaLuuVaoTimeline={(rId, mau, moc) => duaMauDaLuuVaoTimeline(mau, rId, moc)}
                  onBatDungThuAm={batDungThuAm}
                  onOpenContextMenu={setContextMenu}
                />
              )}

              {centerTab === 'phim_nhac' && (
                <PianoRollCanvas
                  suKien={suKienDangChon}
                  synth={ranhDangChon.bo_tong_hop}
                  thangAm={duAn.thang_am_khoa}
                  khoaThangAm={duAn.khoa_thang_am_bat}
                  thietBiMidi={thietBiMidi}
                  bpm={duAn.nhip_bpm}
                  tenDuAn={duAn.ten_du_an}
                  nhipPhach={duAn.nhip_phach}
                  mauDaLuu={duAn.mau_da_luu}
                  onCapNhatSynth={(synth, tenNhacCu) => {
                    capNhatDuAn((prev) => ({
                      ...prev,
                      danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                        r.id === ranhDangChon.id ? { ...r, bo_tong_hop: synth } : r
                      ),
                    }));
                    if (tenNhacCu) {
                      hienThongBao(`Đã đổi nhạc cụ rãnh "${ranhDangChon.ten_ranh}" sang ${tenNhacCu}`);
                    }
                  }}
                  onThayDoiThangAm={(t) =>
                    capNhatDuAn((prev) => ({ ...prev, thang_am_khoa: t }))
                  }
                  onToggleKhoaThangAm={() =>
                    capNhatDuAn((prev) => ({
                      ...prev,
                      khoa_thang_am_bat: !prev.khoa_thang_am_bat,
                    }))
                  }
                  onCapNhatNotNhac={capNhatNotNhacClip}
                  onTaoClipMidiMoi={() => taoClipMidiTrong(ranhDangChon.id, tinhMocChenHienTai())}
                  onLuuMauMidi={luuMauMidi}
                  onDuaMauVaoTimeline={(mau) => duaMauDaLuuVaoTimeline(mau)}
                  onDuaHienTaiVaoTimeline={(notes, ten) => duaNotMidiHienTaiVaoTimeline(notes, ten)}
                  onXoaMauDaLuu={xoaMauDaLuu}
                  onNhapMidiFile={(f) => void xuLyNhapMidiFile(f)}
                  onNhapMusicXmlFile={(f) => void xuLyNhapMusicXmlFile(f)}
                  onNhapQrImages={(files) => void xuLyNhapQrImages(files)}
                  onXuatClipMidi={xuLyXuatClipMidi}
                />
              )}

              {centerTab === 'luoi_nhip' && (
                <StepSequencer
                  rows={patternClipDangSua?.pattern_rows || duAn.luoi_go_nhip}
                  dangPhat={dangPhat}
                  bpm={duAn.nhip_bpm}
                  swing={patternClipDangSua?.swing_phan_tram ?? duAn.swing_phan_tram ?? 0}
                  tenRanhDangChon={ranhDangChon.ten_ranh}
                  dangSuaPatternClipTen={patternClipDangSua?.ten_su_kien || null}
                  mauDaLuu={duAn.mau_da_luu}
                  onQuayLaiLuoiChinh={() => setDangSuaPatternClipId(null)}
                  onThayDoiSwing={thayDoiSwing}
                  onThayDoiBuoc={(rowId, stepIdx) => {
                    capNhatLuoiNhipMucTieu((rows) =>
                      rows.map((row) =>
                        row.id === rowId
                          ? {
                              ...row,
                              cac_buoc: row.cac_buoc.map((v, i) => (i === stepIdx ? !v : v)),
                            }
                          : row
                      )
                    );
                  }}
                  onThayDoiLucBam={thayDoiLucBamSequencer}
                  onThayDoiSoBuoc={thayDoiSoBuocSequencer}
                  onThayDoiAmLuong={(rowId, vol) => {
                    capNhatLuoiNhipMucTieu((rows) =>
                      rows.map((row) => (row.id === rowId ? { ...row, am_luong: vol } : row))
                    );
                  }}
                  onToggleRowProp={toggleRowPropSequencer}
                  onThemHangMoi={themHangSequencer}
                  onXoaHang={xoaHangSequencer}
                  onNapMauNhip={xuLyNapMauNhip}
                  onLuuPattern={luuPattern}
                  onDuaPatternVaoTimeline={(rows, sw, ten) => duaPatternHienTaiVaoTimeline(rows, sw, ten)}
                  onDuaMauVaoTimeline={(mau) => duaMauDaLuuVaoTimeline(mau)}
                  onXoaMauDaLuu={xoaMauDaLuu}
                />
              )}
            </div>
          </div>
        </div>

        {/* Thanh kéo thay đổi chiều cao Bàn trộn */}
        {!mixerThuGon && (
          <div
            onPointerDown={batDauKeoMixer}
            title="Kéo để thay đổi chiều cao Bàn trộn"
            className="print-hidden h-1 bg-[#1B202B] hover:bg-[#FFCD00]/70 cursor-row-resize transition-colors shrink-0"
          />
        )}

        {/* Vùng đáy: Bàn trộn & Chuỗi Hiệu Ứng DSP */}
        <div style={{ height: mixerThuGon ? 36 : mixerHeight }} className="print-hidden shrink-0 overflow-hidden">
          <MixerFXRack
            ranhList={duAn.danh_sach_ranh}
            ranhDangChon={ranhDangChon}
            dangPhat={dangPhat}
            thuGon={mixerThuGon}
            onToggleThuGon={() => setMixerThuGon((v) => !v)}
            onChonRanh={setRanhDangChonId}
            onCapNhatRanh={(id, patch: Partial<RanhAmThanh>) => {
              capNhatDuAn((prev) => ({
                ...prev,
                danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                  r.id === id ? { ...r, ...patch } : r
                ),
              }));
              if (dangPhat) audioEngine.capNhatRanhTrucTiep(duAnRef.current, id);
            }}
            onCapNhatFX={(id, fx: HieuUngChuoi) => {
              capNhatDuAn((prev) => ({
                ...prev,
                danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                  r.id === id ? { ...r, hieu_ung_chuoi: fx } : r
                ),
              }));
              if (dangPhat) audioEngine.capNhatRanhTrucTiep(duAnRef.current, id);
            }}
            onNhanDoiRanh={nhanDoiRanh}
            onXoaRanh={xoaRanh}
            onDongBangRanh={(id) => void xuLyDongBangRanh(id)}
            onGoDongBangRanh={xuLyGoDongBangRanh}
            onOpenContextMenu={setContextMenu}
          />
        </div>
      </div>

      {/* BỐ CỤC ĐIỆN THOẠI (CHẾ ĐỘ CẢM ỨNG NHANH — THANH GHIM RÃNH ĐÍCH & NGĂN KÉO KHO ÂM) */}
      <div
        className="flex lg:hidden flex-1 flex-col overflow-hidden sheet-print-host"
        onTouchStart={onMobileTouchStart}
        onTouchEnd={onMobileTouchEnd}
      >
        {/* Thanh ghim gọn trên Phone: Rãnh đích, vị trí snap & nút mở ngăn kéo Kho Âm */}
        <div className="print-hidden shrink-0 flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#14171F] border-b border-[#232834] min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <select
              value={ranhDangChon.id}
              onChange={(e) => setRanhDangChonId(e.target.value)}
              aria-label="Rãnh đích"
              className="min-w-0 flex-1 bg-[#0C0E12] border border-[#252A36] rounded-md px-2 py-1 text-[11px] font-semibold text-[#FFCD00] truncate focus:outline-none"
            >
              {duAn.danh_sach_ranh
                .filter((r) => r.loai_ranh === 'linh_hoat')
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    Đích: {r.ten_ranh}
                  </option>
                ))}
            </select>
            <span
              ref={viTriChenMobileRef}
              className="text-[10px] font-mono-tabular text-[#9FC084] shrink-0"
            >
              00:00.00
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSnapBat((s) => !s)}
              title="Bật/tắt snap nhịp"
              className={`min-w-[34px] min-h-[34px] rounded-md border flex items-center justify-center ${
                snapBat
                  ? 'border-[#6E8758] bg-[#4B5E3B]/35 text-[#C5DBB2]'
                  : 'border-[#252A36] bg-[#0C0E12] text-slate-400'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMoDrawerKhoAmMobile(true)}
              className="min-h-[34px] px-2.5 rounded-md border border-[#5F744B]/80 bg-[#4B5E3B]/35 text-[#FFCD00] text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <Library className="w-3.5 h-3.5" />
              <span>Kho Âm</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden sheet-print-host">
          {mobileTab === 'xep_nhip' && (
            <div className="h-full flex flex-col overflow-hidden">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#12161E] border-b border-[#232834] shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileSubMode('luoi_nhip')}
                  className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors ${
                    mobileSubMode === 'luoi_nhip'
                      ? 'bg-[#B91C1C] text-[#FFCD00] border-[#FFCD00]/45'
                      : 'bg-[#0C0E12] text-slate-300 border-[#252A36]'
                  }`}
                >
                  Lưới Gõ Nhịp
                </button>
                <button
                  type="button"
                  onClick={() => setMobileSubMode('kho_am')}
                  className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors ${
                    mobileSubMode === 'kho_am'
                      ? 'bg-[#B91C1C] text-[#FFCD00] border-[#FFCD00]/45'
                      : 'bg-[#0C0E12] text-slate-300 border-[#252A36]'
                  }`}
                >
                  Kho Âm ({danhMuc.length})
                </button>
              </div>

              <div className="flex-1 overflow-hidden">
                {mobileSubMode === 'kho_am' ? (
                  <SoundLibraryPanel
                    danhMuc={danhMuc}
                    synth={ranhDangChon.bo_tong_hop}
                    tenRanhDangChon={ranhDangChon.ten_ranh}
                    cheDoMobile
                    onChenMauVaoRanh={(item) => {
                      void chenMauVaoRanh(ranhDangChon.id, item);
                    }}
                    onXepLopMau={xepLopVaoSuKien}
                    onTaiTepAmThanh={taiTepAmThanh}
                    onMoQuanLyGoi={() => setMoKhoMoRong(true)}
                    onDongBoDanhMuc={dongBoDanhMuc}
                    onThongBao={hienThongBao}
                    onCapNhatSynth={(synth) =>
                      capNhatDuAn((prev) => ({
                        ...prev,
                        danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                          r.id === ranhDangChon.id ? { ...r, bo_tong_hop: synth } : r
                        ),
                      }))
                    }
                  />
                ) : (
                  <StepSequencer
                    rows={patternClipDangSua?.pattern_rows || duAn.luoi_go_nhip}
                    dangPhat={dangPhat}
                    bpm={duAn.nhip_bpm}
                    swing={patternClipDangSua?.swing_phan_tram ?? duAn.swing_phan_tram ?? 0}
                    tenRanhDangChon={ranhDangChon.ten_ranh}
                    dangSuaPatternClipTen={patternClipDangSua?.ten_su_kien || null}
                    mauDaLuu={duAn.mau_da_luu}
                    onQuayLaiLuoiChinh={() => setDangSuaPatternClipId(null)}
                    onThayDoiSwing={thayDoiSwing}
                    onThayDoiBuoc={(rowId, stepIdx) => {
                      capNhatLuoiNhipMucTieu((rows) =>
                        rows.map((row) =>
                          row.id === rowId
                            ? {
                                ...row,
                                cac_buoc: row.cac_buoc.map((v, i) => (i === stepIdx ? !v : v)),
                              }
                            : row
                        )
                      );
                    }}
                    onThayDoiLucBam={thayDoiLucBamSequencer}
                    onThayDoiSoBuoc={thayDoiSoBuocSequencer}
                    onThayDoiAmLuong={(rowId, vol) => {
                      capNhatLuoiNhipMucTieu((rows) =>
                        rows.map((row) => (row.id === rowId ? { ...row, am_luong: vol } : row))
                      );
                    }}
                    onToggleRowProp={toggleRowPropSequencer}
                    onThemHangMoi={themHangSequencer}
                    onXoaHang={xoaHangSequencer}
                    onNapMauNhip={xuLyNapMauNhip}
                    onLuuPattern={luuPattern}
                    onDuaPatternVaoTimeline={(rows, sw, ten) => duaPatternHienTaiVaoTimeline(rows, sw, ten)}
                    onDuaMauVaoTimeline={(mau) => duaMauDaLuuVaoTimeline(mau)}
                    onXoaMauDaLuu={xoaMauDaLuu}
                  />
                )}
              </div>
            </div>
          )}

          {mobileTab === 'phim_nhac' && (
            <PianoRollCanvas
              suKien={suKienDangChon}
              synth={ranhDangChon.bo_tong_hop}
              thangAm={duAn.thang_am_khoa}
              khoaThangAm={duAn.khoa_thang_am_bat}
              thietBiMidi={thietBiMidi}
              bpm={duAn.nhip_bpm}
              tenDuAn={duAn.ten_du_an}
              nhipPhach={duAn.nhip_phach}
              mauDaLuu={duAn.mau_da_luu}
              onCapNhatSynth={(synth, tenNhacCu) => {
                capNhatDuAn((prev) => ({
                  ...prev,
                  danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                    r.id === ranhDangChon.id ? { ...r, bo_tong_hop: synth } : r
                  ),
                }));
                if (tenNhacCu) {
                  hienThongBao(`Đã đổi nhạc cụ rãnh "${ranhDangChon.ten_ranh}" sang ${tenNhacCu}`);
                }
              }}
              onThayDoiThangAm={(t) =>
                capNhatDuAn((prev) => ({ ...prev, thang_am_khoa: t }))
              }
              onToggleKhoaThangAm={() =>
                capNhatDuAn((prev) => ({
                  ...prev,
                  khoa_thang_am_bat: !prev.khoa_thang_am_bat,
                }))
              }
              onCapNhatNotNhac={capNhatNotNhacClip}
              onTaoClipMidiMoi={() => taoClipMidiTrong(ranhDangChon.id, tinhMocChenHienTai())}
              onLuuMauMidi={luuMauMidi}
              onDuaMauVaoTimeline={(mau) => duaMauDaLuuVaoTimeline(mau)}
              onDuaHienTaiVaoTimeline={(notes, ten) => duaNotMidiHienTaiVaoTimeline(notes, ten)}
              onXoaMauDaLuu={xoaMauDaLuu}
              onNhapMidiFile={(f) => void xuLyNhapMidiFile(f)}
              onNhapMusicXmlFile={(f) => void xuLyNhapMusicXmlFile(f)}
              onNhapQrImages={(files) => void xuLyNhapQrImages(files)}
              onXuatClipMidi={xuLyXuatClipMidi}
            />
          )}

          {mobileTab === 'dong_thoi_gian' && (
            <TimelineCanvas
              duAn={duAn}
              ranhDangChonId={ranhDangChon.id}
              suKienDangChonId={suKienDangChonId}
              dangThuAm={dangThuAm}
              pxPerSec={pxPerSec}
              snapBat={snapBat}
              coDuLieuTuDongSaoChep={!!diemTuDongSaoChep?.length}
              onSetPxPerSec={setPxPerSec}
              onToggleSnap={() => setSnapBat((s) => !s)}
              onChonRanh={setRanhDangChonId}
              onChonSuKien={(rId, sId) => {
                setRanhDangChonId(rId);
                setSuKienDangChonId(sId);
              }}
              onTuaThoiGian={(sec) => {
                transportClock.capNhat(sec);
                if (dangPhat) void batDauPhat(sec);
              }}
              onDiChuyenSuKien={(rId, sId, mocMoi) => {
                capNhatDuAn(
                  (prev) => ({
                    ...prev,
                    danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                      r.id === rId
                        ? {
                            ...r,
                            danh_sach_su_kien: r.danh_sach_su_kien.map((sk) =>
                              sk.id === sId ? { ...sk, moc_thoi_gian: mocMoi } : sk
                            ),
                          }
                        : r
                    ),
                  }),
                  false
                );
              }}
              onCapNhatSuKien={(rId, sId, patch, luuLichSu = true) => {
                capNhatDuAn(
                  (prev) => ({
                    ...prev,
                    danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                      r.id === rId
                        ? {
                            ...r,
                            danh_sach_su_kien: r.danh_sach_su_kien.map((sk) =>
                              sk.id === sId ? { ...sk, ...patch } : sk
                            ),
                          }
                        : r
                    ),
                  }),
                  luuLichSu
                );
              }}
              onCatSuKienTaiKimPhat={xuLyCatSuKien}
              onNhanDoiSuKien={nhanDoiSuKien}
              onTachLopThanhRanh={tachLopThanhRanh}
              onXoaSuKien={xoaSuKien}
              onCanChinhTransient={xuLyCanChinhTransient}
              onMoTrinhBienTapClip={moTrinhBienTapClip}
              onTaoClipMidiTrong={taoClipMidiTrong}
              onTaoClipPattern={taoClipPattern}
              onDongBangRanh={(id) => void xuLyDongBangRanh(id)}
              onGoDongBangRanh={xuLyGoDongBangRanh}
              onGhepTakeRanh={xuLyGhepTakeRanh}
              onSaoChepTuDong={xuLySaoChepTuDong}
              onDanTuDong={xuLyDanTuDong}
              onThemRanhMoi={themRanhMoi}
              onDoiTenRanh={doiTenRanh}
              onNhanDoiRanh={nhanDoiRanh}
              onDoiMauRanh={doiMauRanh}
              onGanBusRanh={ganBusRanh}
              onXoaRanh={xoaRanh}
              onToggleRanhProp={(rId, prop) => {
                capNhatDuAn((prev) => ({
                  ...prev,
                  danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                    r.id === rId ? { ...r, [prop]: !r[prop] } : r
                  ),
                }));
                if (dangPhat) audioEngine.capNhatRanhTrucTiep(duAnRef.current, rId);
              }}
              onChonThongSoTuDong={(rId, param) => {
                capNhatDuAn(
                  (prev) => ({
                    ...prev,
                    danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                      r.id === rId ? { ...r, thong_so_tu_dong_hien_thi: param } : r
                    ),
                  }),
                  false
                );
              }}
              onCapNhatDiemTuDong={(rId, param, points, luuLichSu = true) => {
                capNhatDuAn(
                  (prev) => ({
                    ...prev,
                    danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                      r.id === rId
                        ? {
                            ...r,
                            duong_cong_tu_dong: {
                              ...r.duong_cong_tu_dong,
                              [param]: points,
                            },
                          }
                        : r
                    ),
                  }),
                  luuLichSu
                );
              }}
              onChupAnhLichSu={chupAnhLichSu}
              onThaMauVaoTimeline={(rId, item, moc) => void chenMauVaoRanh(rId, item, moc)}
              onThaMauDaLuuVaoTimeline={(rId, mau, moc) => duaMauDaLuuVaoTimeline(mau, rId, moc)}
              onBatDungThuAm={batDungThuAm}
              onOpenContextMenu={setContextMenu}
            />
          )}

          {mobileTab === 'ban_tron' && (
            <MixerFXRack
              ranhList={duAn.danh_sach_ranh}
              ranhDangChon={ranhDangChon}
              dangPhat={dangPhat}
              thuGon={false}
              onToggleThuGon={() => {}}
              onChonRanh={setRanhDangChonId}
              onCapNhatRanh={(id, patch) => {
                capNhatDuAn((prev) => ({
                  ...prev,
                  danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                    r.id === id ? { ...r, ...patch } : r
                  ),
                }));
                if (dangPhat) audioEngine.capNhatRanhTrucTiep(duAnRef.current, id);
              }}
              onCapNhatFX={(id, fx) => {
                capNhatDuAn((prev) => ({
                  ...prev,
                  danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                    r.id === id ? { ...r, hieu_ung_chuoi: fx } : r
                  ),
                }));
                if (dangPhat) audioEngine.capNhatRanhTrucTiep(duAnRef.current, id);
              }}
              onNhanDoiRanh={nhanDoiRanh}
              onXoaRanh={xoaRanh}
              onDongBangRanh={(id) => void xuLyDongBangRanh(id)}
              onGoDongBangRanh={xuLyGoDongBangRanh}
              onOpenContextMenu={setContextMenu}
              cheDoMobile
            />
          )}
        </div>

        {/* Thanh điều hướng thẻ chạm dưới đáy cho Mobile (nút >= 44px, giữ tổng chiều cao <= 15% màn hình) */}
        <nav className="print-hidden grid grid-cols-4 h-14 shrink-0 border-t border-[#232834] bg-[#12151C]/95 backdrop-blur-md">
          {(
            [
              { id: 'xep_nhip', label: 'Xếp Nhịp', icon: Grid3X3 },
              { id: 'phim_nhac', label: 'Phím Nhạc', icon: Keyboard },
              { id: 'dong_thoi_gian', label: 'Dòng T.Gian', icon: AudioWaveform },
              { id: 'ban_tron', label: 'Bàn Trộn', icon: Sliders },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setMobileTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors ${
                  active ? 'text-[#FFCD00]' : 'text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bảng Công Cụ Điện Thoại (Bottom Sheet thân thiện ngón cái) */}
      {moMenuMobile && (
        <div
          onClick={() => setMoMenuMobile(false)}
          className="fixed inset-0 z-50 lg:hidden flex items-end bg-black/75 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-2xl border-t border-[#282E3B] bg-[#12151C] p-4 pb-6 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="w-10 h-1 bg-slate-600 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold font-display text-slate-100">
                Công Cụ & Cài Đặt Phòng Thu
              </h3>
              <button
                onClick={() => setMoMenuMobile(false)}
                aria-label="Đóng"
                className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tên dự án, BPM & Nhịp phách */}
            <div className="rounded-lg border border-[#232834] bg-[#151922] p-3 space-y-3">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Tên dự án</label>
                <input
                  type="text"
                  value={duAn.ten_du_an}
                  onChange={(e) =>
                    capNhatDuAn((prev) => ({ ...prev, ten_du_an: e.target.value }), false)
                  }
                  className="w-full rounded-md border border-[#2B3140] bg-[#0C0E12] px-3 py-2 text-xs text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Nhịp độ (BPM)</label>
                  <input
                    type="number"
                    min={40}
                    max={220}
                    value={duAn.nhip_bpm}
                    onChange={(e) =>
                      capNhatDuAn((prev) => ({
                        ...prev,
                        nhip_bpm: Math.max(40, Math.min(220, parseInt(e.target.value, 10) || 100)),
                      }))
                    }
                    className="w-full rounded-md border border-[#2B3140] bg-[#0C0E12] px-3 py-2 text-xs font-mono-tabular text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Nhịp phách</label>
                  <select
                    value={duAn.nhip_phach}
                    onChange={(e) =>
                      capNhatDuAn((prev) => ({
                        ...prev,
                        nhip_phach: e.target.value as '4/4' | '3/4' | '6/8',
                      }))
                    }
                    className="w-full rounded-md border border-[#2B3140] bg-[#0C0E12] px-3 py-2 text-xs font-mono-tabular text-slate-100"
                  >
                    <option value="4/4">4/4</option>
                    <option value="3/4">3/4</option>
                    <option value="6/8">6/8</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => {
                    hoanTac();
                    setMoMenuMobile(false);
                  }}
                  disabled={quaKhu.length === 0}
                  className="min-h-[44px] rounded-lg border border-[#2B3140] bg-[#181C26] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  <Undo2 className="w-4 h-4" />
                  <span>Hoàn tác</span>
                </button>
                <button
                  onClick={() => {
                    lamLai();
                    setMoMenuMobile(false);
                  }}
                  disabled={tuongLai.length === 0}
                  className="min-h-[44px] rounded-lg border border-[#2B3140] bg-[#181C26] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  <Redo2 className="w-4 h-4" />
                  <span>Làm lại</span>
                </button>
              </div>
            </div>

            {/* Các công cụ chính */}
            <div className="grid grid-cols-1 gap-2">
              <button
                onClick={() => {
                  setMoMenuMobile(false);
                  moTrungTamDuAn('gan_day');
                }}
                className="min-h-[48px] rounded-lg border border-[#FFCD00]/45 bg-[#221A14] px-4 text-left flex items-center justify-between text-xs font-semibold text-[#FFCD00]"
              >
                <span className="flex items-center gap-2.5">
                  <FolderOpen className="w-4 h-4 text-[#FFCD00]" />
                  <span>Quản lý Dự án, Tạo mới &amp; Đóng gói .thanham</span>
                </span>
              </button>

              <button
                onClick={() => {
                  setMoMenuMobile(false);
                  setMoKhoMoRong(true);
                }}
                className="min-h-[48px] rounded-lg border border-[#2B3140] bg-[#161A23] px-4 text-left flex items-center justify-between text-xs font-semibold text-slate-100"
              >
                <span className="flex items-center gap-2.5">
                  <PackagePlus className="w-4 h-4 text-[#9FC084]" />
                  <span>Kho Mở Rộng, Nhập .zip & Đóng gói .thanham</span>
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  RAM {ramStats.suDungMB} MB
                </span>
              </button>

              <button
                onClick={() => {
                  setMoMenuMobile(false);
                  setMoImportModal(true);
                }}
                className="min-h-[48px] rounded-lg border border-[#2B3140] bg-[#161A23] px-4 text-left flex items-center gap-2.5 text-xs font-semibold text-slate-100"
              >
                <FileInput className="w-4 h-4 text-[#EF4444]" />
                <span>Nhập Kịch Bản JSON (CIT Voice)</span>
              </button>

              <button
                onClick={() => {
                  setMoMenuMobile(false);
                  setMoHuongDan(true);
                }}
                className="min-h-[48px] rounded-lg border border-[#2B3140] bg-[#161A23] px-4 text-left flex items-center gap-2.5 text-xs font-semibold text-slate-100"
              >
                <BookOpen className="w-4 h-4 text-[#FFCD00]" />
                <span>Hướng Dẫn Sử Dụng & Từ Điển Âm Thanh</span>
              </button>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {thongTinLuuTru.opfsHoTro ? 'OPFS' : 'IDB'}: {thongTinLuuTru.suDungMB} MB · RAM {ramStats.suDungMB}/{ramStats.gioiHanMB} MB
                </span>
                <PWAInstallButton />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modals Nhập Kịch Bản, Xuất WAV, Hướng Dẫn & Kho Mở Rộng 2 Tầng */}
      {moImportModal && (
        <ImportScriptModal
          onClose={() => setMoImportModal(false)}
          onApDungKichBan={apDungKichBanJson}
        />
      )}
      {moExportModal && (
        <ExportMasterModal duAn={duAn} onClose={() => setMoExportModal(false)} />
      )}
      {moHuongDan && <HelpGuideModal onClose={() => setMoHuongDan(false)} />}
      {moHieuNangPC && (
        <PCPerformanceModal
          duAn={duAn}
          thongTinLuuTru={thongTinLuuTru}
          workletSanSang={workletSanSang}
          doTreAudioMs={doTreAudioMs}
          onClose={() => setMoHieuNangPC(false)}
          onThongBao={hienThongBao}
          onRamChanged={setRamStats}
          onLatencyChanged={(ms, wl) => {
            setDoTreAudioMs(ms);
            setWorkletSanSang(wl);
          }}
        />
      )}
      {moKhoMoRong && (
        <ModularPacksModal
          duAn={duAn}
          danhMuc={danhMuc}
          onClose={() => {
            setMoKhoMoRong(false);
            setRamStats(audioEngine.layThongKeRam());
          }}
          onDongBoDanhMuc={dongBoDanhMuc}
          onMoDuAnMoi={(duAnMoi, soMau) => {
            huyLuuCho();
            setQuaKhu([]);
            setTuongLai([]);
            setDuAn(duAnMoi);
            if (duAnMoi.danh_sach_ranh[0]) {
              setRanhDangChonId(duAnMoi.danh_sach_ranh[0].id);
            }
            void luuDuAnIndexedDB(duAnMoi);
            hienThongBao(`Đã mở gói .thanham "${duAnMoi.ten_du_an}" (${soMau} mẫu vào OPFS)`);
          }}
          onThongBao={hienThongBao}
        />
      )}

      {/* Ngăn kéo trượt Bottom Sheet Kho Âm cho Điện Thoại (không mất ngữ cảnh Dòng T.Gian / Xếp Nhịp) */}
      {moDrawerKhoAmMobile && (
        <div
          onClick={() => setMoDrawerKhoAmMobile(false)}
          className="fixed inset-0 z-50 lg:hidden flex items-end bg-black/70 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-[72vh] rounded-t-2xl border-t border-[#FFCD00]/35 bg-[#12151C] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="py-1.5 flex justify-center bg-[#161A23] shrink-0">
              <div className="w-10 h-1 bg-slate-600 rounded-full" />
            </div>
            <div className="flex-1 overflow-hidden">
              <SoundLibraryPanel
                danhMuc={danhMuc}
                synth={ranhDangChon.bo_tong_hop}
                tenRanhDangChon={ranhDangChon.ten_ranh}
                cheDoMobile
                onDongDrawer={() => setMoDrawerKhoAmMobile(false)}
                onChenMauVaoRanh={(item) => {
                  void chenMauVaoRanh(ranhDangChon.id, item);
                }}
                onXepLopMau={xepLopVaoSuKien}
                onTaiTepAmThanh={taiTepAmThanh}
                onMoQuanLyGoi={() => {
                  setMoDrawerKhoAmMobile(false);
                  setMoKhoMoRong(true);
                }}
                onDongBoDanhMuc={dongBoDanhMuc}
                onThongBao={hienThongBao}
                onCapNhatSynth={(synth) =>
                  capNhatDuAn((prev) => ({
                    ...prev,
                    danh_sach_ranh: prev.danh_sach_ranh.map((r) =>
                      r.id === ranhDangChon.id ? { ...r, bo_tong_hop: synth } : r
                    ),
                  }))
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Trung tâm Quản lý Dự án & Thư mục tự lưu chống cúp điện */}
      {moProjectHub && (
        <ProjectHubModal
          duAnHienTai={duAn}
          isDirty={isDirty}
          initialTab={projectHubTab}
          diskConfig={diskConfig}
          isSyncingDisk={isSyncingDisk}
          layBufferChoId={layBufferChoId}
          onClose={() => setMoProjectHub(false)}
          onCreateFromTemplate={taoDuAnTuMauAction}
          onOpenRecent={moDuAnGanDay}
          onOpenFile={(file) => coHoiNeuChuaLuu(() => void xuLyMoTepDuAn(file))}
          onQuickSave={() => void luuNhanhDuAn()}
          onChooseDiskFolder={() => void chonThuMucLuu()}
          onRequestDiskPermission={() => void capQuyenLaiThuMuc()}
          onSyncDiskNow={() => void dongBoThuMucNgay(true)}
          onUpdateDiskSettings={(patch) => {
            const next = diskFolderSync.updateSettings(patch);
            setDiskConfig(next);
          }}
          onUnlinkDiskFolder={() => {
            void diskFolderSync.unlinkFolder().then((st) => {
              setDiskConfig(st);
              hienThongBao('Đã gỡ liên kết thư mục lưu tự động.');
            });
          }}
          onLoadFromDiskFolder={() => void napTuThuMucLienKet()}
          onExportMidi={xuLyXuatDuAnMidi}
          onOpenExportModal={() => setMoExportModal(true)}
          onThongBao={hienThongBao}
        />
      )}

      {/* Báo cáo thiếu tệp âm thanh & khôi phục đường dẫn (Relocate) */}
      {moMissingModal && (
        <MissingAssetsModal
          items={missingAssets}
          onClose={() => setMoMissingModal(false)}
          onRelocated={(assetId) => {
            setMissingAssets((prev) => prev.filter((item) => item.asset_id !== assetId));
            void dongBoDanhMuc();
          }}
          onThongBao={hienThongBao}
        />
      )}

      {/* Xác nhận khi chuyển/tạo dự án mà còn thay đổi chưa lưu */}
      {pendingProjectSwitch && (
        <div
          onClick={() => setPendingProjectSwitch(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-[#FFCD00]/55 bg-[#141820] p-4 space-y-3 shadow-2xl"
          >
            <h3 className="text-sm font-bold text-[#FFCD00]">Dự án hiện tại có thay đổi chưa lưu</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Bạn muốn lưu nhanh <strong className="text-white">{duAn.ten_du_an}</strong> trước khi chuyển sang dự án khác hay bỏ thay đổi?
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingProjectSwitch(null)}
                className="rounded-md border border-[#2F3748] bg-[#1A202B] px-3 py-1.5 text-xs text-slate-200 hover:text-white"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = pendingProjectSwitch;
                  setPendingProjectSwitch(null);
                  setIsDirty(false);
                  fn();
                }}
                className="rounded-md border border-[#DA251D]/60 bg-[#2C1414] px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-[#3A1919]"
              >
                Bỏ thay đổi
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = pendingProjectSwitch;
                  setPendingProjectSwitch(null);
                  void luuNhanhDuAn().then(() => fn());
                }}
                className="rounded-md bg-[#FFCD00] px-3 py-1.5 text-xs font-bold text-[#1C0F0D] hover:bg-[#FFD933]"
              >
                Lưu rồi tiếp tục
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Menu ngữ cảnh chuột phải (Rãnh / Clip / Kênh Mixer) */}
      <ContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />
    </div>
  );
}
