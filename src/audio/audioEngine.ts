import {
  BoTongHopSong,
  DuAnThanhAm,
  DiemTuDong,
  KhongGianVang,
  RanhAmThanh,
  SuKienAmThanh,
} from '../types/project';
import { midiSangTanSo } from './scaleUtils';
import { taoMauAmThanhOffline, tinhBienDoSong } from './soundLibrary';
import { DANH_MUC_GOI_LOI } from './corePackCatalog';
import { MucDanhMucAmThanh } from '../types/soundCatalog';
import { goiAmThanhManager, renderSynthPresetOffline } from '../storage/goiAmThanhManager';
import { taoFileZip, ZipEntryInput } from '../storage/zipHelper';
import { audioWorkerPool } from '../workers/audioWorkerPool';
import { doIntegratedLufsBS1770, doTruePeakLinear, linearToDb } from './lufsMeter';

interface LiveTrackHandle {
  muteGain: GainNode;
  volGain: GainNode;
  panner: StereoPannerNode;
  sendGain: GainNode | null;
  hasVolAuto: boolean;
  hasPanAuto: boolean;
  hasReverbAuto: boolean;
  eqHpf: BiquadFilterNode | null;
  eqBands: BiquadFilterNode[];
  comp: DynamicsCompressorNode | null;
  reverbWet: GainNode | null;
  delayNode: DelayNode | null;
  delayFb: GainNode | null;
}

export type CheDoHieuNangPC = 'tu_dong' | 'hieu_nang_cao' | 'chong_giat';
const STORAGE_PROFILE_KEY = 'thanh_am_pc_profile';

function docCheDoPC(): CheDoHieuNangPC {
  try {
    const val = localStorage.getItem(STORAGE_PROFILE_KEY);
    if (val === 'tu_dong' || val === 'hieu_nang_cao' || val === 'chong_giat') return val;
  } catch {
    // ignore
  }
  return 'tu_dong';
}

function tinhGioiHanRamBytes(profile: CheDoHieuNangPC): number {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
  if (isMobile) return 48 * 1024 * 1024;
  const hw = audioWorkerPool.layThongTinPhanCung();
  const mem = hw.deviceMemoryGB;
  if (profile === 'hieu_nang_cao') {
    return (mem !== null && mem >= 8 ? 512 : 320) * 1024 * 1024;
  }
  if (profile === 'chong_giat') {
    return (mem !== null && mem >= 8 ? 384 : 256) * 1024 * 1024;
  }
  // 'tu_dong'
  if (mem !== null && mem >= 8) return 256 * 1024 * 1024;
  if (mem !== null && mem >= 4) return 160 * 1024 * 1024;
  return 192 * 1024 * 1024;
}

export const EQ_TAN_SO = [60, 150, 400, 1000, 2400, 6000, 10000, 16000];

export function dbToGain(db: number): number {
  if (db <= -59.5) return 0;
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  if (gain <= 0.0001) return -60;
  return Math.max(-60, Math.min(12, 20 * Math.log10(gain)));
}

function noiSuyTuDong(diem: DiemTuDong[], thoiGian: number, macDinh: number): number {
  if (!diem || diem.length === 0) return macDinh;
  const sorted = [...diem].sort((a, b) => a.thoi_gian - b.thoi_gian);
  if (thoiGian <= sorted[0].thoi_gian) return sorted[0].gia_tri;
  if (thoiGian >= sorted[sorted.length - 1].thoi_gian) return sorted[sorted.length - 1].gia_tri;
  for (let i = 0; i < sorted.length - 1; i++) {
    const p1 = sorted[i];
    const p2 = sorted[i + 1];
    if (thoiGian >= p1.thoi_gian && thoiGian <= p2.thoi_gian) {
      const span = Math.max(0.0001, p2.thoi_gian - p1.thoi_gian);
      const t = (thoiGian - p1.thoi_gian) / span;
      return p1.gia_tri + (p2.gia_tri - p1.gia_tri) * t;
    }
  }
  return macDinh;
}

function lenLichAutomationParam(
  param: AudioParam,
  points: DiemTuDong[],
  startOffsetSec: number,
  projectDuration: number,
  baseAudioTime: number,
  mapValue: (norm: number) => number,
  defaultNorm: number
) {
  const initVal = mapValue(noiSuyTuDong(points, startOffsetSec, defaultNorm));
  param.setValueAtTime(initVal, baseAudioTime);
  const sorted = [...points].sort((a, b) => a.thoi_gian - b.thoi_gian);
  for (const pt of sorted) {
    if (pt.thoi_gian <= startOffsetSec || pt.thoi_gian > projectDuration + 0.5) continue;
    param.linearRampToValueAtTime(
      mapValue(pt.gia_tri),
      baseAudioTime + (pt.thoi_gian - startOffsetSec)
    );
  }
  if (sorted.length > 0 && sorted[sorted.length - 1].thoi_gian < projectDuration) {
    const endVal = mapValue(sorted[sorted.length - 1].gia_tri);
    param.linearRampToValueAtTime(endVal, baseAudioTime + (projectDuration - startOffsetSec));
  }
}

export function taoXungVangKhongGian(
  ctx: BaseAudioContext,
  moiTruong: KhongGianVang
): AudioBuffer {
  const configs: Record<KhongGianVang, { dur: number; decay: number; lp: number }> = {
    phong_nho: { dur: 0.55, decay: 4.5, lp: 0.35 },
    hang_dong: { dur: 2.2, decay: 2.0, lp: 0.18 },
    rung_sau: { dur: 1.5, decay: 2.8, lp: 0.28 },
    vu_tru: { dur: 3.4, decay: 1.25, lp: 0.55 },
  };
  const cfg = configs[moiTruong];
  const sr = ctx.sampleRate;
  const len = Math.floor(cfg.dur * sr);
  const ir = ctx.createBuffer(2, len, sr);
  let lpL = 0;
  let lpR = 0;
  const chL = ir.getChannelData(0);
  const chR = ir.getChannelData(1);

  for (let i = 0; i < len; i++) {
    const t = i / len;
    const env = Math.pow(1 - t, cfg.decay);
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;
    lpL = lpL + cfg.lp * (wL - lpL);
    lpR = lpR + cfg.lp * (wR - lpR);
    chL[i] = lpL * env * 0.7;
    chR[i] = lpR * env * 0.7;
  }
  return ir;
}

export function daoNguocBuffer(ctx: BaseAudioContext, src: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const s = src.getChannelData(ch);
    const d = out.getChannelData(ch);
    for (let i = 0; i < src.length; i++) {
      d[i] = s[src.length - 1 - i];
    }
  }
  return out;
}

export function maHoaWav24Bit(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 3; // 24-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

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
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 24, true); // 24-bit
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const clamped = Math.max(-1, Math.min(1, channels[c][i]));
      const intVal = Math.round(clamped < 0 ? clamped * 8388608 : clamped * 8388607);
      view.setUint8(offset, intVal & 0xff);
      view.setUint8(offset + 1, (intVal >> 8) & 0xff);
      view.setUint8(offset + 2, (intVal >> 16) & 0xff);
      offset += 3;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export interface MeterReading {
  peakL: number;
  peakR: number;
  rmsL: number;
  rmsR: number;
  workletActive: boolean;
}

class ThanhAmAudioEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private workletLoaded = false;
  private masterGain: GainNode | null = null;
  private preMasterBus: GainNode | null = null;
  private processedGateGain: GainNode | null = null;
  private bypassGateGain: GainNode | null = null;
  private sendFxInput: GainNode | null = null;
  private limiterBat = true;
  private masterBypassBat = false;
  private smoothedLufsEnergy = 0;
  private analyser: AnalyserNode | null = null;
  private trackAnalysers = new Map<string, AnalyserNode>();
  private trackTimeScratch = new Map<string, Uint8Array<ArrayBuffer>>();
  private trackFreqScratch = new Map<string, Uint8Array<ArrayBuffer>>();
  private masterTimeScratch: Uint8Array<ArrayBuffer> | null = null;
  private masterFreqScratch: Uint8Array<ArrayBuffer> | null = null;
  private bufferCache = new Map<string, { buffer: AudioBuffer; bytes: number; lastUsed: number }>();
  private pcProfile: CheDoHieuNangPC = docCheDoPC();
  private maxCacheBytes = tinhGioiHanRamBytes(this.pcProfile);
  private irCache = new Map<KhongGianVang, AudioBuffer>();
  private activeStopFns = new Set<() => void>();
  private liveTrackNodes = new Map<string, LiveTrackHandle>();
  private noiseWhiteBuffer: AudioBuffer | null = null;
  private noisePinkBuffer: AudioBuffer | null = null;

  public meter: MeterReading = {
    peakL: 0,
    peakR: 0,
    rmsL: 0,
    rmsR: 0,
    workletActive: false,
  };

  private mediaRecorderStream: MediaStream | null = null;
  private mediaProcessor: ScriptProcessorNode | null = null;
  private mediaWorkletNode: AudioWorkletNode | null = null;
  private mediaSourceNode: MediaStreamAudioSourceNode | null = null;
  private mediaMuteMonitor: GainNode | null = null;
  private recordedChunksL: Float32Array[] = [];
  private recordedChunksR: Float32Array[] = [];

  constructor() {
    this.apDungGioiHanWorkerTheoCheDo();
  }

  private apDungGioiHanWorkerTheoCheDo() {
    const { cpuCores } = audioWorkerPool.layThongTinPhanCung();
    if (this.pcProfile === 'hieu_nang_cao') {
      audioWorkerPool.datGioiHanWorker(Math.min(8, Math.max(2, cpuCores)));
    } else if (this.pcProfile === 'chong_giat') {
      audioWorkerPool.datGioiHanWorker(Math.min(6, Math.max(2, cpuCores - 1)));
    } else {
      audioWorkerPool.datGioiHanWorker(Math.min(6, Math.max(2, cpuCores - 1)));
    }
  }

  public layCheDoHieuNangPC(): CheDoHieuNangPC {
    return this.pcProfile;
  }

  public async datCheDoHieuNangPC(cheDo: CheDoHieuNangPC): Promise<{ daKhoiDongLaiAudio: boolean }> {
    const prevHint = this.pcProfile === 'chong_giat' ? 'playback' : 'interactive';
    const nextHint = cheDo === 'chong_giat' ? 'playback' : 'interactive';
    this.pcProfile = cheDo;
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, cheDo);
    } catch {
      // ignore
    }
    this.maxCacheBytes = tinhGioiHanRamBytes(cheDo);
    this.apDungGioiHanWorkerTheoCheDo();
    this.donDepLRU();

    let restarted = false;
    if (this.ctx && prevHint !== nextHint) {
      this.dungPhat();
      try {
        await this.ctx.close();
      } catch {
        // ignore
      }
      this.ctx = null;
      this.workletNode = null;
      this.workletLoaded = false;
      this.masterGain = null;
      this.preMasterBus = null;
      this.processedGateGain = null;
      this.bypassGateGain = null;
      this.sendFxInput = null;
      this.analyser = null;
      this.trackAnalysers.clear();
      this.irCache.clear();
      await this.khoiTao();
      restarted = true;
    }
    return { daKhoiDongLaiAudio: restarted };
  }

  public async khoiTao(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const latencyHint: AudioContextLatencyCategory =
        this.pcProfile === 'chong_giat' ? 'playback' : 'interactive';
      this.ctx = new AudioCtx({ sampleRate: 48000, latencyHint });
      this.preMasterBus = this.ctx.createGain();
      this.preMasterBus.gain.value = 1.0;

      this.processedGateGain = this.ctx.createGain();
      this.bypassGateGain = this.ctx.createGain();
      this.apDungTrangThaiMasterRouting(true);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.92;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.78;
      this.masterTimeScratch = new Uint8Array(this.analyser.fftSize);
      this.masterFreqScratch = new Uint8Array(this.analyser.frequencyBinCount);

      // Shared Send FX Return Bus (Vang nhẹ + Delay mềm dùng chung cho các rãnh)
      this.sendFxInput = this.ctx.createGain();
      const sendConvolver = this.ctx.createConvolver();
      sendConvolver.buffer = taoXungVangKhongGian(this.ctx, 'rung_sau');
      const sendDelay = this.ctx.createDelay(1.0);
      sendDelay.delayTime.value = 0.24;
      const sendFb = this.ctx.createGain();
      sendFb.gain.value = 0.22;
      const sendReturn = this.ctx.createGain();
      sendReturn.gain.value = 0.45;
      this.sendFxInput.connect(sendConvolver);
      sendConvolver.connect(sendReturn);
      this.sendFxInput.connect(sendDelay);
      sendDelay.connect(sendFb);
      sendFb.connect(sendDelay);
      sendDelay.connect(sendReturn);
      sendReturn.connect(this.preMasterBus);

      // Đường song song không qua Limiter để hỗ trợ tắt Limiter & A/B Bypass mượt
      this.preMasterBus.connect(this.bypassGateGain);
      this.bypassGateGain.connect(this.masterGain);

      try {
        await this.ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklets/dsp-processor.js`);
        this.workletNode = new AudioWorkletNode(this.ctx, 'thanh-am-dsp-processor');
        this.workletNode.port.onmessage = (ev) => {
          if (ev.data?.type === 'meter') {
            this.meter = {
              peakL: ev.data.peakL,
              peakR: ev.data.peakR,
              rmsL: ev.data.rmsL,
              rmsR: ev.data.rmsR,
              workletActive: true,
            };
          }
        };
        this.preMasterBus.connect(this.workletNode);
        this.workletNode.connect(this.processedGateGain);
        this.processedGateGain.connect(this.masterGain);
        this.masterGain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
        this.workletLoaded = true;
      } catch {
        // Fallback nếu môi trường chặn worklet
        const fallbackComp = this.ctx.createDynamicsCompressor();
        fallbackComp.threshold.value = -1.5;
        fallbackComp.ratio.value = 12;
        this.preMasterBus.connect(fallbackComp);
        fallbackComp.connect(this.processedGateGain);
        this.processedGateGain.connect(this.masterGain);
        this.masterGain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
        this.workletLoaded = false;
      }

      this.taoNoiseBuffers(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  private taoNoiseBuffers(ctx: BaseAudioContext) {
    const len = ctx.sampleRate * 2;
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const pink = ctx.createBuffer(1, len, ctx.sampleRate);
    const wData = white.getChannelData(0);
    const pData = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      wData[i] = w;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.95 * b2 + w * 0.048;
      b3 = 0.85 * b3 + w * 0.09;
      pData[i] = (b0 + b1 + b2 + b3) * 0.35;
    }
    this.noiseWhiteBuffer = white;
    this.noisePinkBuffer = pink;
  }

  public layWorkletTrangThai(): boolean {
    return this.workletLoaded;
  }

  public layDoTreMs(): number {
    if (!this.ctx) return 0;
    const lat = (this.ctx.baseLatency || 0.01) + (this.ctx.outputLatency || 0.01);
    return Math.round(lat * 1000);
  }

  public layPhanTichPho(trackId?: string | null): Uint8Array {
    if (trackId) {
      const node = this.trackAnalysers.get(trackId);
      if (node) {
        let buf = this.trackFreqScratch.get(trackId);
        if (!buf || buf.length !== node.frequencyBinCount) {
          buf = new Uint8Array(node.frequencyBinCount);
          this.trackFreqScratch.set(trackId, buf);
        }
        node.getByteFrequencyData(buf);
        return buf;
      }
    }
    if (!this.analyser) return new Uint8Array(0);
    if (!this.masterFreqScratch || this.masterFreqScratch.length !== this.analyser.frequencyBinCount) {
      this.masterFreqScratch = new Uint8Array(this.analyser.frequencyBinCount);
    }
    this.analyser.getByteFrequencyData(this.masterFreqScratch);
    return this.masterFreqScratch;
  }

  public layMucTinHieuRanh(trackId: string): number {
    const node = this.trackAnalysers.get(trackId);
    if (!node) return 0;
    let buf = this.trackTimeScratch.get(trackId);
    if (!buf || buf.length !== node.fftSize) {
      buf = new Uint8Array(node.fftSize);
      this.trackTimeScratch.set(trackId, buf);
    }
    node.getByteTimeDomainData(buf);
    let peak = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const v = Math.abs((buf[i] - 128) / 128);
      if (v > peak) peak = v;
    }
    return Math.min(1, peak * 1.45);
  }

  private apDungTrangThaiMasterRouting(instant = false) {
    if (!this.processedGateGain || !this.bypassGateGain) return;
    const useProcessed = this.limiterBat && !this.masterBypassBat;
    const targetProc = useProcessed ? 1.0 : 0.0;
    const targetByp = useProcessed ? 0.0 : 1.0;
    if (!this.ctx || instant) {
      this.processedGateGain.gain.value = targetProc;
      this.bypassGateGain.gain.value = targetByp;
    } else {
      const now = this.ctx.currentTime;
      this.processedGateGain.gain.setTargetAtTime(targetProc, now, 0.015);
      this.bypassGateGain.gain.setTargetAtTime(targetByp, now, 0.015);
    }
  }

  public layMasterLimiterBat(): boolean {
    return this.limiterBat;
  }

  public datMasterLimiterBat(enabled: boolean) {
    this.limiterBat = enabled;
    this.apDungTrangThaiMasterRouting();
  }

  public layMasterBypass(): boolean {
    return this.masterBypassBat;
  }

  public datMasterBypass(enabled: boolean) {
    this.masterBypassBat = enabled;
    this.apDungTrangThaiMasterRouting();
  }

  public layMucMaster(): { l: number; r: number } {
    if (this.meter.workletActive && (this.meter.rmsL > 0 || this.meter.rmsR > 0)) {
      return {
        l: Math.min(1, Math.max(this.meter.rmsL * 2.4, this.meter.peakL * 0.9)),
        r: Math.min(1, Math.max(this.meter.rmsR * 2.4, this.meter.peakR * 0.9)),
      };
    }
    if (!this.analyser) return { l: 0, r: 0 };
    if (!this.masterTimeScratch || this.masterTimeScratch.length !== this.analyser.fftSize) {
      this.masterTimeScratch = new Uint8Array(this.analyser.fftSize);
    }
    this.analyser.getByteTimeDomainData(this.masterTimeScratch);
    let peak = 0;
    for (let i = 0; i < this.masterTimeScratch.length; i += 4) {
      const v = Math.abs((this.masterTimeScratch[i] - 128) / 128);
      if (v > peak) peak = v;
    }
    const level = Math.min(1, peak * 1.35);
    return { l: level, r: level * 0.96 };
  }

  public layChiSoMasterThucTe(): {
    l: number;
    r: number;
    peakDb: number;
    lufs: number;
    clipL: boolean;
    clipR: boolean;
  } {
    let rawPeakL = 0;
    let rawPeakR = 0;
    let rawRms = 0;
    if (this.meter.workletActive && !this.masterBypassBat && this.limiterBat) {
      rawPeakL = this.meter.peakL;
      rawPeakR = this.meter.peakR;
      rawRms = Math.sqrt((this.meter.rmsL * this.meter.rmsL + this.meter.rmsR * this.meter.rmsR) * 0.5);
    } else if (this.analyser) {
      if (!this.masterTimeScratch || this.masterTimeScratch.length !== this.analyser.fftSize) {
        this.masterTimeScratch = new Uint8Array(this.analyser.fftSize);
      }
      this.analyser.getByteTimeDomainData(this.masterTimeScratch);
      let sumSq = 0;
      let count = 0;
      let peak = 0;
      for (let i = 0; i < this.masterTimeScratch.length; i += 4) {
        const v = Math.abs((this.masterTimeScratch[i] - 128) / 128);
        if (v > peak) peak = v;
        sumSq += v * v;
        count++;
      }
      rawPeakL = peak;
      rawPeakR = peak * 0.985;
      rawRms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    }
    // Ước lượng Short-Term LUFS mượt (dBFS có bù K-weighting nhẹ)
    const energy = rawRms * rawRms;
    this.smoothedLufsEnergy = this.smoothedLufsEnergy * 0.88 + energy * 0.12;
    const lufs = this.smoothedLufsEnergy > 1e-7 ? -0.691 + 10 * Math.log10(this.smoothedLufsEnergy) : -60;
    const maxPeak = Math.max(rawPeakL, rawPeakR);
    const peakDb = maxPeak > 0.0005 ? 20 * Math.log10(maxPeak) : -60;
    return {
      l: Math.min(1, Math.max(rawRms * 2.2, rawPeakL * 0.92)),
      r: Math.min(1, Math.max(rawRms * 2.2, rawPeakR * 0.92)),
      peakDb: Math.max(-60, Math.min(6, peakDb)),
      lufs: Math.max(-60, Math.min(0, lufs)),
      clipL: rawPeakL >= 0.97,
      clipR: rawPeakR >= 0.97,
    };
  }

  public laySampleRate(): number {
    return this.ctx?.sampleRate || 48000;
  }

  public layThoiGianAudio(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private dangKyNodeTuDongDon(node: AudioScheduledSourceNode) {
    const stopFn = () => {
      try {
        node.stop();
      } catch {
        // ignore
      }
    };
    this.activeStopFns.add(stopFn);
    node.addEventListener('ended', () => {
      this.activeStopFns.delete(stopFn);
    }, { once: true });
  }

  private tinhDungLuongBuffer(buf: AudioBuffer): number {
    return buf.length * buf.numberOfChannels * 4;
  }

  private donDepLRU(pinnedIds?: Set<string>) {
    let totalBytes = 0;
    this.bufferCache.forEach((entry) => {
      totalBytes += entry.bytes;
    });
    if (totalBytes <= this.maxCacheBytes) return;

    const entries = Array.from(this.bufferCache.entries()).sort(
      (a, b) => a[1].lastUsed - b[1].lastUsed
    );
    for (const [key, entry] of entries) {
      if (totalBytes <= this.maxCacheBytes * 0.75) break;
      if (pinnedIds?.has(key)) continue;
      this.bufferCache.delete(key);
      totalBytes -= entry.bytes;
    }
  }

  public giaiPhongRamDem(pinnedIds?: Set<string>): { daGiaiPhongMB: string; conLaiMB: string } {
    let freed = 0;
    let remaining = 0;
    for (const [key, entry] of Array.from(this.bufferCache.entries())) {
      if (pinnedIds?.has(key)) {
        remaining += entry.bytes;
      } else {
        this.bufferCache.delete(key);
        freed += entry.bytes;
      }
    }
    return {
      daGiaiPhongMB: (freed / (1024 * 1024)).toFixed(2),
      conLaiMB: (remaining / (1024 * 1024)).toFixed(2),
    };
  }

  public layThongKeRam(): { soBuffer: number; suDungMB: number; gioiHanMB: number } {
    let total = 0;
    this.bufferCache.forEach((e) => {
      total += e.bytes;
    });
    return {
      soBuffer: this.bufferCache.size,
      suDungMB: Number((total / (1024 * 1024)).toFixed(2)),
      gioiHanMB: Math.round(this.maxCacheBytes / (1024 * 1024)),
    };
  }

  public dangKyBuffer(id: string, buf: AudioBuffer, pinnedIds?: Set<string>) {
    this.bufferCache.set(id, {
      buffer: buf,
      bytes: this.tinhDungLuongBuffer(buf),
      lastUsed: Date.now(),
    });
    this.donDepLRU(pinnedIds);
  }

  public layHoacTaoBuffer(id: string): AudioBuffer {
    const existing = this.bufferCache.get(id);
    if (existing) {
      existing.lastUsed = Date.now();
      return existing.buffer;
    }

    // Kiểm tra xem id có phải preset_synth trong Gói lõi không
    const coreEntry = DANH_MUC_GOI_LOI.find((m) => m.ma_am === id);
    if (coreEntry && coreEntry.loai === 'preset_synth' && typeof coreEntry.duong_dan_hoac_tham_so !== 'string') {
      const generated = renderSynthPresetOffline(coreEntry.duong_dan_hoac_tham_so, coreEntry.thoi_luong_ms, 48000);
      this.dangKyBuffer(id, generated);
      return generated;
    }

    const generated = taoMauAmThanhOffline(id, 48000);
    this.dangKyBuffer(id, generated);
    return generated;
  }

  // Cơ chế Lazy Loading chuẩn: chỉ giải mã vào RAM khi người dùng bấm nghe thử hoặc chèn lên Timeline
  public async napLazyBuffer(
    mucHoacId: MucDanhMucAmThanh | string,
    danhMucHienTai?: MucDanhMucAmThanh[],
    pinnedIds?: Set<string>
  ): Promise<{ buffer: AudioBuffer; peaks: number[]; thoiLuongMs: number }> {
    const maAm = typeof mucHoacId === 'string' ? mucHoacId : mucHoacId.ma_am;
    const cached = this.bufferCache.get(maAm);
    if (cached) {
      cached.lastUsed = Date.now();
      return {
        buffer: cached.buffer,
        peaks: tinhBienDoSong(cached.buffer, 140),
        thoiLuongMs: Math.round(cached.buffer.duration * 1000),
      };
    }

    let muc = typeof mucHoacId === 'string' ? danhMucHienTai?.find((m) => m.ma_am === maAm) : mucHoacId;
    if (!muc) {
      const all = await goiAmThanhManager.layToanBoDanhMuc();
      muc = all.find((m) => m.ma_am === maAm);
    }

    if (muc) {
      if (muc.loai === 'preset_synth' && typeof muc.duong_dan_hoac_tham_so !== 'string') {
        const buf = renderSynthPresetOffline(muc.duong_dan_hoac_tham_so, muc.thoi_luong_ms, 48000);
        this.dangKyBuffer(maAm, buf, pinnedIds);
        return { buffer: buf, peaks: tinhBienDoSong(buf, 140), thoiLuongMs: Math.round(buf.duration * 1000) };
      }

      if (typeof muc.duong_dan_hoac_tham_so === 'string' && !muc.duong_dan_hoac_tham_so.startsWith('core://')) {
        const bytes = await goiAmThanhManager.docByteAmThanh(muc);
        if (bytes) {
          const ctx = await this.khoiTao();
          const decoded = await ctx.decodeAudioData(bytes.slice(0));
          this.dangKyBuffer(maAm, decoded, pinnedIds);
          const durMs = Math.round(decoded.duration * 1000);
          if (muc.thoi_luong_ms === 0) {
            void goiAmThanhManager.luuMucDanhMuc({ ...muc, thoi_luong_ms: durMs });
          }
          return { buffer: decoded, peaks: tinhBienDoSong(decoded, 140), thoiLuongMs: durMs };
        }
      }
    }

    const fallback = this.layHoacTaoBuffer(maAm);
    return {
      buffer: fallback,
      peaks: tinhBienDoSong(fallback, 140),
      thoiLuongMs: Math.round(fallback.duration * 1000),
    };
  }

  public async giaiMaWav(arrayBuffer: ArrayBuffer, id: string): Promise<{ buffer: AudioBuffer; peaks: number[] }> {
    const ctx = await this.khoiTao();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    this.dangKyBuffer(id, decoded);
    return { buffer: decoded, peaks: tinhBienDoSong(decoded, 160) };
  }

  public async ngheThuMau(
    mucHoacId: MucDanhMucAmThanh | string,
    danhMuc?: MucDanhMucAmThanh[],
    gainMul = 0.85
  ) {
    await this.khoiTao();
    const dest = this.preMasterBus || this.masterGain;
    if (!this.ctx || !dest) return;
    const { buffer } = await this.napLazyBuffer(mucHoacId, danhMuc);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.value = Math.max(0.02, Math.min(1.5, gainMul));
    src.connect(g);
    g.connect(dest);
    src.start();
    this.dangKyNodeTuDongDon(src);
  }

  public phatMauHenGio(nguonId: string, when: number, gainMul = 0.85, trackActive = true) {
    const dest = this.preMasterBus || this.masterGain;
    if (!this.ctx || !dest) return;
    const buf = this.layHoacTaoBuffer(nguonId);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = Math.max(0.02, Math.min(1.5, gainMul));
    src.connect(g);
    g.connect(dest);
    src.start(Math.max(this.ctx.currentTime, when));
    if (trackActive) this.dangKyNodeTuDongDon(src);
  }

  public phatNotSynth(
    midiNote: number,
    synth: BoTongHopSong,
    durationSec = 0.4,
    velocity = 0.85,
    when?: number,
    destNode?: AudioNode,
    customCtx?: BaseAudioContext
  ) {
    const ctx = customCtx || this.ctx;
    const dest = destNode || this.masterGain;
    if (!ctx || !dest) return;

    const startTime = when ?? ctx.currentTime;
    const { adsr, bo_loc, loai_song } = synth;
    const filter = ctx.createBiquadFilter();
    filter.type = bo_loc.loai;
    filter.frequency.setValueAtTime(bo_loc.tan_so_cat, startTime);
    filter.Q.setValueAtTime(bo_loc.cong_huong, startTime);

    const envGain = ctx.createGain();
    const peak = Math.max(0.05, velocity * 0.45);
    const sustainLevel = Math.max(0.001, peak * adsr.ngan_muc);
    const attackEnd = startTime + Math.max(0.004, adsr.bat_giay);
    const decayEnd = attackEnd + Math.max(0.01, adsr.giam_giay);
    const noteEnd = startTime + Math.max(0.05, durationSec);
    const releaseEnd = noteEnd + Math.max(0.02, adsr.tat_giay);

    envGain.gain.setValueAtTime(0.0001, startTime);
    envGain.gain.linearRampToValueAtTime(peak, attackEnd);
    envGain.gain.exponentialRampToValueAtTime(sustainLevel, decayEnd);
    envGain.gain.setValueAtTime(sustainLevel, noteEnd);
    envGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);

    if (loai_song === 'noise_white' || loai_song === 'noise_pink') {
      const nSrc = ctx.createBufferSource();
      if (!this.noiseWhiteBuffer) this.taoNoiseBuffers(ctx);
      nSrc.buffer = loai_song === 'noise_white' ? this.noiseWhiteBuffer : this.noisePinkBuffer;
      nSrc.loop = true;
      nSrc.connect(filter);
      filter.connect(envGain);
      envGain.connect(dest);
      nSrc.start(startTime);
      nSrc.stop(releaseEnd + 0.02);
      if (!customCtx) {
        this.dangKyNodeTuDongDon(nSrc);
      }
    } else {
      const osc = ctx.createOscillator();
      osc.type = loai_song;
      osc.frequency.setValueAtTime(midiSangTanSo(midiNote), startTime);
      osc.connect(filter);
      filter.connect(envGain);
      envGain.connect(dest);
      osc.start(startTime);
      osc.stop(releaseEnd + 0.02);
      if (!customCtx) {
        this.dangKyNodeTuDongDon(osc);
      }
    }
  }

  public dungPhat() {
    this.activeStopFns.forEach((fn) => fn());
    this.activeStopFns.clear();
    this.liveTrackNodes.clear();
  }

  private tinhPhongBiRmsRanh(
    duAn: DuAnThanhAm,
    refTrackId: string,
    stepSec = 0.04
  ): Array<{ time: number; rmsDb: number }> {
    const refTrack = duAn.danh_sach_ranh.find((t) => t.id === refTrackId);
    if (!refTrack) return [];

    const sourceTracks =
      refTrack.loai_ranh === 'nhom'
        ? duAn.danh_sach_ranh.filter(
            (t) => t.loai_ranh === 'linh_hoat' && t.ranh_nhom_id === refTrack.id && !t.tat_tieng
          )
        : [refTrack];

    const totalFrames = Math.max(1, Math.ceil(duAn.do_dai_giay / stepSec));
    const energy = new Float32Array(totalFrames);

    for (const tr of sourceTracks) {
      const trGain = dbToGain(tr.am_luong_db);
      for (const sk of tr.danh_sach_su_kien) {
        const clipMul = dbToGain(sk.am_luong_db ?? 0) * trGain;
        const speed = Math.max(0.5, sk.toc_do_thoi_gian || 1);
        const effDur = sk.thoi_luong / speed;

        if (sk.loai === 'audio' && sk.nguon_am_id) {
          const cached = this.bufferCache.get(sk.nguon_am_id)?.buffer;
          if (cached) {
            const ch = cached.getChannelData(0);
            const sr = cached.sampleRate;
            const fStart = Math.max(0, Math.floor(sk.moc_thoi_gian / stepSec));
            const fEnd = Math.min(totalFrames - 1, Math.ceil((sk.moc_thoi_gian + effDur) / stepSec));
            for (let f = fStart; f <= fEnd; f++) {
              const tRel = f * stepSec - sk.moc_thoi_gian;
              if (tRel < 0 || tRel > effDur) continue;
              const bufTime = (sk.cat_dau || 0) + tRel * speed;
              const s0 = Math.floor(bufTime * sr);
              const s1 = Math.min(ch.length, s0 + Math.floor(stepSec * speed * sr));
              if (s1 <= s0) continue;
              let sumSq = 0;
              for (let s = s0; s < s1; s += 8) {
                const v = ch[s] * clipMul;
                sumSq += v * v;
              }
              const cnt = Math.max(1, Math.ceil((s1 - s0) / 8));
              energy[f] += sumSq / cnt;
            }
          } else {
            const fStart = Math.max(0, Math.floor(sk.moc_thoi_gian / stepSec));
            const fEnd = Math.min(totalFrames - 1, Math.ceil((sk.moc_thoi_gian + effDur) / stepSec));
            for (let f = fStart; f <= fEnd; f++) {
              energy[f] += 0.08 * clipMul * clipMul;
            }
          }
        } else if (sk.not_nhac && sk.not_nhac.length > 0) {
          const secPerBeat = 60 / Math.max(40, duAn.nhip_bpm || 104);
          for (const n of sk.not_nhac) {
            const ns = sk.moc_thoi_gian + n.vi_tri_phach * secPerBeat;
            const ne = ns + Math.max(0.08, n.do_dai_phach * secPerBeat);
            const fStart = Math.max(0, Math.floor(ns / stepSec));
            const fEnd = Math.min(totalFrames - 1, Math.ceil(ne / stepSec));
            const amp = 0.25 * (n.luc_bam || 0.85) * clipMul;
            for (let f = fStart; f <= fEnd; f++) {
              energy[f] += amp * amp;
            }
          }
        }
      }
    }

    const out: Array<{ time: number; rmsDb: number }> = [];
    for (let f = 0; f < totalFrames; f++) {
      const rms = Math.sqrt(energy[f]);
      const rmsDb = rms > 0.0001 ? 20 * Math.log10(rms) : -72;
      out.push({ time: Number((f * stepSec).toFixed(3)), rmsDb });
    }
    return out;
  }

  private taoBusSendFx(ctx: BaseAudioContext, masterDest: AudioNode): GainNode {
    const sendInput = ctx.createGain();
    const sendConvolver = ctx.createConvolver();
    sendConvolver.buffer = taoXungVangKhongGian(ctx, 'rung_sau');
    const sendDelay = ctx.createDelay(1.0);
    sendDelay.delayTime.value = 0.24;
    const sendFb = ctx.createGain();
    sendFb.gain.value = 0.22;
    const sendReturn = ctx.createGain();
    sendReturn.gain.value = 0.45;
    sendInput.connect(sendConvolver);
    sendConvolver.connect(sendReturn);
    sendInput.connect(sendDelay);
    sendDelay.connect(sendFb);
    sendFb.connect(sendDelay);
    sendDelay.connect(sendReturn);
    sendReturn.connect(masterDest);
    return sendInput;
  }

  private xayDungChuoiRanh(
    ctx: BaseAudioContext,
    ranh: RanhAmThanh,
    dest: AudioNode,
    projectDuration: number,
    startOffsetSec: number,
    baseAudioTime: number,
    duckEnvelope?: Array<{ time: number; rmsDb: number }>,
    sendBusInput?: AudioNode | null,
    initialMuted = false
  ): GainNode {
    const inputNode = ctx.createGain();
    let head: AudioNode = inputNode;

    const fx = ranh.hieu_ung_chuoi;
    let liveHpf: BiquadFilterNode | null = null;
    const liveEqBands: BiquadFilterNode[] = [];
    let liveComp: DynamicsCompressorNode | null = null;
    let liveReverbWet: GainNode | null = null;
    let liveDelayNode: DelayNode | null = null;
    let liveDelayFb: GainNode | null = null;

    // 0. Bộ lọc Automation mượt (tan_so_cat)
    const autoFilter = ctx.createBiquadFilter();
    autoFilter.type = 'lowpass';
    autoFilter.Q.value = 1.0;
    const filterPts = ranh.duong_cong_tu_dong?.tan_so_cat || [];
    if (filterPts.length > 0) {
      lenLichAutomationParam(
        autoFilter.frequency,
        filterPts,
        startOffsetSec,
        projectDuration,
        baseAudioTime,
        (norm) => Math.min(20000, 180 * Math.pow(100, norm)),
        1
      );
    } else {
      autoFilter.frequency.value = 20000;
    }
    head.connect(autoFilter);
    head = autoFilter;

    // Thực thi chuỗi hiệu ứng DSP ĐÚNG theo thứ tự fx.thu_tu người dùng sắp xếp
    const defaultOrder: Array<'eq' | 'compressor' | 'reverb' | 'ducking'> = [
      'eq',
      'compressor',
      'reverb',
      'ducking',
    ];
    const order =
      Array.isArray(fx.thu_tu) && fx.thu_tu.length > 0
        ? [...fx.thu_tu, ...defaultOrder.filter((k) => !fx.thu_tu.includes(k))]
        : defaultOrder;

    for (const stage of order) {
      if (stage === 'eq' && fx.eq_bat) {
        if (ctx === this.ctx || fx.eq_hpf_80) {
          const hpf = ctx.createBiquadFilter();
          hpf.type = 'highpass';
          hpf.frequency.value = fx.eq_hpf_80 ? 80 : 12;
          hpf.Q.value = 0.707;
          head.connect(hpf);
          head = hpf;
          liveHpf = hpf;
        }
        EQ_TAN_SO.forEach((defaultFreq, idx) => {
          const nodeParam = fx.eq_tham_so?.[idx];
          const bq = ctx.createBiquadFilter();
          bq.type = idx === 0 ? 'lowshelf' : idx === EQ_TAN_SO.length - 1 ? 'highshelf' : 'peaking';
          bq.frequency.value = Math.max(25, Math.min(19000, nodeParam?.freq ?? defaultFreq));
          bq.Q.value = Math.max(0.4, Math.min(6.0, nodeParam?.q ?? 1.2));
          bq.gain.value = nodeParam?.gain ?? fx.eq_8_dai[idx] ?? 0;
          head.connect(bq);
          head = bq;
          liveEqBands.push(bq);
        });
      } else if (stage === 'compressor' && fx.bo_nen_bat) {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = fx.bo_nen.nguong_db;
        comp.ratio.value = fx.bo_nen.ty_le;
        comp.attack.value = fx.bo_nen.tan_cong_ms / 1000;
        comp.release.value = fx.bo_nen.nha_ms / 1000;
        head.connect(comp);
        head = comp;
        liveComp = comp;
      } else if (stage === 'reverb' && fx.khong_gian_bat) {
        const spatialOut = ctx.createGain();
        head.connect(spatialOut);

        const wetGain = ctx.createGain();
        const reverbPts = ranh.duong_cong_tu_dong?.do_vang || [];
        if (reverbPts.length > 0) {
          lenLichAutomationParam(
            wetGain.gain,
            reverbPts,
            startOffsetSec,
            projectDuration,
            baseAudioTime,
            (norm) => Math.max(0, Math.min(1, norm)),
            fx.khong_gian.do_vang
          );
        } else {
          wetGain.gain.value = fx.khong_gian.do_vang;
        }
        liveReverbWet = wetGain;

        let ir = this.irCache.get(fx.khong_gian.moi_truong);
        if (!ir || ir.sampleRate !== ctx.sampleRate) {
          ir = taoXungVangKhongGian(ctx, fx.khong_gian.moi_truong);
          if (ctx === this.ctx) this.irCache.set(fx.khong_gian.moi_truong, ir);
        }
        const convolver = ctx.createConvolver();
        convolver.buffer = ir;
        head.connect(convolver);
        convolver.connect(wetGain);
        wetGain.connect(spatialOut);

        if (ctx === this.ctx || fx.khong_gian.hoi_tiep_tre > 0.02) {
          const delay = ctx.createDelay(1.0);
          delay.delayTime.value = Math.max(0.01, Math.min(0.95, fx.khong_gian.do_tre_giay));
          const fb = ctx.createGain();
          fb.gain.value = Math.min(0.75, Math.max(0, fx.khong_gian.hoi_tiep_tre));
          const delayWet = ctx.createGain();
          delayWet.gain.value = fx.khong_gian.hoi_tiep_tre > 0.02 ? 0.35 : 0;
          head.connect(delay);
          delay.connect(fb);
          fb.connect(delay);
          delay.connect(delayWet);
          delayWet.connect(spatialOut);
          liveDelayNode = delay;
          liveDelayFb = fb;
        }
        head = spatialOut;
      } else if (stage === 'ducking' && fx.ha_nen_tu_dong.bat && duckEnvelope && duckEnvelope.length > 0) {
        const duckGain = ctx.createGain();
        duckGain.gain.setValueAtTime(1.0, baseAudioTime);
        const targetMinGain = dbToGain(fx.ha_nen_tu_dong.muc_giam_db);
        const thresholdDb = fx.ha_nen_tu_dong.nguong_db ?? -28;
        const attackSec = Math.max(0.005, (fx.ha_nen_tu_dong.tan_cong_ms ?? 35) / 1000);
        const releaseSec = Math.max(0.04, (fx.ha_nen_tu_dong.nha_ms ?? 240) / 1000);
        const stepDt = 0.04;
        const attCoeff = 1 - Math.exp(-stepDt / attackSec);
        const relCoeff = 1 - Math.exp(-stepDt / releaseSec);

        let currentGain = 1.0;
        for (const frame of duckEnvelope) {
          const overDb = frame.rmsDb - thresholdDb;
          const desired =
            overDb > 0
              ? targetMinGain + (1 - targetMinGain) * Math.max(0, 1 - Math.min(1, overDb / 10))
              : 1.0;
          const coeff = desired < currentGain ? attCoeff : relCoeff;
          currentGain = currentGain + (desired - currentGain) * coeff;
          if (frame.time >= startOffsetSec) {
            duckGain.gain.linearRampToValueAtTime(
              Math.max(0.02, Math.min(1.0, currentGain)),
              baseAudioTime + (frame.time - startOffsetSec)
            );
          }
        }
        head.connect(duckGain);
        head = duckGain;
      }
    }

    // Track Analyser (for live EQ spectrum overlay)
    if (ctx === this.ctx) {
      const trAnalyser = ctx.createAnalyser();
      trAnalyser.fftSize = 1024;
      trAnalyser.smoothingTimeConstant = 0.78;
      this.trackAnalysers.set(ranh.id, trAnalyser);
      head.connect(trAnalyser);
      head = trAnalyser;
    }

    // Pan, Volume & Mute Gain (hỗ trợ hot-update trực tiếp khi đang phát)
    const panner = ctx.createStereoPanner();
    const panPts = ranh.duong_cong_tu_dong?.vi_tri_pan || [];
    if (panPts.length > 0) {
      lenLichAutomationParam(
        panner.pan,
        panPts,
        startOffsetSec,
        projectDuration,
        baseAudioTime,
        (norm) => Math.max(-1, Math.min(1, norm * 2 - 1)),
        (ranh.vi_tri_pan + 1) / 2
      );
    } else {
      panner.pan.value = ranh.vi_tri_pan;
    }

    const volGain = ctx.createGain();
    const baseGain = dbToGain(ranh.am_luong_db);
    const volPts = ranh.duong_cong_tu_dong?.am_luong_db || [];
    if (volPts.length > 0) {
      lenLichAutomationParam(
        volGain.gain,
        volPts,
        startOffsetSec,
        projectDuration,
        baseAudioTime,
        (norm) => dbToGain(-48 + norm * 54) * (baseGain / dbToGain(0)),
        0.75
      );
    } else {
      volGain.gain.value = baseGain;
    }

    const muteGain = ctx.createGain();
    muteGain.gain.value = initialMuted ? 0 : 1;

    head.connect(panner);
    panner.connect(volGain);
    volGain.connect(muteGain);
    muteGain.connect(dest);

    // Send FX Bus chung (đồng bộ cả Live lẫn Offline Render WAV / Stems / Freeze)
    const sendLevel = ranh.gui_fx_muc ?? 0;
    const effectiveSendBus = sendBusInput ?? (ctx === this.ctx ? this.sendFxInput : null);
    let liveSendGain: GainNode | null = null;
    if (effectiveSendBus && (ctx === this.ctx || sendLevel > 0.01)) {
      const sendGain = ctx.createGain();
      sendGain.gain.value = Math.max(0, Math.min(1, sendLevel));
      muteGain.connect(sendGain);
      sendGain.connect(effectiveSendBus);
      liveSendGain = sendGain;
    }

    if (ctx === this.ctx) {
      this.liveTrackNodes.set(ranh.id, {
        muteGain,
        volGain,
        panner,
        sendGain: liveSendGain,
        hasVolAuto: volPts.length > 0,
        hasPanAuto: panPts.length > 0,
        hasReverbAuto: (ranh.duong_cong_tu_dong?.do_vang || []).length > 0,
        eqHpf: liveHpf,
        eqBands: liveEqBands,
        comp: liveComp,
        reverbWet: liveReverbWet,
        delayNode: liveDelayNode,
        delayFb: liveDelayFb,
      });
    }

    return inputNode;
  }

  /**
   * Cập nhật trực tiếp tham số Mixer & Insert FX khi đang phát (không giật tiếng, không phải dừng/phát lại).
   * Lưu ý: nếu đổi thứ tự fx.thu_tu hoặc bật mới một module đang bypass, cần phát lại để dựng lại graph DSP.
   */
  public capNhatRanhTrucTiep(duAn: DuAnThanhAm, ranhId?: string) {
    if (!this.ctx || this.liveTrackNodes.size === 0) return;
    const now = this.ctx.currentTime;
    const tc = 0.015;
    const anySolo = duAn.danh_sach_ranh.some((r) => r.doc_tau);

    for (const ranh of duAn.danh_sach_ranh) {
      const handle = this.liveTrackNodes.get(ranh.id);
      if (!handle) continue;

      // Luôn đồng bộ Mute/Solo cho tất cả rãnh vì Solo trên 1 rãnh ảnh hưởng rãnh khác
      const parentBus =
        ranh.loai_ranh === 'linh_hoat' && ranh.ranh_nhom_id
          ? duAn.danh_sach_ranh.find((b) => b.id === ranh.ranh_nhom_id)
          : null;
      const muted =
        ranh.tat_tieng ||
        (parentBus?.tat_tieng ?? false) ||
        (anySolo && !ranh.doc_tau && !(parentBus?.doc_tau ?? false));
      handle.muteGain.gain.setTargetAtTime(muted ? 0 : 1, now, tc);

      if (ranhId && ranh.id !== ranhId) continue;

      if (!handle.hasVolAuto) {
        handle.volGain.gain.setTargetAtTime(dbToGain(ranh.am_luong_db), now, tc);
      }
      if (!handle.hasPanAuto) {
        handle.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, ranh.vi_tri_pan)), now, tc);
      }
      if (handle.sendGain) {
        handle.sendGain.gain.setTargetAtTime(
          Math.max(0, Math.min(1, ranh.gui_fx_muc ?? 0)),
          now,
          tc
        );
      }

      const fx = ranh.hieu_ung_chuoi;
      if (handle.eqHpf) {
        handle.eqHpf.frequency.setTargetAtTime(fx.eq_bat && fx.eq_hpf_80 ? 80 : 12, now, tc);
      }
      if (handle.eqBands.length > 0) {
        handle.eqBands.forEach((bq, idx) => {
          const nodeParam = fx.eq_tham_so?.[idx];
          const defaultFreq = EQ_TAN_SO[idx] ?? 1000;
          bq.frequency.setTargetAtTime(
            Math.max(25, Math.min(19000, nodeParam?.freq ?? defaultFreq)),
            now,
            tc
          );
          bq.Q.setTargetAtTime(Math.max(0.4, Math.min(6.0, nodeParam?.q ?? 1.2)), now, tc);
          bq.gain.setTargetAtTime(
            fx.eq_bat ? nodeParam?.gain ?? fx.eq_8_dai[idx] ?? 0 : 0,
            now,
            tc
          );
        });
      }
      if (handle.comp) {
        if (fx.bo_nen_bat) {
          handle.comp.threshold.setTargetAtTime(fx.bo_nen.nguong_db, now, tc);
          handle.comp.ratio.setTargetAtTime(fx.bo_nen.ty_le, now, tc);
          handle.comp.attack.setTargetAtTime(fx.bo_nen.tan_cong_ms / 1000, now, tc);
          handle.comp.release.setTargetAtTime(fx.bo_nen.nha_ms / 1000, now, tc);
        } else {
          handle.comp.ratio.setTargetAtTime(1, now, tc);
          handle.comp.threshold.setTargetAtTime(0, now, tc);
        }
      }
      if (handle.reverbWet && !handle.hasReverbAuto) {
        handle.reverbWet.gain.setTargetAtTime(
          fx.khong_gian_bat ? Math.max(0, Math.min(1, fx.khong_gian.do_vang)) : 0,
          now,
          tc
        );
      }
      if (handle.delayNode && handle.delayFb) {
        handle.delayNode.delayTime.setTargetAtTime(
          Math.max(0.01, Math.min(0.95, fx.khong_gian.do_tre_giay)),
          now,
          0.03
        );
        handle.delayFb.gain.setTargetAtTime(
          fx.khong_gian_bat ? Math.min(0.75, Math.max(0, fx.khong_gian.hoi_tiep_tre)) : 0,
          now,
          tc
        );
      }
    }
  }

  private lenLichSuKien(
    ctx: BaseAudioContext,
    duAn: DuAnThanhAm,
    startOffsetSec: number,
    baseAudioTime: number,
    masterDest: AudioNode,
    isOffline: boolean
  ) {
    const anySolo = duAn.danh_sach_ranh.some((r) => r.doc_tau);
    const hasAnySend = duAn.danh_sach_ranh.some((r) => (r.gui_fx_muc ?? 0) > 0.01);
    const activeSendBus =
      isOffline && hasAnySend
        ? this.taoBusSendFx(ctx, masterDest)
        : ctx === this.ctx
        ? this.sendFxInput
        : null;

    // Tạo Group Bus nodes trước
    const busInputs = new Map<string, GainNode>();
    duAn.danh_sach_ranh
      .filter((r) => r.loai_ranh === 'nhom')
      .forEach((bus) => {
        const muted = bus.tat_tieng || (anySolo && !bus.doc_tau);
        if (isOffline && muted) return;
        const busIn = this.xayDungChuoiRanh(
          ctx,
          bus,
          masterDest,
          duAn.do_dai_giay,
          startOffsetSec,
          baseAudioTime,
          undefined,
          activeSendBus,
          muted
        );
        busInputs.set(bus.id, busIn);
      });

    // Lên lịch từng rãnh thường (khi phát Live vẫn dựng node rãnh mute để bật tiếng ngay khi unmute)
    duAn.danh_sach_ranh
      .filter((r) => r.loai_ranh === 'linh_hoat')
      .forEach((ranh) => {
        const parentBus = ranh.ranh_nhom_id ? duAn.danh_sach_ranh.find((b) => b.id === ranh.ranh_nhom_id) : null;
        const muted = ranh.tat_tieng || (parentBus?.tat_tieng ?? false) || (anySolo && !ranh.doc_tau && !(parentBus?.doc_tau ?? false));
        if (isOffline && muted) return;

        const targetDest = (ranh.ranh_nhom_id && busInputs.get(ranh.ranh_nhom_id)) || masterDest;

        // Chuẩn bị đường bao RMS Auto-Ducking nếu bật
        const duckEnvelope =
          ranh.hieu_ung_chuoi.ha_nen_tu_dong.bat && ranh.hieu_ung_chuoi.ha_nen_tu_dong.ranh_chuan_id
            ? this.tinhPhongBiRmsRanh(duAn, ranh.hieu_ung_chuoi.ha_nen_tu_dong.ranh_chuan_id)
            : undefined;

        const trackIn = this.xayDungChuoiRanh(
          ctx,
          ranh,
          targetDest,
          duAn.do_dai_giay,
          startOffsetSec,
          baseAudioTime,
          duckEnvelope,
          activeSendBus,
          muted
        );

        ranh.danh_sach_su_kien.forEach((sk) => {
          this.lenLichMotSuKien(
            ctx,
            ranh,
            sk,
            trackIn,
            startOffsetSec,
            baseAudioTime,
            isOffline,
            duAn.nhip_bpm
          );
        });
      });

    // Lên lịch Lưới gõ nhịp (Step Sequencer 8/16/32 bước) lặp theo BPM + Swing + Mute/Solo
    if (duAn.luoi_go_nhip && duAn.luoi_go_nhip.length > 0) {
      const anyRowSolo = duAn.luoi_go_nhip.some((row) => row.doc_tau);
      const stepDur = 60 / duAn.nhip_bpm / 4; // 1/16 note
      const swingAmt = Math.max(0, Math.min(60, duAn.swing_phan_tram ?? 0)) / 100;
      const swingDelaySec = stepDur * swingAmt * 0.5;
      const seqBus = ctx.createGain();
      seqBus.gain.value = 0.72;
      seqBus.connect(masterDest);

      const startStep = Math.max(0, Math.floor(startOffsetSec / stepDur));
      const maxSteps = Math.floor(duAn.do_dai_giay / stepDur);

      for (let s = startStep; s < maxSteps; s++) {
        const tSec = s * stepDur + (s % 2 === 1 ? swingDelaySec : 0);
        const when = baseAudioTime + (tSec - startOffsetSec);
        if (when < baseAudioTime - 0.01) continue;

        duAn.luoi_go_nhip.forEach((row) => {
          if (row.tat_tieng || (anyRowSolo && !row.doc_tau)) return;
          const rowLen = Math.max(8, row.cac_buoc.length || 16);
          const stepIdx = s % rowLen;
          if (!row.cac_buoc[stepIdx]) return;
          const vel = row.luc_bam?.[stepIdx] ?? 1.0;
          const buf = this.layHoacTaoBuffer(row.nguon_am_id);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const g = ctx.createGain();
          g.gain.value = row.am_luong * vel;
          src.connect(g);
          g.connect(seqBus);
          src.start(when);
          if (!isOffline) {
            this.dangKyNodeTuDongDon(src);
          }
        });
      }
    }
  }

  private lenLichMotSuKien(
    ctx: BaseAudioContext,
    ranh: RanhAmThanh,
    sk: SuKienAmThanh,
    trackIn: AudioNode,
    startOffsetSec: number,
    baseAudioTime: number,
    isOffline: boolean,
    bpm = 104
  ) {
    const rate = Math.max(0.5, Math.min(2.0, sk.toc_do_thoi_gian || 1));
    const effDur = sk.thoi_luong / rate;
    const clipEnd = sk.moc_thoi_gian + effDur;
    if (clipEnd <= startOffsetSec) return;

    const clipGainMul = dbToGain(Math.max(-24, Math.min(12, sk.am_luong_db ?? 0)));

    // Tạo node bọc Clip Gain + Fade In / Fade Out an toàn khi seek giữa clip
    const taoClipEnvelopeGain = (): GainNode => {
      const env = ctx.createGain();
      const skipIntoClip = Math.max(0, startOffsetSec - sk.moc_thoi_gian);
      const when = baseAudioTime + Math.max(0, sk.moc_thoi_gian - startOffsetSec);
      const playDur = Math.max(0.02, effDur - skipIntoClip);
      const fadeIn = Math.min(effDur * 0.48, sk.noi_cheo_vao || 0);
      const fadeOut = Math.min(effDur * 0.48, sk.noi_cheo_ra || 0);
      const fadeOutStartInClip = Math.max(fadeIn, effDur - fadeOut);

      let startLevel = clipGainMul;
      if (fadeIn > 0.005 && skipIntoClip < fadeIn) {
        startLevel = Math.max(0.001, clipGainMul * (skipIntoClip / fadeIn));
      } else if (fadeOut > 0.005 && skipIntoClip >= fadeOutStartInClip) {
        const rem = Math.max(0, effDur - skipIntoClip);
        startLevel = Math.max(0.001, clipGainMul * (rem / Math.max(0.005, fadeOut)));
      }
      env.gain.setValueAtTime(startLevel, when);
      if (fadeIn > 0.005 && skipIntoClip < fadeIn) {
        env.gain.linearRampToValueAtTime(clipGainMul, when + (fadeIn - skipIntoClip));
      }
      if (fadeOut > 0.005) {
        const fadeOutStartRel = Math.max(0, fadeOutStartInClip - skipIntoClip);
        if (fadeOutStartRel > 0.001) {
          env.gain.setValueAtTime(clipGainMul, when + fadeOutStartRel);
        }
        env.gain.linearRampToValueAtTime(0.001, when + playDur);
      }
      env.connect(trackIn);
      return env;
    };

    if (sk.loai === 'audio' && sk.nguon_am_id) {
      const lenLichLayer = (nguonId: string, lech: number, gainMul: number) => {
        const rawBuf = this.layHoacTaoBuffer(nguonId);
        const buf = sk.dao_nguoc ? daoNguocBuffer(ctx, rawBuf) : rawBuf;

        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;
        if ('detune' in src && sk.cao_do_ban_cung) {
          src.detune.value = sk.cao_do_ban_cung * 100;
        }

        const clipGain = ctx.createGain();
        const effStart = sk.moc_thoi_gian + lech;
        const skipIntoClip = Math.max(0, startOffsetSec - effStart);
        const when = baseAudioTime + Math.max(0, effStart - startOffsetSec);
        const bufferOffset = Math.max(0, (sk.cat_dau || 0) + skipIntoClip * rate);
        const playDur = Math.max(0.01, effDur - skipIntoClip);
        const targetGain = gainMul * clipGainMul;

        // Fade In / Out an toàn khi seek giữa clip (không kéo tụt về 0.001)
        const fadeIn = Math.min(effDur * 0.48, sk.noi_cheo_vao || 0.01);
        const fadeOut = Math.min(effDur * 0.48, sk.noi_cheo_ra || 0.015);
        const fadeOutStartInClip = Math.max(fadeIn, effDur - fadeOut);
        let initGain = targetGain;
        if (skipIntoClip < fadeIn && fadeIn > 0.001) {
          initGain = Math.max(0.001, targetGain * (skipIntoClip / fadeIn));
        } else if (skipIntoClip >= fadeOutStartInClip && fadeOut > 0.001) {
          const rem = Math.max(0, effDur - skipIntoClip);
          initGain = Math.max(0.001, targetGain * (rem / fadeOut));
        }
        clipGain.gain.setValueAtTime(initGain, when);
        if (skipIntoClip < fadeIn && fadeIn > 0.001) {
          clipGain.gain.linearRampToValueAtTime(targetGain, when + (fadeIn - skipIntoClip));
        }
        const fadeOutStartRel = Math.max(0, fadeOutStartInClip - skipIntoClip);
        if (fadeOutStartRel > 0.001) {
          clipGain.gain.setValueAtTime(targetGain, when + fadeOutStartRel);
        }
        clipGain.gain.linearRampToValueAtTime(0.001, when + playDur);

        src.connect(clipGain);
        clipGain.connect(trackIn);
        if (bufferOffset < buf.duration) {
          src.start(when, bufferOffset, playDur * rate);
          if (!isOffline) {
            this.dangKyNodeTuDongDon(src);
          }
        }
      };

      lenLichLayer(sk.nguon_am_id, 0, 1.0);
      if (sk.lop_am_chong && sk.lop_am_chong.length > 0) {
        sk.lop_am_chong.forEach((layer) => {
          lenLichLayer(layer.nguon_am_id, layer.lech_thoi_gian, layer.am_luong);
        });
      }
    }

    if (sk.la_pattern_nhip && sk.pattern_rows && sk.pattern_rows.length > 0) {
      const clipEnv = taoClipEnvelopeGain();
      const anyRowSolo = sk.pattern_rows.some((row) => row.doc_tau);
      const stepDur = 60 / Math.max(40, bpm) / 4 / rate;
      const swingAmt = Math.max(0, Math.min(60, sk.swing_phan_tram ?? 0)) / 100;
      const swingDelaySec = stepDur * swingAmt * 0.5;
      const totalSteps = Math.max(1, Math.floor(effDur / stepDur));
      for (let s = 0; s < totalSteps; s++) {
        const tAbs = sk.moc_thoi_gian + s * stepDur + (s % 2 === 1 ? swingDelaySec : 0);
        if (tAbs < startOffsetSec || tAbs >= clipEnd) continue;
        const when = baseAudioTime + (tAbs - startOffsetSec);
        sk.pattern_rows.forEach((row) => {
          if (row.tat_tieng || (anyRowSolo && !row.doc_tau)) return;
          const rowLen = Math.max(8, row.cac_buoc.length || 16);
          const stepIdx = s % rowLen;
          if (!row.cac_buoc[stepIdx]) return;
          const vel = row.luc_bam?.[stepIdx] ?? 0.85;
          const buf = this.layHoacTaoBuffer(row.nguon_am_id);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const g = ctx.createGain();
          g.gain.value = row.am_luong * vel;
          src.connect(g);
          g.connect(clipEnv);
          src.start(when);
          if (!isOffline) {
            this.dangKyNodeTuDongDon(src);
          }
        });
      }
    }

    if (sk.not_nhac && sk.not_nhac.length > 0) {
      const clipEnv = taoClipEnvelopeGain();
      const secPerBeat = 60 / Math.max(40, bpm) / rate;
      const transpose = sk.cao_do_ban_cung || 0;
      sk.not_nhac.forEach((n) => {
        const noteTime = sk.moc_thoi_gian + n.vi_tri_phach * secPerBeat;
        const noteDur = Math.max(0.08, n.do_dai_phach * secPerBeat);
        if (noteTime + noteDur <= startOffsetSec || noteTime >= clipEnd) return;
        const when = baseAudioTime + Math.max(0, noteTime - startOffsetSec);
        this.phatNotSynth(
          n.cao_do_midi + transpose,
          ranh.bo_tong_hop,
          noteDur,
          n.luc_bam,
          when,
          clipEnv,
          isOffline ? ctx : undefined
        );
      });
    }
  }

  public async napTatCaBufferDuAn(duAn: DuAnThanhAm): Promise<Set<string>> {
    const ids = new Set<string>();
    duAn.danh_sach_ranh.forEach((r) => {
      r.danh_sach_su_kien.forEach((sk) => {
        if (sk.nguon_am_id) ids.add(sk.nguon_am_id);
        sk.lop_am_chong?.forEach((l) => ids.add(l.nguon_am_id));
        sk.pattern_rows?.forEach((row) => ids.add(row.nguon_am_id));
      });
    });
    duAn.luoi_go_nhip.forEach((row) => ids.add(row.nguon_am_id));

    const missingIds = Array.from(ids).filter((id) => !this.bufferCache.has(id));
    if (missingIds.length > 0) {
      const { cpuCores } = audioWorkerPool.layThongTinPhanCung();
      const batchSize = Math.min(6, Math.max(2, cpuCores - 1));
      for (let i = 0; i < missingIds.length; i += batchSize) {
        const chunk = missingIds.slice(i, i + batchSize);
        await Promise.all(chunk.map((id) => this.napLazyBuffer(id, undefined, ids)));
      }
    }
    return ids;
  }

  public async phatDuAn(duAn: DuAnThanhAm, startOffsetSec = 0): Promise<number> {
    const ctx = await this.khoiTao();
    this.dungPhat();
    const targetBus = this.preMasterBus || this.masterGain;
    if (!targetBus) return 0;

    await this.napTatCaBufferDuAn(duAn);
    const baseTime = ctx.currentTime + 0.03;
    this.lenLichSuKien(ctx, duAn, startOffsetSec, baseTime, targetBus, false);
    return baseTime;
  }

  // Thu âm từ Micro / Soundcard bằng AudioWorkletNode (fallback ScriptProcessorNode nếu trình duyệt cũ)
  public async batDauThuAm(): Promise<void> {
    const ctx = await this.khoiTao();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.mediaRecorderStream = stream;
    this.recordedChunksL = [];
    this.recordedChunksR = [];

    const source = ctx.createMediaStreamSource(stream);
    const muteMonitor = ctx.createGain();
    muteMonitor.gain.value = 0; // Tránh hú (feedback) khi thu micro ngoài
    this.mediaSourceNode = source;
    this.mediaMuteMonitor = muteMonitor;

    if (ctx.audioWorklet) {
      try {
        await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklets/recorder-processor.js`);
        const workletNode = new AudioWorkletNode(ctx, 'thanh-am-recorder-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 2,
        });
        workletNode.port.onmessage = (ev: MessageEvent<{ type: string; l?: Float32Array; r?: Float32Array }>) => {
          if (ev.data?.type === 'chunk' && ev.data.l && ev.data.r) {
            this.recordedChunksL.push(ev.data.l);
            this.recordedChunksR.push(ev.data.r);
          }
        };
        this.mediaWorkletNode = workletNode;
        source.connect(workletNode);
        workletNode.connect(muteMonitor);
        muteMonitor.connect(ctx.destination);
        return;
      } catch {
        // Fallback sang ScriptProcessorNode bên dưới nếu AudioWorklet không nạp được
      }
    }

    const proc = ctx.createScriptProcessor(4096, 2, 2);
    this.mediaProcessor = proc;
    proc.onaudioprocess = (ev) => {
      const inL = ev.inputBuffer.getChannelData(0);
      const inR = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : inL;
      this.recordedChunksL.push(new Float32Array(inL));
      this.recordedChunksR.push(new Float32Array(inR));
    };
    source.connect(proc);
    proc.connect(muteMonitor);
    muteMonitor.connect(ctx.destination);
  }

  public async dungThuAm(): Promise<{ buffer: AudioBuffer; wavBlob: Blob; peaks: number[] } | null> {
    if (!this.ctx || !this.mediaRecorderStream) return null;

    if (this.mediaWorkletNode) {
      const node = this.mediaWorkletNode;
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(resolve, 120);
        const prevHandler = node.port.onmessage;
        node.port.onmessage = (ev: MessageEvent<{ type: string; l?: Float32Array; r?: Float32Array }>) => {
          if (prevHandler) prevHandler.call(node.port, ev);
          if (ev.data?.type === 'stopped') {
            window.clearTimeout(timeout);
            resolve();
          }
        };
        node.port.postMessage({ type: 'stop' });
      });
      node.disconnect();
      this.mediaWorkletNode = null;
    }

    this.mediaRecorderStream.getTracks().forEach((t) => t.stop());
    this.mediaRecorderStream = null;
    if (this.mediaProcessor) {
      this.mediaProcessor.disconnect();
      this.mediaProcessor = null;
    }
    if (this.mediaSourceNode) {
      this.mediaSourceNode.disconnect();
      this.mediaSourceNode = null;
    }
    if (this.mediaMuteMonitor) {
      this.mediaMuteMonitor.disconnect();
      this.mediaMuteMonitor = null;
    }

    const totalLen = this.recordedChunksL.reduce((acc, c) => acc + c.length, 0);
    if (totalLen === 0) return null;

    const buf = new AudioBuffer({
      numberOfChannels: 2,
      length: totalLen,
      sampleRate: this.ctx.sampleRate,
    });
    const outL = buf.getChannelData(0);
    const outR = buf.getChannelData(1);
    let offset = 0;
    for (let i = 0; i < this.recordedChunksL.length; i++) {
      outL.set(this.recordedChunksL[i], offset);
      outR.set(this.recordedChunksR[i], offset);
      offset += this.recordedChunksL[i].length;
    }

    return {
      buffer: buf,
      wavBlob: maHoaWav24Bit(buf),
      peaks: tinhBienDoSong(buf, 160),
    };
  }

  // Render OfflineAudioContext & Chuẩn hóa -14 LUFS chuẩn ITU-R BS.1770-4 bằng Web Worker đa nhân PC
  public async ketXuatMasterWav(duAn: DuAnThanhAm): Promise<{
    wavBlob: Blob;
    lufsTruoc: number;
    lufsSau: number;
    truePeakDb: number;
    peaksJson: {
      ten_du_an: string;
      sample_rate: number;
      do_dai_giay: number;
      chuan_am_luong_lufs: number;
      true_peak_db: number;
      fps_bieu_do: number;
      waveform_peaks: number[];
    };
  }> {
    await this.napTatCaBufferDuAn(duAn);
    const sampleRate = 48000;
    const totalSamples = Math.max(sampleRate, Math.floor(duAn.do_dai_giay * sampleRate));
    const offline = new OfflineAudioContext(2, totalSamples, sampleRate);
    const masterGain = offline.createGain();
    masterGain.gain.value = 0.95;
    masterGain.connect(offline.destination);

    this.lenLichSuKien(offline, duAn, 0, 0, masterGain, true);
    const rendered = await offline.startRendering();

    const fps = 30;
    const totalPoints = Math.max(60, Math.floor(duAn.do_dai_giay * fps));
    const targetLufs = -14.0;

    const applyLimiter = this.limiterBat;
    try {
      const workerResult = await audioWorkerPool.chuanHoaMasterVaWavAsync(
        rendered,
        targetLufs,
        totalPoints,
        applyLimiter
      );
      return {
        wavBlob: workerResult.wavBlob,
        lufsTruoc: workerResult.lufsTruoc,
        lufsSau: workerResult.lufsSau,
        truePeakDb: workerResult.truePeakDb,
        peaksJson: {
          ten_du_an: duAn.ten_du_an,
          sample_rate: sampleRate,
          do_dai_giay: duAn.do_dai_giay,
          chuan_am_luong_lufs: workerResult.lufsSau,
          true_peak_db: workerResult.truePeakDb,
          fps_bieu_do: fps,
          waveform_peaks: workerResult.peaks,
        },
      };
    } catch {
      // Fallback đồng bộ nếu Web Worker bị chặn
    }

    const chL = rendered.getChannelData(0);
    const chR = rendered.getChannelData(1);
    const lufsTruoc = Number(doIntegratedLufsBS1770(chL, chR, sampleRate).toFixed(1));

    const gainDb = Math.max(-18, Math.min(24, targetLufs - lufsTruoc));
    const normGain = lufsTruoc <= -65 ? 1 : Math.pow(10, gainDb / 20);
    const ceiling = 0.89125; // -1.0 dBTP
    const invCeilingHeadroom = 1 / (1 - ceiling + 1e-6);

    for (let i = 0; i < rendered.length; i++) {
      let sL = chL[i] * normGain;
      let sR = chR[i] * normGain;
      if (applyLimiter) {
        const absL = Math.abs(sL);
        if (absL > ceiling) sL = Math.sign(sL) * (ceiling + (1 - ceiling) * Math.tanh((absL - ceiling) * invCeilingHeadroom));
        const absR = Math.abs(sR);
        if (absR > ceiling) sR = Math.sign(sR) * (ceiling + (1 - ceiling) * Math.tanh((absR - ceiling) * invCeilingHeadroom));
      } else {
        sL = Math.max(-1, Math.min(1, sL));
        sR = Math.max(-1, Math.min(1, sR));
      }
      chL[i] = sL;
      chR[i] = sR;
    }

    let truePeakLin = doTruePeakLinear(chL, chR);
    if (applyLimiter && truePeakLin > ceiling) {
      const trim = ceiling / truePeakLin;
      for (let i = 0; i < rendered.length; i++) {
        chL[i] *= trim;
        chR[i] *= trim;
      }
      truePeakLin = doTruePeakLinear(chL, chR);
    }

    const lufsSau = Number(doIntegratedLufsBS1770(chL, chR, sampleRate).toFixed(1));
    const truePeakDb = Number(linearToDb(truePeakLin).toFixed(2));
    const peaks = tinhBienDoSong(rendered, totalPoints);

    return {
      wavBlob: maHoaWav24Bit(rendered),
      lufsTruoc,
      lufsSau,
      truePeakDb,
      peaksJson: {
        ten_du_an: duAn.ten_du_an,
        sample_rate: sampleRate,
        do_dai_giay: duAn.do_dai_giay,
        chuan_am_luong_lufs: lufsSau,
        true_peak_db: truePeakDb,
        fps_bieu_do: fps,
        waveform_peaks: peaks,
      },
    };
  }

  public async ketXuatStemsZip(duAn: DuAnThanhAm): Promise<{ zipBlob: Blob; soRanh: number }> {
    await this.napTatCaBufferDuAn(duAn);
    const sampleRate = 48000;
    const totalSamples = Math.max(sampleRate, Math.floor(duAn.do_dai_giay * sampleRate));

    const activeTracks = duAn.danh_sach_ranh.filter(
      (r) => r.loai_ranh === 'linh_hoat' && !r.tat_tieng && r.danh_sach_su_kien.length > 0
    );

    // Render OfflineAudioContext + mã hóa 24-bit WAV song song trên Worker Pool đa nhân PC
    const encodeJobs = activeTracks.map(async (ranh, i) => {
      const stemProject: DuAnThanhAm = {
        ...duAn,
        danh_sach_ranh: duAn.danh_sach_ranh.map((r) => ({
          ...r,
          tat_tieng: r.id !== ranh.id && r.id !== ranh.ranh_nhom_id,
          doc_tau: false,
        })),
        luoi_go_nhip: [],
      };
      const offline = new OfflineAudioContext(2, totalSamples, sampleRate);
      const mg = offline.createGain();
      mg.gain.value = 0.95;
      mg.connect(offline.destination);
      this.lenLichSuKien(offline, stemProject, 0, 0, mg, true);
      const rendered = await offline.startRendering();
      let wavBlob: Blob;
      try {
        wavBlob = await audioWorkerPool.maHoaWav24BitAsync(rendered);
      } catch {
        wavBlob = maHoaWav24Bit(rendered);
      }
      const safeTrackName =
        ranh.ten_ranh
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || `ranh_${i + 1}`;
      return {
        path: `stems/${String(i + 1).padStart(2, '0')}_${safeTrackName}.wav`,
        data: new Uint8Array(await wavBlob.arrayBuffer()),
      } satisfies ZipEntryInput;
    });

    const entries = await Promise.all(encodeJobs);
    return {
      zipBlob: taoFileZip(entries),
      soRanh: entries.length,
    };
  }

  public async dongBangRanhWav(
    duAn: DuAnThanhAm,
    ranhId: string
  ): Promise<{ buffer: AudioBuffer; wavBlob: Blob; peaks: number[]; thoiLuongGiay: number }> {
    await this.napTatCaBufferDuAn(duAn);
    const ranh = duAn.danh_sach_ranh.find((r) => r.id === ranhId);
    if (!ranh) throw new Error('Không tìm thấy rãnh cần đóng băng.');

    const maxClipEnd = ranh.danh_sach_su_kien.reduce((m, sk) => {
      const rate = Math.max(0.5, sk.toc_do_thoi_gian || 1);
      return Math.max(m, sk.moc_thoi_gian + sk.thoi_luong / rate);
    }, 2);
    const thoiLuongGiay = Number(Math.max(2, Math.min(duAn.do_dai_giay, maxClipEnd + 0.5)).toFixed(2));
    const sampleRate = 48000;
    const totalSamples = Math.max(sampleRate, Math.floor(thoiLuongGiay * sampleRate));

    const frozenProject: DuAnThanhAm = {
      ...duAn,
      do_dai_giay: thoiLuongGiay,
      danh_sach_ranh: duAn.danh_sach_ranh.map((r) => ({
        ...r,
        tat_tieng: r.id !== ranhId && r.id !== ranh.ranh_nhom_id,
        doc_tau: false,
      })),
      luoi_go_nhip: [],
    };

    const offline = new OfflineAudioContext(2, totalSamples, sampleRate);
    const mg = offline.createGain();
    mg.gain.value = 1.0;
    mg.connect(offline.destination);
    this.lenLichSuKien(offline, frozenProject, 0, 0, mg, true);
    const rendered = await offline.startRendering();

    let wavBlob: Blob;
    let peaks: number[];
    try {
      [wavBlob, peaks] = await Promise.all([
        audioWorkerPool.maHoaWav24BitAsync(rendered),
        audioWorkerPool.tinhBienDoSongAsync(rendered, 180),
      ]);
    } catch {
      wavBlob = maHoaWav24Bit(rendered);
      peaks = tinhBienDoSong(rendered, 180);
    }

    return {
      buffer: rendered,
      wavBlob,
      peaks,
      thoiLuongGiay,
    };
  }
}

export const audioEngine = new ThanhAmAudioEngine();
