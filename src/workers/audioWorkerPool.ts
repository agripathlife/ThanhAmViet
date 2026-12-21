// Thanh Âm Việt — PC Multi-Core Web Worker Pool
// Tự động phân bổ tác vụ DSP/PCM nặng sang nhiều nhân CPU thực tế trên máy tính

export interface PCHardwareInfo {
  cpuCores: number;
  deviceMemoryGB: number | null;
  workerCount: number;
  activeTasks: number;
  completedTasks: number;
  laMayTinhManh: boolean;
}

interface QueuedTask {
  payload: Record<string, unknown>;
  transfer: Transferable[];
  resolve: (data: unknown) => void;
  reject: (err: unknown) => void;
}

interface WorkerSlot {
  worker: Worker;
  busy: boolean;
}

class AudioWorkerPoolService {
  private slots: WorkerSlot[] = [];
  private queue: QueuedTask[] = [];
  private nextId = 1;
  private pending = new Map<number, { resolve: (d: unknown) => void; reject: (e: unknown) => void }>();
  private completedTasks = 0;
  private maxPoolSize = 4;
  private initialized = false;

  public layThongTinPhanCung(): { cpuCores: number; deviceMemoryGB: number | null; laMayTinhManh: boolean } {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : null;
    const cpuCores = Math.max(2, nav?.hardwareConcurrency || 4);
    const deviceMemoryGB = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null;
    const isDesktopViewport = typeof window === 'undefined' || window.innerWidth >= 1024;
    const laMayTinhManh = isDesktopViewport && cpuCores >= 4 && (deviceMemoryGB === null || deviceMemoryGB >= 4);
    return { cpuCores, deviceMemoryGB, laMayTinhManh };
  }

  public datGioiHanWorker(soWorker: number) {
    const clamped = Math.max(1, Math.min(8, Math.round(soWorker)));
    this.maxPoolSize = clamped;
    // Thu gọn nếu vượt quá giới hạn mới khi đang rảnh
    if (this.initialized && this.slots.length > clamped) {
      for (let i = this.slots.length - 1; i >= clamped; i--) {
        if (!this.slots[i].busy) {
          this.slots[i].worker.terminate();
          this.slots.splice(i, 1);
        }
      }
    }
  }

  private ensureWorkers() {
    if (typeof Worker === 'undefined') return;
    if (!this.initialized) {
      const { cpuCores } = this.layThongTinPhanCung();
      if (this.maxPoolSize === 4) {
        this.maxPoolSize = Math.min(8, Math.max(2, cpuCores - 1));
      }
      this.initialized = true;
    }

    while (this.slots.length < this.maxPoolSize) {
      try {
        const w = new Worker(new URL('./pcmWorker.ts', import.meta.url), { type: 'module' });
        const slot: WorkerSlot = { worker: w, busy: false };
        w.onmessage = (ev: MessageEvent<{ id: number; ok: boolean; error?: string }>) => {
          slot.busy = false;
          this.completedTasks++;
          const cb = this.pending.get(ev.data.id);
          if (cb) {
            this.pending.delete(ev.data.id);
            if (ev.data.ok) cb.resolve(ev.data);
            else cb.reject(new Error(ev.data.error || 'Worker thất bại'));
          }
          this.flushQueue();
        };
        w.onerror = (err) => {
          slot.busy = false;
          // Reject any pending tasks assigned? Keep pool resilient
          this.flushQueue();
          console.warn('PCM Worker error:', err.message);
        };
        this.slots.push(slot);
      } catch {
        break;
      }
    }
  }

  private flushQueue() {
    if (this.queue.length === 0) return;
    const idleSlot = this.slots.find((s) => !s.busy);
    if (!idleSlot) return;

    const next = this.queue.shift();
    if (!next) return;

    const id = this.nextId++;
    idleSlot.busy = true;
    this.pending.set(id, { resolve: next.resolve, reject: next.reject });
    idleSlot.worker.postMessage({ ...next.payload, id }, next.transfer);
  }

  private runTask<T>(payload: Record<string, unknown>, transfer: Transferable[]): Promise<T> {
    this.ensureWorkers();
    if (this.slots.length === 0) {
      return Promise.reject(new Error('Trình duyệt không hỗ trợ Web Worker'));
    }
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        payload,
        transfer,
        resolve: (d) => resolve(d as T),
        reject,
      });
      this.flushQueue();
    });
  }

  public layTrangThai(): PCHardwareInfo {
    const hw = this.layThongTinPhanCung();
    const activeTasks = this.slots.filter((s) => s.busy).length + this.queue.length;
    return {
      cpuCores: hw.cpuCores,
      deviceMemoryGB: hw.deviceMemoryGB,
      workerCount: this.slots.length || this.maxPoolSize,
      activeTasks,
      completedTasks: this.completedTasks,
      laMayTinhManh: hw.laMayTinhManh,
    };
  }

  public async maHoaWav24BitAsync(buffer: AudioBuffer): Promise<Blob> {
    const channels: ArrayBuffer[] = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const copy = new Float32Array(buffer.getChannelData(c));
      channels.push(copy.buffer);
    }
    const res = await this.runTask<{ wavBuffer: ArrayBuffer }>(
      {
        type: 'encode_wav',
        sampleRate: buffer.sampleRate,
        channels,
        numFrames: buffer.length,
      },
      channels
    );
    return new Blob([res.wavBuffer], { type: 'audio/wav' });
  }

  public async chuanHoaMasterVaWavAsync(
    rendered: AudioBuffer,
    targetLufs: number,
    totalPeakPoints: number,
    applyLimiter = true
  ): Promise<{ wavBlob: Blob; lufsTruoc: number; lufsSau: number; truePeakDb: number; peaks: number[] }> {
    const chL = new Float32Array(rendered.getChannelData(0)).buffer;
    const chR = new Float32Array(
      rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : rendered.getChannelData(0)
    ).buffer;

    const res = await this.runTask<{
      wavBuffer: ArrayBuffer;
      lufsTruoc: number;
      lufsSau: number;
      truePeakDb?: number;
      peaks: number[];
    }>(
      {
        type: 'master_normalize_wav',
        sampleRate: rendered.sampleRate,
        chLBuffer: chL,
        chRBuffer: chR,
        numFrames: rendered.length,
        targetLufs,
        totalPeakPoints,
        applyLimiter,
      },
      [chL, chR]
    );

    return {
      wavBlob: new Blob([res.wavBuffer], { type: 'audio/wav' }),
      lufsTruoc: res.lufsTruoc,
      lufsSau: res.lufsSau,
      truePeakDb: res.truePeakDb ?? -1.0,
      peaks: res.peaks,
    };
  }

  public async tinhBienDoSongAsync(buffer: AudioBuffer, soDiem = 160): Promise<number[]> {
    const copy = new Float32Array(buffer.getChannelData(0)).buffer;
    const res = await this.runTask<{ peaks: number[] }>(
      {
        type: 'extract_peaks',
        channelBuffer: copy,
        soDiem,
      },
      [copy]
    );
    return res.peaks;
  }
}

export const audioWorkerPool = new AudioWorkerPoolService();
