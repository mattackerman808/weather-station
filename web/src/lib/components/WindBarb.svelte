<script lang="ts">
  import { barb, knots } from '$lib/barb';
  import { compass } from '$lib/words';
  import type { Live, WindSample } from '$lib/types';

  /** The wind now as one large chart barb. Solid feathers are this reading,
   *  pale ones behind them the top gust of the last ten minutes, and the band
   *  on the compass is how far the direction has swung in that time. */
  let { now, trail, silent = false }: { now: Live; trail: WindSample[]; silent?: boolean } = $props();

  const C = 300;
  const R = 246;
  const GEO = { from: 17, len: 190, gap: 34, size: 84 };

  const cur = $derived(now.wind);
  const calm = $derived(!cur || cur.mph < 1);
  const gust = $derived(now.gust10 && now.gust10.mph >= 1 ? barb(knots(now.gust10.mph), GEO) : null);
  const wind = $derived(cur && !calm ? barb(knots(cur.mph), GEO) : null);

  // Turn the short way round, so 350° to 10° doesn't sweep the whole compass.
  let turned = 0;
  const turn = $derived.by(() => {
    if (cur) turned += ((((cur.dir - turned) % 360) + 540) % 360) - 180;
    return turned;
  });

  /** The swing: every direction it blew from, about the ten-minute mean. */
  const swing = $derived.by(() => {
    const mean = now.avg10?.dir;
    const blew = trail.filter((s) => s[1] >= 2);
    if (mean == null || blew.length < 5) return null;
    const off = blew.map((s) => ((((s[2] - mean) % 360) + 540) % 360) - 180);
    const [a, b] = [mean + Math.min(...off), mean + Math.max(...off)];
    const p = (d: number) => `${(C + R * Math.sin((d * Math.PI) / 180)).toFixed(1)} ${(C - R * Math.cos((d * Math.PI) / 180)).toFixed(1)}`;
    return b - a < 3 ? null : `M${p(a)}A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${p(Math.min(b, a + 359))}`;
  });
  const CARDINALS = [['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const;
</script>

<figure class:silent>
  <div class="read">
    <p class="speed"><span class="fig">{cur ? cur.mph : '–'}</span> mph</p>
    <p class="from">{!cur ? 'no reading' : calm ? `vane at ${compass(cur.dir)}` : `from ${compass(cur.dir)}`}</p>
  </div>
  <div class="read gust">
    <p class="speed small"><span class="fig">{now.gust10 ? Math.round(now.gust10.mph) : '–'}</span> mph</p>
    <p class="from">top gust</p>
  </div>
  <svg viewBox="0 0 600 600" role="img" aria-label="Wind barb. {!cur ? 'No reading' : calm ? 'Calm' : `${cur.mph} miles an hour, ${Math.round(knots(cur.mph))} knots, from ${compass(cur.dir)}`}{now.gust10 ? `, top gust ${Math.round(now.gust10.mph)} miles an hour` : ''}.">
    {#if swing}<path d={swing} class="swing" />{/if}
    {#each Array.from({ length: 72 }, (_, i) => i * 5) as a}
      <line x1={C} y1={C - R - 7} x2={C} y2={C - R + (a % 90 === 0 ? 9 : a % 30 === 0 ? 4 : -1)} class:strong={a % 30 === 0} class="tick" transform="rotate({a} {C} {C})" />
    {/each}
    {#each CARDINALS as [l, a]}
      <text x={C + (R + 30) * Math.sin((a * Math.PI) / 180)} y={C - (R + 30) * Math.cos((a * Math.PI) / 180)} class="card">{l}</text>
    {/each}

    <g transform="translate({C} {C})">
      <g class="staff" style:transform="rotate({turn}deg)">
        {#if gust}<g class="pale"><path d={gust.lines} class="line" /><path d={gust.flags} class="flag" /></g>{/if}
        {#if wind}<path d={wind.lines} class="line" /><path d={wind.flags} class="flag" />{/if}
      </g>
      <circle r="17" class="station" />
      {#if cur && calm}<circle r="36" class="station" />{/if}
    </g>
  </svg>
  <figcaption>A long feather is 10 knots, a short one 5. Pale feathers are the top gust of the last 10 minutes, and the band is how far the wind has swung.</figcaption>
</figure>

<style>
  figure {
    margin: 0;
    position: relative;
  }
  svg {
    display: block;
    width: 76%;
    margin: 0 auto;
    height: auto;
    overflow: visible;
  }
  .read {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 1;
  }
  .gust {
    left: auto;
    right: 0;
    text-align: right;
  }
  .speed {
    font-size: 15px;
    line-height: 1;
    color: var(--ink-2);
  }
  .speed .fig {
    font-size: clamp(52px, 8vw, 84px);
    font-weight: 560;
    font-stretch: 75%;
    letter-spacing: -0.02em;
    color: var(--ink);
  }
  .speed.small .fig {
    font-size: clamp(30px, 4vw, 40px);
  }
  .from {
    font-size: 14px;
    color: var(--ink-2);
    margin-top: 4px;
  }
  .tick {
    stroke: var(--rule);
    stroke-width: 1.5;
  }
  .tick.strong {
    stroke: var(--ink-3);
  }
  .card {
    font-size: 21px;
    font-weight: 600;
    fill: var(--ink);
    text-anchor: middle;
    dominant-baseline: central;
  }
  .swing {
    fill: none;
    stroke: var(--wind);
    stroke-width: 14;
    opacity: 0.3;
  }
  .staff {
    transition: transform 1.1s cubic-bezier(0.3, 0.9, 0.3, 1);
  }
  .line {
    fill: none;
    stroke: var(--wind);
    stroke-width: 9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .flag {
    fill: var(--wind);
    stroke: var(--wind);
    stroke-width: 4;
    stroke-linejoin: round;
  }
  .pale {
    opacity: 0.27;
  }
  .station {
    fill: none;
    stroke: var(--wind);
    stroke-width: 8;
  }
  .silent svg {
    opacity: 0.35;
  }
  figcaption {
    font-size: 13px;
    color: var(--ink-3);
    max-width: 56ch;
    margin: 10px auto 0;
    text-align: center;
    text-wrap: balance;
  }
  @media (max-width: 600px) {
    svg {
      margin-top: 22px;
    }
  }
</style>
