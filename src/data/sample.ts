import type { Category, Product, ProductVariation } from '../lib/types';

/**
 * SAMPLE CATALOGUE — development placeholder data only.
 * All brand names, prices and stock figures are fictional and are
 * labelled SAMPLE on the storefront. Replace via the admin dashboard
 * once real inventory is loaded.
 */

export const sampleCategories: Category[] = [
  { id: 'cat-braiding', name: 'Braiding Hair', slug: 'braiding-hair', sortOrder: 1, hidden: false },
  { id: 'cat-wigs', name: 'Wigs & Extensions', slug: 'wigs-extensions', sortOrder: 2, hidden: false },
  { id: 'cat-edge', name: 'Edge Control & Styling', slug: 'edge-control-styling', sortOrder: 3, hidden: false },
  { id: 'cat-oils', name: 'Hair Oils & Treatments', slug: 'hair-oils-treatments', sortOrder: 4, hidden: false },
  { id: 'cat-shampoo', name: 'Shampoo & Conditioner', slug: 'shampoo-conditioner', sortOrder: 5, hidden: false },
  { id: 'cat-bonnets', name: 'Bonnets, Durags & Wraps', slug: 'bonnets-durags-wraps', sortOrder: 6, hidden: false },
  { id: 'cat-combs', name: 'Combs & Brushes', slug: 'combs-brushes', sortOrder: 7, hidden: false },
  { id: 'cat-accessories', name: 'Hair Accessories', slug: 'hair-accessories', sortOrder: 8, hidden: false },
  { id: 'cat-mens', name: "Men's Grooming", slug: 'mens-grooming', sortOrder: 9, hidden: false },
  { id: 'cat-other', name: 'Other Beauty Essentials', slug: 'other-beauty-essentials', sortOrder: 10, hidden: false },
];

/** Build a colour×length variation grid with per-combination stock. */
function colourLengthVariations(
  prefix: string,
  colours: string[],
  lengths: string[],
  stock: number,
): ProductVariation[] {
  const out: ProductVariation[] = [];
  let n = 0;
  for (const colour of colours) {
    for (const length of lengths) {
      // Vary stock a little so low/sold-out states are visible in samples.
      const qty = (n + prefix.length) % 7 === 0 ? 0 : (n % 5 === 0 ? 2 : stock);
      out.push({
        id: `${prefix}-v${n}`,
        attributes: { Colour: colour, Length: length },
        stockQty: qty,
        priceDeltaBds: 0,
      });
      n++;
    }
  }
  return out;
}

function colourVariations(prefix: string, colours: string[], stock: number): ProductVariation[] {
  return colours.map((colour, i) => ({
    id: `${prefix}-v${i}`,
    attributes: { Colour: colour },
    stockQty: stock,
    priceDeltaBds: 0,
  }));
}

