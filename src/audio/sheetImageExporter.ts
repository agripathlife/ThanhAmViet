import QRCode from 'qrcode';
import { NotNhacMidi } from '../types/project';
import {
  A4_PAGE_HEIGHT,
  A4_PAGE_WIDTH,
  CheDoKhoaNhac,
  SheetPageLayout,
} from './sheetNotation';
import {
  EncodedSheetQrResult,
  TavSheetPagePayload,
  maHoaTrangSheetRaQr,
  taoSongIdNgan,
} from './sheetQrCodec';

export interface SheetPageQrBundle {
  pageNumber: number;
  totalPages: number;
  startMeasure: number;
  endMeasure: number;
  beatOffset: number;
  beatEnd: number;
  notes: NotNhacMidi[];
  payload: TavSheetPagePayload;
  encoded: EncodedSheetQrResult;
}

/**
 * Tách danh sách nốt nguồn của cả clip thành từng trang tương ứng với bố cục A4 hiện tại.
 * Mỗi nốt thuộc về ĐÚNG 1 trang (trang chứa điểm bắt đầu của nốt đó) để khi ghép lại không bị nhân đôi.
 */
export async function xayDungGoiQrCacTrang(params: {
  pages: SheetPageLayout[];
  sourceNotes: NotNhacMidi[];
  title: string;
  bpm: number;
  timeSignature: '4/4' | '3/4' | '6/8';
  clef: CheDoKhoaNhac;
  preferUrl: boolean;
  songId?: string;
}): Promise<SheetPageQrBundle[]> {
  const songId = params.songId || taoSongIdNgan();
  const totalPages = params.pages.length;
  const bundles: SheetPageQrBundle[] = [];

  for (let i = 0; i < params.pages.length; i++) {
    const page = params.pages[i];
    const allMeasures = page.systems.flatMap((s) => s.measures);
    if (allMeasures.length === 0) continue;

    const firstM = allMeasures[0];
    const lastM = allMeasures[allMeasures.length - 1];
    const beatOffset = firstM.startBeat;
    const beatEnd = lastM.startBeat + lastM.durationBeats;

    const isLast = i === params.pages.length - 1;
    const pageNotes = params.sourceNotes
      .filter((n) => {
        if (n.vi_tri_phach < beatOffset - 0.001) return false;
        if (isLast) return true;
        return n.vi_tri_phach < beatEnd - 0.001;
      })
      .map((n) => ({
        ...n,
        vi_tri_phach: Number(Math.max(0, n.vi_tri_phach - beatOffset).toFixed(4)),
      }));

    const payload: TavSheetPagePayload = {
      songId,
      title: params.title || 'Thanh Âm Việt',
      bpm: params.bpm,
      timeSignature: params.timeSignature,
      clef: params.clef,
      pageNumber: page.pageNumber,
      totalPages,
      beatOffset,
      notes: pageNotes,
    };

    const encoded = await maHoaTrangSheetRaQr(payload, { preferUrl: params.preferUrl });

    bundles.push({
      pageNumber: page.pageNumber,
      totalPages,
      startMeasure: firstM.measureNumber,
      endMeasure: lastM.measureNumber,
      beatOffset,
      beatEnd,
      notes: pageNotes,
      payload,
      encoded,
    });
  }

  return bundles;
}

function taiAnhTuSvgElement(svgEl: SVGSVGElement): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    // Đảm bảo SVG giữ kích thước thật khi rasterize lên canvas
    const w =
      Number(clone.getAttribute('width')) ||
      svgEl.getBoundingClientRect().width ||
      698;
    const h =
      Number(clone.getAttribute('height')) ||
      svgEl.getBoundingClientRect().height ||
      110;
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));

    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không vẽ được hệ khuông SVG sang ảnh.'));
    };
    img.src = url;
  });
}

