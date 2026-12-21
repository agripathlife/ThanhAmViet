import { LoaiBoLoc, LoaiSong } from './project';

export type LoaiMucAmThanh = 'mau_am' | 'preset_synth';
export type NhomAmThanh = 'nhip_dieu' | 'sfx_dien_anh' | 'am_nen' | 'nhac_cu';
export type NguonAmThanh = 'goi_loi' | 'goi_mo_rong' | 'cua_nguoi_dung';

export interface ThamSoSynthPreset {
  tan_so_co_ban_hz: number;
  tan_so_ket_thuc_hz?: number; // Dùng cho Sub boom, Riser, Pitch sweep
  loai_song: LoaiSong;
  boi_am?: number[]; // Tỷ lệ biên độ các hài âm [1, 0.5, 0.25...]
  bien_do_rung_tan?: number; // Vibrato depth (Hz)
  toc_do_rung_hz?: number; // Vibrato rate (Hz)
  adsr: {
    bat_giay: number;
    giam_giay: number;
    ngan_muc: number;
    tat_giay: number;
  };
  bo_loc: {
    loai: LoaiBoLoc;
    tan_so_cat: number;
    tan_so_cat_ket_thuc?: number; // Quét filter sweep
    cong_huong: number;
  };
  vang_nhe?: number; // 0..0.6
  mau_hien_thi?: string;
}

/**
 * Schema chuẩn cho tệp danh_muc_am_thanh.json
 */
export interface MucDanhMucAmThanh {
  ma_am: string;
  ten_hien_thi: string;
  loai: LoaiMucAmThanh;
  nhom: NhomAmThanh;
  the_tim_kiem: string[];
  nguon: NguonAmThanh;
  duong_dan_hoac_tham_so: string | ThamSoSynthPreset;
  thoi_luong_ms: number;
  mo_ta?: string;
  ma_goi?: string; // Ví dụ: 'Vu_Tru', 'Thien_Nhien', 'Nhac_Cu_Dan_Toc', 'Am_Thanh_Do_Thi'
  kich_thuoc_bytes?: number;
}

export interface DanhMucAmThanhJson {
  phien_ban_schema: string;
  ngay_cap_nhat: string;
  danh_sach: MucDanhMucAmThanh[];
}

export interface ThongTinGoiMoRong {
  ma_goi: 'Vu_Tru' | 'Thien_Nhien' | 'Nhac_Cu_Dan_Toc' | 'Am_Thanh_Do_Thi';
  ten_goi: string;
  mo_ta: string;
  dung_luong_uoc_tinh_mb: number;
  so_luong_mau: number;
  mau_sac: string;
  cac_muc_mau: Array<{
    ma_am: string;
    ten_hien_thi: string;
    nhom: NhomAmThanh;
    the_tim_kiem: string[];
    thoi_luong_ms: number;
    mo_ta: string;
    synth_cong_thuc: ThamSoSynthPreset;
  }>;
}

export interface ThongKeBoNhoDem {
  so_buffer_trong_ram: number;
  dung_luong_ram_mb: number;
  gioi_han_ram_mb: number;
  so_muc_da_tai_opfs: number;
  so_file_gan_ngoai: number;
}
