import { DuAnThanhAm } from '../types/project';
import { DiskPermissionState, DiskSyncConfig } from '../types/openProjectV2';
import { openThanhAmDB, STORE_DISK_HANDLES } from './localStore';
import { collectUsedAudioIds, serializeToOpenProjectV2, slugifyProjectName } from './projectSerializer';
import { migrateRawToDuAnThanhAm } from './projectMigrations';

const HANDLE_KEY = 'default_sync_dir';
const CONFIG_STORAGE_KEY = 'thanh_am_viet_disk_sync_cfg_v1';
const MAX_ROLLING_BACKUPS = 3;

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (opts?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads' | 'music';
  }) => Promise<FileSystemDirectoryHandle>;
}

interface PermissionAwareHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

interface PersistedMeta {
  enabled: boolean;
  intervalSec: 15 | 30 | 60 | 180;
  includeAssets: boolean;
  folderName: string | null;
  lastSyncAt: string | null;
  backupIndex: number;
  backupCount: number;
}

function loadMeta(): PersistedMeta {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PersistedMeta>;
      const validInterval =
        p.intervalSec === 15 || p.intervalSec === 30 || p.intervalSec === 60 || p.intervalSec === 180
          ? p.intervalSec
          : 30;
      return {
        enabled: Boolean(p.enabled),
        intervalSec: validInterval,
        includeAssets: p.includeAssets !== false,
        folderName: typeof p.folderName === 'string' ? p.folderName : null,
        lastSyncAt: typeof p.lastSyncAt === 'string' ? p.lastSyncAt : null,
        backupIndex: typeof p.backupIndex === 'number' ? p.backupIndex : 0,
        backupCount: typeof p.backupCount === 'number' ? p.backupCount : 0,
      };
    }
  } catch {
    // ignore
  }
  return {
    enabled: false,
    intervalSec: 30,
    includeAssets: true,
    folderName: null,
    lastSyncAt: null,
    backupIndex: 0,
    backupCount: 0,
  };
}

