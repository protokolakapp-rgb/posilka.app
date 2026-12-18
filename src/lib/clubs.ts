/**
 * Účty posiloven (modul `clubs`, plán `docs/ucty-posiloven.md`): převzetí posilovny s IČO, oficiální profil, štítek Ověřeno.
 * Všechno přes RPC v `20261215100000_clubs.sql`; IČO dohledá Edge Function `ares` (veřejný rejstřík ARES).
 */
import { functionUrl, supabase } from './supabase';

export { icoValid } from './ico';

export type GymRole = 'owner' | 'manager' | 'trainer';
export type ClaimStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type GymOfficial = {
  description: string | null; opening_hours: string | null; prices: string | null; phone: string | null; email: string | null;
  website: string | null; instagram: string | null; facebook: string | null; company: string | null; ico: string | null;
  verified_at: string; updated_at: string;
  /** testovací režim (hlavní admin, bez IČO) – štítek TEST */
  test?: boolean;
};
export type GymOfficialState = {
  official: GymOfficial | null;
  my_role: GymRole | null;
  my_claim: { id: string; status: ClaimStatus; reason: string | null; created_at: string } | null;
  can_claim: boolean;
  /** hlavní admin může posilovnu vzít do testovacího režimu */
  can_test?: boolean;
};
export type MyGyms = {
  staff: { id: string; name: string; city: string | null; role: GymRole; verified: boolean; test?: boolean }[];
  claims: { id: string; gym: { id: string; name: string; city: string | null }; status: ClaimStatus; reason: string | null; created_at: string }[];
  /** pozvánky do týmu posilovny (fáze 2; starší databáze je nevrací) */
  invites?: { gym: { id: string; name: string; city: string | null }; role: 'manager' | 'trainer'; by: string | null }[];
};
export type PersonMini = { id: string; name: string; nick: string | null; avatar: string | null };
export type GymTeam = {
  staff: (PersonMini & { role: GymRole })[];
  invites: (PersonMini & { role: 'manager' | 'trainer'; created_at: string })[];
  can_manage: boolean;
  my_role: GymRole | null;
};
/** Komu novinka jde: všichni (lidé s posilovnou jako svou + členové), členové, členové bez platné permanentky, členové, kteří 30 dní nepřišli */
export type NewsAudience = 'all' | 'members' | 'no_pass' | 'inactive';
export type GymNews = { id: string; gym_id: string; title: string; body: string | null; created_at: string; author: PersonMini | null; can_delete: boolean;
  audience?: NewsAudience; recipients?: number | null };
export type MyGymNews = { id: string; title: string; created_at: string; gym: { id: string; name: string } } | null;
export type AresResult = { found: false; ico: string } | {
  found: true; ico: string; name: string | null; address: string | null; active: boolean; since: string | null;
};
export type AdminClaim = {
  id: string; relation: 'owner' | 'operator'; ico: string; company: string | null; contact: string; note: string | null; created_at: string;
  gym: { id: string; name: string; city: string | null; street: string | null; website: string | null; status: string; source: string };
  user: { id: string; name: string; nick: string | null; email: string | null };
  managers: { name: string; role: GymRole }[];
  others: number;
};
export type ProfileFields = Pick<GymOfficial, 'description' | 'opening_hours' | 'prices' | 'phone' | 'email' | 'website' | 'instagram' | 'facebook'>;

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const gymOfficial = (id: string) => rpc<GymOfficialState>('gym_official', { p_id: id });

