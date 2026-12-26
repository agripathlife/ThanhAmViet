import { DuAnThanhAm, LoaiThangAm, RanhAmThanh } from '../types/project';
import { OPEN_PROJECT_SCHEMA_VERSION, OpenProjectV2 } from '../types/openProjectV2';
import { deserializeFromOpenProjectV2 } from './projectSerializer';

export interface MigrationResult {
  duAn: DuAnThanhAm;
  sourceVersion: string;
  sourceFormat: 'open_json_v2' | 'legacy_json_v1';
  isReadOnlyFutureVersion: boolean;
  warnings: string[];
}

function parseMajorVersion(ver?: string): number {
  if (!ver) return 1;
  const m = String(ver).trim().match(/^(\d+)/);
  return m ? parseInt(m[1], 10) : 1;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const VALID_SCALES: LoaiThangAm[] = [
  'tu_do',
  'do_truong',
  'la_thu',
  'ngu_cung_a_dong',
  'ngu_cung_dao_hoc',
];

function chuanHoaRanh(raw: Partial<RanhAmThanh>, idx: number): RanhAmThanh {
  const eq8 = Array.isArray(raw.hieu_ung_chuoi?.eq_8_dai) && raw.hieu_ung_chuoi!.eq_8_dai.length === 8
    ? raw.hieu_ung_chuoi!.eq_8_dai.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0))
    : [0, 0, 0, 0, 0, 0, 0, 0];

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : `ranh_${idx + 1}`,
    ten_ranh: typeof raw.ten_ranh === 'string' && raw.ten_ranh.trim() ? raw.ten_ranh : `Rãnh ${idx + 1}`,
    loai_ranh: raw.loai_ranh === 'nhom' ? 'nhom' : 'linh_hoat',
    ranh_nhom_id: raw.ranh_nhom_id ?? null,
    mau_sac: typeof raw.mau_sac === 'string' ? raw.mau_sac : '#FFCD00',
    am_luong_db: typeof raw.am_luong_db === 'number' && Number.isFinite(raw.am_luong_db) ? raw.am_luong_db : 0,
    vi_tri_pan: typeof raw.vi_tri_pan === 'number' && Number.isFinite(raw.vi_tri_pan) ? raw.vi_tri_pan : 0,
    gui_fx_muc: typeof raw.gui_fx_muc === 'number' && Number.isFinite(raw.gui_fx_muc) ? raw.gui_fx_muc : 0,
    tat_tieng: Boolean(raw.tat_tieng),
    doc_tau: Boolean(raw.doc_tau),
    thu_am: Boolean(raw.thu_am),
    da_dong_bang: Boolean(raw.da_dong_bang),
    su_kien_goc_truoc_dong_bang: Array.isArray(raw.su_kien_goc_truoc_dong_bang)
      ? raw.su_kien_goc_truoc_dong_bang
      : undefined,
    ten_tep_dong_bang: typeof raw.ten_tep_dong_bang === 'string' ? raw.ten_tep_dong_bang : undefined,
    hieu_ung_chuoi: {
      thu_tu: Array.isArray(raw.hieu_ung_chuoi?.thu_tu)
        ? raw.hieu_ung_chuoi!.thu_tu
        : ['eq', 'compressor', 'reverb', 'ducking'],
      eq_bat: Boolean(raw.hieu_ung_chuoi?.eq_bat ?? true),
      eq_8_dai: eq8,
      eq_tham_so: raw.hieu_ung_chuoi?.eq_tham_so,
      eq_hpf_80: Boolean(raw.hieu_ung_chuoi?.eq_hpf_80),
      bo_nen_bat: Boolean(raw.hieu_ung_chuoi?.bo_nen_bat),
      bo_nen: {
        nguong_db: raw.hieu_ung_chuoi?.bo_nen?.nguong_db ?? -16,
        ty_le: raw.hieu_ung_chuoi?.bo_nen?.ty_le ?? 3,
        tan_cong_ms: raw.hieu_ung_chuoi?.bo_nen?.tan_cong_ms ?? 15,
        nha_ms: raw.hieu_ung_chuoi?.bo_nen?.nha_ms ?? 120,
      },
      khong_gian_bat: Boolean(raw.hieu_ung_chuoi?.khong_gian_bat),
      khong_gian: {
        moi_truong: raw.hieu_ung_chuoi?.khong_gian?.moi_truong ?? 'phong_nho',
        do_vang: raw.hieu_ung_chuoi?.khong_gian?.do_vang ?? 0.2,
        do_tre_giay: raw.hieu_ung_chuoi?.khong_gian?.do_tre_giay ?? 0.22,
        hoi_tiep_tre: raw.hieu_ung_chuoi?.khong_gian?.hoi_tiep_tre ?? 0.2,
      },
      ha_nen_tu_dong: {
        bat: Boolean(raw.hieu_ung_chuoi?.ha_nen_tu_dong?.bat),
        ranh_chuan_id: raw.hieu_ung_chuoi?.ha_nen_tu_dong?.ranh_chuan_id ?? null,
        muc_giam_db: raw.hieu_ung_chuoi?.ha_nen_tu_dong?.muc_giam_db ?? -8,
        nguong_db: raw.hieu_ung_chuoi?.ha_nen_tu_dong?.nguong_db,
        tan_cong_ms: raw.hieu_ung_chuoi?.ha_nen_tu_dong?.tan_cong_ms,
        nha_ms: raw.hieu_ung_chuoi?.ha_nen_tu_dong?.nha_ms,
      },
    },
    danh_sach_su_kien: Array.isArray(raw.danh_sach_su_kien)
      ? raw.danh_sach_su_kien.map((sk, sIdx) => ({
          ...sk,
          id: typeof sk.id === 'string' && sk.id.trim() ? sk.id : `sk_${idx}_${sIdx}`,
          ten_su_kien: typeof sk.ten_su_kien === 'string' ? sk.ten_su_kien : `Clip ${sIdx + 1}`,
          loai: sk.loai === 'audio' ? 'audio' : 'midi',
          moc_thoi_gian: Number.isFinite(sk.moc_thoi_gian) ? Math.max(0, sk.moc_thoi_gian) : 0,
          thoi_luong: Number.isFinite(sk.thoi_luong) ? Math.max(0.1, sk.thoi_luong) : 1,
          cat_dau: Number.isFinite(sk.cat_dau) ? Math.max(0, sk.cat_dau) : 0,
          dao_nguoc: Boolean(sk.dao_nguoc),
          toc_do_thoi_gian: Number.isFinite(sk.toc_do_thoi_gian) ? Math.min(2, Math.max(0.5, sk.toc_do_thoi_gian)) : 1,
          cao_do_ban_cung: Number.isFinite(sk.cao_do_ban_cung) ? Math.min(12, Math.max(-12, sk.cao_do_ban_cung)) : 0,
          noi_cheo_vao: Number.isFinite(sk.noi_cheo_vao) ? Math.max(0, sk.noi_cheo_vao) : 0,
          noi_cheo_ra: Number.isFinite(sk.noi_cheo_ra) ? Math.max(0, sk.noi_cheo_ra) : 0,
          am_luong_db: typeof sk.am_luong_db === 'number' && Number.isFinite(sk.am_luong_db) ? sk.am_luong_db : 0,
        }))
      : [],
    duong_cong_tu_dong: {
      am_luong_db: Array.isArray(raw.duong_cong_tu_dong?.am_luong_db) ? raw.duong_cong_tu_dong!.am_luong_db : [],
      vi_tri_pan: Array.isArray(raw.duong_cong_tu_dong?.vi_tri_pan) ? raw.duong_cong_tu_dong!.vi_tri_pan : [],
      do_vang: Array.isArray(raw.duong_cong_tu_dong?.do_vang) ? raw.duong_cong_tu_dong!.do_vang : [],
      tan_so_cat: Array.isArray(raw.duong_cong_tu_dong?.tan_so_cat) ? raw.duong_cong_tu_dong!.tan_so_cat : [],
    },
    thong_so_tu_dong_hien_thi: raw.thong_so_tu_dong_hien_thi ?? null,
    bo_tong_hop: {
      loai_song: raw.bo_tong_hop?.loai_song ?? 'triangle',
      adsr: {
        bat_giay: raw.bo_tong_hop?.adsr?.bat_giay ?? 0.015,
        giam_giay: raw.bo_tong_hop?.adsr?.giam_giay ?? 0.25,
        ngan_muc: raw.bo_tong_hop?.adsr?.ngan_muc ?? 0.4,
        tat_giay: raw.bo_tong_hop?.adsr?.tat_giay ?? 0.35,
      },
      bo_loc: {
        loai: raw.bo_tong_hop?.bo_loc?.loai ?? 'lowpass',
        tan_so_cat: raw.bo_tong_hop?.bo_loc?.tan_so_cat ?? 6500,
        cong_huong: raw.bo_tong_hop?.bo_loc?.cong_huong ?? 1.2,
      },
    },
  };
}

