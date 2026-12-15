<script lang="ts">
  import { onMount } from 'svelte';
  import { barb, knots } from '$lib/barb';
  import { scale, type Scale } from '$lib/scale';
  import { clock, compass, deg, inches } from '$lib/words';
  import type { History, HistoryPoint, Span } from '$lib/types';

  /** One sheet of recorder paper: every instrument on its own strip, all on the
   *  same clock, so a front reads straight down the page. */
  const SPANS: Array<{ id: Span; label: string; title: string }> = [
    { id: 'hour', label: 'Hour', title: 'The last hour' },
    { id: 'day', label: 'Day', title: 'The last 24 hours' },
    { id: 'week', label: 'Week', title: 'The last 7 days' },
    { id: 'month', label: 'Month', title: 'The last 30 days' },
    { id: 'year', label: 'Year', title: 'The last 12 months' },
    { id: 'all', label: 'All', title: 'The whole record' },
  ];
  let span = $state<Span>('day');
  let data = $state.raw<History | null>(null);
  let failed = $state(false);
  let w = $state(0);
  let hover = $state<number | null>(null);
  /** The strip under the pointer, which carries the time. */
  let hoverY = $state(0);

  async function load(s: Span) {
    try {
      const r = await fetch(`/api/history?span=${s}`);
      if (!r.ok) throw new Error();
      const body = (await r.json()) as History;
      if (s !== span) return;
      data = body;
      failed = false;
    } catch {
      if (s === span) failed = true;
    }
  }
  $effect(() => {
    void load(span);
    hover = null;
  });
  onMount(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && load(span), 60_000);
    return () => clearInterval(t);
  });

  const GUT = 40;
  const HEAD = 44;
  const FOOT = 28;
  const pts = $derived(data?.points ?? []);
  const X = (t: number) => GUT + ((t - data!.from) / (data!.to - data!.from)) * (w - GUT - 10);
  const mid = (p: HistoryPoint) => X(p.t + data!.step / 2);
  const nums = (...ks: Array<keyof HistoryPoint>) => pts.flatMap((p) => ks.map((k) => p[k])).filter((v): v is number => v !== null);
  /** A point is a day or a week, so temperature is drawn as its range. */
  const coarse = $derived(data?.span === 'year' || data?.span === 'all');
  const title = $derived(
    span === 'all' && data?.span === 'all' && pts.length
      ? `Since ${new Date(data.from + data.step - 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`
      : SPANS.find((s) => s.id === span)!.title,
  );

  type Strip = { id: string; name: string; h: number; s: Scale; label: (v: number) => string; all: string; one: (p: HistoryPoint) => string };
  const max = (k: keyof HistoryPoint) => pts.reduce<HistoryPoint | null>((a, p) => (p[k] !== null && (!a || p[k]! > a[k]!) ? p : a), null);
  const when = (t: number) => {
    const d = new Date(t);
    if (data!.span === 'hour' || data!.span === 'day') return clock(t);
    if (data!.span === 'all') {
      const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6);
      const month = (x: Date) => x.toLocaleDateString('en-US', { month: 'short' });
      return `${month(d)} ${d.getDate()}–${end.getMonth() === d.getMonth() ? '' : `${month(end)} `}${end.getDate()}, ${end.getFullYear()}`;
    }
    const day = d.toLocaleDateString('en-US', coarse ? { month: 'short', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' });
    return coarse ? day : `${day}, ${clock(t)}`;
  };

  const strips = $derived.by((): Strip[] => {
    if (!pts.length) return [];
    const g = max('gust');
    const t = nums('temp', 'lo', 'hi'), h = nums('hum'), p = nums('press');
    const total = pts.reduce((a, x) => a + x.rain, 0);
    const out: Strip[] = [
      { id: 'wind', name: 'Wind, with gusts', h: 120, s: scale(nums('gust', 'wind'), 6, 3, true), label: String, all: g && g.gust ? `Top gust ${g.gust} mph, ${when(g.t)}` : 'No wind', one: (x) => (x.wind === null ? 'No reading' : `${x.wind.toFixed(1)} mph, gust ${x.gust ?? 0}`) },
      { id: 'dir', name: 'Wind barbs', h: 62, s: { min: 0, max: 1, ticks: [] }, label: String, all: 'Average, in knots', one: (x) => (x.dir === null ? 'Calm' : `From ${compass(x.dir)}`) },
      { id: 'temp', name: 'Temperature, with dew point', h: 130, s: scale(nums('temp', 'dew', 'lo', 'hi'), 9, 3), label: (v) => `${v}°`, all: t.length ? `${deg(Math.min(...t))} to ${deg(Math.max(...t))}` : '', one: (x) => (x.temp === null ? 'No reading' : `${coarse ? `${deg(x.lo!)} to ${deg(x.hi!)}` : `${x.temp.toFixed(1)}°`}${x.dew === null ? '' : `, dew point ${deg(x.dew)}`}`) },
      { id: 'rain', name: 'Rain', h: 76, s: scale(nums('rain'), 0.05, 2, true), label: (v) => (v ? String(v) : '0'), all: total ? `${inches(total)} in` : 'None', one: (x) => (x.rain ? `${inches(x.rain)} in` : 'None') },
      { id: 'hum', name: 'Humidity', h: 76, s: { min: 0, max: 100, ticks: [0, 50, 100] }, label: (v) => `${v}%`, all: h.length ? `${Math.round(Math.min(...h))}% to ${Math.round(Math.max(...h))}%` : '', one: (x) => (x.hum === null ? 'No reading' : `${Math.round(x.hum)}%`) },
    ];
    if (p.length) out.push({ id: 'press', name: 'Pressure', h: 76, s: scale(p, 0.2, 2), label: (v) => v.toFixed(2), all: `${Math.min(...p).toFixed(2)} to ${Math.max(...p).toFixed(2)} in`, one: (x) => (x.press === null ? 'No reading' : `${x.press.toFixed(2)} in`) });
    return out;
  });
  const placed = $derived.by(() => {
    let y = 0;
    return strips.map((s) => {
      const top = y + HEAD;
      y = top + s.h;
      return { ...s, top, Y: (v: number) => top + s.h - ((v - s.s.min) / (s.s.max - s.s.min)) * s.h };
    });
  });
  const height = $derived((placed.at(-1)?.top ?? 0) + (placed.at(-1)?.h ?? 0) + FOOT);

  /** Runs without a gap: a silence stays blank rather than being drawn across. */
  function runs(k: keyof HistoryPoint): HistoryPoint[][] {
    const out: HistoryPoint[][] = [];
    for (const p of pts) {
      if (p[k] === null) continue;
      const run = out.at(-1);
      if (run && p.t - run.at(-1)!.t <= data!.step * 2.6) run.push(p);
      else out.push([p]);
    }
    return out;
  }
  /** One barb per slot wide enough to read: the mean speed, from the direction
   *  of the mean wind vector. */
  const barbs = $derived.by(() => {
    if (!data || !pts.length) return [];
    const slots = Math.max(6, Math.floor((w - GUT - 10) / (w < 620 ? 30 : 44)));
    const width = (data.to - data.from) / slots;
    return Array.from({ length: slots }, (_, i) => {
      const from = data!.from + i * width;
      const inside = pts.filter((p) => p.wind !== null && p.t + data!.step / 2 >= from && p.t + data!.step / 2 < from + width);
      if (!inside.length) return null;
      let u = 0, v = 0, sum = 0;
      for (const p of inside) {
        sum += p.wind!;
        if (p.dir === null) continue;
        u += p.wind! * Math.sin((p.dir * Math.PI) / 180);
        v += p.wind! * Math.cos((p.dir * Math.PI) / 180);
      }
      const kt = knots(sum / inside.length);
      return { x: X(from + width / 2), kt, dir: (Math.atan2(u, v) * 180) / Math.PI, ...barb(kt, { from: 2.6, len: 27, gap: 4.6, size: 11 }) };
    }).filter((b) => b !== null);
  });

  type Y = (v: number) => number;
  const n1 = (n: number) => n.toFixed(1);
  const line = (k: keyof HistoryPoint, Y: Y) => runs(k).map((r) => 'M' + r.map((p) => `${n1(mid(p))} ${n1(Y(p[k]!))}`).join('L') + (r.length === 1 ? 'h1' : '')).join('');
  const band = (a: keyof HistoryPoint, b: keyof HistoryPoint, Y: Y) =>
    runs(a).map((r) => 'M' + r.map((p) => `${n1(mid(p))} ${n1(Y(p[a]!))}`).join('L') + 'L' + [...r].reverse().map((p) => `${n1(mid(p))} ${n1(Y(p[b] ?? p[a]!))}`).join('L') + 'Z').join('');

  const ticks = $derived.by(() => {
    if (!data) return [];
    const out: Array<{ t: number; label: string }> = [];
    const d = new Date(data.from);
    const narrow = w < 620;
    if (data.span === 'hour') {
      d.setMinutes(Math.ceil((d.getMinutes() + 1) / 15) * 15, 0, 0);
      for (; d.getTime() < data.to; d.setMinutes(d.getMinutes() + 15)) out.push({ t: d.getTime(), label: clock(d.getTime()) });
    } else if (data.span === 'day') {
      const every = narrow ? 6 : 3;
      d.setHours(Math.ceil((d.getHours() + 1) / every) * every, 0, 0, 0);
      for (; d.getTime() < data.to; d.setHours(d.getHours() + every)) {
        const h = d.getHours();
        out.push({ t: d.getTime(), label: h === 0 ? d.toLocaleDateString('en-US', { weekday: 'short' }) : h === 12 ? 'noon' : `${h % 12} ${h < 12 ? 'am' : 'pm'}` });
      }
    } else if (data.span === 'all') {
      const months = (data.to - data.from) / (30.4 * 86_400_000);
      const every = [1, 3, 6, 12].find((m) => months / m <= (narrow ? 5 : 12)) ?? 12;
      d.setDate(1);
      d.setMonth(Math.floor(d.getMonth() / every) * every + every);
      for (; d.getTime() < data.to; d.setMonth(d.getMonth() + every)) out.push({ t: d.getTime(), label: d.toLocaleDateString('en-US', d.getMonth() ? { month: 'short' } : { year: 'numeric' }) });
    } else if (data.span === 'year') {
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
      for (; d.getTime() < data.to; d.setMonth(d.getMonth() + 1)) if (!narrow || d.getMonth() % 2 === 0) out.push({ t: d.getTime(), label: d.toLocaleDateString('en-US', { month: 'short' }) });
    } else {
      const every = data.span === 'week' ? 1 : narrow ? 7 : 3;
      d.setHours(24, 0, 0, 0);
      for (; d.getTime() < data.to; d.setDate(d.getDate() + every))
        out.push({ t: d.getTime(), label: d.toLocaleDateString('en-US', data.span === 'week' ? { weekday: 'short' } : { month: 'short', day: 'numeric' }) });
    }
    return out.filter((t) => X(t.t) < w - 34);
  });

  function point(e: PointerEvent) {
    const box = (e.currentTarget as Element).getBoundingClientRect();
    const x = e.clientX - box.left;
    hoverY = e.clientY - box.top;
    let best = 0;
    pts.forEach((p, i) => Math.abs(mid(p) - x) < Math.abs(mid(pts[best]!) - x) && (best = i));
    hover = pts.length ? best : null;
  }
  function key(e: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: -12, PageDown: 12 }[e.key];
    if (by) {
      hover = Math.min(pts.length - 1, Math.max(0, (hover ?? pts.length) + by));
      e.preventDefault();
    } else if (e.key === 'Escape') hover = null;
  }
  const hp = $derived(hover !== null ? (pts[hover] ?? null) : null);
  const barW = $derived(data ? Math.max(1.5, ((w - GUT - 10) * data.step) / (data.to - data.from) - 1.5) : 2);
