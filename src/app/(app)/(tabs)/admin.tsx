import { useState } from 'react';
import { AdminModules, AdminOverview, AdminSeasonsList, AdminUsers } from '@/components/Admin';
import { AdminGymClaims } from '@/components/Clubs';
import { AdminGyms } from '@/components/Gyms';
import { ModerationQueue } from '@/components/Moderation';
import { Chips, Empty, Flash, H1, H2, Kicker, Screen } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { useFlash } from '@/lib/flash';
import { tx } from '@/lib/i18n';
import { useModules } from '@/lib/modules';

type Section = 'overview' | 'reports' | 'users' | 'seasons' | 'gyms' | 'modules';

/** Záložka Admin (jen v režimu Admin): přehled, nahlášení, uživatelé, sezóny, moduly (vlastník). */
export default function Admin() {
  const { level, active } = useAdmin();
  const [section, setSection] = useState<Section>('overview');
  const flash = useFlash();
  const { app } = useModules();
  if (!level || !active) return <Screen><Empty>{tx('Admin režim zapneš v Nastavení.')}</Empty></Screen>;
  const options: { value: Section; label: string }[] = [
    { value: 'overview', label: tx('Přehled') },
    { value: 'reports', label: tx('Nahlášení') },
    { value: 'users', label: tx('Uživatelé') },
    { value: 'seasons', label: tx('Sezóny') },
    { value: 'gyms', label: tx('Posilovny') },
    ...(level === 'owner' ? [{ value: 'modules' as Section, label: tx('Moduly') }] : []),
  ];
  return (
    <Screen>
      <Kicker>{level === 'owner' ? tx('Hlavní admin') : tx('Admin')}</Kicker>
      <H1>{tx('Admin')}</H1>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      <Chips options={options} value={section} onChange={setSection} />
      {section === 'overview' && <AdminOverview onReports={() => setSection('reports')} />}
      {section === 'reports' && <ModerationQueue />}
      {section === 'users' && <AdminUsers />}
      {section === 'seasons' && <AdminSeasonsList />}
      {section === 'gyms' && app.clubs && <><H2>{tx('Žádosti o převzetí')}</H2><AdminGymClaims /><H2>{tx('Navržené posilovny')}</H2></>}
      {section === 'gyms' && <AdminGyms />}
      {section === 'modules' && level === 'owner' && <AdminModules />}
    </Screen>
  );
}