export function chuanHoaDuAnLegacyV1(raw: Partial<DuAnThanhAm>, warnings: string[]): DuAnThanhAm {
  if (!Array.isArray(raw.danh_sach_ranh) || raw.danh_sach_ranh.length === 0) {
    throw new Error('Dự án không có danh sách rãnh hợp lệ.');
  }

  const bpm = typeof raw.nhip_bpm === 'number' && Number.isFinite(raw.nhip_bpm)
    ? Math.max(40, Math.min(240, raw.nhip_bpm))
    : 104;
  if (bpm !== raw.nhip_bpm) {
    warnings.push('Đã chuẩn hóa giá trị BPM về phạm vi hợp lệ (40–240).');
  }

  const nhipPhach = raw.nhip_phach === '3/4' || raw.nhip_phach === '6/8' ? raw.nhip_phach : '4/4';
  const scale = VALID_SCALES.includes(raw.thang_am_khoa as LoaiThangAm)
    ? (raw.thang_am_khoa as LoaiThangAm)
    : 'tu_do';

  const trackList = raw.danh_sach_ranh.map((r, i) => chuanHoaRanh(r, i));

  // Kiểm tra clip/tham chiếu rãnh hợp lệ
  const trackIds = new Set(trackList.map((r) => r.id));
  for (const r of trackList) {
    if (r.ranh_nhom_id && !trackIds.has(r.ranh_nhom_id)) {
      r.ranh_nhom_id = null;
      warnings.push(`Rãnh "${r.ten_ranh}" trỏ đến nhóm không tồn tại; đã tự gỡ liên kết nhóm.`);
    }
    if (r.hieu_ung_chuoi.ha_nen_tu_dong.ranh_chuan_id && !trackIds.has(r.hieu_ung_chuoi.ha_nen_tu_dong.ranh_chuan_id)) {
      r.hieu_ung_chuoi.ha_nen_tu_dong.ranh_chuan_id = null;
      r.hieu_ung_chuoi.ha_nen_tu_dong.bat = false;
      warnings.push(`Ducking ở rãnh "${r.ten_ranh}" thiếu rãnh chuẩn; đã tạm tắt.`);
    }
  }

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : `prj_${Date.now()}`,
    ten_du_an: typeof raw.ten_du_an === 'string' && raw.ten_du_an.trim() ? raw.ten_du_an : 'Dự án chưa đặt tên',
    phien_ban: OPEN_PROJECT_SCHEMA_VERSION,
    ngay_cap_nhat: typeof raw.ngay_cap_nhat === 'string' ? raw.ngay_cap_nhat : new Date().toISOString(),
    nhip_bpm: bpm,
    nhip_phach: nhipPhach,
    swing_phan_tram: typeof raw.swing_phan_tram === 'number' ? raw.swing_phan_tram : 0,
    do_dai_giay: typeof raw.do_dai_giay === 'number' && raw.do_dai_giay > 0 ? raw.do_dai_giay : 32,
    thang_am_khoa: scale,
    khoa_thang_am_bat: Boolean(raw.khoa_thang_am_bat),
    danh_sach_ranh: trackList,
    the_danh_dau_sfx: Array.isArray(raw.the_danh_dau_sfx) ? raw.the_danh_dau_sfx : [],
    luoi_go_nhip: Array.isArray(raw.luoi_go_nhip) ? raw.luoi_go_nhip : [],
    mau_da_luu: Array.isArray(raw.mau_da_luu) ? raw.mau_da_luu : [],
  };
}

