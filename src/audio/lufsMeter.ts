/**
 * Đo & chuẩn hóa độ ồn theo chuẩn ITU-R BS.1770-4 (K-Weighting + Dual-Gating)
 * và kiểm tra đỉnh liên mẫu (True Peak xấp xỉ nội suy Hermite 4x).
 * Tương thích thuần TypeScript cho cả Main Thread và Web Worker.
 */

export interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface KWeightingCoeffs {
  stage1: BiquadCoeffs; // High-shelf +4 dB @ ~1681.974 Hz (mô phỏng đầu người)
  stage2: BiquadCoeffs; // RLB High-pass @ ~38.135 Hz
}

/**
 * Tính hệ số bộ lọc K-Weighting theo bất kỳ tần số lấy mẫu nào.
 * Với 48000 Hz dùng đúng hệ số chuẩn BS.1770-4.
 */
export function tinhHeSoKWeighting(sampleRate: number): KWeightingCoeffs {
  const sr = Math.max(8000, Number.isFinite(sampleRate) ? sampleRate : 48000);

  if (Math.abs(sr - 48000) < 1) {
    return {
      stage1: {
        b0: 1.53512485958697,
        b1: -2.69169618940638,
        b2: 1.19839281085285,
        a1: -1.69065929318241,
        a2: 0.73248077421585,
      },
      stage2: {
        b0: 1.0,
        b1: -2.0,
        b2: 1.0,
        a1: -1.99004745483398,
        a2: 0.99007225036621,
      },
    };
  }

  // Biến đổi song tuyến (Bilinear Transform) theo mô tả Brecht De Man / BS.1770-4
  const f0Shelf = 1681.974450955533;
  const gDb = 3.999843853973347;
  const qShelf = 0.7071752369554196;

  const kShelf = Math.tan(Math.PI * f0Shelf / sr);
  const vh = Math.pow(10, gDb / 20);
  const vb = Math.pow(vh, 0.4996667741545416);
  const a0Shelf = 1 + kShelf / qShelf + kShelf * kShelf;

  const stage1: BiquadCoeffs = {
    b0: (vh + vb * (kShelf / qShelf) + kShelf * kShelf) / a0Shelf,
    b1: (2 * (kShelf * kShelf - vh)) / a0Shelf,
    b2: (vh - vb * (kShelf / qShelf) + kShelf * kShelf) / a0Shelf,
    a1: (2 * (kShelf * kShelf - 1)) / a0Shelf,
    a2: (1 - kShelf / qShelf + kShelf * kShelf) / a0Shelf,
  };

  const f0Hp = 38.13547087602444;
  const qHp = 0.5003270373238773;
  const kHp = Math.tan(Math.PI * f0Hp / sr);
  const a0Hp = 1 + kHp / qHp + kHp * kHp;

  const stage2: BiquadCoeffs = {
    b0: 1.0,
    b1: -2.0,
    b2: 1.0,
    a1: (2 * (kHp * kHp - 1)) / a0Hp,
    a2: (1 - kHp / qHp + kHp * kHp) / a0Hp,
  };

  return { stage1, stage2 };
}

/**
 * Đo độ ồn tích hợp (Integrated LUFS) chuẩn ITU-R BS.1770-4:
 * - Lọc K-Weighting 2 tầng trên từng kênh
 * - Chia khối 400 ms, bước nhảy 100 ms (chồng lấn 75%)
 * - Cổng tuyệt đối: -70 LUFS
 * - Cổng tương đối: -10 LU dưới mức trung bình sau cổng tuyệt đối
 */
