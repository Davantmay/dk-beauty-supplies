import { getSupabase } from './supabase';
import { BUSINESS_NAME } from './brand';

export interface StoreSettings {
  business_name: string;
  whatsapp_number: string;
  announcement: string;
  contact_info: string;
  collection_address: string;
  collection_instructions: string;
  opening_hours: string;
  delivery_enabled: string; // 'true' | 'false'
  delivery_note: string;
  store_mode: string; // 'live' | 'coming_soon'
}

export const SETTINGS_KEYS = [
  'business_name',
  'whatsapp_number',
  'announcement',
  'contact_info',
  'collection_address',
  'collection_instructions',
  'opening_hours',
  'delivery_enabled',
  'delivery_note',
  'store_mode',
] as const;

export const DEFAULT_SETTINGS: StoreSettings = {
  business_name: BUSINESS_NAME,
  whatsapp_number: '',
  announcement: '',
  contact_info: '',
  collection_address: '',
  collection_instructions: '',
  opening_hours: '',
  delivery_enabled: 'true',
  delivery_note: '',
  store_mode: 'live',
};

/** Read all storefront settings. Missing keys fall back to defaults. */
export async function getSettings(): Promise<StoreSettings> {
  const supabase = getSupabase();
  if (!supabase) return DEFAULT_SETTINGS;
  const { data, error } = await supabase
    .from('settings')
    .select('key,value')
    .in('key', SETTINGS_KEYS as unknown as string[]);
  if (error || !data) return DEFAULT_SETTINGS;
  const out = { ...DEFAULT_SETTINGS };
  for (const row of data as { key: keyof StoreSettings; value: string }[]) {
    if (row.key in out && typeof row.value === 'string') {
      out[row.key] = row.value;
    }
  }
  return applyEnvOverride(out);
}

/** PUBLIC_STORE_MODE=coming_soon force-gates the store without a DB change. */
function applyEnvOverride(s: StoreSettings): StoreSettings {
  if (import.meta.env.PUBLIC_STORE_MODE === 'coming_soon') s.store_mode = 'coming_soon';
  return s;
}
