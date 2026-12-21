// Thanh Âm Việt — Real-Time AudioWorklet DSP Processor (PC Multi-Core Optimized)
// Chạy trên luồng ưu tiên cao (Real-Time Audio Thread) với tối ưu nhánh xử lý không cấp phát rác
class ThanhAmDSPProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'limiterCeiling', defaultValue: 0.89125, minValue: 0.1, maxValue: 1.0, automationRate: 'k-rate' }, // -1.0 dBFS
      { name: 'saturation', defaultValue: 0.0, minValue: 0.0, maxValue: 1.0, automationRate: 'k-rate' },
      { name: 'duckGain', defaultValue: 1.0, minValue: 0.05, maxValue: 1.0, automationRate: 'a-rate' }
    ];
  }

  constructor() {
    super();
    this._frameCounter = 0;
    this._peakL = 0;
    this._peakR = 0;
    this._rmsAccL = 0;
    this._rmsAccR = 0;
    this._rmsCount = 0;
    this._wasSilent = true;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !output || input.length === 0) return true;

    const ceiling = parameters.limiterCeiling[0];
    const sat = parameters.saturation[0];
    const hasSat = sat > 0.001;
    const drive = hasSat ? 1 + sat * 2.5 : 1;
    const invTanhDrive = hasSat ? 1 / Math.tanh(drive) : 1;
    const invCeilingHeadroom = 1 / (1 - ceiling + 1e-6);

    const duckArr = parameters.duckGain;
    const isDuckConst = duckArr.length === 1;
    const constDuck = duckArr[0];

    const numChannels = Math.min(input.length, output.length);
    const blockLen = input[0].length;

    const inL = input[0];
    const outL = output[0];
    const inR = numChannels > 1 ? input[1] : null;
    const outR = numChannels > 1 ? output[1] : null;

    let blockPeakL = this._peakL;
    let blockPeakR = this._peakR;
    let rmsLAcc = this._rmsAccL;
    let rmsRAcc = this._rmsAccR;

    for (let i = 0; i < blockLen; i++) {
      const duck = isDuckConst ? constDuck : duckArr[i];

      let sL = inL[i] * duck;
      if (hasSat) {
        sL = Math.tanh(sL * drive) * invTanhDrive;
      }
      const absL = sL < 0 ? -sL : sL;
      if (absL > ceiling) {
        sL = (sL < 0 ? -1 : 1) * (ceiling + (1 - ceiling) * Math.tanh((absL - ceiling) * invCeilingHeadroom));
      }
      outL[i] = sL;
      if (absL > blockPeakL) blockPeakL = absL;
      rmsLAcc += sL * sL;

      if (inR && outR) {
        let sR = inR[i] * duck;
        if (hasSat) {
          sR = Math.tanh(sR * drive) * invTanhDrive;
        }
        const absR = sR < 0 ? -sR : sR;
        if (absR > ceiling) {
          sR = (sR < 0 ? -1 : 1) * (ceiling + (1 - ceiling) * Math.tanh((absR - ceiling) * invCeilingHeadroom));
        }
        outR[i] = sR;
        if (absR > blockPeakR) blockPeakR = absR;
        rmsRAcc += sR * sR;
      }
    }

    if (!inR) {
      blockPeakR = blockPeakL;
      rmsRAcc = rmsLAcc;
    }

    this._peakL = blockPeakL;
    this._peakR = blockPeakR;
    this._rmsAccL = rmsLAcc;
    this._rmsAccR = rmsRAcc;
    this._rmsCount += blockLen;

    // Post real-time metering ~30 times/sec; skip redundant silent posts when idle
    this._frameCounter++;
    if (this._frameCounter >= 12) {
      const isSilent = blockPeakL < 0.0002 && blockPeakR < 0.0002 && rmsLAcc < 1e-8 && rmsRAcc < 1e-8;
      if (!isSilent || !this._wasSilent) {
        const rmsL = isSilent ? 0 : Math.sqrt(rmsLAcc / Math.max(1, this._rmsCount));
        const rmsR = isSilent ? 0 : Math.sqrt(rmsRAcc / Math.max(1, this._rmsCount));
        this.port.postMessage({
          type: 'meter',
          peakL: isSilent ? 0 : blockPeakL,
          peakR: isSilent ? 0 : blockPeakR,
          rmsL,
          rmsR
        });
        this._wasSilent = isSilent;
      }
      this._peakL *= 0.6;
      this._peakR *= 0.6;
      this._rmsAccL = 0;
      this._rmsAccR = 0;
      this._rmsCount = 0;
      this._frameCounter = 0;
    }

    return true;
  }
}

registerProcessor('thanh-am-dsp-processor', ThanhAmDSPProcessor);