/** Živá obsazenost: `now`/`usual` zaokrouhleně na 5 (null = méně než 3 lidé), `hours` = obvykle po hodinách v tento den v týdnu */
export type GymLive = {
  enough: boolean; show: boolean; staff: boolean; can_edit: boolean; recent?: number;
  weekday?: number; now?: number | null; usual?: number | null; level?: 'quiet' | 'normal' | 'busy';
  quieter_at?: number | null; hours?: { h: number; n: number }[]; hour?: number;
} | null;
export const gymLive = (gym: string) => rpc<GymLive>('gym_live', { p_gym: gym });
export const gymLiveSet = (gym: string, on: boolean) => rpc<void>('gym_live_set', { p_gym: gym, p_on: on });
// Přehled i rozcestník chtějí totéž naráz – souběžná volání sdílí jeden dotaz
let myGymsFlight: Promise<MyGyms> | null = null;
export function myGyms() {
  if (!myGymsFlight) myGymsFlight = rpc<MyGyms>('my_gyms').finally(() => { myGymsFlight = null; });
  return myGymsFlight;
}
export const gymClaimCreate = (c: { gym: string; relation: 'owner' | 'operator'; ico: string; company: string | null; contact: string; note: string }) =>
  rpc<string>('gym_claim_create', { p_gym: c.gym, p_relation: c.relation, p_ico: c.ico, p_company: c.company, p_contact: c.contact, p_note: c.note });
export const gymClaimCancel = (id: string) => rpc<void>('gym_claim_cancel', { p_id: id });
export const gymProfileSave = (gym: string, p: ProfileFields) => rpc<void>('gym_profile_save', { p_gym: gym, p });
export const adminGymClaims = () => rpc<AdminClaim[]>('admin_gym_claims');
export const adminGymClaimDecide = (id: string, ok: boolean, reason?: string) =>
  rpc<void>('admin_gym_claim_decide', { p_id: id, p_ok: ok, p_reason: reason ?? null });

/** Firma podle IČO z ARES (přes Edge Function – ARES nemá CORS a z aplikace by šel jen nativně) */
export async function aresLookup(ico: string): Promise<AresResult> {
  const { data, error } = await supabase.functions.invoke('ares', { body: { ico: ico.replace(/\s/g, '') } });
  if (error) {
    // chybová hláška z funkce je česky v těle odpovědi
    const ctx = (error as { context?: Response }).context;
    const msg = ctx && typeof ctx.json === 'function' ? await ctx.json().then((j: { error?: string }) => j.error, () => null) : null;
    throw new Error(msg || 'ARES teď neodpovídá, zkus to za chvíli.');
  }
  return data as AresResult;
}

// ---------- fáze 2: tým a novinky ----------
export const gymTeam = (gym: string) => rpc<GymTeam>('gym_team', { p_gym: gym });
export const gymStaffInvite = (gym: string, nick: string, role: 'manager' | 'trainer') =>
  rpc<void>('gym_staff_invite', { p_gym: gym, p_nick: nick, p_role: role });
export const gymInviteCancel = (gym: string, user: string) => rpc<void>('gym_invite_cancel', { p_gym: gym, p_user: user });
export const gymInviteAnswer = (gym: string, ok: boolean) => rpc<void>('gym_invite_answer', { p_gym: gym, p_ok: ok });
export const gymStaffRemove = (gym: string, user: string) => rpc<void>('gym_staff_remove', { p_gym: gym, p_user: user });
export const gymNewsList = (gym: string) => rpc<GymNews[]>('gym_news_list', { p_gym: gym });
export const gymNewsCreate = (gym: string, title: string, body: string, audience: NewsAudience = 'all') =>
  rpc<string>('gym_news_create', { p_gym: gym, p_title: title, p_body: body, p_audience: audience });
export const gymNewsAudience = (gym: string) => rpc<Record<NewsAudience, number>>('gym_news_audience', { p_gym: gym });

/** Automatické připomínky členům (nastavuje majitel nebo správce) */
export type GymReminders = { pass_end: boolean; comeback: boolean; sent_30: { pass_end: number; comeback: number } };
export const gymReminders = (gym: string) => rpc<GymReminders>('gym_reminders', { p_gym: gym });
export const gymRemindersSave = (gym: string, passEnd: boolean, comeback: boolean) =>
  rpc<void>('gym_reminders_save', { p_gym: gym, p_pass_end: passEnd, p_comeback: comeback });
