import { DuAnThanhAm, KhoMauItem, MucLichSu } from '../types/project';

const DB_NAME = 'thanh_am_viet_db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'du_an';
const STORE_AUDIO_FALLBACK = 'am_thanh_bo_nho';
const STORE_CUSTOM_SAMPLES = 'mau_nguoi_dung';
export const STORE_PROJECTS_INDEX = 'projects_index';
export const STORE_DISK_HANDLES = 'disk_handles';

export function openThanhAmDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO_FALLBACK)) {
        db.createObjectStore(STORE_AUDIO_FALLBACK);
      }
      if (!db.objectStoreNames.contains(STORE_CUSTOM_SAMPLES)) {
        db.createObjectStore(STORE_CUSTOM_SAMPLES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PROJECTS_INDEX)) {
        db.createObjectStore(STORE_PROJECTS_INDEX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DISK_HANDLES)) {
        db.createObjectStore(STORE_DISK_HANDLES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const openDB = openThanhAmDB;

export async function luuDuAnIndexedDB(duAn: DuAnThanhAm): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put({
        ...duAn,
        ngay_cap_nhat: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback safe
  }
}

export async function docDuAnIndexedDB(id = 'du_an_chinh'): Promise<DuAnThanhAm | null> {
  try {
    const db = await openDB();
    return await new Promise<DuAnThanhAm | null>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(id);
      req.onsuccess = () => resolve((req.result as DuAnThanhAm) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function luuMauNguoiDung(item: KhoMauItem): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CUSTOM_SAMPLES, 'readwrite');
    tx.objectStore(STORE_CUSTOM_SAMPLES).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function docDanhSachMauNguoiDung(): Promise<KhoMauItem[]> {
  try {
    const db = await openDB();
    return await new Promise<KhoMauItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CUSTOM_SAMPLES, 'readonly');
      const req = tx.objectStore(STORE_CUSTOM_SAMPLES).getAll();
      req.onsuccess = () => resolve((req.result as KhoMauItem[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

// OPFS (Origin Private File System) — đọc/ghi trực tiếp file WAV lớn vào thư mục /am_thanh/
export async function luuTepWavOPFS(tenTep: string, data: ArrayBuffer | Blob): Promise<{ phuongThuc: 'OPFS' | 'IndexedDB'; duongDan: string }> {
  const buffer = data instanceof Blob ? await data.arrayBuffer() : data;
  const safeName = tenTep.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `/am_thanh/${safeName}`;

  if ('storage' in navigator && 'getDirectory' in navigator.storage) {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle('am_thanh', { create: true });
      const fileHandle = await dir.getFileHandle(safeName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(buffer);
      await writable.close();
      return { phuongThuc: 'OPFS', duongDan: path };
    } catch {
      // Fallback sang IndexedDB nếu iframe sandbox hạn chế OPFS
    }
  }

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO_FALLBACK, 'readwrite');
    tx.objectStore(STORE_AUDIO_FALLBACK).put(buffer, path);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return { phuongThuc: 'IndexedDB', duongDan: path };
}

export async function docTepWavOPFS(duongDan: string): Promise<ArrayBuffer | null> {
  const fileName = duongDan.replace(/^\/am_thanh\//, '');
  if ('storage' in navigator && 'getDirectory' in navigator.storage) {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle('am_thanh');
      const fileHandle = await dir.getFileHandle(fileName);
      const file = await fileHandle.getFile();
      return await file.arrayBuffer();
    } catch {
      // Check fallback IndexedDB
    }
  }

  try {
    const db = await openDB();
    return await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO_FALLBACK, 'readonly');
      const req = tx.objectStore(STORE_AUDIO_FALLBACK).get(duongDan);
      req.onsuccess = () => resolve((req.result as ArrayBuffer) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function uocLuongDungLuongOPFS(): Promise<{ suDungMB: string; opfsHoTro: boolean }> {
  const opfsSupported = 'storage' in navigator && 'getDirectory' in navigator.storage;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      const mb = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
      return { suDungMB: mb, opfsHoTro: opfsSupported };
    }
  } catch {
    // ignore
  }
  return { suDungMB: '0.0', opfsHoTro: opfsSupported };
}

export function taiXuongFile(blobOrString: Blob | string, tenFile: string) {
  const blob = typeof blobOrString === 'string' ? new Blob([blobOrString], { type: 'application/json;charset=utf-8' }) : blobOrString;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = tenFile;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type NganXepLichSu = {
  qua_khu: MucLichSu[];
  tuong_lai: MucLichSu[];
};
