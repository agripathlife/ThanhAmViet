import React, { useState } from 'react';
import { Mp3Encoder } from '@breezystack/lamejs';
import { CheckCircle2, Download, FileAudio, FileJson, FileMusic, FolderArchive, Upload, X } from 'lucide-react';
import { DuAnThanhAm, KichBanNhapJson } from '../types/project';
import { audioEngine } from '../audio/audioEngine';
import { taiXuongFile } from '../storage/localStore';

const KICH_BAN_MAU_JSON: KichBanNhapJson = {
  ten_du_an: 'Tập 01 — Bí Ẩn Cổ Tự (Animatic Sync)',
  nhip_bpm: 100,
  loi_thoai: [
    {
      id: 'cit_01',
      nguoi_noi: 'Người dẫn chuyện',
      noi_dung: 'Đêm xuống trên mái ngói cổ tự, tiếng gió bắt đầu nổi lên...',
      moc_thoi_gian: 0.8,
      thoi_luong: 3.4,
    },
    {
      id: 'cit_02',
      nguoi_noi: 'Nhân vật chính',
      noi_dung: 'Cánh cổng đá vừa hé mở! Hãy chuẩn bị tinh thần.',
      moc_thoi_gian: 5.0,
      thoi_luong: 3.2,
    },
  ],
  danh_dau_sfx: [
    {
      ten_sfx: 'Chuông Chùa Mở Cảnh',
      nguon_am_id: 'chuong_chua_khanh',
      moc_thoi_gian: 0.0,
      ghi_chu: 'Fade-in tiêu đề',
    },
    {
      ten_sfx: 'Vút Chuyển Cảnh',
      nguon_am_id: 'sfx_vut_chuyen_canh',
      moc_thoi_gian: 4.3,
      ghi_chu: 'Chuyển sang cảnh 2',
    },
    {
      ten_sfx: 'Va Chạm Cổng Đá',
      nguon_am_id: 'sfx_no_tram',
      moc_thoi_gian: 8.4,
      ghi_chu: 'Cao trào cuối cảnh',
    },
  ],
};

// Tách kênh PCM Float32 từ header RIFF WAV 16/24-bit để gửi thẳng sang Web Worker hoặc fallback
async function docWavSangFloat32(wavBlob: Blob): Promise<{
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  numChannels: number;
}> {
  const buf = await wavBlob.arrayBuffer();
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  let sampleRate = 48000;
  let numChannels = 2;
  let bitsPerSample = 24;
  let dataOffset = 44;
  let dataSize = Math.max(0, bytes.length - 44);

  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const chunkId = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const chunkSize = view.getUint32(pos + 4, true);
    if (chunkId === 'fmt ' && chunkSize >= 16) {
      numChannels = Math.max(1, Math.min(2, view.getUint16(pos + 10, true)));
      sampleRate = view.getUint32(pos + 12, true) || 48000;
      bitsPerSample = view.getUint16(pos + 22, true) || 24;
    } else if (chunkId === 'data') {
      dataOffset = pos + 8;
      dataSize = Math.min(chunkSize, bytes.length - dataOffset);
      break;
    }
    pos += 8 + chunkSize + (chunkSize % 2);
  }

  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const frameSize = numChannels * bytesPerSample;
  const totalFrames = Math.floor(dataSize / frameSize);
  const left = new Float32Array(totalFrames);
  const right = new Float32Array(totalFrames);

  let offset = dataOffset;
  for (let i = 0; i < totalFrames; i++) {
    const readSampleFloat = (off: number): number => {
      if (bytesPerSample === 3) {
        const s24 = (bytes[off + 2] << 24) | (bytes[off + 1] << 16) | (bytes[off] << 8);
        return s24 / 2147483648;
      }
      if (bytesPerSample === 2) {
        return view.getInt16(off, true) / 32768;
      }
      return (bytes[off] - 128) / 128;
    };
    left[i] = readSampleFloat(offset);
    right[i] = numChannels > 1 ? readSampleFloat(offset + bytesPerSample) : left[i];
    offset += frameSize;
  }

  return { left, right, sampleRate, numChannels };
}

