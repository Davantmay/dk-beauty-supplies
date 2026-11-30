/**
 * Single source of truth for the storefront brand identity.
 * The configured settings.business_name (Supabase) is authoritative for
 * runtime copy such as WhatsApp messages; this constant is the build-time
 * fallback so titles, alts and labels don't scatter the name across files.
 */
export const BUSINESS_NAME = 'D&K Beauty Supplies';
export const BUSINESS_TAGLINE = 'Hair Care • Grooming • Beauty Essentials';
