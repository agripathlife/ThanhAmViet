import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileUp,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

interface PdfReferencePanelProps {
  onClose: () => void;
}

const SAMPLE_IMSLP_URL = `${import.meta.env.BASE_URL}assets/aistudio/IMSLP921712-PMLP1448262-Country_Gardens_42746c1b.pdf`;

export const PdfReferencePanel: React.FC<PdfReferencePanelProps> = ({ onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const renderTaskRef = useRef<{ cancel?: () => void } | null>(null);
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [tenTep, setTenTep] = useState<string>('');
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.1);
  const [loading, setLoading] = useState(false);
  const [loi, setLoi] = useState<string | null>(null);

  const loadPdfFromBuffer = async (buffer: ArrayBuffer, label: string) => {
    setLoading(true);
    setLoi(null);
    try {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
      const doc = await loadingTask.promise;
      const oldTask = loadingTaskRef.current;
      loadingTaskRef.current = loadingTask;
      if (oldTask && oldTask !== loadingTask) {
        void oldTask.destroy();
      }
      setPdfDoc(doc);
      setTenTep(label);
      setNumPages(doc.numPages);
      setPageNum(1);
    } catch (err) {
      setLoi(
        err instanceof Error
          ? `Không đọc được tệp PDF: ${err.message}`
          : 'Không thể mở tệp PDF.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOpenFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const buf = await file.arrayBuffer();
    await loadPdfFromBuffer(buf, file.name);
  };

  const handleLoadSample = async () => {
    setLoading(true);
    setLoi(null);
    try {
      const res = await fetch(SAMPLE_IMSLP_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      await loadPdfFromBuffer(buf, 'Country_Gardens (IMSLP mẫu)');
    } catch (err) {
      setLoading(false);
      setLoi(
        err instanceof Error
          ? `Không nạp được bản mẫu PDF: ${err.message}`
          : 'Không nạp được bản mẫu PDF.'
      );
    }
  };

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    (async () => {
      try {
        renderTaskRef.current?.cancel?.();
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled || !canvasRef.current) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({ canvas, canvasContext: ctx, viewport });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          setLoi('Lỗi hiển thị trang PDF.');
        }
      }
    })();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel?.();
    };
  }, [pdfDoc, pageNum, scale]);

  useEffect(() => {
    return () => {
      renderTaskRef.current?.cancel?.();
      void loadingTaskRef.current?.destroy();
      loadingTaskRef.current = null;
    };
  }, []);

  return (
    <div className="print-hidden flex flex-col h-full bg-[#11141B] border-l border-[#262D3D] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => void handleOpenFile(e)}
        className="hidden"
      />

      {/* Thanh điều khiển PDF đối chiếu */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-2 border-b border-[#232834] bg-[#161A23] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 rounded bg-[#FFCD00] px-2 py-1 text-[11px] font-bold text-[#1C0F0D] hover:bg-[#FFD933] whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Mở PDF</span>
          </button>

          <button
            type="button"
            onClick={() => void handleLoadSample()}
            title="Mở bản nhạc mẫu IMSLP (Country Gardens — 3 trang)"
            className="flex items-center gap-1 rounded border border-[#5F744B]/70 bg-[#1B241A] px-2 py-1 text-[11px] font-medium text-[#C5DBB2] hover:border-[#FFCD00]/60 whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3 text-[#FFCD00]" />
            <span>Mẫu IMSLP</span>
          </button>

          {tenTep && (
            <span className="text-[11px] text-slate-300 truncate max-w-[140px]" title={tenTep}>
              {tenTep}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {numPages > 0 && (
            <>
              <button
                type="button"
                disabled={pageNum <= 1}
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                className="p-1 rounded bg-[#0E1117] border border-[#2A3140] text-slate-200 hover:text-[#FFCD00] disabled:opacity-35"
                title="Trang trước"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono-tabular text-slate-200 px-1">
                {pageNum}/{numPages}
              </span>
              <button
                type="button"
                disabled={pageNum >= numPages}
                onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                className="p-1 rounded bg-[#0E1117] border border-[#2A3140] text-slate-200 hover:text-[#FFCD00] disabled:opacity-35"
                title="Trang sau"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
                className="p-1 rounded bg-[#0E1117] border border-[#2A3140] text-slate-300 hover:text-white"
                title="Thu nhỏ PDF"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-mono-tabular text-slate-400 w-9 text-center">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.4, Number((s + 0.15).toFixed(2))))}
                className="p-1 rounded bg-[#0E1117] border border-[#2A3140] text-slate-300 hover:text-white"
                title="Phóng to PDF"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#232834]"
            title="Đóng khung đối chiếu PDF"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Nội dung PDF */}
      <div className="flex-1 overflow-auto p-3 flex flex-col items-center bg-[#0C0E12]">
        {loi && (
          <div className="w-full rounded-lg border border-[#DA251D]/60 bg-[#2B1515] px-3 py-2 text-xs text-red-200 mb-3">
            {loi}
          </div>
        )}

        {loading && (
          <div className="py-10 text-xs text-[#FFCD00]">Đang nạp bản nhạc PDF cục bộ...</div>
        )}

        {!loading && !pdfDoc && !loi && (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-xs gap-2.5 px-3">
            <p className="text-xs font-semibold text-slate-200">
              Khung đối chiếu Sheet PDF gốc (Local-First)
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Mở PDF từ máy (hoặc bấm <strong className="text-[#C5DBB2]">Mẫu IMSLP</strong>) để xem cạnh Piano Roll / Ký Âm. Khi thấy nốt lệch ô nhịp hoặc sai độ dài, bạn kéo chỉnh trực tiếp ngay bên cạnh.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-md bg-[#FFCD00] px-3 py-1.5 text-xs font-bold text-[#1C0F0D] hover:bg-[#FFD933]"
              >
                Chọn tệp PDF...
              </button>
              <button
                type="button"
                onClick={() => void handleLoadSample()}
                className="rounded-md border border-[#5F744B]/70 bg-[#1B241A] px-3 py-1.5 text-xs font-medium text-[#C5DBB2] hover:border-[#FFCD00]/60"
              >
                Xem mẫu Country Gardens
              </button>
            </div>
          </div>
        )}

        {pdfDoc && (
          <canvas
            ref={canvasRef}
            className="block rounded-xs shadow-2xl bg-white"
          />
        )}
      </div>

      {/* Ghi chú ngắn quy trình */}
      <div className="px-2.5 py-1.5 border-t border-[#232834] bg-[#14171E] text-[10px] text-slate-400 shrink-0">
        Mẹo IMSLP: Dùng <strong className="text-slate-200">Audiveris / MuseScore</strong> chuyển PDF sang <code className="text-[#FFCD00]">.mxl/.musicxml</code> rồi bấm <strong className="text-slate-200">Nhập XML</strong> để tách từng bè ra rãnh riêng.
      </div>
    </div>
  );
};
