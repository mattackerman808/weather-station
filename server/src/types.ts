/** Wire types, shared with the web app (type-only). Units are the station's:
 *  °F, mph, inches, inHg, and degrees the wind comes from. Times are ms. */
export type Sun = { rise: number; set: number } | null;
/** [ts, mph, direction] */
export type WindSample = [number, number, number];
export type Extreme = { v: number; ts: number };

export type Live = {
  buildId: string;
  source: 'station' | 'mock';
  siteName: string;
  now: number;
  sun: Sun;
  /** Packets are arriving. */
  online: boolean;
  heardAt: number | null;
  wind: { ts: number; mph: number; dir: number } | null;
  avg10: { mph: number; dir: number | null } | null;
  gust10: { mph: number; dir: number; ts: number } | null;
  tempF: number | null;
  feelsF: number | null;
  dewF: number | null;
  humidity: number | null;
  /** °F per hour over the last hour. */
  tempTrend: number | null;
  rainRate: number | null;
  rain: { hour: number; today: number; month: number; year: number; lastAt: number | null };
  today: { hi: Extreme | null; lo: Extreme | null; gust: (Extreme & { dir: number }) | null };
  /** From the console, by way of Davis's cloud: the roof unit has neither. */
  pressure: { inHg: number; trend3h: number | null; ts: number } | null;
  indoor: { tempF: number; humidity: number; ts: number } | null;
  radio: { received: number; missed: number; batteryLow: boolean } | null;
  /** When this app's own record starts. */
  historyFrom: number | null;
};

export type WsMessage = { type: 'snapshot'; data: Live; trail: WindSample[] } | { type: 'live'; data: Live; sample: WindSample | null };

export type Span = 'hour' | 'day' | 'week' | 'month' | 'year' | 'all';
export type HistoryPoint = {
  t: number;
  wind: number | null;
  gust: number | null;
  dir: number | null;
  temp: number | null;
  lo: number | null;
  hi: number | null;
  dew: number | null;
  hum: number | null;
  rain: number;
  press: number | null;
};
export type History = { span: Span; from: number; to: number; step: number; points: HistoryPoint[] };
