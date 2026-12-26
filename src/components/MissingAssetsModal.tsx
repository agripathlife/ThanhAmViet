import React, { useRef, useState } from 'react';
import { AlertTriangle, FolderSearch, CheckCircle2, X } from 'lucide-react';
import { MissingAssetItem } from '../types/openProjectV2';
import { relocateAssetFromFile } from '../storage/projectRepository';

interface MissingAssetsModalProps {
  items: MissingAssetItem[];
  onClose: () => void;
  onRelocated: (assetId: string) => void;
  onThongBao: (msg: string) => void;
}

export const MissingAssetsModal: React.FC<MissingAssetsModalProps> = ({
  items,
  onClose,
  onRelocated,
  onThongBao,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [targetAssetId, setTargetAssetId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const chonTep = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const assetId = targetAssetId;
    e.target.value = '';
    if (!file || !assetId) return;

    setBusyId(assetId);
    try {
      await relocateAssetFromFile(assetId, file);
      onRelocated(assetId);
      onThongBao(`Đã khôi phục tệp âm thanh cho "${assetId}".`);
    } catch (err) {
      onThongBao(err instanceof Error ? err.message : 'Không thể nạp tệp thay thế.');
    } finally {
      setBusyId(null);
      setTargetAssetId(null);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.wav,.flac,.ogg,.mp3,.m4a"
        onChange={(e) => void chonTep(e)}
        className="hidden"
      />
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl border border-[#FFCD00]/45 bg-[#12151C] text-[#ECEFF4] overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#232834] bg-[#161A23]">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#FFCD00] shrink-0" />
            <h2 className="text-sm font-semibold text-slate-100 truncate">
              Báo cáo thiếu tệp âm thanh ({items.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#232834]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
          <p className="text-xs text-slate-300 leading-relaxed">
            Dự án vẫn mở bình thường, nhưng một số tệp mẫu gốc chưa có trong kho OPFS của thiết bị này. Bạn có thể chọn lại tệp gốc từ máy hoặc để ứng dụng tạm giữ im lặng.
          </p>

          {items.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#5F744B]/60 bg-[#1B2418] p-3 text-xs text-[#C5DBB2]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Tất cả tệp âm thanh đã đầy đủ.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((item) => (
                <div
                  key={item.asset_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A3140] bg-[#0F1218] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-100 truncate">{item.label}</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Dùng trong: {item.used_in_tracks.join(', ')} · {item.expected_path}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === item.asset_id}
                    onClick={() => {
                      setTargetAssetId(item.asset_id);
                      inputRef.current?.click();
                    }}
                    className="flex items-center gap-1.5 rounded-md border border-[#FFCD00]/55 bg-[#2A1D12] px-2.5 py-1.5 text-xs font-semibold text-[#FFCD00] hover:bg-[#3A2816] disabled:opacity-50"
                  >
                    <FolderSearch className="w-3.5 h-3.5" />
                    <span>{busyId === item.asset_id ? 'Đang nạp...' : 'Tìm lại tệp'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-4 py-3 border-t border-[#232834] bg-[#141820]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-[#FFCD00] px-3 py-1.5 text-xs font-bold text-[#1C0F0D] hover:bg-[#FFD933]"
          >
            {items.length === 0 ? 'Hoàn tất' : 'Tiếp tục làm việc'}
          </button>
        </div>
      </div>
    </div>
  );
};
