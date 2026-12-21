import React, { useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  BookmarkPlus,
  Download,
  FolderPlus,
  Info,
  Layers,
  PackagePlus,
  Play,
  Plus,
  Search,
  Sliders,
  Upload,
  X,
} from 'lucide-react';
import { BoTongHopSong, LoaiBoLoc, LoaiSong } from '../types/project';
import { MucDanhMucAmThanh, NhomAmThanh, ThamSoSynthPreset } from '../types/soundCatalog';
import { audioEngine } from '../audio/audioEngine';
import { NHAC_CU_SYNTH_PRESETS } from '../audio/instrumentPresets';
import { goiAmThanhManager, taoTheTimKiemTuTen } from '../storage/goiAmThanhManager';
import { taiXuongFile } from '../storage/localStore';

interface SoundLibraryPanelProps {
  danhMuc: MucDanhMucAmThanh[];
  synth: BoTongHopSong;
  tenRanhDangChon: string;
  cheDoMobile?: boolean;
  onDongDrawer?: () => void;
  onChenMauVaoRanh: (item: MucDanhMucAmThanh) => void;
  onXepLopMau: (item: MucDanhMucAmThanh) => void;
  onTaiTepAmThanh: (file: File) => Promise<void>;
  onCapNhatSynth: (synth: BoTongHopSong) => void;
  onMoQuanLyGoi: () => void;
  onDongBoDanhMuc?: () => Promise<void>;
  onThongBao?: (msg: string) => void;
}

const NHOM_TABS: Array<{ id: NhomAmThanh | 'tat_ca' | 'mo_rong'; nhan: string }> = [
  { id: 'tat_ca', nhan: 'Tất cả' },
  { id: 'nhip_dieu', nhan: 'Nhịp điệu' },
  { id: 'sfx_dien_anh', nhan: 'SFX Điện ảnh' },
  { id: 'am_nen', nhan: 'Âm nền' },
  { id: 'nhac_cu', nhan: 'Nhạc cụ' },
  { id: 'mo_rong', nhan: 'Mở rộng / Cá nhân' },
];

const MAU_NHOM: Record<NhomAmThanh, string> = {
  nhip_dieu: '#EF4444',
  sfx_dien_anh: '#FB923C',
  am_nen: '#38BDF8',
  nhac_cu: '#F59E0B',
};