export function doIntegratedLufsBS1770(
  chL: Float32Array,
  chR: Float32Array,
  sampleRate: number
): number {
  const len = Math.min(chL.length, chR.length);
  if (len === 0) return -70;

  const sr = Math.max(8000, Number.isFinite(sampleRate) ? sampleRate : 48000);
  const { stage1, stage2 } = tinhHeSoKWeighting(sr);

  const blockSize = Math.max(1, Math.round(sr * 0.4));
  const stepSize = Math.max(1, Math.round(sr * 0.1));

  // Với đoạn âm quá ngắn (< 400 ms), đo trực tiếp năng lượng K-weighted toàn đoạn
  const shortClip = len < blockSize;

  // Trạng thái Direct Form II Transposed cho 2 kênh x 2 tầng
  let l1z1 = 0, l1z2 = 0, l2z1 = 0, l2z2 = 0;
  let r1z1 = 0, r1z2 = 0, r2z1 = 0, r2z2 = 0;

  // Lưu bình phương đã lọc theo từng phân đoạn 100 ms (để ghép nhanh cửa sổ 400 ms không tốn RAM toàn bộ bản nhạc)
  const hopCount = Math.ceil(len / stepSize);
  const hopEnergy = new Float64Array(hopCount);
  const hopSamples = new Int32Array(hopCount);

  for (let i = 0; i < len; i++) {
    // Kênh L - Stage 1
    const xl = chL[i];
    const yl1 = stage1.b0 * xl + l1z1;
    l1z1 = stage1.b1 * xl - stage1.a1 * yl1 + l1z2;
    l1z2 = stage1.b2 * xl - stage1.a2 * yl1;
    // Kênh L - Stage 2
    const yl2 = stage2.b0 * yl1 + l2z1;
    l2z1 = stage2.b1 * yl1 - stage2.a1 * yl2 + l2z2;
    l2z2 = stage2.b2 * yl1 - stage2.a2 * yl2;

    // Kênh R - Stage 1
    const xr = chR[i];
    const yr1 = stage1.b0 * xr + r1z1;
    r1z1 = stage1.b1 * xr - stage1.a1 * yr1 + r1z2;
    r1z2 = stage1.b2 * xr - stage1.a2 * yr1;
    // Kênh R - Stage 2
    const yr2 = stage2.b0 * yr1 + r2z1;
    r2z1 = stage2.b1 * yr1 - stage2.a1 * yr2 + r2z2;
    r2z2 = stage2.b2 * yr1 - stage2.a2 * yr2;

    const hIdx = (i / stepSize) | 0;
    hopEnergy[hIdx] += yl2 * yl2 + yr2 * yr2;
    hopSamples[hIdx] += 1;
  }

  if (shortClip) {
    let totalE = 0;
    for (let h = 0; h < hopCount; h++) totalE += hopEnergy[h];
    const meanSquare = totalE / len;
    if (meanSquare <= 1e-12) return -70;
    return -0.691 + 10 * Math.log10(meanSquare);
  }

  // Mỗi block 400 ms gồm 4 hop 100 ms liên tiếp
  const blockEnergies: number[] = [];
  const absGateThreshold = Math.pow(10, (-70 + 0.691) / 10);

  let absSum = 0;
  let absCount = 0;

  for (let h = 0; h + 3 < hopCount; h++) {
    const samplesInBlock =
      hopSamples[h] + hopSamples[h + 1] + hopSamples[h + 2] + hopSamples[h + 3];
    if (samplesInBlock < blockSize * 0.8) continue;
    const sumE = hopEnergy[h] + hopEnergy[h + 1] + hopEnergy[h + 2] + hopEnergy[h + 3];
    const zj = sumE / samplesInBlock;
    blockEnergies.push(zj);
    if (zj > absGateThreshold) {
      absSum += zj;
      absCount++;
    }
  }

  if (absCount === 0) return -70;

  const ungatedMean = absSum / absCount;
  const relGateLufs = -0.691 + 10 * Math.log10(ungatedMean) - 10;
  const relGateThreshold = Math.pow(10, (relGateLufs + 0.691) / 10);

  let relSum = 0;
  let relCount = 0;
  for (let i = 0; i < blockEnergies.length; i++) {
    const zj = blockEnergies[i];
    if (zj > absGateThreshold && zj > relGateThreshold) {
      relSum += zj;
      relCount++;
    }
  }

  if (relCount === 0) return -70;
  return -0.691 + 10 * Math.log10(relSum / relCount);
}

/**
 * Ước lượng đỉnh liên mẫu (True Peak) bằng nội suy bậc 3 Catmull-Rom 4x.
 */
function doTruePeakSingle(ch: Float32Array): number {
  const n = ch.length;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.abs(ch[i]);
    if (s > peak) peak = s;
  }
  if (n < 4) return peak;

  for (let i = 1; i < n - 2; i++) {
    const y0 = ch[i - 1];
    const y1 = ch[i];
    const y2 = ch[i + 1];
    const y3 = ch[i + 2];

    // Chỉ nội suy chi tiết ở vùng có biên độ đáng kể (> 0.5 hoặc gần đỉnh hiện tại)
    const localMax = Math.max(Math.abs(y1), Math.abs(y2));
    if (localMax < Math.max(0.35, peak * 0.7)) continue;

    // 3 điểm giữa (t = 0.25, 0.5, 0.75) theo Catmull-Rom spline
    const c0 = y1;
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);

    const p25 = Math.abs(((c3 * 0.25 + c2) * 0.25 + c1) * 0.25 + c0);
    const p50 = Math.abs(((c3 * 0.5 + c2) * 0.5 + c1) * 0.5 + c0);
    const p75 = Math.abs(((c3 * 0.75 + c2) * 0.75 + c1) * 0.75 + c0);

    if (p25 > peak) peak = p25;
    if (p50 > peak) peak = p50;
    if (p75 > peak) peak = p75;
  }

  return peak;
}

export function doTruePeakLinear(chL: Float32Array, chR: Float32Array): number {
  return Math.max(doTruePeakSingle(chL), doTruePeakSingle(chR));
}

export function linearToDb(val: number): number {
  if (val <= 1e-9) return -96;
  return 20 * Math.log10(val);
}
