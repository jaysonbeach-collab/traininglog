// Local-first persistence (localStorage) with migration from TrainLog v1.
import { DEFAULT_PROFILE, DEFAULT_EQUIPMENT, buildDefaultProgram, EXERCISES } from "./data.js";

export const STORAGE_KEY = "trainlog_v2_state"; // own key: the original app keeps "trainlog_state" untouched
export const LEGACY_KEY = "trainlog_state";   // read once (never written) to import data from the original app
export const VERSION = 2;

export function todayISO(d = new Date()) {
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}

export function uid() {
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

export function defaultState() {
  return {
    version: VERSION,
    units: "lb",
    autoRest: true,
    profile: structuredClone(DEFAULT_PROFILE),
    equipment: structuredClone(DEFAULT_EQUIPMENT),
    program: buildDefaultProgram(),
    meso: { number: 1, startedAt: todayISO(), forceDeload: false },
    sessions: [],        // most recent first
    bodyMetrics: [],     // [{date, weight, waist}]
    nutritionLog: {},    // {date: {calories: bool, protein: bool}}
    cardioLog: {},       // {date: {minutes, done}}
    checkins: {},        // {date: {...values, action}}
    seenDisclaimer: false
  };
}

const NAME_MAP = {
  "dumbbell bench press": "db_floor_press",
  "incline dumbbell press": "sunny_incline_press",
  "seated dumbbell shoulder press": "sunny_shoulder_press",
  "dumbbell lateral raise": "db_lateral",
  "cable triceps pushdown": "cable_pushdown",
  "goblet squat": "db_goblet_squat",
  "dumbbell romanian deadlift": "db_rdl",
  "leg extension (machine)": "marcy_leg_ext",
  "lat pulldown (machine)": "marcy_pulldown",
  "seated cable row (machine)": "marcy_low_row",
  "one-arm dumbbell row": "db_row",
  "face pull (cable)": "face_pull",
  "leg curl (machine)": "marcy_leg_curl",
  "reverse lunge (dumbbells)": "db_walking_lunge",
  "dumbbell hip thrust": "plate_hip_thrust",
  "upright row (light db)": "db_upright_row",
  "overhead dumbbell triceps extension": "cable_oh_ext",
  "hammer curl": "db_hammer_curl"
};

// v1 -> v2: keep logged sessions and bodyweight; the old program is replaced by the
// equipment-aware 5-day plan (old sessions keep their own names and sets).
export function migrate(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  if (raw.version === VERSION) {
    return { ...base, ...raw, profile: { ...base.profile, ...raw.profile }, equipment: { ...base.equipment, ...raw.equipment }, meso: { ...base.meso, ...raw.meso } };
  }
  const st = base;
  st.units = raw.units || "lb";
  st.bodyMetrics = (raw.bodyweight || []).map((b) => ({ date: b.date, weight: Number(b.weight) })).filter((b) => b.date && Number.isFinite(b.weight));
  st.sessions = (raw.sessions || []).map((s) => ({
    id: s.id || uid(),
    date: s.date,
    dayId: null,
    dayName: s.dayName || "Workout",
    meso: 0, // pre-RP history: not counted toward the current mesocycle
    week: 0,
    deload: !!s.inDeload,
    legacy: true,
    exercises: (s.exercises || []).map((e) => {
      const id = NAME_MAP[String(e.name || "").toLowerCase()] || EXERCISES.find((x) => x.name === e.name)?.id || `legacy:${e.name}`;
      return {
        exerciseId: id, name: e.name, muscles: e.muscles || [], repMin: e.repMin, repMax: e.repMax,
        targetRIR: s.targetRIR ?? 2, setsPlanned: e.setsPlanned,
        sets: (e.sets || []).map((x) => ({ load: x.weight === "" ? "" : Number(x.weight), reps: x.reps === "" ? "" : Number(x.reps), rir: "", done: !!x.done }))
      };
    })
  }));
  return st;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return migrate(JSON.parse(raw));
    // First run: copy any history from the original TrainLog (read-only; its data is left as is).
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) { const st = migrate(JSON.parse(legacy)); st.importedFromV1 = true; return st; }
    return defaultState();
  } catch {
    return defaultState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
