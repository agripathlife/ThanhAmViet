import React, { useEffect, useState } from 'react';
import { Activity, Cpu, HardDrive, Layers, RefreshCw, Trash2, X, Zap } from 'lucide-react';
import { audioEngine, CheDoHieuNangPC } from '../audio/audioEngine';
import { audioWorkerPool, PCHardwareInfo } from '../workers/audioWorkerPool';
import { DuAnThanhAm } from '../types/project';

interface PCPerformanceModalProps {
  duAn: DuAnThanhAm;
  thongTinLuuTru: { suDungMB: string; opfsHoTro: boolean };
  workletSanSang: boolean;
  doTreAudioMs: number;
  onClose: () => void;
  onThongBao: (msg: string) => void;
  onRamChanged: (stats: { soBuffer: number; suDungMB: number; gioiHanMB: number }) => void;
  onLatencyChanged: (ms: number, worklet: boolean) => void;
}

const PROFILES: Array<{
  id: CheDoHieuNangPC;
  ten: string;
  moTa: string;
}> = [
  {
    id: 'tu_dong',
    ten: 'Tự động theo PC (Khuyên dùng)',
    moTa: 'Tự nhận diện số nhân CPU và dung lượng RAM của máy để phân bổ Worker & AudioBuffer cân bằng.',
  },
  {
    id: 'hieu_nang_cao',
    ten: 'Hiệu năng cao PC (Đa nhân & RAM tối đa)',
    moTa: 'Mở rộng bộ nhớ đệm AudioBuffer lên tới 512 MB và huy động toàn bộ luồng Worker nền để Render/Stems siêu tốc.',
  },
  {
    id: 'chong_giat',
    ten: 'Chống giật đa rãnh (Playback Buffer lớn)',
    moTa: 'Tăng kích thước bộ đệm AudioContext sang chế độ Playback, chống rè/khựng khi bật nhiều EQ, Reverb và hàng chục rãnh.',
  },
];

