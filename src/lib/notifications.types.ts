import { tx } from './i18n';
export type PermState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export type StreakInput = { enabled: boolean; workoutsThisWeek: number; streakWeeks: number };

/** Druhy upozornění (klíče v profiles.notify_prefs; chybějící = zapnuto) */
export type NotifyKind = 'sessions' | 'reminders' | 'requests' | 'badges' | 'challenges' | 'streak' | 'recap' | 'friends' | 'social' | 'messages' | 'activity' | 'clubs' | 'gym_news' | 'gym_reminders' | 'classes' | 'pt' | 'gym_issues' | 'gym_rewards' | 'coach';

/** Druh upozornění → modul, ke kterému patří (vypnutý modul = upozornění se nenabízí ani nechodí) */
export const KIND_MODULE: Partial<Record<NotifyKind, 'trainers' | 'gamification' | 'social' | 'clubs'>> = {
  sessions: 'trainers', reminders: 'trainers', requests: 'trainers', activity: 'trainers', coach: 'trainers',
  badges: 'gamification', challenges: 'gamification', streak: 'gamification', recap: 'gamification',
  friends: 'social', social: 'social', messages: 'social',
  clubs: 'clubs', gym_news: 'clubs', gym_reminders: 'clubs', classes: 'clubs', pt: 'clubs', gym_issues: 'clubs', gym_rewards: 'clubs',
};

export const NOTIFY_KINDS: { key: NotifyKind; label: string; hint: string; roles: ('trainer' | 'client')[] }[] = [
  { key: 'sessions', get label() { return tx('Termíny'); }, get hint() { return tx('nový návrh, potvrzení, odmítnutí, zrušení'); }, roles: ['trainer', 'client'] },
  { key: 'reminders', get label() { return tx('Připomínky termínů'); }, get hint() { return tx('den předem a hodinu před potvrzeným termínem'); }, roles: ['trainer', 'client'] },
  { key: 'requests', get label() { return tx('Žádosti o trénink'); }, get hint() { return tx('nová žádost / trenér tě přijal'); }, roles: ['trainer', 'client'] },
  { key: 'coach', get label() { return tx('Komentáře k tréninkům'); }, get hint() { return tx('trenér okomentoval tvůj trénink / klient odpověděl'); }, roles: ['trainer', 'client'] },
  { key: 'badges', get label() { return tx('Odznaky a pochvaly'); }, get hint() { return tx('pochvala od trenéra, splněný cíl, nový odznak'); }, roles: ['client'] },
  { key: 'badges', get label() { return tx('Nové odznaky'); }, get hint() { return tx('nový trenérský odznak (Mentor, Plný kalendář…)'); }, roles: ['trainer'] },
  { key: 'challenges', get label() { return tx('Nové výzvy'); }, get hint() { return tx('trenér vyhlásil výzvu'); }, roles: ['client'] },
  { key: 'streak', get label() { return tx('Připomínka série'); }, get hint() { return tx('v neděli v 17:00, když ti chybí trénink do série'); }, roles: ['client'] },
  { key: 'recap', get label() { return tx('Shrnutí týdne'); }, get hint() { return tx('v neděli v 19:00: tréninky, rekordy, XP'); }, roles: ['client'] },
  { key: 'friends', get label() { return tx('Přátelé'); }, get hint() { return tx('nová žádost o přátelství a její přijetí'); }, roles: ['client'] },
  { key: 'messages', get label() { return tx('Zprávy'); }, get hint() { return tx('nová zpráva od přítele'); }, roles: ['client'] },
  { key: 'social', get label() { return tx('Reakce a komentáře'); }, get hint() { return tx('na tvoje příspěvky; i když moderátor něco skryje'); }, roles: ['client'] },
  { key: 'classes', get label() { return tx('Lekce'); }, get hint() { return tx('připomínka 2 h předem, uvolněné místo, zrušená lekce'); }, roles: ['trainer', 'client'] },
  { key: 'pt', get label() { return tx('Osobní tréninky'); }, get hint() { return tx('žádost, potvrzení, zrušení, připomínka 2 h předem'); }, roles: ['trainer', 'client'] },
  { key: 'gym_rewards', get label() { return tx('Odměny z posilovny'); }, get hint() { return tx('poukaz za věrnost, když posilovna odměny vyhlásí'); }, roles: ['trainer', 'client'] },
  { key: 'gym_issues', get label() { return tx('Nahlášené závady'); }, get hint() { return tx('když posilovna řeší nebo opraví, co jsi nahlásil/a'); }, roles: ['trainer', 'client'] },
  { key: 'gym_news', get label() { return tx('Novinky z mé posilovny'); }, get hint() { return tx('když tvoje posilovna napíše novinku nebo vyhlásí výzvu'); }, roles: ['trainer', 'client'] },
  { key: 'gym_reminders', get label() { return tx('Připomínky z posilovny'); }, get hint() { return tx('permanentka brzy končí, dlouho jsi nebyl/a (když je posilovna zapne)'); }, roles: ['trainer', 'client'] },
  { key: 'clubs', get label() { return tx('Správa posilovny'); }, get hint() { return tx('ověření posilovny a pozvánky do jejího týmu'); }, roles: ['trainer', 'client'] },
  { key: 'activity', get label() { return tx('Aktivita klientů'); }, get hint() { return tx('klient splnil výzvu nebo získal zlatý odznak'); }, roles: ['trainer'] },
];

export const prefOn = (prefs: Record<string, unknown> | null | undefined, k: NotifyKind) => prefs?.[k] !== false;