export const gymNewsDelete = (id: string) => rpc<void>('gym_news_delete', { p_id: id });
export const myGymNews = () => rpc<MyGymNews>('my_gym_news');
export const reportGymNews = (id: string, reason: string, note: string) =>
  rpc<void>('report_content', { p_kind: 'gym_news', p_id: id, p_reason: reason, p_note: note });

// ---------- fáze 3: rozvrh lekcí ----------
export type BookingStatus = 'booked' | 'waitlist';
export type ClassSession = {
  id: string; class_id: string; gym_id: string; starts_at: string; duration_min: number; capacity: number; title: string;
  room: string | null; cancelled: boolean; cancel_reason: string | null; trainer: PersonMini | null;
  booked: number; waitlist: number; my_status: BookingStatus | null; my_position: number | null;
  opens_at: string; cancel_until: string; can_manage: boolean;
  /** jednorázová akce (ne týdenní lekce) a její cena (text) */
  event?: boolean; price?: string | null;
  /** jen v my_classes / class_session_get */
  gym?: { id: string; name: string };
};
export type SessionDetail = ClassSession & {
  gym: { id: string; name: string }; description: string | null;
  /** moje docházka (null = nezapsáno), jde zapsat (od začátku do 14 dní), lekce skončila */
  my_attended?: boolean | null; attendance_open?: boolean; ended?: boolean;
  attendees: (PersonMini & { status: BookingStatus; attended?: boolean | null; noshows?: number })[] | null;
};
export type GymClass = {
  id: string; title: string; description: string | null; weekday: number; start_time: string; duration_min: number; capacity: number;
  room: string | null; book_days: number; cancel_hours: number; trainer: PersonMini | null; can_manage: boolean;
};
export type ClassInput = {
  title: string; description: string; trainer_id: string | null; weekday: number; start_time: string; duration_min: number;
  capacity: number; room: string; book_days: number; cancel_hours: number;
};

export const gymSchedule = (gym: string, from: string, days = 7) => rpc<ClassSession[]>('gym_schedule', { p_gym: gym, p_from: from, p_days: days });
export const classSessionGet = (id: string) => rpc<SessionDetail>('class_session_get', { p_id: id });
export const myClasses = () => rpc<ClassSession[]>('my_classes');

// ---------- jednorázové akce ----------
export type GymEvent = ClassSession & { description: string | null; cancel_hours: number };
export type EventInput = {
  title: string; description: string; trainer_id: string | null; day: string; time: string; duration_min: number;
  capacity: number; room: string; price: string; cancel_hours: number;
};
// ---------- tréninkové plány od posilovny ----------
export type PlanLevel = 'beginner' | 'intermediate' | 'advanced';
export type PlanExercise = { name: string; sets: number; reps: number; weight: number };
export type PlanDay = { name: string; exercises: PlanExercise[] };
export type GymPlan = {
  id: string; gym_id: string; title: string; description: string | null; level: PlanLevel; per_week: number; days: PlanDay[];
  copies: number; updated_at: string; author: PersonMini | null; can_edit: boolean;
};
export type PlanInput = { title: string; description: string; level: PlanLevel; per_week: number; days: PlanDay[] };
export const gymPlansList = (gym: string) => rpc<{ can_add: boolean; list: GymPlan[] }>('gym_plans_list', { p_gym: gym });
export const gymPlanSave = (gym: string, id: string | null, p: PlanInput) => rpc<string>('gym_plan_save', { p_gym: gym, p_id: id, p });
export const gymPlanDelete = (id: string) => rpc<void>('gym_plan_delete', { p_id: id });
export const gymPlanCopy = (id: string) => rpc<number>('gym_plan_copy', { p_id: id });

