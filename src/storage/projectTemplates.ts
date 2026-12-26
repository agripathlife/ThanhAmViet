import { DuAnThanhAm, HangLuoiNhip } from '../types/project';
import { OPEN_PROJECT_SCHEMA_VERSION, ProjectTemplateId, ProjectTemplateInfo } from '../types/openProjectV2';
import { taoDuAnMau, taoRanhMoi } from '../audio/defaultProject';

export const DANH_SACH_MAU_DU_AN: ProjectTemplateInfo[] = [
  {
    id: 'trong',
    ten: 'Dự án trống',
    mo_ta: '2 rãnh sẵn sàng (Giai điệu MIDI & Âm thanh) để bắt đầu nhanh.',
    bpm_mac_dinh: 100,
    nhip_phach: '4/4',
    so_ranh: 2,
    mau_nhan: '#FFCD00',
  },
  {
    id: 'beat',
    ten: 'Beat / Nhạc nền',
    mo_ta: '4 rãnh (Trống, Bass, Hợp âm, FX) kèm lưới gõ 16 bước cơ bản.',
    bpm_mac_dinh: 120,
    nhip_phach: '4/4',
    so_ranh: 4,
    mau_nhan: '#DA251D',
  },
  {
    id: 'ky_am',
    ten: 'Giai điệu & Ký âm A4',
    mo_ta: 'Tối ưu soạn nốt và viết lời hát tiếng Việt trên khuông nhạc Sheet A4.',
    bpm_mac_dinh: 96,
    nhip_phach: '4/4',
    so_ranh: 2,
    mau_nhan: '#5F744B',
  },
  {
    id: 'chau_len_ba',
    ten: 'Bản mẫu: Cháu Lên Ba (Full)',
    mo_ta: 'Bản phối đầy đủ nhịp, hợp âm rải, automation & lời hát tiếng Việt.',
    bpm_mac_dinh: 104,
    nhip_phach: '4/4',
    so_ranh: 5,
    mau_nhan: '#FFCD00',
  },
];

