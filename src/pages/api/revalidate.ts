export const prerender = false;

import type { APIRoute } from 'astro';
import { catalogStatus, getProduct } from '../../lib/catalog';
import { effectivePriceBds } from '../../lib/types';

interface InLine {
  productId: string;
  variationId?: string;
}

/**
 * POST /api/revalidate
 * Body: { items: [{ productId, variationId? }] }
 * Returns the current catalogue state for each basket line so the
 * client can correct prices, clamp quantities to stock, and drop
 * products/variations that no longer exist.
 */
export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const lines: InLine[] = Array.isArray(body?.items) ? body.items.slice(0, 100) : [];

  const results = await Promise.all(
    lines.map(async (l) => {
      const p = await getProduct(String(l.productId));
      if (!p) {
        return { productId: l.productId, variationId: l.variationId ?? null, ok: false };
      }
      if (l.variationId) {
        const v = p.variations.find((v) => v.id === l.variationId);
        if (!v) {
          return { productId: l.productId, variationId: l.variationId, ok: false };
        }
        return {
          productId: l.productId,
          variationId: l.variationId,
          ok: true,
          name: p.name,
          variantLabel: Object.entries(v.attributes)
            .map(([k, val]) => `${k}: ${val}`)
            .join(' • '),
          unitPriceBds: effectivePriceBds(p) + Number(v.priceDeltaBds ?? 0),
          maxQty: v.stockQty,
          image: p.images[0] ?? null,
        };
      }
      return {
        productId: l.productId,
        variationId: null,
        ok: true,
        name: p.name,
        variantLabel: null,
        unitPriceBds: effectivePriceBds(p),
        maxQty: p.stockQty,
        image: p.images[0] ?? null,
      };
    }),
  );

  const status = catalogStatus();
  return new Response(
    JSON.stringify({ catalogue: status, lines: results }),
    { headers: { 'content-type': 'application/json' } },
  );
};