// Chuyển file WAV 16/24-bit sang MP3 192 kbps qua Web Worker (có fallback chia khối main-thread)
async function maHoaMp3TuWavBlob(
  wavBlob: Blob,
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const { left, right, sampleRate, numChannels } = await docWavSangFloat32(wavBlob);
  onProgress?.(2);

  if (typeof Worker !== 'undefined') {
    try {
      const workerBlob = await new Promise<Blob>((resolve, reject) => {
        const worker = new Worker(new URL('../workers/mp3Worker.ts', import.meta.url), {
          type: 'module',
        });
        const cleanup = () => worker.terminate();
        worker.onmessage = (ev: MessageEvent<{ type: string; percent?: number; mp3Buffer?: ArrayBuffer; message?: string }>) => {
          const msg = ev.data;
          if (msg.type === 'progress' && typeof msg.percent === 'number') {
            onProgress?.(msg.percent);
          } else if (msg.type === 'done' && msg.mp3Buffer) {
            onProgress?.(100);
            cleanup();
            resolve(new Blob([msg.mp3Buffer], { type: 'audio/mpeg' }));
          } else if (msg.type === 'error') {
            cleanup();
            reject(new Error(msg.message || 'Lỗi Worker MP3'));
          }
        };
        worker.onerror = () => {
          cleanup();
          reject(new Error('Không khởi tạo được Worker MP3'));
        };

        const leftCopy = left.slice();
        const rightCopy = numChannels === 2 ? right.slice() : null;
        const transfer: Transferable[] = [leftCopy.buffer];
        if (rightCopy) transfer.push(rightCopy.buffer);

        worker.postMessage(
          {
            type: 'encode',
            leftBuffer: leftCopy.buffer,
            rightBuffer: rightCopy ? rightCopy.buffer : null,
            sampleRate,
            numChannels,
            bitrate: 192,
          },
          transfer
        );
      });
      return workerBlob;
    } catch {
      // Fallback sang main-thread chia khối bên dưới
    }
  }

  const totalFrames = left.length;
  const leftI16 = new Int16Array(totalFrames);
  const rightI16 = new Int16Array(totalFrames);
  for (let i = 0; i < totalFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    leftI16[i] = l < 0 ? Math.round(l * 0x8000) : Math.round(l * 0x7fff);
    rightI16[i] = r < 0 ? Math.round(r * 0x8000) : Math.round(r * 0x7fff);
  }

  const encoder = new Mp3Encoder(numChannels, sampleRate, 192);
  const mp3Parts: BlobPart[] = [];
  const blockSize = 1152;
  let blocksDone = 0;

  for (let i = 0; i < totalFrames; i += blockSize) {
    const end = Math.min(totalFrames, i + blockSize);
    const leftChunk = leftI16.subarray(i, end);
    const rightChunk = rightI16.subarray(i, end);
    const encoded =
      numChannels === 1
        ? encoder.encodeBuffer(leftChunk)
        : encoder.encodeBuffer(leftChunk, rightChunk);
    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }
    blocksDone++;
    if (blocksDone % 180 === 0) {
      onProgress?.(Math.min(99, Math.floor((end / Math.max(1, totalFrames)) * 100)));
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }
  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Parts.push(new Uint8Array(flushed));
  }
  onProgress?.(100);

  return new Blob(mp3Parts, { type: 'audio/mpeg' });
}

interface ImportModalProps {
  onClose: () => void;
  onApDungKichBan: (data: KichBanNhapJson) => void;
}

export const ImportScriptModal: React.FC<ImportModalProps> = ({ onClose, onApDungKichBan }) => {
  const [jsonText, setJsonText] = useState(JSON.stringify(KICH_BAN_MAU_JSON, null, 2));
  const [loi, setLoi] = useState<string | null>(null);

  const xuLyNhap = () => {
    try {
      const parsed = JSON.parse(jsonText) as KichBanNhapJson;
      if (!Array.isArray(parsed.loi_thoai) || !Array.isArray(parsed.danh_dau_sfx)) {
        setLoi('JSON cần có trường "loi_thoai" và "danh_dau_sfx" đúng định dạng.');
        return;
      }
      onApDungKichBan(parsed);
      onClose();
    } catch {
      setLoi('Nội dung JSON không hợp lệ. Vui lòng kiểm tra dấu ngoặc hoặc dấu phẩy.');
    }
  };

  const xuLyUploadJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setJsonText(text);
    setLoi(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-xl border border-[#282E3B] bg-[#14171E] p-5 text-slate-100 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold font-display">
              Nhập Kịch Bản / Animatic JSON vào Dòng Thời Gian
            </h2>
            <p className="text-xs text-slate-400">
              Tự động rải rãnh Lời thoại (CIT Voice) và Thẻ đánh dấu SFX đúng mốc thời gian.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E2330]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => {
              setJsonText(JSON.stringify(KICH_BAN_MAU_JSON, null, 2));
              setLoi(null);
            }}
            className="text-xs font-medium text-amber-300 hover:underline"
          >
            Khôi phục kịch bản mẫu chuẩn
          </button>
          <label className="flex items-center gap-1.5 rounded-md border border-[#2B3140] bg-[#1A1F2B] px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer hover:border-amber-500/50">
            <Upload className="w-3.5 h-3.5" />
            <span>Chọn file .json</span>
            <input type="file" accept=".json,application/json" onChange={xuLyUploadJson} className="hidden" />
          </label>
        </div>

        <textarea
          value={jsonText}
          onChange={(e) => {
            setJsonText(e.target.value);
            setLoi(null);
          }}
          rows={12}
          className="w-full rounded-lg border border-[#252A36] bg-[#0C0E12] p-3 text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-500"
        />

        {loi && <p className="text-xs text-rose-400">{loi}</p>}

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-md border border-[#2B3140] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#1A1F2B]"
          >
            Hủy
          </button>
          <button
            onClick={xuLyNhap}
            className="rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            Rải Lên Dòng Thời Gian
          </button>
        </div>
      </div>
    </div>
  );
};