function p(
  partial: Omit<Product, 'isSample' | 'createdAt' | 'hidden' | 'archived' | 'lowStockThreshold'> & {
    hidden?: boolean;
    archived?: boolean;
    lowStockThreshold?: number | null;
  },
): Product {
  return {
    isSample: true,
    hidden: false,
    archived: false,
    lowStockThreshold: null,
    createdAt: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

const img = (n: number) => [`/images/samples/p${String(n).padStart(2, '0')}.svg`];

export const sampleProducts: Product[] = [
  // 1. Braiding Hair
  p({
    id: 'p01',
    name: 'Pre-Stretched Braiding Hair (SAMPLE)',
    brand: 'PL Sample Braids',
    description: 'Sample product. Pre-stretched synthetic braiding hair, hot-water set. Description and photo are placeholders.',
    categoryId: 'cat-braiding',
    priceBds: 12.5,
    salePriceBds: null,
    stockQty: 0,
    featured: true,
    images: img(1),
    variations: colourLengthVariations('p01', ['1B', '2', '27', '613'], ['18"', '24"', '30"'], 10),
  }),
  p({
    id: 'p02',
    name: 'Jumbo Kanekalon Braid (SAMPLE)',
    brand: 'PL Sample Braids',
    description: 'Sample product. Classic jumbo braiding fibre. Placeholder description.',
    categoryId: 'cat-braiding',
    priceBds: 9.75,
    salePriceBds: null,
    stockQty: 0,
    featured: false,
    images: img(2),
    variations: colourLengthVariations('p02', ['1B', '4', '30', 'Burgundy'], ['24"', '36"'], 14),
  }),

  // 2. Wigs & Extensions
  p({
    id: 'p03',
    name: 'Lace Front Curly Wig 22" (SAMPLE)',
    brand: 'PL Sample Wigs',
    description: 'Sample product. Glueless lace front wig, natural curl pattern. Placeholder description.',
    categoryId: 'cat-wigs',
    priceBds: 189.0,
    salePriceBds: 169.0,
    stockQty: 0,
    featured: true,
    images: img(3),
    variations: colourVariations('p03', ['Natural Black', 'Dark Brown'], 4),
  }),
  p({
    id: 'p04',
    name: 'Clip-In Extension Set 18" (SAMPLE)',
    brand: 'PL Sample Wigs',
    description: 'Sample product. 7-piece clip-in extension set. Placeholder description.',
    categoryId: 'cat-wigs',
    priceBds: 79.5,
    salePriceBds: null,
    stockQty: 6,
    featured: false,
    images: img(4),
    variations: [],
  }),

  // 3. Edge Control & Styling
  p({
    id: 'p05',
    name: 'Ultra Hold Edge Control 60ml (SAMPLE)',
    brand: 'PL Sample Styling',
    description: 'Sample product. Strong-hold edge gel, non-flaking. Placeholder description.',
    categoryId: 'cat-edge',
    priceBds: 14.0,
    salePriceBds: null,
    stockQty: 20,
    featured: false,
    images: img(5),
    variations: [],
  }),
  p({
    id: 'p06',
    name: 'Curl Defining Cream 240ml (SAMPLE)',
    brand: 'PL Sample Styling',
    description: 'Sample product. Moisturising curl cream for twist-outs. Placeholder description.',
    categoryId: 'cat-edge',
    priceBds: 22.0,
    salePriceBds: null,
    stockQty: 2,
    featured: true,
    images: img(6),
    variations: [],
  }),

  // 4. Hair Oils & Treatments
  p({
    id: 'p07',
    name: 'Black Castor Oil 118ml (SAMPLE)',
    brand: 'PL Sample Naturals',
    description: 'Sample product. Jamaican-style black castor oil. Placeholder description.',
    categoryId: 'cat-oils',
    priceBds: 18.5,
    salePriceBds: null,
    stockQty: 15,
    featured: false,
    images: img(7),
    variations: [],
  }),
  p({
    id: 'p08',
    name: 'Rosemary Scalp Oil 60ml (SAMPLE)',
    brand: 'PL Sample Naturals',
    description: 'Sample product. Lightweight rosemary-infused scalp oil. Placeholder description.',
    categoryId: 'cat-oils',
    priceBds: 16.0,
    salePriceBds: 13.5,
    stockQty: 8,
    featured: true,
    images: img(8),
    variations: [],
  }),

  // 5. Shampoo & Conditioner
  p({
    id: 'p09',
    name: 'Sulfate-Free Moisture Shampoo 350ml (SAMPLE)',
    brand: 'PL Sample Care',
    description: 'Sample product. Gentle moisturising shampoo. Placeholder description.',
    categoryId: 'cat-shampoo',
    priceBds: 21.0,
    salePriceBds: null,
    stockQty: 12,
    featured: false,
    images: img(9),
    variations: [],
  }),
  p({
    id: 'p10',
    name: 'Deep Repair Conditioner 350ml (SAMPLE)',
    brand: 'PL Sample Care',
    description: 'Sample product. Protein-rich repairing conditioner. Placeholder description.',
    categoryId: 'cat-shampoo',
    priceBds: 23.0,
    salePriceBds: null,
    stockQty: 0,
    featured: false,
    images: img(10),
    variations: [],
  }),

  // 6. Bonnets, Durags & Wraps
  p({
    id: 'p11',
    name: 'Satin Sleep Bonnet (SAMPLE)',
    brand: 'PL Sample Night',
    description: 'Sample product. Double-lined satin bonnet. Placeholder description.',
    categoryId: 'cat-bonnets',
    priceBds: 12.0,
    salePriceBds: null,
    stockQty: 0,
    featured: false,
    images: img(11),
    variations: colourVariations('p11', ['Black', 'Gold', 'Pink'], 9),
  }),
  p({
    id: 'p12',
    name: 'Velvet Durag (SAMPLE)',
    brand: 'PL Sample Night',
    description: 'Sample product. Velvet durag with long tails. Placeholder description.',
    categoryId: 'cat-bonnets',
    priceBds: 10.0,
    salePriceBds: null,
    stockQty: 0,
    featured: false,
    images: img(12),
    variations: colourVariations('p12', ['Black', 'Navy', 'Burgundy'], 11),
  }),

  // 7. Combs & Brushes
  p({
    id: 'p13',
    name: 'Wide-Tooth Detangling Comb (SAMPLE)',
    brand: 'PL Sample Tools',
    description: 'Sample product. Shower-safe detangling comb. Placeholder description.',
    categoryId: 'cat-combs',
    priceBds: 6.5,
    salePriceBds: null,
    stockQty: 25,
    featured: false,
    images: img(13),
    variations: [],
  }),
  p({
    id: 'p14',
    name: 'Boar Bristle Edge Brush (SAMPLE)',
    brand: 'PL Sample Tools',
    description: 'Sample product. Dual-sided edge and styling brush. Placeholder description.',
    categoryId: 'cat-combs',
    priceBds: 8.0,
    salePriceBds: null,
    stockQty: 18,
    featured: false,
    images: img(14),
    variations: [],
  }),

  // 8. Hair Accessories
  p({
    id: 'p15',
    name: 'Satin Scrunchie 5-Pack (SAMPLE)',
    brand: 'PL Sample Accessories',
    description: 'Sample product. Assorted satin scrunchies. Placeholder description.',
    categoryId: 'cat-accessories',
    priceBds: 9.0,
    salePriceBds: null,
    stockQty: 30,
    featured: false,
    images: img(15),
    variations: [],
  }),
  p({
    id: 'p16',
    name: 'Metal Snap Clips 12-Pack (SAMPLE)',
    brand: 'PL Sample Accessories',
    description: 'Sample product. Non-slip snap clips, mixed colours. Placeholder description.',
    categoryId: 'cat-accessories',
    priceBds: 7.5,
    salePriceBds: null,
    stockQty: 3,
    featured: false,
    images: img(16),
    variations: [],
  }),

  // 9. Men's Grooming
  p({
    id: 'p17',
    name: 'Beard Oil 30ml (SAMPLE)',
    brand: 'PL Sample Grooming',
    description: 'Sample product. Conditioning beard oil, cedarwood scent. Placeholder description.',
    categoryId: 'cat-mens',
    priceBds: 19.0,
    salePriceBds: null,
    stockQty: 10,
    featured: true,
    images: img(17),
    variations: [],
  }),
  p({
    id: 'p18',
    name: 'Wave Pomade 100ml (SAMPLE)',
    brand: 'PL Sample Grooming',
    description: 'Sample product. Medium-hold wave pomade. Placeholder description.',
    categoryId: 'cat-mens',
    priceBds: 15.5,
    salePriceBds: null,
    stockQty: 14,
    featured: false,
    images: img(18),
    variations: [],
  }),

  // 10. Other Beauty Essentials
  p({
    id: 'p19',
    name: 'Lash Adhesive Clear 5g (SAMPLE)',
    brand: 'PL Sample Beauty',
    description: 'Sample product. Latex-free clear lash glue. Placeholder description.',
    categoryId: 'cat-other',
    priceBds: 11.0,
    salePriceBds: null,
    stockQty: 16,
    featured: false,
    images: img(19),
    variations: [],
  }),
  p({
    id: 'p20',
    name: 'Edge Styling Razor Comb (SAMPLE)',
    brand: 'PL Sample Beauty',
    description: 'Sample product. Dual-edge styling razor comb. Placeholder description.',
    categoryId: 'cat-other',
    priceBds: 5.5,
    salePriceBds: null,
    stockQty: 22,
    featured: false,
    images: img(20),
    variations: [],
  }),
];