// ---------- věrnostní odměny ----------
export type RewardProgram = { id: string; title: string; every: number; have: number };
export type Voucher = { id: string; title: string; earned_at: string };
export type Rewards = { programs: RewardProgram[]; vouchers: Voucher[]; used: number };
export type GymReward = { id: string; title: string; every: number; created_at: string; earned: number; used: number };
export const myGymRewards = (gym: string) => rpc<Rewards>('my_gym_rewards', { p_gym: gym });
export const myVouchers = () => rpc<(Voucher & { gym: { id: string; name: string } })[]>('my_vouchers');
export const gymMemberRewards = (gym: string, user: string) => rpc<Rewards>('gym_member_rewards', { p_gym: gym, p_user: user });
export const gymVoucherUse = (id: string) => rpc<void>('gym_voucher_use', { p_id: id });
export const gymRewardsList = (gym: string) => rpc<{ can_edit: boolean; list: GymReward[] }>('gym_rewards_list', { p_gym: gym });
export const gymRewardSave = (gym: string, title: string, every: number) => rpc<string>('gym_reward_save', { p_gym: gym, p_title: title.trim(), p_every: every });
export const gymRewardEnd = (id: string) => rpc<void>('gym_reward_end', { p_id: id });

// ---------- nahlášení závady ----------
export type IssueCategory = 'equipment' | 'locker' | 'cleaning' | 'climate' | 'other';
export type IssueStatus = 'open' | 'progress' | 'resolved' | 'rejected';
export type GymIssue = {
  id: string; category: IssueCategory; what: string; note: string | null; status: IssueStatus; staff_note: string | null;
  created_at: string; updated_at: string; mine: boolean; followers: number; following: boolean;
  /** jen pro tým posilovny */
  user: PersonMini | null; handled_by: PersonMini | null;
};
export type GymIssuesPublic = { can_report: boolean; staff: boolean; open: GymIssue[]; mine: GymIssue[] };
export const gymIssuesPublic = (gym: string) => rpc<GymIssuesPublic>('gym_issues_public', { p_gym: gym });
export const gymIssueCreate = (gym: string, category: IssueCategory, what: string, note: string) =>
  rpc<string>('gym_issue_create', { p_gym: gym, p_category: category, p_what: what.trim(), p_note: note.trim() || null });
export const gymIssueFollow = (id: string) => rpc<boolean>('gym_issue_follow', { p_id: id });
export const gymIssuesStaff = (gym: string) => rpc<GymIssue[]>('gym_issues_staff', { p_gym: gym });
export const gymIssueUpdate = (id: string, status: IssueStatus, note?: string) =>
  rpc<void>('gym_issue_update', { p_id: id, p_status: status, p_note: note?.trim() || null });

export const gymEvents = (gym: string) => rpc<GymEvent[]>('gym_events', { p_gym: gym });
export const myGymEvents = () => rpc<(ClassSession & { gym: { id: string; name: string } })[]>('my_gym_events');
export const gymEventSave = (gym: string, id: string | null, p: EventInput) => rpc<string>('gym_event_save', { p_gym: gym, p_id: id, p });
export const classBook = (id: string) => rpc<BookingStatus>('class_book', { p_id: id });
export const classCancel = (id: string) => rpc<void>('class_cancel', { p_id: id });
export const gymClassesList = (gym: string) => rpc<GymClass[]>('gym_classes_list', { p_gym: gym });
export const gymClassSave = (gym: string, id: string | null, p: ClassInput) => rpc<string>('gym_class_save', { p_gym: gym, p_id: id, p });
export const classSessionCancel = (id: string, reason: string) => rpc<void>('class_session_cancel', { p_id: id, p_reason: reason || null });
export const gymClassDelete = (id: string) => rpc<void>('gym_class_delete', { p_id: id });

// ---------- docházka a pravidlo proti absencím ----------
export const classAttendanceSet = (session: string, user: string, attended: boolean | null) =>
  rpc<void>('class_attendance_set', { p_session: session, p_user: user, p_attended: attended });
