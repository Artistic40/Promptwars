/**
 * Computes WCAG 2.1 contrast ratios for every text/background token pair.
 * Run with: npx tsx audit/contrast.ts
 */

const BG_TOKENS: Record<string, string> = {
  '--bg': '#F6F5FA',
  '--surface': '#FFFFFF',
  '--blue': '#D8DFE9',
  '--green': '#CFDECA',
  '--yellow': '#EFF0A3',
};

const TEXT_TOKENS: Record<string, string> = {
  '--ink': '#212121',
  '--muted': '#525866',
  '--positive-text': '#144D29',
  '--negative-text': '#A11D16',
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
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
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

let allPass = true;
console.log('| Text Token | Hex | Background | Hex | Ratio | WCAG AA (4.5:1) |');
console.log('|---|---|---|---|---|---|');

for (const [tName, tHex] of Object.entries(TEXT_TOKENS)) {
  for (const [bName, bHex] of Object.entries(BG_TOKENS)) {
    const ratio = contrastRatio(tHex, bHex);
    const pass = ratio >= 4.5;
    if (!pass) allPass = false;
    console.log(
      `| ${tName} | ${tHex} | ${bName} | ${bHex} | ${ratio.toFixed(2)}:1 | ${pass ? 'PASS' : 'FAIL'} |`,
    );
  }
}

if (!allPass) {
  console.error('\nSome pairs failed 4.5:1!');
  process.exit(1);
} else {
  console.log('\nAll 20 text/background pairs pass >= 4.5:1!');
}
