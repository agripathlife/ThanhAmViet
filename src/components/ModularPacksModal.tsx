import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cpu,
  Download,
  FileArchive,
  FileJson,
  FolderOpen,
  HardDrive,
  Info,
  PackagePlus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DANH_SACH_GOI_MO_RONG } from '../audio/corePackCatalog';
import { audioEngine } from '../audio/audioEngine';
import { goiAmThanhManager } from '../storage/goiAmThanhManager';
import { taiXuongFile } from '../storage/localStore';
import { DuAnThanhAm } from '../types/project';
import { MucDanhMucAmThanh, ThongTinGoiMoRong } from '../types/soundCatalog';

interface ModularPacksModalProps {
  duAn: DuAnThanhAm;
  danhMuc: MucDanhMucAmThanh[];
  onClose: () => void;
  onDongBoDanhMuc: () => Promise<void>;
  onMoDuAnMoi: (duAnMoi: DuAnThanhAm, soMau: number) => void;
  onThongBao: (msg: string) => void;
}

export const ModularPacksModal: React.FC<ModularPacksModalProps> = ({
  duAn,
  danhMuc,
  onClose,
  onDongBoDanhMuc,
  onMoDuAnMoi,
  onThongBao,
}) => {
  const [dangTaiGoi, setDangTaiGoi] = useState<string | null>(null);
  const [tienDo, setTienDo] = useState(0);
  const [ramStats, setRamStats] = useState(() => audioEngine.layThongKeRam());
  const [dangDongGoi, setDangDongGoi] = useState(false);
  const [canhBaoTepLon, setCanhBaoTepLon] = useState<{
    tieuDe: string;
    moTa: string;
    thucThi: () => Promise<void>;
  } | null>(null);

  const hoTroFolder = goiAmThanhManager.hoTroChonThuMuc();
  const soPresetSynth = danhMuc.filter((m) => m.loai === 'preset_synth').length;
  const soMauCaNhan = danhMuc.filter((m) => m.nguon === 'cua_nguoi_dung').length;

  const kiemTraGoiDaTai = (maGoi: ThongTinGoiMoRong['ma_goi']) =>
    danhMuc.some((m) => m.nguon === 'goi_mo_rong' && m.ma_goi === maGoi);

  const xuLyTaiGoi = async (pack: ThongTinGoiMoRong) => {
    setDangTaiGoi(pack.ma_goi);
    setTienDo(0);
    try {
      await goiAmThanhManager.taiGoiMoRong(pack.ma_goi, setTienDo);
      await onDongBoDanhMuc();
      onThongBao(`Đã lưu "${pack.ten_goi}" vào OPFS để dùng ngoại tuyến`);
    } finally {
      setDangTaiGoi(null);
      setTienDo(0);
    }
  };

  const xuLyGoGoi = async (pack: ThongTinGoiMoRong) => {
    await goiAmThanhManager.goGoiMoRong(pack.ma_goi);
    await onDongBoDanhMuc();
    onThongBao(`Đã gỡ "${pack.ten_goi}" khỏi OPFS`);
  };

  const xuLyGanThuMucPC = async () => {
    try {
      const items = await goiAmThanhManager.ganThuMucCaNhan('sfx_dien_anh');
      await onDongBoDanhMuc();
      onThongBao(`Đã lập chỉ mục ${items.length} âm thanh từ thư mục máy (không nhân bản file)`);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        onThongBao('Không thể gắn thư mục. Hãy dùng nhập .zip hoặc chọn nhiều tệp.');
      }
    }
  };

  const xuLyNhapZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const mb = Number((file.size / (1024 * 1024)).toFixed(1));
    const thucThi = async () => {
      const items = await goiAmThanhManager.nhapGoiZipNguoiDung(file);
      await onDongBoDanhMuc();
      onThongBao(`Đã giải nén & lưu ${items.length} mẫu âm từ ${file.name} vào OPFS`);
    };
    if (mb > 60) {
      setCanhBaoTepLon({
        tieuDe: `Gói nén "${file.name}" có dung lượng lớn (${mb} MB)`,
        moTa: 'Giải nén gói mẫu lớn vào OPFS có thể làm đầy bộ nhớ trình duyệt trên thiết bị di động. Bạn vẫn muốn tiếp tục?',
        thucThi,
      });
      return;
    }
    await thucThi();
  };

  const xuLyNhapNhieuFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const check = goiAmThanhManager.kiemTraDanhSachTepNhap(files);
    if (check.tepPluginKhongHoTro.length > 0) {
      onThongBao(
        `Đã bỏ qua ${check.tepPluginKhongHoTro.length} tệp plugin (${check.tepPluginKhongHoTro[0]}): trình duyệt không chạy VST3/AU/CLAP/SF2/NKI.`
      );
    }
    if (check.hopLe.length === 0) return;

    const thucThi = async () => {
      const items = await goiAmThanhManager.nhapNhieuTepAmThanh(check.hopLe);
      await onDongBoDanhMuc();
      onThongBao(`Đã nạp ${items.length} tệp âm thanh vào OPFS`);
    };

    if (check.tepQuaLon.length > 0 || check.quaTongGioiHan) {
      setCanhBaoTepLon({
        tieuDe: `Cảnh báo dung lượng lớn (${check.tongMB} MB / ${check.hopLe.length} tệp)`,
        moTa: `Có ${check.tepQuaLon.length} tệp vượt quá 35 MB (hoặc tổng >120 MB). Khuyên dùng WAV 16-bit/OGG hoặc "Gắn Thư Mục Máy (PC)" để tránh ngốn RAM.`,
        thucThi,
      });
      return;
    }
    await thucThi();
  };

  const xuLyXuatThanham = async () => {
    setDangDongGoi(true);
    try {
      const { blob, soTepAmThanh } = await goiAmThanhManager.dongGoiDuAnThanham(
        duAn,
        async (id) => {
          const res = await audioEngine.napLazyBuffer(id, danhMuc);
          return res.buffer;
        }
      );
      const safeTitle = duAn.ten_du_an
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'du_an';
      taiXuongFile(blob, `${safeTitle}.thanham`);
      onThongBao(`Đã đóng gói ${safeTitle}.thanham (${soTepAmThanh} tệp âm thanh đang dùng)`);
    } finally {
      setDangDongGoi(false);
    }
  };

  const xuLyMoThanham = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { duAn: duAnMoi, soMauDaNap } = await goiAmThanhManager.moGoiDuAnThanham(file);
      await onDongBoDanhMuc();
      onMoDuAnMoi(duAnMoi, soMauDaNap);
      onClose();
    } catch {
      onThongBao('Tệp .thanham không hợp lệ hoặc bị hỏng.');
    } finally {
      e.target.value = '';
    }
  };

  const xuLyGiaiPhongRam = () => {
    const usedIds = new Set<string>();
    duAn.danh_sach_ranh.forEach((r) =>
      r.danh_sach_su_kien.forEach((sk) => {
        if (sk.nguon_am_id) usedIds.add(sk.nguon_am_id);
      })
    );
    const { daGiaiPhongMB } = audioEngine.giaiPhongRamDem(usedIds);
    setRamStats(audioEngine.layThongKeRam());
    onThongBao(`Đã giải phóng ${daGiaiPhongMB} MB AudioBuffer không dùng khỏi RAM`);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/80 md:p-6 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-t-2xl md:rounded-xl border border-[#282E3B] bg-[#12151C] text-[#ECEFF4] overflow-hidden"
      >
        <div className="md:hidden w-10 h-1 bg-slate-600 rounded-full mx-auto mt-2.5 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 md:px-6 py-3.5 border-b border-[#232834] bg-[#161A23] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <PackagePlus className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm md:text-base font-semibold font-display truncate">
                Kho Âm Thanh 2 Tầng, OPFS & Đóng Gói .thanham
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Core Pack siêu nhẹ ({soPresetSynth} Preset Synth JSON) · Tải gói mở rộng theo nhu cầu · Lazy Loading RAM
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#232938]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
          {/* Thanh trạng thái RAM Lazy Loading & Xuất danh_muc_am_thanh.json */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#232834] bg-[#151922] p-3.5 flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Cpu className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Bộ Đệm AudioBuffer (Lazy LRU)</span>
                </div>
                <p className="text-xs font-mono-tabular text-slate-400">
                  {ramStats.suDungMB} / {ramStats.gioiHanMB} MB RAM · {ramStats.soBuffer} buffer đang mở
                </p>
              </div>
              <button
                onClick={xuLyGiaiPhongRam}
                className="min-h-[40px] px-3 rounded-md border border-[#2B3140] bg-[#1B202C] text-xs font-medium text-amber-300 hover:border-amber-500/50 whitespace-nowrap shrink-0"
              >
                Dọn RAM
              </button>
            </div>

            <div className="rounded-lg border border-[#232834] bg-[#151922] p-3.5 flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <FileJson className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Chỉ Mục danh_muc_am_thanh.json</span>
                </div>
                <p className="text-xs text-slate-400">
                  Tổng {danhMuc.length} mục ({soMauCaNhan} tệp cá nhân)
                </p>
              </div>
              <button
                onClick={async () => {
                  const json = await goiAmThanhManager.xuatDanhMucJson();
                  taiXuongFile(JSON.stringify(json, null, 2), 'danh_muc_am_thanh.json');
                }}
                className="min-h-[40px] px-3 rounded-md border border-[#2B3140] bg-[#1B202C] text-xs font-medium text-sky-300 hover:border-sky-400/50 whitespace-nowrap shrink-0"
              >
                Xuất JSON
              </button>
            </div>
          </div>

          {/* Tầng 2A: Gói Mở Rộng Chính Thức (On-Demand Packs -> OPFS) */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 font-display">
                1. Gói Mở Rộng Theo Chủ Đề (Lưu vĩnh viễn vào OPFS)
              </h3>
              <p className="text-xs text-slate-400">
                Không tải sẵn khi khởi động app. Chọn gói bạn cần để lưu trực tiếp xuống bộ nhớ OPFS dùng ngoại tuyến vĩnh viễn.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {DANH_SACH_GOI_MO_RONG.map((pack) => {
                const daTai = kiemTraGoiDaTai(pack.ma_goi);
                const dangTai = dangTaiGoi === pack.ma_goi;

                return (
                  <div
                    key={pack.ma_goi}
                    className="rounded-lg border border-[#232834] bg-[#151922] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: pack.mau_sac }}
                          />
                          <h4 className="text-sm font-semibold text-slate-100 truncate">
                            {pack.ten_goi}
                          </h4>
                        </div>
                        <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                          {pack.so_luong_mau} mẫu · {pack.dung_luong_uoc_tinh_mb} MB
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{pack.mo_ta}</p>
                    </div>

                    {dangTai ? (
                      <div className="space-y-1">
                        <div className="h-2 rounded bg-[#0C0E12] overflow-hidden">
                          <div
                            style={{ width: `${tienDo}%` }}
                            className="h-full bg-amber-500 transition-all"
                          />
                        </div>
                        <p className="text-[11px] font-mono-tabular text-amber-300">
                          Đang ghi vào OPFS... {tienDo}%
                        </p>
                      </div>
                    ) : daTai ? (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Đã sẵn sàng trong OPFS</span>
                        </span>
                        <button
                          onClick={() => void xuLyGoGoi(pack)}
                          className="min-h-[38px] px-3 rounded-md border border-[#2B3140] text-xs font-medium text-slate-300 hover:text-rose-400 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Gỡ gói</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => void xuLyTaiGoi(pack)}
                        className="w-full min-h-[42px] rounded-md bg-[#1E2432] border border-[#2D3548] hover:border-amber-500/60 text-xs font-semibold text-amber-300 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Download className="w-4 h-4" />
                        <span>Tải Gói Vào OPFS</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tầng 2B: Nạp Thư Mục Cá Nhân (Local Folder Mount / .zip) */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 font-display">
                2. Nạp Thư Mục & Bộ Mẫu Cá Nhân
              </h3>
              <p className="text-xs text-slate-400">
                Trên máy tính, gắn thẳng thư mục chứa sample mà không nhân bản dữ liệu. Trên điện thoại, hỗ trợ giải nén gói .zip hoặc chọn nhiều tệp âm thanh.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                onClick={xuLyGanThuMucPC}
                disabled={!hoTroFolder}
                className="min-h-[48px] rounded-lg border border-[#2B3140] bg-[#151922] px-3.5 py-2.5 text-left hover:border-amber-500/50 disabled:opacity-45 transition-colors flex items-center gap-2.5"
              >
                <FolderOpen className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-100">Gắn Thư Mục Máy (PC)</p>
                  <p className="text-[11px] text-slate-400">
                    {hoTroFolder ? 'Chỉ đánh chỉ mục IndexedDB' : 'Trình duyệt không hỗ trợ'}
                  </p>
                </div>
              </button>

              <label className="min-h-[48px] rounded-lg border border-[#2B3140] bg-[#151922] px-3.5 py-2.5 hover:border-sky-400/50 transition-colors flex items-center gap-2.5 cursor-pointer">
                <FileArchive className="w-5 h-5 text-sky-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-100">Nhập Gói .zip (Mobile)</p>
                  <p className="text-[11px] text-slate-400">Giải nén âm thanh vào OPFS</p>
                </div>
                <input type="file" accept=".zip,application/zip" onChange={xuLyNhapZip} className="hidden" />
              </label>

              <label className="min-h-[48px] rounded-lg border border-[#2B3140] bg-[#151922] px-3.5 py-2.5 hover:border-emerald-400/50 transition-colors flex items-center gap-2.5 cursor-pointer">
                <Upload className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-100">Chọn Nhiều File Âm</p>
                  <p className="text-[11px] text-slate-400">WAV, MP3, OGG, FLAC, Opus</p>
                </div>
                <input type="file" accept="audio/*" multiple onChange={xuLyNhapNhieuFile} className="hidden" />
              </label>
            </div>

            {canhBaoTepLon && (
              <div className="rounded-lg border border-[#FFCD00]/55 bg-[#FFCD00]/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[#FFCD00] shrink-0 mt-0.5" />
                  <div className="space-y-0.5 text-xs">
                    <p className="font-semibold text-[#FFCD00]">{canhBaoTepLon.tieuDe}</p>
                    <p className="text-slate-300 leading-relaxed">{canhBaoTepLon.moTa}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCanhBaoTepLon(null)}
                    className="rounded px-2.5 py-1.5 text-xs text-slate-300 hover:text-white border border-[#2B3140] bg-[#161A23]"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const fn = canhBaoTepLon.thucThi;
                      setCanhBaoTepLon(null);
                      void fn();
                    }}
                    className="rounded px-3 py-1.5 text-xs font-semibold bg-[#FFCD00] text-[#1C0F0D] hover:bg-[#FFD933]"
                  >
                    Vẫn nạp vào OPFS
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-lg border border-[#6E8758]/40 bg-[#4B5E3B]/15 p-3 flex items-start gap-2.5 text-xs">
              <Info className="w-4 h-4 text-[#9FC084] shrink-0 mt-0.5" />
              <div className="space-y-1 text-slate-300 leading-relaxed">
                <p className="font-semibold text-[#C5DBB2]">
                  Tương thích Plugin & Định dạng Âm thanh (PWA Trình duyệt)
                </p>
                <p>
                  Ứng dụng web PWA chạy cục bộ qua Web Audio API nên <strong>không hỗ trợ nạp trực tiếp</strong> plugin hệ điều hành (<code>.vst3</code>, <code>.component/AU</code>, <code>.clap</code>) hay thư viện SoundFont/Kontakt (<code>.sf2</code>, <code>.nki</code>). Để dùng âm thanh từ phần mềm máy tính, hãy xuất ra <strong>WAV / FLAC / OGG / Opus</strong> (mẫu âm) hoặc tệp <strong>.mid</strong> (giai điệu) rồi nạp tại đây.
                </p>
              </div>
            </div>
          </div>

          {/* Tầng 2C: Chia Sẻ & Đóng Gói Dự Án Tinh Gọn (.thanham) */}
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/5 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <Archive className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-amber-200 font-display">
                  3. Đóng Gói & Chia Sẻ Dự Án (.thanham)
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Chỉ đóng gói <strong>du_an.json</strong> và đúng những tệp âm thanh đang nằm trên Dòng thời gian vào thư mục <strong>/am_thanh/</strong> tinh gọn — không mang theo tệp thừa.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                onClick={xuLyXuatThanham}
                disabled={dangDongGoi}
                className="flex-1 min-h-[44px] rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <HardDrive className="w-4 h-4" />
                <span>{dangDongGoi ? 'Đang đóng gói .thanham...' : 'Xuất Gói Dự Án (.thanham)'}</span>
              </button>

              <label className="flex-1 min-h-[44px] rounded-lg border border-[#2D3548] bg-[#161A23] px-4 py-2 text-xs font-semibold text-slate-100 hover:border-amber-500/50 transition-colors flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4 text-sky-400" />
                <span>Mở Tệp .thanham Từ Máy</span>
                <input type="file" accept=".thanham,.zip" onChange={xuLyMoThanham} className="hidden" />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
