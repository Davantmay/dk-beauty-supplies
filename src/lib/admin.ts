import type { APIContext, AstroGlobal } from 'astro';
import { createServerClient, type SupabaseClient } from '@supabase/ssr';
import type { User } from '@supabase/supabase-js';

/**
 * Server-side Supabase Auth helpers for the admin area.
 *
 * Sessions live in httpOnly cookies via @supabase/ssr. All data access
 * in the admin area uses the administrator's OWN JWT, so every query is
 * authorised by the database's Row Level Security policies — the
 * service-role key is never used for admin reads/writes.
 */

type CookieContext = Pick<AstroGlobal, 'cookies'> | Pick<APIContext, 'cookies'>;

export function adminConfigured(): boolean {
  return Boolean(
    import.meta.env.PUBLIC_SUPABASE_URL && import.meta.env.PUBLIC_SUPABASE_ANON_KEY,
  );
}

/** Server client bound to the request's auth cookies (user-scoped). */
export function createSupabaseServer(ctx: CookieContext): SupabaseClient | null {
  const url = import.meta.env.PUBLIC_SUPABASE_URL;
  const anonKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createServerClient(url, anonKey, {
    cookies: {
      get(name) {
        return ctx.cookies.get(name)?.value;
      },
      set(name, value, options) {
        ctx.cookies.set(name, value, { path: '/', ...options });
      },
      remove(name, options) {
        ctx.cookies.delete(name, { path: '/', ...options });
      },
    },
  });
}

export interface AdminSession {
  user: User;
  /** User-scoped client — queries run under RLS as this user. */
  supabase: SupabaseClient;
}

/**
 * Verify the request belongs to a signed-in administrator.
 * Returns the session or null. Authentication alone is NOT enough —
 * the user's auth.uid() must appear in the admin_users allowlist.
 */
export async function getAdminSession(ctx: CookieContext): Promise<AdminSession | null> {
  const supabase = createSupabaseServer(ctx);
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // Allowed by the "admin read own admin row" RLS policy.
  const { data } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!data) return null;
  return { user, supabase };
}

/**
 * Guard for admin pages. Returns the AdminSession, or a Response the
 * page should return immediately (redirect to login / access denied).
 */
/**
 * Guard for /api/admin/* endpoints. Returns the AdminSession or null;
 * endpoints must respond 401 when null. RLS on each table performs the
 * second layer of authorisation with the user's own JWT.
 */
export async function requireAdminApi(
  ctx: Pick<APIContext, 'cookies'>,
): Promise<AdminSession | null> {
  return getAdminSession(ctx);
}

export async function requireAdmin(
  ctx: Pick<AstroGlobal, 'cookies' | 'redirect' | 'url' | 'request'>,
): Promise<AdminSession | Response> {
  if (!adminConfigured()) return ctx.redirect('/admin/login');

  const supabase = createSupabaseServer(ctx);
  if (!supabase) return ctx.redirect('/admin/login');

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    // A stale sb-* cookie with no valid session = expired session.
    const hadSession = (ctx.request.headers.get('cookie') ?? '').includes('sb-');
    return ctx.redirect(`/admin/login${hadSession ? '?expired=1' : ''}`);
  }

  // Authentication alone is not authorisation: the user must be in the
  // admin_users allowlist (enforced by RLS on the table itself).
  const { data } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!data) {
    return ctx.redirect('/admin/login?denied=1');
  }
  return { user, supabase };
}
