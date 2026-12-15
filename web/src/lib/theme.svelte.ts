import type { Sun } from './types';

type Choice = 'sun' | 'light' | 'dark';
const KEY = 'weather.theme';

/** Paper by day and bottle green after sunset at the house, unless this device
 *  was told otherwise. With no location set, the system's setting. */
class Theme {
  choice = $state<Choice>('sun');
  private sun: Sun = null;

  start(): () => void {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') this.choice = saved;
    const t = setInterval(() => this.apply(), 60_000);
    this.apply();
    return () => clearInterval(t);
  }
  setSun(sun: Sun): void {
    this.sun = sun;
    this.apply();
  }
  cycle(): void {
    this.choice = this.choice === 'sun' ? 'light' : this.choice === 'light' ? 'dark' : 'sun';
    localStorage.setItem(KEY, this.choice);
    this.apply();
  }
  private apply(): void {
    const now = Date.now();
    const t =
      this.choice !== 'sun' ? this.choice
      : this.sun ? (now >= this.sun.rise && now < this.sun.set ? 'light' : 'dark')
      : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#E4ECE2' : '#182722');
  }
}
export const theme = new Theme();
