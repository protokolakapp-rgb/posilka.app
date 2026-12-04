export type PermState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export type StreakInput = { enabled: boolean; workoutsThisWeek: number; streakWeeks: number };

/** Druhy upozornění (klíče v profiles.notify_prefs; chybějící = zapnuto) */
export type NotifyKind = 'sessions' | 'reminders' | 'requests' | 'badges' | 'challenges' | 'streak' | 'activity';

export const NOTIFY_KINDS: { key: NotifyKind; label: string; hint: string; roles: ('trainer' | 'client')[] }[] = [
  { key: 'sessions', label: 'Termíny', hint: 'nový návrh, potvrzení, odmítnutí, zrušení', roles: ['trainer', 'client'] },
  { key: 'reminders', label: 'Připomínky termínů', hint: 'den předem a hodinu před potvrzeným termínem', roles: ['trainer', 'client'] },
  { key: 'requests', label: 'Žádosti o trénink', hint: 'nová žádost / trenér tě přijal', roles: ['trainer', 'client'] },
  { key: 'badges', label: 'Odznaky a pochvaly', hint: 'pochvala od trenéra, splněný cíl, nový odznak', roles: ['client'] },
  { key: 'badges', label: 'Nové odznaky', hint: 'nový trenérský odznak (Mentor, Plný kalendář…)', roles: ['trainer'] },
  { key: 'challenges', label: 'Nové výzvy', hint: 'trenér vyhlásil výzvu', roles: ['client'] },
  { key: 'streak', label: 'Připomínka série', hint: 'v neděli v 17:00, když ti chybí trénink do série', roles: ['client'] },
  { key: 'activity', label: 'Aktivita klientů', hint: 'klient splnil výzvu nebo získal zlatý odznak', roles: ['trainer'] },
];

export const prefOn = (prefs: Record<string, unknown> | null | undefined, k: NotifyKind) => prefs?.[k] !== false;
