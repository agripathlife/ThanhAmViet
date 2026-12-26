import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Link2,
  Loader2,
  Minimize2,
  QrCode,
  X,
} from 'lucide-react';
import { NotNhacMidi } from '../types/project';
import { CheDoKhoaNhac, SheetPageLayout } from '../audio/sheetNotation';
import {
  SheetPageQrBundle,
  ketXuatAnhTrangSheetKemQr,
  xayDungGoiQrCacTrang,
} from '../audio/sheetImageExporter';
import { taiXuongFile } from '../storage/localStore';

interface SheetQrExportModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  bpm: number;
  timeSignature: '4/4' | '3/4' | '6/8';
  clef: CheDoKhoaNhac;
  pages: SheetPageLayout[];
  sourceNotes: NotNhacMidi[];
  getPageElement: (pageNumber: number) => HTMLElement | null;
}

function slugTenFile(str: string): string {
  return (
    (str || 'ban_nhac')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'ban_nhac'
  );
}

export const SheetQrExportModal: React.FC<SheetQrExportModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  bpm,
  timeSignature,
  clef,
  pages,
  sourceNotes,
  getPageElement,
}) => {
  const [preferUrl, setPreferUrl] = useState(true);
  const [bundles, setBundles] = useState<SheetPageQrBundle[]>([]);
  const [selectedPage, setSelectedPage] = useState(1);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dangTao, setDangTao] = useState(false);
  const [dangTai, setDangTai] = useState(false);
  const [loi, setLoi] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDangTao(true);
    setLoi(null);

    void xayDungGoiQrCacTrang({
      pages,
      sourceNotes,
      title,
      bpm,
      timeSignature,
      clef,
      preferUrl,
    })
      .then((res) => {
        if (cancelled) return;
        setBundles(res);
        setSelectedPage((prev) =>
          res.some((b) => b.pageNumber === prev) ? prev : res[0]?.pageNumber ?? 1
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setLoi(err instanceof Error ? err.message : 'Không đóng gói được dữ liệu QR.');
        }
      })
      .finally(() => {
        if (!cancelled) setDangTao(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, pages, sourceNotes, title, bpm, timeSignature, clef, preferUrl]);

  const activeBundle = bundles.find((b) => b.pageNumber === selectedPage) || bundles[0] || null;

  useEffect(() => {
    if (!open || !activeBundle) {
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;
    setLoi(null);

    const pageEl = getPageElement(activeBundle.pageNumber);
    void ketXuatAnhTrangSheetKemQr({
      pageElement: pageEl,
      bundle: activeBundle,
      subtitle,
      scale: 1.5,
    })
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setPreviewUrl(createdUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoi(err instanceof Error ? err.message : 'Không vẽ được ảnh xem trước.');
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, activeBundle, subtitle, getPageElement]);

  if (!open) return null;

  const taiMotTrang = async (bundle: SheetPageQrBundle) => {
    const pageEl = getPageElement(bundle.pageNumber);
    const blob = await ketXuatAnhTrangSheetKemQr({
      pageElement: pageEl,
      bundle,
      subtitle,
      scale: 2,
    });
    const base = slugTenFile(title || subtitle || 'ban_nhac');
    const fileName =
      bundle.totalPages > 1
        ? `${base}_trang_${bundle.pageNumber}_cua_${bundle.totalPages}_qr.png`
        : `${base}_qr.png`;
    taiXuongFile(blob, fileName);
  };

  const handleTaiTrangNay = async () => {
    if (!activeBundle) return;
    setDangTai(true);
    setLoi(null);
    try {
      await taiMotTrang(activeBundle);
    } catch (err) {
      setLoi(err instanceof Error ? err.message : 'Xuất ảnh PNG thất bại.');
    } finally {
      setDangTai(false);
    }
  };

  const handleTaiTatCa = async () => {
    if (!bundles.length) return;
    setDangTai(true);
    setLoi(null);
    try {
      for (let i = 0; i < bundles.length; i++) {
        await taiMotTrang(bundles[i]);
        if (i < bundles.length - 1) {
          await new Promise((r) => window.setTimeout(r, 260));
        }
      }
    } catch (err) {
      setLoi(err instanceof Error ? err.message : 'Xuất loạt ảnh PNG thất bại.');
    } finally {
      setDangTai(false);
    }
  };

  return (
    <div className="print-hidden fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-xs">
      <div className="flex flex-col w-full max-w-4xl max-h-[92vh] rounded-xl border border-[#FFCD00]/45 bg-[#14171E] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#252A36] bg-[#191D27] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <QrCode className="w-5 h-5 text-[#FFCD00] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#FFCD00] truncate">
                Xuất ảnh Sheet kèm mã QR ({bundles.length} trang)
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Mỗi trang là 1 ảnh PNG + 1 mã QR riêng · Quét từng trang hoặc kéo cả bộ vào app để tự ghép
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#252A36]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
          {/* Cột trái: chọn chế độ mã hóa & danh sách trang */}
          <div className="w-full md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-[#252A36] p-3 flex flex-col gap-3 overflow-y-auto bg-[#11141B]">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-300">Chế độ mã QR</p>
              <div className="grid grid-cols-2 gap-1 bg-[#0C0E12] p-0.5 rounded-md border border-[#252A36]">
                <button
                  type="button"
                  onClick={() => setPreferUrl(true)}
                  className={`flex items-center justify-center gap-1 rounded px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    preferUrl
                      ? 'bg-[#FFCD00] text-[#1C0F0D]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Link #s=</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreferUrl(false)}
                  className={`flex items-center justify-center gap-1 rounded px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    !preferUrl
                      ? 'bg-[#4B5E3B] text-[#FFCD00]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Nén TAV1</span>
                </button>
              </div>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                {preferUrl
                  ? 'Camera điện thoại quét thẳng ảnh sẽ mở Thanh Âm Việt và nạp ngay trang đó (dữ liệu nằm sau dấu #, không gửi server).'
                  : 'Chuỗi TAV1 nén gọn tối đa (tiết kiệm ~30% ký tự cho trang dày nốt); dùng kéo/nhập ảnh trực tiếp trong ứng dụng.'}
              </p>
            </div>

            <div className="space-y-1.5 flex-1">
              <p className="text-[11px] font-semibold text-slate-300">Danh sách trang ảnh</p>
              {dangTao && (
                <div className="flex items-center gap-2 text-xs text-[#FFCD00] py-3">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang đóng gói từng trang...</span>
                </div>
              )}
              <div className="space-y-1.5">
                {bundles.map((b) => {
                  const isSel = b.pageNumber === activeBundle?.pageNumber;
                  const level = b.encoded.level;
                  return (
                    <button
                      key={b.pageNumber}
                      type="button"
                      onClick={() => setSelectedPage(b.pageNumber)}
                      className={`w-full text-left rounded-lg border px-2.5 py-2 transition-colors ${
                        isSel
                          ? 'border-[#FFCD00] bg-[#242014]'
                          : 'border-[#252A36] bg-[#161A23] hover:border-[#3A4358]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-100">
                          Trang {b.pageNumber}/{b.totalPages}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                            level === 'tot'
                              ? 'text-[#9FC084]'
                              : level === 'hoi_day'
                              ? 'text-[#FFCD00]'
                              : 'text-rose-300'
                          }`}
                        >
                          {level === 'tot' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {level === 'tot'
                            ? 'Quét tốt'
                            : level === 'hoi_day'
                            ? 'Hơi dày'
                            : 'Quá tải'}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">
                        Ô {b.startMeasure}–{b.endMeasure} · {b.notes.length} nốt ·{' '}
                        {b.encoded.rawBytes}B ({b.encoded.charLength} ký tự)
                      </p>
                      {level === 'qua_tai' && preferUrl && (
                        <p className="text-[10px] text-rose-300 mt-1">
                          Trang này quá dày — thử chuyển sang <strong>Nén TAV1</strong> hoặc bớt nốt.
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-[#5F744B]/50 bg-[#172017] px-2.5 py-2 text-[10px] text-[#C5DBB2] leading-relaxed">
              Mẹo nhẹ máy: Khi kéo cả {bundles.length > 1 ? `${bundles.length} ảnh` : 'ảnh'} này ngược lại vào ứng dụng, app chỉ đọc QR trong RAM rồi ghép nốt và bỏ ảnh ngay — không lưu rác vào trình duyệt.
            </div>
          </div>

          {/* Cột phải: xem trước ảnh xuất */}
          <div className="flex-1 overflow-auto p-3 sm:p-4 bg-[#0C0E12] flex flex-col items-center justify-start gap-2">
            {loi && (
              <div className="w-full rounded-lg border border-[#DA251D]/60 bg-[#2B1515] px-3 py-2 text-xs text-red-200">
                {loi}
              </div>
            )}
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={`Xem trước trang ${activeBundle?.pageNumber ?? 1}`}
                className="max-w-full w-auto max-h-[64vh] rounded-xs shadow-2xl border border-[#2B3140] bg-white"
              />
            ) : (
              <div className="h-64 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                <ImageIcon className="w-6 h-6 text-[#FFCD00]/70" />
                <span>Đang dựng ảnh PNG sắc nét kèm mã QR...</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[#252A36] bg-[#191D27] shrink-0">
          <span className="text-[11px] text-slate-400 font-mono-tabular">
            {activeBundle
              ? `Mã bài: ${activeBundle.payload.songId} · Xuất PNG 2× (1588px ngang)`
              : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#2B3140] bg-[#14171E] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!activeBundle || dangTai}
              onClick={() => void handleTaiTrangNay()}
              className="flex items-center gap-1.5 rounded-md border border-[#FFCD00]/60 bg-[#252116] px-3 py-1.5 text-xs font-semibold text-[#FFCD00] hover:bg-[#FFCD00] hover:text-[#1C0F0D] disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải trang {activeBundle?.pageNumber ?? 1}</span>
            </button>
            {bundles.length > 1 && (
              <button
                type="button"
                disabled={!bundles.length || dangTai}
                onClick={() => void handleTaiTatCa()}
                className="flex items-center gap-1.5 rounded-md bg-[#DA251D] border border-[#FFCD00]/60 px-3.5 py-1.5 text-xs font-bold text-[#FFCD00] hover:bg-[#B91C1C] disabled:opacity-40"
              >
                {dangTai ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Tải tất cả {bundles.length} ảnh PNG</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