function veTextCatDong(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
) {
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let s = text;
  while (s.length > 2 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  ctx.fillText(`${s}…`, x, y);
}

/**
 * Kết xuất 1 trang Sheet A4 thành ảnh PNG sắc nét (2x scale) có đính kèm mã QR chuẩn tương phản đen/trắng ở chân trang.
 */
export async function ketXuatAnhTrangSheetKemQr(params: {
  pageElement: HTMLElement | null;
  bundle: SheetPageQrBundle;
  subtitle?: string;
  scale?: number;
}): Promise<Blob> {
  const { pageElement, bundle, subtitle } = params;
  const scale = params.scale ?? 2;

  const width = A4_PAGE_WIDTH;
  const svgs = pageElement
    ? Array.from(pageElement.querySelectorAll('svg[data-sheet-svg]')) as SVGSVGElement[]
    : [];

  // Đo chiều cao các hệ khuông để căn vừa 1 trang A4 gọn đẹp
  const systemImages: Array<{ img: HTMLImageElement; w: number; h: number }> = [];
  for (const svg of svgs) {
    const rectW = Number(svg.getAttribute('width')) || svg.getBoundingClientRect().width || 698;
    const rectH = Number(svg.getAttribute('height')) || svg.getBoundingClientRect().height || 104;
    const img = await taiAnhTuSvgElement(svg);
    systemImages.push({ img, w: rectW, h: rectH });
  }

  const padX = 48;
  const headerH = bundle.pageNumber === 1 ? 102 : 52;
  const systemGap = 12;
  const bodyH =
    systemImages.length > 0
      ? systemImages.reduce((sum, s) => sum + s.h, 0) +
        Math.max(0, systemImages.length - 1) * systemGap
      : 180;
  const footerQrBoxH = 196;
  const height = Math.max(A4_PAGE_HEIGHT, headerH + bodyH + footerQrBoxH + 80);

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không khởi tạo được Canvas 2D.');
  ctx.scale(scale, scale);

  // Nền giấy trắng tuyệt đối để in & quét QR rõ nhất
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Viền màu nhấn mảnh ở đỉnh trang (vàng cờ – đỏ son)
  ctx.fillStyle = '#DA251D';
  ctx.fillRect(0, 0, width, 6);
  ctx.fillStyle = '#FFCD00';
  ctx.fillRect(0, 6, width, 3);

  // Header
  let cursorY = 36;
  if (bundle.pageNumber === 1) {
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.font = '700 24px "Segoe UI", system-ui, sans-serif';
    veTextCatDong(ctx, bundle.payload.title || 'Thanh Âm Việt', width / 2, cursorY + 12, width - padX * 2);

    if (subtitle && subtitle !== bundle.payload.title) {
      ctx.fillStyle = '#4B5563';
      ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
      veTextCatDong(ctx, subtitle, width / 2, cursorY + 32, width - padX * 2);
    }

    ctx.fillStyle = '#374151';
    ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`♩ = ${Math.round(bundle.payload.bpm)} BPM`, padX, cursorY + 56);
    ctx.textAlign = 'center';
    const clefText =
      bundle.payload.clef === 'grand'
        ? 'Grand Staff (Sol + Fa)'
        : bundle.payload.clef === 'fa'
        ? 'Khóa Fa'
        : 'Khóa Sol';
    ctx.fillText(`Nhịp ${bundle.payload.timeSignature} · ${clefText}`, width / 2, cursorY + 56);
    ctx.textAlign = 'right';
    ctx.fillText('Thanh Âm Việt', width - padX, cursorY + 56);

    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, cursorY + 68);
    ctx.lineTo(width - padX, cursorY + 68);
    ctx.stroke();

    cursorY = headerH + 22;
  } else {
    ctx.fillStyle = '#374151';
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    veTextCatDong(ctx, bundle.payload.title, padX, cursorY + 4, width - padX * 2 - 120);
    ctx.textAlign = 'right';
    ctx.font = '500 11px ui-monospace, monospace';
    ctx.fillText(`Trang ${bundle.pageNumber}/${bundle.totalPages}`, width - padX, cursorY + 4);

    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, cursorY + 14);
    ctx.lineTo(width - padX, cursorY + 14);
    ctx.stroke();

    cursorY = headerH + 20;
  }

  // Các hệ khuông nhạc SVG
  ctx.textAlign = 'left';
  for (const s of systemImages) {
    ctx.drawImage(s.img, padX, cursorY, Math.min(s.w, width - padX * 2), s.h);
    cursorY += s.h + systemGap;
  }

  // Chân trang chứa hộp QR sắc nét (nền trắng 100%, không hoa văn chìm)
  const footerTopY = height - footerQrBoxH - 22;
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, footerTopY);
  ctx.lineTo(width - padX, footerTopY);
  ctx.stroke();

  const qrSize = 152;
  const qrX = width - padX - qrSize;
  const qrY = footerTopY + 18;

  // Vẽ QR bằng canvas riêng rồi dán vào (luôn đảm bảo errorCorrectionLevel: 'M' & margin 4)
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, bundle.encoded.code, {
    errorCorrectionLevel: 'M',
    margin: 4,
    width: qrSize * scale,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });

  // Nền trắng & viền nhẹ quanh QR
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);
  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 1;
  ctx.strokeRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  // Giải phóng ngay canvas phụ
  qrCanvas.width = 0;
  qrCanvas.height = 0;

  // Thông tin hướng dẫn bên trái mã QR
  const infoX = padX;
  const infoMaxW = qrX - padX - 24;
  ctx.textAlign = 'left';

  ctx.fillStyle = '#B91C1C';
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('MÃ QR BẢN NHẠC — THANH ÂM VIỆT', infoX, qrY + 22);

  ctx.fillStyle = '#111827';
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  veTextCatDong(
    ctx,
    `Trang ${bundle.pageNumber}/${bundle.totalPages} · Ô nhịp ${bundle.startMeasure}–${bundle.endMeasure} · ${bundle.notes.length} nốt`,
    infoX,
    qrY + 46,
    infoMaxW
  );

  ctx.fillStyle = '#4B5563';
  ctx.font = '400 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    bundle.encoded.isUrl
      ? '• Quét bằng camera điện thoại để mở & nghe ngay trang này.'
      : '• Mã nén tối đa (TAV1): mở hoặc kéo ảnh vào ứng dụng để nạp nốt.',
    infoX,
    qrY + 72
  );
  ctx.fillText(
    bundle.totalPages > 1
      ? `• Bài gồm ${bundle.totalPages} ảnh: kéo cả ${bundle.totalPages} ảnh vào Thanh Âm Việt để tự ghép liền mạch.`
      : '• Kéo thả ảnh này vào Thanh Âm Việt để nhập lại nốt (không lưu ảnh rác).',
    infoX,
    qrY + 92
  );

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(
    `ID: ${bundle.payload.songId} · ${bundle.encoded.rawBytes}B nén · ${bundle.payload.bpm} BPM · ${bundle.payload.timeSignature}`,
    infoX,
    qrY + 124
  );

  ctx.fillStyle = '#9CA3AF';
  ctx.font = '400 10px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    'Gợi ý khi chia sẻ: Gửi ảnh PNG/HD để mã QR giữ độ nét tối đa.',
    infoX,
    qrY + 144
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Không thể xuất PNG.'))),
      'image/png'
    );
  });

  // Dọn bộ nhớ canvas ngay sau khi tạo Blob
  canvas.width = 0;
  canvas.height = 0;
  return blob;
}