export const classAttendanceRestAbsent = (session: string) => rpc<number>('class_attendance_rest_absent', { p_session: session });
export type ClassStanding = { noshows: number; limit: number | null; days: number; blocked_until: string | null } | null;
export const myClassStanding = (gym: string) => rpc<ClassStanding>('my_class_standing', { p_gym: gym });
export type ClassRules = { noshow_limit: number | null; noshow_days: number; can_edit: boolean; blocked: number };
export const gymClassRules = (gym: string) => rpc<ClassRules>('gym_class_rules', { p_gym: gym });
export const gymClassRulesSave = (gym: string, limit: number | null, days: number) =>
  rpc<void>('gym_class_rules_save', { p_gym: gym, p_limit: limit, p_days: days });

// ---------- fáze 4: členové a permanentky ----------
export type GymPass = {
  id: string; kind: 'entries' | 'time'; title: string; entries_total: number | null; entries_left: number | null;
  valid_from: string; valid_until: string | null; note: string | null; created_at: string; active: boolean; cancelled: boolean;
  /** platí ve všech pobočkách sítě */
  network?: boolean;
  /** permanentka z jiné pobočky sítě (název té pobočky) */
  from_gym?: string | null;
};
export type Visit = { at: string; pass: string | null };
export type Membership = { status: 'pending' | 'active' | null; joined_at?: string | null; token?: string | null; passes?: GymPass[]; visits?: Visit[] } | null;
export type MyMembership = { gym: { id: string; name: string; city: string | null }; status: 'pending' | 'active'; passes: GymPass[] };
export type Member = PersonMini & { status: 'pending' | 'active'; joined_at: string | null; created_at: string; last_visit: string | null; passes: GymPass[] };
export type MembersList = { members: Member[]; pending: Member[]; count: number; today: number; join_code: string | null; can_sell: boolean };
export type MemberDetail = Member & { visits: Visit[]; can_sell: boolean };
export type CheckinResult = Member & { result: 'ok' | 'no_pass' | 'again'; saved?: boolean; pass: { title: string; kind: 'entries' | 'time'; entries_left: number | null; valid_until: string | null; from_gym?: string | null } | null };
export type PassInput = { kind: 'entries' | 'time'; title: string; entries?: number; valid_from?: string; valid_until?: string; note?: string; network?: boolean };

/** QR členské karty a QR posilovny na recepci */
export const memberQr = (token: string) => `posilka://clen/${token}`;
export const gymJoinQr = (code: string) => `posilka://posilovna/${code}`;
export const parseGymJoin = (raw: string) => {
  const m = /^posilka:\/\/posilovna\/([A-Z2-9]{8})$/i.exec(raw.trim());
  return m ? m[1].toUpperCase() : null;
};
export const parseMemberQr = (raw: string) => {
  const m = /^posilka:\/\/clen\/([0-9a-f]{32})$/.exec(raw.trim());
  return m ? m[1] : null;
};

export const gymMembership = (gym: string) => rpc<Membership>('gym_membership', { p_gym: gym });
export const myMemberships = () => rpc<MyMembership[]>('my_memberships');
export const gymMemberRequest = (gym: string) => rpc<'pending' | 'active'>('gym_member_request', { p_gym: gym });
export const gymMemberJoinCode = (code: string) => rpc<string>('gym_member_join_code', { p_code: code });
export const gymMemberLeave = (gym: string) => rpc<void>('gym_member_leave', { p_gym: gym });
export const gymMembersList = (gym: string, q?: string) => rpc<MembersList>('gym_members_list', { p_gym: gym, p_q: q || null });
export const gymMemberGet = (gym: string, user: string) => rpc<MemberDetail>('gym_member_get', { p_gym: gym, p_user: user });
export const gymMemberDecide = (gym: string, user: string, ok: boolean) => rpc<void>('gym_member_decide', { p_gym: gym, p_user: user, p_ok: ok });
export const gymMemberRemove = (gym: string, user: string) => rpc<void>('gym_member_remove', { p_gym: gym, p_user: user });
export const gymJoinCode = (gym: string, fresh = false) => rpc<string>('gym_join_code', { p_gym: gym, p_new: fresh });
export const gymPassAdd = (gym: string, user: string, p: PassInput) => rpc<string>('gym_pass_add', { p_gym: gym, p_user: user, p });
export const gymPassCancel = (id: string) => rpc<void>('gym_pass_cancel', { p_id: id });
export const gymCheckin = (gym: string, a: { token?: string; user?: string }) =>
  rpc<CheckinResult>('gym_checkin', { p_gym: gym, p_token: a.token ?? null, p_user: a.user ?? null });
