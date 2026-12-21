/**
 * AudioWorkletProcessor thu âm stereo/mono không gây rác GC cho Thanh Âm Việt.
 * Thu thập PCM Float32 theo khối 2048 mẫu rồi chuyển (transfer) về luồng chính.
 */
class ThanhAmRecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._recording = true;
    this._chunkSize = 2048;
    this._leftBuf = new Float32Array(this._chunkSize);
    this._rightBuf = new Float32Array(this._chunkSize);
    this._offset = 0;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data) return;
      if (data.type === 'stop') {
        this._flush();
        this._recording = false;
        this.port.postMessage({ type: 'stopped' });
      } else if (data.type === 'pause') {
        this._recording = false;
      } else if (data.type === 'resume') {
        this._recording = true;
      }
    };
  }

  _flush() {
    if (this._offset <= 0) return;
    const l = this._leftBuf.slice(0, this._offset);
    const r = this._rightBuf.slice(0, this._offset);
    this.port.postMessage({ type: 'chunk', l, r }, [l.buffer, r.buffer]);
    this._offset = 0;
  }

  process(inputs) {
    if (!this._recording) return true;
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const ch0 = input[0];
    const ch1 = input.length > 1 ? input[1] : ch0;
    if (!ch0 || ch0.length === 0) return true;

    const frames = ch0.length;
    let srcIdx = 0;

    while (srcIdx < frames) {
      const space = this._chunkSize - this._offset;
      const copyCount = Math.min(space, frames - srcIdx);

      this._leftBuf.set(ch0.subarray(srcIdx, srcIdx + copyCount), this._offset);
      this._rightBuf.set(ch1.subarray(srcIdx, srcIdx + copyCount), this._offset);

      this._offset += copyCount;
      srcIdx += copyCount;

      if (this._offset >= this._chunkSize) {
        const lOut = this._leftBuf;
        const rOut = this._rightBuf;
        this._leftBuf = new Float32Array(this._chunkSize);
        this._rightBuf = new Float32Array(this._chunkSize);
        this._offset = 0;
        this.port.postMessage({ type: 'chunk', l: lOut, r: rOut }, [
          lOut.buffer,
          rOut.buffer,
        ]);
      }
    }

    return true;
  }
}

registerProcessor('thanh-am-recorder-processor', ThanhAmRecorderProcessor);
