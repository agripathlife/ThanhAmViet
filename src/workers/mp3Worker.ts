import { Mp3Encoder } from '@breezystack/lamejs';

interface EncodeMp3Request {
  type: 'encode';
  leftBuffer: ArrayBuffer;
  rightBuffer: ArrayBuffer | null;
  sampleRate: number;
  numChannels: number;
  bitrate: number;
}

function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

self.onmessage = (event: MessageEvent<EncodeMp3Request>) => {
  const req = event.data;
  if (!req || req.type !== 'encode') return;

  try {
    const numChannels = Math.min(2, Math.max(1, req.numChannels || 2));
    const sampleRate = req.sampleRate || 44100;
    const bitrate = req.bitrate || 320;
    const leftF32 = new Float32Array(req.leftBuffer);
    const rightF32 =
      numChannels === 2 && req.rightBuffer
        ? new Float32Array(req.rightBuffer)
        : leftF32;

    const leftI16 = floatToInt16(leftF32);
    const rightI16 = numChannels === 2 ? floatToInt16(rightF32) : leftI16;

    const encoder = new Mp3Encoder(numChannels, sampleRate, bitrate);
    const blockSize = 1152;
    const chunks: Uint8Array[] = [];
    const total = leftI16.length;
    let lastReported = -1;

    for (let i = 0; i < total; i += blockSize) {
      const end = Math.min(total, i + blockSize);
      const lChunk = leftI16.subarray(i, end);
      const buf =
        numChannels === 2
          ? encoder.encodeBuffer(lChunk, rightI16.subarray(i, end))
          : encoder.encodeBuffer(lChunk);
      if (buf && buf.length > 0) {
        chunks.push(new Uint8Array(buf));
      }

      const pct = total > 0 ? Math.min(99, Math.floor((end / total) * 100)) : 99;
      if (pct >= lastReported + 4 || end === total) {
        lastReported = pct;
        self.postMessage({ type: 'progress', percent: pct });
      }
    }

    const tail = encoder.flush();
    if (tail && tail.length > 0) {
      chunks.push(new Uint8Array(tail));
    }

    let totalBytes = 0;
    for (let i = 0; i < chunks.length; i++) totalBytes += chunks[i].byteLength;

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      merged.set(chunks[i], offset);
      offset += chunks[i].byteLength;
    }

    (
      self as unknown as {
        postMessage: (data: unknown, transfer?: Transferable[]) => void;
      }
    ).postMessage(
      { type: 'done', mp3Buffer: merged.buffer, percent: 100 },
      [merged.buffer]
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Lỗi mã hóa MP3 trong Worker',
    });
  }
};