function taoIdDuAn(): string {
  return `prj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function luoiTrongCoBan(): HangLuoiNhip[] {
  return [
    {
      id: 'row_kick',
      ten_hang: 'Trống cái (Kick)',
      nguon_am_id: 'trong_cai_01',
      cac_buoc: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      am_luong: 0.9,
    },
    {
      id: 'row_snare',
      ten_hang: 'Trống nhỏ (Snare)',
      nguon_am_id: 'trong_con_01',
      cac_buoc: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      am_luong: 0.78,
    },
    {
      id: 'row_hat',
      ten_hang: 'Phách tre / Hat',
      nguon_am_id: 'phach_tre_01',
      cac_buoc: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      am_luong: 0.55,
    },
  ];
}

export function taoDuAnTuMau(
  templateId: ProjectTemplateId,
  tuyChon?: { tenDuAn?: string; bpm?: number; nhipPhach?: '4/4' | '3/4' | '6/8' }
): DuAnThanhAm {
  const now = new Date().toISOString();

  if (templateId === 'chau_len_ba') {
    const mau = taoDuAnMau();
    return {
      ...mau,
      id: taoIdDuAn(),
      ten_du_an: tuyChon?.tenDuAn?.trim() || mau.ten_du_an,
      phien_ban: OPEN_PROJECT_SCHEMA_VERSION,
      ngay_cap_nhat: now,
      nhip_bpm: tuyChon?.bpm || mau.nhip_bpm,
      nhip_phach: tuyChon?.nhipPhach || mau.nhip_phach,
    };
  }

  if (templateId === 'beat') {
    const bpm = tuyChon?.bpm || 120;
    const rDrum = taoRanhMoi('Trống & Bộ gõ', '#DA251D', 'linh_hoat');
    const rBass = taoRanhMoi('Bass Trầm', '#5F744B', 'linh_hoat');
    const rChord = taoRanhMoi('Hợp Âm / Pad', '#FFCD00', 'linh_hoat');
    const rFx = taoRanhMoi('Hiệu Ứng / SFX', '#3B82F6', 'linh_hoat');

    return {
      id: taoIdDuAn(),
      ten_du_an: tuyChon?.tenDuAn?.trim() || 'Beat Mới',
      phien_ban: OPEN_PROJECT_SCHEMA_VERSION,
      ngay_cap_nhat: now,
      nhip_bpm: bpm,
      nhip_phach: tuyChon?.nhipPhach || '4/4',
      swing_phan_tram: 0,
      do_dai_giay: 32,
      thang_am_khoa: 'do_truong',
      khoa_thang_am_bat: false,
      danh_sach_ranh: [rDrum, rBass, rChord, rFx],
      the_danh_dau_sfx: [{ id: 'mk_start', ten_the: 'Mở đầu', moc_thoi_gian: 0 }],
      luoi_go_nhip: luoiTrongCoBan(),
      mau_da_luu: [],
    };
  }

  if (templateId === 'ky_am') {
    const bpm = tuyChon?.bpm || 96;
    const nhipPhach = tuyChon?.nhipPhach || '4/4';
    const rLead = taoRanhMoi('Giai Điệu / Lời Hát', '#FFCD00', 'linh_hoat');
    rLead.danh_sach_su_kien = [
      {
        id: `sk_sheet_${Date.now()}`,
        ten_su_kien: 'Đoạn 1 — Giai điệu & Lời',
        loai: 'midi',
        moc_thoi_gian: 0,
        thoi_luong: (60 / bpm) * 8,
        cat_dau: 0,
        dao_nguoc: false,
        toc_do_thoi_gian: 1,
        cao_do_ban_cung: 0,
        noi_cheo_vao: 0,
        noi_cheo_ra: 0.04,
        am_luong_db: 0,
        mau_hien_thi: '#FFCD00',
        not_nhac: [
          { id: 'sn_1', cao_do_midi: 60, vi_tri_phach: 0, do_dai_phach: 1, luc_bam: 0.85, lyric: 'Là', voice: 1 },
          { id: 'sn_2', cao_do_midi: 62, vi_tri_phach: 1, do_dai_phach: 1, luc_bam: 0.85, lyric: 'la', voice: 1 },
          { id: 'sn_3', cao_do_midi: 64, vi_tri_phach: 2, do_dai_phach: 2, luc_bam: 0.9, lyric: 'la', voice: 1 },
        ],
      },
    ];
    const rAcc = taoRanhMoi('Đệm Piano / Đàn Tranh', '#5F744B', 'linh_hoat');

    return {
      id: taoIdDuAn(),
      ten_du_an: tuyChon?.tenDuAn?.trim() || 'Bản Ký Âm Mới',
      phien_ban: OPEN_PROJECT_SCHEMA_VERSION,
      ngay_cap_nhat: now,
      nhip_bpm: bpm,
      nhip_phach: nhipPhach,
      swing_phan_tram: 0,
      do_dai_giay: 32,
      thang_am_khoa: 'do_truong',
      khoa_thang_am_bat: true,
      danh_sach_ranh: [rLead, rAcc],
      the_danh_dau_sfx: [{ id: 'mk_start', ten_the: 'Câu 1', moc_thoi_gian: 0 }],
      luoi_go_nhip: [],
      mau_da_luu: [],
    };
  }

  // Dự án trống
  const bpm = tuyChon?.bpm || 100;
  const r1 = taoRanhMoi('Rãnh Giai Điệu 1', '#FFCD00', 'linh_hoat');
  r1.danh_sach_su_kien = [
    {
      id: `sk_empty_${Date.now()}`,
      ten_su_kien: 'Đoạn MIDI trống',
      loai: 'midi',
      moc_thoi_gian: 0,
      thoi_luong: (60 / bpm) * 8,
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      am_luong_db: 0,
      not_nhac: [],
      mau_hien_thi: '#FFCD00',
    },
  ];
  const r2 = taoRanhMoi('Rãnh Âm Thanh 2', '#5F744B', 'linh_hoat');

  return {
    id: taoIdDuAn(),
    ten_du_an: tuyChon?.tenDuAn?.trim() || 'Dự Án Mới',
    phien_ban: OPEN_PROJECT_SCHEMA_VERSION,
    ngay_cap_nhat: now,
    nhip_bpm: bpm,
    nhip_phach: tuyChon?.nhipPhach || '4/4',
    swing_phan_tram: 0,
    do_dai_giay: 32,
    thang_am_khoa: 'tu_do',
    khoa_thang_am_bat: false,
    danh_sach_ranh: [r1, r2],
    the_danh_dau_sfx: [],
    luoi_go_nhip: [],
    mau_da_luu: [],
  };
}
