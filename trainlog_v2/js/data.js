// TrainLog data: equipment model, exercise library, default 5-day home program.
// Methodology source: Renaissance Periodization material in the project handoff
// (Simplified Training Template How-To/FAQ, Scientific Principles of Hypertrophy,
// Volume Landmarks, Recovering From Training, The Renaissance Diet).

export const DISCLAIMER =
  "TrainLog is for general fitness planning only. It does not diagnose or treat injuries or medical conditions. " +
  "Sharp pain is a stop signal: stop that exercise and get qualified medical guidance if it persists.";

// ---- Profile (pre-filled for this user; editable in Settings) ----
export const DEFAULT_PROFILE = {
  age: 47,
  sex: "male",
  heightIn: 73, // 6'1"
  startWeight: 205,
  targetWeight: 185,
  experience: "intermediate",
  daysPerWeek: 5,
  sessionMinutes: 60,
  injuries: "",
  priorities: ["chest", "side_delts", "back"],
  preferred: [],
  disliked: [],
  cardioPreference: "Treadmill incline walking",
  sleepHours: 7,
  calorieTarget: null,
  proteinTarget: 185, // ~1 g per lb of goal bodyweight (Renaissance Diet: ~0.8-1.0 g/lb)
  stepsTarget: 8000
};

// ---- Equipment (only what the user owns) ----
// Sunny SF-HG92401 is a plate-loaded multi-station (chest press/fly, row, shoulder press).
// Marcy 150 lb stack home gym: pulldown, low row, pec deck/press, leg extension/curl, cable pulley.
export const DEFAULT_EQUIPMENT = {
  dumbbells: [35],                 // per-hand weights of dumbbell pairs owned
  plates: [45, 45, 25, 25, 10, 10], // loose Olympic plates (shared by Sunny + free use)
  sunny: { enabled: true, holderMax: 200 },
  marcy: { enabled: true, max: 150, step: 10 },
  treadmill: true
};

export const MUSCLES = {
  chest: "Chest", back: "Back", side_delts: "Side Delts", rear_delts: "Rear Delts",
  front_delts: "Front Delts", triceps: "Triceps", biceps: "Biceps", quads: "Quads",
  hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", abs: "Abs", traps: "Traps"
};

export const PATTERNS = {
  horizontal_push: "Horizontal Push", incline_push: "Incline Push", vertical_push: "Vertical Push",
  chest_iso: "Chest Isolation", vertical_pull: "Vertical Pull", horizontal_pull: "Horizontal Pull",
  side_delts: "Side Delts", rear_delts: "Rear Delts / Upper Back", triceps: "Triceps", biceps: "Biceps",
  quads: "Quads (compound)", quads_iso: "Quads (isolation)", hinge: "Hamstrings Hip Hinge",
  hams_iso: "Hamstrings Isolation", glutes: "Glutes", calves: "Calves", abs: "Abs"
};

const yt = (id) => `https://www.youtube.com/watch?v=${id}`;
const search = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;

