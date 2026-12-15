export type Role = 'trainer' | 'client';

export type Profile = {
  id: string;
  role: Role;
  name: string;
  contact: string | null;
  goal: string | null;
  plan: string | null;
  trainer_id: string | null;
  trainer_code: string | null;
  created_at: string;
  // veřejný profil trenéra
  bio: string | null;
  city: string | null;
  gym: string | null;
  specializations: string[];
  price_per_session: number | null;
  experience_years: number | null;
  offers_online: boolean;
  offers_in_person: boolean;
  accepting_clients: boolean;
  free_trial: boolean;
  listed: boolean;
  /** klient se ukazuje v žebříčku (dobrovolné) */
  leaderboard_opt_in?: boolean;
  /** vypnuté druhy upozornění: { sessions: false, … }; chybějící = zapnuto */
  notify_prefs?: Record<string, boolean>;
  /** délky tréninků, které trenér nabízí (minuty); prázdné = jakákoli */
  session_durations?: number[] | null;
  /** kolik klientů trenér zvládne; null = bez omezení */
  max_clients?: number | null;
  // tělo a cíl klienta (výpočet denní potřeby v Jídle)
  sex?: 'm' | 'f' | null;
  birth_year?: number | null;
  height_cm?: number | null;
  activity?: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active' | null;
  start_weight?: number | null;
  target_weight?: number | null;
  body_goal?: 'lose' | 'maintain' | 'gain' | null;
  /** jazyk aplikace (kvůli upozorněním v jazyce příjemce) */
  lang?: 'cs' | 'en' | 'uk' | 'ru' | null;
  /** moduly, které si uživatel vypnul (gamification, social) */
  modules_off?: ('gamification' | 'social' | 'shop' | 'mealplan' | 'sports')[] | null;
  // komunita (modul Sociální síť); měnit jen přes funkce v src/lib/social.ts
  nick?: string | null;
  about?: string | null;
  privacy?: Record<string, 'public' | 'friends' | 'me'> | null;
  discoverable?: boolean | null;
  /** kdy potvrdil/a 15+ a pravidla komunity; null = v komunitě ještě není */
  social_ok_at?: string | null;
  friend_code?: string | null;
  /** fotka profilu v úložišti (media/<uid>/avatar/…) */
  avatar_path?: string | null;
  /** dobrovolný žebříček komunity: nikde / přátelé / celá Posilka */
  ranking?: 'off' | 'friends' | 'public' | null;
  /** trenér jako role jednoho účtu (fáze 6): od kdy je trenér; null = jen sportovec */
  trainer_at?: string | null;
  /** štítek Ověřený trenér (schválil admin) */
  trainer_verified_at?: string | null;
};

/** Veřejné údaje trenéra (z hledání a stránky trenéra) */
export type TrainerPublic = Pick<Profile,
  'id' | 'name' | 'bio' | 'city' | 'gym' | 'specializations' | 'price_per_session' | 'experience_years' |
  'offers_online' | 'offers_in_person' | 'accepting_clients' | 'free_trial' | 'session_durations'> & {
  listed?: boolean;
  /** volná místa u trenéra; null = bez omezení (accepting_clients už zohledňuje plnou kapacitu) */
  free_spots?: number | null;
  /** štítek Ověřený trenér */
  verified?: boolean;
};

export type TrainerFilters = {
  query?: string;
  city?: string | null;
  specialization?: string | null;
  maxPrice?: number | null;
  online?: boolean;
  inPerson?: boolean;
  accepting?: boolean;
  freeTrial?: boolean;
  /** jen trenéři, kteří nabízejí tuto délku (minuty) */
  duration?: number | null;
};

export type RequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export type TrainerRequest = {
  id: string;
  client_id: string;
  trainer_id: string;
  client_name: string;
  client_goal: string | null;
  message: string | null;
  status: RequestStatus;
  created_at: string;
  decided_at: string | null;
};

export type Exercise = {
  name: string;
  sets: number;
  reps: number;
  weight: number;
};

export type Workout = {
  id: string;
  client_id: string;
  created_by: string;
  date: string; // YYYY-MM-DD
  title: string;
  note: string | null;
  exercises: Exercise[];
  duration_min?: number | null;
  /** posilování (cviky) / sport (druh sportu, délka, náročnost) */
  kind?: 'strength' | 'sport';
  sport?: string | null;
  /** náročnost 1–10 (RPE) */
  rpe?: number | null;
  distance_km?: number | null;
  /** bojové sporty (modul Sporty): kola, délka kola v minutách, kola sparingu, techniky */
  combat?: Combat | null;
  created_at: string;
};
export type Combat = { rounds?: number; round_min?: number; sparring?: number; techniques?: string[] };

export type Measurement = {
  id: string;
  client_id: string;
  created_by: string;
  date: string;
  weight: number;
  note: string | null;
};

export type SessionStatus = 'proposed' | 'confirmed' | 'declined' | 'cancelled';

export type Session = {
  id: string;
  trainer_id: string;
  client_id: string;
  start_at: string; // ISO timestamptz
  duration: number;
  place: string | null;
  note: string | null;
  status: SessionStatus;
  proposed_by: string;
  created_at: string;
};
