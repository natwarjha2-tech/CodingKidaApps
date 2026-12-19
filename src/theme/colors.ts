// Exact same color values as desktop app (global.css :root variables)
export const Colors = {
  // Backgrounds — exact desktop values
  bg: '#0f0f1a',        // --dark
  bg2: '#1a1a2e',       // --dark2
  card: '#16213e',      // --card-bg (sidebar cards)
  card2: '#161B22',     // dashboard course cards
  cardAlt: '#1a1830',   // login card bg

  // Brand
  primary: '#6c47ff',   // --primary
  primaryDark: '#5035cc', // --primary-dark
  secondary: '#ec4899', // pink accent

  // Semantic
  success: '#22c55e',
  successLight: 'rgba(34,197,94,0.15)',
  danger: '#ef4444',
  dangerLight: 'rgba(239,68,68,0.15)',
  warning: '#f59e0b',
  warningLight: 'rgba(245,158,11,0.15)',

  // Text
  white: '#ffffff',
  text: '#e2e8f0',      // --text
  muted: '#94a3b8',     // --muted

  // Borders
  border: 'rgba(255,255,255,0.08)',   // --border
  borderLight: 'rgba(255,255,255,0.05)',

  // Transparency helpers
  primaryLight: 'rgba(108,71,255,0.15)',
  primaryGlow: 'rgba(108,71,255,0.08)',
  overlay: 'rgba(0,0,0,0.7)',

  // Coins
  coin: '#fbbf24',
  coinLight: 'rgba(245,158,11,0.15)',

  // Accent purples
  purple: '#a78bfa',
  purple2: '#b251ff',
} as const;

// Light theme (same keys as Colors, so a screen switches with
// `import { LightColors as Colors } from '@/theme'`). Matches the light Home /
// Courses / Profile screens. Colours used as TEXT are darker than in the dark
// theme so they stay readable on white. `white` stays white (text on buttons);
// `ink` is the main dark text colour.
export const LightColors = {
  ...Colors,
  bg: '#F6F7FB',
  bg2: '#FFFFFF',
  card: '#FFFFFF',
  card2: '#FFFFFF',
  cardAlt: '#FFFFFF',

  success: '#16A34A',
  danger: '#DC2626',
  warning: '#D97706',

  text: '#1E2233',
  muted: '#6B7285',
  ink: '#1E2233',

  border: '#E6E8F0',
  borderLight: '#EEF0F5',

  coin: '#B7791F',
  purple: '#7A3BFF',
} as const;

// Dark theme for the student's "Dark" choice (same keys as LightColors).
// "Purple night": a deep version of the CodingKida purple, like a night sky —
// keeps the brand feel for kids. Follows the usual dark-mode rules: never pure
// black, cards clearly lighter than the page, hairline borders instead of
// shadows, off-white text, softer accent shades.
export const AppDarkColors = {
  ...Colors,
  primary: '#9472FF',  // brand purple, lifted so it reads on the dark page (white text on it still OK)
  bg: '#17142B',       // page
  bg2: '#221D3D',
  card: '#221D3D',     // cards — clearly lighter than the page
  card2: '#221D3D',
  cardAlt: '#2B2550',  // raised / nested panels, inputs

  success: '#4ADE80',
  danger: '#F87171',
  warning: '#FBBF24',

  text: '#F1EEFB',     // off-white with a hint of lavender
  muted: '#B7B0D4',
  ink: '#F1EEFB',

  border: 'rgba(196,174,255,0.12)',
  borderLight: 'rgba(196,174,255,0.08)',

  coin: '#FBBF24',
  purple: '#A78BFA',
} as const;

export type AppPalette = { [K in keyof typeof LightColors]: string };


// Exact desktop gradients
export const Gradients = {
  primary: ['#6c47ff', '#ec4899'] as const,        // main gradient
  primaryBtn: ['#6c47ff', '#b251ff'] as const,      // button gradient
  welcome: ['#2e1065', '#0B0E14'] as const,         // welcome banner
  success: ['#10b981', '#34d399'] as const,
  avatar: ['#a855f7', '#ec4899', '#f43f5e'] as const, // user avatar
};
