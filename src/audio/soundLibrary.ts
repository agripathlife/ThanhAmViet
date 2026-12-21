import { KhoMauItem } from '../types/project';

export const KHO_MAU_MAC_DINH: KhoMauItem[] = [
  // Nhạc cụ dân tộc & Á Đông
  {
    id: 'dan_tranh_ngu_cung',
    ten: 'Đàn Tranh — Rải Ngũ Cung',
    danh_muc: 'dan_toc',
    mo_ta: 'Âm sắc dây tơ gảy thanh thoát trên thang âm Hò Xự Xang Xê Cống.',
    thoi_luong: 3.6,
    mau_sac: '#F59E0B',
  },
  {
    id: 'dan_bau_luyen',
    ten: 'Đàn Bầu — Nhấn Luyến',
    danh_muc: 'dan_toc',
    mo_ta: 'Bồi âm độc huyền cầm ngân vang, luyến cao độ mềm mại.',
    thoi_luong: 3.2,
    mau_sac: '#D97706',
  },
  {
    id: 'sao_truc_chieu',
    ten: 'Sáo Trúc — Ngân Vọng',
    danh_muc: 'dan_toc',
    mo_ta: 'Tiếng sáo trúc mộc mạc với độ rung hơi tự nhiên.',
    thoi_luong: 4.0,
    mau_sac: '#10B981',
  },
  {
    id: 'trong_hoi_cai',
    ten: 'Trống Cái — Tiếng Vang Hội',
    danh_muc: 'dan_toc',
    mo_ta: 'Nhịp trống da trâu trầm hùng, uy lực cho cảnh mở màn.',
    thoi_luong: 1.4,
    mau_sac: '#EF4444',
  },
  {
    id: 'chuong_chua_khanh',
    ten: 'Chuông Đồng & Khánh Ngân',
    danh_muc: 'dan_toc',
    mo_ta: 'Bồi âm kim loại dày, lan tỏa lâu phù hợp không gian thiền.',
    thoi_luong: 4.8,
    mau_sac: '#FBBF24',
  },

  // Nhạc nền & Không khí (BGM / Ambience)
  {
    id: 'bgm_thien_tinh',
    ten: 'Nhạc Nền Thiền Tịnh (80 BPM)',
    danh_muc: 'nhac_nen',
    mo_ta: 'Hợp âm pad ấm kết hợp chuông nhẹ giữ không gian sâu lắng.',
    thoi_luong: 6.0,
    bpm_goc: 80,
    mau_sac: '#38BDF8',
  },
  {
    id: 'bgm_lofi_pho_co',
    ten: 'Lo-Fi Phố Cổ Hà Nội (90 BPM)',
    danh_muc: 'nhac_nen',
    mo_ta: 'Đoạn hợp âm piano điện ấm áp, phù hợp vlog và kể chuyện.',
    thoi_luong: 5.33,
    bpm_goc: 90,
    mau_sac: '#818CF8',
  },
  {
    id: 'bgm_dan_day_dien_anh',
    ten: 'Dàn Dây Điện Ảnh (Cinematic)',
    danh_muc: 'nhac_nen',
    mo_ta: 'Lớp dây trầm và trung dâng cao trào cho cao điểm kịch bản.',
    thoi_luong: 5.0,
    mau_sac: '#A78BFA',
  },
  {
    id: 'amb_mua_mai_ngoi',
    ten: 'Mưa Rơi Mái Ngói',
    danh_muc: 'nhac_nen',
    mo_ta: 'Nhiễu hồng lọc dải tạo không gian mưa rơi đều đặn, thư giãn.',
    thoi_luong: 6.0,
    mau_sac: '#60A5FA',
  },
  {
    id: 'amb_gio_rung_dem',
    ten: 'Gió Rừng Đêm Sâu',
    danh_muc: 'nhac_nen',
    mo_ta: 'Luồng gió thổi qua tán lá chuyển động nhẹ trái-phải.',
    thoi_luong: 5.5,
    mau_sac: '#34D399',
  },

  // Hiệu ứng điện ảnh (SFX)
  {
    id: 'sfx_no_tram',
    ten: 'Tiếng Nổ Trầm (Sub Boom)',
    danh_muc: 'hieu_ung',
    mo_ta: 'Cú va đập tần số siêu trầm, tạo lực nặng điện ảnh.',
    thoi_luong: 1.8,
    mau_sac: '#F87171',
  },
  {
    id: 'sfx_vut_chuyen_canh',
    ten: 'Vút Chuyển Cảnh (Whoosh)',
    danh_muc: 'hieu_ung',
    mo_ta: 'Lướt gió băng ngang khung hình cho chuyển cảnh nhanh.',
    thoi_luong: 1.1,
    mau_sac: '#22D3EE',
  },
  {
    id: 'sfx_va_cham_kim_loai',
    ten: 'Va Chạm Kim Loại (Metal Hit)',
    danh_muc: 'hieu_ung',
    mo_ta: 'Tiếng thép chạm vang sắc nét cho tiêu đề hoặc hành động.',
    thoi_luong: 1.5,
    mau_sac: '#94A3B8',
  },
  {
    id: 'sfx_tach_phim_may',
    ten: 'Tách Tách Phụ Đề (UI Click)',
    danh_muc: 'hieu_ung',
    mo_ta: 'Âm gõ gọn, rõ nét cho Kinetic Caption và điểm nhấn chữ.',
    thoi_luong: 0.35,
    mau_sac: '#FB923C',
  },
  {
    id: 'sfx_nang_cao_trao',
    ten: 'Riser Tăng Áp Lực',
    danh_muc: 'hieu_ung',
    mo_ta: 'Quét tần số đi lên dần trước khi bùng nổ cảnh quay.',
    thoi_luong: 2.5,
    mau_sac: '#F472B6',
  },

  // Bộ gõ & Bass
  {
    id: 'drum_kick_sau',
    ten: 'Kick Trống Sâu',
    danh_muc: 'bo_go',
    mo_ta: 'Trống bass gọn, lực đánh dứt khoát ở 55Hz.',
    thoi_luong: 0.45,
    mau_sac: '#EF4444',
  },
  {
    id: 'drum_snare_danh',
    ten: 'Snare Phòng Thu',
    danh_muc: 'bo_go',
    mo_ta: 'Tiếng snare giòn, cân bằng giữa thân trống và dây rè.',
    thoi_luong: 0.35,
    mau_sac: '#F59E0B',
  },
  {
    id: 'drum_hihat_sang',
    ten: 'Hi-hat Đóng Sáng',
    danh_muc: 'bo_go',
    mo_ta: 'Âm kim loại dải cao sạch, cắt nhanh.',
    thoi_luong: 0.18,
    mau_sac: '#38BDF8',
  },
  {
    id: 'drum_clap_nhom',
    ten: 'Clap Vỗ Tay Phòng Thu',
    danh_muc: 'bo_go',
    mo_ta: 'Chồng nhiều lớp vỗ tay lệch pha tạo độ rộng stereo.',
    thoi_luong: 0.38,
    mau_sac: '#A78BFA',
  },
  {
    id: 'drum_sub_808',
    ten: 'Bass 808 Ngân Trầm',
    danh_muc: 'bo_go',
    mo_ta: 'Sóng trầm ấm có độ bão hòa nhẹ để nghe rõ trên loa điện thoại.',
    thoi_luong: 0.9,
    mau_sac: '#10B981',
  },
];

