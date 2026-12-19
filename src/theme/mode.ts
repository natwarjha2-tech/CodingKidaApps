/**
 * Light / Dark / "Same as phone" for the student app.
 *
 * - The student's choice is saved on this phone only (AsyncStorage), nothing is sent anywhere.
 * - Screens get their styles from `useThemedStyles(makeStyles)`; a factory receives the
 *   theme `t` and builds a StyleSheet. Results are cached, so this is as cheap as a static sheet.
 * - Colours that are still hard-coded inside a factory are wrapped in `t.fg()` (text),
 *   `t.bg()` (fills) or `t.line()` (borders). In light mode they return the colour unchanged,
 *   so the light app looks exactly as before; in dark mode they are converted (white cards →
 *   navy, dark text → light text, pastel chips → deep tinted chips, accents stay).
 *
 * THEME_SWITCH_ENABLED: every student screen supports dark mode, so the switch is on in all builds.
 * Light stays the default for new installs. Screens that are dark by design (code editor, coding
 * exercise, live room, video and PDF viewers, login) look the same in both modes.
 */
import { useSyncExternalStore } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LightColors, AppDarkColors, type AppPalette } from './colors';

export const THEME_SWITCH_ENABLED = true;

export type ThemeMode = 'light' | 'dark' | 'system';
const KEY = 'ck.themeMode';

let mode: ThemeMode = 'light';
const subs = new Set<() => void>();
AsyncStorage.getItem(KEY)
  .then((v) => { if (v === 'light' || v === 'dark' || v === 'system') { mode = v; subs.forEach((s) => s()); } })
  .catch(() => {});

export function setThemeMode(m: ThemeMode) {
  mode = m;
  AsyncStorage.setItem(KEY, m).catch(() => {});
  subs.forEach((s) => s());
}
const subscribe = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb); }; };
const getMode = () => mode;

/** The saved choice (for the switch). */
export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, getMode, getMode);
}

// ── Colour conversion for dark mode ───────────────────────────────────────────
type RGBA = { r: number; g: number; b: number; a: number };
function parse(c: string): RGBA | null {
  const s = c.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) { const [r, g, b] = m[1].split('').map((x) => parseInt(x + x, 16)); return { r, g, b, a: 1 }; }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
}
function toHsl({ r, g, b }: RGBA) {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s, l };
}
function hsl(h: number, s: number, l: number, a = 1) {
  const k = (n: number) => (n + h / 30) % 12;
  const q = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - q * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  // Always #rrggbb / #rrggbbaa: screens build tints by appending an alpha ("${color}26"),
  // which only works on a 6-digit hex colour.
  const hx = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
  return `#${hx(f(0))}${hx(f(8))}${hx(f(4))}${a >= 1 ? '' : hx(Math.round(a * 255))}`;
}

// Dark-mode rules (Material dark theme / YouTube / Duolingo style):
//  - surfaces come from the palette: page < card < raised panel; never tinted by the screen
//  - pastel chips & tracks become a faint see-through tint of their colour, so colour stays an accent
//  - borders are hairlines, shadows are not relied on
//  - text: off-white main, calm grey secondary, coloured text uses a softer light shade
//  - saturated fills (buttons, tiles, badges) keep their colour — white text on them stays readable
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
type Kind = 'fg' | 'bg' | 'line' | 'tint' | 'accent';

function makeConv(P: AppPalette) {
  const CARD = P.card, RAISED = P.cardAlt, TEXT = P.text, MUTED = P.muted, HAIRLINE = P.border;
  const memo = new Map<string, string>();
  return function conv(kind: Kind, c: string): string {
    const key = kind + c;
    const hit = memo.get(key);
    if (hit) return hit;
    const p = parse(c);
    let out = c;
    if (p) {
      const { h, s, l } = toHsl(p);
      const darkRgb = l < 0.3;
      if (kind === 'fg') {
        // dark or grey see-through text → light, a little stronger so faint hints stay readable
        if (p.a < 1) out = darkRgb || s < 0.25 ? `rgba(236,238,244,${+clamp(p.a * 1.25 + 0.1, p.a, 1).toFixed(3)})` : c;
        // purple / blue text that is only medium-light → lift to the soft light shade (reads on dark cards)
        else if (l >= 0.62 && l < 0.75 && s > 0.4 && h >= 200 && h <= 330) out = hsl(h, Math.min(s, 0.8), 0.79);
        else if (l >= 0.62) out = c;                                            // white / light accents stay
        else if (l < 0.22) out = TEXT;                                          // ink (near-black, any tint) → off-white
        else if (s < 0.25) out = l < 0.35 ? TEXT : MUTED;                       // neutral greys → off-white / grey
        else out = hsl(h, Math.min(s, 0.8), 0.79);                              // coloured text → soft light shade
      } else if (kind === 'bg') {
        if (p.a < 1) out = darkRgb && p.a >= 0.3 ? c                            // dim backdrop behind a popup stays dark
          : darkRgb ? `rgba(255,255,255,${clamp(p.a * 1.2, 0.04, 0.14).toFixed(3)})` : c;
        else if (l >= 0.99) out = CARD;                                         // white cards
        else if (l >= 0.93) out = RAISED;                                       // near-white panels, inputs
        else if (l >= 0.8) out = s < 0.2 ? 'rgba(255,255,255,0.08)'            // grey chips
          : hsl(h, clamp(s, 0.55, 0.8), 0.6, 0.18);                              // pastel chips → faint tint
      } else if (kind === 'line') {
        if (p.a < 1) out = darkRgb ? HAIRLINE : c;
        else if (l >= 0.99) out = CARD;                                         // white rings → "cut-out" look
        else if (l >= 0.8) out = HAIRLINE;                                      // light borders → hairline
      } else if (kind === 'accent') {
        // Purple / blue / pink accents are too dark to read on a dark page: lift them a little
        // (still dark enough for white text on top). Green/amber/orange are bright already.
        const target = h < 240 ? 0.65 : 0.71;
        if (p.a >= 1 && s > 0.4 && l < target && h >= 200 && h <= 350) out = hsl(h, Math.min(s, 0.9), target);
      } else {
        // 'tint': a colour chip (blueSoft, amberSoft…) → faint see-through tint, so it stays an accent
        if (p.a < 1) out = darkRgb ? 'rgba(255,255,255,0.08)' : c;
        else if (l >= 0.8) out = s < 0.2 ? 'rgba(255,255,255,0.08)' : hsl(h, clamp(s, 0.55, 0.8), 0.6, 0.18);
      }
    }
    memo.set(key, out);
    return out;
  };
}