export const PCPerformanceModal: React.FC<PCPerformanceModalProps> = ({
  duAn,
  thongTinLuuTru,
  workletSanSang,
  doTreAudioMs,
  onClose,
  onThongBao,
  onRamChanged,
  onLatencyChanged,
}) => {
  const [cheDo, setCheDo] = useState<CheDoHieuNangPC>(() => audioEngine.layCheDoHieuNangPC());
  const [hwInfo, setHwInfo] = useState<PCHardwareInfo>(() => audioWorkerPool.layTrangThai());
  const [ramStats, setRamStats] = useState(() => audioEngine.layThongKeRam());
  const [dangNapSan, setDangNapSan] = useState(false);
  const [dangDoiCheDo, setDangDoiCheDo] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => {
      setHwInfo(audioWorkerPool.layTrangThai());
      setRamStats(audioEngine.layThongKeRam());
    }, 600);
    return () => clearInterval(t);
  }, []);

  const doiCheDo = async (next: CheDoHieuNangPC) => {
    setCheDo(next);
    setDangDoiCheDo(true);
    try {
      const res = await audioEngine.datCheDoHieuNangPC(next);
      const nextRam = audioEngine.layThongKeRam();
      setRamStats(nextRam);
      setHwInfo(audioWorkerPool.layTrangThai());
      onRamChanged(nextRam);
      onLatencyChanged(audioEngine.layDoTreMs(), audioEngine.layWorkletTrangThai());
      onThongBao(
        res.daKhoiDongLaiAudio
          ? 'Đã chuyển chế độ phần cứng và khởi động lại bộ đệm AudioContext.'
          : 'Đã cập nhật cấu hình tối ưu CPU & RAM cho PC.'
      );
    } finally {
      setDangDoiCheDo(false);
    }
  };

  const napSanToanBoVaoRam = async () => {
    setDangNapSan(true);
    try {
      const ids = await audioEngine.napTatCaBufferDuAn(duAn);
      const nextRam = audioEngine.layThongKeRam();
      setRamStats(nextRam);
      onRamChanged(nextRam);
      onThongBao(`Đã giải mã và giữ sẵn ${ids.size} mẫu âm vào RAM PC (${nextRam.suDungMB} MB).`);
    } finally {
      setDangNapSan(false);
    }
  };

  const donRamKhongDung = () => {
    const pinned = new Set<string>();
    duAn.danh_sach_ranh.forEach((r) => {
      r.danh_sach_su_kien.forEach((sk) => {
        if (sk.nguon_am_id) pinned.add(sk.nguon_am_id);
        sk.lop_am_chong?.forEach((l) => pinned.add(l.nguon_am_id));
      });
    });
    duAn.luoi_go_nhip.forEach((row) => pinned.add(row.nguon_am_id));

    const res = audioEngine.giaiPhongRamDem(pinned);
    const nextRam = audioEngine.layThongKeRam();
    setRamStats(nextRam);
    onRamChanged(nextRam);
    onThongBao(`Đã dọn ${res.daGiaiPhongMB} MB mẫu thừa; giữ lại ${res.conLaiMB} MB cho dự án.`);
  };

  const ramPercent = Math.min(100, Math.round((ramStats.suDungMB / Math.max(1, ramStats.gioiHanMB)) * 100));

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-[#2B3242] bg-[#12151C] p-5 text-slate-100 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#B91C1C]/25 border border-[#FFCD00]/45 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-[#FFCD00]" />
            </div>
            <div>
              <h2 className="text-base font-bold font-display text-[#FFCD00]">
                Tối Ưu Phần Cứng & Tài Nguyên PC
              </h2>
              <p className="text-xs text-slate-400">
                Khai thác đa nhân CPU (Web Worker Pool), bộ nhớ đệm RAM PC và luồng AudioWorklet thực.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E2330]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Thống kê phần cứng thực tế */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-[#242A37] bg-[#0C0E12] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
              <Cpu className="w-3.5 h-3.5 text-[#FFCD00]" />
              <span>Nhân CPU / Worker</span>
            </div>
            <p className="text-sm font-bold font-mono-tabular text-slate-100">
              {hwInfo.cpuCores} luồng · {hwInfo.workerCount} Worker
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Đã xử lý {hwInfo.completedTasks} tác vụ nền
            </p>
          </div>

          <div className="rounded-lg border border-[#242A37] bg-[#0C0E12] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
              <Layers className="w-3.5 h-3.5 text-[#9FC084]" />
              <span>RAM Đệm Âm Thanh</span>
            </div>
            <p className="text-sm font-bold font-mono-tabular text-slate-100">
              {ramStats.suDungMB} / {ramStats.gioiHanMB} MB
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              {hwInfo.deviceMemoryGB ? `RAM máy ~${hwInfo.deviceMemoryGB}+ GB` : `${ramStats.soBuffer} buffer đang giữ`}
            </p>
          </div>

          <div className="rounded-lg border border-[#242A37] bg-[#0C0E12] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
              <Activity className="w-3.5 h-3.5 text-[#EF4444]" />
              <span>Audio Thread</span>
            </div>
            <p className="text-sm font-bold font-mono-tabular text-slate-100">
              {workletSanSang ? 'AudioWorklet' : 'WebAudio 48kHz'}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Độ trễ: {doTreAudioMs > 0 ? `${doTreAudioMs} ms` : 'Chờ kích hoạt'}
            </p>
          </div>

          <div className="rounded-lg border border-[#242A37] bg-[#0C0E12] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
              <HardDrive className="w-3.5 h-3.5 text-[#8BA872]" />
              <span>Ổ Đĩa Cục Bộ</span>
            </div>
            <p className="text-sm font-bold font-mono-tabular text-slate-100">
              {thongTinLuuTru.opfsHoTro ? 'OPFS Trực Tiếp' : 'IndexedDB'}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Đang chiếm {thongTinLuuTru.suDungMB} MB
            </p>
          </div>
        </div>

        {/* Thanh mức dùng RAM AudioBuffer */}
        <div className="rounded-lg border border-[#242A37] bg-[#0E1117] p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium">
              Mức sử dụng bộ nhớ đệm AudioBuffer ({ramStats.soBuffer} mẫu đang nạp)
            </span>
            <span className="font-mono-tabular text-[#FFCD00] font-semibold">{ramPercent}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#191E2A] overflow-hidden">
            <div
              style={{ width: `${ramPercent}%` }}
              className={`h-full transition-all duration-300 ${
                ramPercent > 85 ? 'bg-[#DA251D]' : ramPercent > 65 ? 'bg-[#FFCD00]' : 'bg-[#7F9968]'
              }`}
            />
          </div>
        </div>

        {/* Chọn chế độ phần cứng PC */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-200">
            Chế độ tận dụng tài nguyên máy tính
          </p>
          <div className="grid grid-cols-1 gap-2">
            {PROFILES.map((p) => {
              const selected = cheDo === p.id;
              return (
                <button
                  key={p.id}
                  disabled={dangDoiCheDo}
                  onClick={() => void doiCheDo(p.id)}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    selected
                      ? 'border-[#FFCD00]/75 bg-[#B91C1C]/15'
                      : 'border-[#252B39] bg-[#151923] hover:border-[#3A4358]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-semibold ${selected ? 'text-[#FFCD00]' : 'text-slate-100'}`}>
                      {p.ten}
                    </span>
                    {selected && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#4B5E3B]/45 border border-[#8BA872]/60 text-[#C5DBB2]">
                        Đang bật
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{p.moTa}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tác vụ dọn/nạp RAM nhanh */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#232834]">
          <button
            onClick={() => void napSanToanBoVaoRam()}
            disabled={dangNapSan}
            className="flex items-center gap-1.5 rounded-lg bg-[#4B5E3B] hover:bg-[#5A7147] border border-[#8BA872]/60 px-3.5 py-2 text-xs font-semibold text-[#FFCD00] transition-colors disabled:opacity-50"
          >
            {dangNapSan ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
            <span>{dangNapSan ? 'Đang giải mã đa luồng...' : 'Nạp sẵn toàn bộ âm thanh dự án vào RAM'}</span>
          </button>

          <button
            onClick={donRamKhongDung}
            className="flex items-center gap-1.5 rounded-lg border border-[#2B3242] bg-[#181C26] hover:border-[#DA251D]/60 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 text-[#EF4444]" />
            <span>Dọn RAM mẫu thừa</span>
          </button>
        </div>
      </div>
    </div>
  );
};
