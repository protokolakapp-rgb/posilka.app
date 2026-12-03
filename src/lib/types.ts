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
  created_at: string;
};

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
