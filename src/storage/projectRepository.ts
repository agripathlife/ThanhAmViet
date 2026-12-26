import { DuAnThanhAm } from '../types/project';
import {
  AssetManifestEntry,
  MissingAssetItem,
  OPEN_PROJECT_SCHEMA_VERSION,
  OpenProjectLoadResult,
  ProjectIndexEntry,
  RecoveryDraftInfo,
} from '../types/openProjectV2';
import { luuDuAnIndexedDB, openThanhAmDB, STORE_PROJECTS_INDEX, luuTepWavOPFS } from './localStore';
import { giaiNenFileZip, taoFileZip, ZipEntryInput } from './zipHelper';
import { migrateRawToDuAnThanhAm } from './projectMigrations';
import {
  collectUsedAudioIds,
  computeSha256Hex,
  serializeToOpenProjectV2,
  stripTransientPeaks,
} from './projectSerializer';
import { goiAmThanhManager } from './goiAmThanhManager';
import { maHoaWav24Bit } from '../audio/audioEngine';

const PROJECTS_OPFS_ROOT = 'projects';
const ACTIVE_PROJECT_KEY = 'thanh_am_viet_active_project_id';

function safeDirName(projectId: string): string {
  return projectId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function buildIndexEntry(duAn: DuAnThanhAm, pinned?: boolean): ProjectIndexEntry {
  const clipCount = duAn.danh_sach_ranh.reduce((sum, r) => sum + r.danh_sach_su_kien.length, 0);
  return {
    id: duAn.id,
    title: duAn.ten_du_an,
    bpm: duAn.nhip_bpm,
    time_signature: duAn.nhip_phach,
    track_count: duAn.danh_sach_ranh.length,
    clip_count: clipCount,
    duration_sec: duAn.do_dai_giay,
    updated_at: duAn.ngay_cap_nhat || new Date().toISOString(),
    pinned,
    schema_version: duAn.phien_ban || OPEN_PROJECT_SCHEMA_VERSION,
  };
}

async function getProjectOPFSDir(projectId: string, create = true): Promise<FileSystemDirectoryHandle | null> {
  if (!('storage' in navigator && 'getDirectory' in navigator.storage)) return null;
  try {
    const root = await navigator.storage.getDirectory();
    const projectsRoot = await root.getDirectoryHandle(PROJECTS_OPFS_ROOT, { create });
    return await projectsRoot.getDirectoryHandle(safeDirName(projectId), { create });
  } catch {
    return null;
  }
}

async function writeOPFSJson(projectId: string, fileName: string, data: unknown): Promise<boolean> {
  const dir = await getProjectOPFSDir(projectId, true);
  if (!dir) return false;
  try {
    const handle = await dir.getFileHandle(fileName, { create: true });
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(data));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

async function readOPFSJson<T>(projectId: string, fileName: string): Promise<T | null> {
  const dir = await getProjectOPFSDir(projectId, false);
  if (!dir) return null;
  try {
    const handle = await dir.getFileHandle(fileName);
    const file = await handle.getFile();
    return JSON.parse(await file.text()) as T;
  } catch {
    return null;
  }
}

async function deleteOPFSFile(projectId: string, fileName: string): Promise<void> {
  const dir = await getProjectOPFSDir(projectId, false);
  if (!dir) return;
  try {
    await dir.removeEntry(fileName);
  } catch {
    // ignore
  }
}

export async function listRecentProjects(): Promise<ProjectIndexEntry[]> {
  try {
    const db = await openThanhAmDB();
    const rows = await new Promise<ProjectIndexEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS_INDEX, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS_INDEX).getAll();
      req.onsuccess = () => resolve((req.result as ProjectIndexEntry[]) || []);
      req.onerror = () => reject(req.error);
    });
    return rows.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  } catch {
    return [];
  }
}

async function upsertProjectIndex(entry: ProjectIndexEntry): Promise<void> {
  try {
    const db = await openThanhAmDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS_INDEX, 'readwrite');
      const store = tx.objectStore(STORE_PROJECTS_INDEX);
      const getReq = store.get(entry.id);
      getReq.onsuccess = () => {
        const existing = getReq.result as ProjectIndexEntry | undefined;
        store.put({
          ...entry,
          pinned: entry.pinned ?? existing?.pinned ?? false,
        });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function togglePinProject(projectId: string): Promise<ProjectIndexEntry[]> {
  try {
    const db = await openThanhAmDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS_INDEX, 'readwrite');
      const store = tx.objectStore(STORE_PROJECTS_INDEX);
      const req = store.get(projectId);
      req.onsuccess = () => {
        const cur = req.result as ProjectIndexEntry | undefined;
        if (cur) store.put({ ...cur, pinned: !cur.pinned });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
  return listRecentProjects();
}

export async function deleteProjectById(projectId: string): Promise<ProjectIndexEntry[]> {
  try {
    const db = await openThanhAmDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS_INDEX, 'du_an'], 'readwrite');
      tx.objectStore(STORE_PROJECTS_INDEX).delete(projectId);
      tx.objectStore('du_an').delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
  if ('storage' in navigator && 'getDirectory' in navigator.storage) {
    try {
      const root = await navigator.storage.getDirectory();
      const projectsRoot = await root.getDirectoryHandle(PROJECTS_OPFS_ROOT);
      await projectsRoot.removeEntry(safeDirName(projectId), { recursive: true });
    } catch {
      // ignore
    }
  }
  return listRecentProjects();
}

export function getActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  } catch {
    // ignore
  }
}

