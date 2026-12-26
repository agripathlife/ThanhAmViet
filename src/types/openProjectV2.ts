import { DuAnThanhAm, KhoMauItem, LoaiThangAm, MauDaLuu } from './project';

export const OPEN_PROJECT_SCHEMA_VERSION = '2.0.0';
export const OPEN_PROJECT_APP_ID = 'thanh-am-viet-studio';
export const OPEN_PROJECT_APP_VERSION = '2.1.0';

export interface AssetManifestEntry {
  asset_id: string;
  kind: 'audio' | 'midi' | 'image';
  original_name: string;
  relative_path: string;
  uri_fallback?: string;
  mime_type: string;
  size_bytes: number;
  sha256?: string;
  duration_sec?: number;
  sample_rate_hz?: number;
  channels?: number;
  bundled: boolean;
}

export interface OpenMidiNoteV2 {
  note_id: string;
  pitch: number;
  start_beat: number;
  length_beat: number;
  velocity: number;
  voice?: 1 | 2;
  tie_next?: boolean;
  lyric?: string;
}

export interface OpenClipV2 {
  clip_id: string;
  track_id: string;
  name: string;
  kind: 'audio' | 'midi';
  start_sec: number;
  duration_sec: number;
  trim_start_sec: number;
  gain_db: number;
  fade_in_sec: number;
  fade_out_sec: number;
  pitch_semitones: number;
  time_stretch: number;
  reverse: boolean;
  asset_id: string | null;
  opfs_path?: string;
  midi_event_ref: string | null;
  take_group?: string | null;
  color?: string;
  is_pattern?: boolean;
  swing_percent?: number;
  pattern_rows?: unknown[];
  layers?: Array<{
    id: string;
    name: string;
    asset_id: string;
    offset_sec: number;
    gain: number;
  }>;
}

export interface OpenTrackV2 {
  track_id: string;
  name: string;
  kind: 'instrument' | 'audio' | 'group';
  color: string;
  bus_parent_id: string | null;
  gain_db: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  record_arm: boolean;
  send_fx_level: number;
  frozen?: {
    is_frozen: boolean;
    freeze_asset_id: string | null;
  };
  instrument?: {
    engine: string;
    params: Record<string, unknown>;
  };
  fx_chain: Array<{
    type: 'eq' | 'compressor' | 'reverb' | 'ducking';
    enabled: boolean;
    params: Record<string, unknown>;
  }>;
  visible_automation_param?: string | null;
}

export interface OpenAutomationLaneV2 {
  track_id: string;
  parameter: 'am_luong_db' | 'vi_tri_pan' | 'do_vang' | 'tan_so_cat';
  interpolation: 'linear';
  points: Array<{
    id: string;
    time_sec: number;
    value_norm: number;
  }>;
}

export interface OpenProjectV2 {
  $schema?: string;
  schema_version: string;
  app_id: string;
  app_version: string;
  project_id: string;
  metadata: {
    title: string;
    artist?: string;
    description?: string;
    tags?: string[];
    created_at: string;
    updated_at: string;
    source_extensions?: {
      scale_lock?: {
        enabled: boolean;
        scale_id: LoaiThangAm;
      };
      saved_patterns?: MauDaLuu[];
      step_sequencer?: unknown[];
      custom_samples_meta?: KhoMauItem[];
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  tempo_time_signature: {
    bpm: number;
    numerator: number;
    denominator: number;
    swing_percent: number;
    ppq: number;
    sample_rate_hz: number;
    duration_sec: number;
    tempo_map: Array<{ tick: number; bpm: number }>;
    markers: Array<{
      id: string;
      label: string;
      time_sec: number;
      note?: string;
    }>;
  };
  assets_manifest: AssetManifestEntry[];
  tracks: OpenTrackV2[];
  clips_or_regions: OpenClipV2[];
  midi_events: Record<string, { time_base: 'beat'; notes: OpenMidiNoteV2[] }>;
  automation: OpenAutomationLaneV2[];
  routing: {
    master: {
      gain_db: number;
      target_lufs: number;
      true_peak_ceiling_dbtp: number;
    };
    buses: Array<{
      bus_id: string;
      name: string;
      kind: 'aux' | 'group';
      gain_db: number;
    }>;
    sends: Array<{
      from_track_id: string;
      to_bus_id: string;
      level: number;
      pre_fader: boolean;
    }>;
    sidechains: Array<{
      target_track_id: string;
      source_track_id: string | null;
      enabled: boolean;
      reduction_db: number;
      threshold_db?: number;
      attack_ms?: number;
      release_ms?: number;
    }>;
  };
  [key: string]: unknown;
}

export interface ProjectIndexEntry {
  id: string;
  title: string;
  bpm: number;
  time_signature: '4/4' | '3/4' | '6/8';
  track_count: number;
  clip_count: number;
  duration_sec: number;
  updated_at: string;
  pinned?: boolean;
  schema_version: string;
  has_disk_sync?: boolean;
  disk_folder_name?: string;
}

export interface MissingAssetItem {
  asset_id: string;
  label: string;
  expected_path: string;
  used_in_tracks: string[];
  reason: 'not_in_opfs' | 'corrupt_checksum' | 'missing_from_package';
}

export interface RecoveryDraftInfo {
  project_id: string;
  title: string;
  saved_at: string;
  du_an: DuAnThanhAm;
}

export type ProjectTemplateId = 'trong' | 'beat' | 'ky_am' | 'chau_len_ba';

export interface ProjectTemplateInfo {
  id: ProjectTemplateId;
  ten: string;
  mo_ta: string;
  bpm_mac_dinh: number;
  nhip_phach: '4/4' | '3/4' | '6/8';
  so_ranh: number;
  mau_nhan: string;
}

export type DiskPermissionState =
  | 'unsupported'
  | 'unlinked'
  | 'prompt'
  | 'granted'
  | 'denied';

export interface DiskSyncConfig {
  enabled: boolean;
  intervalSec: 15 | 30 | 60 | 180;
  includeAssets: boolean;
  folderName: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  permission: DiskPermissionState;
  backupCount: number;
}

export interface OpenProjectLoadResult {
  duAn: DuAnThanhAm;
  schemaVersion: string;
  sourceFormat: 'thanham_zip' | 'open_json_v2' | 'legacy_json_v1';
  soMauDaNap: number;
  missingAssets: MissingAssetItem[];
  isReadOnlyFutureVersion: boolean;
  warnings: string[];
}
