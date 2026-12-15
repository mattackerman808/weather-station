import type { Live as Snapshot, WindSample, WsMessage } from './types';

const TEN_MINUTES = 600_000;

/** The weather now, over the WebSocket: one message per packet off the roof. */
class LiveWeather {
  now = $state.raw<Snapshot | null>(null);
  trail = $state.raw<WindSample[]>([]);
  connected = $state(false);
  /** Advances once a second, for ages and staleness. */
  clock = $state(Date.now());
  private buildId: string | null = null;
  private ws: WebSocket | null = null;
  private retry = 1000;

  start(): () => void {
    this.connect();
    const t = setInterval(() => (this.clock = Date.now()), 1000);
    const wake = () => {
      if (document.visibilityState === 'visible' && (!this.ws || this.ws.readyState > 1)) this.connect();
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', wake);
      const ws = this.ws;
      this.ws = null;
      ws?.close();
    };
  }

  /** What the page should say about its own freshness. */
  get state(): 'connecting' | 'live' | 'reconnecting' | 'silent' {
    if (!this.now) return 'connecting';
    if (!this.connected) return 'reconnecting';
    const heard = this.now.heardAt;
    return heard === null || this.clock - heard > 30_000 ? 'silent' : 'live';
  }

  private connect(): void {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      this.retry = 1000;
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as WsMessage;
      if (this.buildId && m.data.buildId !== this.buildId) return location.reload();
      this.buildId = m.data.buildId;
      this.now = m.data;
      if (m.type === 'snapshot') this.trail = m.trail;
      else if (m.sample) {
        const from = m.sample[0] - TEN_MINUTES;
        this.trail = [...this.trail.filter((s) => s[0] >= from), m.sample];
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.connected = false;
      setTimeout(() => this.ws === ws && this.connect(), this.retry);
      this.retry = Math.min(this.retry * 2, 30_000);
    };
  }
}

export const live = new LiveWeather();
