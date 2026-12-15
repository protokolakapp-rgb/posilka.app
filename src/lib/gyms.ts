/**
 * Posilovny (modul social): seznam z OpenStreetMap + doplněné lidmi, moje posilovna, přátelé, hodnocení, vybavení.
 * Všechno přes RPC v 20261210234500_gyms.sql – tabulky nejdou z aplikace číst.
 * Mapa se špendlíky přijde s novým APK; teď „Otevřít v mapách“ (Mapy.cz / Google Maps v telefonu).
 */
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { tx } from './i18n';
import type { PartnerAd } from './partners';
import { supabase } from './supabase';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type Gym = {
  id: string; name: string; city: string | null; street: string | null; lat: number | null; lon: number | null;
  source: 'osm' | 'user'; status: 'active' | 'pending';
  rating: number | null; ratings: number; friends: number; home: boolean;
  /** ověřená posilovna (modul clubs) */
  verified?: boolean;
  /** účet posilovny v testovacím režimu (štítek TEST) */
  test?: boolean;
};
export type GymFriend = { id: string; name: string; nick: string | null; avatar: string | null };
export type GymDetail = Gym & {
  website: string | null; opening_hours: string | null; my_rating: number | null;
  equipment: Partial<Record<EquipmentKey, number>>; my_equipment: EquipmentKey[];
  friend_list: GymFriend[]; members: number | null; partner_ads: PartnerAd[];
};
export type PendingGym = { id: string; name: string; city: string | null; street: string | null; created_at: string; author: { id: string; name: string; nick: string | null } | null };

export type EquipmentKey = 'rack' | 'platform' | 'heavy_db' | 'machines' | 'cables' | 'cardio' | 'functional'
  | 'showers' | 'sauna' | 'parking' | 'nonstop' | 'women';

export const EQUIPMENT: { key: EquipmentKey; icon: IconName; label: string }[] = [
  { key: 'rack', icon: 'barbell', get label() { return tx('Klec / rack'); } },
  { key: 'platform', icon: 'square', get label() { return tx('Platforma na mrtvý tah'); } },
  { key: 'heavy_db', icon: 'barbell-outline', get label() { return tx('Jednoručky nad 40 kg'); } },
  { key: 'machines', icon: 'construct', get label() { return tx('Stroje'); } },
  { key: 'cables', icon: 'git-network', get label() { return tx('Kladky'); } },
  { key: 'cardio', icon: 'bicycle', get label() { return tx('Kardio'); } },
  { key: 'functional', icon: 'fitness', get label() { return tx('Funkční zóna'); } },
  { key: 'showers', icon: 'water', get label() { return tx('Sprchy'); } },
  { key: 'sauna', icon: 'flame', get label() { return tx('Sauna'); } },
  { key: 'parking', icon: 'car', get label() { return tx('Parkování'); } },
  { key: 'nonstop', icon: 'time', get label() { return tx('Nonstop'); } },
  { key: 'women', icon: 'woman', get label() { return tx('Dámská zóna'); } },
];

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const gymsSearch = (q: string) => rpc<Gym[]>('gyms_search', { p_q: q.trim() || null });
export const gymDetail = (id: string) => rpc<GymDetail>('gym_detail', { p_id: id });
export const setHomeGym = (id: string | null) => rpc<void>('set_home_gym', { p_id: id });
export const personGym = (id: string) => rpc<{ id: string; name: string; city: string | null } | null>('person_gym', { p_user: id });
export const gymRate = (id: string, stars: number | null) => rpc<void>('gym_rate', { p_id: id, p_stars: stars });
export const gymEquipmentToggle = (id: string, item: EquipmentKey) => rpc<void>('gym_equipment_toggle', { p_id: id, p_item: item });
export const gymSuggest = (g: { name: string; city: string; street: string }) =>
  rpc<string>('gym_suggest', { p_name: g.name, p_city: g.city, p_street: g.street });
export const adminGymsPending = () => rpc<PendingGym[]>('admin_gyms_pending');
export const adminGymReview = (id: string, ok: boolean) => rpc<void>('admin_gym_review', { p_id: id, p_ok: ok });

export const gymAddress = (g: Pick<Gym, 'street' | 'city'>) => [g.street, g.city].filter(Boolean).join(', ');

/** Otevře posilovnu v mapách telefonu (Android: výběr aplikace – Mapy.cz, Google Maps…), jinak v Mapy.cz */
export function openInMaps(g: Pick<Gym, 'name' | 'lat' | 'lon' | 'street' | 'city'>) {
  const label = encodeURIComponent(g.name);
  if (g.lat != null && g.lon != null) {
    if (Platform.OS === 'android') return Linking.openURL(`geo:${g.lat},${g.lon}?q=${g.lat},${g.lon}(${label})`);
    return Linking.openURL(`https://mapy.cz/zakladni?x=${g.lon}&y=${g.lat}&z=17&source=coor&id=${g.lon}%2C${g.lat}`);
  }
  const q = encodeURIComponent([g.name, g.street, g.city].filter(Boolean).join(', '));
  if (Platform.OS === 'android') return Linking.openURL(`geo:0,0?q=${q}`);
  return Linking.openURL(`https://mapy.cz/zakladni?q=${q}`);
}

/** Posilovna na mapě: [id, název, obec, lat, lon, moje?, cvičí tu přítel?] (gyms_map – kompaktní pro celou ČR) */
export type MapGym = { id: string; name: string; city: string | null; lat: number; lon: number; home: boolean; friends: boolean };
export async function gymsMap(): Promise<MapGym[]> {
  const rows = await rpc<[string, string, string | null, number, number, boolean, boolean][]>('gyms_map');
  return rows.map(([id, name, city, lat, lon, home, friends]) => ({ id, name, city, lat: Number(lat), lon: Number(lon), home, friends }));
}

/** Vzdálenost v km (na pár desítek km stačí rovinná aproximace) */
export function distKm(aLat: number, aLon: number, bLat: number, bLon: number) {
  const x = (bLon - aLon) * Math.cos(((aLat + bLat) / 2) * Math.PI / 180);
  return 111.32 * Math.sqrt((bLat - aLat) ** 2 + x ** 2);
}
