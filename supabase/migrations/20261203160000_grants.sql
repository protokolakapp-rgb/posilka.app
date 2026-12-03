-- =========================================================
-- Posilka – výslovná oprávnění pro Data API
-- Nové projekty Supabase (od 30. 5. 2026) už novým tabulkám nedávají přístup automaticky,
-- bez těchto GRANTů aplikace hlásí „permission denied for table …“.
-- Co kdo smí vidět a měnit dál hlídají pravidla RLS z předchozí migrace.
-- Jde spustit opakovaně.
-- =========================================================

grant usage on schema public to authenticated;

-- profily: čtení, založení vlastního; měnit jde jen jméno, kontakt a cíl (zbytek přes funkce)
grant select, insert on public.profiles to authenticated;
grant update (name, contact, goal) on public.profiles to authenticated;

-- tréninky a měření
grant select, insert, delete on public.workouts to authenticated;
grant select, insert, delete on public.measurements to authenticated;

-- termíny: čtení a návrh; stav se mění jen přes set_session_status()
grant select, insert on public.sessions to authenticated;

-- pomocné funkce volané z pravidel RLS
grant execute on function public.my_trainer_id() to authenticated;
grant execute on function public.is_my_client(uuid) to authenticated;
grant execute on function public.can_access_client(uuid) to authenticated;

-- funkce volané z aplikace (pro jistotu znovu)
grant execute on function public.join_trainer(text) to authenticated;
grant execute on function public.update_client_plan(uuid, text, text) to authenticated;
grant execute on function public.set_session_status(uuid, text) to authenticated;