// Tạo AudioBuffer chất lượng phòng thu hoàn toàn offline (zero-server, không phụ thuộc link ngoài)
export function taoMauAmThanhOffline(id: string, sampleRate = 48000): AudioBuffer {
  const item = KHO_MAU_MAC_DINH.find((m) => m.id === id) || KHO_MAU_MAC_DINH[0];
  const length = Math.max(1, Math.floor(item.thoi_luong * sampleRate));
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate });
  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  const rand = (() => {
    let seed = 1337 + id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    return () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646 * 2 - 1;
    };
  })();

  if (id === 'dan_tranh_ngu_cung') {
    const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const start = Math.floor(idx * 0.24 * sampleRate);
      for (let i = start; i < length; i++) {
        const t = (i - start) / sampleRate;
        const env = Math.exp(-t * 3.1) * Math.min(1, t / 0.004);
        const body =
          Math.sin(2 * Math.PI * freq * t) * 0.55 +
          Math.sin(2 * Math.PI * freq * 2 * t) * 0.26 * Math.exp(-t * 4.5) +
          Math.sin(2 * Math.PI * freq * 3 * t) * 0.12 * Math.exp(-t * 7.0);
        const pan = 0.35 + (idx / notes.length) * 0.3;
        chL[i] += body * env * 0.48 * (1 - pan * 0.4);
        chR[i] += body * env * 0.48 * (0.6 + pan * 0.4);
      }
    });
  } else if (id === 'dan_bau_luyen') {
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const bend = Math.sin(t * 2.8) * 18 + (t > 1.1 && t < 2.2 ? Math.sin((t - 1.1) * Math.PI) * 55 : 0);
      const freq = 220 + bend;
      phase += (2 * Math.PI * freq) / sampleRate;
      const env = Math.min(1, t / 0.08) * Math.exp(-t * 0.85);
      const sig = (Math.sin(phase) * 0.65 + Math.sin(phase * 2) * 0.25 + Math.sin(phase * 3) * 0.1) * env * 0.7;
      chL[i] = sig * 0.96;
      chR[i] = sig * 0.92;
    }
  } else if (id === 'sao_truc_chieu') {
    const melody = [
      { f: 523.25, s: 0.0, d: 0.9 },
      { f: 587.33, s: 0.85, d: 0.7 },
      { f: 659.25, s: 1.5, d: 1.0 },
      { f: 783.99, s: 2.45, d: 1.5 },
    ];
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const active = melody.find((m) => t >= m.s && t < m.s + m.d);
      if (active) {
        const lt = t - active.s;
        const vib = Math.sin(lt * 2 * Math.PI * 5.2) * 4.5 * Math.min(1, lt / 0.3);
        phase += (2 * Math.PI * (active.f + vib)) / sampleRate;
        const env = Math.min(1, lt / 0.08) * Math.min(1, (active.d - lt) / 0.14);
        const breath = rand() * 0.06 * env;
        const sig = (Math.sin(phase) * 0.55 + Math.sin(phase * 2) * 0.12 + breath) * env * 0.65;
        chL[i] = sig;
        chR[i] = sig * 0.95;
      }
    }
  } else if (id === 'trong_hoi_cai') {
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const f = 58 + 95 * Math.exp(-t * 18);
      phase += (2 * Math.PI * f) / sampleRate;
      const env = Math.exp(-t * 3.4);
      const slap = rand() * Math.exp(-t * 45) * 0.35;
      const sig = (Math.tanh(Math.sin(phase) * 1.6) * env + slap) * 0.82;
      chL[i] = sig;
      chR[i] = sig;
    }
  } else if (id === 'chuong_chua_khanh') {
    const partials = [
      { f: 220, a: 0.45, d: 0.65 },
      { f: 440 * 1.003, a: 0.25, d: 0.9 },
      { f: 587.3, a: 0.2, d: 1.3 },
      { f: 881.5, a: 0.15, d: 1.8 },
      { f: 1320, a: 0.08, d: 2.6 },
    ];
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      let sumL = 0;
      let sumR = 0;
      const attack = Math.min(1, t / 0.008);
      for (let p = 0; p < partials.length; p++) {
        const pt = partials[p];
        const v = Math.sin(2 * Math.PI * pt.f * t) * pt.a * Math.exp(-t * pt.d) * attack;
        sumL += v * (p % 2 === 0 ? 1 : 0.85);
        sumR += v * (p % 2 === 0 ? 0.85 : 1);
      }
      chL[i] = sumL * 0.75;
      chR[i] = sumR * 0.75;
    }
  } else if (id === 'bgm_thien_tinh') {
    const chord = [130.81, 196.0, 261.63, 293.66, 392.0];
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const env = Math.sin(Math.min(1, t / 1.2) * (Math.PI / 2)) * Math.sin(Math.min(1, (item.thoi_luong - t) / 1.2) * (Math.PI / 2));
      let sL = 0;
      let sR = 0;
      chord.forEach((f, idx) => {
        const detune = (idx - 2) * 0.35;
        sL += Math.sin(2 * Math.PI * (f + detune) * t) * 0.15;
        sR += Math.sin(2 * Math.PI * (f - detune) * t) * 0.15;
      });
      chL[i] = sL * env;
      chR[i] = sR * env;
    }
  } else if (id === 'bgm_lofi_pho_co') {
    const chords = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 349.23],
    ];
    const stepDur = item.thoi_luong / 4;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const idx = Math.min(3, Math.floor(t / stepDur));
      const lt = t - idx * stepDur;
      const env = Math.min(1, lt / 0.03) * Math.exp(-lt * 1.1);
      let s = 0;
      chords[idx].forEach((f) => {
        s += (Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(2 * Math.PI * f * 2 * t) * 0.12) * 0.18;
      });
      const crackle = Math.abs(rand()) > 0.996 ? rand() * 0.08 : 0;
      chL[i] = s * env + crackle;
      chR[i] = s * env * 0.95 - crackle * 0.5;
    }
  } else if (id === 'bgm_dan_day_dien_anh') {
    const freqs = [110, 164.81, 220, 329.63, 440];
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const swell = Math.pow(Math.sin((t / item.thoi_luong) * Math.PI), 0.75);
      let vL = 0;
      let vR = 0;
      freqs.forEach((f, idx) => {
        const vib = Math.sin(t * 2 * Math.PI * 4.2 + idx) * 0.6;
        vL += Math.sin(2 * Math.PI * (f + vib + idx * 0.25) * t) * 0.14;
        vR += Math.sin(2 * Math.PI * (f + vib - idx * 0.25) * t) * 0.14;
      });
      chL[i] = Math.tanh(vL * swell * 1.4) * 0.65;
      chR[i] = Math.tanh(vR * swell * 1.4) * 0.65;
    }
  } else if (id === 'amb_mua_mai_ngoi' || id === 'amb_gio_rung_dem') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const w = rand();
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.95 * b2 + w * 0.048;
      b3 = 0.85 * b3 + w * 0.09;
      const pink = (b0 + b1 + b2 + b3) * 0.45;
      const fade = Math.min(1, t / 0.4) * Math.min(1, (item.thoi_luong - t) / 0.4);
      if (id === 'amb_gio_rung_dem') {
        const pan = 0.5 + 0.35 * Math.sin(t * 0.9);
        const mod = 0.45 + 0.45 * Math.sin(t * 1.3);
        chL[i] = pink * mod * fade * (1 - pan * 0.4);
        chR[i] = pink * mod * fade * (0.6 + pan * 0.4);
      } else {
        const drop = Math.abs(rand()) > 0.992 ? rand() * 0.15 : 0;
        chL[i] = (pink * 0.4 + drop) * fade;
        chR[i] = (pink * 0.4 - drop * 0.6) * fade;
      }
    }
  } else if (id === 'sfx_no_tram') {
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const f = 32 + 120 * Math.exp(-t * 14);
      phase += (2 * Math.PI * f) / sampleRate;
      const sub = Math.sin(phase) * Math.exp(-t * 1.9);
      const rumble = rand() * Math.exp(-t * 2.5) * 0.45;
      const hit = Math.tanh((sub + rumble) * 1.8) * 0.85;
      chL[i] = hit;
      chR[i] = hit * 0.98;
    }
  } else if (id === 'sfx_vut_chuyen_canh') {
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const center = item.thoi_luong * 0.48;
      const env = Math.exp(-Math.pow((t - center) / 0.24, 2));
      const coeff = 0.04 + 0.35 * env;
      lp = lp + coeff * (rand() - lp);
      const pan = t / item.thoi_luong;
      chL[i] = lp * env * 1.4 * (1 - pan * 0.7);
      chR[i] = lp * env * 1.4 * (0.3 + pan * 0.7);
    }
  } else if (id === 'sfx_va_cham_kim_loai') {
    const ratios = [1, 1.47, 2.09, 2.86, 3.74];
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 3.8);
      let s = rand() * Math.exp(-t * 40) * 0.4;
      ratios.forEach((r) => {
        s += Math.sin(2 * Math.PI * 410 * r * t) * 0.16;
      });
      chL[i] = Math.tanh(s * env * 1.5) * 0.75;
      chR[i] = Math.tanh(s * env * 1.5) * 0.72;
    }
  } else if (id === 'sfx_tach_phim_may') {
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 65);
      const s = (Math.sin(2 * Math.PI * 1850 * t) * 0.5 + rand() * 0.5) * env * 0.85;
      chL[i] = s;
      chR[i] = s;
    }
  } else if (id === 'sfx_nang_cao_trao') {
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const p = t / item.thoi_luong;
      const f = 90 * Math.pow(8, p);
      phase += (2 * Math.PI * f) / sampleRate;
      const env = Math.pow(p, 1.5) * Math.min(1, (item.thoi_luong - t) / 0.05);
      const sig = (Math.sin(phase) * 0.5 + rand() * 0.25) * env * 0.7;
      chL[i] = sig;
      chR[i] = sig;
    }
  } else if (id === 'drum_kick_sau') {
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const f = 50 + 130 * Math.exp(-t * 36);
      phase += (2 * Math.PI * f) / sampleRate;
      const env = Math.exp(-t * 9.5);
      const sig = Math.tanh(Math.sin(phase) * 1.5) * env * 0.9;
      chL[i] = sig;
      chR[i] = sig;
    }
  } else if (id === 'drum_snare_danh') {
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const tone = Math.sin(2 * Math.PI * (185 + 70 * Math.exp(-t * 30)) * t) * Math.exp(-t * 18);
      const noise = rand() * Math.exp(-t * 11);
      const sig = (tone * 0.55 + noise * 0.65) * 0.8;
      chL[i] = sig;
      chR[i] = sig;
    }
  } else if (id === 'drum_hihat_sang') {
    let prev = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const w = rand();
      const hp = w - prev * 0.92;
      prev = w;
      const sig = hp * Math.exp(-t * 34) * 0.65;
      chL[i] = sig;
      chR[i] = sig;
    }
  } else if (id === 'drum_clap_nhom') {
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const burst =
        (t < 0.015 ? 1 : 0) +
        (t >= 0.018 && t < 0.03 ? 0.9 : 0) +
        (t >= 0.034 ? Math.exp(-(t - 0.034) * 14) : 0);
      const sig = rand() * burst * 0.68;
      chL[i] = sig;
      chR[i] = sig * 0.93;
    }
  } else if (id === 'drum_sub_808') {
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const f = 55 + 45 * Math.exp(-t * 32);
      phase += (2 * Math.PI * f) / sampleRate;
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 2.6);
      const sig = Math.tanh(Math.sin(phase) * 1.45) * env * 0.85;
      chL[i] = sig;
      chR[i] = sig;
    }
  }

  return buffer;
}

export function tinhBienDoSong(buffer: AudioBuffer, soDiem = 160): number[] {
  const ch = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(ch.length / soDiem));
  const peaks: number[] = [];
  for (let i = 0; i < soDiem; i++) {
    let max = 0;
    const start = i * step;
    const end = Math.min(ch.length, start + step);
    for (let j = start; j < end; j++) {
      const v = Math.abs(ch[j]);
      if (v > max) max = v;
    }
    peaks.push(Number(max.toFixed(4)));
  }
  return peaks;
}
