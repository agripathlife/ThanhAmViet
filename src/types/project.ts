export type LoaiSong = 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise_white' | 'noise_pink';
export type LoaiBoLoc = 'lowpass' | 'highpass' | 'bandpass';
export type KhongGianVang = 'phong_nho' | 'hang_dong' | 'rung_sau' | 'vu_tru';
export type LoaiThangAm = 'tu_do' | 'do_truong' | 'la_thu' | 'ngu_cung_a_dong' | 'ngu_cung_dao_hoc';
export type LoaiThongSoTuDong = 'am_luong_db' | 'vi_tri_pan' | 'do_vang' | 'tan_so_cat';

export interface NotNhacMidi {
  id: string;
  cao_do_midi: number; // 36..84 (C2..C6)
  vi_tri_phach: number; // tính bằng nhịp phách (beat) trong clip
  do_dai_phach: number;
  luc_bam: number; // 0.1..1.0
  lyric?: string; // lời hát tiếng Việt gắn từng nốt (tùy chọn)
  tieNext?: boolean; // dấu nối âm sang nốt kế tiếp cùng cao độ
  voice?: 1 | 2; // phân bè 1 (tay phải/giai điệu) hoặc 2 (tay trái/đệm)
}

export interface LopAmChong {
  id: string;
  ten_lop: string;
  nguon_am_id: string;
  lech_thoi_gian: number; // offset giây (sau khi căn chỉnh transient)
  am_luong: number; // 0..1.5
}

export interface SuKienAmThanh {
  id: string;
  ten_su_kien: string;
  loai: 'audio' | 'midi';
  moc_thoi_gian: number; // giây
  thoi_luong: number; // giây
  nguon_am_id?: string; // ID trong kho mẫu hoặc OPFS
  tep_wav_opfs?: string; // đường dẫn trong /am_thanh/
  cat_dau: number; // giây
  dao_nguoc: boolean;
  toc_do_thoi_gian: number; // 0.5 .. 2.0 (Time-stretch)
  cao_do_ban_cung: number; // -12 .. +12 semitones (Pitch-shift)
  noi_cheo_vao: number; // giây (Crossfade in)
  noi_cheo_ra: number; // giây (Crossfade out)
  am_luong_db?: number; // Clip Gain trực tiếp (-24 .. +12 dB, mặc định 0)
  la_pattern_nhip?: boolean; // Clip chứa mẫu nhịp 8/16/32 bước riêng trên Timeline
  pattern_rows?: HangLuoiNhip[]; // Dữ liệu từng hàng trống của clip Pattern
  swing_phan_tram?: number; // Độ lơi nhịp (0..60%) cho Pattern clip
  take_group?: string; // Nhóm Take thu âm (Comping)
  lop_am_chong?: LopAmChong[]; // Smart layering
  not_nhac?: NotNhacMidi[]; // Cho clip MIDI hoặc kết hợp
  peaks?: number[]; // Biên độ hiển thị nhanh
  mau_hien_thi?: string;
}

export interface DiemTuDong {
  id: string;
  thoi_gian: number; // giây
  gia_tri: number; // chuẩn hóa 0..1 (map ra dB / Pan / Reverb / Hz)
}

export interface DuongCongTuDong {
  am_luong_db: DiemTuDong[];
  vi_tri_pan: DiemTuDong[];
  do_vang: DiemTuDong[];
  tan_so_cat: DiemTuDong[];
}

export interface DiemEQ {
  freq: number; // 30..18000 Hz
  gain: number; // -12..+12 dB
  q: number; // 0.5..6.0
}

export interface HieuUngChuoi {
  thu_tu: Array<'eq' | 'compressor' | 'reverb' | 'ducking'>;
  eq_bat: boolean;
  eq_8_dai: number[]; // 8 giá trị dB (-12..+12) cho [60, 150, 400, 1000, 2400, 6000, 10000, 16000] Hz
  eq_tham_so?: DiemEQ[]; // Tham số Parametric EQ chi tiết (tần số, biên độ, độ rộng Q)
  eq_hpf_80?: boolean; // Cắt trầm nhanh (High-Pass Filter 80Hz)
  bo_nen_bat: boolean;
  bo_nen: {
    nguong_db: number; // -40..0
    ty_le: number; // 1..20
    tan_cong_ms: number;
    nha_ms: number;
  };
  khong_gian_bat: boolean;
  khong_gian: {
    moi_truong: KhongGianVang;
    do_vang: number; // 0..1
    do_tre_giay: number; // 0.05..0.8
    hoi_tiep_tre: number; // 0..0.75
  };
  ha_nen_tu_dong: {
    bat: boolean;
    ranh_chuan_id: string | null;
    muc_giam_db: number; // -24 .. -3
    nguong_db?: number; // Ngưỡng RMS kích hoạt (-48 .. -6 dB)
    tan_cong_ms?: number; // Attack (5 .. 150 ms)
    nha_ms?: number; // Release (60 .. 800 ms)
  };
}