// loadType: sunny (plate holder) | stack (Marcy) | dumbbell (per hand) | plates (loose plates + DBs) | bodyweight
// primary muscles count as working sets in weekly volume.
export const EXERCISES = [
  // Sunny plate-loaded station
  { id: "sunny_chest_press", name: "Machine Chest Press (Sunny)", pattern: "horizontal_push", requires: ["sunny"], loadType: "sunny", primary: ["chest"], secondary: ["triceps", "front_delts"], compound: true, rest: 150, video: search("plate loaded machine chest press form") },
  { id: "sunny_incline_press", name: "Incline Machine Press (Sunny, arms angled up)", pattern: "incline_push", requires: ["sunny"], loadType: "sunny", primary: ["chest"], secondary: ["front_delts", "triceps"], compound: true, rest: 150, video: "https://youtu.be/eaI0E6ZcwM4" },
  { id: "sunny_fly", name: "Machine Chest Fly (Sunny)", pattern: "chest_iso", requires: ["sunny"], loadType: "sunny", primary: ["chest"], secondary: [], compound: false, rest: 90, video: yt("5bfTAre8d6U") },
  { id: "sunny_row", name: "Seated Machine Row (Sunny)", pattern: "horizontal_pull", requires: ["sunny"], loadType: "sunny", primary: ["back"], secondary: ["biceps", "rear_delts"], compound: true, rest: 120, video: search("plate loaded seated machine row form") },
  { id: "sunny_shoulder_press", name: "Machine Shoulder Press (Sunny)", pattern: "vertical_push", requires: ["sunny"], loadType: "sunny", primary: ["front_delts", "side_delts"], secondary: ["triceps"], compound: true, rest: 150, video: search("plate loaded machine shoulder press form") },

  // Marcy 150 lb stack
  { id: "marcy_pulldown", name: "Normal Grip Pulldown (Marcy)", pattern: "vertical_pull", requires: ["marcy"], loadType: "stack", primary: ["back"], secondary: ["biceps"], compound: true, rest: 120, video: yt("0BqLBOhmyJw") },
  { id: "marcy_underhand_pulldown", name: "Underhand Pulldown (Marcy)", pattern: "vertical_pull", requires: ["marcy"], loadType: "stack", primary: ["back"], secondary: ["biceps"], compound: true, rest: 120, video: yt("uvxVeNCo9S0") },
  { id: "marcy_wide_pulldown", name: "Wide-Grip Pulldown (Marcy)", pattern: "vertical_pull", requires: ["marcy"], loadType: "stack", primary: ["back"], secondary: ["biceps"], compound: true, rest: 120, video: yt("HBEWJ22ePec") },
  { id: "marcy_low_row", name: "Seated Cable Row (Marcy low pulley)", pattern: "horizontal_pull", requires: ["marcy"], loadType: "stack", primary: ["back"], secondary: ["biceps", "rear_delts"], compound: true, rest: 120, video: search("seated cable row form") },
  { id: "marcy_chest_press", name: "Seated Chest Press (Marcy)", pattern: "horizontal_push", requires: ["marcy"], loadType: "stack", primary: ["chest"], secondary: ["triceps", "front_delts"], compound: true, rest: 150, video: search("home gym seated chest press form") },
  { id: "marcy_pec_deck", name: "Pec Deck / Butterfly (Marcy)", pattern: "chest_iso", requires: ["marcy"], loadType: "stack", primary: ["chest"], secondary: [], compound: false, rest: 90, video: yt("5bfTAre8d6U") },
  { id: "marcy_leg_ext", name: "Leg Extension (Marcy)", pattern: "quads_iso", requires: ["marcy"], loadType: "stack", primary: ["quads"], secondary: [], compound: false, rest: 90, video: search("leg extension form") },
  { id: "marcy_leg_curl", name: "Leg Curl (Marcy)", pattern: "hams_iso", requires: ["marcy"], loadType: "stack", primary: ["hamstrings"], secondary: [], compound: false, rest: 90, video: search("home gym leg curl form") },
  { id: "cable_lateral", name: "Cable Lateral Raise (Marcy low pulley)", pattern: "side_delts", requires: ["marcy"], loadType: "stack", primary: ["side_delts"], secondary: [], compound: false, rest: 75, video: search("single arm cable lateral raise form") },
  { id: "cable_upright_row", name: "Cable Upright Row (Marcy)", pattern: "side_delts", requires: ["marcy"], loadType: "stack", primary: ["side_delts"], secondary: ["traps"], compound: false, rest: 90, video: yt("TRJp3sdMyqA") },
  { id: "face_pull", name: "Cable Face Pull (Marcy high pulley)", pattern: "rear_delts", requires: ["marcy"], loadType: "stack", primary: ["rear_delts"], secondary: ["traps"], compound: false, rest: 75, video: yt("Q3t5Vu8qDMg") },
  { id: "cable_pushdown", name: "Cable Tricep Pushdown (Marcy)", pattern: "triceps", requires: ["marcy"], loadType: "stack", primary: ["triceps"], secondary: [], compound: false, rest: 75, video: yt("EHZ-EmyH0AA") },
  { id: "cable_oh_ext", name: "Cable Overhead Tricep Extension (Marcy)", pattern: "triceps", requires: ["marcy"], loadType: "stack", primary: ["triceps"], secondary: [], compound: false, rest: 75, video: yt("BashTXIuqWM") },
  { id: "cable_curl", name: "Cable Curl (Marcy low pulley)", pattern: "biceps", requires: ["marcy"], loadType: "stack", primary: ["biceps"], secondary: [], compound: false, rest: 75, video: yt("gJYvrDkuMNQ") },
  { id: "cable_crunch", name: "Kneeling Cable Crunch (Marcy)", pattern: "abs", requires: ["marcy"], loadType: "stack", primary: ["abs"], secondary: [], compound: false, rest: 60, video: search("kneeling cable crunch form") },
  { id: "cable_pull_through", name: "Cable Pull-Through (Marcy low pulley)", pattern: "glutes", requires: ["marcy"], loadType: "stack", primary: ["glutes"], secondary: ["hamstrings"], compound: true, rest: 90, video: search("cable pull through form") },

  // Dumbbells (pair of fixed 35s by default)
  { id: "db_row", name: "1-Arm Dumbbell Row", pattern: "horizontal_pull", requires: ["dumbbells"], loadType: "dumbbell", primary: ["back"], secondary: ["biceps", "rear_delts"], compound: true, rest: 90, video: yt("JIwilIcMiEQ") },
  { id: "db_rdl", name: "Dumbbell Romanian Deadlift", pattern: "hinge", requires: ["dumbbells"], loadType: "dumbbell", primary: ["hamstrings", "glutes"], secondary: ["back"], compound: true, rest: 120, video: search("dumbbell romanian deadlift form") },
  { id: "db_sl_rdl", name: "Single-Leg Dumbbell RDL", pattern: "hinge", requires: ["dumbbells"], loadType: "dumbbell", primary: ["hamstrings", "glutes"], secondary: [], compound: true, rest: 90, video: search("single leg dumbbell rdl form") },
  { id: "db_split_squat", name: "Dumbbell Bulgarian Split Squat (rear foot on machine seat)", pattern: "quads", requires: ["dumbbells"], loadType: "dumbbell", primary: ["quads", "glutes"], secondary: [], compound: true, rest: 120, perSide: true, video: search("dumbbell bulgarian split squat form") },
  { id: "db_walking_lunge", name: "Dumbbell Walking Lunge", pattern: "quads", requires: ["dumbbells"], loadType: "dumbbell", primary: ["quads", "glutes"], secondary: [], compound: true, rest: 120, perSide: true, video: yt("iocEpOsi4ks") },
  { id: "db_goblet_squat", name: "Dumbbell Goblet Squat", pattern: "quads", requires: ["dumbbells"], loadType: "dumbbell", primary: ["quads"], secondary: ["glutes"], compound: true, rest: 120, video: search("goblet squat form") },
  { id: "db_floor_press", name: "Dumbbell Floor Press", pattern: "horizontal_push", requires: ["dumbbells"], loadType: "dumbbell", primary: ["chest"], secondary: ["triceps"], compound: true, rest: 120, video: search("dumbbell floor press form") },
  { id: "db_upright_row", name: "Dumbbell Upright Row", pattern: "side_delts", requires: ["dumbbells"], loadType: "dumbbell", primary: ["side_delts"], secondary: ["traps"], compound: false, rest: 90, video: yt("7XQMjtUmz0g") },
  { id: "db_lateral", name: "Dumbbell Side Lateral Raise", pattern: "side_delts", requires: ["dumbbells"], loadType: "dumbbell", primary: ["side_delts"], secondary: [], compound: false, rest: 75, video: yt("6q3mWoE_Ef8") },
  { id: "db_rear_lateral", name: "Dumbbell Rear Lateral Raise", pattern: "rear_delts", requires: ["dumbbells"], loadType: "dumbbell", primary: ["rear_delts"], secondary: [], compound: false, rest: 75, video: yt("r2fI0VXZuSg") },
  { id: "db_hammer_curl", name: "Dumbbell Hammer Curl", pattern: "biceps", requires: ["dumbbells"], loadType: "dumbbell", primary: ["biceps"], secondary: [], compound: false, rest: 75, video: yt("9kZFgYWBK9Q") },
  { id: "db_curl", name: "2-Arm Dumbbell Curl", pattern: "biceps", requires: ["dumbbells"], loadType: "dumbbell", primary: ["biceps"], secondary: [], compound: false, rest: 75, video: yt("xrPONhYYm28") },
  { id: "db_sl_calf", name: "Single-Leg Calf Raise (holding dumbbell, on a step)", pattern: "calves", requires: ["dumbbells"], loadType: "dumbbell", primary: ["calves"], secondary: [], compound: false, rest: 60, perSide: true, video: yt("bLyVg8oc3Ks") },

  { id: "db_seated_press", name: "Seated Dumbbell Shoulder Press (on machine seat)", pattern: "vertical_push", requires: ["dumbbells"], loadType: "dumbbell", primary: ["front_delts", "side_delts"], secondary: ["triceps"], compound: true, rest: 120, video: search("seated dumbbell shoulder press form") },
  { id: "db_lying_leg_curl", name: "Lying Dumbbell Leg Curl (dumbbell between feet)", pattern: "hams_iso", requires: ["dumbbells"], loadType: "dumbbell", primary: ["hamstrings"], secondary: [], compound: false, rest: 90, video: search("lying dumbbell leg curl form") },
  { id: "db_calf", name: "Standing Calf Raise (both legs, dumbbells, on a step)", pattern: "calves", requires: ["dumbbells"], loadType: "dumbbell", primary: ["calves"], secondary: [], compound: false, rest: 60, video: search("standing dumbbell calf raise on step form") },

  // Loose plates (+ dumbbells stacked on top)
  { id: "plate_hip_thrust", name: "Hip Thrust (plates/dumbbells on hips, back on machine seat)", pattern: "glutes", requires: ["plates"], loadType: "plates", primary: ["glutes"], secondary: ["hamstrings"], compound: true, rest: 120, video: yt("VUjm4lRRcbo") },

  // Bodyweight
  { id: "pushup", name: "Pushup", pattern: "horizontal_push", requires: [], loadType: "bodyweight", primary: ["chest"], secondary: ["triceps", "front_delts"], compound: true, rest: 90, video: yt("yIJasRa3Aao") },
  { id: "close_pushup", name: "Close Grip Pushup", pattern: "triceps", requires: [], loadType: "bodyweight", primary: ["triceps"], secondary: ["chest"], compound: true, rest: 90, video: yt("_IbJtESm2LM") },
  { id: "feet_elevated_pushup", name: "Feet-Elevated Pushup (feet on machine seat)", pattern: "incline_push", requires: [], loadType: "bodyweight", primary: ["chest"], secondary: ["front_delts", "triceps"], compound: true, rest: 90, video: search("feet elevated pushup form") },
  { id: "pike_pushup", name: "Pike Pushup", pattern: "vertical_push", requires: [], loadType: "bodyweight", primary: ["front_delts"], secondary: ["triceps"], compound: true, rest: 90, video: search("pike pushup form") },
  { id: "sissy_squat", name: "Assisted Sissy Squat (hold the machine frame)", pattern: "quads_iso", requires: [], loadType: "bodyweight", primary: ["quads"], secondary: [], compound: false, rest: 90, video: search("assisted sissy squat form") },
  { id: "slider_leg_curl", name: "Towel Slide Hamstring Curl (smooth floor)", pattern: "hams_iso", requires: [], loadType: "bodyweight", primary: ["hamstrings"], secondary: [], compound: false, rest: 75, video: search("towel slider hamstring curl form") },
  { id: "bw_calf", name: "Slow Paused Calf Raise (bodyweight, on a step)", pattern: "calves", requires: [], loadType: "bodyweight", primary: ["calves"], secondary: [], compound: false, rest: 60, video: search("paused calf raise on step") },
  { id: "reaching_situp", name: "Reaching Sit-Up", pattern: "abs", requires: [], loadType: "bodyweight", primary: ["abs"], secondary: [], compound: false, rest: 60, video: yt("yfcnrOCtCR4") },
  { id: "v_up", name: "V-Up", pattern: "abs", requires: [], loadType: "bodyweight", primary: ["abs"], secondary: [], compound: false, rest: 60, video: yt("8ywlNJEp4bA") },
  { id: "candlestick", name: "Modified Candlestick", pattern: "abs", requires: [], loadType: "bodyweight", primary: ["abs"], secondary: [], compound: false, rest: 60, video: yt("cHVSfi8EFD4") }
];