export async function saveWorkingCopy(duAn: DuAnThanhAm): Promise<void> {
  const stamped: DuAnThanhAm = {
    ...duAn,
    phien_ban: OPEN_PROJECT_SCHEMA_VERSION,
    ngay_cap_nhat: new Date().toISOString(),
  };
  setActiveProjectId(stamped.id);
  const v2 = serializeToOpenProjectV2(stamped);
  await writeOPFSJson(stamped.id, 'project.json', v2);
  await deleteOPFSFile(stamped.id, 'autosave.json');
  // Vẫn đồng bộ khóa id riêng + khóa 'du_an_chinh' để tương thích ngược
  await luuDuAnIndexedDB(stripTransientPeaks(stamped));
  await luuDuAnIndexedDB({ ...stripTransientPeaks(stamped), id: 'du_an_chinh' });
  await upsertProjectIndex(buildIndexEntry(stamped));
  void navigator.storage?.persist?.();
}

export async function saveAutosaveDraft(duAn: DuAnThanhAm): Promise<void> {
  const savedAt = new Date().toISOString();
  const payload: RecoveryDraftInfo = {
    project_id: duAn.id,
    title: duAn.ten_du_an,
    saved_at: savedAt,
    du_an: stripTransientPeaks(duAn),
  };
  await writeOPFSJson(duAn.id, 'autosave.json', payload);
  await luuDuAnIndexedDB({
    ...stripTransientPeaks(duAn),
    ngay_cap_nhat: savedAt,
  });
}

export async function checkRecoveryDraft(projectId: string): Promise<RecoveryDraftInfo | null> {
  const draft = await readOPFSJson<RecoveryDraftInfo>(projectId, 'autosave.json');
  if (!draft || !draft.du_an || !Array.isArray(draft.du_an.danh_sach_ranh)) return null;
  return draft;
}

export async function clearAutosaveDraft(projectId: string): Promise<void> {
  await deleteOPFSFile(projectId, 'autosave.json');
}

