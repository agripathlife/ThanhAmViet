import { DANH_MUC_GOI_LOI, DANH_SACH_GOI_MO_RONG } from '../audio/corePackCatalog';
import { maHoaWav24Bit } from '../audio/audioEngine';
import { DuAnThanhAm } from '../types/project';
import {
  DanhMucAmThanhJson,
  MucDanhMucAmThanh,
  NhomAmThanh,
  ThamSoSynthPreset,
  ThongTinGoiMoRong,
} from '../types/soundCatalog';
import { giaiNenFileZip, taoFileZip, ZipEntryInput } from './zipHelper';

const DB_NAME = 'thanh_am_viet_catalog_db';
const DB_VERSION = 1;
const STORE_CATALOG = 'danh_muc_am_thanh';
const STORE_FILE_HANDLES = 'tep_gan_ngoai';
const STORE_OPFS_FALLBACK = 'bo_nho_tep_am';

function openCatalogDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG, { keyPath: 'ma_am' });
      }
      if (!db.objectStoreNames.contains(STORE_FILE_HANDLES)) {
        db.createObjectStore(STORE_FILE_HANDLES, { keyPath: 'ma_am' });
      }
      if (!db.objectStoreNames.contains(STORE_OPFS_FALLBACK)) {
        db.createObjectStore(STORE_OPFS_FALLBACK);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function boDauTiengViet(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export function taoTheTimKiemTuTen(ten: string): string[] {
  return Array.from(
    new Set(
      boDauTiengViet(ten)
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 2)
    )
  );
}

// Render một ThamSoSynthPreset ra AudioBuffer stereo 48kHz để lưu vào Gói Mở Rộng OPFS
export function renderSynthPresetOffline(
  preset: ThamSoSynthPreset,
  thoiLuongMs: number,
  sampleRate = 48000
): AudioBuffer {
  const durSec = Math.max(0.15, thoiLuongMs / 1000);
  const length = Math.floor(durSec * sampleRate);
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate });
  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  const { adsr, bo_loc, tan_so_co_ban_hz, tan_so_ket_thuc_hz, loai_song, boi_am, bien_do_rung_tan, toc_do_rung_hz } =
    preset;

  let phase = 0;
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
  let lpStateL = 0;
  let lpStateR = 0;
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return ((seed - 1) / 2147483646) * 2 - 1;
  };

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const progress = t / durSec;

    // Đường bao ADSR
    const att = Math.max(0.003, adsr.bat_giay);
    const dec = Math.max(0.01, adsr.giam_giay);
    const rel = Math.max(0.02, adsr.tat_giay);
    const sustainStart = att + dec;
    const relStart = Math.max(sustainStart, durSec - rel);

    let env = adsr.ngan_muc;
    if (t < att) {
      env = t / att;
    } else if (t < sustainStart) {
      env = 1 - ((t - att) / dec) * (1 - adsr.ngan_muc);
    } else if (t >= relStart) {
      env = adsr.ngan_muc * Math.max(0, 1 - (t - relStart) / rel);
    }

    // Quét tần số + rung tần (Vibrato)
    const fBase = tan_so_ket_thuc_hz
      ? tan_so_co_ban_hz + (tan_so_ket_thuc_hz - tan_so_co_ban_hz) * progress
      : tan_so_co_ban_hz;
    const vib =
      bien_do_rung_tan && toc_do_rung_hz
        ? Math.sin(2 * Math.PI * toc_do_rung_hz * t) * bien_do_rung_tan
        : 0;
    const freq = Math.max(20, fBase + vib);
    phase += (2 * Math.PI * freq) / sampleRate;

    let raw = 0;
    if (loai_song === 'noise_white') {
      raw = rand();
    } else if (loai_song === 'noise_pink') {
      const w = rand();
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.95 * b2 + w * 0.048;
      b3 = 0.85 * b3 + w * 0.09;
      raw = (b0 + b1 + b2 + b3) * 0.45;
    } else {
      const harmonics = boi_am && boi_am.length > 0 ? boi_am : [1];
      for (let h = 0; h < harmonics.length; h++) {
        const p = phase * (h + 1);
        let s = 0;
        if (loai_song === 'sine') s = Math.sin(p);
        else if (loai_song === 'triangle') s = (2 / Math.PI) * Math.asin(Math.sin(p));
        else if (loai_song === 'square') s = Math.sin(p) >= 0 ? 0.75 : -0.75;
        else s = ((p / Math.PI) % 2) - 1;
        raw += s * harmonics[h];
      }
      raw /= harmonics.reduce((a, b) => a + b, 0);
    }

    // Bộ lọc đơn giản (1-pole sweep)
    const cutoff = bo_loc.tan_so_cat_ket_thuc
      ? bo_loc.tan_so_cat + (bo_loc.tan_so_cat_ket_thuc - bo_loc.tan_so_cat) * progress
      : bo_loc.tan_so_cat;
    const alpha = Math.min(0.95, Math.max(0.02, (2 * Math.PI * cutoff) / sampleRate));
    lpStateL = lpStateL + alpha * (raw - lpStateL);
    lpStateR = lpStateR + alpha * (raw * 0.97 - lpStateR);

    const outL = bo_loc.loai === 'highpass' ? raw - lpStateL : lpStateL;
    const outR = bo_loc.loai === 'highpass' ? raw - lpStateR : lpStateR;

    chL[i] = Math.tanh(outL * env * 1.1) * 0.75;
    chR[i] = Math.tanh(outR * env * 1.1) * 0.75;
  }

  return buffer;
}

