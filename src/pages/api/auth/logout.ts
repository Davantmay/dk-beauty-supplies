export const prerender = false;

import type { APIRoute } from 'astro';
import { createSupabaseServer } from '../../../lib/admin';

export const POST: APIRoute = async (context) => {
  const supabase = createSupabaseServer(context);
  if (supabase) {
    // Clears the session cookies via setAll and signs out remotely.
    await supabase.auth.signOut();
  }
  return context.redirect('/admin/login');
};
