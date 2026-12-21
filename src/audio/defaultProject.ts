import { DuAnThanhAm, HieuUngChuoi, NotNhacMidi, RanhAmThanh } from '../types/project';
import { audioEngine } from './audioEngine';
import { tinhBienDoSong } from './soundLibrary';

export function taoChuoiHieuUngMacDinh(): HieuUngChuoi {
  const freqs = [60, 150, 400, 1000, 2400, 6000, 10000, 16000];
  return {
    thu_tu: ['eq', 'compressor', 'reverb', 'ducking'],
    eq_bat: true,
    eq_8_dai: [0, 0, 0, 0, 0, 0, 0, 0],
    eq_tham_so: freqs.map((freq) => ({ freq, gain: 0, q: 1.2 })),
    eq_hpf_80: false,
    bo_nen_bat: false,
    bo_nen: {
      nguong_db: -18,
      ty_le: 4,
      tan_cong_ms: 8,
      nha_ms: 120,
    },
    khong_gian_bat: false,
    khong_gian: {
      moi_truong: 'phong_nho',
      do_vang: 0.25,
      do_tre_giay: 0.22,
      hoi_tiep_tre: 0.15,
    },
    ha_nen_tu_dong: {
      bat: false,
      ranh_chuan_id: null,
      muc_giam_db: -9,
    },
  };
}

export function taoRanhMoi(
  id: string,
  ten: string,
  mauSac: string,
  loai: 'linh_hoat' | 'nhom' = 'linh_hoat',
  ranhNhomId: string | null = null
): RanhAmThanh {
  return {
    id,
    ten_ranh: ten,
    loai_ranh: loai,
    ranh_nhom_id: ranhNhomId,
    mau_sac: mauSac,
    am_luong_db: 0,
    vi_tri_pan: 0,
    tat_tieng: false,
    doc_tau: false,
    thu_am: false,
    hieu_ung_chuoi: taoChuoiHieuUngMacDinh(),
    danh_sach_su_kien: [],
    duong_cong_tu_dong: {
      am_luong_db: [],
      vi_tri_pan: [],
      do_vang: [],
      tan_so_cat: [],
    },
    thong_so_tu_dong_hien_thi: null,
    bo_tong_hop: {
      loai_song: 'triangle',
      adsr: {
        bat_giay: 0.02,
        giam_giay: 0.18,
        ngan_muc: 0.55,
        tat_giay: 0.3,
      },
      bo_loc: {
        loai: 'lowpass',
        tan_so_cat: 4200,
        cong_huong: 1.5,
      },
    },
  };
}

function nNote(
  id: string,
  midi: number,
  beat: number,
  dur: number,
  vel = 0.86,
  lyric?: string
): NotNhacMidi {
  const note: NotNhacMidi = {
    id,
    cao_do_midi: midi,
    vi_tri_phach: beat,
    do_dai_phach: dur,
    luc_bam: vel,
  };
  if (lyric) note.lyric = lyric;
  return note;
}

