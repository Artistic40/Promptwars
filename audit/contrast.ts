/**
 * Computes WCAG 2.1 contrast ratios for every text/background and border/surface pair
 * across BOTH Light and Dark themes.
 * Run with: npx tsx audit/contrast.ts
 */

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blendOver(fgHex: string, bgHex: string, alpha: number): string {
  const [fr, fg, fb] = hexToRgb(fgHex);
  const [br, bg, bb] = hexToRgb(bgHex);
  const r = Math.round(fr * alpha + br * (1 - alpha));
  const g = Math.round(fg * alpha + bg * (1 - alpha));
  const b = Math.round(fb * alpha + bb * (1 - alpha));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

interface CheckPair {
  theme: 'light' | 'dark';
  fgName: string;
  fgHex: string;
  bgName: string;
  bgHex: string;
  minRatio: number;
}

const DARK_SURFACE = '#11212D';
const DARK_POS_TINT = blendOver('#5FD38D', DARK_SURFACE, 0.14);
const DARK_NEG_TINT = blendOver('#FF8078', DARK_SURFACE, 0.14);

const pairs: CheckPair[] = [
  // LIGHT THEME
  { theme: 'light', fgName: '--ink', fgHex: '#212121', bgName: '--bg', bgHex: '#F6F5FA', minRatio: 4.5 },
  { theme: 'light', fgName: '--ink', fgHex: '#212121', bgName: '--surface', bgHex: '#FFFFFF', minRatio: 4.5 },
  { theme: 'light', fgName: '--ink', fgHex: '#212121', bgName: '--elevated', bgHex: '#D8DFE9', minRatio: 4.5 },
  { theme: 'light', fgName: '--ink', fgHex: '#212121', bgName: '--positive-bg', bgHex: '#CFDECA', minRatio: 4.5 },
  { theme: 'light', fgName: '--ink', fgHex: '#212121', bgName: '--accent', bgHex: '#EFF0A3', minRatio: 4.5 },
  { theme: 'light', fgName: '--muted', fgHex: '#525866', bgName: '--bg', bgHex: '#F6F5FA', minRatio: 4.5 },
  { theme: 'light', fgName: '--muted', fgHex: '#525866', bgName: '--surface', bgHex: '#FFFFFF', minRatio: 4.5 },
  { theme: 'light', fgName: '--muted', fgHex: '#525866', bgName: '--elevated', bgHex: '#D8DFE9', minRatio: 4.5 },
  { theme: 'light', fgName: '--muted', fgHex: '#525866', bgName: '--positive-bg', bgHex: '#CFDECA', minRatio: 4.5 },
  { theme: 'light', fgName: '--muted', fgHex: '#525866', bgName: '--accent', bgHex: '#EFF0A3', minRatio: 4.5 },
  { theme: 'light', fgName: '--positive', fgHex: '#144D29', bgName: '--bg', bgHex: '#F6F5FA', minRatio: 4.5 },
  { theme: 'light', fgName: '--positive', fgHex: '#144D29', bgName: '--surface', bgHex: '#FFFFFF', minRatio: 4.5 },
  { theme: 'light', fgName: '--positive', fgHex: '#144D29', bgName: '--positive-bg', bgHex: '#CFDECA', minRatio: 4.5 },
  { theme: 'light', fgName: '--positive', fgHex: '#144D29', bgName: '--accent', bgHex: '#EFF0A3', minRatio: 4.5 },
  { theme: 'light', fgName: '--negative', fgHex: '#A11D16', bgName: '--bg', bgHex: '#F6F5FA', minRatio: 4.5 },
  { theme: 'light', fgName: '--negative', fgHex: '#A11D16', bgName: '--surface', bgHex: '#FFFFFF', minRatio: 4.5 },
  { theme: 'light', fgName: '--negative', fgHex: '#A11D16', bgName: '--accent', bgHex: '#EFF0A3', minRatio: 4.5 },
  { theme: 'light', fgName: '--border-strong', fgHex: '#878E9E', bgName: '--surface', bgHex: '#FFFFFF', minRatio: 3.0 },
  { theme: 'light', fgName: '--border-strong', fgHex: '#878E9E', bgName: '--bg', bgHex: '#F6F5FA', minRatio: 3.0 },

  // DARK THEME
  { theme: 'dark', fgName: '--ink', fgHex: '#EAF0F2', bgName: '--bg', bgHex: '#06141B', minRatio: 4.5 },
  { theme: 'dark', fgName: '--ink', fgHex: '#EAF0F2', bgName: '--surface', bgHex: DARK_SURFACE, minRatio: 4.5 },
  { theme: 'dark', fgName: '--ink', fgHex: '#EAF0F2', bgName: '--elevated', bgHex: '#253745', minRatio: 4.5 },
  { theme: 'dark', fgName: '--ink', fgHex: '#EAF0F2', bgName: '--positive-bg (14%)', bgHex: DARK_POS_TINT, minRatio: 4.5 },
  { theme: 'dark', fgName: '--ink', fgHex: '#EAF0F2', bgName: '--negative-bg (14%)', bgHex: DARK_NEG_TINT, minRatio: 4.5 },
  { theme: 'dark', fgName: '--accent-ink', fgHex: '#06141B', bgName: '--accent', bgHex: '#EFF0A3', minRatio: 4.5 },
  { theme: 'dark', fgName: '--muted', fgHex: '#9BA8AB', bgName: '--bg', bgHex: '#06141B', minRatio: 4.5 },
  { theme: 'dark', fgName: '--muted', fgHex: '#9BA8AB', bgName: '--surface', bgHex: DARK_SURFACE, minRatio: 4.5 },
  { theme: 'dark', fgName: '--muted', fgHex: '#9BA8AB', bgName: '--elevated', bgHex: '#253745', minRatio: 4.5 },
  { theme: 'dark', fgName: '--positive', fgHex: '#5FD38D', bgName: '--bg', bgHex: '#06141B', minRatio: 4.5 },
  { theme: 'dark', fgName: '--positive', fgHex: '#5FD38D', bgName: '--surface', bgHex: DARK_SURFACE, minRatio: 4.5 },
  { theme: 'dark', fgName: '--positive', fgHex: '#5FD38D', bgName: '--elevated', bgHex: '#253745', minRatio: 4.5 },
  { theme: 'dark', fgName: '--positive', fgHex: '#5FD38D', bgName: '--positive-bg (14%)', bgHex: DARK_POS_TINT, minRatio: 4.5 },
  { theme: 'dark', fgName: '--negative', fgHex: '#FF8078', bgName: '--bg', bgHex: '#06141B', minRatio: 4.5 },
  { theme: 'dark', fgName: '--negative', fgHex: '#FF8078', bgName: '--surface', bgHex: DARK_SURFACE, minRatio: 4.5 },
  { theme: 'dark', fgName: '--negative', fgHex: '#FF8078', bgName: '--elevated', bgHex: '#253745', minRatio: 4.5 },
  { theme: 'dark', fgName: '--negative', fgHex: '#FF8078', bgName: '--negative-bg (14%)', bgHex: DARK_NEG_TINT, minRatio: 4.5 },
  { theme: 'dark', fgName: '--border-strong', fgHex: '#8698A7', bgName: '--bg', bgHex: '#06141B', minRatio: 3.0 },
  { theme: 'dark', fgName: '--border-strong', fgHex: '#8698A7', bgName: '--surface', bgHex: DARK_SURFACE, minRatio: 3.0 },
  { theme: 'dark', fgName: '--border-strong', fgHex: '#8698A7', bgName: '--elevated', bgHex: '#253745', minRatio: 3.0 },
];

let allPass = true;
console.log('| Theme | Foreground | Hex | Background | Hex | Ratio | Min | Status |');
console.log('|---|---|---|---|---|---|---|---|');

for (const p of pairs) {
  const ratio = contrastRatio(p.fgHex, p.bgHex);
  const pass = ratio >= p.minRatio;
  if (!pass) allPass = false;
  console.log(
    `| ${p.theme} | ${p.fgName} | ${p.fgHex} | ${p.bgName} | ${p.bgHex} | ${ratio.toFixed(2)}:1 | ${p.minRatio}:1 | ${pass ? 'PASS' : 'FAIL'} |`,
  );
}

if (!allPass) {
  console.error('\nSome pairs failed!');
  process.exit(1);
} else {
  console.log(`\nAll ${pairs.length} light & dark pairs pass!`);
}
