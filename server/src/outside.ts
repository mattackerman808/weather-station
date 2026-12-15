import type { Live } from './types.js';

const minute = (t: number) => Math.round(t / 60_000) * 60_000;

/** What a stranger on the internet gets. No indoor readings (they say whether
 *  anyone is home), no site name, and sun times to the minute, since exact ones
 *  give away the coordinates. Anything new on `Live` is public unless it's
 *  dealt with here. */
export function outside(live: Live, name: string): Live {
  return {
    ...live,
    siteName: name,
    indoor: null,
    sun: live.sun && { rise: minute(live.sun.rise), set: minute(live.sun.set) },
  };
}