interface ExportModalProps {
  duAn: DuAnThanhAm;
  onClose: () => void;
}

export const ExportMasterModal: React.FC<ExportModalProps> = ({ duAn, onClose }) => {
  const [dangRender, setDangRender] = useState(false);
  const [dangXuatMp3, setDangXuatMp3] = useState(false);
  const [mp3Progress, setMp3Progress] = useState(0);
  const [dangXuatStems, setDangXuatStems] = useState(false);
  const [thongBaoXuat, setThongBaoXuat] = useState<string | null>(null);
  const [ketQua, setKetQua] = useState<{
    wavBlob: Blob;
    lufsTruoc: number;
    lufsSau: number;
    truePeakDb: number;
    peaksJson: {
      ten_du_an: string;
      sample_rate: number;
      do_dai_giay: number;
      chuan_am_luong_lufs: number;
      true_peak_db: number;
      fps_bieu_do: number;
      waveform_peaks: number[];
    };
  } | null>(null);

  const batDauMaster = async () => {
    setDangRender(true);
    setThongBaoXuat(null);
    try {
      const res = await audioEngine.ketXuatMasterWav(duAn);
      setKetQua(res);
    } finally {
      setDangRender(false);
    }
  };

  const slugName =
    duAn.ten_du_an
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'thanh_am_viet';

  const taiMp3Master = async () => {
    if (!ketQua) return;
    setDangXuatMp3(true);
    setMp3Progress(0);
    setThongBaoXuat(null);
    try {
      const mp3Blob = await maHoaMp3TuWavBlob(ketQua.wavBlob, (pct) => setMp3Progress(pct));
      taiXuongFile(mp3Blob, `${slugName}_master_14lufs.mp3`);
      setThongBaoXuat('Đã mã hóa (Web Worker) và tải xuống bản phối MP3 192 kbps.');
    } catch {
      setThongBaoXuat('Không thể mã hóa MP3 trên thiết bị này.');
    } finally {
      setDangXuatMp3(false);
      setMp3Progress(0);
    }
  };

  const taiStemsZip = async () => {
    setDangXuatStems(true);
    setThongBaoXuat(null);
    try {
      const { zipBlob, soRanh } = await audioEngine.ketXuatStemsZip(duAn);
      if (soRanh === 0) {
        setThongBaoXuat('Chưa có rãnh hoạt động nào có clip để xuất Stems.');
        return;
      }
      taiXuongFile(zipBlob, `${slugName}_stems_${soRanh}_ranh.zip`);
      setThongBaoXuat(`Đã đóng gói ${soRanh} rãnh âm thanh riêng biệt (WAV 24-bit) vào file .zip.`);
    } finally {
      setDangXuatStems(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-xl border border-[#282E3B] bg-[#14171E] p-5 text-slate-100 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold font-display">
              Xuất Bản & Chuẩn Hóa Master (-14 LUFS)
            </h2>
            <p className="text-xs text-slate-400">
              Render ngoại tuyến 48kHz / 24-bit WAV, nén MP3 192 kbps, xuất Stems .zip & Kinetic Caption.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E2330]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-lg border border-[#232834] bg-[#0E1117] p-3.5 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-400">Tên dự án</span>
            <span className="font-medium text-slate-100 truncate max-w-[240px]">{duAn.ten_du_an}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Độ dài & Chất lượng</span>
            <span className="font-mono-tabular text-slate-200">
              {duAn.do_dai_giay}s · 24-bit / 48,000 Hz PCM
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Mục tiêu chuẩn hóa</span>
            <span className="font-mono-tabular text-amber-300">-14.0 LUFS (Chuẩn YouTube / Video)</span>
          </div>
        </div>

        {!ketQua ? (
          <div className="space-y-2">
            <button
              onClick={batDauMaster}
              disabled={dangRender}
              className="w-full py-2.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition-colors disabled:opacity-60"
            >
              {dangRender ? 'Đang Render OfflineAudioContext & Chuẩn hóa -14 LUFS...' : 'Bắt đầu Render & Chuẩn hóa'}
            </button>
            <button
              onClick={() => void taiStemsZip()}
              disabled={dangXuatStems}
              className="w-full py-2 rounded-lg border border-[#2B3140] bg-[#181C26] text-xs font-medium text-slate-200 hover:border-amber-500/40 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <FolderArchive className="w-4 h-4 text-emerald-400" />
              <span>{dangXuatStems ? 'Đang render từng rãnh...' : 'Xuất riêng từng rãnh Stems (.zip)'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-300 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Đã hoàn tất Master Offline (BS.1770-4)</span>
              </div>
              <div className="flex items-center gap-2 font-mono-tabular text-slate-200">
                <span>
                  {ketQua.lufsTruoc} → <strong className="text-emerald-300">{ketQua.lufsSau} LUFS</strong>
                </span>
                <span className="rounded bg-[#0E1117] px-1.5 py-0.5 text-[10px] text-amber-300 border border-amber-500/30">
                  TP {ketQua.truePeakDb} dBTP
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                onClick={() => taiXuongFile(ketQua.wavBlob, `${slugName}_master_14lufs.wav`)}
                className="flex items-center justify-between rounded-lg border border-amber-500/50 bg-amber-500/15 px-3.5 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <FileMusic className="w-4 h-4 text-amber-400" />
                  <span>Tải WAV Master (24-bit / 48kHz)</span>
                </span>
                <Download className="w-4 h-4" />
              </button>

              <button
                onClick={() => void taiMp3Master()}
                disabled={dangXuatMp3}
                className="relative overflow-hidden flex items-center justify-between rounded-lg border border-[#2B3140] bg-[#181C26] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-amber-500/50 transition-colors disabled:opacity-75"
              >
                {dangXuatMp3 && (
                  <span
                    className="absolute inset-y-0 left-0 bg-amber-500/20 transition-all duration-150"
                    style={{ width: `${Math.max(4, mp3Progress)}%` }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  <FileAudio className="w-4 h-4 text-amber-300" />
                  <span>
                    {dangXuatMp3
                      ? `Đang nén MP3 trên Worker... ${mp3Progress}%`
                      : 'Tải MP3 Master (192 kbps · Web Worker)'}
                  </span>
                </span>
                <Download className="relative z-10 w-4 h-4" />
              </button>

              <button
                onClick={() => void taiStemsZip()}
                disabled={dangXuatStems}
                className="flex items-center justify-between rounded-lg border border-[#2B3140] bg-[#181C26] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-emerald-400/50 transition-colors disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <FolderArchive className="w-4 h-4 text-emerald-400" />
                  <span>{dangXuatStems ? 'Đang đóng gói Stems...' : 'Tải Từng Rãnh Stems (.zip)'}</span>
                </span>
                <Download className="w-4 h-4" />
              </button>

              <button
                onClick={() =>
                  taiXuongFile(
                    JSON.stringify(ketQua.peaksJson, null, 2),
                    'waveform_peaks.json'
                  )
                }
                className="flex items-center justify-between rounded-lg border border-[#2B3140] bg-[#181C26] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-sky-400/50 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <FileJson className="w-4 h-4 text-sky-400" />
                  <span>Tải waveform_peaks.json (Cho Kinetic Caption)</span>
                </span>
                <Download className="w-4 h-4" />
              </button>

              <button
                onClick={() =>
                  taiXuongFile(JSON.stringify(duAn, null, 2), 'du_an.json')
                }
                className="flex items-center justify-between rounded-lg border border-[#2B3140] bg-[#181C26] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-slate-500 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <FileJson className="w-4 h-4 text-slate-400" />
                  <span>Tải gói dự án du_an.json</span>
                </span>
                <Download className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {thongBaoXuat && (
          <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-3 py-2">
            {thongBaoXuat}
          </p>
        )}
      </div>
    </div>
  );
};