class GoiAmThanhManagerService {
  // Đọc/ghi tệp nhị phân vào OPFS (có fallback IndexedDB cho trình duyệt hạn chế)
  public async ghiTepOPFS(duongDanTuongDoi: string, bytes: ArrayBuffer | Uint8Array): Promise<void> {
    const clean = duongDanTuongDoi.replace(/^\/+/, '');
    const arrBuf =
      bytes instanceof Uint8Array
        ? (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
        : bytes;

    if ('storage' in navigator && 'getDirectory' in navigator.storage) {
      try {
        const root = await navigator.storage.getDirectory();
        const parts = clean.split('/').filter(Boolean);
        let dir = root;
        for (let i = 0; i < parts.length - 1; i++) {
          dir = await dir.getDirectoryHandle(parts[i], { create: true });
        }
        const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
        const writable = await fh.createWritable();
        await writable.write(arrBuf);
        await writable.close();
        return;
      } catch {
        // Fallback IndexedDB
      }
    }

    const db = await openCatalogDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_OPFS_FALLBACK, 'readwrite');
      tx.objectStore(STORE_OPFS_FALLBACK).put(arrBuf, clean);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  public async docTepOPFS(duongDanTuongDoi: string): Promise<ArrayBuffer | null> {
    const clean = duongDanTuongDoi.replace(/^\/+/, '');
    if ('storage' in navigator && 'getDirectory' in navigator.storage) {
      try {
        const root = await navigator.storage.getDirectory();
        const parts = clean.split('/').filter(Boolean);
        let dir = root;
        for (let i = 0; i < parts.length - 1; i++) {
          dir = await dir.getDirectoryHandle(parts[i]);
        }
        const fh = await dir.getFileHandle(parts[parts.length - 1]);
        const file = await fh.getFile();
        return await file.arrayBuffer();
      } catch {
        // Thử fallback IndexedDB
      }
    }

    try {
      const db = await openCatalogDB();
      return await new Promise<ArrayBuffer | null>((resolve, reject) => {
        const tx = db.transaction(STORE_OPFS_FALLBACK, 'readonly');
        const req = tx.objectStore(STORE_OPFS_FALLBACK).get(clean);
        req.onsuccess = () => resolve((req.result as ArrayBuffer) || null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  public async xoaTepOPFS(duongDanTuongDoi: string): Promise<void> {
    const clean = duongDanTuongDoi.replace(/^\/+/, '');
    if ('storage' in navigator && 'getDirectory' in navigator.storage) {
      try {
        const root = await navigator.storage.getDirectory();
        const parts = clean.split('/').filter(Boolean);
        let dir = root;
        for (let i = 0; i < parts.length - 1; i++) {
          dir = await dir.getDirectoryHandle(parts[i]);
        }
        await dir.removeEntry(parts[parts.length - 1]);
      } catch {
        // ignore
      }
    }
    try {
      const db = await openCatalogDB();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_OPFS_FALLBACK, 'readwrite');
        tx.objectStore(STORE_OPFS_FALLBACK).delete(clean);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // ignore
    }
  }

  // Quản lý danh_muc_am_thanh.json trong IndexedDB
  public async layDanhMucMoRongVaCaNhan(): Promise<MucDanhMucAmThanh[]> {
    try {
      const db = await openCatalogDB();
      return await new Promise<MucDanhMucAmThanh[]>((resolve) => {
        const tx = db.transaction(STORE_CATALOG, 'readonly');
        const req = tx.objectStore(STORE_CATALOG).getAll();
        req.onsuccess = () => resolve((req.result as MucDanhMucAmThanh[]) || []);
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  public async layToanBoDanhMuc(): Promise<MucDanhMucAmThanh[]> {
    const extra = await this.layDanhMucMoRongVaCaNhan();
    const map = new Map<string, MucDanhMucAmThanh>();
    for (const item of DANH_MUC_GOI_LOI) map.set(item.ma_am, item);
    for (const item of extra) map.set(item.ma_am, item);
    return Array.from(map.values());
  }

  public async luuMucDanhMuc(item: MucDanhMucAmThanh): Promise<void> {
    const db = await openCatalogDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CATALOG, 'readwrite');
      tx.objectStore(STORE_CATALOG).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  public async xoaMucDanhMuc(maAm: string): Promise<void> {
    const db = await openCatalogDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_CATALOG, 'readwrite');
      tx.objectStore(STORE_CATALOG).delete(maAm);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  public async xuatDanhMucJson(): Promise<DanhMucAmThanhJson> {
    const list = await this.layToanBoDanhMuc();
    return {
      phien_ban_schema: '1.0',
      ngay_cap_nhat: new Date().toISOString(),
      danh_sach: list,
    };
  }

  // Tải Gói Mở Rộng chính thức (Vu_Tru, Thien_Nhien, Nhac_Cu_Dan_Toc, Am_Thanh_Do_Thi) vào OPFS
  public async taiGoiMoRong(
    maGoi: ThongTinGoiMoRong['ma_goi'],
    onTienDo?: (percent: number) => void
  ): Promise<MucDanhMucAmThanh[]> {
    const pack = DANH_SACH_GOI_MO_RONG.find((p) => p.ma_goi === maGoi);
    if (!pack) throw new Error(`Không tìm thấy gói mở rộng: ${maGoi}`);

    const added: MucDanhMucAmThanh[] = [];
    for (let i = 0; i < pack.cac_muc_mau.length; i++) {
      const m = pack.cac_muc_mau[i];
      const audioBuf = renderSynthPresetOffline(m.synth_cong_thuc, m.thoi_luong_ms, 48000);
      const wavBlob = maHoaWav24Bit(audioBuf);
      const arrBuf = await wavBlob.arrayBuffer();
      const opfsPath = `goi_mo_rong/${pack.ma_goi}/${m.ma_am}.wav`;

      await this.ghiTepOPFS(opfsPath, arrBuf);

      const entry: MucDanhMucAmThanh = {
        ma_am: m.ma_am,
        ten_hien_thi: m.ten_hien_thi,
        loai: 'mau_am',
        nhom: m.nhom,
        the_tim_kiem: m.the_tim_kiem,
        nguon: 'goi_mo_rong',
        duong_dan_hoac_tham_so: `opfs://${opfsPath}`,
        thoi_luong_ms: m.thoi_luong_ms,
        mo_ta: `${m.mo_ta} (Lưu ngoại tuyến OPFS)`,
        ma_goi: pack.ma_goi,
        kich_thuoc_bytes: arrBuf.byteLength,
      };
      await this.luuMucDanhMuc(entry);
      added.push(entry);
      onTienDo?.(Math.round(((i + 1) / pack.cac_muc_mau.length) * 100));
    }
    return added;
  }

  public async goGoiMoRong(maGoi: ThongTinGoiMoRong['ma_goi']): Promise<void> {
    const extra = await this.layDanhMucMoRongVaCaNhan();
    const targets = extra.filter((m) => m.nguon === 'goi_mo_rong' && m.ma_goi === maGoi);
    for (const item of targets) {
      if (typeof item.duong_dan_hoac_tham_so === 'string' && item.duong_dan_hoac_tham_so.startsWith('opfs://')) {
        await this.xoaTepOPFS(item.duong_dan_hoac_tham_so.replace('opfs://', ''));
      }
      await this.xoaMucDanhMuc(item.ma_am);
    }
  }

  // NẠP THƯ MỤC CÁ NHÂN (File System Access API trên PC — KHÔNG nhân bản file vào OPFS!)
  public hoTroChonThuMuc(): boolean {
    return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
  }

  public async ganThuMucCaNhan(nhomMacDinh: NhomAmThanh = 'sfx_dien_anh'): Promise<MucDanhMucAmThanh[]> {
    const win = window as unknown as {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (!win.showDirectoryPicker) {
      throw new Error('Trình duyệt không hỗ trợ File System Access API. Hãy dùng chế độ nhập .zip hoặc chọn nhiều tệp.');
    }

    const dirHandle = await win.showDirectoryPicker();
    const indexedItems: MucDanhMucAmThanh[] = [];
    const AUDIO_EXT = /\.(wav|mp3|ogg|flac|m4a|opus|aac|webm)$/i;

    const db = await openCatalogDB();

    const quetThuMuc = async (dir: FileSystemDirectoryHandle, prefix: string) => {
      const iter = (dir as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();
      for await (const handle of iter) {
        if (handle.kind === 'directory') {
          await quetThuMuc(handle as FileSystemDirectoryHandle, `${prefix}${handle.name}/`);
        } else if (handle.kind === 'file' && AUDIO_EXT.test(handle.name)) {
          const fh = handle as FileSystemFileHandle;
          const file = await fh.getFile();
          const maAm = `fs_${boDauTiengViet(`${prefix}${handle.name}`).replace(/[^a-z0-9]+/g, '_')}`;
          const tenDep = handle.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

          // Chỉ lưu FileSystemFileHandle vào IndexedDB để đọc Lazy Loading khi dùng (không sao chép byte!)
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_FILE_HANDLES, 'readwrite');
            tx.objectStore(STORE_FILE_HANDLES).put({ ma_am: maAm, handle: fh });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });

          const entry: MucDanhMucAmThanh = {
            ma_am: maAm,
            ten_hien_thi: tenDep,
            loai: 'mau_am',
            nhom: nhomMacDinh,
            the_tim_kiem: [...taoTheTimKiemTuTen(tenDep), 'thu_muc_ngoai'],
            nguon: 'cua_nguoi_dung',
            duong_dan_hoac_tham_so: `fs://${prefix}${handle.name}`,
            thoi_luong_ms: 0, // Cập nhật chính xác khi Lazy Decode lần đầu
            mo_ta: `Gắn trực tiếp từ thư mục máy (${(file.size / 1024).toFixed(0)} KB · Không nhân bản)`,
            kich_thuoc_bytes: file.size,
          };
          await this.luuMucDanhMuc(entry);
          indexedItems.push(entry);
        }
      }
    };

    await quetThuMuc(dirHandle, `${dirHandle.name}/`);
    return indexedItems;
  }

  // Đọc file từ FileSystemFileHandle hoặc OPFS khi Lazy Loader yêu cầu
  public async docByteAmThanh(item: MucDanhMucAmThanh): Promise<ArrayBuffer | null> {
    if (typeof item.duong_dan_hoac_tham_so !== 'string') return null;
    const ref = item.duong_dan_hoac_tham_so;

    if (ref.startsWith('opfs://')) {
      return this.docTepOPFS(ref.replace('opfs://', ''));
    }

    if (ref.startsWith('fs://')) {
      try {
        const db = await openCatalogDB();
        const record = await new Promise<{ handle?: FileSystemFileHandle } | undefined>((resolve) => {
          const tx = db.transaction(STORE_FILE_HANDLES, 'readonly');
          const req = tx.objectStore(STORE_FILE_HANDLES).get(item.ma_am);
          req.onsuccess = () => resolve(req.result as { handle?: FileSystemFileHandle } | undefined);
          req.onerror = () => resolve(undefined);
        });
        if (record?.handle) {
          const perm = await (
            record.handle as unknown as {
              queryPermission?: (o: { mode: string }) => Promise<string>;
              requestPermission?: (o: { mode: string }) => Promise<string>;
            }
          ).queryPermission?.({ mode: 'read' });
          if (perm !== 'granted') {
            await (
              record.handle as unknown as {
                requestPermission?: (o: { mode: string }) => Promise<string>;
              }
            ).requestPermission?.({ mode: 'read' });
          }
          const file = await record.handle.getFile();
          return await file.arrayBuffer();
        }
      } catch {
        return null;
      }
    }

    return null;
  }

  // Nhập gói .zip cho Điện thoại / Fallback khi không có File System Access API
  public async nhapGoiZipNguoiDung(
    zipFile: File,
    nhomMacDinh: NhomAmThanh = 'sfx_dien_anh'
  ): Promise<MucDanhMucAmThanh[]> {
    const buf = await zipFile.arrayBuffer();
    const entries = await giaiNenFileZip(buf);
    const AUDIO_EXT = /\.(wav|mp3|ogg|flac|m4a|opus|aac|webm)$/i;
    const added: MucDanhMucAmThanh[] = [];

    for (const entry of entries) {
      if (!AUDIO_EXT.test(entry.path)) continue;
      const fileName = entry.path.split('/').pop() || entry.path;
      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const maAm = `zip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const opfsPath = `am_thanh/${maAm}_${safeName}`;
      await this.ghiTepOPFS(opfsPath, entry.data);

      const tenDep = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      const muc: MucDanhMucAmThanh = {
        ma_am: maAm,
        ten_hien_thi: tenDep,
        loai: 'mau_am',
        nhom: nhomMacDinh,
        the_tim_kiem: [...taoTheTimKiemTuTen(tenDep), 'zip'],
        nguon: 'cua_nguoi_dung',
        duong_dan_hoac_tham_so: `opfs://${opfsPath}`,
        thoi_luong_ms: 0,
        mo_ta: `Giải nén từ gói .zip (${(entry.data.byteLength / 1024).toFixed(0)} KB · OPFS)`,
        kich_thuoc_bytes: entry.data.byteLength,
      };
      await this.luuMucDanhMuc(muc);
      added.push(muc);
    }

    return added;
  }

  public kiemTraDanhSachTepNhap(files: FileList | File[]): {
    hopLe: File[];
    tepPluginKhongHoTro: string[];
    tepQuaLon: Array<{ ten: string; mb: number }>;
    tongMB: number;
    quaTongGioiHan: boolean;
  } {
    const PLUGIN_EXT = /\.(vst|vst3|component|clap|sf2|sfz|nki|nkm|dwp|exs|aaxplugin)$/i;
    const AUDIO_EXT = /\.(wav|mp3|ogg|flac|m4a|opus|aac|webm)$/i;
    const hopLe: File[] = [];
    const tepPluginKhongHoTro: string[] = [];
    const tepQuaLon: Array<{ ten: string; mb: number }> = [];
    let tongBytes = 0;

    for (const file of Array.from(files)) {
      if (PLUGIN_EXT.test(file.name)) {
        tepPluginKhongHoTro.push(file.name);
        continue;
      }
      if (!AUDIO_EXT.test(file.name) && !file.type.startsWith('audio/')) {
        continue;
      }
      hopLe.push(file);
      tongBytes += file.size;
      const mb = Number((file.size / (1024 * 1024)).toFixed(1));
      if (mb > 35) {
        tepQuaLon.push({ ten: file.name, mb });
      }
    }

    const tongMB = Number((tongBytes / (1024 * 1024)).toFixed(1));
    return {
      hopLe,
      tepPluginKhongHoTro,
      tepQuaLon,
      tongMB,
      quaTongGioiHan: tongMB > 120,
    };
  }

  // Nhập nhiều tệp âm thanh trực tiếp (hỗ trợ cả PC & Mobile)
  public async nhapNhieuTepAmThanh(
    files: FileList | File[],
    nhomMacDinh: NhomAmThanh = 'sfx_dien_anh'
  ): Promise<MucDanhMucAmThanh[]> {
    const { hopLe } = this.kiemTraDanhSachTepNhap(files);
    const added: MucDanhMucAmThanh[] = [];
    for (const file of hopLe) {
      const buf = await file.arrayBuffer();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const maAm = `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const opfsPath = `am_thanh/${maAm}_${safeName}`;
      await this.ghiTepOPFS(opfsPath, buf);

      const tenDep = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      const muc: MucDanhMucAmThanh = {
        ma_am: maAm,
        ten_hien_thi: tenDep,
        loai: 'mau_am',
        nhom: nhomMacDinh,
        the_tim_kiem: [...taoTheTimKiemTuTen(tenDep), 'ca_nhan'],
        nguon: 'cua_nguoi_dung',
        duong_dan_hoac_tham_so: `opfs://${opfsPath}`,
        thoi_luong_ms: 0,
        mo_ta: `Lưu cục bộ OPFS (${(file.size / 1024).toFixed(0)} KB)`,
        kich_thuoc_bytes: file.size,
      };
      await this.luuMucDanhMuc(muc);
      added.push(muc);
    }
    return added;
  }

  // Đóng gói dự án tinh gọn (.thanham): chỉ gói du_an.json + đúng các sample đang dùng trên Timeline
  public async dongGoiDuAnThanham(
    duAn: DuAnThanhAm,
    layBufferChoId: (maAm: string) => Promise<AudioBuffer>
  ): Promise<{ blob: Blob; soTepAmThanh: number }> {
    const usedIds = new Set<string>();
    for (const r of duAn.danh_sach_ranh) {
      for (const sk of r.danh_sach_su_kien) {
        if (sk.nguon_am_id) usedIds.add(sk.nguon_am_id);
        sk.lop_am_chong?.forEach((l) => usedIds.add(l.nguon_am_id));
      }
    }
    duAn.luoi_go_nhip.forEach((row) => usedIds.add(row.nguon_am_id));

    const allCatalog = await this.layToanBoDanhMuc();
    const usedCatalog: MucDanhMucAmThanh[] = [];
    const zipEntries: ZipEntryInput[] = [];

    for (const maAm of usedIds) {
      const muc = allCatalog.find((c) => c.ma_am === maAm);
      let rawBytes: Uint8Array | null = null;

      if (muc) {
        const externalBytes = await this.docByteAmThanh(muc);
        if (externalBytes) {
          rawBytes = new Uint8Array(externalBytes);
        }
      }

      if (!rawBytes) {
        const buf = await layBufferChoId(maAm);
        const wavBlob = maHoaWav24Bit(buf);
        rawBytes = new Uint8Array(await wavBlob.arrayBuffer());
      }

      const filePath = `am_thanh/${maAm}.wav`;
      zipEntries.push({ path: filePath, data: rawBytes });
      usedCatalog.push({
        ma_am: maAm,
        ten_hien_thi: muc?.ten_hien_thi || maAm,
        loai: 'mau_am',
        nhom: muc?.nhom || 'sfx_dien_anh',
        the_tim_kiem: muc?.the_tim_kiem || [maAm],
        nguon: muc?.nguon || 'cua_nguoi_dung',
        duong_dan_hoac_tham_so: `opfs://${filePath}`,
        thoi_luong_ms: muc?.thoi_luong_ms || 0,
        kich_thuoc_bytes: rawBytes.byteLength,
      });
    }

    zipEntries.unshift({
      path: 'danh_muc_am_thanh.json',
      data: JSON.stringify(
        {
          phien_ban_schema: '1.0',
          ngay_cap_nhat: new Date().toISOString(),
          danh_sach: usedCatalog,
        } satisfies DanhMucAmThanhJson,
        null,
        2
      ),
    });

    zipEntries.unshift({
      path: 'du_an.json',
      data: JSON.stringify(duAn, null, 2),
    });

    return {
      blob: taoFileZip(zipEntries),
      soTepAmThanh: usedIds.size,
    };
  }

  public async moGoiDuAnThanham(file: File): Promise<{
    duAn: DuAnThanhAm;
    soMauDaNap: number;
  }> {
    const entries = await giaiNenFileZip(await file.arrayBuffer());
    const duAnEntry = entries.find((e) => e.path === 'du_an.json');
    if (!duAnEntry) {
      throw new Error('Gói .thanham thiếu tệp du_an.json.');
    }

    const decoder = new TextDecoder();
    const duAn = JSON.parse(decoder.decode(duAnEntry.data)) as DuAnThanhAm;

    const catEntry = entries.find((e) => e.path === 'danh_muc_am_thanh.json');
    const catalogList: MucDanhMucAmThanh[] = catEntry
      ? (JSON.parse(decoder.decode(catEntry.data)) as DanhMucAmThanhJson).danh_sach
      : [];

    let count = 0;
    for (const e of entries) {
      if (!e.path.startsWith('am_thanh/')) continue;
      await this.ghiTepOPFS(e.path, e.data);
      const baseId = e.path.replace(/^am_thanh\//, '').replace(/\.[^.]+$/, '');
      const meta = catalogList.find((c) => c.ma_am === baseId);
      await this.luuMucDanhMuc({
        ma_am: baseId,
        ten_hien_thi: meta?.ten_hien_thi || baseId,
        loai: 'mau_am',
        nhom: meta?.nhom || 'sfx_dien_anh',
        the_tim_kiem: meta?.the_tim_kiem || [baseId],
        nguon: meta?.nguon || 'cua_nguoi_dung',
        duong_dan_hoac_tham_so: `opfs://${e.path}`,
        thoi_luong_ms: meta?.thoi_luong_ms || 0,
        mo_ta: 'Nạp từ gói dự án .thanham (OPFS)',
        kich_thuoc_bytes: e.data.byteLength,
      });
      count++;
    }

    return { duAn, soMauDaNap: count };
  }
}

export const goiAmThanhManager = new GoiAmThanhManagerService();
