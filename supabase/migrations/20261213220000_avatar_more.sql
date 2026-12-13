-- Postava: víc obsahu a neutrálnější vzhled (13. 12. 2026).
-- Nové části postavy „build“ (stavba těla) a „face“ (tvar obličeje) – zdarma pro všechny.
-- Výchozí postava je teď vyrovnaná (bez širokých ramen do „V“) s oválným obličejem a jemným obočím;
-- dřív uložené postavy si aplikace kreslí po staru (široká ramena, hranatý obličej), dokud je člověk nezmění.
-- Kresbu má aplikace (src/components/avatarArt.ts), databáze zná jen klíč, část, cenu a úroveň.

alter table public.cosmetics drop constraint if exists cosmetics_slot_check;
alter table public.cosmetics add constraint cosmetics_slot_check
  check (slot in ('skin', 'build', 'face', 'hair', 'hair_color', 'beard', 'top', 'bg', 'acc'));

insert into public.cosmetics (key, slot, price, min_level, sort) values
  -- stavba těla a obličej (zdarma)
  ('build_even', 'build', 0, 1, 1), ('build_narrow', 'build', 0, 1, 2), ('build_v', 'build', 0, 1, 3),
  ('face_oval', 'face', 0, 1, 1), ('face_round', 'face', 0, 1, 2), ('face_square', 'face', 0, 1, 3),
  -- účesy
  ('hair_sidepart', 'hair', 0, 1, 9), ('hair_bob', 'hair', 0, 1, 10), ('hair_curly', 'hair', 30, 1, 11), ('hair_braids', 'hair', 50, 1, 12),
  -- barvy vlasů
  ('hc_purple', 'hair_color', 50, 1, 11), ('hc_platinum', 'hair_color', 60, 2, 12),
  -- oblečení
  ('top_stripes', 'top', 60, 1, 30), ('top_polo', 'top', 70, 1, 31), ('top_track', 'top', 110, 2, 32), ('top_rash', 'top', 140, 2, 33),
  -- doplňky
  ('acc_earrings', 'acc', 40, 1, 30), ('acc_towel', 'acc', 50, 1, 31), ('acc_beanie', 'acc', 60, 1, 32), ('acc_gloves', 'acc', 150, 2, 33),
  -- pozadí
  ('bg_beach', 'bg', 100, 2, 30), ('bg_mountains', 'bg', 100, 2, 31), ('bg_ring', 'bg', 150, 3, 32)
on conflict (key) do update set slot = excluded.slot, price = excluded.price, min_level = excluded.min_level, sort = excluded.sort;
