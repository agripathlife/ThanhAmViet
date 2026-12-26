import React from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { RecoveryDraftInfo } from '../types/openProjectV2';

interface RecoveryBannerProps {
  draft: RecoveryDraftInfo;
  onRestore: () => void;
  onDismiss: () => void;
}

export const RecoveryBanner: React.FC<RecoveryBannerProps> = ({
  draft,
  onRestore,
  onDismiss,
}) => {
  const timeText = (() => {
    try {
      const d = new Date(draft.saved_at);
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch {
      return 'vừa rồi';
    }
  })();

  return (
    <div className="print-hidden flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#2A1914] border-b border-[#FFCD00]/55 text-xs text-slate-100">
      <div className="flex items-center gap-2 min-w-0">
        <AlertTriangle className="w-4 h-4 text-[#FFCD00] shrink-0" />
        <span className="truncate">
          Phát hiện bản nháp chưa lưu của <strong className="text-[#FFCD00]">{draft.title}</strong> lúc{' '}
          <span className="font-mono-tabular">{timeText}</span> (phòng sự cố đóng tab / mất điện).
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onRestore}
          className="flex items-center gap-1 rounded-md bg-[#FFCD00] px-2.5 py-1 text-xs font-bold text-[#1C0F0D] hover:bg-[#FFD933] transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Khôi phục bản nháp</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          title="Bỏ qua bản nháp này"
          className="flex items-center gap-1 rounded-md border border-[#3B302C] bg-[#1A1311] px-2 py-1 text-xs text-slate-300 hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
          <span>Bỏ qua</span>
        </button>
      </div>
    </div>
  );
};