// ---------- samoobslužný vstup ----------
/** QR u dveří posilka://vstup/<posilovna>/<kód> (kód se mění každých 30 s) */
export const parseDoorQr = (raw: string) => {
  const m = /^posilka:\/\/vstup\/([0-9a-f-]{36})\/([0-9a-f]{10})$/.exec(raw.trim());
  return m ? { gym: m[1], code: m[2] } : null;
};
export const gymKioskCheckin = (gym: string, token: string) => rpc<CheckinResult>('gym_kiosk_checkin', { p_gym: gym, p_token: token });
export const gymDoorCode = (gym: string) => rpc<{ code: string; url: string; valid_s: number }>('gym_door_code', { p_gym: gym });
export const gymSelfCheckin = (gym: string, code: string) => rpc<CheckinResult>('gym_self_checkin', { p_gym: gym, p_code: code });
export const gymDoorSettings = (gym: string) => rpc<{ self_checkin: boolean; can_edit: boolean; today_self: number }>('gym_door_settings', { p_gym: gym });
export const gymDoorSet = (gym: string, on: boolean) => rpc<void>('gym_door_set', { p_gym: gym, p_on: on });
export const gymSelfCheckinOn = (gym: string) => rpc<boolean>('gym_self_checkin_on', { p_gym: gym });

export const gymVisitsToday = (gym: string) => rpc<(PersonMini & { at: string; pass: string | null })[]>('gym_visits_today', { p_gym: gym });

// ---------- Režim Posilovna (20261215230000_gym_mode.sql) ----------
export type GymDashboard = {
  gym: { id: string; name: string; city: string | null };
  role: GymRole;
  members: number; visits_today: number; visits_week: number;
  last_visits: (PersonMini & { at: string; pass: string | null })[];
  /** jen majitel a správce */
  pending: PersonMini[] | null;
  sessions_today: ClassSession[];
  /** jen majitel a správce: časová končí do 7 dní / vstupová s posledním vstupem */
  expiring: (PersonMini & { title: string; kind: 'entries' | 'time'; valid_until: string | null; entries_left: number | null })[] | null;
  challenges: { id: string; title: string; kind: 'personal' | 'together'; ends_on: string; participants: number }[];
  last_news: string | null;
  invites: number | null;
  join_code: string | null;
};
export const gymDashboard = (gym: string) => rpc<GymDashboard>('gym_dashboard', { p_gym: gym });

