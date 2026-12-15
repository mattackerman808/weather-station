import type { Live } from './types';

const POINTS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
const SHORT = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const point = (deg: number) => Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
export const compass = (deg: number) => SHORT[point(deg)]!;
/** The eight main points read better in a sentence. */
const compassWord = (deg: number) => POINTS[(Math.round((((deg % 360) + 360) % 360) / 45) % 8) * 2]!;

/** Beaufort's names, by mph. */
function windName(mph: number): string {
  const names: Array<[number, string]> = [[1, 'Calm'], [4, 'Light air'], [8, 'Light breeze'], [13, 'Gentle breeze'], [19, 'Moderate breeze'], [25, 'Fresh breeze'], [32, 'Strong breeze'], [39, 'Near gale'], [47, 'Gale'], [55, 'Strong gale'], [64, 'Storm']];
  return names.find(([below]) => mph < below)?.[1] ?? 'Hurricane-force wind';
}

export const deg = (f: number) => `${Math.round(f)}°`;
export const inches = (v: number) => v.toFixed(2);
export function clock(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
}
function ago(ts: number, now: number): string {
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? `at ${clock(ts)}` : days === 1 ? 'yesterday' : days < 60 ? `${days} days ago` : `on ${new Date(ts).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`;
}

export function headline(w: Live): string {
  const wind = w.avg10 ? (w.avg10.mph < 1 || w.avg10.dir === null ? windName(w.avg10.mph) : `${windName(w.avg10.mph)} from the ${compassWord(w.avg10.dir)}`) : null;
  const t = w.tempTrend;
  const trend = t === null ? '' : t > 0.8 ? ' and warming' : t < -0.8 ? ' and cooling' : ' and steady';
  const temp = w.tempF === null ? null : `${deg(w.tempF)}${trend}`;
  const raining = (w.rainRate ?? 0) > 0 ? ((w.rainRate ?? 0) >= 0.3 ? 'Raining hard.' : (w.rainRate ?? 0) < 0.1 ? 'Raining lightly.' : 'Raining.') : null;
  return [raining, [wind, temp].filter(Boolean).join(', ') + '.'].filter((s) => s && s !== '.').join(' ');
}

export function tempNote(w: Live): string {
  const { hi, lo } = w.today;
  return hi && lo ? `High ${deg(hi.v)} at ${clock(hi.ts)}, low ${deg(lo.v)} at ${clock(lo.ts)}` : '';
}
export function rainNote(w: Live): string {
  if ((w.rainRate ?? 0) > 0) return `Falling at ${inches(w.rainRate!)} in an hour, ${inches(w.rain.hour)} in the last hour`;
  if (w.rain.lastAt) return `Last rain ${ago(w.rain.lastAt, w.now)}`;
  return w.historyFrom ? `None since this record began on ${new Date(w.historyFrom).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}` : '';
}
export function pressureNote(trend: number | null): string {
  if (trend === null) return '';
  const a = Math.abs(trend);
  return a < 0.02 ? 'Steady over three hours' : `${trend > 0 ? 'Rising' : 'Falling'}${a > 0.06 ? ' quickly' : ''}, ${a.toFixed(2)} in three hours`;
}
export function silence(heardAt: number | null, now: number): string {
  if (!heardAt) return 'No readings yet from the station on the roof.';
  const m = Math.round((now - heardAt) / 60_000);
  return `Nothing from the station on the roof since ${clock(heardAt)}${m >= 1 ? `, ${m < 90 ? `${m} minute${m === 1 ? '' : 's'}` : `${Math.round(m / 60)} hours`} ago` : ''}.`;
}
