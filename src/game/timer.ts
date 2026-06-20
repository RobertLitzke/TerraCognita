/** A simple count-up stopwatch for total game time. */
export class Timer {
  private startMs = 0;
  private accumulatedMs = 0;
  private running = false;

  start(): void {
    if (!this.running) {
      this.startMs = performance.now();
      this.running = true;
    }
  }

  stop(): void {
    if (this.running) {
      this.accumulatedMs += performance.now() - this.startMs;
      this.running = false;
    }
  }

  reset(): void {
    this.startMs = 0;
    this.accumulatedMs = 0;
    this.running = false;
  }

  get elapsedMs(): number {
    return this.accumulatedMs + (this.running ? performance.now() - this.startMs : 0);
  }
}

/** Formats milliseconds as m:ss (or h:mm:ss past an hour). */
export function formatClock(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
  }
  return `${minutes}:${ss}`;
}