</script>

<section aria-labelledby="rec">
  <header>
    <h2 id="rec">{title}</h2>
    <div class="spans" role="group" aria-label="How far back">
      {#each SPANS as s}<button aria-pressed={span === s.id} onclick={() => (span = s.id)}>{s.label}</button>{/each}
    </div>
  </header>

  <div class="sheet" bind:clientWidth={w}>
    {#if failed && !data}
      <p class="empty">The history didn't load. It will try again in a minute.</p>
    {:else if data && !pts.length}
      <p class="empty">Nothing recorded in this span yet. The first minute appears once the station has been heard for a minute.</p>
    {:else if data && w > 100}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <svg width={w} {height} role="img" tabindex="0" aria-label="Recorder chart. Arrow keys move the reading line. The same numbers are in the table below."
        onpointermove={point} onpointerdown={point} onpointerleave={() => (hover = null)} onkeydown={key} onblur={() => (hover = null)}>
        {#each placed as s}
          {#each s.s.ticks as v, i}
            <line x1={GUT} x2={w - 10} y1={s.Y(v)} y2={s.Y(v)} class={i === 0 ? 'base' : 'rule'} />
            <text x={GUT - 7} y={s.Y(v) + 4} class="axis end">{s.label(v)}</text>
          {/each}
        {/each}
        {#each ticks as t}
          {#each placed as s}<line x1={X(t.t)} x2={X(t.t)} y1={s.top} y2={s.top + s.h} class="rule" />{/each}
          <text x={X(t.t)} y={height - 8} class="axis mid">{t.label}</text>
        {/each}

        {#each placed as s}
          {#if s.id === 'wind'}
            <path d={band('gust', 'wind', s.Y)} fill="var(--wind)" opacity="0.2" />
            <path d={line('wind', s.Y)} class="pen" stroke="var(--wind)" />
          {:else if s.id === 'dir'}
            {#each barbs as b}
              <g transform="translate({b.x} {s.Y(0.5)})" class="barb">
                <circle r="2.6" />
                {#if b.kt >= 1}<g transform="rotate({b.dir})"><path d={b.lines} /><path d={b.flags} class="flagged" /></g>{:else}<circle r="5.6" />{/if}
              </g>
            {/each}
          {:else if s.id === 'temp'}
            <path d={line('dew', s.Y)} class="pen thin" stroke="var(--water)" />
            {#if coarse}<path d={band('hi', 'lo', s.Y)} fill="var(--temp)" opacity="0.28" />{/if}
            <path d={line('temp', s.Y)} class="pen" stroke="var(--temp)" />
          {:else if s.id === 'rain'}
            {#each pts as p}{#if p.rain > 0}<rect x={mid(p) - barW / 2} width={barW} y={s.Y(p.rain)} height={s.top + s.h - s.Y(p.rain)} fill="var(--water)" />{/if}{/each}
          {:else if s.id === 'hum'}
            <path d={line('hum', s.Y)} class="pen" stroke="var(--water)" />
          {:else}
            <path d={line('press', s.Y)} class="pen" stroke="var(--ink-2)" />
          {/if}
          <text x="10" y={s.top - 16} class="name">{s.name}</text>
          <text x={w - 10} y={s.top - 16} class="read end">{hp ? s.one(hp) : s.all}</text>
        {/each}

        {#if hp}
          {@const x = mid(hp)}
          {@const under = placed.find((s) => hoverY < s.top + s.h + 14) ?? placed.at(-1)!}
          {#each placed as s}<line x1={x} x2={x} y1={s.top} y2={s.top + s.h} class="cross" />{/each}
          {#each [['wind', 'wind', '--wind'], ['temp', 'dew', '--water'], ['temp', 'temp', '--temp'], ['hum', 'hum', '--water'], ['press', 'press', '--ink-2']] as const as [id, k, c]}
            {@const s = placed.find((q) => q.id === id)}
            {#if s && hp[k] !== null}<circle cx={x} cy={s.Y(hp[k]!)} r="4.5" class="dot" fill="var({c})" />{/if}
          {/each}
          <g transform="translate({Math.min(Math.max(x, 64), w - 64)} {under.top + under.h + 13})">
            <rect x="-60" y="-13" width="120" height="24" class="flag" /><text class="flagt" y="4">{when(hp.t)}</text>
          </g>
        {/if}
      </svg>
    {:else}<div style:height="640px"></div>{/if}
  </div>

  {#if data && pts.length}
    <details>
      <summary>Show the numbers</summary>
      <div class="scroll">
        <table>
          <thead><tr><th>Time</th><th>Wind, mph</th><th>Gust</th><th>From</th><th>Temperature</th><th>Dew point</th><th>Humidity</th><th>Rain, in</th>{#if pts.some((p) => p.press !== null)}<th>Pressure, in</th>{/if}</tr></thead>
          <tbody>
            {#each [...pts].reverse() as p (p.t)}
              <tr><th>{when(p.t)}</th><td>{p.wind?.toFixed(1) ?? ''}</td><td>{p.gust ?? ''}</td><td>{p.dir === null ? '' : compass(p.dir)}</td><td>{p.temp?.toFixed(1) ?? ''}</td><td>{p.dew?.toFixed(1) ?? ''}</td><td>{p.hum?.toFixed(0) ?? ''}</td><td>{inches(p.rain)}</td>{#if pts.some((q) => q.press !== null)}<td>{p.press?.toFixed(2) ?? ''}</td>{/if}</tr>
            {/each}
          </tbody>
        </table>
      </div>
    </details>
  {/if}
</section>

<style>
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px 24px;
    padding: 0 var(--pad);
    margin-bottom: 14px;
  }
  h2 {
    font-size: 24px;
    font-weight: 600;
    font-stretch: 88%;
    letter-spacing: -0.01em;
  }
  .spans {
    display: flex;
    gap: 4px;
    margin-left: -10px;
  }
  .spans button {
    padding: 10px;
    font-size: 15px;
    color: var(--ink-2);
    border-bottom: 2px solid transparent;
  }
  .spans button[aria-pressed='true'] {
    color: var(--ink);
    font-weight: 620;
    border-bottom-color: var(--ink);
  }
  .sheet {
    background: var(--sheet);
    overflow: hidden;
  }
  svg {
    display: block;
    touch-action: pan-y;
    cursor: crosshair;
  }
  svg:focus-visible {
    outline-offset: -2px;
  }
  .rule {
    stroke: var(--rule-2);
  }
  .base {
    stroke: var(--rule);
  }
  .axis {
    font-size: 11.5px;
    font-stretch: 88%;
    font-variant-numeric: tabular-nums;
    fill: var(--ink-3);
  }
  .end {
    text-anchor: end;
  }
  .mid {
    text-anchor: middle;
  }
  .name {
    font-size: 14px;
    font-weight: 600;
    fill: var(--ink);
  }
  .read {
    font-size: 14px;
    font-stretch: 88%;
    font-variant-numeric: tabular-nums;
    fill: var(--ink-2);
  }
  .pen {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .barb {
    fill: none;
    stroke: var(--wind);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .barb .flagged {
    fill: var(--wind);
  }
  .thin {
    stroke-width: 1.4;
  }
  .cross {
    stroke: var(--ink);
  }
  .dot {
    stroke: var(--sheet);
    stroke-width: 2;
  }
  .flag {
    fill: var(--ink);
  }
  .flagt {
    font-size: 12px;
    font-stretch: 85%;
    fill: var(--sheet);
    text-anchor: middle;
  }
  .empty {
    padding: 48px var(--pad);
    color: var(--ink-2);
  }
  details {
    padding: 0 var(--pad);
    margin-top: 14px;
    font-size: 14px;
  }
  summary {
    cursor: pointer;
    color: var(--ink-2);
    width: max-content;
    padding: 6px 0;
  }
  .scroll {
    overflow: auto;
    max-height: 420px;
  }
  table {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
    font-stretch: 88%;
  }
  th,
  td {
    text-align: right;
    padding: 4px 14px 4px 0;
    font-weight: 400;
    white-space: nowrap;
    border-bottom: 1px solid var(--rule-2);
  }
  th:first-child {
    text-align: left;
  }
  thead th {
    position: sticky;
    top: 0;
    background: var(--paper);
    font-weight: 600;
  }
  @media (min-width: 1000px) {
    header {
      padding: 0;
    }
    details {
      padding: 0;
    }
  }
</style>