function r2(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Bản mẫu đầy đủ: Bài hát "Cháu Lên Ba" (Nhạc: Phạm Minh Tuấn — Full Arrangement)
 * Nhịp độ: 104 BPM · Giọng Đô Trưởng / Ngũ cung (C D E G A) · 56 phách (~34 giây)
 */
export function taoDuAnMau(): DuAnThanhAm {
  const BPM = 104;
  const B = 60 / BPM; // ~0.5769 giây mỗi phách
  const peaks = (id: string) => tinhBienDoSong(audioEngine.layHoacTaoBuffer(id), 120);

  // 1. RÃNH GIAI ĐIỆU CHÍNH (CHÁU LÊN BA — FULL)
  const ranhGiaiDieu = taoRanhMoi('ranh_giai_dieu', 'Giai Điệu — Cháu Lên Ba', '#F59E0B');
  ranhGiaiDieu.am_luong_db = -1.0;
  ranhGiaiDieu.bo_tong_hop = {
    loai_song: 'triangle',
    adsr: {
      bat_giay: 0.02,
      giam_giay: 0.24,
      ngan_muc: 0.62,
      tat_giay: 0.28,
    },
    bo_loc: {
      loai: 'lowpass',
      tan_so_cat: 3800,
      cong_huong: 1.4,
    },
  };
  ranhGiaiDieu.hieu_ung_chuoi.eq_8_dai = [-2, 0, 1, 1.5, 2.5, 1.5, 0.5, 0];
  ranhGiaiDieu.hieu_ung_chuoi.khong_gian_bat = true;
  ranhGiaiDieu.hieu_ung_chuoi.khong_gian = {
    moi_truong: 'phong_nho',
    do_vang: 0.22,
    do_tre_giay: 0.2,
    hoi_tiep_tre: 0.12,
  };

  ranhGiaiDieu.danh_sach_su_kien = [
    {
      id: 'sk_clb_intro',
      ten_su_kien: 'Dạo Đầu — Cháu Lên Ba',
      loai: 'midi',
      moc_thoi_gian: 0,
      thoi_luong: r2(4 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: [
        nNote('in1', 67, 0, 1, 0.78), // G4
        nNote('in2', 69, 1, 1, 0.8),  // A4
        nNote('in3', 72, 2, 1, 0.86), // C5
        nNote('in4', 67, 3, 1, 0.82), // G4
      ],
    },
    {
      id: 'sk_clb_cau1',
      ten_su_kien: 'Câu 1: Cháu lên ba, cháu đi mẫu giáo',
      loai: 'midi',
      moc_thoi_gian: r2(4 * B),
      thoi_luong: r2(8 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: [
        nNote('c1_1', 67, 0, 1, 0.88, 'Cháu'),
        nNote('c1_2', 69, 1, 1, 0.86, 'lên'),
        nNote('c1_3', 67, 2, 2, 0.92, 'ba'),
        nNote('c1_4', 64, 4, 0.5, 0.82, 'cháu'),
        nNote('c1_5', 67, 4.5, 0.5, 0.84, 'đi'),
        nNote('c1_6', 69, 5, 1, 0.88, 'mẫu'),
        nNote('c1_7', 67, 6, 2, 0.9, 'giáo'),
      ],
    },
    {
      id: 'sk_clb_cau2',
      ten_su_kien: 'Câu 2: Cô thương cháu vì cháu không khóc nhè',
      loai: 'midi',
      moc_thoi_gian: r2(12 * B),
      thoi_luong: r2(8 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: [
        nNote('c2_1', 72, 0, 1, 0.92, 'Cô'),
        nNote('c2_2', 69, 1, 1, 0.88, 'thương'),
        nNote('c2_3', 67, 2, 1, 0.86, 'cháu'),
        nNote('c2_4', 64, 3, 0.5, 0.82, 'vì'),
        nNote('c2_5', 67, 3.5, 0.5, 0.84, 'cháu'),
        nNote('c2_6', 69, 4, 1, 0.88, 'không'),
        nNote('c2_7', 67, 5, 1, 0.86, 'khóc'),
        nNote('c2_8', 64, 6, 2, 0.9, 'nhè'),
      ],
    },
    {
      id: 'sk_clb_cau3',
      ten_su_kien: 'Câu 3: Không khóc nhè để mẹ trồng cây trái',
      loai: 'midi',
      moc_thoi_gian: r2(20 * B),
      thoi_luong: r2(8 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: [
        nNote('c3_1', 62, 0, 1, 0.84, 'Không'),
        nNote('c3_2', 64, 1, 1, 0.86, 'khóc'),
        nNote('c3_3', 67, 2, 2, 0.9, 'nhè'),
        nNote('c3_4', 64, 4, 0.5, 0.84, 'để'),
        nNote('c3_5', 67, 4.5, 0.5, 0.86, 'mẹ'),
        nNote('c3_6', 69, 5, 1, 0.9, 'trồng'),
        nNote('c3_7', 67, 6, 1, 0.88, 'cây'),
        nNote('c3_8', 64, 7, 1, 0.84, 'trái'),
      ],
    },
    {
      id: 'sk_clb_cau4',
      ten_su_kien: 'Câu 4: Ba vào nhà máy, ông bà vui cấy cày',
      loai: 'midi',
      moc_thoi_gian: r2(28 * B),
      thoi_luong: r2(8 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: [
        nNote('c4_1', 72, 0, 1, 0.92, 'Ba'),
        nNote('c4_2', 69, 1, 1, 0.88, 'vào'),
        nNote('c4_3', 67, 2, 1, 0.86, 'nhà'),
        nNote('c4_4', 64, 3, 1, 0.86, 'máy'),
        nNote('c4_5', 62, 4, 0.5, 0.84, 'ông'),
        nNote('c4_6', 64, 4.5, 0.5, 0.85, 'bà'),
        nNote('c4_7', 67, 5, 1, 0.88, 'vui'),
        nNote('c4_8', 60, 6, 2, 0.92, 'cấy cày'),
      ],
    },
    {
      id: 'sk_clb_diep_khuc',
      ten_su_kien: 'Điệp Khúc: Là la lá la la... & Kết',
      loai: 'midi',
      moc_thoi_gian: r2(36 * B),
      thoi_luong: r2(20 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: [
        // Là la lá la la, là lá la là la
        nNote('dk1', 67, 0, 1, 0.88, 'Là'),
        nNote('dk2', 69, 1, 1, 0.9, 'la'),
        nNote('dk3', 72, 2, 1, 0.95, 'lá'),
        nNote('dk4', 69, 3, 1, 0.88, 'la'),
        nNote('dk5', 67, 4, 1, 0.86, 'la'),
        nNote('dk6', 64, 5, 1, 0.84, 'là'),
        nNote('dk7', 67, 6, 2, 0.9, 'lá'),
        // Là la lá la la, lá la là la la
        nNote('dk8', 72, 8, 1, 0.94, 'Là'),
        nNote('dk9', 69, 9, 1, 0.9, 'la'),
        nNote('dk10', 67, 10, 1, 0.88, 'lá'),
        nNote('dk11', 64, 11, 1, 0.86, 'la'),
        nNote('dk12', 62, 12, 1, 0.85, 'là'),
        nNote('dk13', 64, 13, 1, 0.86, 'la'),
        nNote('dk14', 60, 14, 2, 0.94, 'la'),
        // Câu kết rải vui tươi
        nNote('out1', 64, 16, 0.5, 0.82),
        nNote('out2', 67, 16.5, 0.5, 0.84),
        nNote('out3', 72, 17, 1, 0.92),
        nNote('out4', 67, 18, 0.5, 0.84),
        nNote('out5', 64, 18.5, 0.5, 0.82),
        nNote('out6', 72, 19, 1.5, 0.95),
      ],
    },
  ];

  // 2. RÃNH ĐÀN TRANH RẢI HỢP ÂM (ĐỆM CHORD XUYÊN SUỐT)
  const ranhDanTranh = taoRanhMoi('ranh_dan_tranh_dem', 'Đàn Tranh Rải Hợp Âm', '#10B981');
  ranhDanTranh.am_luong_db = -5.5;
  ranhDanTranh.vi_tri_pan = -0.18;
  ranhDanTranh.bo_tong_hop = {
    loai_song: 'triangle',
    adsr: {
      bat_giay: 0.008,
      giam_giay: 0.42,
      ngan_muc: 0.14,
      tat_giay: 0.55,
    },
    bo_loc: {
      loai: 'lowpass',
      tan_so_cat: 4600,
      cong_huong: 2.0,
    },
  };
  ranhDanTranh.hieu_ung_chuoi.khong_gian_bat = true;
  ranhDanTranh.hieu_ung_chuoi.khong_gian = {
    moi_truong: 'rung_sau',
    do_vang: 0.28,
    do_tre_giay: 0.24,
    hoi_tiep_tre: 0.14,
  };

  const taoHopAm4Phach = (prefix: string, rootNotes: number[]): NotNhacMidi[] => {
    const out: NotNhacMidi[] = [];
    for (let i = 0; i < 4; i++) {
      out.push(nNote(`${prefix}_${i}`, rootNotes[i % rootNotes.length], i, 0.9, i === 0 ? 0.82 : 0.68));
    }
    return out;
  };

  const taoHopAm8Phach = (prefix: string, c1: number[], c2: number[]): NotNhacMidi[] => [
    ...taoHopAm4Phach(`${prefix}a`, c1),
    ...taoHopAm4Phach(`${prefix}b`, c2).map((n) => ({ ...n, vi_tri_phach: n.vi_tri_phach + 4 })),
  ];

  // C major: [60,64,67,72] · Am: [57,60,64,69] · G: [55,59,62,67] · Dm/F: [62,65,69,72]
  const C_CHORD = [60, 64, 67, 72];
  const AM_CHORD = [57, 60, 64, 69];
  const G_CHORD = [55, 62, 67, 71];
  const F_CHORD = [53, 60, 65, 69];

  ranhDanTranh.danh_sach_su_kien = [
    {
      id: 'sk_dt_intro',
      ten_su_kien: 'Rải C mở đầu',
      loai: 'midi',
      moc_thoi_gian: 0,
      thoi_luong: r2(4 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: taoHopAm4Phach('dt0', C_CHORD),
    },
    {
      id: 'sk_dt_1',
      ten_su_kien: 'Hợp âm Câu 1 (C — Am)',
      loai: 'midi',
      moc_thoi_gian: r2(4 * B),
      thoi_luong: r2(8 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: taoHopAm8Phach('dt1', C_CHORD, AM_CHORD),
    },
    {
      id: 'sk_dt_2',
      ten_su_kien: 'Hợp âm Câu 2 (F — C)',
      loai: 'midi',
      moc_thoi_gian: r2(12 * B),
      thoi_luong: r2(8 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: taoHopAm8Phach('dt2', F_CHORD, C_CHORD),
    },
    {
      id: 'sk_dt_3',
      ten_su_kien: 'Hợp âm Câu 3 (G — C)',
      loai: 'midi',
      moc_thoi_gian: r2(20 * B),
      thoi_luong: r2(8 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: taoHopAm8Phach('dt3', G_CHORD, C_CHORD),
    },
    {
      id: 'sk_dt_4',
      ten_su_kien: 'Hợp âm Câu 4 (F — G — C)',
      loai: 'midi',
      moc_thoi_gian: r2(28 * B),
      thoi_luong: r2(8 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: taoHopAm8Phach('dt4', F_CHORD, G_CHORD),
    },
    {
      id: 'sk_dt_5',
      ten_su_kien: 'Hợp âm Điệp khúc & Kết',
      loai: 'midi',
      moc_thoi_gian: r2(36 * B),
      thoi_luong: r2(20 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: [
        ...taoHopAm8Phach('dt5a', C_CHORD, AM_CHORD),
        ...taoHopAm8Phach('dt5b', G_CHORD, C_CHORD).map((n) => ({
          ...n,
          vi_tri_phach: n.vi_tri_phach + 8,
        })),
        ...taoHopAm4Phach('dt5c', C_CHORD).map((n) => ({
          ...n,
          vi_tri_phach: n.vi_tri_phach + 16,
        })),
      ],
    },
  ];

  // 3. RÃNH BASS ĐỆM NỀN ẤM
  const ranhBass = taoRanhMoi('ranh_bass_dem', 'Bass Đệm Nền', '#38BDF8');
  ranhBass.am_luong_db = -5.0;
  ranhBass.bo_tong_hop = {
    loai_song: 'sine',
    adsr: {
      bat_giay: 0.015,
      giam_giay: 0.22,
      ngan_muc: 0.72,
      tat_giay: 0.25,
    },
    bo_loc: {
      loai: 'lowpass',
      tan_so_cat: 420,
      cong_huong: 1.5,
    },
  };
  ranhBass.danh_sach_su_kien = [
    {
      id: 'sk_bass_full',
      ten_su_kien: 'Đường Bass C — Am — F — G (Full)',
      loai: 'midi',
      moc_thoi_gian: r2(4 * B),
      thoi_luong: r2(52 * B),
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0,
      noi_cheo_ra: 0,
      not_nhac: [
        // Câu 1: C - Am
        nNote('b1', 48, 0, 1.8, 0.85), nNote('b2', 43, 2, 1.8, 0.72),
        nNote('b3', 45, 4, 1.8, 0.82), nNote('b4', 40, 6, 1.8, 0.72),
        // Câu 2: F - C
        nNote('b5', 41, 8, 1.8, 0.85), nNote('b6', 48, 10, 1.8, 0.74),
        nNote('b7', 48, 12, 1.8, 0.85), nNote('b8', 43, 14, 1.8, 0.72),
        // Câu 3: G - C
        nNote('b9', 43, 16, 1.8, 0.85), nNote('b10', 47, 18, 1.8, 0.74),
        nNote('b11', 48, 20, 1.8, 0.85), nNote('b12', 43, 22, 1.8, 0.72),
        // Câu 4: F - G - C
        nNote('b13', 41, 24, 1.8, 0.85), nNote('b14', 43, 26, 1.8, 0.82),
        nNote('b15', 43, 28, 1.8, 0.84), nNote('b16', 48, 30, 1.8, 0.88),
        // Điệp khúc: C - Am - G - C + Kết
        nNote('b17', 48, 32, 1.8, 0.88), nNote('b18', 43, 34, 1.8, 0.74),
        nNote('b19', 45, 36, 1.8, 0.84), nNote('b20', 40, 38, 1.8, 0.72),
        nNote('b21', 43, 40, 1.8, 0.86), nNote('b22', 47, 42, 1.8, 0.74),
        nNote('b23', 48, 44, 1.8, 0.88), nNote('b24', 43, 46, 1.8, 0.74),
        nNote('b25', 48, 48, 3.5, 0.92),
      ],
    },
  ];

  // 4. RÃNH NHẠC CỤ MẪU & ĐIỂM NHẤN SFX
  const ranhDiemNhan = taoRanhMoi('ranh_sfx_va_dap', 'Nhạc Cụ & Điểm Nhấn', '#FB923C');
  ranhDiemNhan.am_luong_db = -6.0;
  ranhDiemNhan.danh_sach_su_kien = [
    {
      id: 'sk_clb_chuong_mo',
      ten_su_kien: 'Chuông Chùa Mở Bài',
      loai: 'audio',
      moc_thoi_gian: 0,
      thoi_luong: 3.2,
      nguon_am_id: 'chuong_chua_khanh',
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0.04,
      noi_cheo_ra: 0.6,
      peaks: peaks('chuong_chua_khanh'),
    },
    {
      id: 'sk_clb_dan_tranh_chuyen',
      ten_su_kien: 'Đàn Tranh Rải Điệp Khúc',
      loai: 'audio',
      moc_thoi_gian: r2(35.2 * B),
      thoi_luong: 3.6,
      nguon_am_id: 'dan_tranh_ngu_cung',
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0.12,
      noi_cheo_ra: 0.45,
      peaks: peaks('dan_tranh_ngu_cung'),
    },
    {
      id: 'sk_clb_chuong_ket',
      ten_su_kien: 'Chuông Đồng Kết Bài',
      loai: 'audio',
      moc_thoi_gian: r2(54 * B),
      thoi_luong: 3.2,
      nguon_am_id: 'chuong_chua_khanh',
      cat_dau: 0,
      dao_nguoc: false,
      toc_do_thoi_gian: 1,
      cao_do_ban_cung: 0,
      noi_cheo_vao: 0.05,
      noi_cheo_ra: 0.8,
      peaks: peaks('chuong_chua_khanh'),
    },
  ];

  // 5. RÃNH THU GIỌNG HÁT (CÀI SẴN COMPRESSOR + EQ GIỌNG NÓI / HÁT)
  const ranhThuGiong = taoRanhMoi('ranh_loi_thoai', 'Giọng Hát / Thu Âm (Mic)', '#A78BFA');
  ranhThuGiong.hieu_ung_chuoi.bo_nen_bat = true;
  ranhThuGiong.hieu_ung_chuoi.eq_hpf_80 = true;
  ranhThuGiong.hieu_ung_chuoi.eq_8_dai = [-4, -1.5, 0, 1.5, 3.5, 2.5, 1, -1];

  return {
    id: 'du_an_chinh',
    ten_du_an: 'Cháu Lên Ba (Full) — Nhạc Mẫu Thiếu Nhi',
    phien_ban: '1.1',
    ngay_cap_nhat: new Date().toISOString(),
    nhip_bpm: BPM,
    nhip_phach: '4/4',
    do_dai_giay: 34,
    thang_am_khoa: 'ngu_cung_a_dong',
    khoa_thang_am_bat: true,
    danh_sach_ranh: [ranhGiaiDieu, ranhDanTranh, ranhBass, ranhDiemNhan, ranhThuGiong],
    the_danh_dau_sfx: [
      { id: 'm_intro', ten_the: 'Dạo đầu', moc_thoi_gian: 0, ghi_chu: 'Intro 4 phách' },
      { id: 'm_c1', ten_the: 'Cháu lên ba...', moc_thoi_gian: r2(4 * B), ghi_chu: 'Câu 1: Cháu đi mẫu giáo' },
      { id: 'm_c2', ten_the: 'Cô thương cháu...', moc_thoi_gian: r2(12 * B), ghi_chu: 'Câu 2: Không khóc nhè' },
      { id: 'm_c3', ten_the: 'Mẹ trồng cây trái', moc_thoi_gian: r2(20 * B), ghi_chu: 'Câu 3' },
      { id: 'm_c4', ten_the: 'Ông bà vui cấy cày', moc_thoi_gian: r2(28 * B), ghi_chu: 'Câu 4' },
      { id: 'm_dk', ten_the: 'La là lá la la...', moc_thoi_gian: r2(36 * B), ghi_chu: 'Điệp khúc & Kết bài' },
    ],
    luoi_go_nhip: [
      {
        id: 'seq_kick',
        ten_hang: 'Kick Sâu',
        nguon_am_id: 'drum_kick_sau',
        cac_buoc: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
        luc_bam: Array(16).fill(0.82),
        am_luong: 0.72,
      },
      {
        id: 'seq_mo',
        ten_hang: 'Mõ Gỗ Cổ Tự',
        nguon_am_id: 'core_mo_go_nhip',
        cac_buoc: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, true, false],
        luc_bam: Array(16).fill(0.78),
        am_luong: 0.58,
      },
      {
        id: 'seq_hihat',
        ten_hang: 'Hi-hat Sáng',
        nguon_am_id: 'drum_hihat_sang',
        cac_buoc: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
        luc_bam: Array(16).fill(0.65),
        am_luong: 0.42,
      },
      {
        id: 'seq_clap',
        ten_hang: 'Vỗ Tay Nhịp',
        nguon_am_id: 'drum_clap_nhom',
        cac_buoc: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
        luc_bam: Array(16).fill(0.75),
        am_luong: 0.46,
      },
    ],
  };
}