export function migrateRawToDuAnThanhAm(parsed: unknown): MigrationResult {
  if (!isObject(parsed)) {
    throw new Error('Nội dung tệp dự án không phải JSON object hợp lệ.');
  }

  const warnings: string[] = [];
  const supportedMajor = parseMajorVersion(OPEN_PROJECT_SCHEMA_VERSION);

  // Nhận diện OpenProjectV2 (schema_version + tracks)
  if (typeof parsed.schema_version === 'string' && Array.isArray(parsed.tracks)) {
    const fileMajor = parseMajorVersion(parsed.schema_version);
    const isFuture = fileMajor > supportedMajor;
    if (isFuture) {
      warnings.push(
        `Tệp dùng chuẩn schema v${parsed.schema_version} mới hơn bản ứng dụng hỗ trợ (v${OPEN_PROJECT_SCHEMA_VERSION}). Mở ở chế độ xem an toàn (Chỉ đọc).`
      );
    }
    const rawDuAn = deserializeFromOpenProjectV2(parsed as unknown as OpenProjectV2);
    const duAn = chuanHoaDuAnLegacyV1(rawDuAn, warnings);
    return {
      duAn,
      sourceVersion: parsed.schema_version,
      sourceFormat: 'open_json_v2',
      isReadOnlyFutureVersion: isFuture,
      warnings,
    };
  }

  // Nhận diện dự án cũ v1 (DuAnThanhAm / du_an.json)
  if (Array.isArray(parsed.danh_sach_ranh)) {
    const oldVer = typeof parsed.phien_ban === 'string' ? parsed.phien_ban : '1.0';
    warnings.push(`Đã tự nâng cấp dự án từ định dạng cũ (v${oldVer}) lên chuẩn mở v${OPEN_PROJECT_SCHEMA_VERSION}.`);
    const duAn = chuanHoaDuAnLegacyV1(parsed as Partial<DuAnThanhAm>, warnings);
    return {
      duAn,
      sourceVersion: oldVer,
      sourceFormat: 'legacy_json_v1',
      isReadOnlyFutureVersion: false,
      warnings,
    };
  }

  throw new Error('Tệp JSON không khớp chuẩn dự án Thanh Âm Việt (v1/v2).');
}