export const EXERCISE_BY_ID = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));

// When a fixed load (e.g. the 35 lb dumbbells) gets too light, the app names a harder variation.
const HARDER = {
  db_rdl: "db_sl_rdl", db_goblet_squat: "db_split_squat", db_walking_lunge: "db_split_squat", db_calf: "db_sl_calf",
  pushup: "feet_elevated_pushup", close_pushup: "cable_oh_ext", db_curl: "db_hammer_curl", db_lateral: "cable_lateral",
  db_upright_row: "cable_upright_row", db_floor_press: "sunny_chest_press", db_row: "sunny_row", db_seated_press: "sunny_shoulder_press",
  db_lying_leg_curl: "marcy_leg_curl", bw_calf: "db_sl_calf", sissy_squat: "marcy_leg_ext", slider_leg_curl: "marcy_leg_curl",
  reaching_situp: "cable_crunch", pike_pushup: "sunny_shoulder_press", feet_elevated_pushup: "sunny_incline_press"
};
for (const [id, h] of Object.entries(HARDER)) { EXERCISE_BY_ID[id].harderId = h; EXERCISE_BY_ID[id].harderName = EXERCISE_BY_ID[h].name; }

// ---- Cardio prescriptions (treadmill) ----
// RP FAQ: cardio fits with the plan; keep it from competing with leg recovery.
export const CARDIO = {
  upper: { label: "Treadmill", plan: "5 min easy warm-up. Optional after lifting: 20–30 min incline walk at a conversational pace (Zone 2).", minutes: 25 },
  lower: { label: "Treadmill", plan: "5–10 min easy warm-up only. Keep longer cardio for upper or rest days to protect leg recovery.", minutes: 8 },
  rest: { label: "Treadmill / walk", plan: "Easy 30–45 min walk, or simply hit your step target.", minutes: 35 },
  deload: { label: "Treadmill", plan: "Easy walking only this week — no hard intervals.", minutes: 20 }
};