/** Statistiky posilovny (souhrnná čísla, bez jmen členů). `passes` jen majitel a správce, trenér vidí jen svoje lekce. */
export type GymStatsDays = 7 | 30 | 90;
export type GymStats = {
  days: GymStatsDays; since: string; gym: string; role: GymRole;
  /** čísla za celou síť (`gym` = název sítě, `branches` = počet poboček) */
  network?: boolean; branches?: number;
  visits: { total: number; prev: number; people: number; daily: { day: string; n: number }[];
    heat: { wd: number; h: number; n: number }[]; by_hour: number[]; by_weekday: number[] };
  members: { active: number; pending: number; joined: number; ended: number;
    freq: { none: number; low: number; mid: number; high: number };
    weeks: { week: string; joined: number; ended: number }[] };
  passes: { active_time: number; active_entries: number; expiring: number; sold: number; no_pass: number; visits_with_pass: number } | null;
  classes: { held: number; cancelled: number; booked: number; occupancy: number | null; full: number; waitlist: number;
    list: { class_id: string; title: string; trainer: string | null; held: number; booked: number; occupancy: number | null; full: number; waitlist: number }[] };
  challenges: { count: number; people: number; completed: number };
};
export const gymStats = (gym: string, days: GymStatsDays, network = false) =>
  rpc<GymStats>('gym_stats', { p_gym: gym, p_days: days, p_network: network });
/** Docházka za období (proběhlé lekce, přihlášení): přišli / absence / nezapsáno; trenér jen svoje lekce */
export type AttendanceStats = {
  came: number; noshow: number; unmarked: number; rate: number | null; rule: number | null; can_edit: boolean;
  list: { class_id: string; title: string; came: number; noshow: number; unmarked: number }[];
};
export const gymAttendanceStats = (gym: string, days: GymStatsDays, network = false) =>
  rpc<AttendanceStats>('gym_attendance_stats', { p_gym: gym, p_days: days, p_network: network });

// ---------- testovací režim (hlavní admin, 20261216090000_gym_test_mode.sql) ----------
/** vzít posilovnu do správy bez IČO a schvalování (štítek TEST) */
export const adminGymTest = (gym: string) => rpc<void>('admin_gym_test', { p_gym: gym });
/** ukončit test: smaže tým, členy, permanentky, vstupy, lekce, výzvy a novinky posilovny */
export const adminGymTestEnd = (gym: string) => rpc<void>('admin_gym_test_end', { p_gym: gym });

// ---------- měsíční souhrn a export do CSV (20261217170000_gym_monthly_export.sql) ----------
/** čísla za jeden kalendářní měsíc (běžící měsíc = `partial`) */
export type MonthData = {
  month: string; partial: boolean; days: number;
  visits: { total: number; people: number; regular: number; self: number; with_pass: number; per_day: number;
    best_day: { day: string; n: number } | null; wd: number | null; h: number | null };
  members: { joined: number; ended: number; active: number };
  passes: { sold: number; time: number; entries: number };
  classes: { held: number; cancelled: number; booked: number; occupancy: number | null; came: number; noshow: number; top: string | null };
  events: { held: number; booked: number };
  pt: number;
  issues: { reported: number; resolved: number };
  rewards: { earned: number; used: number };
  challenges: { count: number; completed: number };
};
export type MonthSummary = {
  gym: string; month: string; months: string[]; data: MonthData; prev: MonthData | null;
  /** souhrn za celou síť: rozpad po pobočkách */
  network?: boolean; branches?: { id: string; name: string; visits: number; people: number; joined: number; occupancy: number | null }[];
};
/** měsíc (YYYY-MM-01, bez = běžící) + předchozí k porovnání; jen majitel a správce */
export const gymMonthSummary = (gym: string, month?: string | null, network = false) =>
  rpc<MonthSummary>('gym_month_summary', { p_gym: gym, p_month: month ?? null, p_network: network });
export type ExportKind = 'members' | 'checkins' | 'passes';
/** jednorázový odkaz na CSV (platí 10 minut) – otevře se v prohlížeči a ten soubor stáhne */
export async function gymExportUrl(gym: string, kind: ExportKind, from?: string, to?: string, network = false) {
  const token = await rpc<string>('gym_export_link', { p_gym: gym, p_kind: kind, p_from: from ?? null, p_to: to ?? null, p_network: network });
  return `${functionUrl('gym-export')}?t=${token}`;
}

