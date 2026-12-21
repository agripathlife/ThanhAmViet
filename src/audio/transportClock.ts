// Thanh Âm Việt — Transport Clock Pub/Sub siêu nhẹ (60–120 FPS không gây re-render React)
// Cập nhật trực tiếp vị trí kim phát (Playhead) & đồng hồ Timecode qua DOM Refs

type Listener = (sec: number) => void;

class TransportClockService {
  private currentSec = 0;
  private listeners = new Set<Listener>();

  public capNhat(sec: number) {
    this.currentSec = sec;
    this.listeners.forEach((cb) => cb(sec));
  }

  public layViTri(): number {
    return this.currentSec;
  }

  public dangKy(cb: Listener): () => void {
    this.listeners.add(cb);
    cb(this.currentSec);
    return () => {
      this.listeners.delete(cb);
    };
  }
}

export const transportClock = new TransportClockService();