function saveMeta(meta: PersistedMeta) {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

async function saveHandleToIDB(handle: FileSystemDirectoryHandle | null): Promise<void> {
  const db = await openThanhAmDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DISK_HANDLES, 'readwrite');
    const store = tx.objectStore(STORE_DISK_HANDLES);
    if (handle) store.put(handle, HANDLE_KEY);
    else store.delete(HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function loadHandleFromIDB(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openThanhAmDB();
    return await new Promise<FileSystemDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(STORE_DISK_HANDLES, 'readonly');
      const req = tx.objectStore(STORE_DISK_HANDLES).get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeFileSafely(
  dir: FileSystemDirectoryHandle,
  fileName: string,
  content: string | Uint8Array | ArrayBuffer
): Promise<void> {
  const handle = await dir.getFileHandle(fileName, { create: true });
  const writable = await handle.createWritable();
  if (typeof content === 'string') {
    await writable.write(content);
  } else if (content instanceof Uint8Array) {
    const buf = content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength) as ArrayBuffer;
    await writable.write(buf);
  } else {
    await writable.write(content);
  }
  await writable.close();
}

async function readTextIfExists(
  dir: FileSystemDirectoryHandle,
  fileName: string
): Promise<string | null> {
  try {
    const handle = await dir.getFileHandle(fileName);
    const file = await handle.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

export class DiskFolderSyncService {
  private dirHandle: PermissionAwareHandle | null = null;
  private meta: PersistedMeta = loadMeta();
  private lastError: string | null = null;
  private isSyncing = false;
  private syncedAssetCache = new Set<string>();

  public isSupported(): boolean {
    return typeof window !== 'undefined' && typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
  }

  public async getStatus(): Promise<DiskSyncConfig> {
    if (!this.isSupported()) {
      return {
        enabled: false,
        intervalSec: this.meta.intervalSec,
        includeAssets: this.meta.includeAssets,
        folderName: null,
        lastSyncAt: this.meta.lastSyncAt,
        lastError: this.lastError,
        permission: 'unsupported',
        backupCount: this.meta.backupCount,
      };
    }

    if (!this.dirHandle) {
      this.dirHandle = (await loadHandleFromIDB()) as PermissionAwareHandle | null;
    }

    let permission: DiskPermissionState = 'unlinked';
    if (this.dirHandle) {
      try {
        const state = await this.dirHandle.queryPermission?.({ mode: 'readwrite' });
        permission = state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
      } catch {
        permission = 'prompt';
      }
    }

    return {
      enabled: this.meta.enabled,
      intervalSec: this.meta.intervalSec,
      includeAssets: this.meta.includeAssets,
      folderName: this.dirHandle?.name || this.meta.folderName,
      lastSyncAt: this.meta.lastSyncAt,
      lastError: this.lastError,
      permission,
      backupCount: this.meta.backupCount,
    };
  }

  public async chooseFolderAndGrant(): Promise<DiskSyncConfig> {
    const win = window as DirectoryPickerWindow;
    if (!win.showDirectoryPicker) {
      throw new Error(
        'Trình duyệt này chưa hỗ trợ lưu trực tiếp vào thư mục (hãy dùng Chrome / Edge trên máy tính). Bạn vẫn được bảo vệ bằng tự lưu OPFS và xuất gói .thanham.'
      );
    }

    const handle = (await win.showDirectoryPicker({
      id: 'thanh-am-viet-projects',
      mode: 'readwrite',
      startIn: 'documents',
    })) as PermissionAwareHandle;

    if (handle.requestPermission) {
      const p = await handle.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') {
        throw new Error('Bạn chưa cấp quyền ghi tệp vào thư mục đã chọn.');
      }
    }

    this.dirHandle = handle;
    this.syncedAssetCache.clear();
    this.lastError = null;
    this.meta = {
      ...this.meta,
      enabled: true,
      folderName: handle.name,
    };
    saveMeta(this.meta);
    await saveHandleToIDB(handle);

    // Xin trình duyệt giữ bền vững dung lượng cục bộ (tránh tự xóa cache)
    void navigator.storage?.persist?.();

    return this.getStatus();
  }

  public async requestPermissionAgain(): Promise<DiskSyncConfig> {
    if (!this.dirHandle) {
      this.dirHandle = (await loadHandleFromIDB()) as PermissionAwareHandle | null;
    }
    if (!this.dirHandle) {
      return this.chooseFolderAndGrant();
    }
    if (this.dirHandle.requestPermission) {
      const p = await this.dirHandle.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') {
        this.lastError = 'Chưa được cấp quyền ghi vào thư mục.';
        return this.getStatus();
      }
    }
    this.lastError = null;
    this.meta = { ...this.meta, enabled: true };
    saveMeta(this.meta);
    return this.getStatus();
  }

  public updateSettings(patch: Partial<Pick<DiskSyncConfig, 'enabled' | 'intervalSec' | 'includeAssets'>>): DiskSyncConfig {
    this.meta = {
      ...this.meta,
      enabled: patch.enabled ?? this.meta.enabled,
      intervalSec: patch.intervalSec ?? this.meta.intervalSec,
      includeAssets: patch.includeAssets ?? this.meta.includeAssets,
    };
    saveMeta(this.meta);
    return {
      enabled: this.meta.enabled,
      intervalSec: this.meta.intervalSec,
      includeAssets: this.meta.includeAssets,
      folderName: this.dirHandle?.name || this.meta.folderName,
      lastSyncAt: this.meta.lastSyncAt,
      lastError: this.lastError,
      permission: this.dirHandle ? 'granted' : this.isSupported() ? 'unlinked' : 'unsupported',
      backupCount: this.meta.backupCount,
    };
  }

  public async unlinkFolder(): Promise<DiskSyncConfig> {
    this.dirHandle = null;
    this.syncedAssetCache.clear();
    this.lastError = null;
    this.meta = {
      ...this.meta,
      enabled: false,
      folderName: null,
    };
    saveMeta(this.meta);
    await saveHandleToIDB(null);
    return this.getStatus();
  }

  // Ghi nguyên tử an toàn chống cúp điện:
  // 1) Sao lưu project.json cũ → project.bak.json
  // 2) Ghi bản tạm project.tmp.json và đóng flush
  // 3) Ghi project.json chính + xoay vòng backups/autosave_{1..3}.json
  public async syncProjectNow(
    duAn: DuAnThanhAm,
    opts?: {
      readAssetBytes?: (assetId: string) => Promise<Uint8Array | null>;
      interactive?: boolean;
      createRollingBackup?: boolean;
    }
  ): Promise<{ syncedAt: string; filesWritten: number; assetsSynced: number; folderName: string }> {
    if (this.isSyncing) {
      throw new Error('Đang ghi tệp vào thư mục, vui lòng chờ giây lát.');
    }
    if (!this.isSupported()) {
      throw new Error('Trình duyệt không hỗ trợ ghi trực tiếp thư mục cục bộ.');
    }

    if (!this.dirHandle) {
      this.dirHandle = (await loadHandleFromIDB()) as PermissionAwareHandle | null;
    }
    if (!this.dirHandle) {
      throw new Error('Chưa liên kết thư mục lưu trên máy.');
    }

    let state = await this.dirHandle.queryPermission?.({ mode: 'readwrite' });
    if (state !== 'granted') {
      if (opts?.interactive && this.dirHandle.requestPermission) {
        state = await this.dirHandle.requestPermission({ mode: 'readwrite' });
      }
      if (state !== 'granted') {
        this.lastError = 'Cần cấp quyền ghi lại cho thư mục sau khi mở lại trình duyệt.';
        throw new Error(this.lastError);
      }
    }

    this.isSyncing = true;
    try {
      const slug = slugifyProjectName(duAn.ten_du_an);
      const projectSubdirName = `${slug}_${duAn.id.slice(-6)}`;
      const projDir = await this.dirHandle.getDirectoryHandle(projectSubdirName, { create: true });

      const v2Doc = serializeToOpenProjectV2(duAn);
      const jsonText = JSON.stringify(v2Doc, null, 2);
      const legacyText = JSON.stringify({ ...duAn, ngay_cap_nhat: new Date().toISOString() }, null, 2);

      let filesWritten = 0;

      // Bước 1: Sao lưu project.json trước đó vào project.bak.json
      const prevProject = await readTextIfExists(projDir, 'project.json');
      if (prevProject) {
        await writeFileSafely(projDir, 'project.bak.json', prevProject);
        filesWritten++;
      }

      // Bước 2: Ghi bản nháp tạm (flush xuống đĩa trước khi ghi đè chính)
      await writeFileSafely(projDir, 'project.tmp.json', jsonText);
      filesWritten++;

      // Bước 3: Ghi file chuẩn mở project.json + file tương thích cũ autosave.json
      await writeFileSafely(projDir, 'project.json', jsonText);
      await writeFileSafely(projDir, 'autosave.json', legacyText);
      filesWritten += 2;

      // Bước 4: Xoay vòng bản sao lưu backups/autosave_1..3.json chống hỏng khi mất điện đột ngột
      if (opts?.createRollingBackup !== false) {
        const backupsDir = await projDir.getDirectoryHandle('backups', { create: true });
        const nextIdx = (this.meta.backupIndex % MAX_ROLLING_BACKUPS) + 1;
        await writeFileSafely(backupsDir, `autosave_${nextIdx}.json`, jsonText);
        this.meta.backupIndex = nextIdx;
        this.meta.backupCount = Math.min(MAX_ROLLING_BACKUPS, this.meta.backupCount + 1);
        filesWritten++;
      }

      // Bước 5: Ghi tệp README hướng dẫn ngắn nếu chưa có
      const hasReadme = await readTextIfExists(projDir, 'HUONG_DAN_PHUC_HOI.txt');
      if (!hasReadme) {
        await writeFileSafely(
          projDir,
          'HUONG_DAN_PHUC_HOI.txt',
          [
            'THANH ÂM VIỆT STUDIO — THƯ MỤC LƯU TỰ ĐỘNG CHỐNG MẤT ĐIỆN',
            '========================================================',
            '- project.json         : Bản dự án mở mới nhất (chuẩn schema v2.0.0).',
            '- project.bak.json     : Bản dự phòng trước lần lưu gần nhất.',
            '- autosave.json        : Bản nháp phục hồi nhanh.',
            '- backups/autosave_*.json : 3 bản sao lưu xoay vòng gần nhất.',
            '- assets/              : Tệp âm thanh gốc dùng trong dự án.',
            '',
            'Nếu mất điện đột ngột khiến project.json lỗi, mở Thanh Âm Việt và chọn project.bak.json hoặc backups/autosave_*.json.',
          ].join('\n')
        );
        filesWritten++;
      }

      // Bước 6: Đồng bộ tăng dần tệp âm thanh gốc vào assets/ (chỉ chép file mới)
      let assetsSynced = 0;
      if (this.meta.includeAssets && opts?.readAssetBytes) {
        const usedIds = collectUsedAudioIds(duAn);
        if (usedIds.length > 0) {
          const assetsDir = await projDir.getDirectoryHandle('assets', { create: true });
          for (const assetId of usedIds) {
            const cacheKey = `${projectSubdirName}/${assetId}`;
            if (this.syncedAssetCache.has(cacheKey)) continue;
            const safeFileName = `${assetId.replace(/[^a-zA-Z0-9._-]/g, '_')}.wav`;
            let exists = false;
            try {
              await assetsDir.getFileHandle(safeFileName);
              exists = true;
            } catch {
              exists = false;
            }
            if (exists) {
              this.syncedAssetCache.add(cacheKey);
              continue;
            }
            const rawBytes = await opts.readAssetBytes(assetId);
            if (rawBytes && rawBytes.byteLength > 0) {
              await writeFileSafely(assetsDir, safeFileName, rawBytes);
              this.syncedAssetCache.add(cacheKey);
              assetsSynced++;
            }
          }
        }
      }

      const syncedAt = new Date().toISOString();
      this.meta = { ...this.meta, lastSyncAt: syncedAt, folderName: this.dirHandle.name };
      this.lastError = null;
      saveMeta(this.meta);

      return {
        syncedAt,
        filesWritten,
        assetsSynced,
        folderName: this.dirHandle.name,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi ghi tệp vào thư mục.';
      this.lastError = msg;
      throw err;
    } finally {
      this.isSyncing = false;
    }
  }

  public async loadLatestFromLinkedFolder(projectIdHint?: string): Promise<DuAnThanhAm | null> {
    if (!this.dirHandle) {
      this.dirHandle = (await loadHandleFromIDB()) as PermissionAwareHandle | null;
    }
    if (!this.dirHandle) return null;

    const state = await this.dirHandle.queryPermission?.({ mode: 'readwrite' });
    if (state !== 'granted') return null;

    const candidates = ['project.json', 'project.bak.json', 'autosave.json'];
    const entries = (this.dirHandle as unknown as {
      values: () => AsyncIterable<FileSystemHandle>;
    }).values();

    for await (const entry of entries) {
      if (entry.kind !== 'directory') continue;
      if (projectIdHint && !entry.name.endsWith(projectIdHint.slice(-6))) continue;
      const subDir = entry as FileSystemDirectoryHandle;
      for (const fname of candidates) {
        const txt = await readTextIfExists(subDir, fname);
        if (!txt) continue;
        try {
          const parsed = JSON.parse(txt);
          return migrateRawToDuAnThanhAm(parsed).duAn;
        } catch {
          continue;
        }
      }
    }
    return null;
  }
}

export const diskFolderSync = new DiskFolderSyncService();
