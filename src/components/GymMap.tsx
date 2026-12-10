/**
 * Mapa posiloven (MapLibre, nativní – jen v APK od 0.6.0). Styl ve vzhledu aplikace: `gymMapStyle()`.
 * Shluky podle přiblížení, oranžové posilovny, moje posilovna tmavá s oranžovým okrajem, posilovny přátel s tmavým okrajem.
 * „Kde jsem“ – poloha telefonu jen na vyžádání (přesná i přibližná stačí), nikam se neukládá.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Camera, GeoJSONSource, Layer, LocationManager, Map, UserLocation,
  type CameraRef, type GeoJSONSourceRef, type PressEventWithFeatures,
} from '@maplibre/maplibre-react-native';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { type NativeSyntheticEvent, PermissionsAndroid, Platform, Pressable, Text, View } from 'react-native';
import { Button, P } from '@/components/ui';
import { fmtNum } from '@/lib/format';
import { distKm, openInMaps, type MapGym } from '@/lib/gyms';
import { tx } from '@/lib/i18n';
import { CZ_VIEW, gymMapStyle } from '@/lib/mapStyle';
import { box, colors, fonts } from '@/theme';

async function askLocation(): Promise<boolean> {
  if (Platform.OS !== 'android') return LocationManager.requestPermissions();
  const r = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION, PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]);
  return Object.values(r).some(v => v === PermissionsAndroid.RESULTS.GRANTED);   // přibližná poloha stačí
}

export function GymMap({ gyms }: { gyms: MapGym[] }) {
  const cam = useRef<CameraRef>(null);
  const src = useRef<GeoJSONSourceRef>(null);
  const style = useMemo(() => gymMapStyle(), []);
  const [sel, setSel] = useState<MapGym | null>(null);
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const data = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: gyms.map(g => ({ type: 'Feature', id: g.id, geometry: { type: 'Point', coordinates: [g.lon, g.lat] },
      properties: { id: g.id, name: g.name, home: g.home, friends: g.friends } })),
  }), [gyms]);
  const near = useMemo(() => (me
    ? gyms.map(g => ({ g, d: distKm(me.lat, me.lon, g.lat, g.lon) })).sort((a, b) => a.d - b.d).slice(0, 3)
    : []), [gyms, me]);

  async function onPress(e: NativeSyntheticEvent<PressEventWithFeatures>) {
    const f = e.nativeEvent.features?.[0];
    if (!f || f.geometry.type !== 'Point') return;
    const center = f.geometry.coordinates as [number, number];
    const p = f.properties ?? {};
    if (p.cluster) {
      const zoom = await src.current?.getClusterExpansionZoom(Number(p.cluster_id)).catch(() => null);
      cam.current?.easeTo({ center, zoom: (zoom ?? 10) + 0.3, duration: 400 });
      return;
    }
    const g = gyms.find(x => x.id === p.id);
    if (g) { setSel(g); cam.current?.easeTo({ center, duration: 300 }); }
  }

  async function locate() {
    setMsg(null);
    try {
      if (!(await askLocation())) { setMsg(tx('Bez povolení polohy mapa neví, kde jsi. Povolíš ho v nastavení telefonu.')); return; }
      const pos = await LocationManager.getCurrentPosition();
      if (!pos) { setMsg(tx('Polohu se nepodařilo zjistit. Zkus to venku nebo se zapnutou polohou.')); return; }
      const here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      setMe(here); setSel(null);
      cam.current?.flyTo({ center: [here.lon, here.lat], zoom: 13, duration: 900 });
    } catch { setMsg(tx('Polohu se nepodařilo zjistit. Zkus to venku nebo se zapnutou polohou.')); }
  }

  const fab = { position: 'absolute' as const, right: 14, width: 48, height: 48, borderRadius: 24, alignItems: 'center' as const, justifyContent: 'center' as const,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line };
  return (
    <View style={{ flex: 1 }}>
      <Map style={{ flex: 1 }} mapStyle={style} logo={false} compass={false} attribution attributionPosition={{ bottom: 6, left: 8 }}
        onPress={() => setSel(null)}>
        <Camera ref={cam} initialViewState={CZ_VIEW} minZoom={5} maxZoom={18} />
        <GeoJSONSource id="gyms" ref={src} data={data} cluster clusterRadius={44} clusterMaxZoom={12} onPress={onPress}>
          <Layer id="gym-clusters" type="circle" filter={['has', 'point_count']}
            paint={{ 'circle-color': colors.bar, 'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 50, 24],
                     'circle-stroke-width': 2, 'circle-stroke-color': colors.accent }} />
          <Layer id="gym-cluster-count" type="symbol" filter={['has', 'point_count']}
            layout={{ 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }}
            paint={{ 'text-color': colors.onBar }} />
          <Layer id="gym-points" type="circle" filter={['!', ['has', 'point_count']]}
            paint={{ 'circle-color': ['case', ['get', 'home'], colors.bar, colors.accent],
                     'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, ['case', ['get', 'home'], 7, 5], 15, ['case', ['get', 'home'], 11, 9]],
                     'circle-stroke-width': ['case', ['any', ['get', 'home'], ['get', 'friends']], 3, 2],
                     'circle-stroke-color': ['case', ['get', 'home'], colors.accent, ['get', 'friends'], colors.bar, colors.surface] }} />
          <Layer id="gym-names" type="symbol" minzoom={13} filter={['!', ['has', 'point_count']]}
            layout={{ 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 1.1],
                      'text-max-width': 10, 'text-optional': true }}
            paint={{ 'text-color': colors.ink, 'text-halo-color': colors.bg, 'text-halo-width': 1.5 }} />
        </GeoJSONSource>
        {me && <UserLocation />}
      </Map>

      <Pressable onPress={locate} accessibilityRole="button" accessibilityLabel={tx('Kde jsem')} style={[fab, { top: 14 }]}>
        <Ionicons name="locate" size={22} color={colors.ink} />
      </Pressable>
      <Pressable onPress={() => { setSel(null); cam.current?.flyTo({ ...CZ_VIEW, duration: 700 }); }} accessibilityRole="button"
        accessibilityLabel={tx('Celá republika')} style={[fab, { top: 70 }]}>
        <Ionicons name="contract-outline" size={20} color={colors.ink} />
      </Pressable>

      {(sel || near.length > 0 || msg) && (
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: 28, ...box, padding: 14, gap: 6 }}>
          {msg ? <P small>{msg}</P> : null}
          {sel ? <>
            <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>{sel.name}</Text>
            <P small muted>{[sel.city, me ? tx('{d} km od tebe', { d: fmtNum(Math.round(distKm(me.lat, me.lon, sel.lat, sel.lon) * 10) / 10) }) : null].filter(Boolean).join(' · ')}</P>
            {(sel.home || sel.friends) && <P small style={{ color: colors.accentInk }}>{sel.home ? tx('Moje posilovna') : tx('Cvičí tu přítel')}</P>}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <Button small kind="primary" title={tx('Detail')} onPress={() => router.push({ pathname: '/gym/[id]', params: { id: sel.id } })} />
              <Button small title={tx('Navigovat')} onPress={() => { openInMaps({ name: sel.name, lat: sel.lat, lon: sel.lon, street: null, city: sel.city }); }} />
            </View>
          </> : near.length > 0 ? <>
            <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 1, color: colors.muted, textTransform: 'uppercase' }}>{tx('Nejblíž')}</Text>
            {near.map(({ g, d }) => (
              <Pressable key={g.id} onPress={() => { setSel(g); cam.current?.easeTo({ center: [g.lon, g.lat], zoom: 15, duration: 500 }); }}
                accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: g.home ? colors.bar : colors.accent, borderWidth: g.home ? 2 : 0, borderColor: colors.accent }} />
                <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink }}>{g.name}</Text>
                <P small muted>{tx('{d} km', { d: fmtNum(Math.round(d * 10) / 10) })}</P>
              </Pressable>
            ))}
          </> : null}
        </View>
      )}
    </View>
  );
}
