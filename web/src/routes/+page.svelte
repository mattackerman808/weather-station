<script lang="ts">
  import { onMount } from 'svelte';
  import Recorder from '$lib/components/Recorder.svelte';
  import WindDial from '$lib/components/WindDial.svelte';
  import { live } from '$lib/live.svelte';
  import { deg, headline, inches, pressureNote, rainNote, silence, tempNote } from '$lib/words';

  import type { History, HistoryPoint } from '$lib/types';

  /** The past day, for the dial's background. */
  let day = $state.raw<HistoryPoint[]>([]);
  onMount(() => {
    const load = () =>
      fetch('/api/history?span=day')
        .then((r) => (r.ok ? (r.json() as Promise<History>) : null))
        .then((h) => h && (day = h.points))
        .catch(() => {});
    void load();
    const t = setInterval(load, 300_000);
    return () => clearInterval(t);
  });

  const w = $derived(live.now);
  const silent = $derived(live.state === 'silent');
</script>

<main>
  {#if !w}
    <p class="wait">Connecting to the station.</p>
  {:else}
    <div class="now">
      <div class="words">
        <h1>{silent ? silence(w.heardAt, live.clock) : headline(w)}</h1>
        {#if w.radio?.batteryLow}<p class="alert">The station's battery is low. Replace the CR123A under its base.</p>{/if}
      </div>
      <div class="dial"><WindDial now={w} trail={live.trail} {day} {silent} /></div>
      <dl>
        <div>
          <dt>Temperature</dt>
          <dd class="fig">{w.tempF?.toFixed(1) ?? '–'}<i>°F</i></dd>
          <dd class="note">{tempNote(w)}</dd>
        </div>
        {#if w.feelsF !== null && w.tempF !== null && Math.abs(w.feelsF - w.tempF) >= 1}
          <div>
            <dt>Feels like</dt>
            <dd class="fig">{deg(w.feelsF)}</dd>
            <dd class="note">{w.feelsF < w.tempF ? 'With wind chill' : 'With the humidity'}</dd>
          </div>
        {/if}
        <div>
          <dt>Rain today</dt>
          <dd class="fig">{inches(w.rain.today)}<i>in</i></dd>
          <dd class="note">{rainNote(w)}</dd>
        </div>
        <div>
          <dt>Humidity</dt>
          <dd class="fig">{w.humidity === null ? '–' : Math.round(w.humidity)}<i>%</i></dd>
          <dd class="note">{w.dewF === null ? '' : `Dew point ${deg(w.dewF)}`}</dd>
        </div>
        {#if w.pressure}
          <div>
            <dt>Pressure</dt>
            <dd class="fig">{w.pressure.inHg.toFixed(2)}<i>in</i></dd>
            <dd class="note">{pressureNote(w.pressure.trend3h)}</dd>
          </div>
        {/if}
        {#if w.indoor}
          <div>
            <dt>Indoors</dt>
            <dd class="fig">{w.indoor.tempF.toFixed(1)}<i>°F</i></dd>
            <dd class="note">{Math.round(w.indoor.humidity)}% humidity</dd>
          </div>
        {/if}
      </dl>
    </div>
    <Recorder />
  {/if}
</main>

<style>
  main {
    max-width: 1320px;
    margin: 0 auto;
    padding-bottom: calc(56px + env(safe-area-inset-bottom));
  }
  .wait {
    padding: 80px var(--pad);
    color: var(--ink-2);
  }
  .now {
    padding: 14px var(--pad) 44px;
    display: grid;
    gap: 28px;
  }
  h1 {
    font-size: clamp(30px, 4.1vw, 54px);
    line-height: 1.06;
    font-weight: 600;
    font-stretch: 84%;
    letter-spacing: -0.022em;
    text-wrap: balance;
  }
  .alert {
    margin-top: 12px;
    color: var(--alert);
    font-weight: 600;
  }
  .dial {
    width: 100%;
    max-width: 580px;
    margin: 0 auto;
  }
  dl > div {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: 16px;
    align-items: baseline;
    padding: 11px 0 12px;
    border-top: 1px solid var(--rule);
  }
  dl > div:last-child {
    border-bottom: 1px solid var(--rule);
  }
  dt {
    font-size: 16px;
    font-weight: 600;
  }
  dd.fig {
    grid-row: 1 / span 2;
    grid-column: 2;
    align-self: center;
    font-size: 38px;
    line-height: 1;
    font-weight: 560;
    font-stretch: 75%;
    letter-spacing: -0.01em;
  }
  dd i {
    font-style: normal;
    font-size: 15px;
    font-weight: 450;
    font-stretch: 90%;
    letter-spacing: 0;
    color: var(--ink-2);
    margin-left: 4px;
  }
  .note {
    font-size: 14px;
    color: var(--ink-2);
    min-height: 1.4em;
  }
  @media (min-width: 1000px) {
    main {
      padding-left: var(--pad);
      padding-right: var(--pad);
    }
    .now {
      padding: 22px 0 56px;
      grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr);
      grid-template-rows: auto 1fr;
      gap: 28px 80px;
    }
    .dial {
      grid-row: 1 / span 2;
      grid-column: 1;
      max-width: none;
      margin: 0;
    }
    .words {
      grid-column: 2;
      padding-top: 8px;
    }
    dl {
      grid-column: 2;
    }
    dl > div {
      padding: 16px 0 17px;
    }
    dd.fig {
      font-size: 46px;
    }
  }
</style>
