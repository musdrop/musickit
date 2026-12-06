/**
 * 播放控制器（规格 §10.5）。
 *
 * 硬性要求：播放指针必须从**音频播放时钟**读取，不能用 setInterval 累加时间。
 * 累加时间在长时间播放后会漂移，导致视听不同步。
 *
 * 实现：用 <audio> 元素的 currentTime 作为唯一时间源，
 * requestAnimationFrame 只负责把它的值搬到界面上。
 */

export interface TransportState {
  readonly playing: boolean;
  readonly currentTime: number;
  readonly duration: number;
  readonly loop: boolean;
  readonly loopStart: number;
  readonly loopEnd: number;
}

export class Transport {
  private audio: HTMLAudioElement | null = null;
  private rafHandle: number | null = null;
  private listeners = new Set<(state: TransportState) => void>();
  private loopEnabled = false;
  private loopStart = 0;
  private loopEnd = 0;

  /** 绑定音频元素。切换 revision 时重新绑定。 */
  attach(audio: HTMLAudioElement): void {
    this.detach();
    this.audio = audio;
    audio.addEventListener('ended', this.handleEnded);
    audio.addEventListener('pause', this.emit);
    audio.addEventListener('play', this.emit);
    this.startTicking();
    this.emit();
  }

  detach(): void {
    if (this.audio) {
      this.audio.removeEventListener('ended', this.handleEnded);
      this.audio.removeEventListener('pause', this.emit);
      this.audio.removeEventListener('play', this.emit);
      this.audio.pause();
      this.audio = null;
    }
    this.stopTicking();
  }

  private handleEnded = (): void => {
    if (this.loopEnabled && this.audio) {
      this.audio.currentTime = this.loopStart;
      void this.audio.play();
      return;
    }
    this.emit();
  };

  private startTicking(): void {
    const tick = () => {
      this.emit();
      this.rafHandle = requestAnimationFrame(tick);
    };
    this.stopTicking();
    this.rafHandle = requestAnimationFrame(tick);
  }

  private stopTicking(): void {
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
  }

  private emit = (): void => {
    const state = this.getState();
    for (const listener of this.listeners) listener(state);
  };

  getState(): TransportState {
    return {
      playing: this.audio ? !this.audio.paused && !this.audio.ended : false,
      currentTime: this.audio?.currentTime ?? 0,
      duration: Number.isFinite(this.audio?.duration) ? this.audio!.duration : 0,
      loop: this.loopEnabled,
      loopStart: this.loopStart,
      loopEnd: this.loopEnd,
    };
  }

  subscribe(listener: (state: TransportState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  async play(): Promise<void> {
    if (!this.audio) return;
    await this.audio.play();
    this.emit();
  }

  pause(): void {
    this.audio?.pause();
    this.emit();
  }

  stop(): void {
    if (!this.audio) return;
    this.audio.pause();
    this.audio.currentTime = 0;
    this.emit();
  }

  seek(seconds: number): void {
    if (!this.audio) return;
    const max = Number.isFinite(this.audio.duration) ? this.audio.duration : seconds;
    this.audio.currentTime = Math.max(0, Math.min(seconds, max));
    this.emit();
  }

  setLoop(startSeconds: number, endSeconds: number): void {
    this.loopEnabled = endSeconds > startSeconds;
    this.loopStart = startSeconds;
    this.loopEnd = endSeconds;
    this.emit();
  }

  clearLoop(): void {
    this.loopEnabled = false;
    this.emit();
  }

  dispose(): void {
    this.detach();
    this.listeners.clear();
  }
}
