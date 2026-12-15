<script lang="ts">
  import { compass } from '$lib/words';
  import type { HistoryPoint, Live, WindSample } from '$lib/types';

  /** The last ten minutes of wind as one pen line on polar paper: the angle is
   *  where the wind came from, the distance from the center its speed. A
   *  steady wind draws a tight knot, a gusty one a burst, a shift an arc.
   *  Behind it, a dot for each five minutes of the past day's gusts, so a calm
   *  evening still shows where the day's wind came from. */
  let { now, trail, day = [], silent = false }: { now: Live; trail: WindSample[]; day?: HistoryPoint[]; silent?: boolean } = $props();

  const C = 300;
  const R = 246;
  const SCALES = [6, 12, 18, 24, 30, 36, 45, 60, 90, 150];
  const gusts = $derived(day.filter((p) => p.dir !== null && (p.gust ?? 0) >= 1));
  const top = $derived(SCALES.find((s) => s >= Math.max(0, ...trail.map((s) => s[1]), ...gusts.map((p) => p.gust!))) ?? 150);
  const rings = $derived([1, 2, 3].map((i) => ({ r: (R * i) / 3, v: (top * i) / 3 })));

  const at = (mph: number, dir: number): [number, number] => {
    const a = (dir * Math.PI) / 180;
    const r = (mph / top) * R;
    return [C + r * Math.sin(a), C - r * Math.cos(a)];
  };
  /** Older ink is fainter: ten pieces, each joined to the next. */
  const pieces = $derived.by(() => {
    const end = trail.at(-1)?.[0] ?? 0;
    const out: Array<{ d: string; o: number }> = [];
    for (let i = 9; i >= 0; i--) {
      const pts = trail.filter((s, j) => {
        const age = (end - s[0]) / 60_000;
        const next = trail[j + 1];
        return (age >= i && age < i + 1) || (next && age >= i + 1 && (end - next[0]) / 60_000 < i + 1);
      });
      if (pts.length > 1) out.push({ d: 'M' + pts.map((s) => at(s[1], s[2]).map((n) => n.toFixed(1)).join(' ')).join('L'), o: 0.95 - i * 0.085 });
    }
    return out;
  });

  const cur = $derived(now.wind ?? null);
  const pen = $derived(cur ? at(cur.mph, cur.dir) : [C, C]);
  // Turn the short way round, so 350° to 10° doesn't sweep the whole dial.
  let turned = 0;
  const turn = $derived.by(() => {
    if (cur) turned += ((((cur.dir - turned) % 360) + 540) % 360) - 180;
    return turned;
  });
  const CARDINALS = [['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const;
</script>

<figure class:silent>
  <div class="read" aria-live="off">
    <p class="speed"><span class="fig">{cur ? cur.mph : '–'}</span> mph</p>
    <p class="from">{cur ? (cur.mph > 0 ? `from ${compass(cur.dir)}` : `vane at ${compass(cur.dir)}`) : 'no reading'}</p>
  </div>
  <div class="read gust">
    <p class="speed small"><span class="fig">{now.gust10 ? Math.round(now.gust10.mph) : '–'}</span> mph</p>
    <p class="from">top gust</p>
  </div>
  <svg viewBox="0 0 600 600" role="img" aria-label="Wind over the last ten minutes. Now {cur ? `${cur.mph} miles an hour from ${compass(cur.dir)}` : 'unknown'}.">
    <circle cx={C} cy={C} r={R} class="sheet" />
    {#each Array.from({ length: 12 }, (_, i) => i * 30) as a}
      <line x1={C} y1={C} x2={C} y2={C - R} class={a % 90 === 0 ? 'major' : 'minor'} transform="rotate({a} {C} {C})" />
    {/each}
    {#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as i}
      {#if i % 3}<circle cx={C} cy={C} r={(R * i) / 9} class="minor" />{/if}
    {/each}
    {#each rings as g}<circle cx={C} cy={C} r={g.r} class="major" />{/each}
    {#each Array.from({ length: 72 }, (_, i) => i * 5) as a}
      <line x1={C} y1={C - R} x2={C} y2={C - R - (a % 30 === 0 ? 11 : 6)} class="tick" transform="rotate({a} {C} {C})" />
    {/each}
    {#each CARDINALS as [l, a]}
      <text x={C + (R + 30) * Math.sin((a * Math.PI) / 180)} y={C - (R + 30) * Math.cos((a * Math.PI) / 180)} class="card">{l}</text>
    {/each}

    {#each gusts as p}{@const [x, y] = at(p.gust!, p.dir!)}<circle cx={x} cy={y} r="3" class="past" />{/each}
    {#each pieces as p}<path d={p.d} class="pen" style:opacity={p.o} />{/each}

    {#each rings as g, i}
      <text x={C + 5} y={C - g.r + 15} class="scale">{g.v}{i === 2 ? ' mph' : ''}</text>
    {/each}
    {#if cur}
      <g class="vane" style:transform="rotate({turn}deg)"><path d="M{C} {C - R + 20} l-13 -30 q13 7 26 0 z" /></g>
      <circle r="8.5" class="nib" style:transform="translate({pen[0]}px, {pen[1]}px)" />
    {/if}
  </svg>
  <figcaption>The line is the last 10 minutes of wind, the dots the past day's gusts. Farther from the center is faster; the angle is where it came from.</figcaption>
</figure>

<style>
  figure {
    margin: 0;
    position: relative;
  }
  svg {
    display: block;
    width: 100%;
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
  .sheet {
    fill: var(--sheet);
  }
  .major,
  .minor,
  .tick {
    fill: none;
    stroke: var(--rule);
  }
  .minor {
    stroke: var(--rule-2);
  }
  .tick {
    stroke: var(--ink-3);
  }
  .card {
    font-size: 19px;
    font-weight: 600;
    fill: var(--ink);
    text-anchor: middle;
    dominant-baseline: central;
  }
  .scale {
    font-size: 13px;
    font-stretch: 85%;
    fill: var(--ink-3);
    paint-order: stroke;
    stroke: var(--sheet);
    stroke-width: 4px;
  }
  .past {
    fill: var(--wind);
    opacity: 0.26;
  }
  .pen {
    fill: none;
    stroke: var(--wind);
    stroke-width: 1.7;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .vane {
    transform-origin: 300px 300px;
    transition: transform 1.1s cubic-bezier(0.3, 0.9, 0.3, 1);
  }
  .vane path {
    fill: var(--ink);
  }
  .nib {
    fill: var(--wind);
    stroke: var(--sheet);
    stroke-width: 2.5;
    transition: transform 0.9s cubic-bezier(0.3, 0.9, 0.3, 1);
  }
  .silent .pen,
  .silent .nib,
  .silent .vane {
    opacity: 0.3 !important;
  }
  figcaption {
    font-size: 13px;
    color: var(--ink-3);
    max-width: 52ch;
    text-wrap: balance;
    margin: 10px auto 0;
    text-align: center;
  }
  @media (max-width: 600px) {
    svg {
      margin-top: 46px;
    }
  }
</style>
