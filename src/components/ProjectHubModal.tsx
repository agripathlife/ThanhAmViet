import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  FileCode2,
  FolderOpen,
  FolderSync,
  HardDriveDownload,
  Music,
  Pin,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { DuAnThanhAm } from '../types/project';
import {
  DiskSyncConfig,
  ProjectIndexEntry,
  ProjectTemplateId,
} from '../types/openProjectV2';
import { DANH_SACH_MAU_DU_AN } from '../storage/projectTemplates';
import {
  deleteProjectById,
  exportOpenJsonBlob,
  exportThanhamPackage,
  listRecentProjects,
  togglePinProject,
} from '../storage/projectRepository';
import { slugifyProjectName } from '../storage/projectSerializer';
import { taiXuongFile } from '../storage/localStore';

export type ProjectHubTab = 'gan_day' | 'tao_moi' | 'dong_bo_thu_muc' | 'dong_goi';

interface ProjectHubModalProps {
  duAnHienTai: DuAnThanhAm;
  isDirty: boolean;
  initialTab?: ProjectHubTab;
  diskConfig: DiskSyncConfig;
  isSyncingDisk: boolean;
  layBufferChoId: (maAm: string) => Promise<AudioBuffer>;
  onClose: () => void;
  onCreateFromTemplate: (
    templateId: ProjectTemplateId,
    opts: { tenDuAn: string; bpm: number; nhipPhach: '4/4' | '3/4' | '6/8' }
  ) => void;
  onOpenRecent: (projectId: string) => void;
  onOpenFile: (file: File) => void;
  onQuickSave: () => void;
  onChooseDiskFolder: () => void;
  onRequestDiskPermission: () => void;
  onSyncDiskNow: () => void;
  onUpdateDiskSettings: (patch: Partial<Pick<DiskSyncConfig, 'enabled' | 'intervalSec' | 'includeAssets'>>) => void;
  onUnlinkDiskFolder: () => void;
  onLoadFromDiskFolder: () => void;
  onExportMidi: () => void;
  onOpenExportModal: () => void;
  onThongBao: (msg: string) => void;
}

