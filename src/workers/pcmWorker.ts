// Thanh Âm Việt — Dedicated Multi-Core PCM & DSP Web Worker
// Chạy trên luồng phụ (Background CPU Thread) bằng Transferable ArrayBuffer (zero-copy)
import { doIntegratedLufsBS1770, doTruePeakLinear, linearToDb } from '../audio/lufsMeter';

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c;
}

function encodeWav24BitBuffer(
  channels: Float32Array[],
  sampleRate: number,
  numFrames: number
): ArrayBuffer {
  const numChannels = channels.length;
  const bytesPerSample = 3;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);
  const outBytes = new Uint8Array(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 24, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  if (numChannels === 2) {
    const chL = channels[0];
    const chR = channels[1];
    for (let i = 0; i < numFrames; i++) {
      let sL = chL[i];
      if (sL > 1) sL = 1;
      else if (sL < -1) sL = -1;
      const vL = Math.round(sL < 0 ? sL * 8388608 : sL * 8388607);
      outBytes[offset] = vL & 0xff;
      outBytes[offset + 1] = (vL >> 8) & 0xff;
      outBytes[offset + 2] = (vL >> 16) & 0xff;

      let sR = chR[i];
      if (sR > 1) sR = 1;
      else if (sR < -1) sR = -1;
      const vR = Math.round(sR < 0 ? sR * 8388608 : sR * 8388607);
      outBytes[offset + 3] = vR & 0xff;
      outBytes[offset + 4] = (vR >> 8) & 0xff;
      outBytes[offset + 5] = (vR >> 16) & 0xff;

      offset += 6;
    }
  } else {
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < numChannels; c++) {
        let s = channels[c][i];
        if (s > 1) s = 1;
        else if (s < -1) s = -1;
        const intVal = Math.round(s < 0 ? s * 8388608 : s * 8388607);
        outBytes[offset] = intVal & 0xff;
        outBytes[offset + 1] = (intVal >> 8) & 0xff;
        outBytes[offset + 2] = (intVal >> 16) & 0xff;
        offset += 3;
      }
    }
  }

  return arrayBuffer;
}

function computePeaks(ch: Float32Array, soDiem: number): number[] {
  const step = Math.max(1, Math.floor(ch.length / soDiem));
  const peaks: number[] = new Array(soDiem);
  for (let i = 0; i < soDiem; i++) {
    let max = 0;
    const start = i * step;
    const end = Math.min(ch.length, start + step);
    for (let j = start; j < end; j++) {
      const v = ch[j] < 0 ? -ch[j] : ch[j];
      if (v > max) max = v;
    }
    peaks[i] = Number(max.toFixed(4));
  }
  return peaks;
}

type WorkerRequest =
  | {
      id: number;
      type: 'encode_wav';
      sampleRate: number;
      channels: ArrayBuffer[];
      numFrames: number;
    }
  | {
      id: number;
      type: 'master_normalize_wav';
      sampleRate: number;
      chLBuffer: ArrayBuffer;
      chRBuffer: ArrayBuffer;
      numFrames: number;
      targetLufs: number;
      totalPeakPoints: number;
      applyLimiter?: boolean;
    }
  | {
      id: number;
      type: 'extract_peaks';
      channelBuffer: ArrayBuffer;
      soDiem: number;
    };

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'encode_wav') {
      const channels = msg.channels.map((buf) => new Float32Array(buf));
      const wavBuffer = encodeWav24BitBuffer(channels, msg.sampleRate, msg.numFrames);
      (self as unknown as { postMessage: (d: unknown, t: Transferable[]) => void }).postMessage(
        { id: msg.id, ok: true, wavBuffer },
        [wavBuffer]
      );
      return;
    }

    if (msg.type === 'master_normalize_wav') {
      const chL = new Float32Array(msg.chLBuffer);
      const chR = new Float32Array(msg.chRBuffer);
      const len = msg.numFrames;

      const rawLufsTruoc = doIntegratedLufsBS1770(chL, chR, msg.sampleRate);
      const lufsTruoc = Number(rawLufsTruoc.toFixed(1));

      const gainDb = Math.max(-18, Math.min(24, msg.targetLufs - lufsTruoc));
      const normGain = lufsTruoc <= -65 ? 1 : Math.pow(10, gainDb / 20);
      const ceiling = 0.89125; // -1.0 dBTP
      const invCeilingHeadroom = 1 / (1 - ceiling + 1e-6);
      const applyLimiter = msg.applyLimiter !== false;

      for (let i = 0; i < len; i++) {
        let sL = chL[i] * normGain;
        let sR = chR[i] * normGain;
        if (applyLimiter) {
          const absL = sL < 0 ? -sL : sL;
          if (absL > ceiling) {
            sL = (sL < 0 ? -1 : 1) * (ceiling + (1 - ceiling) * Math.tanh((absL - ceiling) * invCeilingHeadroom));
          }
          const absR = sR < 0 ? -sR : sR;
          if (absR > ceiling) {
            sR = (sR < 0 ? -1 : 1) * (ceiling + (1 - ceiling) * Math.tanh((absR - ceiling) * invCeilingHeadroom));
          }
        } else {
          if (sL > 1) sL = 1;
          else if (sL < -1) sL = -1;
          if (sR > 1) sR = 1;
          else if (sR < -1) sR = -1;
        }
        chL[i] = sL;
        chR[i] = sR;
      }

      // Kiểm tra đỉnh liên mẫu (True Peak 4x) & ép trần an toàn dưới -1.0 dBTP nếu bật limiter
      let truePeakLin = doTruePeakLinear(chL, chR);
      if (applyLimiter && truePeakLin > ceiling) {
        const trim = ceiling / truePeakLin;
        for (let i = 0; i < len; i++) {
          chL[i] *= trim;
          chR[i] *= trim;
        }
        truePeakLin = doTruePeakLinear(chL, chR);
      }

      const lufsSau = Number(doIntegratedLufsBS1770(chL, chR, msg.sampleRate).toFixed(1));
      const truePeakDb = Number(linearToDb(truePeakLin).toFixed(2));
      const peaks = computePeaks(chL, msg.totalPeakPoints);
      const wavBuffer = encodeWav24BitBuffer([chL, chR], msg.sampleRate, len);

      (self as unknown as { postMessage: (d: unknown, t: Transferable[]) => void }).postMessage(
        {
          id: msg.id,
          ok: true,
          wavBuffer,
          lufsTruoc,
          lufsSau,
          truePeakDb,
          peaks,
        },
        [wavBuffer]
      );
      return;
    }

    if (msg.type === 'extract_peaks') {
      const ch = new Float32Array(msg.channelBuffer);
      const peaks = computePeaks(ch, msg.soDiem);
      self.postMessage({ id: msg.id, ok: true, peaks });
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Worker error',
    });
  }
};
