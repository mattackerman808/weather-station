<script lang="ts">
  import '../app.css';
  import { onMount, type Snippet } from 'svelte';
  import { clock } from '$lib/clock.svelte';
  import { live } from '$lib/live.svelte';
  import { theme } from '$lib/theme.svelte';

  let { children }: { children: Snippet } = $props();
  onMount(() => {
    const stops = [theme.start(), live.start(), clock.start()];
    return () => stops.forEach((s) => s());
  });
  $effect(() => theme.setSun(live.now?.sun ?? null));

  const status = $derived({ connecting: 'Connecting', reconnecting: 'Reconnecting', silent: 'Station silent', live: live.now?.source === 'mock' ? 'Invented weather' : 'Live' }[live.state]);
  const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
  const time = $derived.by(() => {
    if (clock.now === null) return null;
    const p = Object.fromEntries(parts.formatToParts(clock.now).map((x) => [x.type, x.value]));
    return { digits: `${p.hour}:${p.minute}:${p.second}`, rest: `${(p.dayPeriod ?? '').toLowerCase()} ${p.timeZoneName}` };
  });
  const themeName = $derived({ sun: 'Colors follow the sun', light: 'Day colors', dark: 'Night colors' }[theme.choice]);
</script>

<svelte:head><title>{live.now?.tempF != null ? `${Math.round(live.now.tempF)}° at ${live.now.siteName}` : 'Weather'}</title></svelte:head>

<header>
  <a href="/">Weather at {live.now?.siteName ?? 'home'}</a>
  {#if time}
    <p class="clock">
      <time datetime={new Date(clock.now!).toISOString()}><span class="fig">{time.digits}</span> {time.rest}</time>
      <span class="from">{clock.ref === 'GPS' ? 'Atomic time from GPS' : 'Network time'}, within {clock.within} ms</span>
    </p>
  {/if}
  <span class="status" class:bad={live.state === 'silent' || live.state === 'reconnecting'} role="status">{status}</span>
  <button onclick={() => theme.cycle()} aria-label="{themeName}. Change" title={themeName}>
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="11" cy="11" r="7.5" />
      {#if theme.choice === 'sun'}<path d="M11 3.5a7.5 7.5 0 0 1 0 15z" class="fill" />{:else if theme.choice === 'dark'}<circle cx="11" cy="11" r="7.5" class="fill" />{/if}
    </svg>
  </button>
</header>
{@render children()}

<style>
  header {
    display: flex;
    align-items: center;
    gap: 14px;
    max-width: 1320px;
    margin: 0 auto;
    padding: calc(10px + env(safe-area-inset-top)) var(--pad) 0;
  }
  a {
    font-weight: 620;
    color: var(--ink);
    text-decoration: none;
  }
  .clock {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin-left: auto;
    font-size: 14px;
    color: var(--ink-2);
  }
  .clock .fig {
    font-size: 22px;
    font-weight: 560;
    color: var(--ink);
  }
  .from {
    font-size: 13px;
    color: var(--ink-3);
  }
  .status {
    margin-left: auto;
    font-size: 14px;
    color: var(--ink-2);
  }
  .bad {
    color: var(--alert);
    font-weight: 620;
  }
  button {
    width: 44px;
    height: 44px;
    margin-right: -11px;
    display: grid;
    place-items: center;
    color: var(--ink-2);
  }
  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  .fill {
    fill: currentColor;
  }
  .clock + .status {
    margin-left: 18px;
  }
  /* A phone gives the clock a line of its own. */
  @media (max-width: 760px) {
    header {
      flex-wrap: wrap;
      row-gap: 0;
    }
    .clock {
      order: 1;
      width: 100%;
      margin: 0;
      justify-content: space-between;
    }
    .clock + .status {
      margin-left: auto;
    }
  }
</style>