export async function loadProjectById(projectId: string): Promise<OpenProjectLoadResult | null> {
  // Ưu tiên bản OPFS chuẩn v2
  const opfsDoc = await readOPFSJson<unknown>(projectId, 'project.json');
  if (opfsDoc) {
    const mig = migrateRawToDuAnThanhAm(opfsDoc);
    const missingAssets = await scanMissingAssets(mig.duAn);
    setActiveProjectId(mig.duAn.id);
    return {
      duAn: mig.duAn,
      schemaVersion: mig.sourceVersion,
      sourceFormat: mig.sourceFormat,
      soMauDaNap: 0,
      missingAssets,
      isReadOnlyFutureVersion: mig.isReadOnlyFutureVersion,
      warnings: mig.warnings,
    };
  }

  // Fallback sang IndexedDB
  try {
    const db = await openThanhAmDB();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('du_an', 'readonly');
      const req = tx.objectStore('du_an').get(projectId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (!raw) return null;
    const mig = migrateRawToDuAnThanhAm(raw);
    const missingAssets = await scanMissingAssets(mig.duAn);
    setActiveProjectId(mig.duAn.id);
    return {
      duAn: mig.duAn,
      schemaVersion: mig.sourceVersion,
      sourceFormat: mig.sourceFormat,
      soMauDaNap: 0,
      missingAssets,
      isReadOnlyFutureVersion: mig.isReadOnlyFutureVersion,
      warnings: mig.warnings,
    };
  } catch {
    return null;
  }
}

export function exportOpenJsonBlob(duAn: DuAnThanhAm): Blob {
  const v2 = serializeToOpenProjectV2(duAn);
  return new Blob([JSON.stringify(v2, null, 2)], { type: 'application/json;charset=utf-8' });
}

export async function readAssetBytesForSync(
  assetId: string,
  layBufferChoId?: (maAm: string) => Promise<AudioBuffer>
): Promise<Uint8Array | null> {
  const allCatalog = await goiAmThanhManager.layToanBoDanhMuc();
  const muc = allCatalog.find((c) => c.ma_am === assetId);
  if (muc) {
    const bytes = await goiAmThanhManager.docByteAmThanh(muc);
    if (bytes && bytes.byteLength > 0) return new Uint8Array(bytes);
  }
  if (layBufferChoId) {
    try {
      const buf = await layBufferChoId(assetId);
      const wavBlob = maHoaWav24Bit(buf);
      return new Uint8Array(await wavBlob.arrayBuffer());
    } catch {
      return null;
    }
  }
  return null;
}

export async function exportThanhamPackage(
  duAn: DuAnThanhAm,
  mode: 'full' | 'light',
  layBufferChoId: (maAm: string) => Promise<AudioBuffer>
): Promise<{ blob: Blob; soTepAmThanh: number; kichThuocMB: string }> {
  const usedIds = collectUsedAudioIds(duAn);
  const allCatalog = await goiAmThanhManager.layToanBoDanhMuc();
  const assetsManifest: AssetManifestEntry[] = [];
  const zipEntries: ZipEntryInput[] = [];

  if (mode === 'full') {
    for (const maAm of usedIds) {
      const muc = allCatalog.find((c) => c.ma_am === maAm);
      const rawBytes = await readAssetBytesForSync(maAm, layBufferChoId);
      if (!rawBytes) {
        assetsManifest.push({
          asset_id: maAm,
          kind: 'audio',
          original_name: `${muc?.ten_hien_thi || maAm}.wav`,
          relative_path: `assets/${maAm}.wav`,
          uri_fallback: `builtin:${maAm}`,
          mime_type: 'audio/wav',
          size_bytes: 0,
          bundled: false,
        });
        continue;
      }
      const safeName = maAm.replace(/[^a-zA-Z0-9._-]/g, '_');
      const relPath = `assets/${safeName}.wav`;
      const sha256 = await computeSha256Hex(rawBytes);
      zipEntries.push({ path: relPath, data: rawBytes });
      assetsManifest.push({
        asset_id: maAm,
        kind: 'audio',
        original_name: `${muc?.ten_hien_thi || maAm}.wav`,
        relative_path: relPath,
        uri_fallback: `opfs://am_thanh/${safeName}.wav`,
        mime_type: 'audio/wav',
        size_bytes: rawBytes.byteLength,
        sha256,
        duration_sec: muc ? muc.thoi_luong_ms / 1000 : undefined,
        bundled: true,
      });
    }
  } else {
    for (const maAm of usedIds) {
      const muc = allCatalog.find((c) => c.ma_am === maAm);
      assetsManifest.push({
        asset_id: maAm,
        kind: 'audio',
        original_name: `${muc?.ten_hien_thi || maAm}.wav`,
        relative_path: `assets/${maAm.replace(/[^a-zA-Z0-9._-]/g, '_')}.wav`,
        uri_fallback: `builtin:${maAm}`,
        mime_type: 'audio/wav',
        size_bytes: 0,
        bundled: false,
      });
    }
  }

  const v2 = serializeToOpenProjectV2(duAn, { assetsManifest });
  const projectJson = JSON.stringify(v2, null, 2);
  // Ghi cả project.json (chuẩn v2) để dễ đọc & tương thích công cụ mở
  zipEntries.unshift({ path: 'project.json', data: projectJson });

  const blob = taoFileZip(zipEntries);
  return {
    blob,
    soTepAmThanh: assetsManifest.filter((a) => a.bundled).length,
    kichThuocMB: (blob.size / (1024 * 1024)).toFixed(2),
  };
}

export async function scanMissingAssets(duAn: DuAnThanhAm): Promise<MissingAssetItem[]> {
  const allCatalog = await goiAmThanhManager.layToanBoDanhMuc();
  const catalogIds = new Set(allCatalog.map((c) => c.ma_am));
  const missingMap = new Map<string, MissingAssetItem>();

  const trackAsset = (assetId: string | undefined, trackName: string, pathHint?: string) => {
    if (!assetId) return;
    if (catalogIds.has(assetId)) return;
    const existing = missingMap.get(assetId);
    if (existing) {
      if (!existing.used_in_tracks.includes(trackName)) {
        existing.used_in_tracks.push(trackName);
      }
      return;
    }
    missingMap.set(assetId, {
      asset_id: assetId,
      label: assetId,
      expected_path: pathHint || `assets/${assetId}.wav`,
      used_in_tracks: [trackName],
      reason: 'not_in_opfs',
    });
  };

  for (const r of duAn.danh_sach_ranh) {
    for (const sk of r.danh_sach_su_kien) {
      // Chỉ báo thiếu với clip audio hoặc layer trỏ tới asset tùy chỉnh chưa có trong kho
      if (sk.loai === 'audio' && sk.nguon_am_id) {
        trackAsset(sk.nguon_am_id, r.ten_ranh, sk.tep_wav_opfs);
      }
      sk.lop_am_chong?.forEach((l) => trackAsset(l.nguon_am_id, r.ten_ranh));
    }
  }
  for (const row of duAn.luoi_go_nhip) {
    trackAsset(row.nguon_am_id, 'Lưới Gõ Nhịp');
  }

  return Array.from(missingMap.values());
}

export async function relocateAssetFromFile(assetId: string, file: File): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const safeName = assetId.replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = (file.name.split('.').pop() || 'wav').toLowerCase();
  const relPath = `am_thanh/${safeName}.${ext}`;

  await goiAmThanhManager.ghiTepOPFS(relPath, bytes);
  await luuTepWavOPFS(`${safeName}.${ext}`, bytes.buffer);
  await goiAmThanhManager.luuMucDanhMuc({
    ma_am: assetId,
    ten_hien_thi: file.name.replace(/\.[^.]+$/, ''),
    loai: 'mau_am',
    nhom: 'sfx_dien_anh',
    the_tim_kiem: [assetId, file.name.toLowerCase()],
    nguon: 'cua_nguoi_dung',
    duong_dan_hoac_tham_so: `opfs://${relPath}`,
    thoi_luong_ms: 0,
    mo_ta: 'Đã khôi phục đường dẫn tệp (Relocated)',
    kich_thuoc_bytes: bytes.byteLength,
  });
}

