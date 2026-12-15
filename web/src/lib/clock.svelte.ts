/** The time by the house's GPS clock, whatever this device thinks it is. The
 *  server reads that clock over NTP; we read the server the same way, keeping
 *  the quickest of a few round trips, since half of one is all we can't know. */
class Clock {
  /** Milliseconds, on the second. Null until it's been read. */
  now = $state<number | null>(null);
  /** No further than this from true, in ms. */
  within = $state(0);
  /** What the NTP server is locked to, when it says: "GPS". */
  ref = $state('');
  private ahead = 0; // true time minus performance.now()
  private gap = 0; // performance.now() minus Date.now(), to notice a sleep

  start(): () => void {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = () => {
      clearTimeout(timer);
      if (stopped || !this.within) return;
      const t = performance.now() + this.ahead;
      this.now = Math.floor(t / 1000) * 1000;
      timer = setTimeout(tick, 1001 - (t % 1000));
    };
    const read = async () => {
      if (await this.read()) tick();
    };
    const wake = () => document.visibilityState === 'visible' && void read();
    void read();
    const again = setInterval(() => {
      // performance.now() can stop while the machine sleeps.
      const slept = Math.abs(performance.now() - Date.now() - this.gap) > 250;
      if (slept || !this.within || Date.now() % 600_000 < 10_000) void read();
    }, 10_000);
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(again);
      document.removeEventListener('visibilitychange', wake);
    };
  }

  private async read(): Promise<boolean> {
    let best: { trip: number; ahead: number; within: number; ref: string } | null = null;
    for (let i = 0; i < 6; i++) {
      try {
        const sent = performance.now();
        const res = await fetch('/api/time', { cache: 'no-store' });
        const trip = performance.now() - sent;
        if (!res.ok) break;
        const s = (await res.json()) as { t: number; within: number; ref: string };
        if (!best || trip < best.trip) best = { trip, ahead: s.t - (sent + trip / 2), within: s.within + trip / 2, ref: s.ref };
      } catch {
        break;
      }
    }
    if (!best) {
      // The GPS clock or the server is away: say nothing sooner than guess.
      this.within = 0;
      this.now = null;
      return false;
    }
    this.ahead = best.ahead;
    this.gap = performance.now() - Date.now();
    this.ref = best.ref;
    this.within = Math.max(1, Math.ceil(best.within));
    return true;
  }
}

export const clock = new Clock();
