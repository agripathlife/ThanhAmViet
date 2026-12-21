import { BoTongHopSong } from '../types/project';

export interface NhacCuSynthPreset {
  id: string;
  ten: string;
  nhom: 'truyen_thong' | 'hien_dai';
  synth: BoTongHopSong;
}

export const NHAC_CU_SYNTH_PRESETS: NhacCuSynthPreset[] = [
  {
    id: 'piano_phong_thu',
    ten: 'Piano Phòng Thu',
    nhom: 'hien_dai',
    synth: {
      loai_song: 'triangle',
      adsr: { bat_giay: 0.01, giam_giay: 0.34, ngan_muc: 0.42, tat_giay: 0.45 },
      bo_loc: { loai: 'lowpass', tan_so_cat: 4200, cong_huong: 1.2 },
    },
  },
  {
    id: 'guitar_moc',
    ten: 'Guitar Mộc',
    nhom: 'hien_dai',
    synth: {
      loai_song: 'sawtooth',
      adsr: { bat_giay: 0.008, giam_giay: 0.32, ngan_muc: 0.22, tat_giay: 0.42 },
      bo_loc: { loai: 'lowpass', tan_so_cat: 2600, cong_huong: 1.9 },
    },
  },
  {
    id: 'bass_am',
    ten: 'Bass Trầm',
    nhom: 'hien_dai',
    synth: {
      loai_song: 'sine',
      adsr: { bat_giay: 0.015, giam_giay: 0.26, ngan_muc: 0.82, tat_giay: 0.36 },
      bo_loc: { loai: 'lowpass', tan_so_cat: 320, cong_huong: 3.2 },
    },
  },
  {
    id: 'synth_lead',
    ten: 'Synth Giai Điệu',
    nhom: 'hien_dai',
    synth: {
      loai_song: 'square',
      adsr: { bat_giay: 0.018, giam_giay: 0.2, ngan_muc: 0.65, tat_giay: 0.28 },
      bo_loc: { loai: 'lowpass', tan_so_cat: 3100, cong_huong: 2.6 },
    },
  },
  {
    id: 'pad_pho_co',
    ten: 'Pad Phố Cổ',
    nhom: 'hien_dai',
    synth: {
      loai_song: 'sawtooth',
      adsr: { bat_giay: 0.32, giam_giay: 0.38, ngan_muc: 0.72, tat_giay: 1.1 },
      bo_loc: { loai: 'lowpass', tan_so_cat: 1650, cong_huong: 1.8 },
    },
  },
  {
    id: 'dan_tranh_gay',
    ten: 'Đàn Tranh gảy',
    nhom: 'truyen_thong',
    synth: {
      loai_song: 'triangle',
      adsr: { bat_giay: 0.008, giam_giay: 0.45, ngan_muc: 0.16, tat_giay: 0.65 },
      bo_loc: { loai: 'lowpass', tan_so_cat: 4800, cong_huong: 2.2 },
    },
  },
  {
    id: 'dan_bau_ngan',
    ten: 'Đàn Bầu ngân',
    nhom: 'truyen_thong',
    synth: {
      loai_song: 'sine',
      adsr: { bat_giay: 0.06, giam_giay: 0.32, ngan_muc: 0.75, tat_giay: 0.85 },
      bo_loc: { loai: 'bandpass', tan_so_cat: 1450, cong_huong: 2.8 },
    },
  },
  {
    id: 'sao_truc_hoi',
    ten: 'Sáo Trúc hơi',
    nhom: 'truyen_thong',
    synth: {
      loai_song: 'sine',
      adsr: { bat_giay: 0.12, giam_giay: 0.18, ngan_muc: 0.78, tat_giay: 0.35 },
      bo_loc: { loai: 'bandpass', tan_so_cat: 2200, cong_huong: 1.6 },
    },
  },
  {
    id: 'chuong_chua',
    ten: 'Chuông Chùa',
    nhom: 'truyen_thong',
    synth: {
      loai_song: 'triangle',
      adsr: { bat_giay: 0.005, giam_giay: 0.9, ngan_muc: 0.12, tat_giay: 1.7 },
      bo_loc: { loai: 'lowpass', tan_so_cat: 5600, cong_huong: 4.5 },
    },
  },
];

export function timPresetTheoSynth(synth: BoTongHopSong): string {
  const match = NHAC_CU_SYNTH_PRESETS.find(
    (p) =>
      p.synth.loai_song === synth.loai_song &&
      Math.abs(p.synth.bo_loc.tan_so_cat - synth.bo_loc.tan_so_cat) < 120 &&
      Math.abs(p.synth.adsr.bat_giay - synth.adsr.bat_giay) < 0.03
  );
  return match?.id || '';
}