export async function openProjectFromFile(file: File): Promise<OpenProjectLoadResult> {
  const rawBuf = await file.arrayBuffer();
  const head = new Uint8Array(rawBuf.slice(0, 4));
  const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;

  if (isZip || file.name.toLowerCase().endsWith('.thanham') || file.name.toLowerCase().endsWith('.zip')) {
    const entries = await giaiNenFileZip(rawBuf);
    const projectEntry =
      entries.find((e) => e.path === 'project.json') || entries.find((e) => e.path === 'du_an.json');
    if (!projectEntry) {
      throw new Error('Gói .thanham không chứa project.json hoặc du_an.json.');
    }

    const decoder = new TextDecoder();
    const parsed = JSON.parse(decoder.decode(projectEntry.data));
    const mig = migrateRawToDuAnThanhAm(parsed);

    let soMauDaNap = 0;
    for (const e of entries) {
      if (!e.path.startsWith('assets/') && !e.path.startsWith('am_thanh/')) continue;
      const baseId = e.path.replace(/^(assets|am_thanh)\//, '').replace(/\.[^.]+$/, '');
      const opfsPath = `am_thanh/${baseId}.wav`;
      await goiAmThanhManager.ghiTepOPFS(opfsPath, e.data);
      await goiAmThanhManager.luuMucDanhMuc({
        ma_am: baseId,
        ten_hien_thi: baseId,
        loai: 'mau_am',
        nhom: 'sfx_dien_anh',
        the_tim_kiem: [baseId],
        nguon: 'cua_nguoi_dung',
        duong_dan_hoac_tham_so: `opfs://${opfsPath}`,
        thoi_luong_ms: 0,
        mo_ta: 'Nạp từ gói dự án .thanham (OPFS)',
        kich_thuoc_bytes: e.data.byteLength,
      });
      soMauDaNap++;
    }

    const missingAssets = await scanMissingAssets(mig.duAn);
    if (!mig.isReadOnlyFutureVersion) {
      await saveWorkingCopy(mig.duAn);
    }

    return {
      duAn: mig.duAn,
      schemaVersion: mig.sourceVersion,
      sourceFormat: 'thanham_zip',
      soMauDaNap,
      missingAssets,
      isReadOnlyFutureVersion: mig.isReadOnlyFutureVersion,
      warnings: mig.warnings,
    };
  }

  // Tệp JSON mở (.json / .thanham.json)
  const text = new TextDecoder().decode(rawBuf);
  const parsed = JSON.parse(text);
  const mig = migrateRawToDuAnThanhAm(parsed);
  const missingAssets = await scanMissingAssets(mig.duAn);

  if (!mig.isReadOnlyFutureVersion) {
    await saveWorkingCopy(mig.duAn);
  }

  return {
    duAn: mig.duAn,
    schemaVersion: mig.sourceVersion,
    sourceFormat: mig.sourceFormat,
    soMauDaNap: 0,
    missingAssets,
    isReadOnlyFutureVersion: mig.isReadOnlyFutureVersion,
    warnings: mig.warnings,
  };
}