// ---- Default program ----
// sets: planned working sets for weeks 1-4 (week 5 = deload, computed).
// Starts conservative (near MEV) and adds sets across the block, like the RP templates.
let n = 0;
const s = (exerciseId, repMin, repMax, sets) => ({ id: `slot${++n}`, exerciseId, pattern: EXERCISE_BY_ID[exerciseId].pattern, repMin, repMax, sets });

export function buildDefaultProgram() {
  n = 0;
  return {
    id: "home-5day-v1",
    name: "5-Day Home Hypertrophy + Strength (fat-loss phase)",
    description: "Upper/Lower/Push/Lower/Pull. Each major muscle ~2x per week. 4 progressively harder weeks + 1 deload.",
    days: [
      { id: "d1", name: "Day 1 – Upper A", focus: "Chest, back, delts, arms", type: "upper", slots: [
        s("sunny_chest_press", 6, 10, [2, 3, 3, 4]),
        s("marcy_pulldown", 8, 12, [2, 3, 3, 4]),
        s("sunny_row", 8, 12, [2, 3, 3, 3]),
        s("cable_lateral", 12, 20, [2, 3, 3, 4]),
        s("cable_curl", 10, 15, [2, 2, 3, 3]),
        s("cable_pushdown", 10, 15, [2, 2, 3, 3])
      ]},
      { id: "d2", name: "Day 2 – Lower A", focus: "Quads, hamstrings, calves, abs", type: "lower", slots: [
        s("db_split_squat", 8, 12, [2, 3, 3, 3]),
        s("marcy_leg_ext", 10, 15, [2, 3, 3, 4]),
        s("db_rdl", 8, 12, [2, 2, 3, 3]),
        s("marcy_leg_curl", 10, 15, [2, 2, 3, 3]),
        s("db_sl_calf", 10, 15, [2, 3, 3, 4]),
        s("cable_crunch", 10, 20, [2, 2, 3, 3])
      ]},
      { id: "d3", name: "Day 3 – Push", focus: "Shoulders, chest, triceps", type: "upper", slots: [
        s("sunny_shoulder_press", 6, 10, [2, 3, 3, 4]),
        s("sunny_incline_press", 8, 12, [2, 3, 3, 3]),
        s("marcy_pec_deck", 10, 15, [2, 2, 3, 3]),
        s("cable_lateral", 12, 20, [2, 3, 3, 4]),
        s("cable_oh_ext", 10, 15, [2, 3, 3, 3])
      ]},
      { id: "d4", name: "Day 4 – Lower B", focus: "Glutes, hamstrings, quads, calves, abs", type: "lower", slots: [
        s("plate_hip_thrust", 8, 12, [2, 3, 3, 4]),
        s("marcy_leg_curl", 10, 15, [2, 3, 3, 4]),
        s("db_walking_lunge", 10, 15, [2, 2, 3, 3]),
        s("marcy_leg_ext", 12, 20, [2, 2, 3, 3]),
        s("db_sl_calf", 12, 20, [2, 3, 3, 4]),
        s("reaching_situp", 10, 20, [2, 2, 3, 3])
      ]},
      { id: "d5", name: "Day 5 – Pull + Arms", focus: "Back, rear/side delts, biceps, triceps", type: "upper", slots: [
        s("marcy_underhand_pulldown", 8, 12, [2, 3, 3, 4]),
        s("db_row", 10, 15, [2, 3, 3, 3]),
        s("face_pull", 12, 20, [2, 3, 3, 4]),
        s("db_upright_row", 10, 15, [2, 2, 3, 3]),
        s("db_hammer_curl", 8, 12, [2, 3, 3, 3]),
        s("cable_pushdown", 10, 15, [2, 2, 3, 3])
      ]}
    ]
  };
}
