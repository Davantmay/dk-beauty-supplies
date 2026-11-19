import { getSupabase } from './supabase';
import { usingSampleData } from './catalog';

export interface DeliveryArea {
  id: number;
  area: string;
  /** null = "To Be Confirmed" */
  feeBds: number | null;
  enabled: boolean;
}

export interface CollectionWindow {
  id: number;
  dayOfWeek: number; // 0 = Sunday
  label: string; // e.g. "10:00 – 14:00"
  enabled: boolean;
}

/** Sample fulfilment config — all 11 Barbados parishes, fees TBC. */
const sampleAreas: DeliveryArea[] = [
  'Christ Church',
  'St. Michael',
  'St. James',
  'St. Peter',
  'St. Lucy',
  'St. Andrew',
  'St. Joseph',
  'St. John',
  'St. George',
  'St. Philip',
  'St. Thomas',
].map((area, i) => ({ id: i + 1, area, feeBds: null, enabled: true }));

/** Sample collection windows — Saturdays only, by arrangement. */
const sampleWindows: CollectionWindow[] = [
  { id: 1, dayOfWeek: 6, label: '10:00 – 12:00', enabled: true },
  { id: 2, dayOfWeek: 6, label: '14:00 – 16:00', enabled: true },
];

export async function getDeliveryAreas(): Promise<DeliveryArea[]> {
  const supabase = getSupabase();
  if (!supabase) return usingSampleData() ? sampleAreas.filter((a) => a.enabled) : [];
  const { data, error } = await supabase
    .from('delivery_areas')
    .select('*')
    .eq('enabled', true)
    .order('sort_order');
  if (error || !data) return [];
  return data.map((r) => ({ id: r.id, area: r.area, feeBds: r.fee_bds, enabled: r.enabled }));
}

export async function getCollectionWindows(): Promise<CollectionWindow[]> {
  const supabase = getSupabase();
  if (!supabase) return usingSampleData() ? sampleWindows.filter((w) => w.enabled) : [];
  const { data, error } = await supabase
    .from('collection_windows')
    .select('*')
    .eq('enabled', true)
    .order('day_of_week')
    .order('start_time');
  if (error || !data) return [];
  return data.map((r) => ({
    id: r.id,
    dayOfWeek: r.day_of_week,
    label: `${String(r.start_time).slice(0, 5)} – ${String(r.end_time).slice(0, 5)}`,
    enabled: r.enabled,
  }));
}

/** WhatsApp order number: DB setting → env → placeholder. Server-side only. */
export async function getWhatsAppNumber(): Promise<string> {
  const supabase = getSupabase();
  if (supabase) {
    const { data } = await supabase
      .from('settings')
      .select('value')
      .eq('key', 'whatsapp_number')
      .maybeSingle();
    if (data?.value) return data.value;
  }
  return import.meta.env.PUBLIC_WHATSAPP_NUMBER || '1246XXXXXXX';
}
