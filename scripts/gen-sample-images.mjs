// Generates placeholder SVG product images for the SAMPLE catalogue.
// Run: node scripts/gen-sample-images.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'public/images/samples';
mkdirSync(OUT, { recursive: true });

const products = [
  [1, 'Pre-Stretched Braid', '#2a2a2a', '#d4af37'],
  [2, 'Jumbo Kanekalon', '#3a2a2a', '#c9a227'],
  [3, 'Curly Lace Wig', '#1e1e1e', '#e8c96a'],
  [4, 'Clip-In Set', '#2d2d2d', '#d4af37'],
  [5, 'Edge Control', '#141414', '#d4af37'],
  [6, 'Curl Cream', '#262626', '#e8c96a'],
  [7, 'Castor Oil', '#1a1a1a', '#c9a227'],
  [8, 'Rosemary Oil', '#222222', '#d4af37'],
  [9, 'Moisture Shampoo', '#2a2a2a', '#e8c96a'],
  [10, 'Repair Conditioner', '#1e1e1e', '#d4af37'],
  [11, 'Satin Bonnet', '#2d2d2d', '#c9a227'],
  [12, 'Velvet Durag', '#141414', '#e8c96a'],
  [13, 'Detangling Comb', '#262626', '#d4af37'],
  [14, 'Edge Brush', '#1a1a1a', '#c9a227'],
  [15, 'Scrunchie Pack', '#222222', '#e8c96a'],
  [16, 'Snap Clips', '#2a2a2a', '#d4af37'],
  [17, 'Beard Oil', '#1e1e1e', '#c9a227'],
  [18, 'Wave Pomade', '#2d2d2d', '#e8c96a'],
  [19, 'Lash Adhesive', '#141414', '#d4af37'],
  [20, 'Razor Comb', '#262626', '#c9a227'],
];

for (const [n, label, bg, gold] of products) {
  const id = String(n).padStart(2, '0');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bg}"/>
      <stop offset="1" stop-color="#0d0d0d"/>
    </linearGradient>
  </defs>
  <rect width="600" height="600" fill="url(#g)"/>
  <circle cx="300" cy="260" r="110" fill="none" stroke="${gold}" stroke-width="3" opacity="0.6"/>
  <text x="300" y="252" text-anchor="middle" font-family="system-ui,sans-serif" font-size="30" font-weight="600" fill="${gold}">PL</text>
  <text x="300" y="285" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" fill="#a3a3a3">Hair &amp; Beauty</text>
  <text x="300" y="430" text-anchor="middle" font-family="system-ui,sans-serif" font-size="24" font-weight="600" fill="#ffffff">${label}</text>
  <rect x="230" y="460" width="140" height="34" rx="17" fill="none" stroke="${gold}" stroke-width="1.5"/>
  <text x="300" y="482" text-anchor="middle" font-family="system-ui,sans-serif" font-size="15" font-weight="600" fill="${gold}">SAMPLE</text>
</svg>`;
  writeFileSync(join(OUT, `p${id}.svg`), svg);
}

console.log(`Wrote ${products.length} sample images to ${OUT}`);