function boDau(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export const SoundLibraryPanel: React.FC<SoundLibraryPanelProps> = React.memo(({
  danhMuc,
  synth,
  tenRanhDangChon,
  cheDoMobile = false,
  onDongDrawer,
  onChenMauVaoRanh,
  onXepLopMau,
  onTaiTepAmThanh,
  onCapNhatSynth,
  onMoQuanLyGoi,
  onDongBoDanhMuc,
  onThongBao,
}) => {
  const [cheDo, setCheDo] = useState<'kho_am' | 'bo_tong_hop'>('kho_am');
  const [nhomLoc, setNhomLoc] = useState<NhomAmThanh | 'tat_ca' | 'mo_rong'>('tat_ca');
  const [tuKhoa, setTuKhoa] = useState('');
  const [dangTaiFile, setDangTaiFile] = useState(false);
  const [presetDangChon, setPresetDangChon] = useState('');
  const [tenPresetMoi, setTenPresetMoi] = useState('');
  const [dangLuuPreset, setDangLuuPreset] = useState(false);
  const [moRongMaAm, setMoRongMaAm] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const danhSachLoc = useMemo(() => {
    const q = boDau(tuKhoa.trim());
    return danhMuc.filter((item) => {
      if (nhomLoc === 'mo_rong') {
        if (item.nguon === 'goi_loi') return false;
      } else if (nhomLoc !== 'tat_ca' && item.nhom !== nhomLoc) {
        return false;
      }
      if (q) {
        const hay = `${boDau(item.ten_hien_thi)} ${item.the_tim_kiem.join(' ')} ${boDau(item.mo_ta || '')}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [danhMuc, nhomLoc, tuKhoa]);

  const xuLyChonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const check = goiAmThanhManager.kiemTraDanhSachTepNhap([file]);
    if (check.tepPluginKhongHoTro.length > 0) {
      onThongBao?.(
        `Không thể nạp "${file.name}": trình duyệt PWA không chạy plugin VST3/AU/CLAP/SF2/NKI. Hãy xuất WAV/FLAC hoặc .mid từ DAW máy tính.`
      );
      return;
    }

    if (check.tepQuaLon.length > 0) {
      onThongBao?.(
        `Cảnh báo tệp lớn (${check.tongMB} MB): Đang lưu vào OPFS — khuyên dùng WAV 16-bit hoặc OGG/Opus để nhẹ RAM.`
      );
    }

    setDangTaiFile(true);
    try {
      await onTaiTepAmThanh(file);
      setNhomLoc('mo_rong');
    } finally {
      setDangTaiFile(false);
    }
  };

  // Điểm vẽ đường bao ADSR theo thời gian thực (SVG 240x64)
  const adsrSvg = useMemo(() => {
    const w = 240;
    const h = 64;
    const padX = 6;
    const padY = 6;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;

    const a = synth.adsr.bat_giay;
    const d = synth.adsr.giam_giay;
    const sTime = 0.45; // đoạn ngân hiển thị minh họa
    const r = synth.adsr.tat_giay;
    const total = Math.max(0.5, a + d + sTime + r);

    const x0 = padX;
    const y0 = h - padY;
    const xA = x0 + (a / total) * innerW;
    const yA = padY;
    const xD = xA + (d / total) * innerW;
    const yS = padY + (1 - Math.max(0.05, Math.min(1, synth.adsr.ngan_muc))) * innerH;
    const xS = xD + (sTime / total) * innerW;
    const xR = Math.min(w - padX, xS + (r / total) * innerW);

    const linePath = `M ${x0} ${y0} L ${xA} ${yA} L ${xD} ${yS} L ${xS} ${yS} L ${xR} ${y0}`;
    const areaPath = `${linePath} Z`;
    return { linePath, areaPath, pts: [{ x: xA, y: yA }, { x: xD, y: yS }, { x: xS, y: yS }, { x: xR, y: y0 }] };
  }, [synth.adsr]);

  const taoThamSoPreset = (): ThamSoSynthPreset => ({
    tan_so_co_ban_hz: 261.63, // Đô 4 (C4)
    loai_song: synth.loai_song,
    boi_am: synth.loai_song === 'sawtooth' ? [1, 0.55, 0.3] : [1, 0.35],
    adsr: { ...synth.adsr },
    bo_loc: { ...synth.bo_loc },
    vang_nhe: 0.15,
  });

  const luuSynthVaoKho = async () => {
    const cleanName = tenPresetMoi.trim() || `Synth ${synth.loai_song} (${Math.round(synth.bo_loc.tan_so_cat)}Hz)`;
    setDangLuuPreset(true);
    try {
      const maAm = `synth_user_${Date.now()}`;
      const durMs = Math.max(
        500,
        Math.round((synth.adsr.bat_giay + synth.adsr.giam_giay + 0.45 + synth.adsr.tat_giay) * 1000)
      );
      const item: MucDanhMucAmThanh = {
        ma_am: maAm,
        ten_hien_thi: cleanName,
        loai: 'preset_synth',
        nhom: 'nhac_cu',
        the_tim_kiem: [...taoTheTimKiemTuTen(cleanName), 'synth', synth.loai_song],
        nguon: 'cua_nguoi_dung',
        duong_dan_hoac_tham_so: taoThamSoPreset(),
        thoi_luong_ms: durMs,
        mo_ta: `Synth tự tạo · ${synth.loai_song} · Cutoff ${Math.round(synth.bo_loc.tan_so_cat)}Hz`,
      };
      await goiAmThanhManager.luuMucDanhMuc(item);
      await onDongBoDanhMuc?.();
      setTenPresetMoi('');
      setCheDo('kho_am');
      setNhomLoc('mo_rong');
      onThongBao?.(`Đã lưu "${cleanName}" vào Kho Âm`);
    } finally {
      setDangLuuPreset(false);
    }
  };

  const xuatPresetJson = () => {
    const cleanName = (tenPresetMoi.trim() || 'synth_preset')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_');
    const payload = {
      ten_preset: tenPresetMoi.trim() || 'Preset Synth Thanh Âm Việt',
      loai: 'preset_synth',
      bo_tong_hop: synth,
      tham_so_mau: taoThamSoPreset(),
    };
    taiXuongFile(JSON.stringify(payload, null, 2), `${cleanName || 'synth_preset'}.json`);
    onThongBao?.('Đã xuất file cấu hình Synth (.json)');
  };

  return (
    <div className="flex flex-col h-full bg-[#12151C] border-r border-[#232834] select-none overflow-hidden min-w-0">
      {/* Header chuyển giữa Kho Âm và Bộ Tổng Hợp Sóng */}
      <div className="flex items-center gap-1.5 p-2 border-b border-[#232834] bg-[#161A23] shrink-0 min-w-0">
        <button
          onClick={() => setCheDo('kho_am')}
          className={`flex-1 min-w-0 flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap min-h-[38px] ${
            cheDo === 'kho_am'
              ? 'bg-[#B91C1C] text-[#FFCD00] border-[#FFCD00]/45 shadow-xs'
              : 'border-transparent text-slate-300 hover:bg-[#1E2330] hover:text-[#FFCD00]'
          }`}
        >
          <AudioWaveform className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Kho Âm ({danhMuc.length})</span>
        </button>
        <button
          onClick={() => setCheDo('bo_tong_hop')}
          className={`flex-1 min-w-0 flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap min-h-[38px] ${
            cheDo === 'bo_tong_hop'
              ? 'bg-[#B91C1C] text-[#FFCD00] border-[#FFCD00]/45 shadow-xs'
              : 'border-transparent text-slate-300 hover:bg-[#1E2330] hover:text-[#FFCD00]'
          }`}
        >
          <Sliders className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Bộ Tổng Hợp</span>
        </button>
        {onDongDrawer && (
          <button
            type="button"
            onClick={onDongDrawer}
            title="Thu gọn / Đóng Kho Âm"
            aria-label="Đóng Kho Âm"
            className={`shrink-0 rounded-md border border-[#2B3140] bg-[#14171F] text-slate-400 hover:text-[#FFCD00] hover:border-[#FFCD00]/50 flex items-center justify-center transition-colors ${
              cheDoMobile ? 'min-w-[40px] min-h-[40px]' : 'w-8 h-[38px]'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {cheDo === 'kho_am' ? (
        <>
          {/* Thanh tìm kiếm & Nút Gói Mở Rộng / Nạp File */}
          <div className="p-2.5 space-y-2 border-b border-[#232834] shrink-0 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={tuKhoa}
                  onChange={(e) => setTuKhoa(e.target.value)}
                  placeholder="Tìm theo tên hoặc thẻ..."
                  title="Tìm theo tên hoặc thẻ (no, trong, thien...)"
                  className="w-full min-w-0 bg-[#0C0E12] border border-[#252A36] rounded-md pl-8 pr-7 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#FFCD00]/70"
                />
                {tuKhoa && (
                  <button
                    type="button"
                    onClick={() => setTuKhoa('')}
                    aria-label="Xóa từ khóa"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.ogg,.flac,.opus,.vst3,.clap,.component,.sf2,.nki"
                onChange={xuLyChonFile}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={dangTaiFile}
                title="Nạp nhanh 1 file âm thanh vào OPFS (WAV, MP3, OGG, FLAC)"
                className="flex items-center justify-center gap-1 rounded-md border border-[#2E3545] bg-[#1A1F2B] px-2.5 min-h-[36px] text-xs font-medium text-slate-200 hover:border-[#6E8758] hover:text-[#C5DBB2] transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{dangTaiFile ? 'Nạp...' : 'Nạp tệp'}</span>
              </button>
            </div>

            {/* Nút mở Kho Mở Rộng & Thư Mục Cá Nhân (Xanh Rêu) */}
            <button
              onClick={onMoQuanLyGoi}
              title="Tải Gói Mở Rộng OPFS / Gắn Thư Mục / Nhập .zip (Hỗ trợ kiểm tra VST3/SF2 & dung lượng)"
              className="w-full min-h-[36px] rounded-md border border-[#5F744B]/70 bg-[#4B5E3B]/25 px-2.5 py-1.5 text-xs font-semibold text-[#C5DBB2] hover:bg-[#4B5E3B]/45 hover:border-[#8BA872]/80 hover:text-[#E2F0D6] transition-colors flex items-center justify-center gap-1.5 min-w-0"
            >
              <PackagePlus className="w-3.5 h-3.5 shrink-0 text-[#9FC084]" />
              <span className="truncate">Gói Mở Rộng OPFS / .zip</span>
            </button>
            <p className="text-[10px] text-slate-500 leading-snug">
              Hỗ trợ WAV/MP3/OGG/FLAC/Synth JSON (không chạy trực tiếp .vst3/.sf2 trên trình duyệt).
            </p>

            {/* Danh mục lọc theo schema danh_muc_am_thanh.json */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {NHOM_TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setNhomLoc(tab.id)}
                  className={`px-2.5 py-1.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    nhomLoc === tab.id
                      ? 'bg-[#4B5E3B]/35 text-[#FFCD00] border border-[#6E8758]/70'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-[#191E29] border border-transparent'
                  }`}
                >
                  {tab.nhan}
                </button>
              ))}
            </div>
          </div>

          {/* Danh sách mẫu âm (Lazy Loading khi bấm nghe hoặc chèn) */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#1D222D]">
            {danhSachLoc.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 space-y-2">
                <FolderPlus className="w-6 h-6 mx-auto text-slate-500" />
                <p>Chưa có mẫu âm trong nhóm này.</p>
                <button
                  onClick={onMoQuanLyGoi}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-[#4B5E3B] border border-[#6E8758] px-3.5 py-2 text-xs font-semibold text-[#FFCD00]"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>Mở Kho Gói Mở Rộng</span>
                </button>
              </div>
            ) : (
              danhSachLoc.map((item) => {
                const color = MAU_NHOM[item.nhom];
                const isExpanded = moRongMaAm === item.ma_am;
                const loaiLabel =
                  item.loai === 'preset_synth'
                    ? 'Synth JSON'
                    : item.nguon === 'goi_loi'
                    ? 'Core Pack'
                    : item.nguon === 'goi_mo_rong'
                    ? `Gói ${item.ma_goi || 'OPFS'}`
                    : 'Cá nhân';
                const durText = item.thoi_luong_ms > 0 ? `${(item.thoi_luong_ms / 1000).toFixed(1)}s` : '';

                return (
                  <div
                    key={item.ma_am}
                    draggable={!cheDoMobile}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/thanham-sample', JSON.stringify(item));
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    title={item.mo_ta ? `${item.ten_hien_thi} — ${item.mo_ta} (${loaiLabel})` : `${item.ten_hien_thi} (${loaiLabel})`}
                    className={`group px-2 py-1.5 hover:bg-[#181C26] transition-colors ${
                      cheDoMobile ? '' : 'cursor-grab active:cursor-grabbing'
                    } ${isExpanded ? 'bg-[#171B24]' : ''}`}
                  >
                    {/* Thẻ gọn 1 dòng: chấm màu · tên · thời lượng · info · nghe · thêm */}
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <button
                        type="button"
                        onClick={() => setMoRongMaAm(isExpanded ? null : item.ma_am)}
                        className="min-w-0 flex-1 flex items-center justify-between gap-1.5 text-left"
                      >
                        <span className="text-xs font-medium text-slate-100 truncate group-hover:text-white">
                          {item.ten_hien_thi}
                        </span>
                        {durText && (
                          <span className="text-[10px] font-mono-tabular text-slate-500 shrink-0">
                            {durText}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {(item.mo_ta || !cheDoMobile) && (
                          <button
                            type="button"
                            onClick={() => setMoRongMaAm(isExpanded ? null : item.ma_am)}
                            title="Xem chi tiết / nguồn mẫu âm"
                            className={`rounded text-slate-500 hover:text-slate-200 transition-colors flex items-center justify-center ${
                              isExpanded ? 'text-[#FFCD00]' : ''
                            } ${cheDoMobile ? 'min-w-[34px] min-h-[38px]' : 'w-6 h-7'}`}
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void audioEngine.ngheThuMau(item, danhMuc)}
                          title="Nghe thử mẫu âm"
                          className={`rounded-md bg-[#1D222E] text-slate-200 hover:bg-[#B91C1C] hover:text-[#FFCD00] transition-colors flex items-center justify-center ${
                            cheDoMobile ? 'min-w-[40px] min-h-[40px]' : 'w-7 h-7'
                          }`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onChenMauVaoRanh(item)}
                          title={`Chèn vào rãnh "${tenRanhDangChon}"`}
                          className={`rounded-md bg-[#1D222E] text-[#FFCD00] hover:bg-[#FFCD00] hover:text-[#1C0F0D] transition-colors flex items-center justify-center ${
                            cheDoMobile ? 'min-w-[40px] min-h-[40px]' : 'w-7 h-7'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {!cheDoMobile && (
                          <button
                            type="button"
                            onClick={() => onXepLopMau(item)}
                            title="Xếp lớp chồng lên sự kiện đang chọn"
                            className="rounded-md bg-[#1D222E] text-[#9FC084] hover:bg-[#4B5E3B] hover:text-[#FFCD00] transition-colors w-7 h-7 flex items-center justify-center"
                          >
                            <Layers className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Mô tả & nguồn chi tiết chỉ mở ra khi nhấn vào hàng hoặc nút (i) */}
                    {isExpanded && (
                      <div className="mt-1.5 ml-3.5 pl-2 border-l border-[#2B3140] text-[11px] text-slate-400 space-y-0.5">
                        {item.mo_ta && <p className="leading-snug text-slate-300">{item.mo_ta}</p>}
                        <p className="text-[10px] font-mono-tabular text-slate-500">
                          Nguồn: {loaiLabel}
                          {durText ? ` · ${durText}` : ''}
                          {item.the_tim_kiem?.length ? ` · #${item.the_tim_kiem.slice(0, 3).join(' #')}` : ''}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
          <div className="px-3 py-1.5 border-t border-[#232834] bg-[#0F1218] text-[11px] text-slate-400 truncate shrink-0">
            Rãnh đích: <span className="text-[#FFCD00] font-medium">{tenRanhDangChon}</span>
          </div>
        </>
      ) : (
        /* Bộ Tổng Hợp Sóng (Synth nội tại Preset + Đồ thị ADSR + Bộ lọc Q + Lưu Kho Âm) */
        <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
          {/* Chọn Preset Synth nhanh */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-200 block">
              Mẫu âm sắc cài sẵn (Preset)
            </label>
            <select
              value={presetDangChon}
              onChange={(e) => {
                const p = NHAC_CU_SYNTH_PRESETS.find((x) => x.id === e.target.value);
                setPresetDangChon(e.target.value);
                if (p) {
                  onCapNhatSynth(p.synth);
                  setTenPresetMoi(p.ten);
                  void audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(60, p.synth, 0.45, 0.85));
                }
              }}
              className="w-full rounded-md border border-[#2B3140] bg-[#0C0E12] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-[#FFCD00]/70"
            >
              <option value="">— Chọn mẫu âm sắc nhanh —</option>
              {NHAC_CU_SYNTH_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.ten}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-200 mb-2">Dạng sóng nguồn (Oscillator)</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'sine', label: 'Sin' },
                  { id: 'triangle', label: 'Tam giác' },
                  { id: 'square', label: 'Vuông' },
                  { id: 'sawtooth', label: 'Răng cưa' },
                  { id: 'noise_white', label: 'Nhiễu trắng' },
                  { id: 'noise_pink', label: 'Nhiễu hồng' },
                ] as Array<{ id: LoaiSong; label: string }>
              ).map((w) => (
                <button
                  key={w.id}
                  onClick={() => {
                    const next = { ...synth, loai_song: w.id };
                    onCapNhatSynth(next);
                    audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(60, next, 0.35, 0.8));
                  }}
                  className={`min-h-[34px] py-1 px-2 rounded text-xs font-medium border transition-colors ${
                    synth.loai_song === w.id
                      ? 'bg-[#B91C1C]/25 border-[#DA251D] text-[#FFCD00]'
                      : 'bg-[#0C0E12] border-[#252A36] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          {/* Đồ thị Đường bao ADSR trực quan theo thời gian thực */}
          <div className="space-y-2 pt-2 border-t border-[#232834]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-200">Đường bao ADSR</p>
              <span className="text-[10px] font-mono-tabular text-slate-400">
                A {synth.adsr.bat_giay.toFixed(2)}s · R {synth.adsr.tat_giay.toFixed(2)}s
              </span>
            </div>

            <div className="rounded-md border border-[#252A36] bg-[#0B0D12] p-1.5">
              <svg viewBox="0 0 240 64" className="w-full h-16 overflow-visible">
                <line x1="6" y1="58" x2="234" y2="58" stroke="#1E2433" strokeWidth="1" />
                <path d={adsrSvg.areaPath} fill="rgba(255, 205, 0, 0.14)" />
                <path
                  d={adsrSvg.linePath}
                  fill="none"
                  stroke="#FFCD00"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                {adsrSvg.pts.map((pt, i) => (
                  <circle key={i} cx={pt.x} cy={pt.y} r="3" fill="#FFCD00" />
                ))}
              </svg>
            </div>

            {[
              { key: 'bat_giay' as const, label: 'Độ bật (Attack)', min: 0.005, max: 0.8, step: 0.005, unit: 's' },
              { key: 'giam_giay' as const, label: 'Độ giảm (Decay)', min: 0.02, max: 1.2, step: 0.01, unit: 's' },
              { key: 'ngan_muc' as const, label: 'Độ ngân (Sustain)', min: 0.05, max: 1.0, step: 0.02, unit: '' },
              { key: 'tat_giay' as const, label: 'Độ tắt (Release)', min: 0.02, max: 2.0, step: 0.02, unit: 's' },
            ].map((ctrl) => (
              <div key={ctrl.key} className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">{ctrl.label}</span>
                  <span className="font-mono-tabular text-slate-200">
                    {synth.adsr[ctrl.key].toFixed(2)}
                    {ctrl.unit}
                  </span>
                </div>
                <input
                  type="range"
                  className="w-full studio-slider"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={synth.adsr[ctrl.key]}
                  onChange={(e) =>
                    onCapNhatSynth({
                      ...synth,
                      adsr: { ...synth.adsr, [ctrl.key]: parseFloat(e.target.value) },
                    })
                  }
                />
              </div>
            ))}
          </div>

          {/* Bộ lọc tần số + Cộng hưởng (Resonance Q) */}
          <div className="space-y-2.5 pt-2 border-t border-[#232834]">
            <p className="text-xs font-semibold text-slate-200">Bộ lọc Tần số (Filter)</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'lowpass', label: 'Lọc trầm' },
                  { id: 'highpass', label: 'Lọc cao' },
                  { id: 'bandpass', label: 'Lọc dải' },
                ] as Array<{ id: LoaiBoLoc; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() =>
                    onCapNhatSynth({
                      ...synth,
                      bo_loc: { ...synth.bo_loc, loai: f.id },
                    })
                  }
                  className={`min-h-[34px] py-1 px-2 rounded text-xs font-medium border transition-colors ${
                    synth.bo_loc.loai === f.id
                      ? 'bg-[#4B5E3B]/35 border-[#6E8758] text-[#C5DBB2]'
                      : 'bg-[#0C0E12] border-[#252A36] text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Tần số cắt (Cutoff)</span>
                <span className="font-mono-tabular text-slate-200">
                  {Math.round(synth.bo_loc.tan_so_cat)} Hz
                </span>
              </div>
              <input
                type="range"
                className="w-full studio-slider"
                min={100}
                max={16000}
                step={50}
                value={synth.bo_loc.tan_so_cat}
                onChange={(e) =>
                  onCapNhatSynth({
                    ...synth,
                    bo_loc: { ...synth.bo_loc, tan_so_cat: parseFloat(e.target.value) },
                  })
                }
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Cộng hưởng (Resonance Q)</span>
                <span className="font-mono-tabular text-[#9FC084]">
                  {synth.bo_loc.cong_huong.toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                className="w-full studio-slider"
                min={0.5}
                max={12}
                step={0.2}
                value={synth.bo_loc.cong_huong}
                onChange={(e) =>
                  onCapNhatSynth({
                    ...synth,
                    bo_loc: { ...synth.bo_loc, cong_huong: parseFloat(e.target.value) },
                  })
                }
              />
            </div>

            <button
              onClick={() => audioEngine.khoiTao().then(() => audioEngine.phatNotSynth(60, synth, 0.45, 0.9))}
              className="w-full min-h-[38px] py-1.5 rounded-md bg-[#FFCD00] text-[#1C0F0D] text-xs font-semibold hover:bg-[#FFD933] transition-colors"
            >
              Nghe thử âm sắc Synth (Đô 4)
            </button>
          </div>

          {/* Lưu Synth Preset vào Kho Âm hoặc Xuất .json */}
          <div className="space-y-2 pt-2 border-t border-[#232834]">
            <p className="text-xs font-semibold text-slate-200">Lưu trữ âm sắc cá nhân</p>
            <input
              type="text"
              value={tenPresetMoi}
              onChange={(e) => setTenPresetMoi(e.target.value)}
              placeholder="Đặt tên Preset (vd: Sáo Trúc Đêm)..."
              className="w-full bg-[#0C0E12] border border-[#252A36] rounded-md px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#FFCD00]/70"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => void luuSynthVaoKho()}
                disabled={dangLuuPreset}
                className="min-h-[34px] px-2 py-1.5 rounded-md border border-[#5F744B]/70 bg-[#4B5E3B]/30 text-[#C5DBB2] text-[11px] font-semibold hover:bg-[#4B5E3B]/45 flex items-center justify-center gap-1"
              >
                <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{dangLuuPreset ? 'Đang lưu...' : 'Lưu vào Kho'}</span>
              </button>
              <button
                onClick={xuatPresetJson}
                className="min-h-[34px] px-2 py-1.5 rounded-md border border-[#2B3140] bg-[#181C26] text-slate-200 text-[11px] font-medium hover:border-[#FFCD00]/55 hover:text-[#FFCD00] flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Xuất .json</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
