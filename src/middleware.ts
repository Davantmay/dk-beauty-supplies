import { defineMiddleware } from 'astro:middleware';
import { getSettings } from './lib/settings';
import { getAdminSession } from './lib/admin';

/**
 * Coming Soon gate.
 *
 * When settings.store_mode === 'coming_soon', public storefront pages are
 * replaced by /coming-soon and public APIs return 403 — unless the request
 * carries a valid administrator session (admin_users allowlist), in which
 * case the full store remains accessible for testing and a preview banner
 * is shown (Astro.locals.previewMode).
 *
 * Admin pages, admin/auth APIs and static assets are never gated.
 * In 'live' mode this middleware adds one tiny cached settings read.
 */

let modeCache: { mode: string; at: number } | null = null;
async function storeMode(): Promise<string> {
  if (modeCache && Date.now() - modeCache.at < 30_000) return modeCache.mode;
  const s = await getSettings();
  modeCache = { mode: s.store_mode || 'live', at: Date.now() };
  return modeCache.mode;
}

const STATIC_EXT =
  /\.(css|js|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|json|xml|txt|webmanifest)$/i;

const BYPASS_PREFIXES = [
  '/admin',
  '/api/admin',
  '/api/auth',
  '/_astro',
  '/brand',
  '/images',
  '/favicon',
  '/coming-soon',
];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const p = ctx.url.pathname;
  if (BYPASS_PREFIXES.some((pre) => p === pre || p.startsWith(pre + '/')) || STATIC_EXT.test(p)) {
    return next();
  }

  if ((await storeMode()) !== 'coming_soon') return next();

  // Only allow through with a verified administrator session.
  const hasSessionCookie = (ctx.request.headers.get('cookie') ?? '').includes('sb-');
  if (hasSessionCookie) {
    const session = await getAdminSession(ctx);
    if (session) {
      ctx.locals.previewMode = true;
      return next();
    }
  }

  if (p.startsWith('/api/')) {
    return new Response(
      JSON.stringify({ error: 'store_closed', message: 'The shop is not open yet.' }),
      { status: 403, headers: { 'content-type': 'application/json' } },
    );
  }
  return ctx.rewrite('/coming-soon');
});
