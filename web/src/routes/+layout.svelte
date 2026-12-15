<script lang="ts">
  import '../app.css';
  import { onMount, type Snippet } from 'svelte';
  import { live } from '$lib/live.svelte';
  import { theme } from '$lib/theme.svelte';

  let { children }: { children: Snippet } = $props();
  onMount(() => {
    const stops = [theme.start(), live.start()];
    return () => stops.forEach((s) => s());
  });
  $effect(() => theme.setSun(live.now?.sun ?? null));

  const status = $derived({ connecting: 'Connecting', reconnecting: 'Reconnecting', silent: 'Station silent', live: live.now?.source === 'mock' ? 'Invented weather' : 'Live' }[live.state]);
  const themeName = $derived({ sun: 'Colors follow the sun', light: 'Day colors', dark: 'Night colors' }[theme.choice]);
</script>

<svelte:head><title>{live.now?.tempF != null ? `${Math.round(live.now.tempF)}° at ${live.now.siteName}` : 'Weather'}</title></svelte:head>

<header>
  <a href="/">Weather at {live.now?.siteName ?? 'home'}</a>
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
</style>
