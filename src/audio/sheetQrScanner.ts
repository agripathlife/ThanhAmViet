import jsQR from 'jsqr';
import {
  MergedSheetResult,
  TavSheetPagePayload,
  ghepCacTrangSheet,
  giaiMaChuoiQrSheet,
} from './sheetQrCodec';

export interface QrImageScanReport {
  songs: MergedSheetResult[];
  decodedFileCount: number;
  failedFiles: string[];
  rawTotalFiles: number;
}

function loadTempImage(file: File): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, cleanup: () => URL.revokeObjectURL(url) });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Không đọc được ảnh "${file.name}".`));
    };
    img.src = url;
  });
}

function scanRegion(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dw: number,
  dh: number
): string | null {
  canvas.width = Math.max(1, Math.floor(dw));
  canvas.height = Math.max(1, Math.floor(dh));
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const hit = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return hit?.data || null;
}

/**
 * Quét mã QR bản nhạc (`#s=...` hoặc `TAV1:...`) từ 1 tệp ảnh trong RAM rồi giải phóng ngay canvas/URL.
 * Không lưu ảnh vào IndexedDB hay OPFS để tránh phình bộ nhớ cục bộ.
 */
export async function quetQrTuMotAnh(file: File): Promise<TavSheetPagePayload | null> {
  const { img, cleanup } = await loadTempImage(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  try {
    if (!ctx || !img.naturalWidth || !img.naturalHeight) return null;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;

    // Lượt 1: Quét nhanh vùng chân trang (38% dưới cùng) nơi đặt QR mặc định
    const cropY = Math.floor(nh * 0.62);
    const cropH = nh - cropY;
    const bottomScale = Math.min(1.5, 1400 / Math.max(nw, cropH));
    const bottomHit = scanRegion(
      canvas,
      ctx,
      img,
      0,
      cropY,
      nw,
      cropH,
      nw * bottomScale,
      cropH * bottomScale
    );
    if (bottomHit) {
      const parsed = await giaiMaChuoiQrSheet(bottomHit);
      if (parsed) return parsed;
    }

    // Lượt 2: Quét toàn ảnh thu vừa 1400px (bắt ảnh chụp lại hoặc cắt sát mã QR)
    const fitScale = Math.min(1, 1400 / Math.max(nw, nh));
    const fullHit = scanRegion(
      canvas,
      ctx,
      img,
      0,
      0,
      nw,
      nh,
      nw * fitScale,
      nh * fitScale
    );
    if (fullHit) {
      const parsed = await giaiMaChuoiQrSheet(fullHit);
      if (parsed) return parsed;
    }

    // Lượt 3: Quét toàn ảnh nguyên độ phân giải (nếu kích thước hợp lý)
    if (fitScale < 0.99 && Math.max(nw, nh) <= 2600) {
      const rawHit = scanRegion(canvas, ctx, img, 0, 0, nw, nh, nw, nh);
      if (rawHit) {
        const parsed = await giaiMaChuoiQrSheet(rawHit);
        if (parsed) return parsed;
      }
    }

    // Lượt 4: Thử góc phải dưới (25%–55% bề ngang phải, 30% dưới) cho QR bị nén mạnh
    const cornerX = Math.floor(nw * 0.5);
    const cornerW = nw - cornerX;
    const cornerY = Math.floor(nh * 0.7);
    const cornerH = nh - cornerY;
    const cornerScale = Math.min(2, 900 / Math.max(cornerW, cornerH));
    const cornerHit = scanRegion(
      canvas,
      ctx,
      img,
      cornerX,
      cornerY,
      cornerW,
      cornerH,
      cornerW * cornerScale,
      cornerH * cornerScale
    );
    if (cornerHit) {
      const parsed = await giaiMaChuoiQrSheet(cornerHit);
      if (parsed) return parsed;
    }

    return null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    cleanup();
  }
}

/**
 * Quét hàng loạt 1 hoặc nhiều ảnh bản nhạc (VD 3 trang của cùng 1 bài).
 * Tự gom theo `songId`, sắp xếp đúng thứ tự trang và ghép nốt liền mạch.
 */
export async function quetVaGhepNhieuAnhQr(files: File[]): Promise<QrImageScanReport> {
  const groups = new Map<string, TavSheetPagePayload[]>();
  const failedFiles: string[] = [];
  let decodedFileCount = 0;

  for (const file of files) {
    try {
      const payload = await quetQrTuMotAnh(file);
      if (!payload) {
        failedFiles.push(file.name);
        continue;
      }
      decodedFileCount++;
      const list = groups.get(payload.songId) || [];
      list.push(payload);
      groups.set(payload.songId, list);
    } catch {
      failedFiles.push(file.name);
    }
  }

  const songs = Array.from(groups.values()).map((list) => ghepCacTrangSheet(list));
  return {
    songs,
    decodedFileCount,
    failedFiles,
    rawTotalFiles: files.length,
  };
}