// ---------- víc poboček (20261218090000_gym_networks.sql) ----------
export type Branch = { id: string; name: string; city: string | null };
export type GymNetwork = {
  id: string | null; name: string | null;
  branches: (Branch & { test: boolean; manager: boolean; here: boolean })[];
  /** spravuji všechny pobočky → vidím čísla za celou síť */
  all_mine: boolean;
  /** majitel: propojit, odpojit, přejmenovat */
  can_edit: boolean;
  /** moje další ověřené posilovny, které jde připojit */
  candidates: (Branch & { network: string | null })[] | null;
};
/** síť poboček (majitel a správce) */
export const gymNetwork = (gym: string) => rpc<GymNetwork>('gym_network', { p_gym: gym });
export const gymNetworkLink = (gym: string, other: string) => rpc<string>('gym_network_link', { p_gym: gym, p_other: other });
export const gymNetworkLeave = (gym: string) => rpc<void>('gym_network_leave', { p_gym: gym });
export const gymNetworkRename = (gym: string, name: string) => rpc<void>('gym_network_rename', { p_gym: gym, p_name: name });
/** další pobočky (veřejně, bez této) */
export const gymBranches = (gym: string) => rpc<Branch[]>('gym_branches', { p_gym: gym });

// ---------- rozvrh na webu posilovny (20261218110000_gym_web_schedule.sql) ----------
export type WebSettings = { on: boolean; key: string | null; can_edit: boolean };
export const gymWebSettings = (gym: string) => rpc<WebSettings>('gym_web_settings', { p_gym: gym });
/** zapnout / vypnout; `newKey` = nový klíč (starý kód na webu přestane fungovat). Vrací klíč, nebo null. */
export const gymWebSet = (gym: string, on: boolean, newKey = false) => rpc<string | null>('gym_web_set', { p_gym: gym, p_on: on, p_new_key: newKey });
/** kód k vložení na web posilovny */
export const webSnippet = (key: string, days: 7 | 14 = 7) =>
  `<script src="${functionUrl('gym-widget')}?k=${key}${days === 14 ? '&days=14' : ''}" async></script>`;

// ---------- zkušební vstup a členové, kteří přestávají chodit (`20261218190000_gym_trial_risk.sql`) ----------
/** `state`: staff (tým) | had_pass (už tu měl/a permanentku) | used (zkoušku už měl/a) | available */
export type GymTrial = {
  on: boolean; entries: number; days: number; note: string | null;
  state: 'staff' | 'had_pass' | 'used' | 'available'; can_edit: boolean;
  /** jen majitel / správce: zkoušky za 90 dní */
  stats: { total: number; came: number; bought: number } | null;
};
export type TrialRow = PersonMini & {
  created_at: string; visits: number; last_visit: string | null; member: boolean;
  /** waiting = ještě nepřišel · came = přišel, nekoupil · bought = koupil permanentku · expired = nepřišel a vypršelo */
  status: 'waiting' | 'came' | 'bought' | 'expired';
};
export type AtRisk = PersonMini & { last_visit: string; days: number; per_week: number; pass: boolean; nudged_at: string | null; can_nudge: boolean };

export const gymTrial = (gym: string) => rpc<GymTrial | null>('gym_trial', { p_gym: gym });
export const gymTrialSet = (gym: string, on: boolean, entries: number, days: number, note: string) =>
  rpc<null>('gym_trial_set', { p_gym: gym, p_on: on, p_entries: entries, p_days: days, p_note: note || null });
export const gymTrialClaim = (gym: string) => rpc<string>('gym_trial_claim', { p_gym: gym });
export const gymTrialsList = (gym: string) => rpc<TrialRow[]>('gym_trials_list', { p_gym: gym });
export const gymMembersAtRisk = (gym: string) => rpc<AtRisk[]>('gym_members_at_risk', { p_gym: gym });
export const gymMemberNudge = (gym: string, user: string) => rpc<null>('gym_member_nudge', { p_gym: gym, p_user: user });
