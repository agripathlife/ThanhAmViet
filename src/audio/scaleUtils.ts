import { LoaiThangAm } from '../types/project';

export interface ThongTinThangAm {
  id: LoaiThangAm;
  ten: string;
  mo_ta: string;
  bac_nots: number[]; // pitch classes 0..11 (C=0, C#=1, ..., B=11)
}

export const DANH_SACH_THANG_AM: ThongTinThangAm[] = [
  {
    id: 'tu_do',
    ten: 'Tự do (12 bán cung)',
    mo_ta: 'Hiển thị toàn bộ các nốt nhạc không giới hạn.',
    bac_nots: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  },
  {
    id: 'do_truong',
    ten: 'Đô trưởng (C Major)',
    mo_ta: 'Âm giai sáng, tươi vui, dễ phối nhạc nền phổ thông.',
    bac_nots: [0, 2, 4, 5, 7, 9, 11],
  },
  {
    id: 'la_thu',
    ten: 'La thứ (A Minor)',
    mo_ta: 'Âm sắc trầm lắng, tự sự, điện ảnh.',
    bac_nots: [0, 2, 4, 5, 7, 9, 11],
  },
  {
    id: 'ngu_cung_a_dong',
    ten: 'Ngũ cung Á Đông (C-D-E-G-A)',
    mo_ta: 'Thang âm Hò - Xự - Xang - Xê - Cống chuẩn dân tộc Việt.',
    bac_nots: [0, 2, 4, 7, 9],
  },
  {
    id: 'ngu_cung_dao_hoc',
    ten: 'Ngũ cung Đạo học (C-D-F-G-A)',
    mo_ta: 'Âm hưởng thiền tịnh, trang nghiêm, chiều sâu phương Đông.',
    bac_nots: [0, 2, 5, 7, 9],
  },
];

const TEN_NOT_CHUAN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const TEN_NOT_VIET = ['Đô', 'Đô#', 'Rê', 'Rê#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

export function laNotTrongThangAm(midiNote: number, thangAm: LoaiThangAm): boolean {
  const info = DANH_SACH_THANG_AM.find((t) => t.id === thangAm);
  if (!info) return true;
  const pc = ((midiNote % 12) + 12) % 12;
  return info.bac_nots.includes(pc);
}

export function khoaNotTheoThangAm(midiNote: number, thangAm: LoaiThangAm): number {
  if (laNotTrongThangAm(midiNote, thangAm)) return midiNote;
  for (let offset = 1; offset <= 6; offset++) {
    if (laNotTrongThangAm(midiNote + offset, thangAm)) return midiNote + offset;
    if (laNotTrongThangAm(midiNote - offset, thangAm)) return midiNote - offset;
  }
  return midiNote;
}

export function midiSangTenNot(midi: number, vietHoa = false): string {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return vietHoa ? `${TEN_NOT_VIET[pc]}${octave}` : `${TEN_NOT_CHUAN[pc]}${octave}`;
}

export function midiSangTenNguCung(midi: number, thangAm: LoaiThangAm): string | null {
  const pc = ((midi % 12) + 12) % 12;
  if (thangAm === 'ngu_cung_a_dong') {
    const map: Record<number, string> = { 0: 'Hò', 2: 'Xự', 4: 'Xang', 7: 'Xê', 9: 'Cống' };
    return map[pc] || null;
  }
  if (thangAm === 'ngu_cung_dao_hoc') {
    const map: Record<number, string> = { 0: 'Hò', 2: 'Xự', 5: 'Xang', 7: 'Xê', 9: 'Cống' };
    return map[pc] || null;
  }
  return null;
}

export function midiSangTanSo(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