export type Theme = {
  /** cache key: 'light' or 'dark' */
  key: string;
  isDark: boolean;
  colors: AppPalette;
  /** text colour */ fg: (c: string) => string;
  /** fill colour */ bg: (c: string) => string;
  /** border colour */ line: (c: string) => string;
  /** a whole palette object: *Soft/bg/card → fills, line/border → borders, ink/sub/text/muted → text, others are accents */
  adapt: <T extends Record<string, string>>(p: T) => T;
};

const same = (c: string) => c;
export const LightTheme: Theme = { key: 'light', isDark: false, colors: LightColors, fg: same, bg: same, line: same, adapt: (p) => p };

function makeDarkTheme(P: AppPalette): Theme {
  const conv = makeConv(P);
  const adaptCache = new WeakMap<object, any>();
  return {
    key: 'dark',
    isDark: true,
    colors: P,
    fg: (c) => conv('fg', c),
    bg: (c) => conv('bg', c),
    line: (c) => conv('line', c),
    adapt: (p) => {
      let r = adaptCache.get(p);
      if (!r) {
        r = {};
        for (const [k, v] of Object.entries(p)) {
          r[k] = k === 'bg' ? P.bg                                    // a screen's page colour
            : /line|border/i.test(k) ? conv('line', v)
            : /soft/i.test(k) ? conv('tint', v)
            : /bg|card|surface/i.test(k) ? conv('bg', v)
            : /^(ink|sub|text|muted)$/i.test(k) ? conv('fg', v)
            : conv('accent', v);
        }
        adaptCache.set(p, r);
      }
      return r;
    },
  };
}
/** The app's dark theme: "Purple night" (chosen after comparing four styles on a phone). */
export const DarkTheme: Theme = makeDarkTheme(AppDarkColors);

// A testing build briefly had a "Dark style" picker; its saved choice is no longer used.
AsyncStorage.removeItem('ck.darkStyle').catch(() => {});

function pick(m: ThemeMode, sys: string | null | undefined): Theme {
  if (!THEME_SWITCH_ENABLED) return LightTheme;
  return m === 'dark' || (m === 'system' && sys === 'dark') ? DarkTheme : LightTheme;
}

/** Current theme for this render (re-renders the component when the theme changes). */
export function useAppTheme(): Theme {
  const m = useThemeMode();
  const sys = useColorScheme();
  return pick(m, sys);
}

/**
 * Current theme WITHOUT a hook — for small helper functions (e.g. `renderRow()`) that are
 * called during a component's render. The component itself uses `useAppTheme` /
 * `useThemedStyles`, so it re-renders on a theme change and its helpers read the new theme.
 */
export function currentTheme(): Theme {
  return pick(mode, Appearance.getColorScheme());
}

const styleCache = new WeakMap<Function, Record<string, any>>();
function stylesFor<T>(factory: (t: Theme) => T, t: Theme): T {
  let entry = styleCache.get(factory);
  if (!entry) { entry = {}; styleCache.set(factory, entry); }
  if (!entry[t.key]) entry[t.key] = factory(t);
  return entry[t.key] as T;
}

/** Styles built by `factory` for the current theme (cached per theme). */
export function useThemedStyles<T>(factory: (t: Theme) => T): T {
  return stylesFor(factory, useAppTheme());
}

/** Non-hook version of `useThemedStyles` for helper functions (see `currentTheme`). */
export function themedStyles<T>(factory: (t: Theme) => T): T {
  return stylesFor(factory, currentTheme());
}