function formatTime(iso: string | null): string {
  if (!iso) return 'Chưa có';
  try {
    const d = new Date(iso);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(
      d.getHours()
    ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch {
    return iso;
  }
}

export const ProjectHubModal: React.FC<ProjectHubModalProps> = ({
  duAnHienTai,
  isDirty,
  initialTab = 'gan_day',
  diskConfig,
  isSyncingDisk,
  layBufferChoId,
  onClose,
  onCreateFromTemplate,
  onOpenRecent,
  onOpenFile,
  onQuickSave,
  onChooseDiskFolder,
  onRequestDiskPermission,
  onSyncDiskNow,
  onUpdateDiskSettings,
  onUnlinkDiskFolder,
  onLoadFromDiskFolder,
  onExportMidi,
  onOpenExportModal,
  onThongBao,
}) => {
  const [tab, setTab] = useState<ProjectHubTab>(initialTab);
  const [recentList, setRecentList] = useState<ProjectIndexEntry[]>([]);
  const [search, setSearch] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplateId>('trong');
  const [newTitle, setNewTitle] = useState('Dự án mới');
  const [newBpm, setNewBpm] = useState(100);
  const [newTimeSig, setNewTimeSig] = useState<'4/4' | '3/4' | '6/8'>('4/4');
  const [packingMode, setPackingMode] = useState<'full' | 'light' | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let alive = true;
    void listRecentProjects().then((rows) => {
      if (alive) setRecentList(rows);
    });
    return () => {
      alive = false;
    };
  }, [duAnHienTai.id, duAnHienTai.ngay_cap_nhat]);

  const filteredRecent = recentList.filter((item) =>
    item.title.toLowerCase().includes(search.trim().toLowerCase())
  );

  const handleSelectTemplate = (id: ProjectTemplateId) => {
    setSelectedTemplate(id);
    const info = DANH_SACH_MAU_DU_AN.find((t) => t.id === id);
    if (info) {
      setNewBpm(info.bpm_mac_dinh);
      setNewTimeSig(info.nhip_phach);
      setNewTitle(id === 'chau_len_ba' ? 'Cháu Lên Ba (Full)' : info.ten);
    }
  };

  const handlePack = async (mode: 'full' | 'light') => {
    setPackingMode(mode);
    try {
      const { blob, soTepAmThanh, kichThuocMB } = await exportThanhamPackage(
        duAnHienTai,
        mode,
        layBufferChoId
      );
      const slug = slugifyProjectName(duAnHienTai.ten_du_an);
      const suffix = mode === 'light' ? '_nhe' : '';
      taiXuongFile(blob, `${slug}${suffix}.thanham`);
      onThongBao(
        mode === 'full'
          ? `Đã đóng gói .thanham đầy đủ (${soTepAmThanh} tệp âm, ${kichThuocMB} MB).`
          : `Đã xuất gói .thanham nhẹ (${kichThuocMB} MB, chỉ cấu trúc & MIDI).`
      );
    } catch (err) {
      onThongBao(err instanceof Error ? err.message : 'Lỗi khi đóng gói dự án .thanham.');
    } finally {
      setPackingMode(null);
    }
  };

  const handleExportOpenJson = () => {
    const slug = slugifyProjectName(duAnHienTai.ten_du_an);
    const blob = exportOpenJsonBlob(duAnHienTai);
    taiXuongFile(blob, `${slug}.thanham.json`);
    onThongBao('Đã xuất tệp chuẩn mở .thanham.json (schema v2.0.0).');
  };

  const tabs: Array<{ id: ProjectHubTab; label: string; icon: React.ReactNode }> = [
    { id: 'gan_day', label: 'Gần đây & Mở', icon: <FolderOpen className="w-3.5 h-3.5" /> },
    { id: 'tao_moi', label: 'Tạo mới', icon: <Plus className="w-3.5 h-3.5" /> },
    {
      id: 'dong_bo_thu_muc',
      label: 'Thư mục tự lưu',
      icon: <FolderSync className="w-3.5 h-3.5" />,
    },
    { id: 'dong_goi', label: 'Đóng gói & Xuất', icon: <Archive className="w-3.5 h-3.5" /> },
  ];

  const permBadge = () => {
    switch (diskConfig.permission) {
      case 'granted':
        return (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-[#4B5E3B]/35 text-[#B9D1A5] border border-[#6E8758]/60">
            <CheckCircle2 className="w-3 h-3" /> Đã cấp quyền ghi
          </span>
        );
      case 'prompt':
        return (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-[#3A2C12] text-[#FFCD00] border border-[#FFCD00]/50">
            <ShieldCheck className="w-3 h-3" /> Cần cấp lại quyền
          </span>
        );
      case 'denied':
        return (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-[#3B1717] text-red-300 border border-[#DA251D]/60">
            Đã bị từ chối quyền
          </span>
        );
      case 'unsupported':
        return (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium bg-[#1D222D] text-slate-400 border border-[#2C3344]">
            Trình duyệt chưa hỗ trợ
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium bg-[#1D222D] text-slate-300 border border-[#2C3344]">
            Chưa liên kết thư mục
          </span>
        );
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/75 lg:p-4 backdrop-blur-xs"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".thanham,.zip,.json,application/json,application/zip"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            onOpenFile(f);
            onClose();
          }
        }}
        className="hidden"
      />
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full lg:max-w-3xl max-h-[88vh] flex flex-col rounded-t-2xl lg:rounded-xl border border-[#2B3242] bg-[#12151C] text-[#ECEFF4] overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#232834] bg-[#161A23] shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#FFCD00] flex items-center gap-2 truncate">
              <span>Quản lý Dự án</span>
              {isDirty && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#DA251D]/25 text-red-200 border border-[#DA251D]/40">
                  Có thay đổi chưa lưu
                </span>
              )}
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              Đang mở: <strong className="text-slate-200">{duAnHienTai.ten_du_an}</strong> · Chuẩn mở v2.0.0
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onQuickSave}
              className="flex items-center gap-1.5 rounded-md bg-[#4B5E3B] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5F744B] transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Lưu nhanh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#232834]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto px-3 py-2 border-b border-[#232834] bg-[#10131A] shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-[#FFCD00] text-[#1C0F0D]'
                  : 'text-slate-300 hover:bg-[#1C212C] hover:text-white'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
              {t.id === 'dong_bo_thu_muc' && diskConfig.permission === 'granted' && diskConfig.enabled && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#6E8758]" />
              )}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'gan_day' && (
            <div className="space-y-4">
              {/* Vùng kéo thả / mở tệp cục bộ */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) {
                    onOpenFile(f);
                    onClose();
                  }
                }}
                className={`flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border-2 border-dashed p-4 transition-colors ${
                  dragOver
                    ? 'border-[#FFCD00] bg-[#FFCD00]/10'
                    : 'border-[#2E3647] bg-[#0D1016]'
                }`}
              >
                <div className="flex items-center gap-3 text-center sm:text-left">
                  <Upload className="w-5 h-5 text-[#FFCD00] shrink-0 hidden sm:block" />
                  <div>
                    <p className="text-xs font-semibold text-slate-100">
                      Mở tệp dự án từ máy cục bộ hoặc kéo-thả vào đây
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Hỗ trợ gói <span className="font-mono-tabular text-slate-200">.thanham</span>,{' '}
                      <span className="font-mono-tabular text-slate-200">.thanham.json</span>,{' '}
                      <span className="font-mono-tabular text-slate-200">du_an.json</span> cũ (tự nâng cấp v1 → v2)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[38px] px-3 py-1.5 rounded-md bg-[#FFCD00] text-[#1C0F0D] text-xs font-bold hover:bg-[#FFD933] whitespace-nowrap shrink-0"
                >
                  Chọn tệp...
                </button>
              </div>

              {/* Tìm kiếm + danh sách gần đây */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#8BA872]" />
                    <span>Dự án gần đây ({filteredRecent.length})</span>
                  </h3>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Lọc theo tên..."
                    className="w-44 rounded-md border border-[#2A3140] bg-[#0C0E12] px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#FFCD00]"
                  />
                </div>

                {filteredRecent.length === 0 ? (
                  <p className="rounded-lg border border-[#232834] bg-[#0E1117] p-4 text-center text-xs text-slate-400">
                    Chưa có dự án nào được lưu vào danh sách gần đây. Nhấn <strong>Lưu nhanh</strong> hoặc tạo dự án mới.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {filteredRecent.map((item) => {
                      const isCurrent = item.id === duAnHienTai.id;
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition-colors ${
                            isCurrent
                              ? 'border-[#FFCD00]/55 bg-[#221A14]'
                              : 'border-[#232834] bg-[#0E1117] hover:border-[#3A4356]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onOpenRecent(item.id);
                              onClose();
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <p className="text-xs font-semibold text-slate-100 truncate flex items-center gap-1.5">
                              <span>{item.title}</span>
                              {isCurrent && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-[#FFCD00]/20 text-[#FFCD00]">
                                  Đang mở
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-400 font-mono-tabular truncate">
                              {item.bpm} BPM · {item.time_signature} · {item.track_count} rãnh · {item.clip_count} clip ·{' '}
                              {formatTime(item.updated_at)}
                            </p>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => void togglePinProject(item.id).then(setRecentList)}
                              title={item.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
                              className={`p-1.5 rounded hover:bg-[#1E2430] ${
                                item.pinned ? 'text-[#FFCD00]' : 'text-slate-500 hover:text-slate-200'
                              }`}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isCurrent}
                              onClick={() => {
                                void deleteProjectById(item.id).then((rows) => {
                                  setRecentList(rows);
                                  onThongBao(`Đã xóa "${item.title}" khỏi danh sách cục bộ.`);
                                });
                              }}
                              title={isCurrent ? 'Không thể xóa dự án đang mở' : 'Xóa khỏi bộ nhớ cục bộ'}
                              className="p-1.5 rounded text-slate-500 hover:text-red-400 hover:bg-[#2A1919] disabled:opacity-30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'tao_moi' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DANH_SACH_MAU_DU_AN.map((tpl) => {
                  const active = selectedTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl.id)}
                      className={`text-left rounded-xl border p-3 transition-colors ${
                        active
                          ? 'border-[#FFCD00] bg-[#241B14]'
                          : 'border-[#252C3B] bg-[#0E1117] hover:border-[#3D465A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold text-slate-100">{tpl.ten}</span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: tpl.mau_nhan }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed mb-2">{tpl.mo_ta}</p>
                      <p className="text-[10px] font-mono-tabular text-slate-300">
                        {tpl.bpm_mac_dinh} BPM · {tpl.nhip_phach} · {tpl.so_ranh} rãnh
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-xl border border-[#232834] bg-[#0E1117] p-3">
                <label className="sm:col-span-1 block">
                  <span className="text-[11px] text-slate-400 block mb-1">Tên dự án</span>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-[#FFCD00]"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-400 block mb-1">Nhịp độ (BPM)</span>
                  <input
                    type="number"
                    min={40}
                    max={220}
                    value={newBpm}
                    onChange={(e) => setNewBpm(Math.max(40, Math.min(220, parseInt(e.target.value, 10) || 100)))}
                    className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-2.5 py-1.5 text-xs font-mono-tabular text-slate-100 focus:outline-none focus:border-[#FFCD00]"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-400 block mb-1">Số chỉ nhịp</span>
                  <select
                    value={newTimeSig}
                    onChange={(e) => setNewTimeSig(e.target.value as '4/4' | '3/4' | '6/8')}
                    className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-2.5 py-1.5 text-xs font-mono-tabular text-slate-100 focus:outline-none focus:border-[#FFCD00]"
                  >
                    <option value="4/4">4/4</option>
                    <option value="3/4">3/4</option>
                    <option value="6/8">6/8</option>
                  </select>
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onCreateFromTemplate(selectedTemplate, {
                      tenDuAn: newTitle,
                      bpm: newBpm,
                      nhipPhach: newTimeSig,
                    });
                    onClose();
                  }}
                  className="min-h-[40px] flex items-center gap-1.5 rounded-md bg-[#FFCD00] px-4 py-2 text-xs font-bold text-[#1C0F0D] hover:bg-[#FFD933]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tạo dự án ngay</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'dong_bo_thu_muc' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#5F744B]/60 bg-[#151D15] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-[#C5DBB2] flex items-center gap-1.5">
                      <FolderSync className="w-4 h-4 text-[#9FC084]" />
                      <span>Tự lưu định kỳ ra thư mục thật (Chống cúp điện)</span>
                    </h3>
                    <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                      Xin quyền ghi vào một thư mục trên máy (ví dụ: <code className="text-[#FFCD00]">Documents/ThanhAmViet</code>) để ứng dụng ghi trực tiếp dự án định kỳ kèm bản dự phòng.
                    </p>
                  </div>
                  {permBadge()}
                </div>

                {diskConfig.permission === 'unsupported' ? (
                  <p className="rounded-lg border border-[#3B2E1E] bg-[#241B12] p-2.5 text-[11px] text-[#FFCD00]">
                    Trình duyệt hiện tại (ví dụ: Safari iOS / Firefox) chưa hỗ trợ ghi trực tiếp thư mục. Hãy dùng <strong>Chrome / Edge trên PC</strong> để bật tính năng này — dự án của bạn vẫn luôn được tự lưu cục bộ trong OPFS và có thể xuất gói <strong>.thanham</strong>.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={onChooseDiskFolder}
                        className="min-h-[38px] flex items-center gap-1.5 rounded-md bg-[#FFCD00] px-3 py-1.5 text-xs font-bold text-[#1C0F0D] hover:bg-[#FFD933]"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{diskConfig.folderName ? 'Đổi thư mục lưu...' : 'Chọn thư mục & xin quyền ghi'}</span>
                      </button>

                      {diskConfig.permission === 'prompt' && (
                        <button
                          type="button"
                          onClick={onRequestDiskPermission}
                          className="min-h-[38px] flex items-center gap-1.5 rounded-md bg-[#DA251D] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#B91C1C]"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Cấp quyền lại</span>
                        </button>
                      )}

                      {diskConfig.folderName && diskConfig.permission === 'granted' && (
                        <>
                          <button
                            type="button"
                            disabled={isSyncingDisk}
                            onClick={onSyncDiskNow}
                            className="min-h-[38px] flex items-center gap-1.5 rounded-md border border-[#8BA872] bg-[#4B5E3B]/40 px-3 py-1.5 text-xs font-semibold text-[#E5F2DA] hover:bg-[#4B5E3B]/65 disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingDisk ? 'animate-spin' : ''}`} />
                            <span>{isSyncingDisk ? 'Đang ghi...' : 'Lưu vào thư mục ngay'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={onLoadFromDiskFolder}
                            className="min-h-[38px] flex items-center gap-1.5 rounded-md border border-[#2F3748] bg-[#161A23] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#FFCD00]/60"
                          >
                            <HardDriveDownload className="w-3.5 h-3.5" />
                            <span>Nạp bản từ thư mục</span>
                          </button>
                        </>
                      )}

                      {diskConfig.folderName && (
                        <button
                          type="button"
                          onClick={onUnlinkDiskFolder}
                          className="min-h-[38px] flex items-center gap-1 rounded-md border border-[#3B2626] bg-[#1C1212] px-2.5 py-1.5 text-xs text-red-300 hover:text-red-200"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          <span>Gỡ liên kết</span>
                        </button>
                      )}
                    </div>

                    {diskConfig.folderName && (
                      <div className="rounded-lg border border-[#2B3729] bg-[#0E130E] p-3 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-slate-300">
                            Thư mục đang gắn: <strong className="text-[#FFCD00] font-mono-tabular">{diskConfig.folderName}</strong>
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono-tabular">
                            Lần ghi gần nhất: {formatTime(diskConfig.lastSyncAt)}
                          </span>
                        </div>
                        {diskConfig.lastError && (
                          <p className="text-[11px] text-red-300">{diskConfig.lastError}</p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Tùy chỉnh chu kỳ & bảo vệ */}
              <div className="rounded-xl border border-[#232834] bg-[#0E1117] p-3.5 space-y-3">
                <h4 className="text-xs font-semibold text-slate-200">Thiết lập tự động lưu định kỳ</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex items-center justify-between gap-2 rounded-lg border border-[#232834] bg-[#141820] px-3 py-2 cursor-pointer">
                    <span className="text-slate-200">Tự động cập nhật ra thư mục</span>
                    <input
                      type="checkbox"
                      checked={diskConfig.enabled}
                      onChange={(e) => onUpdateDiskSettings({ enabled: e.target.checked })}
                      className="accent-[#FFCD00] w-4 h-4"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-[#232834] bg-[#141820] px-3 py-2">
                    <span className="text-slate-200">Chu kỳ lưu định kỳ</span>
                    <select
                      value={diskConfig.intervalSec}
                      onChange={(e) =>
                        onUpdateDiskSettings({
                          intervalSec: Number(e.target.value) as 15 | 30 | 60 | 180,
                        })
                      }
                      className="rounded border border-[#2C3446] bg-[#0C0E12] px-2 py-1 text-xs font-mono-tabular text-[#FFCD00]"
                    >
                      <option value={15}>15 giây</option>
                      <option value={30}>30 giây (Khuyên dùng)</option>
                      <option value={60}>1 phút</option>
                      <option value={180}>3 phút</option>
                    </select>
                  </label>

                  <label className="sm:col-span-2 flex items-center justify-between gap-2 rounded-lg border border-[#232834] bg-[#141820] px-3 py-2 cursor-pointer">
                    <div>
                      <p className="text-slate-200">Đồng bộ kèm tệp âm thanh gốc vào thư mục <code className="text-[#9FC084]">assets/</code></p>
                      <p className="text-[11px] text-slate-400">Chỉ chép tệp mới chưa có sẵn, tránh ghi đè tốn ổ cứng.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={diskConfig.includeAssets}
                      onChange={(e) => onUpdateDiskSettings({ includeAssets: e.target.checked })}
                      className="accent-[#FFCD00] w-4 h-4 shrink-0"
                    />
                  </label>
                </div>

                <div className="rounded-lg border border-[#232834] bg-[#12161E] p-3 text-[11px] text-slate-300 space-y-1">
                  <p className="font-semibold text-[#FFCD00]">Cơ chế ghi an toàn chống hỏng file khi cúp điện:</p>
                  <p>1. Sao chép bản cũ sang <code>project.bak.json</code> → 2. Ghi nháp <code>project.tmp.json</code> → 3. Cập nhật <code>project.json</code> &amp; <code>autosave.json</code> → 4. Xoay vòng 3 bản trong <code>backups/autosave_1..3.json</code>.</p>
                </div>
              </div>
            </div>
          )}

          {tab === 'dong_goi' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[#FFCD00]/45 bg-[#1B1612] p-3.5 space-y-2">
                <h4 className="text-xs font-bold text-[#FFCD00] flex items-center gap-1.5">
                  <Archive className="w-4 h-4" />
                  <span>Gói đầy đủ (.thanham)</span>
                </h4>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Đóng gói <code>project.json</code> (v2) kèm toàn bộ âm thanh đang dùng vào <code>assets/</code> có SHA-256. Chia sẻ máy khác không bị thiếu tệp.
                </p>
                <button
                  type="button"
                  disabled={packingMode !== null}
                  onClick={() => void handlePack('full')}
                  className="w-full min-h-[38px] rounded-md bg-[#FFCD00] px-3 py-1.5 text-xs font-bold text-[#1C0F0D] hover:bg-[#FFD933] disabled:opacity-50"
                >
                  {packingMode === 'full' ? 'Đang đóng gói...' : 'Tải gói .thanham (Đầy đủ)'}
                </button>
              </div>

              <div className="rounded-xl border border-[#5F744B]/60 bg-[#151D15] p-3.5 space-y-2">
                <h4 className="text-xs font-bold text-[#C5DBB2] flex items-center gap-1.5">
                  <Archive className="w-4 h-4" />
                  <span>Gói nhẹ (.thanham)</span>
                </h4>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Chỉ đóng gói cấu trúc, nốt MIDI, lời hát, automation &amp; manifest tham chiếu — siêu nhẹ để trao đổi nhanh hoặc lưu Git.
                </p>
                <button
                  type="button"
                  disabled={packingMode !== null}
                  onClick={() => void handlePack('light')}
                  className="w-full min-h-[38px] rounded-md bg-[#4B5E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5F744B] disabled:opacity-50"
                >
                  {packingMode === 'light' ? 'Đang xuất...' : 'Tải gói .thanham (Nhẹ)'}
                </button>
              </div>

              <div className="rounded-xl border border-[#2A3140] bg-[#0E1117] p-3.5 space-y-2">
                <h4 className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                  <FileCode2 className="w-4 h-4 text-[#FFCD00]" />
                  <span>JSON chuẩn mở (.thanham.json)</span>
                </h4>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Tệp JSON sạch (đã tách dữ liệu sóng <code>peaks[]</code>), có <code>schema_version: &quot;2.0.0&quot;</code>, dễ đọc/debug và liên thông script.
                </p>
                <button
                  type="button"
                  onClick={handleExportOpenJson}
                  className="w-full min-h-[38px] rounded-md border border-[#3B4457] bg-[#171C26] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-[#FFCD00]"
                >
                  Xuất .thanham.json
                </button>
              </div>

              <div className="rounded-xl border border-[#2A3140] bg-[#0E1117] p-3.5 space-y-2">
                <h4 className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                  <Music className="w-4 h-4 text-[#EF4444]" />
                  <span>Trao đổi DAW khác</span>
                </h4>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Xuất MIDI đa rãnh (.mid kèm marker, tempo &amp; lời hát UTF-8) hoặc từng rãnh WAV Stems (.zip) để mở trong REAPER, Ableton, FL Studio, Ardour.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onExportMidi}
                    className="flex-1 min-h-[38px] rounded-md border border-[#B91C1C]/60 bg-[#261415] px-2.5 py-1.5 text-xs font-semibold text-red-200 hover:bg-[#361A1C]"
                  >
                    Xuất .mid
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenExportModal();
                    }}
                    className="flex-1 min-h-[38px] rounded-md border border-[#3B4457] bg-[#171C26] px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:border-[#FFCD00]"
                  >
                    WAV / Stems
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