export interface BoTongHopSong {
  loai_song: LoaiSong;
  adsr: {
    bat_giay: number; // Attack
    giam_giay: number; // Decay
    ngan_muc: number; // Sustain (0..1)
    tat_giay: number; // Release
  };
  bo_loc: {
    loai: LoaiBoLoc;
    tan_so_cat: number; // 80..18000 Hz
    cong_huong: number; // 0.5..12
  };
}

export interface RanhAmThanh {
  id: string;
  ten_ranh: string;
  loai_ranh: 'linh_hoat' | 'nhom';
  ranh_nhom_id?: string | null;
  mau_sac: string;
  am_luong_db: number; // -60 .. +6
  vi_tri_pan: number; // -1 .. +1
  gui_fx_muc?: number; // 0 .. 1 gửi tín hiệu sang Bus Vang/Delay chung (Send FX)
  tat_tieng: boolean;
  doc_tau: boolean;
  thu_am: boolean;
  da_dong_bang?: boolean;
  su_kien_goc_truoc_dong_bang?: SuKienAmThanh[];
  ten_tep_dong_bang?: string;
  hieu_ung_chuoi: HieuUngChuoi;
  danh_sach_su_kien: SuKienAmThanh[];
  duong_cong_tu_dong: DuongCongTuDong;
  thong_so_tu_dong_hien_thi: LoaiThongSoTuDong | null;
  bo_tong_hop: BoTongHopSong;
}

export interface TheDanhDauSfx {
  id: string;
  ten_the: string;
  moc_thoi_gian: number;
  ghi_chu?: string;
}

export interface HangLuoiNhip {
  id: string;
  ten_hang: string;
  nguon_am_id: string;
  cac_buoc: boolean[]; // 8, 16 hoặc 32 bước
  luc_bam?: number[]; // 0.2..1.0 cho từng bước
  am_luong: number;
  tat_tieng?: boolean; // Mute riêng hàng khi nghe thử / phát
  doc_tau?: boolean; // Solo riêng hàng khi nghe thử / phát
}

export interface MauDaLuu {
  id: string;
  ten: string;
  loai: 'midi' | 'pattern';
  ngay_luu: string;
  bpm: number;
  swing_phan_tram?: number;
  not_nhac?: NotNhacMidi[];
  pattern_rows?: HangLuoiNhip[];
  bo_tong_hop?: BoTongHopSong;
}

export interface DuAnThanhAm {
  id: string;
  ten_du_an: string;
  phien_ban: string;
  ngay_cap_nhat: string;
  nhip_bpm: number;
  nhip_phach: '4/4' | '3/4' | '6/8';
  swing_phan_tram?: number; // 0..60%
  do_dai_giay: number;
  thang_am_khoa: LoaiThangAm;
  khoa_thang_am_bat: boolean;
  danh_sach_ranh: RanhAmThanh[];
  the_danh_dau_sfx: TheDanhDauSfx[];
  luoi_go_nhip: HangLuoiNhip[];
  mau_da_luu?: MauDaLuu[];
}

export type DanhMucKhoAm = 'dan_toc' | 'nhac_nen' | 'hieu_ung' | 'bo_go' | 'cua_ban';

export interface KhoMauItem {
  id: string;
  ten: string;
  danh_muc: DanhMucKhoAm;
  mo_ta: string;
  thoi_luong: number;
  bpm_goc?: number;
  tep_wav_opfs?: string;
  mau_sac: string;
}

export interface MucLichSu {
  nhan: string;
  du_an: DuAnThanhAm;
}

export interface KichBanNhapJson {
  ten_du_an?: string;
  nhip_bpm?: number;
  loi_thoai: Array<{
    id?: string;
    nguoi_noi?: string;
    noi_dung: string;
    moc_thoi_gian: number;
    thoi_luong: number;
  }>;
  danh_dau_sfx: Array<{
    ten_sfx: string;
    nguon_am_id?: string;
    moc_thoi_gian: number;
    ghi_chu?: string;
  }>;
}
