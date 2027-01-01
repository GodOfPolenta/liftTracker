// SPDX-License-Identifier: AGPL-3.0-or-later
// Documents exchanged with the backend (docs/api.md, docs/data-model.md).

export type LoadMode = "total" | "per_hand" | "per_side";
export type SetType = "warmup" | "normal" | "drop" | "failure";
export type TrackingType =
  | "weight_reps"
  | "reps_only"
  | "duration"
  | "distance"
  | "weight_duration"
  | "weight_distance";

export interface Exercise {
  id: string;
  source: "builtin" | "custom";
  source_ref?: string | null;
  name_en: string;
  name_it?: string | null;
  equipment_kinds: string[];
  primary_muscles: string[];
  secondary_muscles: string[];
  tracking_type: TrackingType;
  /** Held for a time on one side and then on the other. Only in the catalog. */
  unilateral?: boolean;
  category?: string | null;
  /** "compound" or "isolation", and "push", "pull" or "static": of the catalog, not of one's own exercises. */
  mechanic?: string | null;
  force?: string | null;
  default_load_mode: LoadMode;
  instructions_en?: string | null;
  instructions_it?: string | null;
  media_ref?: string | null;
  archived?: boolean;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface RoutineSet {
  set_type: SetType;
  reps_min?: number | null;
  reps_max?: number | null;
  load_kg?: number | null;
  load_mode?: LoadMode | null;
  duration_s?: number | null;
  distance_m?: number | null;
  rir?: number | null;
  rest_s?: number | null;
}

export interface RoutineExercise {
  key: string;
  exercise_id: string;
  superset_group?: number | null;
  rest_s?: number | null;
  notes?: string;
  /** The loads are a guess of the assistant, from similar exercises: this one was never done. */
  estimated?: boolean;
  /** Smallest increase of the load to propose, in the load mode of its sets; 0: never propose one; absent: the next load the gym can make. */
  increase_kg?: number | null;
  sets: RoutineSet[];
}

export interface RoutineContent {
  notes?: string;
  /** Made for one workout: the server deletes the routine when that is finished. */
  once?: boolean;
  /** Fixed days, 1 = Monday; none: it goes in rotation. */
  weekdays?: number[];
  exercises: RoutineExercise[];
}

export interface Routine {
  id: string;
  name: string;
  folder_id?: string | null;
  position?: number;
  content: RoutineContent;
  comment?: string | null;
  revision?: number;
  /** Who gave it to this person, when it came from someone else; `changed` once it was edited. */
  received?: { from: string | null; at: string; changed?: boolean; message?: string; gym?: string };
  updated_at: string;
  deleted_at?: string | null;
}

export interface ExerciseRef {
  id: string;
  name: string;
  name_it?: string | null;
  source: "builtin" | "custom";
  source_ref?: string | null;
}

/** The way up of one rep. */
export interface Push {
  started_at: string;
  concentric_s: number;
  rom_m: number;
  mean_velocity_mps: number;
}

export interface WorkoutSet {
  id: string;
  position: number;
  set_type: SetType;
  load_kg: number | null;
  load_mode: LoadMode | null;
  reps: number | null;
  /** The reps the app had filled in before the person typed or ticked; absent when that is not known. */
  reps_prefilled?: number | null;
  /** Set only on a set logged per side; `reps` then holds the lower of the two. */
  reps_left?: number | null;
  reps_right?: number | null;
  duration_s?: number | null;
  /** Set only on a set held on each side, 0 where there is no time; `duration_s` then holds the lower of the two. */
  duration_left_s?: number | null;
  duration_right_s?: number | null;
  /** When the time of the right side began, once that side is done. Only during the workout, never sent. */
  right_since?: string;
  distance_m?: number | null;
  /** The session on a cardio machine the values come from. */
  cardio_session_id?: string | null;
  rpe?: number | null;
  rir?: number | null;
  completed: boolean;
  started_at: string | null;
  ended_at: string | null;
  origin: "manual" | "auto_detected" | "auto_corrected";
  /** What the watch measured of each rep, in order (docs/push-speed.md). */
  pushes?: Push[];
  planned?: RoutineSet | null;
  rest_planned_s?: number | null;
}

export interface WorkoutExercise {
  id: string;
  position: number;
  exercise: ExerciseRef;
  planned_key?: string | null;
  superset_group?: number | null;
  /** Working sets done before its group was made, during the workout only: the rounds begin after them. */
  before_group?: number;
  notes: string | null;
  /** For this workout only; `notes` are those of the routine. */
  session_notes?: string;
  sets: WorkoutSet[];
}

/** `t_s` are seconds after `started_at`, strictly increasing. */
export interface HeartRate {
  source: string;
  started_at: string;
  t_s: number[];
  bpm: number[];
}

/** How it went, asked after the workout; pain 0 (none) to 10, energy 1 (drained) to 5 (fresh). */
export interface WorkoutFeedback {
  pain?: number | null;
  pain_where?: string | null;
  energy?: number | null;
}

export interface Workout {
  schema: "lifttracker.workout/1";
  id: string;
  name: string;
  started_at: string;
  ended_at: string | null;
  time_zone: string;
  notes: string | null;
  feedback?: WorkoutFeedback | null;
  source: string;
  app_version: string;
  routine_id?: string | null;
  routine_revision?: number | null;
  exercises: WorkoutExercise[];
  recordings: unknown[];
  /** Exercise brought before its turn. Only while the workout is in progress on this device, never sent. */
  now_id?: string | null;
  /** Times it was put on hold, in order; `ended_at` null on the last one while it is. Absent when it never was. */
  pauses?: { started_at: string; ended_at: string | null }[];
  heart_rate?: HeartRate | null;
  updated_at: string;
  deleted_at?: string | null;
}

export interface Equipment {
  id: string;
  kind: string;
  name: string;
  quantity: number;
  station_id?: string | null;
  attributes: Record<string, unknown>;
}

export interface Gym {
  id: string;
  name: string;
  shared: boolean;
  /** Who it is shared with may change it too; otherwise only its owner. */
  others_can_edit?: boolean;
  /** Groups of the owner it is shared with; only the owner gets it, and without it the server decides. */
  group_ids?: string[];
  notes?: string | null;
  owner_user_id?: string;
  stations: { id: string; name: string; notes?: string | null }[];
  equipment: Equipment[];
  updated_at: string;
  deleted_at?: string | null;
}

export interface ValidationEntry {
  code: string;
  exercise_key: string | null;
  set_index: number | null;
  message: string;
  suggested_load_kg: number[] | null;
}

export interface Proposal {
  id: string;
  routine_id: string | null;
  base_revision: number | null;
  name: string;
  content: RoutineContent;
  rationale: string | null;
  validation: { ok: boolean; errors: ValidationEntry[]; warnings: ValidationEntry[] };
  status: "pending" | "approved" | "rejected" | "superseded";
  author: string;
  created_at: string;
  decided_at: string | null;
  /** For a friend: the app sends it when the person approves it, and nothing is added to their own routines. */
  send_to?: { id: string; name: string; message?: string | null; gym_id?: string | null };
}

/** Exercise animations: drawn by code, or rendered from a 3D model. */
export type AnimationStyle = "drawn" | "3d";
/** Equipment shown where an exercise is animated both at home and on a gym machine. */
export type AnimationGear = "home" | "gym";

/** Who shows the exercises. */
export type FigureModel = "man" | "woman";

export interface Profile {
  id?: string;
  locale?: "it" | "en";
  /** Language of the exercise names; absent follows `locale`. */
  exercise_names?: "it" | "en";
  /** What loads, distances and speeds are shown in; absent means metric. Stored values are always SI. */
  unit_system?: "metric" | "imperial";
  default_gym_id?: string | null;
  ai_can_apply?: boolean;
  default_rest_s?: number;
  /** The end of a rest beeps even on vibrate or silent; absent means no. */
  rest_beep_phone?: boolean;
  rest_beep_watch?: boolean;
  animation_style?: AnimationStyle;
  animation_gear?: AnimationGear;
  /** Chosen for single exercises, by `source_ref`. */
  animation_gears?: Record<string, AnimationGear>;
  /** The watch measures the speed of barbell pushes (docs/push-speed.md, on trial); absent means yes. */
  push_speed?: boolean;
  /** Body of the muscle map; the rendered one unless told otherwise. */
  figure_style?: AnimationStyle;
  /** Absent: the woman when `sex` is female, else the man. */
  figure_model?: FigureModel;
  sex?: "female" | "male" | "other";
  updated_at?: string;
}

/** `body_measurement` of docs/data-model.md; SI units. */
export interface Measurement {
  id: string;
  kind: "body_mass" | "body_fat_ratio" | "waist" | "hips" | "chest" | "arm" | "thigh" | "calf" | "neck" | "other";
  measured_at: string;
  value: number;
  note?: string | null;
  updated_at: string;
  deleted_at?: string | null;
}

export type DocKind = "workout" | "routine" | "gym" | "exercise" | "profile" | "measurement";
