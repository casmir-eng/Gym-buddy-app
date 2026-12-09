const STORE_KEY = "formFlowGymBuddy_v1";
const COMPLETION_DRAFT_KEY = "formFlowGymBuddy_completionDraft_v1";
const COMPLETION_DRAFT_VERSION = 1;
const SCHEMA_BACKUP_KEY = "formFlowGymBuddy_v1_preMigrationBackup";
const MAIN_SCHEMA_VERSION = 4;
const CORRUPTED_BACKUP_SUFFIX = "_corruptedBackup";
const safeStorage = {
  check(storage = typeof localStorage === "undefined" ? null : localStorage) {
    if (!storage) return { ok: false, error: new Error("LocalStorage is unavailable.") };
    if (typeof storage.getItem !== "function"
      || typeof storage.setItem !== "function") {
      return { ok: false, error: new Error("LocalStorage is unavailable.") };
    }
    return { ok: true, error: null };
  },
  get(key, storage = typeof localStorage === "undefined" ? null : localStorage) {
    if (!storage) return { ok: false, value: null, error: new Error("LocalStorage is unavailable.") };
    try {
      return { ok: true, value: storage.getItem(key), error: null };
    } catch (error) {
      return { ok: false, value: null, error };
    }
  },
  set(key, value, storage = typeof localStorage === "undefined" ? null : localStorage) {
    if (!storage) return { ok: false, error: new Error("LocalStorage is unavailable.") };
    try {
      storage.setItem(key, value);
      return { ok: true, error: null };
    } catch (error) {
      return { ok: false, error };
    }
  },
  remove(key, storage = typeof localStorage === "undefined" ? null : localStorage) {
    if (!storage) return { ok: false, error: new Error("LocalStorage is unavailable.") };
    try {
      storage.removeItem(key);
      return { ok: true, error: null };
    } catch (error) {
      return { ok: false, error };
    }
  },
  parseJson(rawValue) {
    if (rawValue === null) return { ok: true, value: null, corrupted: false, error: null };
    try {
      const value = JSON.parse(rawValue);
      return { ok: true, value, corrupted: false, error: null };
    } catch (error) {
      return { ok: false, value: null, corrupted: true, rawValue, error };
    }
  },
  backupCorrupted(key, rawValue, storage = typeof localStorage === "undefined" ? null : localStorage) {
    if (rawValue === null) return { ok: true, error: null };
    return this.set(`${key}${CORRUPTED_BACKUP_SUFFIX}`, rawValue, storage);
  }
};
const LOCATION_LABELS = {
  home: "At home",
  gym: "At the gym"
};
const EQUIPMENT_INVENTORY_OPTIONS = [
  "dumbbells",
  "barbell",
  "resistance bands",
  "kettlebell",
  "bench",
  "exercise mat",
  "treadmill",
  "exercise bike",
  "gym machines",
  "jump rope",
  "chair"
];
const EQUIPMENT_INVENTORY_OPTION_SET = new Set(EQUIPMENT_INVENTORY_OPTIONS);
const EQUIPMENT_NAME_ALIASES = new Map([
  ["dumbbell", "dumbbells"],
  ["dumbbells", "dumbbells"],
  ["barbell", "barbell"],
  ["barbells", "barbell"],
  ["band", "resistance bands"],
  ["bands", "resistance bands"],
  ["resistance band", "resistance bands"],
  ["resistance bands", "resistance bands"],
  ["kettlebells", "kettlebell"],
  ["weight bench", "bench"],
  ["mat", "exercise mat"],
  ["stationary bike", "exercise bike"],
  ["spin bike", "exercise bike"],
  ["bike", "exercise bike"],
  ["exercise bike", "exercise bike"],
  ["machine", "gym machines"],
  ["machines", "gym machines"],
  ["gym machine", "gym machines"],
  ["gym machines", "gym machines"],
  ["skipping rope", "jump rope"],
  ["rope", "jump rope"],
  ["step", "stable step"]
]);
const EQUIPMENT_REQUIREMENT_NAMES = new Set([
  ...EQUIPMENT_INVENTORY_OPTIONS,
  "chair",
  "stable step",
  "sled",
  "leg press machine",
  "seated row machine",
  "chest press machine",
  "lat pulldown machine"
]);

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function normalizeEquipmentName(value) {
  const normalized = String(value ?? "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  return EQUIPMENT_NAME_ALIASES.get(normalized) || normalized;
}

function normalizeEquipmentInventory(inventory) {
  let value = inventory;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    if (typeof value.recorded === "boolean" && Array.isArray(value.items)) {
      return {
        recorded: value.recorded,
        status: value.recorded ? "recorded" : "unrecorded",
        items: [...new Set(value.items.map(normalizeEquipmentName).filter(Boolean))],
        unknownItems: Array.isArray(value.unknownItems) ? [...value.unknownItems] : []
      };
    } else if (Object.hasOwn(value, "equipmentInventory")) {
      value = value.equipmentInventory;
    } else if (value.equipment === "none") {
      value = [];
    } else {
      value = null;
    }
  }

  if (!Array.isArray(value)) {
    return { recorded: false, status: "unrecorded", items: [], unknownItems: [] };
  }

  const items = new Set();
  const unknownItems = new Set();
  value.forEach((item) => {
    const normalized = normalizeEquipmentName(item);
    if (!normalized || normalized === "none") return;
    if (EQUIPMENT_REQUIREMENT_NAMES.has(normalized)) {
      items.add(normalized);
    } else {
      unknownItems.add(normalized);
    }
  });

  return {
    recorded: true,
    status: "recorded",
    items: [...items],
    unknownItems: [...unknownItems]
  };
}

function resolveEquipmentInventorySelection(selectedItems = [], inventoryRecorded = false) {
  if (!inventoryRecorded) {
    return { equipment: null, equipmentInventory: null };
  }
  const selectedValues = new Set(selectedItems.map((item) => String(item).trim().toLowerCase()));
  const equipmentInventory = selectedValues.has("none")
    ? []
    : [...selectedValues].filter((item) => EQUIPMENT_INVENTORY_OPTION_SET.has(item));
  return {
    equipment: equipmentInventory.length ? "any" : "none",
    equipmentInventory
  };
}

function normalizeLocation(value = "") {
  const raw = String(value).trim().toLowerCase();
  if (raw.includes("gym")) return "gym";
  if (raw.includes("home")) return "home";
  return "home";
}

function normalizeMode(value = "") {
  const mode = String(value).trim().toLowerCase();
  return mode === "gym" ? "gym" : "home";
}

function normalizeTheme(value = "") {
  return String(value).trim().toLowerCase() === "light" ? "light" : "dark";
}

function locationLabel(value = "") {
  return LOCATION_LABELS[normalizeLocation(value)] || "At home";
}

const $ = (s, root = typeof document !== "undefined" ? document : null) => root ? root.querySelector(s) : null;
const $$ = (s, root = typeof document !== "undefined" ? document : null) => root ? [...root.querySelectorAll(s)] : [];

function normalizePlanGoal(value = "balanced") {
  const goal = String(value).trim().toLowerCase();
  return ["balanced", "cardio", "strength", "mobility"].includes(goal) ? goal : "balanced";
}

function normalizeTrainingLevel(value = "beginner") {
  const level = String(value).trim().toLowerCase();
  return ["beginner", "intermediate", "professional"].includes(level) ? level : "beginner";
}

const SESSION_LENGTH_OPTIONS = {
  beginner: [10, 20, 30],
  intermediate: [30, 45, 60],
  professional: [60, 75, 90]
};

function getSessionLengthOptions(level = "beginner") {
  return [...SESSION_LENGTH_OPTIONS[normalizeTrainingLevel(level)]];
}

function getDefaultSessionLength(level = "beginner") {
  return ({ beginner: 20, intermediate: 45, professional: 60 })[normalizeTrainingLevel(level)];
}

function getDefaultTrainingDays(frequency = 3) {
  const daysByFrequency = {
    1: [1],
    2: [1, 4],
    3: [1, 3, 5],
    4: [1, 2, 4, 6],
    5: [1, 2, 3, 4, 5]
  };
  const sessions = Math.round(Math.min(Math.max(Number(frequency) || 3, 1), 5));
  return [...daysByFrequency[sessions]];
}

function normalizeCanonicalPreferences(preferences = {}) {
  const level = normalizeTrainingLevel(preferences.level);
  const trainingDays = Array.isArray(preferences.trainingDays)
    ? [...new Set(preferences.trainingDays.map(Number).filter((day) => day >= 1 && day <= 7))].sort((a, b) => a - b)
    : [];
  const equipmentInventory = Array.isArray(preferences.equipmentInventory)
    ? [...new Set(preferences.equipmentInventory
      .map((item) => String(item).trim().toLowerCase())
      .filter((item) => EQUIPMENT_INVENTORY_OPTION_SET.has(item)))]
    : preferences.equipment === "none" ? [] : null;

  return {
    goal: normalizePlanGoal(preferences.goal),
    focus: normalizePlanGoal(preferences.focus),
    level,
    location: normalizeMode(preferences.location),
    equipment: equipmentInventory === null
      ? preferences.equipment === "none" ? "none" : "any"
      : equipmentInventory.length ? "any" : "none",
    equipmentInventory,
    sessionLength: getSessionLengthOptions(level).includes(Number(preferences.sessionLength))
      ? Number(preferences.sessionLength)
      : getDefaultSessionLength(level),
    trainingDays: trainingDays.length ? trainingDays : getDefaultTrainingDays(preferences.frequency)
  };
}

function createCanonicalPreferences(legacyData = {}) {
  const canonicalFocus = String(legacyData.focus ?? "").trim().toLowerCase();
  const canonicalLevel = String(legacyData.level ?? "").trim().toLowerCase();
  const canonicalLocation = String(legacyData.location ?? "").trim().toLowerCase();

  return normalizeCanonicalPreferences({
    goal: legacyData.goal,
    focus: ["balanced", "cardio", "strength", "mobility"].includes(canonicalFocus)
      ? canonicalFocus
      : legacyData.planFocus,
    level: ["beginner", "intermediate", "professional"].includes(canonicalLevel)
      ? canonicalLevel
      : legacyData.planLevel || legacyData.trainingLevel,
    location: ["home", "gym"].includes(canonicalLocation) ? canonicalLocation : legacyData.mode,
    equipment: legacyData.equipment,
    equipmentInventory: legacyData.equipmentInventory,
    sessionLength: legacyData.sessionLength,
    trainingDays: legacyData.trainingDays,
    frequency: legacyData.frequency
  });
}

function updateCanonicalPreferences(state = {}, updates = {}) {
  const currentPreferences = state.canonicalPreferences || createCanonicalPreferences(state);
  const preferences = normalizeCanonicalPreferences({
    ...currentPreferences,
    frequency: state.frequency,
    ...updates
  });
  return {
    ...state,
    canonicalPreferences: preferences,
    goal: preferences.goal,
    planFocus: preferences.focus,
    planLevel: preferences.level,
    trainingLevel: preferences.level,
    mode: preferences.location,
    equipment: preferences.equipment,
    equipmentInventory: preferences.equipmentInventory,
    sessionLength: preferences.sessionLength,
    trainingDays: preferences.trainingDays,
    frequency: preferences.trainingDays.length
  };
}

function getWorkoutStepDurationSeconds(step = "") {
  const text = String(step).toLowerCase();
  const durations = [...text.matchAll(/\b(\d+)\s*(min(?:ute)?s?|sec(?:ond)?s?)\b/g)]
    .map(([, amount, unit]) => Number(amount) * (unit.startsWith("min") ? 60 : 1));
  const repeatMatch = text.match(/\brepeat(?:ed)?\s+(\d+)\s+(?:times?|rounds?)\b|\b(\d+)\s+rounds?\b/i);
  const repeats = Number(repeatMatch?.[1] || repeatMatch?.[2]) || 1;

  if (durations.length) {
    if (repeats > 1) return Math.min(1800, durations.reduce((sum, duration) => sum + duration, 0) * repeats);
    if (/^\s*\d+\s*(?:min(?:ute)?s?|sec(?:ond)?s?)\b/.test(text) && durations.length > 1 && durations[0] >= durations.slice(1).reduce((sum, duration) => sum + duration, 0)) {
      return Math.min(1800, durations[0]);
    }
    return Math.min(1800, durations.reduce((sum, duration) => sum + duration, 0));
  }

  const sets = Number(text.match(/\b(\d+)\s*sets?\s*of\b/)?.[1]);
  const rounds = Number(text.match(/\b(\d+)\s*rounds?\b/)?.[1]);
  return Math.min(1800, Math.max(60, (sets || rounds || 1) * 90));
}

function getGuidedWorkoutStepDurations(workout) {
  if (!workout || !Array.isArray(workout.moves) || !workout.moves.length) return [];
  const targetSeconds = Math.round(Number(workout.duration) * 60);
  const estimatedSteps = workout.moves.map(getWorkoutStepDurationSeconds);
  const estimatedTotal = estimatedSteps.reduce((total, seconds) => total + seconds, 0);
  if (!Number.isSafeInteger(targetSeconds) || targetSeconds < workout.moves.length || estimatedTotal <= 0) {
    return estimatedSteps;
  }

  const remainingSeconds = targetSeconds - estimatedSteps.length;
  const allocations = estimatedSteps.map((seconds) => {
    const proportionalSeconds = remainingSeconds * seconds / estimatedTotal;
    return {
      seconds: 1 + Math.floor(proportionalSeconds),
      remainder: proportionalSeconds % 1
    };
  });
  const unallocatedSeconds = targetSeconds
    - allocations.reduce((total, allocation) => total + allocation.seconds, 0);
  const remainderOrder = allocations
    .map((allocation, index) => ({ index, remainder: allocation.remainder }))
    .sort((a, b) => b.remainder - a.remainder);
  for (let index = 0; index < unallocatedSeconds; index += 1) {
    allocations[remainderOrder[index].index].seconds += 1;
  }
  return allocations.map((allocation) => allocation.seconds);
}

function createWorkoutDurationVariant(workout, requestedDuration) {
  if (!workout || !Array.isArray(workout.moves)) return workout || null;
  const baseDuration = Number(workout.duration);
  const targetDuration = Number(requestedDuration);
  if (!Number.isFinite(baseDuration) || !Number.isInteger(targetDuration) || targetDuration < 1) {
    return workout;
  }
  if (targetDuration === baseDuration) return workout;

  const isWarmup = (move) => /warm.?up|ramp|easy (?:march|walk|pedal|start)/i.test(move);
  const isCooldown = (move) => /cool.?down|stretch|breathing|recovery walk|gradually slow/i.test(move);
  const warmupMoves = workout.moves.filter((move) => isWarmup(move) && !isCooldown(move));
  const cooldownMoves = workout.moves.filter(isCooldown);
  let mainMoves = workout.moves.filter((move) => !isWarmup(move) && !isCooldown(move));
  if (!mainMoves.length) mainMoves = workout.moves;

  if (targetDuration < baseDuration) {
    const warmupMinutes = Math.max(2, Math.floor(targetDuration * 0.25));
    const cooldownMinutes = Math.max(2, Math.floor(targetDuration * 0.2));
    const mainMinutes = targetDuration - warmupMinutes - cooldownMinutes;
    const mainMove = mainMoves[0] || workout.moves[0];
    const warmupStep = `Easy warm-up — ${warmupMinutes} min: move gently and prepare for the main exercise.`;
    const mainStep = `Short ${workout.focus || "training"} block — ${mainMinutes} min: complete one controlled round of ${mainMove}. Rest as needed and keep your form comfortable.`;
    const cooldownStep = `Easy cool-down — ${cooldownMinutes} min: slow down, breathe naturally, and finish with gentle comfortable movement.`;
    const mainMoveMetadata = workout.exerciseEquipment?.[workout.moves.indexOf(mainMove)];
    const equipmentFreeStep = (exercise) => ({
      exercise,
      required: [],
      alternativeGroups: [],
      optional: [],
      equipmentFree: true,
      reviewRequired: false,
      reviewNote: ""
    });
    const shortExerciseEquipment = [
      equipmentFreeStep(warmupStep),
      mainMoveMetadata ? { ...mainMoveMetadata, exercise: mainStep } : {
        exercise: mainStep,
        required: [],
        alternativeGroups: [],
        optional: [],
        equipmentFree: false,
        reviewRequired: true,
        reviewNote: "The shortened session's main movement needs equipment review."
      },
      equipmentFreeStep(cooldownStep)
    ];
    return {
      ...workout,
      duration: targetDuration,
      moves: [warmupStep, mainStep, cooldownStep],
      exerciseEquipment: shortExerciseEquipment,
      description: `${workout.description} This shorter ${targetDuration}-minute version keeps a warm-up, one main movement, and a cool-down.`
    };
  }

  const extraMinutes = targetDuration - baseDuration;
  const extensionWarmupMinutes = extraMinutes >= 10 ? 5 : 0;
  const extensionCooldownMinutes = extraMinutes >= 10 ? 5 : 0;
  let extensionWorkMinutes = extraMinutes - extensionWarmupMinutes - extensionCooldownMinutes;
  const moves = [...warmupMoves];

  if (extensionWarmupMinutes) {
    moves.push(`Extended warm-up — ${extensionWarmupMinutes} min: repeat the warm-up above at an easy pace.`);
  }
  moves.push(...mainMoves);

  while (extensionWorkMinutes > 0) {
    const blockMinutes = Math.min(15, extensionWorkMinutes);
    const workGuidance = workout.focus === "mobility"
      ? "Repeat the comfortable mobility movements above, breathe naturally, and never force a stretch."
      : workout.focus === "cardio"
        ? "Repeat the main cardio movements above at a steady, sustainable pace; slow down or rest whenever needed."
        : "Repeat the main movements above with controlled form. Rest between sets and stop a set if your form changes.";
    moves.push(`Additional ${workout.focus || "training"} block — ${blockMinutes} min: ${workGuidance}`);
    extensionWorkMinutes -= blockMinutes;
  }

  moves.push(...cooldownMoves);
  if (extensionCooldownMinutes) {
    moves.push(`Extended cool-down — ${extensionCooldownMinutes} min: repeat the gentle cool-down above and let your breathing settle.`);
  }

  const requirementsForMoves = (sourceMoves) => {
    const sourceMetadata = sourceMoves
      .map((move) => workout.exerciseEquipment?.[workout.moves.indexOf(move)])
      .filter(Boolean);
    if (!sourceMetadata.length) {
      return {
        required: [],
        alternativeGroups: [],
        optional: [],
        equipmentFree: false,
        reviewRequired: true,
        reviewNote: "The extended block repeats movements whose equipment requirements are not documented."
      };
    }
    return {
      required: [...new Set(sourceMetadata.flatMap((item) => item.required || []))],
      alternativeGroups: sourceMetadata.flatMap((item) => item.alternativeGroups || []),
      optional: [...new Set(sourceMetadata.flatMap((item) => item.optional || []))],
      equipmentFree: sourceMetadata.every((item) => item.equipmentFree === true),
      reviewRequired: sourceMetadata.some((item) => item.reviewRequired === true),
      reviewNote: sourceMetadata.find((item) => item.reviewRequired)?.reviewNote || ""
    };
  };
  const extensionMetadata = (move, sourceMoves) => ({
    exercise: move,
    ...requirementsForMoves(sourceMoves)
  });
  const exerciseEquipment = moves.map((move) => {
    const originalIndex = workout.moves.indexOf(move);
    if (originalIndex >= 0) return workout.exerciseEquipment?.[originalIndex] || null;
    if (/^Extended warm-up/i.test(move)) return extensionMetadata(move, warmupMoves);
    if (/^Extended cool-down/i.test(move)) return extensionMetadata(move, cooldownMoves);
    return extensionMetadata(move, mainMoves);
  });

  return {
    ...workout,
    duration: targetDuration,
    moves,
    exerciseEquipment,
    description: `${workout.description} This version includes extra controlled work and recovery time for a ${targetDuration}-minute session.`
  };
}

function getWorkoutDurationMinutes(elapsedSeconds) {
  const seconds = Number(elapsedSeconds);
  return Math.max(1, Math.round((Number.isFinite(seconds) ? Math.max(0, seconds) : 0) / 60));
}

function normalizeActiveWorkoutTimer(timer) {
  if (!timer || typeof timer !== "object" || Array.isArray(timer)) return null;
  const purpose = ["focus", "guided-step", "rest"].includes(timer.purpose) ? timer.purpose : "";
  const totalMs = Number(timer.totalMs);
  const remainingMs = Number(timer.remainingMs);
  const running = Boolean(timer.running);
  const deadlineAt = Number(timer.deadlineAt);
  const restResumeMs = timer.restResumeMs === null || timer.restResumeMs === undefined
    ? null
    : Number(timer.restResumeMs);
  if (!purpose || !Number.isFinite(totalMs) || totalMs < 1000 || totalMs > 86400000
    || !Number.isFinite(remainingMs) || remainingMs < 0 || remainingMs > totalMs
    || (running && (!Number.isFinite(deadlineAt) || deadlineAt < 0))
    || (restResumeMs !== null && (!Number.isFinite(restResumeMs) || restResumeMs < 0))) {
    return null;
  }
  return {
    purpose,
    totalMs,
    remainingMs,
    deadlineAt: running ? deadlineAt : null,
    running,
    restResumeMs
  };
}

function getRestoredActiveWorkoutTimer(timer, now = Date.now()) {
  const normalized = normalizeActiveWorkoutTimer(timer);
  const currentTime = Number(now);
  if (!normalized || !Number.isFinite(currentTime)) return null;
  const remainingMs = normalized.running
    ? Math.max(0, normalized.deadlineAt - currentTime)
    : normalized.remainingMs;
  return {
    ...normalized,
    remainingMs,
    deadlineAt: null,
    running: normalized.running && remainingMs > 0
  };
}

function normalizeActiveWorkoutExerciseResults(results) {
  if (!Array.isArray(results)) return [];
  const resultsByStep = new Map();

  results.forEach((result) => {
    if (!result || typeof result !== "object" || Array.isArray(result)) return;
    const stepIndex = Number(result.stepIndex);
    const name = typeof result.name === "string" ? result.name.trim().slice(0, 60) : "";
    const sets = Number(result.sets);
    const reps = Number(result.reps);
    const weightRaw = result.weight === undefined || result.weight === null
      ? ""
      : String(result.weight).trim();
    const weight = weightRaw ? Number(weightRaw) : NaN;
    const notes = typeof result.notes === "string" ? result.notes.trim().slice(0, 1000) : "";
    if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex > 99
      || !name
      || !Number.isInteger(sets) || sets < 1 || sets > 99
      || !Number.isInteger(reps) || reps < 1 || reps > 999
      || (weightRaw && (!Number.isFinite(weight) || weight < 0 || weight > 9999
        || !Number.isInteger(weight * 2)))
      || (result.notes !== undefined && typeof result.notes !== "string")
      || (result.weightUnit !== undefined && !["kg", "lb"].includes(result.weightUnit))) return;

    const normalized = {
      id: `guided-step-${stepIndex}`,
      stepIndex,
      name,
      sets,
      reps
    };
    if (weightRaw) {
      normalized.weight = weight;
      normalized.weightUnit = result.weightUnit === "lb" ? "lb" : "kg";
    }
    if (notes) normalized.notes = notes;
    resultsByStep.set(stepIndex, normalized);
  });

  return [...resultsByStep.values()].sort((left, right) => left.stepIndex - right.stepIndex);
}

function upsertActiveWorkoutExerciseResult(results, result) {
  const stepIndex = Number(result?.stepIndex);
  return normalizeActiveWorkoutExerciseResults([
    ...normalizeActiveWorkoutExerciseResults(results).filter((entry) => entry.stepIndex !== stepIndex),
    result
  ]);
}

function normalizeActiveWorkoutSession(session) {
  if (!session || typeof session !== "object" || Array.isArray(session)) return null;
  const sessionId = typeof session.sessionId === "string" ? session.sessionId.trim() : "";
  const workoutId = typeof session.workoutId === "string" ? session.workoutId.trim() : "";
  const status = ["running", "paused", "completed"].includes(session.status) ? session.status : "";
  const elapsedMs = Number(session.elapsedMs);
  const plannedDuration = Number(session.plannedDuration);
  const stepIndex = Number(session.stepIndex);
  const startedAt = Number(session.startedAt);
  if (!sessionId || !workoutId || !status
    || !Number.isFinite(elapsedMs) || elapsedMs < 0
    || !Number.isFinite(plannedDuration) || plannedDuration < 1 || plannedDuration > 300
    || !Number.isInteger(stepIndex) || stepIndex < 0
    || (status === "running" && (session.startedAt === null || session.startedAt === undefined
      || !Number.isFinite(startedAt) || startedAt < 0))) {
    return null;
  }
  return {
    sessionId,
    workoutId,
    plannedDuration,
    planLevel: normalizeTrainingLevel(session.planLevel || "beginner"),
    scheduledSessionId: typeof session.scheduledSessionId === "string" && session.scheduledSessionId.trim()
      ? session.scheduledSessionId.trim()
      : null,
    stepIndex,
    elapsedMs,
    startedAt: status === "running" ? startedAt : null,
    timer: normalizeActiveWorkoutTimer(session.timer),
    status,
    ...(["full", "partial"].includes(session.completionStatus)
      ? { completionStatus: session.completionStatus }
      : {}),
    ...(Array.isArray(session.completedExercises)
      ? { completedExercises: normalizeActiveWorkoutExerciseResults(session.completedExercises) }
      : {})
  };
}

function getActiveWorkoutElapsedMilliseconds(session, now = Date.now()) {
  const elapsedMs = Number(session?.elapsedMs);
  const accumulated = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : 0;
  if (session?.status !== "running") return accumulated;
  const startedAt = Number(session.startedAt);
  const currentTime = Number(now);
  if (!Number.isFinite(startedAt) || !Number.isFinite(currentTime)) return accumulated;
  return accumulated + Math.max(0, currentTime - startedAt);
}

function formatActiveWorkoutDurationClock(session, now = Date.now()) {
  const elapsedSeconds = Math.floor(getActiveWorkoutElapsedMilliseconds(session, now) / 1000);
  return `${String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:${String(elapsedSeconds % 60).padStart(2, "0")}`;
}

function getActiveWorkoutDurationMinutes(session, now = Date.now()) {
  return getWorkoutDurationMinutes(getActiveWorkoutElapsedMilliseconds(session, now) / 1000);
}

function getWorkoutCompletionDurationMinutes(session, currentDuration, preserveCurrentDuration = false) {
  const existingDuration = Number(currentDuration);
  if (preserveCurrentDuration && Number.isInteger(existingDuration)
    && existingDuration >= 1 && existingDuration <= 300) {
    return existingDuration;
  }
  return getActiveWorkoutDurationMinutes(session);
}

function pauseActiveWorkoutSession(session, now = Date.now()) {
  const normalized = normalizeActiveWorkoutSession(session);
  if (!normalized || normalized.status !== "running") return normalized;
  return {
    ...normalized,
    elapsedMs: getActiveWorkoutElapsedMilliseconds(normalized, now),
    startedAt: null,
    status: "paused"
  };
}

function resumeActiveWorkoutSession(session, now = Date.now()) {
  const normalized = normalizeActiveWorkoutSession(session);
  const currentTime = Number(now);
  if (!normalized || normalized.status !== "paused" || !Number.isFinite(currentTime) || currentTime < 0) {
    return normalized;
  }
  return { ...normalized, startedAt: currentTime, status: "running" };
}

function completeActiveWorkoutSession(session, now = Date.now(), completionStatus = null) {
  const normalized = normalizeActiveWorkoutSession(session);
  if (!normalized || normalized.status === "completed") return normalized;
  const resolvedCompletionStatus = ["full", "partial"].includes(completionStatus)
    ? completionStatus
    : normalized.completionStatus;
  return {
    ...normalized,
    elapsedMs: getActiveWorkoutElapsedMilliseconds(normalized, now),
    startedAt: null,
    status: "completed",
    ...(resolvedCompletionStatus ? { completionStatus: resolvedCompletionStatus } : {})
  };
}

function getWorkoutCompletionStatusLabel(completionStatus) {
  if (completionStatus === "full") return "Full Workout";
  if (completionStatus === "partial") return "Partial Workout";
  return "Completion status unavailable";
}

function normalizeCompletionFormDraft(draft) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)
    || draft.version !== COMPLETION_DRAFT_VERSION
    || typeof draft.sessionId !== "string" || !draft.sessionId.trim()
    || !draft.values || typeof draft.values !== "object" || Array.isArray(draft.values)) {
    return null;
  }

  const values = draft.values;
  const stringFields = ["name", "location", "duration", "feeling", "date", "notes"];
  if (!stringFields.every((field) => typeof values[field] === "string")
    || values.name.length > 1000
    || values.duration.length > 20
    || values.date.length > 10
    || (values.date && !isValidDateKey(values.date))
    || values.notes.length > 2000
    || !["At home", "At the gym"].includes(values.location)
    || !["Good", "Okay", "Challenging", "Relaxing"].includes(values.feeling)
    || !Array.isArray(values.exercises) || values.exercises.length > 200) {
    return null;
  }

  const exercises = [];
  for (const exercise of values.exercises) {
    if (!exercise || typeof exercise !== "object" || Array.isArray(exercise)
      || (exercise.id !== undefined && (typeof exercise.id !== "string" || exercise.id.length > 128))
      || typeof exercise.name !== "string" || exercise.name.length > 60
      || typeof exercise.sets !== "string" || exercise.sets.length > 20
      || typeof exercise.reps !== "string" || exercise.reps.length > 20
      || typeof exercise.weight !== "string" || exercise.weight.length > 20
      || !["kg", "lb"].includes(exercise.weightUnit)
      || typeof exercise.notes !== "string" || exercise.notes.length > 1000) {
      return null;
    }

    exercises.push({
      ...(exercise.id === undefined ? {} : { id: exercise.id }),
      name: exercise.name,
      sets: exercise.sets,
      reps: exercise.reps,
      weight: exercise.weight,
      weightUnit: exercise.weightUnit,
      notes: exercise.notes
    });
  }

  return {
    version: COMPLETION_DRAFT_VERSION,
    sessionId: draft.sessionId.trim(),
    values: {
      name: values.name,
      location: values.location,
      duration: values.duration,
      feeling: values.feeling,
      date: values.date,
      notes: values.notes,
      exercises
    }
  };
}

function getCompletionFormDraftForSession(draft, sessionId) {
  const normalized = normalizeCompletionFormDraft(draft);
  return normalized && normalized.sessionId === sessionId ? normalized : null;
}

function readCompletionFormDraft(storage) {
  if (!storage || typeof storage.getItem !== "function" || typeof storage.removeItem !== "function") {
    return { draft: null, error: new Error("Completion draft storage is unavailable.") };
  }

  let serialized;
  try {
    serialized = storage.getItem(COMPLETION_DRAFT_KEY);
  } catch (error) {
    return { draft: null, error };
  }
  if (serialized === null) return { draft: null, error: null };

  let parsed;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    parsed = null;
  }
  const draft = normalizeCompletionFormDraft(parsed);
  if (draft) return { draft, error: null };

  safeStorage.backupCorrupted(COMPLETION_DRAFT_KEY, serialized, storage);
  try {
    storage.removeItem(COMPLETION_DRAFT_KEY);
    return { draft: null, error: null, discarded: true };
  } catch (error) {
    return { draft: null, error };
  }
}

function writeCompletionFormDraft(storage, draft) {
  const normalized = normalizeCompletionFormDraft(draft);
  if (!normalized) {
    return { success: false, error: new TypeError("Completion draft is invalid.") };
  }
  if (!storage || typeof storage.setItem !== "function") {
    return { success: false, error: new Error("Completion draft storage is unavailable.") };
  }
  try {
    storage.setItem(COMPLETION_DRAFT_KEY, JSON.stringify(normalized));
    return { success: true, error: null };
  } catch (error) {
    return { success: false, error };
  }
}

function clearCompletionFormDraft(storage, sessionId) {
  const current = readCompletionFormDraft(storage);
  if (current.error) return { success: false, error: current.error, cleared: false };
  if (!current.draft || current.draft.sessionId !== sessionId) {
    return { success: true, error: null, cleared: false };
  }
  try {
    storage.removeItem(COMPLETION_DRAFT_KEY);
    return { success: true, error: null, cleared: true };
  } catch (error) {
    return { success: false, error, cleared: false };
  }
}

function formatWorkoutElapsedTime(elapsedSeconds) {
  const value = Number(elapsedSeconds);
  const seconds = Math.max(0, Number.isFinite(value) ? Math.floor(value) : 0);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes && remainingSeconds) return `${minutes} min ${remainingSeconds} sec`;
  if (minutes) return `${minutes} min`;
  return `${remainingSeconds} sec`;
}

function getTimerRemainingMilliseconds(endTime, now) {
  if (!Number.isFinite(endTime) || !Number.isFinite(now)) return 0;
  return Math.max(0, endTime - now);
}

function getTimerRemainingSeconds(endTime, now) {
  return Math.ceil(getTimerRemainingMilliseconds(endTime, now) / 1000);
}

function getTrainingLevelLabel(level = "beginner") {
  return ({ beginner: "Beginner", intermediate: "Intermediate", professional: "Professional" })[normalizeTrainingLevel(level)] || "Beginner";
}

function getLevelPlanMeta(level = "beginner") {
  const normalized = normalizeTrainingLevel(level);
  const label = getTrainingLevelLabel(normalized);

  const planMeta = {
    beginner: {
      label,
      heading: "Your beginner plan.",
      summary: "Choose a 10–30 minute session to build your routine at a comfortable pace.",
      startButton: "Start my beginner plan",
      subheading: "A gentle introduction to movement, structure, and consistency."
    },
    intermediate: {
      label,
      heading: "Your intermediate plan.",
      summary: "Choose a 30–60 minute session with room for focused work and recovery.",
      startButton: "Start my intermediate plan",
      subheading: "A balanced next step that builds strength, control, and confidence."
    },
    professional: {
      label,
      heading: "Your professional plan.",
      summary: "Choose a 60–90 minute session with paced work and planned recovery.",
      startButton: "Start my professional plan",
      subheading: "A performance-focused routine that keeps the quality high and the effort deliberate."
    }
  };

  return planMeta[normalized] || planMeta.beginner;
}

function getWorkoutPoolForLevel(level = "beginner", mode = "home") {
  const normalizedLevel = normalizeTrainingLevel(level);
  const normalizedMode = normalizeMode(mode);
  const pool = workouts.filter((workout) => workout.location === normalizedMode);

  if (!pool.length) return workouts;

  if (normalizedLevel === "beginner") {
    return pool.filter((workout) => workout.level.toLowerCase().includes("beginner") || workout.level === "All levels");
  }

  if (normalizedLevel === "intermediate") {
    const specific = pool.filter((workout) => workout.level.toLowerCase().includes("intermediate"));
    if (specific.length) return specific;
    return pool.slice(0, 3);
  }

  const advanced = pool.filter((workout) => workout.level.toLowerCase().includes("professional"));
  if (advanced.length) return advanced;

  const mixed = pool.filter((workout) => workout.level.toLowerCase().includes("intermediate") || workout.level.toLowerCase().includes("professional"));
  return mixed.length ? mixed : pool.slice(0, 3);
}

function isEquipmentFreeWorkout(workout) {
  return workout?.equipmentRequirements?.equipmentFree === true
    && workout.equipmentRequirements.reviewRequired !== true;
}

function workoutUsesAvailableEquipment(workout, inventory) {
  const requirements = workout?.equipmentRequirements;
  const usesRequired = (required) => Array.isArray(required)
    && required.some((item) => hasEquipment(inventory, item));
  const usesAlternativeGroup = (group) => Array.isArray(group)
    && group.some((item) => typeof item === "string" && hasEquipment(inventory, item));
  const usesExerciseAlternative = (group) => Array.isArray(group)
    && group.some((option) => option?.equipmentFree !== true && usesRequired(option?.required));

  return usesRequired(requirements?.required)
    || usesRequired(requirements?.optional)
    || (Array.isArray(requirements?.alternativeGroups)
      && requirements.alternativeGroups.some(usesAlternativeGroup))
    || (Array.isArray(workout?.exerciseEquipment)
      && workout.exerciseEquipment.some((exercise) =>
        usesRequired(exercise?.required)
        || usesRequired(exercise?.optional)
        || (Array.isArray(exercise?.alternativeGroups)
          && exercise.alternativeGroups.some(usesExerciseAlternative))
      ));
}

const MACHINE_EQUIPMENT_NAMES = new Set([
  "leg press machine",
  "seated row machine",
  "chest press machine",
  "lat pulldown machine"
]);

function hasEquipment(inventory, equipment) {
  const normalizedInventory = normalizeEquipmentInventory(inventory);
  if (!normalizedInventory.recorded) return false;
  const normalizedEquipment = normalizeEquipmentName(equipment);
  if (normalizedInventory.items.includes(normalizedEquipment)) return true;
  if (normalizedEquipment === "gym machines") {
    return normalizedInventory.items.some((item) => MACHINE_EQUIPMENT_NAMES.has(item));
  }
  return MACHINE_EQUIPMENT_NAMES.has(normalizedEquipment)
    && normalizedInventory.items.includes("gym machines");
}

function checkRequiredEquipment(requiredEquipment, inventory) {
  const normalizedInventory = normalizeEquipmentInventory(inventory);
  const unresolvedMetadata = [];
  if (!Array.isArray(requiredEquipment)
    || requiredEquipment.some((item) => typeof item !== "string" || !item.trim())) {
    unresolvedMetadata.push("Required equipment metadata is missing or malformed.");
  }

  const required = Array.isArray(requiredEquipment)
    ? requiredEquipment.filter((item) => typeof item === "string" && item.trim()).map(normalizeEquipmentName)
    : [];
  required.filter((item) => !EQUIPMENT_REQUIREMENT_NAMES.has(item)).forEach((item) => {
    unresolvedMetadata.push(`Unrecognized required equipment "${item}".`);
  });
  const missingEquipment = normalizedInventory.recorded
    ? [...new Set(required.filter((item) => !hasEquipment(normalizedInventory, item)))]
    : [];
  return {
    compatible: unresolvedMetadata.length === 0
      && normalizedInventory.recorded
      && missingEquipment.length === 0,
    inventoryStatus: normalizedInventory.status,
    requiredEquipment: required,
    missingEquipment,
    unresolvedMetadata
  };
}

function validateEquipmentRequirementsMetadata(metadata, scope) {
  const unresolvedMetadata = [];
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return {
      valid: false,
      unresolvedMetadata: [`${scope} equipment metadata is missing or malformed.`]
    };
  }
  if (!Array.isArray(metadata.required)
    || metadata.required.some((item) => typeof item !== "string" || !item.trim())) {
    unresolvedMetadata.push(`${scope} required equipment metadata is missing or malformed.`);
  }
  if (!Array.isArray(metadata.alternativeGroups)) {
    unresolvedMetadata.push(`${scope} alternative equipment metadata is missing or malformed.`);
  }
  if (!Array.isArray(metadata.optional)
    || metadata.optional.some((item) => typeof item !== "string" || !item.trim())) {
    unresolvedMetadata.push(`${scope} optional equipment metadata is missing or malformed.`);
  }
  if (typeof metadata.equipmentFree !== "boolean") {
    unresolvedMetadata.push(`${scope} equipment-free status is missing or malformed.`);
  }
  if (typeof metadata.reviewRequired !== "boolean") {
    unresolvedMetadata.push(`${scope} review status is missing or malformed.`);
  }
  if (typeof metadata.reviewNote !== "string") {
    unresolvedMetadata.push(`${scope} review note is missing or malformed.`);
  }
  return { valid: unresolvedMetadata.length === 0, unresolvedMetadata };
}

function evaluateExerciseEquipmentCompatibility(exerciseMetadata, inventory) {
  const normalizedInventory = normalizeEquipmentInventory(inventory);
  const unresolvedMetadata = [];
  const label = typeof exerciseMetadata?.exercise === "string" ? exerciseMetadata.exercise : "";
  const validation = validateEquipmentRequirementsMetadata(exerciseMetadata, "Exercise");
  unresolvedMetadata.push(...validation.unresolvedMetadata);

  if (exerciseMetadata?.reviewRequired === true) {
    unresolvedMetadata.push(exerciseMetadata.reviewNote
      ? `Exercise requires review: ${exerciseMetadata.reviewNote}`
      : "Exercise equipment requirements are flagged for review.");
  }

  const required = Array.isArray(exerciseMetadata?.required)
    ? exerciseMetadata.required.filter((item) => typeof item === "string" && item.trim())
      .map(normalizeEquipmentName)
    : [];
  required.filter((item) => !EQUIPMENT_REQUIREMENT_NAMES.has(item)).forEach((item) => {
    unresolvedMetadata.push(`Unrecognized required equipment "${item}".`);
  });
  const optionalEquipment = Array.isArray(exerciseMetadata?.optional)
    ? exerciseMetadata.optional.filter((item) => typeof item === "string" && item.trim())
      .map(normalizeEquipmentName)
    : [];
  const missingEquipment = new Set();
  if (normalizedInventory.recorded) {
    required.forEach((item) => {
      if (!hasEquipment(normalizedInventory, item)) missingEquipment.add(item);
    });
  }

  if (exerciseMetadata?.equipmentFree === true && required.length > 0) {
    unresolvedMetadata.push("Exercise is marked equipment-free but also lists required equipment.");
  }

  const availableAlternatives = [];
  const alternativeGroups = Array.isArray(exerciseMetadata?.alternativeGroups)
    ? exerciseMetadata.alternativeGroups
    : [];
  const alternativeGroupsSatisfied = alternativeGroups.map((group, groupIndex) => {
    if (!Array.isArray(group) || group.length === 0) {
      unresolvedMetadata.push(`Alternative group ${groupIndex + 1} is empty or malformed.`);
      return false;
    }

    const optionResults = group.map((option) => {
      if (!option || typeof option !== "object" || Array.isArray(option)
        || typeof option.label !== "string" || !option.label.trim()
        || !Array.isArray(option.required)
        || option.required.some((item) => typeof item !== "string" || !item.trim())
        || typeof option.equipmentFree !== "boolean") {
        unresolvedMetadata.push(`Alternative group ${groupIndex + 1} contains malformed option metadata.`);
        return { available: false, missingEquipment: [] };
      }

      const optionRequired = option.required.map(normalizeEquipmentName);
      optionRequired.filter((item) => !EQUIPMENT_REQUIREMENT_NAMES.has(item)).forEach((item) => {
        unresolvedMetadata.push(`Alternative "${option.label}" has unrecognized required equipment "${item}".`);
      });
      if (option.equipmentFree && optionRequired.length > 0) {
        unresolvedMetadata.push(`Alternative "${option.label}" is marked equipment-free but requires equipment.`);
      }
      if (!optionRequired.length && !option.equipmentFree) {
        unresolvedMetadata.push(`Alternative "${option.label}" has no stated equipment or verified equipment-free option.`);
      }
      const optionMissing = normalizedInventory.recorded
        ? optionRequired.filter((item) => !hasEquipment(normalizedInventory, item))
        : [];
      const available = option.equipmentFree && optionRequired.length === 0
        || normalizedInventory.recorded && optionMissing.length === 0 && optionRequired.length > 0;
      const result = {
        available,
        label: option.label,
        exercise: typeof option.exercise === "string" ? option.exercise : null,
        requiredEquipment: optionRequired,
        missingEquipment: optionMissing,
        equipmentFree: option.equipmentFree
      };
      if (available) availableAlternatives.push({ group: groupIndex + 1, ...result });
      return result;
    });

    const groupSatisfied = optionResults.some((option) => option.available);
    if (!groupSatisfied && normalizedInventory.recorded) {
      optionResults.flatMap((option) => option.missingEquipment).forEach((item) => missingEquipment.add(item));
    }
    return groupSatisfied;
  });

  const hasFreeOption = exerciseMetadata?.equipmentFree === true
    && required.length === 0;
  const requiredSatisfied = normalizedInventory.recorded
    ? [...missingEquipment].filter((item) => required.includes(item)).length === 0
    : required.length === 0;
  const alternativesSatisfied = alternativeGroupsSatisfied.every(Boolean);
  const hasCompatibilityPath = hasFreeOption
    || requiredSatisfied && alternativesSatisfied;
  const unresolved = [...new Set(unresolvedMetadata)];

  return {
    compatible: unresolved.length === 0 && hasCompatibilityPath,
    exercise: label || null,
    inventoryStatus: normalizedInventory.status,
    unrecognizedInventory: normalizedInventory.unknownItems,
    requiredEquipment: required,
    optionalEquipment,
    missingEquipment: [...missingEquipment],
    availableAlternatives,
    unresolvedMetadata: unresolved,
    equipmentFreeOption: hasFreeOption
  };
}

function evaluateWorkoutEquipmentCompatibility(workout, inventory) {
  const normalizedInventory = normalizeEquipmentInventory(inventory);
  const unresolvedMetadata = [];
  const workoutMetadata = workout?.equipmentRequirements;
  const validation = validateEquipmentRequirementsMetadata(workoutMetadata, "Workout");
  unresolvedMetadata.push(...validation.unresolvedMetadata);

  if (workoutMetadata?.reviewRequired === true) {
    unresolvedMetadata.push(workoutMetadata.reviewNote
      ? `Workout requires review: ${workoutMetadata.reviewNote}`
      : "Workout equipment requirements are flagged for review.");
  }

  const workoutRequired = Array.isArray(workoutMetadata?.required)
    ? workoutMetadata.required.filter((item) => typeof item === "string" && item.trim())
      .map(normalizeEquipmentName)
    : [];
  workoutRequired.filter((item) => !EQUIPMENT_REQUIREMENT_NAMES.has(item)).forEach((item) => {
    unresolvedMetadata.push(`Unrecognized required equipment "${item}".`);
  });
  const missingEquipment = new Set();
  if (normalizedInventory.recorded) {
    workoutRequired.forEach((item) => {
      if (!hasEquipment(normalizedInventory, item)) missingEquipment.add(item);
    });
  }

  const workoutAlternativeGroups = Array.isArray(workoutMetadata?.alternativeGroups)
    ? workoutMetadata.alternativeGroups
    : [];
  const workoutAvailableAlternatives = [];
  const workoutAlternativesSatisfied = workoutAlternativeGroups.map((group, groupIndex) => {
    if (!Array.isArray(group) || group.length === 0
      || group.some((item) => typeof item !== "string" || !item.trim())) {
      unresolvedMetadata.push(`Workout alternative group ${groupIndex + 1} is empty or malformed.`);
      return false;
    }
    const normalizedOptions = group.map(normalizeEquipmentName);
    normalizedOptions.filter((item) => !EQUIPMENT_REQUIREMENT_NAMES.has(item)).forEach((item) => {
      unresolvedMetadata.push(`Workout alternative group ${groupIndex + 1} has unrecognized equipment "${item}".`);
    });
    const availableOptions = normalizedInventory.recorded
      ? normalizedOptions.filter((item) => hasEquipment(normalizedInventory, item))
      : [];
    const satisfied = availableOptions.length > 0;
    availableOptions.forEach((item) => {
      workoutAvailableAlternatives.push({
        scope: "workout",
        group: groupIndex + 1,
        equipment: item
      });
    });
    if (!satisfied && normalizedInventory.recorded) {
      normalizedOptions.forEach((item) => missingEquipment.add(item));
    }
    return satisfied;
  });

  const moves = Array.isArray(workout?.moves) ? workout.moves : [];
  if (!Array.isArray(workout?.moves)) {
    unresolvedMetadata.push("Workout movement list is missing or malformed.");
  }
  const exerciseEquipment = Array.isArray(workout?.exerciseEquipment)
    ? workout.exerciseEquipment
    : [];
  if (!Array.isArray(workout?.exerciseEquipment)
    || exerciseEquipment.length !== moves.length) {
    unresolvedMetadata.push("Exercise equipment metadata is missing or does not match the workout movements.");
  }

  const exercises = moves.map((move, index) => {
    const metadata = exerciseEquipment[index];
    const result = evaluateExerciseEquipmentCompatibility(metadata, normalizedInventory);
    if (metadata && typeof metadata.exercise === "string" && metadata.exercise !== move) {
      result.unresolvedMetadata.push("Exercise equipment metadata does not match its workout movement.");
      result.compatible = false;
    }
    if (metadata?.required && Array.isArray(metadata.required)) {
      result.missingEquipment.forEach((item) => missingEquipment.add(item));
    }
    result.unresolvedMetadata.forEach((reason) => {
      unresolvedMetadata.push({
        scope: "exercise",
        exercise: move,
        reason
      });
    });
    return result;
  });

  if (exerciseEquipment.length > moves.length) {
    unresolvedMetadata.push("Exercise equipment metadata contains entries without matching movements.");
  }
  if (workoutMetadata?.equipmentFree === true
    && exercises.some((exercise) => !exercise.equipmentFreeOption)) {
    unresolvedMetadata.push("Workout is marked equipment-free but not every movement has a verified free option.");
  }

  const compatible = unresolvedMetadata.length === 0
    && moves.length > 0
    && workoutRequired.every((item) => hasEquipment(normalizedInventory, item))
    && workoutAlternativesSatisfied.every(Boolean)
    && exercises.every((exercise) => exercise.compatible);
  const availableAlternatives = exercises.flatMap((exercise) =>
    exercise.availableAlternatives.map((alternative) => ({
      scope: "exercise",
      exercise: exercise.exercise,
      ...alternative
    }))
  );

  return {
    compatible,
    inventoryStatus: normalizedInventory.status,
    unrecognizedInventory: normalizedInventory.unknownItems,
    missingEquipment: [...missingEquipment],
    availableAlternatives: [...workoutAvailableAlternatives, ...availableAlternatives],
    unresolvedMetadata,
    exercises
  };
}

function applyWorkoutPreferences(candidates, preferences = {}, options = {}) {
  if (!candidates.length) return null;
  let preferred = candidates.filter((workout) => {
    const workoutReview = Boolean(workout?.equipmentRequirements?.reviewRequired);
    const exerciseReview = Array.isArray(workout?.exerciseEquipment)
      && workout.exerciseEquipment.some((item) => Boolean(item?.reviewRequired));
    return !workoutReview && !exerciseReview;
  });
  if (!preferred.length) return null;
  const inventory = normalizeEquipmentInventory(
    preferences.equipmentInventory ?? (preferences.equipment === "none" ? [] : null)
  );
  const chooseRotated = (matches) => {
    const ordered = matches;
    const requestedIndex = Number.isInteger(options.rotationIndex) && options.rotationIndex >= 0
      ? options.rotationIndex
      : 0;
    return ordered[requestedIndex % ordered.length];
  };

  if (inventory.recorded) {
    preferred = preferred.filter((workout) =>
      evaluateWorkoutEquipmentCompatibility(workout, inventory).compatible
    );
    if (options.requireEquipmentUse === true) {
      preferred = preferred.filter((workout) => workoutUsesAvailableEquipment(workout, inventory));
    }
    if (!preferred.length) return null;
    if (options.enforceEquipmentInventory === true || inventory.recorded) {
      preferred.sort((left, right) => {
        const equipmentUseCount = (workout) =>
          (workout.equipmentRequirements.required?.length || 0)
          + (workout.equipmentRequirements.alternativeGroups?.length || 0);
        return equipmentUseCount(right) - equipmentUseCount(left);
      });
    }
  } else {
    preferred = preferred.filter(isEquipmentFreeWorkout);
    if (!preferred.length) return null;
  }

  const sessionLength = Number(preferences.sessionLength);
  if (sessionLength > 0) {
    const withinTime = preferred.filter((workout) => workout.duration <= sessionLength);
    if (withinTime.length) {
      return chooseRotated(withinTime.sort((a, b) => b.duration - a.duration));
    }
    return chooseRotated(preferred.sort((a, b) => Math.abs(a.duration - sessionLength) - Math.abs(b.duration - sessionLength)));
  }

  return chooseRotated(preferred);
}

function getRecommendedWorkout(level = "beginner", mode = "home", goal = "balanced", preferences = {}, options = {}) {
  const normalizedLevel = normalizeTrainingLevel(level);
  const normalizedMode = normalizeMode(mode);
  const normalizedGoal = normalizePlanGoal(goal);
  const inventory = normalizeEquipmentInventory(
    preferences.equipmentInventory ?? (preferences.equipment === "none" ? [] : null)
  );
  const includeDailyOnlyWorkouts = options.enforceEquipmentInventory === true || inventory.recorded;
  const recommendationCatalog = includeDailyOnlyWorkouts
    ? workouts
    : workouts.filter((workout) => workout.dailyRecommendationOnly !== true);
  const levelPool = getWorkoutPoolForLevel(normalizedLevel, normalizedMode)
    .filter((workout) => includeDailyOnlyWorkouts || workout.dailyRecommendationOnly !== true);
  let candidates;
  let fallbackCandidates = [];

  if (normalizedGoal === "balanced") {
    const exactLevel = recommendationCatalog.filter((workout) =>
      workout.location === normalizedMode
      && workout.focus === "balanced"
      && workout.level.toLowerCase() === normalizedLevel
    );
    const allLevels = recommendationCatalog.filter((workout) =>
      workout.location === normalizedMode
      && workout.focus === "balanced"
      && workout.level === "All levels"
    );
    candidates = exactLevel.length ? exactLevel : allLevels.length ? allLevels : levelPool;
    if (exactLevel.length) fallbackCandidates = allLevels;
  } else {
    candidates = recommendationCatalog.filter((workout) => workout.location === normalizedMode && workout.focus === normalizedGoal);
    const exactLevel = candidates.filter((workout) => workout.level.toLowerCase() === normalizedLevel);
    const allLevels = candidates.filter((workout) => workout.level === "All levels");
    candidates = exactLevel.length ? exactLevel : allLevels.length ? allLevels : candidates.length ? candidates : levelPool;
    if (exactLevel.length) fallbackCandidates = allLevels;
  }

  const preferredWorkout = applyWorkoutPreferences(candidates, preferences, options)
    || (fallbackCandidates.length ? applyWorkoutPreferences(fallbackCandidates, preferences, options) : null);
  if (!preferredWorkout) return null;
  const sessionLength = Number(preferences.sessionLength);
  const enforceRecordedInventory = options.enforceEquipmentInventory === true && inventory.recorded;
  if (!enforceRecordedInventory && sessionLength > 0 && preferredWorkout.duration > sessionLength) {
    const expandedPool = [...new Set([
      ...levelPool,
      ...recommendationCatalog.filter((workout) => workout.location === normalizedMode)
    ])];
    const shorterOption = applyWorkoutPreferences(expandedPool, preferences, options);
    if (shorterOption && shorterOption.duration < preferredWorkout.duration) return shorterOption;
  }
  return preferredWorkout;
}

function getDailyRecommendedWorkout(level = "beginner", mode = "home", goal = "balanced", preferences = {}) {
  return getRecommendedWorkout(level, mode, goal, preferences, { enforceEquipmentInventory: true });
}

function getDailyWorkoutNoMatchMessage(focus = "balanced", focusControlPosition = "above") {
  const focusLabels = { balanced: "Balanced", cardio: "Cardio", strength: "Strength", mobility: "Mobility" };
  const selectedFocus = normalizePlanGoal(focus);
  const controlsPosition = focusControlPosition === "below" ? "below" : "above";
  return `No verified ${focusLabels[selectedFocus].toLowerCase()} workout matches your current location and equipment. Choose another focus using the buttons ${controlsPosition}; your focus changes only after you select one.`;
}

function getPlanGuidance(goal = "balanced") {
  const guidance = {
    balanced: "Keep an even pace, use the easier option when needed, and take a short rest between movements. Stop if you feel pain, dizziness, or unwell.",
    cardio: "Start at a pace where you can still speak comfortably. Follow the easy and brisk intervals, and slow down or rest whenever you need.",
    strength: "Choose a resistance you can control with steady form. Rest between sets, move smoothly, and stop if you feel pain, dizziness, or unwell.",
    mobility: "Move slowly through a comfortable range and breathe normally. Do not bounce or force a stretch; pause if anything hurts."
  };

  return guidance[normalizePlanGoal(goal)];
}

function buildWeeklyRoutine(goal = "balanced", frequency = 3) {
  const sessions = Math.min(Math.max(Number(frequency) || 3, 1), 5);
  const routine = {
    balanced: "Spread sessions across the week and leave a rest day between harder efforts. Keep each session steady and full-body.",
    cardio: "Spread sessions across the week, alternating comfortable steady movement with the brisk intervals in your workout. Keep recovery days easy.",
    strength: "Schedule sessions on nonconsecutive days so your muscles can recover. Focus on controlled repetitions rather than adding speed.",
    mobility: "Use short, gentle sessions throughout the week. A little comfortable movement on rest days is fine; never force a stretch."
  };

  return `${sessions} session${sessions === 1 ? "" : "s"} this week. ${routine[normalizePlanGoal(goal)]}`;
}

function syncTrainingProfile() {
  const selectedLevel = normalizeTrainingLevel(appData.planLevel || appData.trainingLevel || "beginner");
  Object.assign(appData, updateCanonicalPreferences(appData, { level: selectedLevel }));
  return appData.trainingLevel;
}

function getLevelProgressMeta() {
  const level = normalizeTrainingLevel(appData.planLevel || appData.trainingLevel || "beginner");
  return {
    level,
    label: "Chosen by you · Change any time"
  };
}

function updateLevelProgressMeter() {
  const profileLevel = $("#profileLevelText");
  const levelBadge = $("#heroLevelBadge");
  const meta = getLevelProgressMeta();
  const levelName = getTrainingLevelLabel(meta.level);

  if (profileLevel) profileLevel.textContent = `${levelName} · Chosen by you`;
  if (levelBadge) levelBadge.textContent = `♧ ${levelName}`;
}

function getLevelChangeSuggestion(logs = [], selectedLevel = "beginner") {
  const currentLevel = normalizeTrainingLevel(selectedLevel);
  const nextLevel = {
    beginner: "intermediate",
    intermediate: "professional"
  }[currentLevel];
  if (!nextLevel || !Array.isArray(logs)) return null;

  const recentSessions = logs
    .filter((log) => !log.planLevel || normalizeTrainingLevel(log.planLevel) === currentLevel)
    .slice()
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
    .slice(0, 4);
  if (recentSessions.length < 4) return null;

  const manageableSessions = recentSessions.filter((log) => ["good", "relaxing"].includes(String(log.feeling || "").trim().toLowerCase())).length;
  if (manageableSessions < 3) return null;

  return {
    currentLevel,
    nextLevel,
    manageableSessions,
    totalSessions: recentSessions.length
  };
}

const FITNESS_ASSESSMENT_WEIGHTS = {
  strength: 25,
  endurance: 20,
  technique: 25,
  mobility: 15,
  consistency: 15
};

const FITNESS_ASSESSMENT_OPTIONS = {
  experience: new Set(["new", "under-6-months", "6-to-24-months", "over-2-years"]),
  strength: new Set(["25", "45", "70", "90"]),
  endurance: new Set(["25", "45", "70", "90"]),
  technique: new Set(["25", "45", "70", "90"]),
  mobility: new Set(["25", "45", "70", "90"]),
  consistency: new Set(["20", "40", "65", "90"])
};

function getFitnessAssessmentResult(answers = {}, { date = new Date(), evidence = "self-report" } = {}) {
  if (!answers || !FITNESS_ASSESSMENT_OPTIONS.experience.has(String(answers.experience || ""))) {
    return { valid: false, error: "Choose an experience range to continue." };
  }

  const categories = {};
  let answeredWeight = 0;
  let weightedPoints = 0;
  for (const [category, weight] of Object.entries(FITNESS_ASSESSMENT_WEIGHTS)) {
    const rawValue = String(answers[category] || "");
    if (!rawValue) continue;
    if (!FITNESS_ASSESSMENT_OPTIONS[category].has(rawValue)) {
      return { valid: false, error: `Choose a listed response for ${category}, or skip that section.` };
    }
    const score = Number(rawValue);
    categories[category] = score;
    answeredWeight += weight;
    weightedPoints += score * weight;
  }

  if (Object.keys(categories).length < 3) {
    return { valid: false, error: "Answer at least three categories, or skip any movement you cannot do comfortably." };
  }
  const score = Math.round(weightedPoints / answeredWeight);
  const hasCoreEvidence = ["strength", "endurance", "technique"].every((category) => category in categories);
  const experienceSupportsAdvanced = ["6-to-24-months", "over-2-years"].includes(answers.experience);
  const level = score >= 70 && hasCoreEvidence && categories.consistency >= 65 && experienceSupportsAdvanced
    ? "advanced"
    : score >= 45
      ? "intermediate"
      : "beginner";
  const priorScores = Array.isArray(answers.priorScores) ? answers.priorScores : [];
  const previous = priorScores.length ? priorScores[priorScores.length - 1] : null;
  const daysSincePrevious = previous && previous.date
    ? getCalendarDayDifference(getAssessmentDateKey(date), previous.date)
    : null;

  return {
    valid: true,
    result: {
      id: `${getAssessmentDateKey(date)}-${Date.now()}`,
      date: getAssessmentDateKey(date),
      experience: answers.experience,
      categories,
      score,
      level,
      evidence: `${evidence} · ${Object.keys(categories).length} of 5 categories`,
      previousScore: previous ? previous.score : null,
      scoreChange: previous ? score - previous.score : null,
      levelChanged: Boolean(previous && daysSincePrevious >= 28 && previous.level !== level),
      daysSincePrevious
    }
  };
}

function getRecentConsistencyScore(logs = [], asOf = new Date(), archivedActivity = []) {
  const end = new Date(asOf);
  end.setHours(23, 59, 59, 999);
  const start = new Date(end);
  start.setDate(start.getDate() - 27);
  start.setHours(0, 0, 0, 0);
  const recentDates = new Set(getWorkoutActivityRecords(logs, archivedActivity, asOf)
    .map((log) => String(log.date || ""))
    .filter((date) => {
      if (!isValidDateKey(date)) return false;
      const loggedAt = new Date(`${date}T12:00:00`);
      return loggedAt >= start && loggedAt <= end;
    }));
  if (!recentDates.size) return null;
  if (recentDates.size >= 12) return 90;
  if (recentDates.size >= 4) return 65;
  if (recentDates.size >= 2) return 40;
  return 20;
}

function getAssessmentTiming(lastAssessmentDate, today = new Date()) {
  if (!lastAssessmentDate) return { eligible: true, daysSince: null, daysUntilSuggested: 0 };
  const parsedDate = new Date(`${lastAssessmentDate}T12:00:00`);
  if (Number.isNaN(parsedDate.getTime())) return { eligible: true, daysSince: null, daysUntilSuggested: 0 };
  const currentDate = new Date(today);
  currentDate.setHours(12, 0, 0, 0);
  const daysSince = getCalendarDayDifference(getAssessmentDateKey(currentDate), lastAssessmentDate);
  return {
    eligible: daysSince >= 28,
    daysSince,
    daysUntilSuggested: Math.max(0, 35 - daysSince)
  };
}

function getCalendarDayDifference(laterDate, earlierDate) {
  const toDayNumber = (dateKey) => {
    const match = String(dateKey).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match || !isValidDateKey(dateKey)) return NaN;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000;
  };
  return toDayNumber(laterDate) - toDayNumber(earlierDate);
}

function getAssessmentDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidDateKey(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const date = new Date(0);
  date.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getFullYear() === Number(match[1])
    && date.getMonth() === Number(match[2]) - 1
    && date.getDate() === Number(match[3]);
}

function parseLocalDateKey(value) {
  if (!isValidDateKey(value)) return null;
  const [year, month, day] = String(value).split("-").map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(12, 0, 0, 0);
  return date;
}

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getLocalWeekRange(asOf = new Date()) {
  const start = new Date(asOf);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start: getLocalDateKey(start), end: getLocalDateKey(end) };
}

function getLocalWeekStartDateKey(date = new Date()) {
  const start = new Date(date);
  start.setHours(12, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return getLocalDateKey(start);
}

function createTrainingPlanSessionId(existingIds = new Set()) {
  let candidate = "";
  do {
    candidate = typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  } while (existingIds.has(candidate));
  existingIds.add(candidate);
  return candidate;
}

function normalizeTrainingPlan(trainingPlan) {
  const emptyPlan = {
    version: 2,
    weekStarts: [],
    sessions: []
  };
  if (!trainingPlan || typeof trainingPlan !== "object" || Array.isArray(trainingPlan)) return emptyPlan;

  const sessionsByDate = new Map();
  for (const rawSession of (Array.isArray(trainingPlan.sessions) ? trainingPlan.sessions : [])) {
    if (!rawSession || typeof rawSession !== "object" || Array.isArray(rawSession)) continue;
    const id = typeof rawSession.id === "string" ? rawSession.id.trim() : "";
    const date = String(rawSession.date || "");
    const type = rawSession.type;
    const status = rawSession.status;
    const workoutId = typeof rawSession.workoutId === "string" ? rawSession.workoutId.trim() : "";
    const completedLogId = rawSession.completedLogId === null || rawSession.completedLogId === undefined
      ? null
      : Number(rawSession.completedLogId);
    const rescheduledFrom = rawSession.rescheduledFrom === null || rawSession.rescheduledFrom === undefined
      ? null
      : String(rawSession.rescheduledFrom);

    if (!isValidDateKey(date)
      || !["workout", "rest"].includes(type)
      || !["scheduled", "completed", "missed", "rescheduled"].includes(status)
      || (type === "workout" && !workoutId)
      || (type === "rest" && workoutId)
      || (type === "rest" && status !== "scheduled")
      || (completedLogId !== null && (!Number.isSafeInteger(completedLogId) || completedLogId < 1))
      || (rescheduledFrom !== null && !isValidDateKey(rescheduledFrom))) continue;

    const workoutAvailable = type === "workout" && workouts.some((workout) => workout.id === workoutId);
    if (type === "workout" && !workoutAvailable && status !== "completed") continue;

    const createdAt = typeof rawSession.createdAt === "string" && Number.isFinite(Date.parse(rawSession.createdAt))
      ? rawSession.createdAt
      : new Date().toISOString();
    const baseWorkout = workoutAvailable ? workouts.find((workout) => workout.id === workoutId) : null;
    const plannedDuration = Number(rawSession.plannedDuration);
    const hasPlannedDuration = type === "workout"
      && Number.isInteger(plannedDuration)
      && plannedDuration >= Number(baseWorkout?.duration || 1)
      && plannedDuration <= 180;
    const { plannedDuration: _savedPlannedDuration, ...sessionFields } = rawSession;
    const session = {
      ...sessionFields,
      id,
      date,
      type,
      status,
      workoutId: type === "workout" ? workoutId : null,
      ...(hasPlannedDuration ? { plannedDuration } : {}),
      completedLogId,
      rescheduledFrom,
      createdAt,
      ...(type === "workout" && !workoutAvailable ? { workoutUnavailable: true } : {})
    };
    const current = sessionsByDate.get(date);
    const priority = (candidate) => [
      candidate.status === "completed" ? 1 : 0,
      candidate.type === "workout" ? 1 : 0,
      candidate.type === "workout" && !candidate.workoutUnavailable ? 1 : 0,
      candidate.completedLogId !== null ? 1 : 0
    ];
    const comparePriority = (left, right) => {
      const leftPriority = priority(left);
      const rightPriority = priority(right);
      for (let index = 0; index < leftPriority.length; index += 1) {
        if (leftPriority[index] !== rightPriority[index]) return leftPriority[index] - rightPriority[index];
      }
      return String(right.id).localeCompare(String(left.id));
    };
    if (!current || comparePriority(session, current) > 0) sessionsByDate.set(date, session);
  }

  const usedIds = new Set();
  const sessions = [...sessionsByDate.values()].map((session) => {
    let id = session.id;
    if (!id || usedIds.has(id)) id = createTrainingPlanSessionId(usedIds);
    else usedIds.add(id);
    return { ...session, id };
  }).sort((a, b) => a.date.localeCompare(b.date));
  const sessionWeekStarts = [...new Set(sessions.map((session) => getLocalWeekStartDateKey(parseLocalDateKey(session.date))))].sort();
  const legacyWeekStart = isValidDateKey(trainingPlan.weekStart)
    ? getLocalWeekStartDateKey(parseLocalDateKey(trainingPlan.weekStart))
    : "";
  const storedWeekStarts = Array.isArray(trainingPlan.weekStarts)
    ? trainingPlan.weekStarts.filter(isValidDateKey).map((date) => getLocalWeekStartDateKey(parseLocalDateKey(date)))
    : [];
  const weekStarts = sessionWeekStarts.length
    ? sessionWeekStarts
    : [...new Set([...storedWeekStarts, ...(legacyWeekStart ? [legacyWeekStart] : [])])].sort();
  const { weekStart: _legacyWeekStart, ...planFields } = trainingPlan;
  return { ...planFields, version: 2, weekStarts, sessions };
}

function hasWorkoutExerciseContent(exercise) {
  if (exercise === null || exercise === undefined) return false;
  if (typeof exercise !== "object" || Array.isArray(exercise)) {
    return String(exercise).trim() !== "";
  }
  return ["name", "sets", "reps", "weight", "notes"].some((key) => {
    const value = exercise[key];
    return value !== undefined && value !== null && String(value).trim() !== "";
  });
}

function normalizeWorkoutExercises(exercises) {
  if (!Array.isArray(exercises)) return [];
  const usedIds = new Set();

  return exercises.reduce((normalized, exercise, index) => {
    if (!hasWorkoutExerciseContent(exercise)) return normalized;

    const source = exercise;
    const name = String(source.name || "").trim().slice(0, 60);
    const sets = Number(source.sets);
    const reps = Number(source.reps);
    const weightRaw = source.weight === undefined || source.weight === null
      ? ""
      : String(source.weight).trim();
    const weight = weightRaw ? Number(weightRaw) : NaN;
    const requestedId = source.id === undefined || source.id === null
      ? ""
      : String(source.id).trim();
    const baseId = requestedId || `exercise-${index + 1}`;
    let id = baseId;
    let duplicateIndex = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${duplicateIndex}`;
      duplicateIndex += 1;
    }
    usedIds.add(id);

    const normalizedExercise = {
      id,
      name,
      sets: Number.isFinite(sets) && sets >= 0 ? sets : 0,
      reps: Number.isFinite(reps) && reps >= 0 ? reps : 0
    };
    if (weightRaw && Number.isFinite(weight) && weight >= 0) {
      normalizedExercise.weight = weight;
      normalizedExercise.weightUnit = source.weightUnit === "lb" ? "lb" : "kg";
    }
    const notes = typeof source.notes === "string" ? source.notes.trim() : "";
    if (notes) normalizedExercise.notes = notes;
    normalized.push(normalizedExercise);
    return normalized;
  }, []);
}

function getWorkoutLogExercises(log) {
  if (!log || typeof log !== "object" || Array.isArray(log)) return [];

  const exercises = normalizeWorkoutExercises(log.exercises).filter((exercise) =>
    exercise.name
    && Number.isInteger(exercise.sets) && exercise.sets > 0 && exercise.sets <= 99
    && Number.isInteger(exercise.reps) && exercise.reps > 0 && exercise.reps <= 999
  );
  if (exercises.length) return exercises;

  const name = String(log.movement || "").trim().slice(0, 60);
  const sets = Number(log.sets);
  const reps = Number(log.reps);
  if (!name || !Number.isInteger(sets) || sets < 1 || sets > 99
    || !Number.isInteger(reps) || reps < 1 || reps > 999) return [];

  const legacyExercise = {
    id: `legacy-${String(log.id || "exercise-1")}`,
    name,
    sets,
    reps
  };
  const weight = Number(log.weight);
  if (Number.isFinite(weight) && weight > 0) {
    legacyExercise.weight = weight;
    legacyExercise.weightUnit = log.weightUnit === "lb" ? "lb" : "kg";
  }
  return [legacyExercise];
}

function normalizeWorkoutLog(log, index = 0) {
  const source = log && typeof log === "object" && !Array.isArray(log) ? log : {};
  const numericId = Number(source.id);
  const duration = Number(source.duration);
  const sets = Number(source.sets);
  const reps = Number(source.reps);
  const weight = Number(source.weight);
  const planLevel = String(source.planLevel || "").toLowerCase();

  return {
    ...source,
    id: Number.isSafeInteger(numericId) && numericId > 0 ? numericId : Date.now() + index,
    name: String(source.name || source.title || "Workout").trim().slice(0, 120) || "Workout",
    location: normalizeLocation(source.location),
    duration: Number.isFinite(duration) && duration >= 0 ? duration : 0,
    feeling: String(source.feeling || "Good").trim() || "Good",
    date: source.date === undefined || source.date === null ? "" : String(source.date).trim(),
    movement: String(source.movement || "").trim().slice(0, 60),
    sets: Number.isFinite(sets) && sets >= 0 ? sets : 0,
    reps: Number.isFinite(reps) && reps >= 0 ? reps : 0,
    weight: Number.isFinite(weight) && weight >= 0 ? weight : 0,
    weightUnit: source.weightUnit === "lb" ? "lb" : "kg",
    ...(source.exercises === undefined
      ? {}
      : { exercises: normalizeWorkoutExercises(source.exercises) }),
    ...(Object.prototype.hasOwnProperty.call(source, "notes")
      ? { notes: typeof source.notes === "string" ? source.notes.trim() : "" }
      : {}),
    planLevel: ["beginner", "intermediate", "professional"].includes(planLevel)
      ? normalizeTrainingLevel(planLevel)
      : "",
    workoutId: typeof source.workoutId === "string" ? source.workoutId : null,
    scheduledSessionId: typeof source.scheduledSessionId === "string" && source.scheduledSessionId.trim()
      ? source.scheduledSessionId.trim()
      : null,
    sessionId: typeof source.sessionId === "string" && source.sessionId.trim()
      ? source.sessionId.trim()
      : null
  };
}

function normalizeWorkoutLogs(logs) {
  if (!Array.isArray(logs)) return [];
  const usedIds = new Set();
  return logs.map((log, index) => {
    const normalized = normalizeWorkoutLog(log, index);
    while (usedIds.has(normalized.id)) normalized.id += 1;
    usedIds.add(normalized.id);
    return normalized;
  });
}

function getFilteredWorkoutLogs(logs = [], filters = {}) {
  const search = String(filters.search || "").trim().toLowerCase();
  const location = ["home", "gym"].includes(String(filters.location || "").toLowerCase())
    ? String(filters.location).toLowerCase()
    : "all";
  const selectedFeeling = String(filters.feeling || "").trim().toLowerCase();
  const feeling = selectedFeeling === "all" ? "" : selectedFeeling;
  const sort = ["oldest", "longest", "shortest"].includes(filters.sort) ? filters.sort : "newest";
  const records = (Array.isArray(logs) ? logs : [])
    .map((log, index) => ({ log, index }))
    .filter(({ log }) => {
      if (!log || typeof log !== "object") return false;
      if (search && !String(log.name || "").toLowerCase().includes(search)) return false;
      if (location !== "all" && normalizeLocation(log.location) !== location) return false;
      if (feeling && String(log.feeling || "Good").trim().toLowerCase() !== feeling) return false;
      return true;
    });

  const compareDate = (left, right) => {
    const leftDate = String(left.log.date || "");
    const rightDate = String(right.log.date || "");
    return leftDate === rightDate ? 0 : leftDate < rightDate ? -1 : 1;
  };
  const compareDuration = (left, right) => {
    const leftDuration = Number(left.log.duration);
    const rightDuration = Number(right.log.duration);
    const safeLeft = Number.isFinite(leftDuration) ? leftDuration : 0;
    const safeRight = Number.isFinite(rightDuration) ? rightDuration : 0;
    return safeLeft - safeRight;
  };
  const compareId = (left, right) => {
    const leftId = Number(left.log.id);
    const rightId = Number(right.log.id);
    if (Number.isFinite(leftId) && Number.isFinite(rightId) && leftId !== rightId) return leftId - rightId;
    const leftText = String(left.log.id || "");
    const rightText = String(right.log.id || "");
    return leftText === rightText ? left.index - right.index : leftText < rightText ? -1 : 1;
  };

  records.sort((left, right) => {
    let order = 0;
    if (sort === "oldest") order = compareDate(left, right);
    else if (sort === "longest") order = compareDuration(right, left);
    else if (sort === "shortest") order = compareDuration(left, right);
    else order = compareDate(right, left);

    if (!order && (sort === "longest" || sort === "shortest")) {
      order = compareDate(right, left);
    }
    return order || compareId(left, right);
  });
  return records.map(({ log }) => log);
}

function getWorkoutHistoryViewState(allLogs = [], visibleLogs = []) {
  if (!allLogs.length) return "empty";
  return visibleLogs.length ? "results" : "no-matches";
}

function getWorkoutHistoryDetails(log) {
  if (!log || typeof log !== "object") return null;
  const duration = Number(log.duration);
  const sets = Number(log.sets);
  const reps = Number(log.reps);
  const weight = Number(log.weight);
  const movement = String(log.movement || "").trim();

  return {
    name: String(log.name || log.title || "Workout").trim() || "Workout",
    date: String(log.date || "").trim(),
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
    location: locationLabel(log.location),
    feeling: String(log.feeling || "").trim() || "Not recorded",
    movement,
    sets: movement && Number.isFinite(sets) && sets > 0 ? sets : null,
    reps: movement && Number.isFinite(reps) && reps > 0 ? reps : null,
    weight: movement && Number.isFinite(weight) && weight > 0 ? weight : null,
    weightUnit: log.weightUnit === "lb" ? "lb" : "kg",
    notes: typeof log.notes === "string" ? log.notes.trim() : "",
    exercises: getWorkoutLogExercises(log)
  };
}

function getWorkoutHistoryExerciseSummary(log) {
  const exercises = getWorkoutLogExercises(log);
  if (!exercises.length) return "";
  return `${exercises.length} ${exercises.length === 1 ? "exercise" : "exercises"}${exercises.length === 1 ? ` · ${exercises[0].name}` : ""}`;
}

function getCanonicalWorkoutLogs(logs = [], asOf = new Date()) {
  if (!Array.isArray(logs)) return [];
  const seenSessions = new Set();
  const todayKey = getLocalDateKey(asOf);
  return logs.filter((log) => {
    const date = String(log?.date || "");
    if (!log || typeof log !== "object"
      || !isValidDateKey(date)
      || date > todayKey
      || !Number.isFinite(Number(log.duration))
      || Number(log.duration) < 1
      || Number(log.duration) > 300) return false;
    if (typeof log.sessionId === "string" && log.sessionId) {
      if (seenSessions.has(log.sessionId)) return false;
      seenSessions.add(log.sessionId);
    }
    return true;
  });
}

function getWorkoutActivityIdentity(log, index = 0) {
  const sessionId = typeof log?.sessionId === "string" ? log.sessionId.trim() : "";
  if (sessionId) return `session:${sessionId}`;
  const logId = Number(log?.id);
  return Number.isSafeInteger(logId) && logId > 0 ? `log:${logId}` : `transient:${index}`;
}

function getWorkoutActivityRecords(logs = [], archivedActivity = [], asOf = new Date()) {
  const records = new Map();
  const scheduledSessionIds = new Set();
  // Keep the first eligible stored record when either identity is duplicated.
  getCanonicalWorkoutLogs(logs, asOf).forEach((log, index) => {
    const identity = getWorkoutActivityIdentity(log, index);
    const scheduledSessionId = typeof log.scheduledSessionId === "string" ? log.scheduledSessionId : null;
    if (records.has(identity) || (scheduledSessionId && scheduledSessionIds.has(scheduledSessionId))) return;
    records.set(identity, {
      ...log,
      activityIdentity: identity,
      archived: false
    });
    if (scheduledSessionId) scheduledSessionIds.add(scheduledSessionId);
  });

  const todayKey = getLocalDateKey(asOf);
  (Array.isArray(archivedActivity) ? archivedActivity : []).forEach((entry) => {
    const identity = typeof entry?.identity === "string" ? entry.identity : "";
    const scheduledSessionId = typeof entry?.scheduledSessionId === "string" && entry.scheduledSessionId
      ? entry.scheduledSessionId
      : null;
    const date = String(entry?.date || "");
    const duration = Number(entry?.duration);
    if (!identity || !isValidDateKey(date) || date > todayKey
      || !Number.isFinite(duration) || duration < 1 || duration > 300
      || records.has(identity)
      || (scheduledSessionId && scheduledSessionIds.has(scheduledSessionId))) return;
    records.set(identity, {
      id: Number(entry.logId) || null,
      activityIdentity: identity,
      date,
      duration,
      workoutId: typeof entry.workoutId === "string" ? entry.workoutId : null,
      scheduledSessionId,
      planLevel: typeof entry.planLevel === "string" ? entry.planLevel : "",
      archived: true
    });
    if (scheduledSessionId) scheduledSessionIds.add(scheduledSessionId);
  });
  return [...records.values()].sort((left, right) => left.date.localeCompare(right.date)
    || left.activityIdentity.localeCompare(right.activityIdentity));
}

function validateWorkoutLog(log) {
  const name = String(log?.name || "").trim();
  const movement = String(log?.movement || "").trim();
  const duration = Number(log?.duration);
  const date = String(log?.date || "");
  const setsRaw = String(log?.sets ?? "").trim();
  const repsRaw = String(log?.reps ?? "").trim();
  const weightRaw = String(log?.weight ?? "").trim();
  const sets = setsRaw ? Number(setsRaw) : 0;
  const reps = repsRaw ? Number(repsRaw) : 0;
  const weight = weightRaw ? Number(weightRaw) : 0;
  const location = String(log?.location || "").trim().toLowerCase();
  const legacyExerciseDetails = Boolean(movement || setsRaw || repsRaw || weightRaw);
  if (log?.exercises !== undefined && !Array.isArray(log.exercises)) {
    return { valid: false, error: "Exercise details must be a list." };
  }
  const submittedExercises = (Array.isArray(log?.exercises) ? log.exercises : [])
    .filter(hasWorkoutExerciseContent);
  if (!name || name.length > 120) return { valid: false, error: "Enter a workout name of up to 120 characters." };
  if (!Number.isInteger(duration) || duration < 1 || duration > 300) {
    return { valid: false, error: "Enter a workout duration between 1 and 300 minutes." };
  }
  if (!isValidDateKey(date)) return { valid: false, error: "Choose a valid workout date." };
  if (date > getLocalDateKey(new Date())) return { valid: false, error: "A completed workout can't be dated in the future." };
  if (!["home", "gym", "at home", "at the gym"].includes(location)) {
    return { valid: false, error: "Choose a valid workout location." };
  }
  if (!["Good", "Okay", "Challenging", "Relaxing"].includes(log?.feeling)) {
    return { valid: false, error: "Choose a listed response for how the workout felt." };
  }
  if (log?.completionStatus !== undefined && log.completionStatus !== null
    && !["full", "partial"].includes(log.completionStatus)) {
    return { valid: false, error: "Choose a valid workout completion status." };
  }
  if (movement.length > 60) return { valid: false, error: "Movement names can be up to 60 characters." };
  if (legacyExerciseDetails && (!movement || !Number.isInteger(sets) || sets < 1 || sets > 99
    || !Number.isInteger(reps) || reps < 1 || reps > 999)) {
    return { valid: false, error: "Add a movement and enter 1–99 sets and 1–999 reps." };
  }
  if (!Number.isFinite(weight) || weight < 0 || weight > 9999 || !Number.isInteger(weight * 2)) {
    return { valid: false, error: "Enter a weight between 0 and 9999, or leave it blank." };
  }
  for (const exercise of submittedExercises) {
    if (!exercise || typeof exercise !== "object" || Array.isArray(exercise)) {
      return { valid: false, error: "Each exercise must be a valid entry." };
    }
    const exerciseName = String(exercise.name || "").trim();
    const exerciseSetsRaw = String(exercise.sets ?? "").trim();
    const exerciseRepsRaw = String(exercise.reps ?? "").trim();
    const exerciseWeightRaw = exercise.weight === undefined || exercise.weight === null
      ? ""
      : String(exercise.weight).trim();
    const exerciseSets = exerciseSetsRaw ? Number(exerciseSetsRaw) : 0;
    const exerciseReps = exerciseRepsRaw ? Number(exerciseRepsRaw) : 0;
    const exerciseWeight = exerciseWeightRaw ? Number(exerciseWeightRaw) : 0;

    if (!exerciseName || exerciseName.length > 60) {
      return { valid: false, error: "Enter an exercise name of up to 60 characters." };
    }
    if (!Number.isInteger(exerciseSets) || exerciseSets < 1 || exerciseSets > 99) {
      return { valid: false, error: "Enter 1–99 sets for each exercise." };
    }
    if (!Number.isInteger(exerciseReps) || exerciseReps < 1 || exerciseReps > 999) {
      return { valid: false, error: "Enter 1–999 reps for each exercise." };
    }
    if (exerciseWeightRaw && (!Number.isFinite(exerciseWeight) || exerciseWeight < 0
      || exerciseWeight > 9999 || !Number.isInteger(exerciseWeight * 2))) {
      return { valid: false, error: "Enter a valid optional exercise weight." };
    }
    if (exercise.weightUnit !== undefined && !["kg", "lb"].includes(exercise.weightUnit)) {
      return { valid: false, error: "Choose kg or lb for each exercise weight." };
    }
    if (exercise.notes !== undefined && typeof exercise.notes !== "string") {
      return { valid: false, error: "Exercise notes must be text." };
    }
  }
  if (log?.notes !== undefined && typeof log.notes !== "string") {
    return { valid: false, error: "Workout notes must be text." };
  }
  return { valid: true };
}

function migrateAppData(rawData = {}) {
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
    return null;
  }

  let migrated = { ...rawData };
  let version = Number.isInteger(migrated.schemaVersion)
    ? migrated.schemaVersion
    : 0;

  if (version < 1) {
    const preferences = createCanonicalPreferences(migrated);
    migrated = {
      ...migrated,
      canonicalPreferences: preferences,
      goal: preferences.goal,
      planFocus: preferences.focus,
      planLevel: preferences.level,
      trainingLevel: preferences.level,
      mode: preferences.location,
      equipment: preferences.equipment,
      equipmentInventory: preferences.equipmentInventory,
      sessionLength: preferences.sessionLength,
      trainingDays: preferences.trainingDays,
      frequency: preferences.trainingDays.length
    };
    version = 1;
  }

  if (version < 2) {
    migrated = {
      ...migrated,
      logs: normalizeWorkoutLogs(Array.isArray(migrated.logs) ? migrated.logs : []),
      archivedActivity: Array.isArray(migrated.archivedActivity) ? migrated.archivedActivity : []
    };
    version = 2;
  }

  if (version < 3) {
    migrated.activeWorkoutSession = normalizeActiveWorkoutSession(migrated.activeWorkoutSession);
    version = 3;
  }

  if (version < 4) {
    migrated.trainingPlan = normalizeTrainingPlan(
      migrated.trainingPlan && typeof migrated.trainingPlan === "object"
        ? migrated.trainingPlan
        : { version: 2, weekStarts: [], sessions: [] }
    );
    migrated.rescheduledSessions = Array.isArray(migrated.rescheduledSessions)
      ? migrated.rescheduledSessions
      : [];
    version = 4;
  }

  migrated.schemaVersion = MAIN_SCHEMA_VERSION;
  return migrated;
}

let appData = {
  schemaVersion: MAIN_SCHEMA_VERSION,
  logs: [],
  archivedActivity: [],
  theme: "dark",
  navigationLayout: "sidebar",
  mode: "home",
  planFocus: "balanced",
  goal: "balanced",
  frequency: 3,
  trainingLevel: "beginner",
  planLevel: "beginner",
  sessionLength: 20,
  equipment: "any",
  equipmentInventory: null,
  trainingDays: [1, 3, 5],
  trainingPlan: {
    version: 2,
    weekStarts: [],
    sessions: []
  },
  rescheduledSessions: [],
  fitnessAssessment: null,
  assessmentHistory: [],
  assessmentPromptDismissed: false,
  activeWorkoutSession: null,
  setupComplete: false
};
let storageLoadError = null;
let storageAvailable = true;
const storageCheck = safeStorage.check();
storageAvailable = storageCheck.ok;
if (!storageAvailable) {
  storageLoadError = storageCheck.error;
  console.error("Browser storage is unavailable.", storageCheck.error);
} else {
  const mainRead = safeStorage.get(STORE_KEY);
  if (!mainRead.ok) {
    storageLoadError = mainRead.error;
    storageAvailable = false;
  } else {
    const storedValue = mainRead.value;
    const parsed = safeStorage.parseJson(storedValue);
    if (parsed.corrupted) {
      safeStorage.backupCorrupted(STORE_KEY, storedValue);
      storageLoadError = parsed.error;
      console.error("Stored Gym Buddy data was corrupted. Existing value was backed up unchanged.", parsed.error);
    } else {
      const stored = storedValue === null ? {} : parsed.value;
      if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
        storageLoadError = new Error("Stored Gym Buddy data is not a valid object.");
        safeStorage.backupCorrupted(STORE_KEY, storedValue);
      } else if (stored.logs !== undefined && !Array.isArray(stored.logs)) {
        storageLoadError = new Error("Stored workout history is not a valid list.");
        safeStorage.backupCorrupted(STORE_KEY, storedValue);
      } else {
        let migratedStored = stored;
        const storedVersion = Number.isInteger(stored.schemaVersion)
          ? stored.schemaVersion
          : 0;
        if (storedValue !== null && storedVersion < MAIN_SCHEMA_VERSION) {
          safeStorage.set(SCHEMA_BACKUP_KEY, storedValue);
          migratedStored = migrateAppData(stored);
          if (!migratedStored) {
            storageLoadError = new Error("Stored Gym Buddy data could not be migrated.");
          }
        } else if (storedValue !== null) {
          migratedStored = migrateAppData(stored);
        }
        if (!storageLoadError && migratedStored) {
          const storedPreferences = migratedStored.canonicalPreferences && typeof migratedStored.canonicalPreferences === "object" && !Array.isArray(migratedStored.canonicalPreferences)
            ? migratedStored.canonicalPreferences
            : {};
          const savedPreferences = createCanonicalPreferences({
            ...migratedStored,
            ...storedPreferences,
            goal: storedPreferences.goal || migratedStored.goal || migratedStored.planFocus || "balanced",
            planFocus: migratedStored.planFocus || migratedStored.goal || "balanced"
          });
          const normalizedLogs = normalizeWorkoutLogs(migratedStored.logs);
          appData = {
            ...appData,
            ...migratedStored,
            schemaVersion: MAIN_SCHEMA_VERSION,
            canonicalPreferences: savedPreferences,
            navigationLayout: migratedStored.navigationLayout === "top" ? "top" : "sidebar",
            archivedActivity: Array.isArray(migratedStored.archivedActivity) ? migratedStored.archivedActivity : [],
            theme: normalizeTheme(migratedStored.theme),
            mode: savedPreferences.location,
            planFocus: savedPreferences.focus,
            goal: savedPreferences.goal,
            frequency: savedPreferences.trainingDays.length,
            sessionLength: savedPreferences.sessionLength,
            equipment: savedPreferences.equipment,
            equipmentInventory: savedPreferences.equipmentInventory,
            trainingDays: savedPreferences.trainingDays,
            trainingPlan: migratedStored.trainingPlan === undefined ? appData.trainingPlan : migratedStored.trainingPlan,
            rescheduledSessions: Array.isArray(migratedStored.rescheduledSessions) ? migratedStored.rescheduledSessions : [],
            fitnessAssessment: migratedStored.fitnessAssessment && typeof migratedStored.fitnessAssessment === "object"
              ? migratedStored.fitnessAssessment
              : null,
            assessmentHistory: Array.isArray(migratedStored.assessmentHistory)
              ? migratedStored.assessmentHistory.filter((item) => item && typeof item === "object"
                && /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || ""))
                && Number.isFinite(Number(item.score))
                && item.categories && typeof item.categories === "object")
              : [],
            assessmentPromptDismissed: Boolean(migratedStored.assessmentPromptDismissed),
            activeWorkoutSession: normalizeActiveWorkoutSession(migratedStored.activeWorkoutSession),
            trainingLevel: savedPreferences.level,
            planLevel: savedPreferences.level,
            setupComplete: Boolean(migratedStored.setupComplete),
            logs: normalizedLogs
          };
          if (storedValue !== null && storedVersion < MAIN_SCHEMA_VERSION) {
            const migratedSave = safeStorage.set(STORE_KEY, JSON.stringify(appData));
            if (!migratedSave.ok) storageLoadError = migratedSave.error;
          }
        }
      }
    }
  }
}

syncTrainingProfile();

let selectedWorkout = null;
let selectedWorkoutPlanLevel = "beginner";
let logPlanLevel = null;
let selectedTutorial = 0;
let currentFilter = "all";
let timerTotal = 300, timerRemaining = 300, timerRemainingMs = 300000;
let timerInterval = null, timerRunning = false, timerEndTime = null;
let guidedWorkoutActive = false;
let guidedWorkoutStepIndex = 0;
let restResumeMilliseconds = null;
let timerPurpose = "focus";
let editingLogId = null;
let logWorkoutId = null;
let logSessionId = null;
let logCompletionStatus = null;
let completionDurationSessionId = null;
let selectedScheduledSessionId = null;
let logScheduledSessionId = null;
let logSubmissionInProgress = false;
let completionDraftSessionId = null;
let completionDraftWarningShown = false;
let pendingImportBackup = null;

function createWorkoutEquipmentRequirements({
  required = [],
  alternativeGroups = [],
  optional = [],
  equipmentFree = false,
  reviewRequired = false,
  reviewNote = ""
} = {}) {
  return {
    required: [...required],
    alternativeGroups: alternativeGroups.map((group) => [...group]),
    optional: [...optional],
    equipmentFree,
    reviewRequired,
    reviewNote
  };
}

function createExerciseEquipmentRequirements({
  required = [],
  alternativeGroups = [],
  optional = [],
  equipmentFree = false,
  reviewRequired = false,
  reviewNote = ""
} = {}) {
  return {
    required: [...required],
    alternativeGroups: alternativeGroups.map((group) => group.map((option) => ({
      ...option,
      required: [...(option.required || [])],
      equipmentFree: option.equipmentFree === true
    }))),
    optional: [...optional],
    equipmentFree,
    reviewRequired,
    reviewNote
  };
}

const workouts = [
  { id: "home-foundation", title: "Full-body foundation", duration: 20, level: "Beginner", location: "home", focus: "balanced", equipment: "No equipment; chair optional", icon: "🧘", art: "art-home", emoji: "🌿", description: "A balanced, low-pressure session to get your whole body moving.", moves: ["March in place — 2 min", "Bodyweight squats or chair sit-to-stands — 2 sets of 8", "Wall push-ups — 2 sets of 8", "Glute bridges — 2 sets of 10", "Gentle stretch — 3 min"] },
  { id: "home-equipment-balanced", title: "Dumbbell & bench balance", duration: 20, level: "Beginner", location: "home", focus: "balanced", dailyRecommendationOnly: true, equipment: "Dumbbells + bench; mat optional", icon: "💪", art: "art-home", emoji: "💪", description: "A steady full-body session using light dumbbells and a sturdy bench for support.", moves: ["Easy march — 3 min", "Goblet squat to bench — 2 sets of 8", "Dumbbell Romanian deadlift, light — 2 sets of 8", "Dumbbell floor press — 2 sets of 8", "Gentle cool-down — 3 min"] },
  { id: "home-dumbbell-circuit", title: "Dumbbell full-body circuit", duration: 20, level: "Beginner", location: "home", focus: "balanced", dailyRecommendationOnly: true, equipment: "Dumbbells", icon: "💪", art: "art-home", emoji: "💪", description: "A beginner full-body session with light dumbbells and steady rests between movements.", moves: ["Easy march — 3 min", "Light dumbbell goblet squat — 2 sets of 8", "Light dumbbell Romanian deadlift — 2 sets of 8", "Bent-over dumbbell row — 2 sets of 8", "Dumbbell floor press — 2 sets of 8", "Gentle cool-down — 2 min"] },
  { id: "home-dumbbell-strength", title: "Dumbbell strength basics", duration: 20, level: "Beginner", location: "home", focus: "strength", dailyRecommendationOnly: true, equipment: "Dumbbells", icon: "🏋️", art: "art-home", emoji: "🏋️", description: "Build strength with light, controlled dumbbell movements and comfortable rest breaks.", moves: ["Easy march — 3 min", "Light dumbbell split squat — 2 sets of 8 each side", "Standing dumbbell press, light — 2 sets of 8", "One-arm dumbbell row — 2 sets of 8 each side", "Glute bridges — 2 sets of 10", "Gentle cool-down — 2 min"] },
  { id: "home-band-strength", title: "Resistance-band strength", duration: 20, level: "Beginner", location: "home", focus: "strength", dailyRecommendationOnly: true, equipment: "Resistance bands", icon: "〰️", art: "art-home", emoji: "〰️", description: "A simple strength session with a resistance band and controlled, comfortable repetitions.", moves: ["Easy march — 3 min", "Seated resistance-band row — 2 sets of 10", "Resistance-band chest press around the back — 2 sets of 8", "Resistance-band pull-aparts — 2 sets of 10", "Standing band curls — 2 sets of 8", "Gentle cool-down — 2 min"] },
  { id: "home-kettlebell-strength", title: "Kettlebell strength basics", duration: 20, level: "Beginner", location: "home", focus: "strength", dailyRecommendationOnly: true, equipment: "Light kettlebell", icon: "🏋️", art: "art-home", emoji: "🏋️", description: "Practise a few slow, controlled movements with a light kettlebell and plenty of rest.", moves: ["Easy march — 3 min", "Kettlebell deadlift — 2 sets of 8", "Light kettlebell goblet squat — 2 sets of 8", "Suitcase march in place — 2 rounds of 30 sec each side", "Glute bridges — 2 sets of 8", "Gentle cool-down — 2 min"] },
  { id: "home-barbell-strength", title: "Light barbell basics", duration: 20, level: "Beginner", location: "home", focus: "strength", dailyRecommendationOnly: true, equipment: "Light barbell", icon: "🏋️", art: "art-home", emoji: "🏋️", description: "Practise controlled hip hinges and rows with a light barbell. Use a load you can move smoothly.", moves: ["Easy march — 3 min", "Light barbell Romanian deadlift — 2 sets of 8", "Light barbell bent-over row — 2 sets of 8", "Barbell glute bridge — 2 sets of 8", "Bodyweight sit-to-stand — 2 sets of 8", "Gentle cool-down — 2 min"] },
  { id: "home-bench-strength", title: "Bench-supported strength", duration: 20, level: "Beginner", location: "home", focus: "strength", dailyRecommendationOnly: true, equipment: "Sturdy bench", icon: "💪", art: "art-home", emoji: "💪", description: "Use a sturdy, stable bench for supported beginner movements and take rests whenever needed.", moves: ["Easy march — 3 min", "Incline push-ups with hands on a sturdy bench — 2 sets of 6", "Bench-supported split squat — 2 sets of 6 each side", "Glute bridge with shoulders on bench — 2 sets of 8", "Calf raises beside bench — 2 sets of 8", "Gentle cool-down — 2 min"] },
  { id: "home-mat-mobility", title: "Mat mobility reset", duration: 15, level: "All levels", location: "home", focus: "mobility", dailyRecommendationOnly: true, equipment: "Exercise mat", icon: "🌱", art: "art-home", emoji: "🌱", description: "A gentle floor-based mobility session using an exercise mat for comfort.", moves: ["Easy breathing on mat — 1 min", "Cat-cow stretch on mat — 6 slow repetitions", "Glute bridges on mat — 2 sets of 8", "Supine knee-to-chest stretch on mat — 30 sec each side", "Easy breathing on mat — 2 min"] },
  { id: "home-chair-strength", title: "Chair strength starter", duration: 18, level: "Beginner", location: "home", focus: "strength", dailyRecommendationOnly: true, equipment: "Sturdy chair", icon: "🪑", art: "art-home", emoji: "💪", description: "Build a little strength with a sturdy chair for seated and supported movements.", moves: ["Seated easy march — 2 min", "Chair sit-to-stands — 2 sets of 6", "Seated knee extensions — 2 sets of 8 each side", "Chair-supported calf raises — 2 sets of 8", "Seated shoulder rolls — 1 min", "Easy cool-down — 2 min"] },
  { id: "home-treadmill-cardio", title: "Easy treadmill walk", duration: 20, level: "Beginner", location: "home", focus: "cardio", dailyRecommendationOnly: true, equipment: "Treadmill", icon: "🚶", art: "art-stretch", emoji: "🚶", description: "A gentle treadmill walk that starts and ends slowly. Keep a comfortable pace and use the safety clip.", moves: ["Treadmill easy start — 3 min", "Comfortable treadmill walk — 12 min", "Gradually slow the treadmill — 3 min", "Step off carefully and cool down — 2 min"] },
  { id: "home-bike-cardio", title: "Easy exercise-bike ride", duration: 20, level: "Beginner", location: "home", focus: "cardio", dailyRecommendationOnly: true, equipment: "Exercise bike", icon: "🚲", art: "art-stretch", emoji: "🚲", description: "A gentle stationary-bike ride at a pace where you can still speak comfortably.", moves: ["Easy pedal warm-up — 3 min", "Comfortable steady ride — 12 min", "Gradually slow the pedals — 3 min", "Step off carefully and cool down — 2 min"] },
  { id: "home-jump-rope-cardio", title: "Beginner jump-rope intervals", duration: 15, level: "Beginner", location: "home", focus: "cardio", dailyRecommendationOnly: true, equipment: "Jump rope", icon: "〰️", art: "art-stretch", emoji: "〰️", description: "Short, easy jump-rope intervals with full rests. Step over the rope instead of jumping if that feels better.", moves: ["March in place — 3 min", "Easy rope turns or small hops — 6 rounds of 15 sec with 45 sec rest", "Slow march — 2 min", "Gentle cool-down — 2 min"] },
  { id: "home-machine-strength", title: "Home machine basics", duration: 20, level: "Beginner", location: "home", focus: "strength", dailyRecommendationOnly: true, equipment: "Gym machines", icon: "🏋️", art: "art-home", emoji: "🏋️", description: "A beginner routine using familiar resistance machines with light, manageable settings.", moves: ["Easy treadmill or bike warm-up — 3 min", "Leg press machine — 2 sets of 8", "Seated row machine — 2 sets of 8", "Chest press machine — 2 sets of 8", "Easy cool-down — 2 min"] },
  { id: "home-beginner-strength", title: "Home strength basics", duration: 18, level: "Beginner", location: "home", focus: "strength", equipment: "Chair optional", icon: "💪", art: "art-home", emoji: "💪", description: "Practise simple pushing, sitting, and hip movements with easy bodyweight options.", moves: ["Easy march — 3 min", "Bodyweight squats or chair sit-to-stands — 2 sets of 8", "Wall push-ups — 2 sets of 8", "Glute bridges — 2 sets of 8", "Gentle cool-down — 3 min"] },
  { id: "home-cardio", title: "Feel-good cardio", duration: 15, level: "Beginner", location: "home", focus: "cardio", equipment: "No equipment", icon: "☀️", art: "art-stretch", emoji: "☀️", description: "Easy, low-impact movement to build a comfortable cardio habit.", moves: ["Easy march — 3 min", "Side steps — 3 min", "Step-touch — 3 min", "Slow march — 2 min", "Cool-down breathing — 2 min"] },
  { id: "home-mobility", title: "Stretch & reset", duration: 10, level: "All levels", location: "home", focus: "mobility", equipment: "Mat optional", icon: "🌱", art: "art-home", emoji: "🌱", description: "A gentle mobility break for days when you want to loosen up.", moves: ["Shoulder rolls — 1 min", "Cat-cow stretch — 1 min", "Standing side stretch — 1 min each side", "Hip circles — 1 min", "Easy breathing — 2 min"] },
  { id: "home-intermediate-balanced", title: "Balanced body circuit", duration: 25, level: "Intermediate", location: "home", focus: "balanced", equipment: "Bodyweight", icon: "🌿", art: "art-home", emoji: "🌿", description: "A steady mix of strength, movement, and recovery for a well-rounded session.", moves: ["Dynamic warm-up — 3 min", "Alternating reverse lunges — 2 sets of 8 each side", "Wall push-ups — 2 sets of 10", "Marching intervals — 4 rounds of 45 sec", "Full-body stretch — 3 min"] },
  { id: "home-intermediate-strength", title: "Strength rhythm", duration: 25, level: "Intermediate", location: "home", focus: "strength", equipment: "Bodyweight", icon: "🏆", art: "art-home", emoji: "🏆", description: "Build control and strength with a sustainable bodyweight circuit.", moves: ["Warm-up march — 3 min", "Split squats — 3 sets of 8 each side", "Wall push-ups or floor push-ups — 3 sets of 8", "Reverse lunges — 2 sets of 8 each side", "Core hold and stretch — 3 min"] },
  { id: "home-intermediate-dumbbell-strength", title: "Dumbbell strength builder", duration: 45, level: "Intermediate", location: "home", focus: "strength", equipment: "Dumbbells", icon: "🏋️", art: "art-home", emoji: "🏋️", description: "A steady full-body strength session with moderate dumbbells, controlled repetitions, and recovery between sets.", moves: ["Brisk march and dynamic warm-up — 6 min", "Dumbbell goblet squat — 3 sets of 10", "Dumbbell Romanian deadlift — 3 sets of 10", "One-arm dumbbell row — 3 sets of 10 each side", "Dumbbell floor press — 3 sets of 10", "Reverse lunge — 2 sets of 8 each side", "Plank — 3 rounds of 30 sec", "Easy walk and stretch — 5 min"] },
  { id: "home-intermediate-treadmill-cardio", title: "Treadmill pace intervals", duration: 45, level: "Intermediate", location: "home", focus: "cardio", equipment: "Treadmill", icon: "🏃", art: "art-stretch", emoji: "🏃", description: "Build steady cardio with repeatable brisk intervals. Keep the brisk pace controlled and use the treadmill safety clip.", moves: ["Easy treadmill warm-up — 5 min", "Brisk intervals: 6 rounds of 2 min brisk and 2 min easy — 24 min", "Comfortable steady walk — 8 min", "Gradually slow down — 4 min", "Step off safely and stretch — 4 min"] },
  { id: "home-intermediate-cardio", title: "Power step circuit", duration: 20, level: "Intermediate", location: "home", focus: "cardio", equipment: "No equipment", icon: "⚡", art: "art-stretch", emoji: "⚡", description: "A stronger cardio block that keeps your effort steady and controlled.", moves: ["Fast march — 3 min", "Step-ups on a stable step or alternating knee drives — 3 rounds of 30 sec", "Alternating reverse lunges — 8 reps per side, 2 rounds", "Jump rope or fast feet — 2 min, with short rests as needed", "Recovery walk and stretch — 3 min"] },
  { id: "home-professional-balanced", title: "Total-body performance flow", duration: 30, level: "Professional", location: "home", focus: "balanced", equipment: "Weights optional", icon: "✦", art: "art-home", emoji: "✦", description: "A demanding full-body session balancing strength, conditioning, and deliberate recovery.", moves: ["Dynamic warm-up — 4 min", "Tempo squats — 3 sets of 10", "Push-ups — 3 sets of 8–12", "Fast march intervals — 5 rounds of 40 sec", "Mobility cooldown — 4 min"] },
  { id: "home-professional-strength", title: "Strength endurance block", duration: 30, level: "Professional", location: "home", focus: "strength", equipment: "Weights or resistance bands", icon: "💥", art: "art-home", emoji: "💥", description: "A tougher bodyweight and resistance block for higher output, cleaner form, and deeper control.", moves: ["Dynamic warm-up — 4 min", "Front squats or goblet squats — 4 sets of 8", "Push-ups or band presses — 4 sets of 10", "Split squats — 3 sets of 10 each side", "Core finisher and stretch — 4 min"] },
  { id: "home-professional-barbell-strength", title: "Barbell strength and control", duration: 60, level: "Professional", location: "home", focus: "strength", equipment: "Barbell", icon: "🏋️", art: "art-home", emoji: "🏋️", description: "A longer strength session for experienced lifters, with planned rests and controlled barbell work.", moves: ["Movement preparation and gradual warm-up sets — 8 min", "Barbell back squat — 4 sets of 5", "Barbell Romanian deadlift — 4 sets of 8", "Barbell bent-over row — 4 sets of 8", "Push-ups — 4 sets of 10–15", "Front plank — 3 rounds of 45 sec", "Easy movement and cooldown — 7 min"] },
  { id: "home-professional-kettlebell-strength", title: "Kettlebell strength endurance", duration: 60, level: "Professional", location: "home", focus: "strength", equipment: "Kettlebell", icon: "🏋️", art: "art-home", emoji: "🏋️", description: "A demanding but controlled kettlebell session for experienced trainees. Use a load you can move with steady form and take the planned rests.", moves: ["Movement preparation and gradual warm-up — 8 min", "Kettlebell deadlift — 5 sets of 6", "Kettlebell goblet squat — 4 sets of 8", "One-arm kettlebell row — 4 sets of 8 each side", "Push-ups — 4 sets of 12", "Suitcase carry — 4 rounds of 40 sec each side", "Planned rest between working sets — 8 min total", "Easy walk and cooldown — 7 min"] },
  { id: "home-professional-cardio", title: "Threshold cardio flow", duration: 25, level: "Professional", location: "home", focus: "cardio", equipment: "No equipment or jump rope", icon: "🔥", art: "art-stretch", emoji: "🔥", description: "Higher-output cardio intervals that challenge your breathing, rhythm, and recovery windows.", moves: ["Warm-up brisk walk — 3 min", "10 min alternating 30 sec fast march or jump rope and 30 sec easy march", "Recovery walk — 4 min", "3 rounds: 10 controlled push-ups or 20 sec squat pulses, then rest 40 sec", "Cool-down stretch — 3 min"] },
  { id: "gym-strength", title: "Gym strength starter", duration: 25, level: "Beginner", location: "gym", focus: "strength", equipment: "Machines", icon: "🏋️", art: "art-gym", emoji: "🏋️", description: "Learn a few basic machine movements with light, manageable resistance.", moves: ["5-minute easy warm-up", "Leg press — 2 sets of 8–10", "Seated row — 2 sets of 8–10", "Chest press machine — 2 sets of 8", "Easy cool-down — 3 min"] },
  { id: "gym-equipment-balanced", title: "Machines & dumbbells balance", duration: 30, level: "Beginner", location: "gym", focus: "balanced", dailyRecommendationOnly: true, equipment: "Gym machines + dumbbells", icon: "🏋️", art: "art-gym", emoji: "⚖️", description: "A steady full-body introduction using familiar machines and light dumbbells.", moves: ["Easy warm-up walk — 5 min", "Leg press — 2 sets of 8", "Dumbbell Romanian deadlift, light — 2 sets of 8", "Chest press machine or dumbbell bench press — 2 sets of 8", "Seated row — 2 sets of 8", "Easy cool-down — 3 min"] },
  { id: "gym-full", title: "Full-body gym basics", duration: 30, level: "Beginner", location: "gym", focus: "balanced", equipment: "Machines / light weights", icon: "💪", art: "art-gym", emoji: "💪", description: "A simple full-body routine with time to learn the equipment.", moves: ["5-minute warm-up", "Goblet squat or sit-to-stand — 2 sets of 8", "Lat pulldown — 2 sets of 8", "Dumbbell Romanian deadlift, light — 2 sets of 8", "Cool-down — 3 min"] },
  { id: "gym-cardio", title: "Easy cardio session", duration: 20, level: "Beginner", location: "gym", focus: "cardio", equipment: "Treadmill or bike", icon: "🚲", art: "art-stretch", emoji: "🚲", description: "Settle into a pace where you can still talk comfortably.", moves: ["3-minute easy start", "12 minutes at a comfortable pace", "3 minutes gradually slower", "2 minutes of gentle stretching"] },
  { id: "gym-mobility", title: "Gym mobility reset", duration: 15, level: "All levels", location: "gym", focus: "mobility", equipment: "Mat or clear floor space", icon: "🌿", art: "art-gym", emoji: "🌿", description: "A gentle mobility session using only a little clear floor space.", moves: ["Easy walk or cycle — 3 min", "Cat-cow stretch — 6 slow repetitions", "Standing hip hinges — 8 repetitions", "Standing side stretch — 1 min each side", "Easy breathing — 2 min"] },
  { id: "gym-bodyweight-balanced", title: "Gym bodyweight basics", duration: 20, level: "All levels", location: "gym", focus: "balanced", equipment: "No equipment", icon: "🌿", art: "art-gym", emoji: "🌿", description: "A simple full-body routine for a clear floor space, with no machines or weights required.", moves: ["Easy walk and joint warm-up — 3 min", "Bodyweight squats — 2 sets of 8", "Wall push-ups — 2 sets of 8", "Glute bridges — 2 sets of 10", "Easy walk and breathing cooldown — 3 min"] },
  { id: "gym-bodyweight-strength", title: "Gym floor strength", duration: 20, level: "All levels", location: "gym", focus: "strength", equipment: "No equipment", icon: "💪", art: "art-gym", emoji: "💪", description: "A controlled bodyweight strength session that uses a clear floor and a wall for support.", moves: ["Easy walk — 3 min", "Split squats — 2 sets of 8 each side", "Wall push-ups — 2 sets of 8", "Glute bridges — 2 sets of 10", "Gentle cooldown — 3 min"] },
  { id: "gym-floor-cardio", title: "Low-impact gym cardio", duration: 15, level: "All levels", location: "gym", focus: "cardio", equipment: "No equipment", icon: "🚶", art: "art-stretch", emoji: "🚶", description: "A comfortable cardio option using easy walking and low-impact steps without a machine.", moves: ["Easy walk or march — 3 min", "Side steps — 3 min", "Alternating comfortable and brisk marching — 5 rounds of 30 sec each", "Slow walk and breathing cooldown — 2 min"] },
  { id: "gym-intermediate-balanced", title: "Balanced gym circuit", duration: 30, level: "Intermediate", location: "gym", focus: "balanced", equipment: "Machines and treadmill", icon: "⚖️", art: "art-gym", emoji: "⚖️", description: "Combine a few controlled machine sets with a short, steady cardio finish.", moves: ["Treadmill warm-up — 5 min", "Leg press — 2 sets of 10", "Seated row — 2 sets of 10", "Bike at a steady pace — 8 min", "Easy cooldown — 3 min"] },
  { id: "gym-intermediate-machine-circuit", title: "Machine strength circuit", duration: 45, level: "Intermediate", location: "gym", focus: "balanced", equipment: "Gym machines", icon: "⚙️", art: "art-gym", emoji: "⚙️", description: "A balanced gym session that pairs controlled machine strength work with an easy cooldown.", moves: ["Easy walk and movement preparation — 5 min", "Leg press machine — 3 sets of 10", "Chest press machine — 3 sets of 10", "Seated row machine — 3 sets of 10", "Lat pulldown machine — 3 sets of 10", "Rest between sets — 8 min total", "Gentle cooldown walk and stretch — 5 min"] },
  { id: "gym-intermediate-dumbbell-strength", title: "Dumbbell push-pull builder", duration: 45, level: "Intermediate", location: "gym", focus: "strength", equipment: "Dumbbells + bench", icon: "💪", art: "art-gym", emoji: "💪", description: "Build balanced upper- and lower-body strength with moderate dumbbells, a stable bench, and full recovery between sets.", moves: ["Easy cardio and dynamic warm-up — 5 min", "Dumbbell split squat — 3 sets of 8 each side", "Dumbbell bench press — 3 sets of 8–10", "One-arm dumbbell row — 3 sets of 10 each side", "Dumbbell Romanian deadlift — 3 sets of 8", "Side plank — 3 rounds of 30 sec each side", "Easy cooldown and stretch — 5 min"] },
  { id: "gym-intermediate-strength", title: "Gym strength builder", duration: 30, level: "Intermediate", location: "gym", focus: "strength", equipment: "Barbell or dumbbells", icon: "🔥", art: "art-gym", emoji: "🔥", description: "Add a stronger push with moderate resistance and cleaner control throughout each set.", moves: ["5-minute dynamic warm-up", "Goblet squat — 3 sets of 10", "Dumbbell bench press or machine press — 3 sets of 8", "Single-arm row — 3 sets of 10 each side", "Plank hold — 3 rounds of 20–30 sec"] },
  { id: "gym-intermediate-cardio", title: "Intervals for power", duration: 25, level: "Intermediate", location: "gym", focus: "cardio", equipment: "Bike or treadmill", icon: "🚀", art: "art-stretch", emoji: "🚀", description: "Steady intensity with short bursts that challenge your work capacity without overdoing it.", moves: ["Easy bike or treadmill warm-up — 5 min", "Repeat 6 times: 1 min brisk effort, then 1 min easy recovery", "Steady bike pace or comfortable incline walk — 8 min", "Easy cooldown walk or pedal — 4 min"] },
  { id: "gym-professional-strength", title: "Heavy compound focus", duration: 35, level: "Professional", location: "gym", focus: "strength", equipment: "Barbell / heavy dumbbells", icon: "🏁", art: "art-gym", emoji: "🏁", description: "A performance-minded lift block built for stronger compound work and controlled fatigue management.", moves: ["Warm-up and mobility — 5 min", "Back squat or deadlift — 4 sets of 5–8", "Bench press or incline press — 4 sets of 6–8", "Weighted row — 4 sets of 6–8", "Sled push or bike finisher — 5 min"] },
  { id: "gym-professional-balanced", title: "Performance full-body session", duration: 40, level: "Professional", location: "gym", focus: "balanced", equipment: "Machines, free weights, and bike", icon: "🏁", art: "art-gym", emoji: "🏁", description: "A demanding mix of compound lifts, steady conditioning, and planned cooldown work.", moves: ["RAMP warm-up — 5 min", "Deadlift — 3 sets of 6", "Incline dumbbell press — 3 sets of 8", "Bike at a steady challenging pace — 8 min", "Mobility cooldown — 4 min"] },
  { id: "gym-professional-strength-circuit", title: "Advanced strength circuit", duration: 60, level: "Professional", location: "gym", focus: "strength", equipment: "Barbell + bench", icon: "🏋️", art: "art-gym", emoji: "🏋️", description: "A focused heavy-strength session for experienced lifters, with substantial rests to keep each set controlled.", moves: ["Movement preparation and gradual warm-up sets — 8 min", "Barbell back squat — 4 sets of 5", "Barbell bench press — 4 sets of 6", "Barbell bent-over row — 4 sets of 8", "Barbell Romanian deadlift — 3 sets of 8", "Rest between working sets — 10 min total", "Easy walk and cooldown — 6 min"] },
  { id: "gym-professional-bike-intervals", title: "Professional bike endurance intervals", duration: 60, level: "Professional", location: "gym", focus: "cardio", equipment: "Stationary bike", icon: "🚴", art: "art-stretch", emoji: "🚴", description: "A longer cycling workout built around repeatable hard efforts and easy recoveries. Keep each hard interval strong but sustainable.", moves: ["Easy bike warm-up — 10 min", "10 rounds: 1 min hard controlled effort and 2 min easy recovery — 30 min", "Steady moderate cycling — 10 min", "Easy pedal cooldown — 10 min"] },
  { id: "gym-professional-cardio", title: "Performance interval circuit", duration: 30, level: "Professional", location: "gym", focus: "cardio", equipment: "Spin bike or treadmill", icon: "⚙️", art: "art-stretch", emoji: "⚙️", description: "A harder interval session that keeps intensity focused while still giving you clean pacing.", moves: ["RAMP warm-up on the bike or treadmill — 5 min", "Repeat 10 times: 30 sec hard effort, then 30 sec easy pace", "Steady, challenging bike or treadmill pace — 8 min", "5 min alternating 8 light goblet squats and 8 light rows; rest as needed", "Easy cooldown — 4 min"] },
  { id: "gym-dumbbell-strength", title: "Gym dumbbell basics", duration: 20, level: "Beginner", location: "gym", focus: "strength", dailyRecommendationOnly: true, equipment: "Dumbbells", icon: "🏋️", art: "art-gym", emoji: "🏋️", description: "Learn a few controlled dumbbell movements with a light, manageable weight.", moves: ["Easy walk — 3 min", "Light dumbbell goblet squat — 2 sets of 8", "Dumbbell floor press — 2 sets of 8", "One-arm dumbbell row — 2 sets of 8 each side", "Gentle cool-down — 2 min"] },
  { id: "gym-barbell-strength", title: "Gym barbell basics", duration: 20, level: "Beginner", location: "gym", focus: "strength", dailyRecommendationOnly: true, equipment: "Light barbell", icon: "🏋️", art: "art-gym", emoji: "🏋️", description: "A light barbell introduction. Ask gym staff to show safe setup and use an empty or light bar you can control.", moves: ["Easy walk — 3 min", "Light barbell Romanian deadlift — 2 sets of 8", "Light barbell bent-over row — 2 sets of 8", "Barbell glute bridge — 2 sets of 8", "Gentle cool-down — 2 min"] },
  { id: "gym-band-strength", title: "Gym resistance-band basics", duration: 20, level: "Beginner", location: "gym", focus: "strength", dailyRecommendationOnly: true, equipment: "Resistance bands", icon: "〰️", art: "art-gym", emoji: "〰️", description: "A simple resistance-band routine with light tension and controlled movement.", moves: ["Easy walk — 3 min", "Seated resistance-band row — 2 sets of 10", "Resistance-band chest press around the back — 2 sets of 8", "Resistance-band pull-aparts — 2 sets of 10", "Easy cool-down — 2 min"] },
  { id: "gym-kettlebell-strength", title: "Gym kettlebell basics", duration: 20, level: "Beginner", location: "gym", focus: "strength", dailyRecommendationOnly: true, equipment: "Light kettlebell", icon: "🏋️", art: "art-gym", emoji: "🏋️", description: "Practise controlled movements with a light kettlebell and rest between sets.", moves: ["Easy walk — 3 min", "Kettlebell deadlift — 2 sets of 8", "Light kettlebell goblet squat — 2 sets of 8", "Suitcase march in place — 2 rounds of 30 sec each side", "Gentle cool-down — 2 min"] },
  { id: "gym-bench-strength", title: "Gym bench basics", duration: 18, level: "Beginner", location: "gym", focus: "strength", dailyRecommendationOnly: true, equipment: "Sturdy bench", icon: "💪", art: "art-gym", emoji: "💪", description: "Use a stable bench for easy bodyweight movements and take rests when you need them.", moves: ["Easy walk — 3 min", "Incline push-ups with hands on a sturdy bench — 2 sets of 6", "Bench-supported split squat — 2 sets of 6 each side", "Glute bridge with shoulders on bench — 2 sets of 8", "Gentle cool-down — 2 min"] },
  { id: "gym-mat-mobility", title: "Gym mat mobility", duration: 15, level: "All levels", location: "gym", focus: "mobility", dailyRecommendationOnly: true, equipment: "Exercise mat", icon: "🌱", art: "art-gym", emoji: "🌱", description: "A gentle floor-based mobility routine using an exercise mat for comfort.", moves: ["Easy breathing on mat — 1 min", "Cat-cow stretch on mat — 6 slow repetitions", "Glute bridges on mat — 2 sets of 8", "Supine knee-to-chest stretch on mat — 30 sec each side", "Easy breathing on mat — 2 min"] },
  { id: "gym-chair-strength", title: "Gym chair strength", duration: 18, level: "Beginner", location: "gym", focus: "strength", dailyRecommendationOnly: true, equipment: "Sturdy chair", icon: "🪑", art: "art-gym", emoji: "💪", description: "A light seated strength routine using a sturdy chair for support.", moves: ["Seated easy march — 2 min", "Chair sit-to-stands — 2 sets of 6", "Seated knee extensions — 2 sets of 8 each side", "Chair-supported calf raises — 2 sets of 8", "Easy cool-down — 2 min"] },
  { id: "gym-jump-rope-cardio", title: "Gym jump-rope intervals", duration: 15, level: "Beginner", location: "gym", focus: "cardio", dailyRecommendationOnly: true, equipment: "Jump rope", icon: "〰️", art: "art-stretch", emoji: "〰️", description: "Short, easy jump-rope intervals with full rests. Step over the rope instead of jumping if that feels better.", moves: ["Easy walk — 3 min", "Easy rope turns or small hops — 6 rounds of 15 sec with 45 sec rest", "Slow walk — 2 min", "Gentle cool-down — 2 min"] },

];

const workoutEquipmentRequirements = {
  "home-foundation": createWorkoutEquipmentRequirements({
    optional: ["chair"],
    equipmentFree: true
  }),
  "home-equipment-balanced": createWorkoutEquipmentRequirements({
    required: ["dumbbells", "bench"],
    optional: ["exercise mat"]
  }),
  "home-dumbbell-circuit": createWorkoutEquipmentRequirements({ required: ["dumbbells"] }),
  "home-dumbbell-strength": createWorkoutEquipmentRequirements({ required: ["dumbbells"] }),
  "home-band-strength": createWorkoutEquipmentRequirements({ required: ["resistance bands"] }),
  "home-kettlebell-strength": createWorkoutEquipmentRequirements({ required: ["kettlebell"] }),
  "home-barbell-strength": createWorkoutEquipmentRequirements({ required: ["barbell"] }),
  "home-bench-strength": createWorkoutEquipmentRequirements({ required: ["bench"] }),
  "home-mat-mobility": createWorkoutEquipmentRequirements({ required: ["exercise mat"] }),
  "home-chair-strength": createWorkoutEquipmentRequirements({ required: ["chair"] }),
  "home-treadmill-cardio": createWorkoutEquipmentRequirements({ required: ["treadmill"] }),
  "home-bike-cardio": createWorkoutEquipmentRequirements({ required: ["exercise bike"] }),
  "home-jump-rope-cardio": createWorkoutEquipmentRequirements({ required: ["jump rope"] }),
  "home-machine-strength": createWorkoutEquipmentRequirements({ required: ["gym machines"] }),
  "home-beginner-strength": createWorkoutEquipmentRequirements({
    optional: ["chair"],
    equipmentFree: true
  }),
  "home-cardio": createWorkoutEquipmentRequirements({ equipmentFree: true }),
  "home-mobility": createWorkoutEquipmentRequirements({
    optional: ["exercise mat"],
    equipmentFree: true
  }),
  "home-intermediate-balanced": createWorkoutEquipmentRequirements({ equipmentFree: true }),
  "home-intermediate-strength": createWorkoutEquipmentRequirements({ equipmentFree: true }),
  "home-intermediate-cardio": createWorkoutEquipmentRequirements({
    optional: ["stable step", "jump rope"],
    equipmentFree: true
  }),
  "home-professional-balanced": createWorkoutEquipmentRequirements({
    optional: ["weights"],
    equipmentFree: true
  }),
  "home-professional-strength": createWorkoutEquipmentRequirements({
    reviewRequired: true,
    reviewNote: "The label offers weights or bands, while the moves also describe bodyweight alternatives."
  }),
  "home-professional-cardio": createWorkoutEquipmentRequirements({
    optional: ["jump rope"],
    equipmentFree: true
  }),
  "gym-strength": createWorkoutEquipmentRequirements({ required: ["gym machines"] }),
  "gym-equipment-balanced": createWorkoutEquipmentRequirements({
    required: ["gym machines", "dumbbells"]
  }),
  "gym-full": createWorkoutEquipmentRequirements({
    required: ["gym machines", "dumbbells"]
  }),
  "gym-dumbbell-strength": createWorkoutEquipmentRequirements({ required: ["dumbbells"] }),
  "gym-barbell-strength": createWorkoutEquipmentRequirements({ required: ["barbell"] }),
  "gym-band-strength": createWorkoutEquipmentRequirements({ required: ["resistance bands"] }),
  "gym-kettlebell-strength": createWorkoutEquipmentRequirements({ required: ["kettlebell"] }),
  "gym-bench-strength": createWorkoutEquipmentRequirements({ required: ["bench"] }),
  "gym-mat-mobility": createWorkoutEquipmentRequirements({ required: ["exercise mat"] }),
  "gym-chair-strength": createWorkoutEquipmentRequirements({ required: ["chair"] }),
  "gym-jump-rope-cardio": createWorkoutEquipmentRequirements({ required: ["jump rope"] }),
  "gym-cardio": createWorkoutEquipmentRequirements({
    alternativeGroups: [["treadmill", "stationary bike"]]
  }),
  "gym-mobility": createWorkoutEquipmentRequirements({
    optional: ["exercise mat"],
    equipmentFree: true
  }),
  "gym-bodyweight-balanced": createWorkoutEquipmentRequirements({ equipmentFree: true }),
  "gym-bodyweight-strength": createWorkoutEquipmentRequirements({ equipmentFree: true }),
  "gym-floor-cardio": createWorkoutEquipmentRequirements({ equipmentFree: true }),
  "gym-intermediate-balanced": createWorkoutEquipmentRequirements({
    required: ["gym machines"],
    alternativeGroups: [["treadmill", "stationary bike"]],
    reviewRequired: true,
    reviewNote: "The label names a treadmill, while the workout moves also specify a bike option."
  }),
  "gym-intermediate-strength": createWorkoutEquipmentRequirements({
    reviewRequired: true,
    reviewNote: "The label lists barbell or dumbbells, while the moves also allow a machine press."
  }),
  "gym-intermediate-cardio": createWorkoutEquipmentRequirements({
    alternativeGroups: [["stationary bike", "treadmill"]]
  }),
  "gym-professional-strength": createWorkoutEquipmentRequirements({
    reviewRequired: true,
    reviewNote: "The label lists barbell or heavy dumbbells, but exact equipment per movement is unclear."
  }),
  "gym-professional-balanced": createWorkoutEquipmentRequirements({
    reviewRequired: true,
    reviewNote: "The label lists machines, free weights, and a bike without clarifying which are required."
  }),
  "gym-professional-cardio": createWorkoutEquipmentRequirements({
    alternativeGroups: [["spin bike", "treadmill"]],
    reviewRequired: true,
    reviewNote: "The moves also include goblet squats and rows without specifying their equipment alternatives."
  }),
  "home-intermediate-dumbbell-strength": createWorkoutEquipmentRequirements({ required: ["dumbbells"] }),
  "home-professional-barbell-strength": createWorkoutEquipmentRequirements({ required: ["barbell"] }),
  "gym-intermediate-machine-circuit": createWorkoutEquipmentRequirements({ required: ["gym machines"] }),
  "gym-professional-strength-circuit": createWorkoutEquipmentRequirements({ required: ["barbell", "bench"] }),
  "home-intermediate-treadmill-cardio": createWorkoutEquipmentRequirements({ required: ["treadmill"] }),
  "home-professional-kettlebell-strength": createWorkoutEquipmentRequirements({ required: ["kettlebell"] }),
  "gym-intermediate-dumbbell-strength": createWorkoutEquipmentRequirements({ required: ["dumbbells", "bench"] }),
  "gym-professional-bike-intervals": createWorkoutEquipmentRequirements({ required: ["stationary bike"] })
};

const freeExercise = () => createExerciseEquipmentRequirements({ equipmentFree: true });
const reviewExercise = (reviewNote) => createExerciseEquipmentRequirements({ reviewRequired: true, reviewNote });
const requiredExercise = (...required) => createExerciseEquipmentRequirements({ required });
const equipmentAlternatives = (...equipment) => createExerciseEquipmentRequirements({
  alternativeGroups: [equipment.map((item) => ({ label: item, required: [item], equipmentFree: false }))]
});

const workoutExerciseEquipment = {
  "home-foundation": [
    freeExercise(),
    createExerciseEquipmentRequirements({ optional: ["chair"], equipmentFree: true }),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "home-equipment-balanced": [
    freeExercise(),
    requiredExercise("dumbbells", "bench"),
    requiredExercise("dumbbells"),
    createExerciseEquipmentRequirements({ required: ["dumbbells"], optional: ["exercise mat"] }),
    freeExercise()
  ],
  "home-dumbbell-circuit": [
    freeExercise(),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    freeExercise()
  ],
  "home-dumbbell-strength": [
    freeExercise(),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    freeExercise(),
    freeExercise()
  ],
  "home-band-strength": [
    freeExercise(),
    requiredExercise("resistance bands"),
    requiredExercise("resistance bands"),
    requiredExercise("resistance bands"),
    requiredExercise("resistance bands"),
    freeExercise()
  ],
  "home-kettlebell-strength": [
    freeExercise(),
    requiredExercise("kettlebell"),
    requiredExercise("kettlebell"),
    requiredExercise("kettlebell"),
    freeExercise(),
    freeExercise()
  ],
  "home-barbell-strength": [
    freeExercise(),
    requiredExercise("barbell"),
    requiredExercise("barbell"),
    requiredExercise("barbell"),
    freeExercise(),
    freeExercise()
  ],
  "home-bench-strength": [
    freeExercise(),
    requiredExercise("bench"),
    requiredExercise("bench"),
    requiredExercise("bench"),
    requiredExercise("bench"),
    freeExercise()
  ],
  "home-mat-mobility": [
    requiredExercise("exercise mat"),
    requiredExercise("exercise mat"),
    requiredExercise("exercise mat"),
    requiredExercise("exercise mat"),
    requiredExercise("exercise mat")
  ],
  "home-chair-strength": [
    requiredExercise("chair"),
    requiredExercise("chair"),
    requiredExercise("chair"),
    requiredExercise("chair"),
    requiredExercise("chair"),
    freeExercise()
  ],
  "home-treadmill-cardio": [
    requiredExercise("treadmill"),
    requiredExercise("treadmill"),
    requiredExercise("treadmill"),
    freeExercise()
  ],
  "home-bike-cardio": [
    requiredExercise("exercise bike"),
    requiredExercise("exercise bike"),
    requiredExercise("exercise bike"),
    freeExercise()
  ],
  "home-jump-rope-cardio": [
    freeExercise(),
    requiredExercise("jump rope"),
    freeExercise(),
    freeExercise()
  ],
  "home-machine-strength": [
    freeExercise(),
    requiredExercise("leg press machine"),
    requiredExercise("seated row machine"),
    requiredExercise("chest press machine"),
    freeExercise()
  ],
  "gym-dumbbell-strength": [
    freeExercise(),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    freeExercise()
  ],
  "gym-barbell-strength": [
    freeExercise(),
    requiredExercise("barbell"),
    requiredExercise("barbell"),
    requiredExercise("barbell"),
    freeExercise()
  ],
  "gym-band-strength": [
    freeExercise(),
    requiredExercise("resistance bands"),
    requiredExercise("resistance bands"),
    requiredExercise("resistance bands"),
    freeExercise()
  ],
  "gym-kettlebell-strength": [
    freeExercise(),
    requiredExercise("kettlebell"),
    requiredExercise("kettlebell"),
    requiredExercise("kettlebell"),
    freeExercise()
  ],
  "gym-bench-strength": [
    freeExercise(),
    requiredExercise("bench"),
    requiredExercise("bench"),
    requiredExercise("bench"),
    freeExercise()
  ],
  "gym-mat-mobility": [
    requiredExercise("exercise mat"),
    requiredExercise("exercise mat"),
    requiredExercise("exercise mat"),
    requiredExercise("exercise mat"),
    requiredExercise("exercise mat")
  ],
  "gym-chair-strength": [
    requiredExercise("chair"),
    requiredExercise("chair"),
    requiredExercise("chair"),
    requiredExercise("chair"),
    freeExercise()
  ],
  "gym-jump-rope-cardio": [
    freeExercise(),
    requiredExercise("jump rope"),
    freeExercise(),
    freeExercise()
  ],
  "home-beginner-strength": [
    freeExercise(),
    createExerciseEquipmentRequirements({ optional: ["chair"], equipmentFree: true }),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "home-cardio": [freeExercise(), freeExercise(), freeExercise(), freeExercise(), freeExercise()],
  "home-mobility": [
    freeExercise(),
    createExerciseEquipmentRequirements({ optional: ["exercise mat"], equipmentFree: true }),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "home-intermediate-balanced": [
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "home-intermediate-strength": [
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "home-intermediate-cardio": [
    freeExercise(),
    createExerciseEquipmentRequirements({
      equipmentFree: true,
      alternativeGroups: [[
        { label: "step-ups using a stable step", exercise: "step-ups", required: ["stable step"] },
        { label: "alternating knee drives", exercise: "alternating knee drives", required: [], equipmentFree: true }
      ]]
    }),
    freeExercise(),
    createExerciseEquipmentRequirements({
      equipmentFree: true,
      alternativeGroups: [[
        { label: "jump rope", exercise: "jump rope", required: ["jump rope"] },
        { label: "fast feet", exercise: "fast feet", required: [], equipmentFree: true }
      ]]
    }),
    freeExercise()
  ],
  "home-professional-balanced": [
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "home-professional-strength": [
    freeExercise(),
    reviewExercise("Front squat or goblet squat is listed, but the required loading equipment is unspecified."),
    createExerciseEquipmentRequirements({
      equipmentFree: true,
      alternativeGroups: [[
        { label: "push-ups", exercise: "push-ups", required: [], equipmentFree: true },
        { label: "band presses", exercise: "band presses", required: ["resistance band"] }
      ]]
    }),
    freeExercise(),
    reviewExercise("The core finisher is not defined, so its equipment requirements cannot be determined.")
  ],
  "home-professional-cardio": [
    freeExercise(),
    createExerciseEquipmentRequirements({
      equipmentFree: true,
      alternativeGroups: [[
        { label: "fast march", exercise: "fast march", required: [], equipmentFree: true },
        { label: "jump rope", exercise: "jump rope", required: ["jump rope"] }
      ]]
    }),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "gym-strength": [
    freeExercise(),
    requiredExercise("leg press machine"),
    requiredExercise("seated row machine"),
    requiredExercise("chest press machine"),
    freeExercise()
  ],
  "gym-equipment-balanced": [
    freeExercise(),
    requiredExercise("leg press machine"),
    requiredExercise("dumbbells"),
    createExerciseEquipmentRequirements({
      alternativeGroups: [[
        { label: "chest press machine", exercise: "chest press machine", required: ["chest press machine"] },
        { label: "dumbbell bench press", exercise: "dumbbell bench press", required: ["dumbbells", "bench"] }
      ]]
    }),
    requiredExercise("seated row machine"),
    freeExercise()
  ],
  "gym-full": [
    freeExercise(),
    equipmentAlternatives("dumbbells", "chair"),
    requiredExercise("lat pulldown machine"),
    requiredExercise("dumbbells"),
    freeExercise()
  ],
  "gym-cardio": [
    equipmentAlternatives("treadmill", "stationary bike"),
    equipmentAlternatives("treadmill", "stationary bike"),
    equipmentAlternatives("treadmill", "stationary bike"),
    freeExercise()
  ],
  "gym-mobility": [
    createExerciseEquipmentRequirements({
      equipmentFree: true,
      alternativeGroups: [[
        { label: "easy walk", exercise: "easy walk", required: [], equipmentFree: true },
        { label: "easy cycle", exercise: "easy cycle", required: ["stationary bike"] }
      ]]
    }),
    createExerciseEquipmentRequirements({ optional: ["exercise mat"], equipmentFree: true }),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "gym-bodyweight-balanced": [
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "gym-bodyweight-strength": [
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "gym-floor-cardio": [
    freeExercise(),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "gym-intermediate-balanced": [
    requiredExercise("treadmill"),
    requiredExercise("leg press machine"),
    requiredExercise("seated row machine"),
    createExerciseEquipmentRequirements({
      alternativeGroups: [[
        { label: "treadmill", exercise: "treadmill", required: ["treadmill"], equipmentFree: false },
        { label: "stationary bike", exercise: "stationary bike", required: ["stationary bike"], equipmentFree: false }
      ]]
    }),
    freeExercise()
  ],
  "gym-intermediate-strength": [
    freeExercise(),
    reviewExercise("A goblet squat needs a weight, but its type is not established by this move."),
    createExerciseEquipmentRequirements({
      alternativeGroups: [[
        { label: "dumbbell bench press", exercise: "dumbbell bench press", required: ["dumbbells"] },
        { label: "machine press", exercise: "machine press", required: ["chest press machine"] }
      ]]
    }),
    reviewExercise("Single-arm row is listed without stating its implement or machine."),
    freeExercise()
  ],
  "gym-intermediate-cardio": [
    equipmentAlternatives("stationary bike", "treadmill"),
    equipmentAlternatives("stationary bike", "treadmill"),
    equipmentAlternatives("stationary bike", "treadmill"),
    equipmentAlternatives("stationary bike", "treadmill")
  ],
  "gym-professional-strength": [
    freeExercise(),
    reviewExercise("Back squat or deadlift requires a load, but the equipment option is not specified per movement."),
    reviewExercise("Bench press or incline press requires a load, but the equipment option is not specified."),
    reviewExercise("Weighted row does not specify the weight or apparatus."),
    createExerciseEquipmentRequirements({
      alternativeGroups: [[
        { label: "sled push", exercise: "sled push", required: ["sled"] },
        { label: "bike finisher", exercise: "bike finisher", required: ["stationary bike"] }
      ]]
    })
  ],
  "gym-professional-balanced": [
    freeExercise(),
    reviewExercise("Deadlift is listed without specifying the load or apparatus."),
    requiredExercise("dumbbells"),
    requiredExercise("stationary bike"),
    freeExercise()
  ],
  "gym-professional-cardio": [
    equipmentAlternatives("spin bike", "treadmill"),
    equipmentAlternatives("spin bike", "treadmill"),
    equipmentAlternatives("spin bike", "treadmill"),
    createExerciseEquipmentRequirements({
      reviewRequired: true,
      reviewNote: "Goblet squats and rows are listed without specifying their equipment alternatives."
    }),
    freeExercise()
  ],
  "home-intermediate-dumbbell-strength": [
    freeExercise(),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "home-professional-barbell-strength": [
    freeExercise(),
    requiredExercise("barbell"),
    requiredExercise("barbell"),
    requiredExercise("barbell"),
    freeExercise(),
    freeExercise(),
    freeExercise()
  ],
  "gym-intermediate-machine-circuit": [
    freeExercise(),
    requiredExercise("leg press machine"),
    requiredExercise("chest press machine"),
    requiredExercise("seated row machine"),
    requiredExercise("lat pulldown machine"),
    freeExercise(),
    freeExercise()
  ],
  "gym-professional-strength-circuit": [
    freeExercise(),
    requiredExercise("barbell"),
    createExerciseEquipmentRequirements({ required: ["barbell", "bench"] }),
    requiredExercise("barbell"),
    requiredExercise("barbell"),
    freeExercise(),
    freeExercise()
  ],
  "home-intermediate-treadmill-cardio": [
    requiredExercise("treadmill"),
    requiredExercise("treadmill"),
    requiredExercise("treadmill"),
    requiredExercise("treadmill"),
    freeExercise()
  ],
  "home-professional-kettlebell-strength": [
    freeExercise(),
    requiredExercise("kettlebell"),
    requiredExercise("kettlebell"),
    requiredExercise("kettlebell"),
    freeExercise(),
    requiredExercise("kettlebell"),
    freeExercise(),
    freeExercise()
  ],
  "gym-intermediate-dumbbell-strength": [
    freeExercise(),
    requiredExercise("dumbbells"),
    createExerciseEquipmentRequirements({ required: ["dumbbells", "bench"] }),
    requiredExercise("dumbbells"),
    requiredExercise("dumbbells"),
    freeExercise(),
    freeExercise()
  ],
  "gym-professional-bike-intervals": [
    requiredExercise("stationary bike"),
    requiredExercise("stationary bike"),
    requiredExercise("stationary bike"),
    requiredExercise("stationary bike")
  ]
};

workouts.forEach((workout) => {
  const exerciseRequirements = workoutExerciseEquipment[workout.id];
  workout.exerciseEquipment = workout.moves.map((exercise, index) => ({
    exercise,
    ...exerciseRequirements[index]
  }));
  workout.equipmentRequirements = workoutEquipmentRequirements[workout.id];
  const allExercisesHaveEquipmentFreeOptions = workout.exerciseEquipment.every((item) =>
    !item.reviewRequired
    && (item.equipmentFree || item.alternativeGroups.some((group) => group.some((option) => option.equipmentFree)))
  );
  workout.equipmentRequirements.reviewRequired = workout.equipmentRequirements.reviewRequired
    || workout.exerciseEquipment.some((item) => item.reviewRequired);
  if (workout.equipmentRequirements.reviewRequired && !workout.equipmentRequirements.reviewNote) {
    workout.equipmentRequirements.reviewNote = workout.exerciseEquipment
      .find((item) => item.reviewRequired)?.reviewNote || "One or more exercise equipment requirements need review.";
  }
  workout.equipmentRequirements.equipmentFree = allExercisesHaveEquipmentFreeOptions
    && !workout.equipmentRequirements.reviewRequired
    && workout.equipmentRequirements.required.length === 0;
});

function buildLevelWeeklyPlan(level = "beginner", mode = "home", preferences = {}) {
  const normalizedLevel = normalizeTrainingLevel(level);
  const normalizedMode = normalizeMode(mode);
  const preferencesForPlan = {
    equipment: preferences.equipment,
    equipmentInventory: preferences.equipmentInventory
      ?? (preferences.equipment === "none" ? [] : null),
    sessionLength: preferences.sessionLength
  };
  const equipmentInventoryRecorded = normalizeEquipmentInventory(preferencesForPlan.equipmentInventory).recorded;
  const recommendationOptions = { enforceEquipmentInventory: equipmentInventoryRecorded };
  const trainingDays = Array.isArray(preferences.trainingDays) && preferences.trainingDays.length
    ? [...new Set(preferences.trainingDays.map(Number).filter((day) => day >= 1 && day <= 7))].sort((a, b) => a - b)
    : [1, 2, 3, 5];
  const preferredFocus = normalizePlanGoal(preferences.goal || "balanced");
  const fallbackFocusOrder = preferredFocus === "balanced"
    ? ["strength", "cardio", "mobility", "balanced"]
    : ["strength", "mobility", "cardio", "balanced"];
  const focuses = [preferredFocus, ...fallbackFocusOrder.filter((focus) => focus !== preferredFocus)];
  const focusRotation = new Map();
  const usedWorkoutIds = new Set();
  let trainingIndex = 0;

  return [
    { day: "Monday", weekday: 1 },
    { day: "Tuesday", weekday: 2 },
    { day: "Wednesday", weekday: 3 },
    { day: "Thursday", weekday: 4 },
    { day: "Friday", weekday: 5 },
    { day: "Saturday", weekday: 6 },
    { day: "Sunday", weekday: 7 }
  ].map((entry) => {
    if (trainingDays.includes(entry.weekday)) {
      const preferredFocusForDay = focuses[trainingIndex % focuses.length];
      trainingIndex += 1;
      const focusCandidates = [
        preferredFocusForDay,
        ...focuses.filter((focus) => focus !== preferredFocusForDay)
      ];
      const equipmentUseRequested = equipmentInventoryRecorded
        && normalizeEquipmentInventory(preferencesForPlan.equipmentInventory).items.length > 0;
      const findWorkout = (requireEquipmentUse) => {
        let fallbackWorkout = null;
        for (const focus of focusCandidates) {
          const startingRotation = focusRotation.get(focus) || 0;
          const triedWorkoutIds = new Set();
          for (let offset = 0; offset < workouts.length; offset += 1) {
            const candidate = getRecommendedWorkout(normalizedLevel, normalizedMode, focus, preferencesForPlan, {
              ...recommendationOptions,
              requireEquipmentUse,
              rotationIndex: startingRotation + offset
            });
            if (!candidate || triedWorkoutIds.has(candidate.id)) break;
            triedWorkoutIds.add(candidate.id);
            if (!fallbackWorkout) fallbackWorkout = candidate;
            if (usedWorkoutIds.has(candidate.id)) continue;
            focusRotation.set(focus, startingRotation + offset + 1);
            return { workout: candidate, fallbackWorkout };
          }
        }
        return { workout: null, fallbackWorkout };
      };
      const equipmentWorkoutSelection = equipmentUseRequested ? findWorkout(true) : null;
      const generalWorkoutSelection = equipmentWorkoutSelection?.workout
        ? null
        : findWorkout(false);
      const workout = equipmentWorkoutSelection?.workout
        || generalWorkoutSelection?.workout
        || equipmentWorkoutSelection?.fallbackWorkout
        || generalWorkoutSelection?.fallbackWorkout
        || null;
      if (workout) usedWorkoutIds.add(workout.id);
      return {
        ...entry,
        type: "training",
        workout: createWorkoutDurationVariant(workout, preferencesForPlan.sessionLength),
        countsTowardStreak: true
      };
    }
    if (entry.weekday === 7) {
      return { ...entry, type: "rest", title: "Rest day", detail: "Recovery is part of your training plan." };
    }
    if (entry.weekday === 6) {
      return {
        ...entry,
        type: "light",
        workout: getRecommendedWorkout(normalizedLevel, normalizedMode, "mobility", preferencesForPlan, recommendationOptions),
        detail: "Optional gentle mobility or an easy walk."
      };
    }
    return { ...entry, type: "recovery", title: "Rest and recover", detail: "Take a full rest day or enjoy a gentle walk." };
  });
}

function generateTrainingPlan({
  preferences = {},
  existingPlan = null,
  weekStart = getLocalWeekStartDateKey(),
  createdAt = new Date().toISOString()
} = {}) {
  const normalizedPlan = normalizeTrainingPlan(existingPlan);
  const requestedWeekStart = isValidDateKey(weekStart)
    ? getLocalWeekStartDateKey(parseLocalDateKey(weekStart))
    : getLocalWeekStartDateKey();
  const sessionCreatedAt = typeof createdAt === "string" && Number.isFinite(Date.parse(createdAt))
    ? createdAt
    : new Date().toISOString();
  const startDate = parseLocalDateKey(requestedWeekStart);
  const existingSessions = [...normalizedPlan.sessions];
  const occupiedDates = new Set(existingSessions.map((session) => session.date));
  const usedIds = new Set(existingSessions.map((session) => session.id));
  const weeklyPlan = buildLevelWeeklyPlan(
    preferences.planLevel || preferences.trainingLevel || "beginner",
    preferences.mode || "home",
    preferences
  );
  const sessions = [];

  weeklyPlan.forEach((entry) => {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + entry.weekday - 1);
    const dateKey = getLocalDateKey(date);
    if (occupiedDates.has(dateKey)) return;

    const workout = entry.type === "training" ? entry.workout : null;
    const hasCatalogWorkout = workout
      && typeof workout.id === "string"
      && workouts.some((candidate) => candidate.id === workout.id && candidate.location === normalizeMode(preferences.mode));
    if (entry.type === "training" && !hasCatalogWorkout) return;

    const id = createTrainingPlanSessionId(usedIds);
    sessions.push({
      id,
      date: dateKey,
      type: workout ? "workout" : "rest",
      status: "scheduled",
      workoutId: workout ? workout.id : null,
      ...(workout ? { plannedDuration: Number(workout.duration) } : {}),
      completedLogId: null,
      rescheduledFrom: null,
      createdAt: sessionCreatedAt
    });
    occupiedDates.add(dateKey);
  });

  return {
    ...normalizedPlan,
    version: 2,
    weekStarts: [...new Set([...normalizedPlan.weekStarts, requestedWeekStart])].sort(),
    sessions: [...existingSessions, ...sessions].sort((a, b) => a.date.localeCompare(b.date))
  };
}

function initializeTrainingPlanState(state, persist, {
  weekStart = getLocalWeekStartDateKey(),
  createdAt = new Date().toISOString()
} = {}) {
  const previousPlan = state.trainingPlan;
  const normalizedPlan = normalizeTrainingPlan(previousPlan);
  const currentWeekStart = isValidDateKey(weekStart)
    ? getLocalWeekStartDateKey(parseLocalDateKey(weekStart))
    : getLocalWeekStartDateKey();
  const nextWeekDate = parseLocalDateKey(currentWeekStart);
  nextWeekDate.setDate(nextWeekDate.getDate() + 7);
  const requiredWeekStarts = [currentWeekStart, getLocalDateKey(nextWeekDate)];
  const durationWindowEnd = new Date(nextWeekDate);
  durationWindowEnd.setDate(durationWindowEnd.getDate() + 7);
  const preferredDuration = Number(state.sessionLength);
  const sessionsWithDurations = normalizedPlan.sessions.map((session) => {
    if (session.type !== "workout" || session.status !== "scheduled"
      || session.date < currentWeekStart || session.date >= getLocalDateKey(durationWindowEnd)
      || Number.isInteger(session.plannedDuration)) return session;
    const workout = workouts.find((candidate) => candidate.id === session.workoutId);
    if (!workout) return session;
    return { ...session, plannedDuration: Math.max(workout.duration, preferredDuration || workout.duration) };
  });
  const planWithScheduledDurations = { ...normalizedPlan, sessions: sessionsWithDurations };
  const nextPlan = requiredWeekStarts.reduce((plan, requiredWeekStart) => {
    return generateTrainingPlan({
      preferences: state,
      existingPlan: plan,
      weekStart: requiredWeekStart,
      createdAt
    })
  }, planWithScheduledDurations);
  const generated = nextPlan.sessions.length > normalizedPlan.sessions.length;
  const changed = stableStringify(previousPlan) !== stableStringify(nextPlan);

  if (!changed) {
    state.trainingPlan = nextPlan;
    return { success: true, changed: false, generated: false, attempted: false };
  }

  state.trainingPlan = nextPlan;
  if (typeof persist !== "function" || persist() !== true) {
    state.trainingPlan = normalizedPlan;
    return { success: false, changed: false, generated: false, attempted: true };
  }

  return { success: true, changed: true, generated, attempted: true };
}

function refreshFutureScheduledTrainingPlanState(state, persist, {
  today = new Date(),
  createdAt = new Date().toISOString()
} = {}) {
  const previousPlan = state.trainingPlan;
  const normalizedPlan = normalizeTrainingPlan(previousPlan);
  const todayKey = typeof today === "string" && isValidDateKey(today)
    ? today
    : today instanceof Date && !Number.isNaN(today.getTime())
      ? getLocalDateKey(today)
      : "";
  if (!todayKey) {
    return { success: false, changed: false, replaced: 0, attempted: false };
  }

  const futureScheduledSessions = normalizedPlan.sessions.filter((session) =>
    session.status === "scheduled" && session.date > todayKey
  );
  if (!futureScheduledSessions.length) {
    return initializeTrainingPlanState(state, persist, { createdAt });
  }

  const replacedIds = new Set(futureScheduledSessions.map((session) => session.id));
  const retainedSessions = normalizedPlan.sessions.filter((session) => !replacedIds.has(session.id));
  const weekStarts = [...new Set(futureScheduledSessions.map((session) =>
    getLocalWeekStartDateKey(parseLocalDateKey(session.date))
  ))].sort();
  let nextPlan = { ...normalizedPlan, sessions: retainedSessions };

  weekStarts.forEach((weekStart) => {
    const retainedIds = new Set(nextPlan.sessions.map((session) => session.id));
    const generatedPlan = generateTrainingPlan({
      preferences: state,
      existingPlan: nextPlan,
      weekStart,
      createdAt
    });
    nextPlan = {
      ...generatedPlan,
      sessions: generatedPlan.sessions
        .filter((session) => retainedIds.has(session.id) || session.date > todayKey)
        .sort((left, right) => left.date.localeCompare(right.date))
    };
  });

  const changed = stableStringify(previousPlan) !== stableStringify(nextPlan);
  if (!changed) {
    state.trainingPlan = nextPlan;
    return { success: true, changed: false, replaced: 0, attempted: false };
  }

  state.trainingPlan = nextPlan;
  if (typeof persist !== "function" || persist() !== true) {
    state.trainingPlan = normalizedPlan;
    return { success: false, changed: false, replaced: 0, attempted: true };
  }

  return {
    success: true,
    changed: true,
    replaced: futureScheduledSessions.length,
    attempted: true
  };
}

function getScheduledWorkoutSession(trainingPlan, scheduledSessionId, workoutId) {
  if (typeof scheduledSessionId !== "string" || !scheduledSessionId) return null;
  const plan = normalizeTrainingPlan(trainingPlan);
  return plan.sessions.find((session) => session.id === scheduledSessionId
    && session.type === "workout"
    && session.workoutId === workoutId
    && ["scheduled", "rescheduled"].includes(session.status)) || null;
}

function getDailyTrainingPlanDisplay(trainingPlan, today = new Date()) {
  const todayKey = typeof today === "string" && isValidDateKey(today)
    ? today
    : today instanceof Date && !Number.isNaN(today.getTime())
      ? getLocalDateKey(today)
      : "";
  if (!todayKey) return { type: "unavailable", date: "", session: null, workout: null, nextWorkoutSession: null, nextWorkout: null };

  const sessions = normalizeTrainingPlan(trainingPlan).sessions;
  const todaySession = sessions.find((session) => session.date === todayKey) || null;
  const nextWorkoutSession = sessions.find((session) => session.date > todayKey
    && session.type === "workout"
    && ["scheduled", "rescheduled"].includes(session.status)
    && workouts.some((workout) => workout.id === session.workoutId)) || null;
  const nextWorkout = nextWorkoutSession
    ? createWorkoutDurationVariant(
      workouts.find((workout) => workout.id === nextWorkoutSession.workoutId) || null,
      nextWorkoutSession.plannedDuration
    )
    : null;

  if (!todaySession) {
    return {
      type: nextWorkoutSession ? "upcoming" : "unavailable",
      date: todayKey,
      session: nextWorkoutSession,
      workout: nextWorkout,
      nextWorkoutSession,
      nextWorkout
    };
  }
  if (todaySession.type === "rest") {
    return { type: "rest", date: todayKey, session: todaySession, workout: null, nextWorkoutSession, nextWorkout };
  }
  const workout = createWorkoutDurationVariant(
    workouts.find((candidate) => candidate.id === todaySession.workoutId) || null,
    todaySession.plannedDuration
  );
  if (todaySession.status === "completed") {
    return { type: "completed", date: todayKey, session: todaySession, workout, nextWorkoutSession, nextWorkout };
  }
  if (["scheduled", "rescheduled"].includes(todaySession.status) && workout) {
    return { type: "workout", date: todayKey, session: todaySession, workout, nextWorkoutSession, nextWorkout };
  }
  return { type: "unavailable", date: todayKey, session: todaySession, workout, nextWorkoutSession, nextWorkout };
}

function getDashboardWorkoutSelection(trainingPlan, preferences = {}, today = new Date()) {
  const dailyDisplay = getDailyTrainingPlanDisplay(trainingPlan, today);
  const hasRawTodaySession = Array.isArray(trainingPlan?.sessions)
    && trainingPlan.sessions.some((session) => session
      && session.date === dailyDisplay.date
      && ["workout", "rest"].includes(session.type)
      && ["scheduled", "rescheduled", "completed"].includes(session.status));
  const hasTodaySession = dailyDisplay.session?.date === dailyDisplay.date || hasRawTodaySession;

  if (dailyDisplay.type === "rest") {
    return {
      type: "rest",
      workout: null,
      scheduledSessionId: null,
      dailyDisplay
    };
  }
  if (dailyDisplay.type === "completed") {
    return {
      type: "completed",
      workout: null,
      scheduledSessionId: null,
      dailyDisplay
    };
  }

  const savedSessionExists = Array.isArray(trainingPlan?.sessions)
    && trainingPlan.sessions.some((session) => session
      && session.id === dailyDisplay.session?.id
      && session.date === dailyDisplay.date
      && session.workoutId === dailyDisplay.workout?.id);
  if (dailyDisplay.type === "workout"
    && dailyDisplay.workout
    && savedSessionExists
    && dailyDisplay.session?.workoutId === dailyDisplay.workout.id) {
    return {
      type: "scheduled",
      workout: dailyDisplay.workout,
      scheduledSessionId: dailyDisplay.session.id,
      dailyDisplay
    };
  }

  const planLevel = normalizeTrainingLevel(preferences.planLevel || preferences.trainingLevel || "beginner");
  const mode = preferences.mode || "home";
  const focus = preferences.planFocus || preferences.goal || "balanced";
  return {
    type: hasTodaySession ? "unavailable" : "recommendation",
    workout: createWorkoutDurationVariant(
      getDailyRecommendedWorkout(planLevel, mode, focus, preferences),
      preferences.sessionLength
    ),
    scheduledSessionId: null,
    dailyDisplay
  };
}

function completeTrainingPlanSession(trainingPlan, scheduledSessionId, workoutId, logId) {
  const plan = normalizeTrainingPlan(trainingPlan);
  const logNumericId = Number(logId);
  const index = plan.sessions.findIndex((session) => session.id === scheduledSessionId
    && session.type === "workout"
    && session.workoutId === workoutId
    && ["scheduled", "rescheduled"].includes(session.status));
  if (index === -1 || !Number.isSafeInteger(logNumericId) || logNumericId < 1) return null;

  const sessions = plan.sessions.map((session, sessionIndex) => sessionIndex === index
    ? { ...session, status: "completed", completedLogId: logNumericId }
    : { ...session });
  return { ...plan, weekStarts: [...plan.weekStarts], sessions };
}

function reopenTrainingPlanSession(trainingPlan, scheduledSessionId, logId) {
  const plan = normalizeTrainingPlan(trainingPlan);
  const index = plan.sessions.findIndex((session) => session.id === scheduledSessionId
    && session.status === "completed"
    && session.completedLogId === Number(logId));
  if (index === -1) return plan;

  const sessions = plan.sessions.map((session, sessionIndex) => sessionIndex === index
    ? { ...session, status: "scheduled", completedLogId: null }
    : { ...session });
  return { ...plan, weekStarts: [...plan.weekStarts], sessions };
}

function reconcileTrainingPlanCompletions(trainingPlan, logs = []) {
  const rawPlan = trainingPlan && typeof trainingPlan === "object" && !Array.isArray(trainingPlan)
    ? trainingPlan
    : {};
  const normalizedLogs = getWorkoutActivityRecords(normalizeWorkoutLogs(logs));
  const linkedLogs = new Map();
  normalizedLogs.forEach((log) => {
    if (!log.scheduledSessionId) return;
    const existing = linkedLogs.get(log.scheduledSessionId) || [];
    existing.push(log);
    linkedLogs.set(log.scheduledSessionId, existing);
  });

  const sessions = (Array.isArray(rawPlan.sessions) ? rawPlan.sessions : []).map((session) => {
    if (!session || typeof session !== "object" || Array.isArray(session)
      || session.type !== "workout" || typeof session.id !== "string") return session;
    const candidates = (linkedLogs.get(session.id) || [])
      .filter((log) => log.workoutId === session.workoutId);
    if (!candidates.length) return session;
    const linkedLog = candidates.find((log) => log.id === Number(session.completedLogId))
      || candidates.sort((left, right) => left.id - right.id)[0];
    return { ...session, status: "completed", completedLogId: linkedLog.id };
  });
  return normalizeTrainingPlan({ ...rawPlan, sessions });
}

function getTrainingPlanWeekSessions(trainingPlan, weekStart, logs = []) {
  if (!isValidDateKey(weekStart)) return [];
  const mondayKey = getLocalWeekStartDateKey(parseLocalDateKey(weekStart));
  const monday = parseLocalDateKey(mondayKey);
  const plan = reconcileTrainingPlanCompletions(trainingPlan, logs);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const dateKey = getLocalDateKey(date);
    const session = plan.sessions.find((entry) => entry.date === dateKey) || null;
    const workout = session?.type === "workout"
      ? createWorkoutDurationVariant(
        workouts.find((candidate) => candidate.id === session.workoutId) || null,
        session.plannedDuration
      )
      : null;
    return {
      date: dateKey,
      weekday: date.toLocaleDateString(undefined, { weekday: "long" }),
      session,
      workout,
      completed: session?.status === "completed"
    };
  });
}

function commitWorkoutLogToState(state, payload, { editingId = null, persist } = {}) {
  const previousLogs = state.logs;
  const previousTrainingPlan = state.trainingPlan;
  const wasEditing = editingId !== null;
  const existingLog = wasEditing
    ? state.logs.find((log) => Number(log.id) === Number(editingId))
    : null;
  if (wasEditing && !existingLog) return { success: false, error: "missing-log" };

  const scheduledSessionId = typeof payload.scheduledSessionId === "string" && payload.scheduledSessionId
    ? payload.scheduledSessionId
    : null;
  if (scheduledSessionId) {
    const session = normalizeTrainingPlan(state.trainingPlan).sessions.find((candidate) => candidate.id === scheduledSessionId);
    if (wasEditing) {
      if (!session || session.status !== "completed"
        || session.completedLogId !== Number(editingId)
        || existingLog.scheduledSessionId !== scheduledSessionId
        || session.workoutId !== payload.workoutId) {
        return { success: false, error: "session-already-completed" };
      }
    } else if (!getScheduledWorkoutSession(state.trainingPlan, scheduledSessionId, payload.workoutId)) {
      return { success: false, error: "session-unavailable" };
    }
  }

  let logId;
  if (wasEditing) {
    logId = Number(editingId);
    state.logs = updateLogById(state.logs, editingId, payload);
  } else {
    if (!payload.sessionId) return { success: false, error: "missing-session-id" };
    if (state.logs.some((log) => log.sessionId === payload.sessionId)) {
      return { success: false, error: "duplicate-session" };
    }
    logId = state.logs.reduce((max, log) => Math.max(max, Number(log.id) || 0), Date.now()) + 1;
    state.logs = normalizeWorkoutLogs([...state.logs, { id: logId, ...payload }]);
  }

  if (scheduledSessionId && !wasEditing) {
    const completedPlan = completeTrainingPlanSession(
      state.trainingPlan,
      scheduledSessionId,
      payload.workoutId,
      logId
    );
    if (!completedPlan) {
      state.logs = previousLogs;
      return { success: false, error: "session-already-completed" };
    }
    state.trainingPlan = completedPlan;
  }

  if (typeof persist !== "function" || persist() !== true) {
    state.logs = previousLogs;
    state.trainingPlan = previousTrainingPlan;
    return { success: false, error: "storage-failed" };
  }
  return { success: true, logId, wasEditing };
}

function deleteWorkoutLogFromState(state, logId, persist) {
  const previousLogs = state.logs;
  const previousTrainingPlan = state.trainingPlan;
  const log = state.logs.find((item) => Number(item.id) === Number(logId));
  if (!log) return { success: false, error: "missing-log" };

  state.logs = deleteLogById(state.logs, logId);
  if (log.scheduledSessionId) {
    state.trainingPlan = reopenTrainingPlanSession(state.trainingPlan, log.scheduledSessionId, log.id);
  }
  if (typeof persist !== "function" || persist() !== true) {
    state.logs = previousLogs;
    state.trainingPlan = previousTrainingPlan;
    return { success: false, error: "storage-failed" };
  }
  return { success: true };
}

function reopenSessionsForDeletedLogs(trainingPlan, logs) {
  return (Array.isArray(logs) ? logs : []).reduce((plan, log) => {
    if (!log?.scheduledSessionId) return plan;
    return reopenTrainingPlanSession(plan, log.scheduledSessionId, log.id);
  }, trainingPlan);
}

function getMissedTrainingSessions(trainingPlan, today = new Date(), logs = []) {
  const todayKey = typeof today === "string" && isValidDateKey(today)
    ? today
    : getLocalDateKey(today instanceof Date ? today : new Date());
  return reconcileTrainingPlanCompletions(trainingPlan, logs).sessions.filter((session) => session.type === "workout"
    && session.date < todayKey
    && ["scheduled", "missed", "rescheduled"].includes(session.status));
}

function markPastTrainingSessionsMissed(trainingPlan, today = new Date(), logs = []) {
  const reconciledPlan = reconcileTrainingPlanCompletions(trainingPlan, logs);
  const missedIds = new Set(getMissedTrainingSessions(reconciledPlan, today, logs)
    .filter((session) => ["scheduled", "rescheduled"].includes(session.status))
    .map((session) => session.id));
  if (!missedIds.size) return reconciledPlan;
  return {
    ...reconciledPlan,
    sessions: reconciledPlan.sessions.map((session) => missedIds.has(session.id)
      ? { ...session, status: "missed" }
      : { ...session })
  };
}

function findNextAvailablePreferredTrainingDate(trainingPlan, {
  trainingDays = [],
  sessionId = null,
  today = new Date(),
  maxDays = 28,
  logs = [],
  legacyRescheduledSessions = [],
  additionallyOccupiedDates = []
} = {}) {
  const preferredDays = new Set(trainingDays.map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7));
  if (!preferredDays.size) return "";
  const normalizedPlan = normalizeTrainingPlan(trainingPlan);
  const todayDate = typeof today === "string" && isValidDateKey(today)
    ? parseLocalDateKey(today)
    : new Date(today);
  if (Number.isNaN(todayDate.getTime())) return "";
  todayDate.setHours(12, 0, 0, 0);

  const blockedDates = new Set(additionallyOccupiedDates.map(String));
  const activeWorkoutSessions = normalizedPlan.sessions.filter((session) => session.type === "workout"
    && session.id !== sessionId
    && ["scheduled", "rescheduled", "completed"].includes(session.status));
  activeWorkoutSessions.forEach((session) => blockedDates.add(session.date));
  getCanonicalWorkoutLogs(logs).forEach((log) => blockedDates.add(String(log.date)));
  (Array.isArray(legacyRescheduledSessions) ? legacyRescheduledSessions : []).forEach((legacySession) => {
    if (legacySession && isValidDateKey(legacySession.date)) blockedDates.add(legacySession.date);
  });

  const parsedSearchDays = Number(maxDays);
  const searchDays = Number.isFinite(parsedSearchDays)
    ? Math.min(Math.max(Math.floor(parsedSearchDays), 0), 28)
    : 28;
  for (let offset = 1; offset <= searchDays; offset += 1) {
    const candidate = new Date(todayDate);
    candidate.setDate(todayDate.getDate() + offset);
    const dateKey = getLocalDateKey(candidate);
    const weekday = ((candidate.getDay() + 6) % 7) + 1;
    if (!preferredDays.has(weekday) || blockedDates.has(dateKey)) continue;
    const tooCloseToWorkout = activeWorkoutSessions.some((session) => {
      return Math.abs(getCalendarDayDifference(dateKey, session.date)) < 2;
    }) || additionallyOccupiedDates.some((occupiedDate) => {
      return Math.abs(getCalendarDayDifference(dateKey, occupiedDate)) < 2;
    });
    if (!tooCloseToWorkout) return dateKey;
  }
  return "";
}

function markMissedTrainingSessionsInState(state, today = new Date(), persist) {
  const previousPlan = state.trainingPlan;
  const nextPlan = markPastTrainingSessionsMissed(previousPlan, today, state.logs);
  if (stableStringify(previousPlan) === stableStringify(nextPlan)) {
    state.trainingPlan = nextPlan;
    return { success: true, changed: false };
  }
  state.trainingPlan = nextPlan;
  if (typeof persist !== "function" || persist() !== true) {
    state.trainingPlan = previousPlan;
    return { success: false, changed: false };
  }
  return { success: true, changed: true };
}

function getMissedSessionRescheduleRecommendation(state, sessionId, {
  today = new Date(),
  additionallyOccupiedDates = []
} = {}) {
  const canonicalPlan = reconcileTrainingPlanCompletions(state.trainingPlan, state.logs);
  const session = canonicalPlan.sessions.find((entry) => entry.id === sessionId
    && entry.type === "workout"
    && entry.status === "missed"
    && !entry.rescheduleDeclined);
  if (!session) return { session: null, date: "" };
  const reservedDates = [...additionallyOccupiedDates];
  const eligibleMissedSessions = getMissedTrainingSessions(canonicalPlan, today, state.logs)
    .filter((missedSession) => missedSession.status === "missed" && !missedSession.rescheduleDeclined)
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));

  for (const missedSession of eligibleMissedSessions) {
    const date = findNextAvailablePreferredTrainingDate(canonicalPlan, {
      trainingDays: state.trainingDays || [],
      sessionId: missedSession.id,
      today,
      logs: state.logs || [],
      legacyRescheduledSessions: state.rescheduledSessions || [],
      additionallyOccupiedDates: reservedDates
    });
    if (missedSession.id === sessionId) return { session, date };
    if (date) reservedDates.push(date);
  }
  return { session, date: "" };
}

function rescheduleMissedTrainingSession(state, sessionId, proposedDate, {
  today = new Date(),
  persist
} = {}) {
  if (!isValidDateKey(proposedDate)) return { success: false, error: "invalid-date", recommendedDate: "" };
  const recommendation = getMissedSessionRescheduleRecommendation(state, sessionId, { today });
  if (!recommendation.session) return { success: false, error: "session-unavailable", recommendedDate: "" };
  if (!recommendation.date) return { success: false, error: "no-available-date", recommendedDate: "" };
  if (recommendation.date !== proposedDate) {
    return { success: false, error: "date-unavailable", recommendedDate: recommendation.date };
  }

  const previousPlan = state.trainingPlan;
  const currentPlan = normalizeTrainingPlan(previousPlan);
  const targetDate = proposedDate;
  const movedPlan = normalizeTrainingPlan({
    ...currentPlan,
    sessions: currentPlan.sessions
      .filter((session) => !(session.date === targetDate && session.type === "rest"))
      .map((session) => session.id === sessionId
        ? {
          ...session,
          date: targetDate,
          status: "rescheduled",
          rescheduledFrom: session.rescheduledFrom || session.date,
          rescheduleDeclined: false
        }
        : { ...session })
  });
  if (!movedPlan.sessions.some((session) => session.id === sessionId
    && session.date === targetDate
    && session.status === "rescheduled")) {
    return { success: false, error: "session-unavailable", recommendedDate: "" };
  }

  state.trainingPlan = movedPlan;
  if (typeof persist !== "function" || persist() !== true) {
    state.trainingPlan = previousPlan;
    return { success: false, error: "storage-failed", recommendedDate: "" };
  }
  return { success: true, date: targetDate };
}

function keepTrainingSessionMissed(state, sessionId, persist) {
  const previousPlan = state.trainingPlan;
  const plan = normalizeTrainingPlan(previousPlan);
  const index = plan.sessions.findIndex((session) => session.id === sessionId && session.status === "missed");
  if (index === -1) return { success: false, error: "session-unavailable" };
  const sessions = plan.sessions.map((session, sessionIndex) => sessionIndex === index
    ? { ...session, rescheduleDeclined: true }
    : { ...session });
  state.trainingPlan = { ...plan, sessions };
  if (typeof persist !== "function" || persist() !== true) {
    state.trainingPlan = previousPlan;
    return { success: false, error: "storage-failed" };
  }
  return { success: true };
}

function calculateLevelPlanStats(logs = [], level = "beginner", today = new Date(), trainingPlan = null, archivedActivity = []) {
  const normalizedLevel = normalizeTrainingLevel(level);
  const activityRecords = getWorkoutActivityRecords(logs, archivedActivity, today);
  const levelLogs = activityRecords.filter((log) => {
    const logLevel = String(log.planLevel || log.level || "").trim();
    return logLevel && normalizeTrainingLevel(logLevel) === normalizedLevel && isValidDateKey(log.date);
  });
  const completedDates = new Set(levelLogs.map((log) => String(log.date)));
  const todayKey = today instanceof Date && !Number.isNaN(today.getTime())
    ? getLocalDateKey(today)
    : typeof today === "string" && isValidDateKey(today) ? today : getLocalDateKey(new Date());
  const normalizedPlan = reconcileTrainingPlanCompletions(trainingPlan, [...(Array.isArray(logs) ? logs : []), ...activityRecords.filter((record) => record.archived)]);
  const safeLogs = activityRecords;
  const plannedWorkoutSessions = normalizedPlan.sessions
    .filter((session) => {
      if (session.type !== "workout" || session.date > todayKey) return false;
      const workout = workouts.find((candidate) => candidate.id === session.workoutId);
      const linkedLog = safeLogs.find((log) => log?.scheduledSessionId === session.id
        && log.workoutId === session.workoutId);
      const sessionLevel = linkedLog?.planLevel || linkedLog?.level || workout?.level;
      return Boolean(sessionLevel) && normalizeTrainingLevel(sessionLevel) === normalizedLevel;
    })
    .sort((left, right) => right.date.localeCompare(left.date));
  let streak = 0;
  const countedDates = new Set();
  for (const session of plannedWorkoutSessions) {
    if (countedDates.has(session.date)) continue;
    countedDates.add(session.date);
    if (session.status === "completed") {
      streak += 1;
    } else if (session.date < todayKey) {
      break;
    }
  }

  return {
    points: completedDates.size * 5,
    sessions: completedDates.size,
    streak
  };
}

const tutorials = [
  { name: "Bodyweight squat", icon: "🧍", level: "Beginner · Legs", intro: "A squat is a sitting-down-and-standing-up pattern. Use a chair behind you if that helps you feel steady.", cues: ["Stand with feet about shoulder-width apart.", "Send your hips back as if reaching for a chair.", "Keep your feet grounded and knees comfortable.", "Stand back up smoothly; a smaller range is okay."], avoid: "Don't force depth or push through knee or back pain.", easier: "Sit-to-stand from a stable chair." },
  { name: "Wall push-up", icon: "🧱", level: "Beginner · Upper body", intro: "Wall push-ups help you practise the pushing movement with less body weight to manage.", cues: ["Place hands on a wall around chest height.", "Step back a little and keep your body in a comfortable straight line.", "Bend your elbows and bring your chest toward the wall.", "Push away smoothly without locking your elbows."], avoid: "Don't let your lower back sag or rush the movement.", easier: "Stand closer to the wall." },
  { name: "Glute bridge", icon: "🌉", level: "Beginner · Hips", intro: "This floor exercise practises hip extension while you lie on your back.", cues: ["Lie on your back with knees bent and feet flat.", "Keep your arms resting by your sides.", "Lift your hips gently until your body forms a comfortable line.", "Pause briefly, then lower slowly."], avoid: "Avoid arching your lower back or lifting higher than feels comfortable.", easier: "Lift your hips only a small amount." },
  { name: "March in place", icon: "🚶", level: "Beginner · Cardio", intro: "A simple way to warm up and get your heart rate moving without needing much space.", cues: ["Stand tall near a wall or sturdy support if needed.", "Lift one knee, then the other, at a comfortable height.", "Let your arms swing naturally if that feels okay.", "Start slowly and build your pace only if comfortable."], avoid: "Don't rush or lift your knees higher than you can control.", easier: "Keep the steps small or do seated marches." },
  { name: "Single-arm dumbbell row", icon: "🏋️", level: "Beginner · Back", intro: "A single-arm row trains the muscles that pull your arm toward your body. Start with a very light weight and ask gym staff to check your setup.", cues: ["Use a stable stance and hinge forward only as comfortably able.", "Keep your back in a natural, steady position.", "Pull the weight toward your hip without twisting.", "Lower it slowly and repeat with control."], avoid: "Don't jerk the weight or twist your torso to lift it.", easier: "Practise the movement without a weight first." },
  { name: "Standing side stretch", icon: "🌿", level: "All levels · Mobility", intro: "A gentle side stretch can help you practise moving through your torso comfortably.", cues: ["Stand with feet comfortably apart.", "Reach one arm up only as far as feels okay.", "Lean gently to the opposite side without turning forward.", "Breathe normally, then switch sides."], avoid: "Don't bounce or force the stretch.", easier: "Keep both hands on your hips and make a smaller lean." },
  { name: "Reverse lunge", icon: "🦵", level: "Beginner · Legs", intro: "A step-back lunge practises single-leg control with room to adjust your range.", cues: ["Stand near a stable support if you want balance help.", "Step one foot back a comfortable distance.", "Bend both knees slightly while keeping your front foot grounded.", "Push through the front foot to return, then switch sides."], avoid: "Do not force a deep bend or let balance become uncomfortable.", easier: "Hold a chair and make a small step-back tap." },
  { name: "Hip hinge", icon: "↘️", level: "Beginner · Hips", intro: "The hip hinge is a useful pattern for reaching down while keeping your trunk steady.", cues: ["Stand with feet about hip-width apart.", "Soften your knees and place hands on your hips.", "Send your hips backward while your torso tips forward comfortably.", "Press through your feet and stand tall again."], avoid: "Do not round your back or push into a stretch that feels painful.", easier: "Practise by reaching your hips back toward a wall." },
  { name: "Standing calf raise", icon: "🦶", level: "Beginner · Lower legs", intro: "Calf raises practise lifting and lowering your heels with balance support available.", cues: ["Stand behind a sturdy chair or near a wall.", "Keep your feet pointing comfortably forward.", "Rise onto the balls of your feet at a controlled pace.", "Lower your heels slowly back to the floor."], avoid: "Avoid bouncing or leaning heavily on your hands.", easier: "Lift your heels only a small distance." },
  { name: "Low step-up", icon: "🪜", level: "Beginner · Legs", intro: "A low step-up practises stepping strength and balance using a stable platform.", cues: ["Choose a low, non-slip step that cannot move.", "Place one whole foot on the step.", "Press through that foot to rise without rushing.", "Step down with control and alternate sides."], avoid: "Do not use a high or unstable surface.", easier: "Practise a forward step tap on the floor." },
  { name: "Incline push-up", icon: "📐", level: "Beginner · Upper body", intro: "An incline push-up raises your hands to make the pushing movement more manageable.", cues: ["Place hands on a stable counter or bench, a little wider than shoulder-width.", "Step back until your body feels comfortably aligned.", "Bend your elbows and bring your chest toward the surface.", "Press away smoothly and keep your middle steady."], avoid: "Check that the surface is secure and do not let your hips sag.", easier: "Use a higher wall or counter." },
  { name: "Dumbbell chest press", icon: "🏋️", level: "Beginner · Upper body", intro: "A light chest press practises pushing while lying on a stable bench or the floor.", cues: ["Start with very light weights and a secure setup.", "Hold the weights over your chest with wrists comfortable.", "Lower them slowly until your elbows are near the floor or bench.", "Press upward smoothly without clanking the weights."], avoid: "Do not use a weight you cannot lower with control.", easier: "Practise the press without weights or use a wall push-up." },
  { name: "Seated shoulder press", icon: "🙌", level: "Beginner · Shoulders", intro: "A seated press practises moving light resistance overhead within a comfortable range.", cues: ["Sit tall with feet resting on the floor.", "Begin with light weights near shoulder height.", "Press upward only as far as feels comfortable.", "Lower slowly to the starting position."], avoid: "Do not arch your back or force your arms overhead.", easier: "Practise reaching upward without weights, or shorten the range." },
  { name: "Lat pulldown", icon: "🏋️", level: "Beginner · Back", intro: "The lat pulldown practises pulling a cable toward your upper chest on a seated machine.", cues: ["Adjust the seat and ask staff to check the setup.", "Hold the bar slightly wider than shoulder-width.", "Pull it toward your upper chest while keeping your torso steady.", "Let the bar rise slowly without losing control."], avoid: "Do not pull the bar behind your neck or swing your body.", easier: "Use a very light setting and a shorter comfortable range." },
  { name: "Seated cable row", icon: "🚣", level: "Beginner · Back", intro: "A seated row practises drawing your hands toward your body against light cable resistance.", cues: ["Set the machine so you can sit comfortably with feet supported.", "Begin with arms extended and shoulders relaxed.", "Pull the handle toward your waist without leaning back.", "Return it slowly and keep the movement smooth."], avoid: "Do not jerk the handle or round forcefully through your back.", easier: "Use less resistance or practise the pull without a cable." },
  { name: "Leg press", icon: "🦿", level: "Beginner · Legs", intro: "The leg press uses a machine to practise a supported push with your legs.", cues: ["Ask gym staff to adjust the seat and explain the safety stops.", "Place feet comfortably on the platform.", "Unlock the sled and lower it only through a comfortable range.", "Press away smoothly without locking your knees."], avoid: "Do not let your lower back curl away from the seat or force deep knee bend.", easier: "Use a light setting and a smaller range of motion." },
  { name: "Goblet squat", icon: "🏆", level: "Beginner · Legs", intro: "A goblet squat adds a light weight held close to the chest to a basic squat pattern.", cues: ["Choose a light dumbbell and hold it close to your chest.", "Stand with feet at a comfortable width.", "Send your hips back and bend your knees within a comfortable range.", "Stand smoothly while keeping the weight close."], avoid: "Do not let the weight pull you forward or force extra depth.", easier: "Use no weight or sit back toward a chair." },
  { name: "Dumbbell Romanian deadlift", icon: "↘️", level: "Beginner · Hips", intro: "This hip-hinge exercise lowers light weights along the front of your legs.", cues: ["Hold very light weights in front of your thighs.", "Soften your knees and send your hips backward.", "Lower the weights only as far as you can keep a steady back.", "Press through your feet and stand tall."], avoid: "Do not round your back or lower the weights farther than comfortable.", easier: "Practise the hinge with hands sliding down your thighs and no weights." },
  { name: "Dead bug", icon: "🐞", level: "Beginner · Core", intro: "The dead bug practises steady breathing and trunk control while lying on your back.", cues: ["Lie on your back with knees bent and feet on the floor.", "Gently brace your middle while breathing normally.", "Slowly lift one foot a little, then return it.", "Alternate sides while keeping the movement controlled."], avoid: "Do not hold your breath or strain your lower back.", easier: "Keep both feet down and practise gentle bracing." },
  { name: "Bird dog", icon: "🐕", level: "Beginner · Core", intro: "The bird dog practises balance and control from a hands-and-knees position.", cues: ["Place hands under shoulders and knees under hips.", "Keep your back in a comfortable neutral position.", "Slide one foot back or reach one arm forward.", "Return slowly and switch sides."], avoid: "Do not twist your hips or lift farther than you can control.", easier: "Move one hand or foot a short distance at a time." },
  { name: "Forearm plank", icon: "➖", level: "Intermediate · Core", intro: "A plank practises holding a steady body position for a short, comfortable interval.", cues: ["Place forearms on the floor with elbows under shoulders.", "Step back one foot at a time, or keep knees down.", "Keep your body steady and breathe normally.", "End the hold before your position starts to sag."], avoid: "Do not hold your breath or continue through back or shoulder pain.", easier: "Keep your knees down or use a wall or bench." },
  { name: "Side plank", icon: "📏", level: "Intermediate · Core", intro: "A side plank practises side-body control using a position you can scale.", cues: ["Lie on your side with elbow below your shoulder.", "Bend your knees or extend your legs, whichever feels controlled.", "Lift your hips a small distance and breathe normally.", "Lower gently and repeat on the other side."], avoid: "Stop if your supporting shoulder feels painful or overloaded.", easier: "Keep knees bent and hold for only a few seconds." },
  { name: "Cat-cow movement", icon: "🐈", level: "All levels · Mobility", intro: "This gentle floor movement explores comfortable motion through your spine.", cues: ["Start on hands and knees with a comfortable stance.", "Exhale and gently round your back.", "Inhale and return toward a neutral position, lifting your chest slightly.", "Move slowly between positions without forcing the range."], avoid: "Do not push into pain or make the movement sharp or fast.", easier: "Sit in a chair and gently round, then lengthen your back." },
  { name: "Half-kneeling hip stretch", icon: "🧎", level: "All levels · Mobility", intro: "A gentle position for exploring the front of the hip without forcing a deep stretch.", cues: ["Kneel on a padded surface with one foot forward, using support as needed.", "Keep your torso tall and gently shift your weight forward.", "Pause where you feel a mild stretch at the front of the hip.", "Breathe normally, then change sides."], avoid: "Do not push the hips far forward or continue if your knee is uncomfortable.", easier: "Stand in a short split stance and shift forward slightly." },
  { name: "Hamstring stretch", icon: "🧘", level: "All levels · Mobility", intro: "A comfortable hamstring stretch can be done seated or standing with support.", cues: ["Sit near the front of a stable chair or stand with one heel forward.", "Keep your back long and soften the supporting knee.", "Tip forward slightly from your hips until the stretch is mild.", "Breathe normally, then switch sides."], avoid: "Do not bounce, round forcefully, or pull on your toes.", easier: "Bend your knee more and reduce the forward lean." },
  { name: "Treadmill walk", icon: "🚶", level: "Beginner · Cardio", intro: "A treadmill walk lets you practise steady movement at a pace you can control.", cues: ["Start with the treadmill stopped and learn the controls.", "Clip on the safety key and begin at a slow pace.", "Walk with a comfortable stride while looking ahead.", "Slow down before stopping and step off only when the belt stops."], avoid: "Do not jump onto or off a moving belt or hold a pace that feels unsafe.", easier: "Use a slower speed and keep the incline at zero." },
  { name: "Stationary bike", icon: "🚲", level: "Beginner · Cardio", intro: "A stationary bike offers seated cardio with resistance and pace you can adjust.", cues: ["Adjust the seat so your knee stays slightly bent at the bottom of the pedal stroke.", "Start pedalling slowly with light resistance.", "Keep your shoulders relaxed and hands resting comfortably.", "Ease your pace before finishing."], avoid: "Do not use a seat height or resistance that causes discomfort.", easier: "Keep the resistance low and pedal gently for a short time." },
  { name: "Elliptical trainer", icon: "⏱️", level: "Beginner · Cardio", intro: "An elliptical trainer combines a smooth stepping motion with adjustable resistance.", cues: ["Step onto the machine while holding the fixed handles.", "Start moving slowly before using the moving handles.", "Keep a relaxed posture and an even, comfortable stride.", "Slow down before stepping off."], avoid: "Do not step off while the pedals are moving quickly.", easier: "Use the fixed handles and a low resistance setting." },
  { name: "Low-impact jumping jack", icon: "⭐", level: "Beginner · Cardio", intro: "A step-out version of a jumping jack adds gentle rhythmic movement without a jump.", cues: ["Stand tall with feet together and arms by your sides.", "Step one foot out while raising your arms only as high as comfortable.", "Return to the middle and repeat on the other side.", "Keep the rhythm easy and controlled."], avoid: "Do not rush or add a jump if it feels uncomfortable.", easier: "Move only your feet or only your arms." },
  { name: "Mountain climber", icon: "⛰️", level: "Intermediate · Cardio", intro: "Mountain climbers can be practised slowly from an elevated surface for a controlled cardio option.", cues: ["Place hands on a stable bench or counter.", "Step back into a comfortable incline position.", "Bring one knee forward a little, then return it.", "Alternate sides at a controlled pace."], avoid: "Do not use an unstable surface or let your hips bounce sharply.", easier: "Stand closer to the support and slow the movement." },
  { name: "Chair sit-to-stand", icon: "🪑", level: "Beginner · Legs", intro: "Practise standing up and sitting down from a stable chair to build confidence with the squat pattern.", cues: ["Place a sturdy chair against a wall and sit near its front edge.", "Set your feet comfortably under your knees.", "Lean forward slightly and press through your feet to stand.", "Reach your hips back and sit down slowly."], avoid: "Do not use a chair that can slide or push through pain.", easier: "Use your hands on the chair arms or practise a smaller lift." },
  { name: "Side steps and step-touch", icon: "👟", level: "Beginner · Cardio", intro: "These simple side-to-side steps add gentle rhythm and movement without needing equipment.", cues: ["Stand tall with feet comfortably apart.", "Step to one side and bring the other foot in to touch.", "Repeat in the other direction with a soft knee bend.", "Keep the steps small and let your arms move naturally."], avoid: "Do not cross your feet or rush if balance feels uncertain.", easier: "Hold a stable support and step only a short distance." },
  { name: "Shoulder rolls and hip circles", icon: "🔄", level: "All levels · Mobility", intro: "These gentle warm-up movements loosen your shoulders and hips before a workout.", cues: ["Stand or sit in a comfortable position.", "Roll your shoulders slowly up, back, and down.", "Place your hands on your hips and make small circles.", "Reverse direction and keep breathing normally."], avoid: "Do not force large circles or continue through pain.", easier: "Make smaller circles or do only one movement at a time." },
  { name: "Split squat", icon: "🦵", level: "Intermediate · Legs", intro: "A split squat practises a stable up-and-down movement with your feet staying in place.", cues: ["Stand in a comfortable staggered stance near a support.", "Keep both feet planted and your torso steady.", "Bend your knees a little, lowering only as far as comfortable.", "Press through both feet to rise and repeat before switching sides."], avoid: "Do not force depth or let your balance become shaky.", easier: "Hold a chair and use a very small range of motion." },
  { name: "Floor push-up", icon: "💪", level: "Intermediate · Upper body", intro: "A floor push-up is a bodyweight pushing movement that can be scaled to your current strength.", cues: ["Place hands slightly wider than shoulder-width.", "Set your body in a steady line, or begin from your knees.", "Bend your elbows and lower only through a controlled range.", "Press the floor away smoothly without locking your elbows."], avoid: "Do not let your lower back sag or continue through shoulder or wrist pain.", easier: "Use a wall, counter, or bench for an incline push-up." },
  { name: "Fast-feet drill", icon: "⚡", level: "Intermediate · Cardio", intro: "Fast feet are short, quick steps in place; keep the pace controlled and low impact.", cues: ["Stand near a stable support with feet hip-width apart.", "Make quick, light steps in place for a short interval.", "Keep your steps low and your torso relaxed.", "Slow down to recover before repeating."], avoid: "Do not jump or push the speed beyond what you can control.", easier: "Use a brisk march with slower, larger steps." },
  { name: "Jump rope", icon: "➰", level: "Intermediate · Cardio", intro: "Jump rope is a rhythmic cardio movement; practise the timing gently before increasing pace.", cues: ["Choose a clear, non-slip space and a correctly sized rope.", "Hold the handles loosely and keep elbows near your sides.", "Turn the rope with small wrist movements.", "Use small, soft hops only if comfortable, then pause to recover."], avoid: "Do not practise on a slippery surface or jump through discomfort.", easier: "Step over the rope one foot at a time or practise rope turns without jumping." },
  { name: "Squat pulse", icon: "⬇️", level: "Intermediate · Legs", intro: "A squat pulse is a small controlled movement near a comfortable squat position.", cues: ["Stand with feet at a comfortable width near a support if needed.", "Sit your hips back into a shallow squat.", "Move up and down only a few inches with control.", "Stand fully to rest whenever you need."], avoid: "Do not stay low if your knees or back feel uncomfortable.", easier: "Use a chair squat with no pulses." },
  { name: "Chest press machine", icon: "🏋️", level: "Beginner · Upper body", intro: "The chest press machine guides a seated pushing movement with adjustable resistance.", cues: ["Ask gym staff to adjust the seat and show you the machine controls.", "Set the handles near mid-chest and choose a light setting.", "Press forward smoothly without locking your elbows.", "Return the handles slowly and keep your back supported."], avoid: "Do not use a weight you cannot control or force your shoulders backward.", easier: "Use the lightest setting or practise a wall push-up." },
  { name: "Sled push", icon: "🛷", level: "Professional · Conditioning", intro: "A sled push is a gym conditioning drill that moves a weighted sled across a clear lane.", cues: ["Ask gym staff to show you the sled and choose a light load.", "Hold the handles and take a stable, comfortable stance.", "Lean forward slightly and take steady, short steps.", "Slow down and stop with plenty of space at the end of the lane."], avoid: "Do not overload the sled or use a crowded or slippery lane.", easier: "Use an empty sled or choose a gentle bike finisher instead." },
  { name: "Barbell deadlift", icon: "🏋️", level: "Professional · Full body", intro: "A barbell deadlift is a loaded hip hinge; learn the setup with light weight and qualified in-person coaching.", cues: ["Ask a qualified coach to check your stance and bar setup.", "Keep the bar close and brace gently before lifting.", "Push through your feet and stand tall without leaning back.", "Lower the bar with control, keeping it close to your legs."], avoid: "Do not attempt a heavy lift or continue if your form or comfort changes.", easier: "Practise an unloaded hip hinge or use a light dumbbell Romanian deadlift." }
];

const EXERCISE_IMAGE_COMMIT = "f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5";
const EXERCISE_IMAGE_BASE_URL = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${EXERCISE_IMAGE_COMMIT}/exercises`;
const EXERCISE_FALLBACK_IMAGE = "exercise-unavailable.svg";

const EXERCISE_IMAGE_NAMES = Object.freeze({
  Bodyweight_Squat: "Bodyweight Squat",
  "Incline_Push-Up": "Incline Push-Up",
  "One-Arm_Dumbbell_Row": "One-Arm Dumbbell Row",
  Standing_Lateral_Stretch: "Standing Lateral Stretch",
  Dumbbell_Rear_Lunge: "Dumbbell Rear Lunge",
  Standing_Calf_Raises: "Standing Calf Raises",
  Dumbbell_Step_Ups: "Dumbbell Step Ups",
  Dumbbell_Bench_Press: "Dumbbell Bench Press",
  Seated_Cable_Shoulder_Press: "Seated Cable Shoulder Press",
  "Wide-Grip_Lat_Pulldown": "Wide-Grip Lat Pulldown",
  Seated_Cable_Rows: "Seated Cable Rows",
  Leg_Press: "Leg Press",
  Goblet_Squat: "Goblet Squat",
  Romanian_Deadlift: "Romanian Deadlift",
  Dead_Bug: "Dead Bug",
  Plank: "Plank",
  Side_Bridge: "Side Bridge",
  Kneeling_Hip_Flexor: "Kneeling Hip Flexor",
  Hamstring_Stretch: "Hamstring Stretch",
  Walking_Treadmill: "Walking, Treadmill",
  Bicycling_Stationary: "Bicycling, Stationary",
  Elliptical_Trainer: "Elliptical Trainer",
  Mountain_Climbers: "Mountain Climbers",
  Shoulder_Circles: "Shoulder Circles",
  Standing_Hip_Circles: "Standing Hip Circles",
  Split_Squat_with_Dumbbells: "Split Squat with Dumbbells",
  Rope_Jumping: "Rope Jumping",
  Machine_Bench_Press: "Machine Bench Press",
  Sled_Push: "Sled Push",
  Barbell_Deadlift: "Barbell Deadlift",
  Cat_Stretch: "Cat Stretch"
});

const TUTORIAL_IMAGE_MATCHES = Object.freeze({
  "Bodyweight squat": ["Bodyweight_Squat"],
  "Single-arm dumbbell row": ["One-Arm_Dumbbell_Row"],
  "Standing side stretch": ["Standing_Lateral_Stretch"],
  "Reverse lunge": ["Dumbbell_Rear_Lunge"],
  "Standing calf raise": ["Standing_Calf_Raises"],
  "Low step-up": ["Dumbbell_Step_Ups"],
  "Incline push-up": ["Incline_Push-Up"],
  "Dumbbell chest press": ["Dumbbell_Bench_Press"],
  "Seated shoulder press": ["Seated_Cable_Shoulder_Press"],
  "Lat pulldown": ["Wide-Grip_Lat_Pulldown"],
  "Seated cable row": ["Seated_Cable_Rows"],
  "Leg press": ["Leg_Press"],
  "Goblet squat": ["Goblet_Squat"],
  "Dumbbell Romanian deadlift": ["Romanian_Deadlift"],
  "Dead bug": ["Dead_Bug"],
  "Forearm plank": ["Plank"],
  "Side plank": ["Side_Bridge"],
  "Half-kneeling hip stretch": ["Kneeling_Hip_Flexor"],
  "Hamstring stretch": ["Hamstring_Stretch"],
  "Treadmill walk": ["Walking_Treadmill"],
  "Stationary bike": ["Bicycling_Stationary"],
  "Elliptical trainer": ["Elliptical_Trainer"],
  "Mountain climber": ["Mountain_Climbers"],
  "Shoulder rolls and hip circles": ["Shoulder_Circles", "Standing_Hip_Circles"],
  "Split squat": ["Split_Squat_with_Dumbbells"],
  "Jump rope": ["Rope_Jumping"],
  "Chest press machine": ["Machine_Bench_Press"],
  "Sled push": ["Sled_Push"],
  "Barbell deadlift": ["Barbell_Deadlift"]
});

const WORKOUT_IMAGE_FILES = Object.freeze({
  "home-foundation": "Full-body foundation .png",
  "home-equipment-balanced": "Full-body foundation .png",
  "home-dumbbell-strength": "Beginner dumbbell strength.jpg",
  "home-intermediate-dumbbell-strength": "Intermediate dumbbell strength.jpg",
  "home-professional-kettlebell-strength": "Professional kettlebell strength.jpg",
  "home-beginner-strength": "Home Strength basics 2.png",
  "home-cardio": "Feel-good cardio 2.png",
  "home-mobility": "Stretch and reset– 31 Oct 2026, 10.03 am.png",
  "home-intermediate-balanced": "Balanced body circuit 2.png",
  "home-intermediate-strength": "Strength rhythm 2.png",
  "home-intermediate-cardio": "Power step circuit .png",
  "home-professional-balanced": "Total-body performance flow.png",
  "home-professional-strength": "Strength endurance block.png",
  "home-professional-cardio": "Threshold cardio flow 2.png",
  "gym-strength": "Gym strength starter.png",
  "gym-equipment-balanced": "Full-body basics.png",
  "gym-full": "Full-body basics.png",
  "gym-cardio": "Easy cardio session.png",
  "gym-mobility": "Gym mobility reset.png",
  "gym-intermediate-balanced": "Balanced gym circuit .png",
  "gym-intermediate-strength": "Gym strength builder .png",
  "gym-professional-strength": "Heavy compound focus .png",
  "gym-professional-bike-intervals": "Professional bike endurance intervals.jpg",
  "gym-professional-balanced": "Performance full-body session.png",
  "gym-professional-cardio": "Performance interval circuit .png",
  "gym-intermediate-cardio": "Intervals of power.png"
});

function getWorkoutImagePath(workoutId) {
  const fileName = WORKOUT_IMAGE_FILES[workoutId];
  return fileName ? `images.png/optimized/${encodeURIComponent(fileName.replace(/\.png$/i, ".webp"))}` : null;
}

function getExerciseImageUrl(imageId, frame = 0) {
  if (!EXERCISE_IMAGE_NAMES[imageId] || !Number.isInteger(frame) || frame < 0 || frame > 1) return null;
  return `${EXERCISE_IMAGE_BASE_URL}/${encodeURIComponent(imageId)}/${frame}.jpg`;
}

function getExerciseImagePath(imageId, frame = 0) {
  if (!getExerciseImageUrl(imageId, frame)) return null;
  return `images.png/optimized/exercises/${encodeURIComponent(`${imageId}_${frame}.webp`)}`;
}

function getTutorialImageFrames(tutorialName) {
  const imageIds = TUTORIAL_IMAGE_MATCHES[tutorialName] || [];
  const frames = imageIds.length > 1 ? [0] : [0, 1];
  return imageIds.flatMap((id) => frames.map((frame) => ({
    id,
    name: EXERCISE_IMAGE_NAMES[id],
    frame,
    url: getExerciseImagePath(id, frame),
    fallbackUrl: getExerciseImageUrl(id, frame)
  })));
}

function getStats(logs = appData.logs, asOf = new Date(), archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity, asOf);
  const week = getLocalWeekRange(asOf);
  const weekLogs = safeLogs.filter((log) => log.date >= week.start && log.date < week.end);
  return {
    week: weekLogs.length,
    total: safeLogs.length,
    minutes: safeLogs.reduce((sum, log) => sum + Number(log.duration), 0),
    weekMinutes: weekLogs.reduce((sum, log) => sum + Number(log.duration), 0)
  };
}

function calculateStreak(logs = appData.logs, asOf = new Date(), archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity, asOf);
  if (!safeLogs.length) return 0;

  const todayKey = getLocalDateKey(asOf);
  const dates = [...new Set(safeLogs.map((log) => log.date))]
    .filter((date) => date <= todayKey)
    .sort()
    .reverse();
  if (!dates.length || getCalendarDayDifference(todayKey, dates[0]) > 1) return 0;

  let streak = 1;
  for (let index = 1; index < dates.length; index += 1) {
    if (getCalendarDayDifference(dates[index - 1], dates[index]) !== 1) break;
    streak += 1;
  }
  return streak;
}

function formatDate(d) {
  const date = parseLocalDateKey(d);
  if (!date) return "Date unavailable";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function updateLogById(logs = [], id, updates = {}) {
  const safeLogs = normalizeWorkoutLogs(logs);
  const index = safeLogs.findIndex((log) => Number(log.id) === Number(id));
  if (index === -1) return safeLogs;

  safeLogs[index] = normalizeWorkoutLog({ ...safeLogs[index], ...updates }, index);
  return safeLogs;
}

function deleteLogById(logs = [], id) {
  if (!Array.isArray(logs)) return [];
  return logs.filter((log) => Number(log.id) !== Number(id));
}

function archiveWorkoutActivity(logs = [], archivedActivity = []) {
  const archive = Array.isArray(archivedActivity) ? archivedActivity.slice() : [];
  const identities = new Set(archive
    .map((entry) => entry?.identity)
    .filter((identity) => typeof identity === "string" && identity));
  const scheduledSessionIds = new Set(archive
    .map((entry) => entry?.scheduledSessionId)
    .filter((sessionId) => typeof sessionId === "string" && sessionId));

  getCanonicalWorkoutLogs(logs).forEach((log, index) => {
    const identity = getWorkoutActivityIdentity(log, index);
    const scheduledSessionId = typeof log.scheduledSessionId === "string" && log.scheduledSessionId
      ? log.scheduledSessionId
      : null;
    if (identities.has(identity) || (scheduledSessionId && scheduledSessionIds.has(scheduledSessionId))) return;
    identities.add(identity);
    if (scheduledSessionId) scheduledSessionIds.add(scheduledSessionId);
    archive.push({
      identity,
      logId: Number(log.id),
      date: String(log.date),
      duration: Number(log.duration),
      workoutId: typeof log.workoutId === "string" ? log.workoutId : null,
      scheduledSessionId,
      planLevel: String(log.planLevel || log.level || "").trim()
    });
  });
  return archive;
}

function clearWorkoutHistoryState(state, persist) {
  const previousLogs = state.logs;
  const previousTrainingPlan = state.trainingPlan;
  const hadArchivedActivity = Object.prototype.hasOwnProperty.call(state, "archivedActivity");
  const previousArchivedActivity = state.archivedActivity;
  const deletedLogIds = new Set((Array.isArray(previousLogs) ? previousLogs : [])
    .map((log) => Number(log?.id))
    .filter((id) => Number.isSafeInteger(id) && id > 0));

  state.archivedActivity = archiveWorkoutActivity(previousLogs, previousArchivedActivity);
  state.logs = [];
  if (previousTrainingPlan && typeof previousTrainingPlan === "object"
    && !Array.isArray(previousTrainingPlan) && Array.isArray(previousTrainingPlan.sessions)) {
    state.trainingPlan = {
      ...previousTrainingPlan,
      sessions: previousTrainingPlan.sessions.map((session) => {
        return session?.status === "completed" && deletedLogIds.has(Number(session.completedLogId))
          ? { ...session, completedLogId: null }
          : session;
      })
    };
  }

  if (typeof persist !== "function" || persist() !== true) {
    state.logs = previousLogs;
    state.trainingPlan = previousTrainingPlan;
    if (hadArchivedActivity) state.archivedActivity = previousArchivedActivity;
    else delete state.archivedActivity;
    return { success: false, error: "storage-failed" };
  }
  return { success: true };
}

function validateImportedGymBuddyBackup(input) {
  let backup = input;
  if (typeof input === "string") {
    const parsed = safeStorage.parseJson(input);
    if (!parsed.ok) return { ok: false, error: "The selected file is not valid JSON.", backup: null };
    backup = parsed.value;
  }
  if (!backup || typeof backup !== "object" || Array.isArray(backup)
    || backup.format !== "gym-buddy-complete-backup"
    || !backup.data || typeof backup.data !== "object" || Array.isArray(backup.data)
    || !Array.isArray(backup.data.logs)
    || (backup.data.trainingPlan !== undefined
      && backup.data.trainingPlan !== null
      && (typeof backup.data.trainingPlan !== "object" || Array.isArray(backup.data.trainingPlan)))) {
    return { ok: false, error: "This is not a valid Gym Buddy backup.", backup: null };
  }
  if (backup.manifest && (typeof backup.manifest !== "object" || Array.isArray(backup.manifest))) {
    return { ok: false, error: "The backup manifest is invalid.", backup: null };
  }
  const sourceVersion = Number.isInteger(backup.data.schemaVersion)
    ? backup.data.schemaVersion
    : 0;
  if (sourceVersion > MAIN_SCHEMA_VERSION) {
    return { ok: false, error: "This backup uses a newer Gym Buddy data version.", backup: null };
  }
  const migrated = migrateAppData(backup.data);
  if (!migrated) return { ok: false, error: "The backup data could not be migrated.", backup: null };

  let completionDraft = null;
  if (backup.completionDraft !== undefined && backup.completionDraft !== null) {
    completionDraft = normalizeCompletionFormDraft(backup.completionDraft);
    if (!completionDraft) {
      return { ok: false, error: "The backup completion draft is malformed.", backup: null };
    }
  }
  return {
    ok: true,
    error: null,
    backup,
    migrated,
    completionDraft,
    preview: {
      workoutCount: migrated.logs.length,
      workoutLogCount: migrated.logs.length,
      draftCount: completionDraft ? 1 : 0
    }
  };
}

function applyImportedGymBuddyBackup(input, storage = typeof localStorage === "undefined" ? null : localStorage) {
  const validation = validateImportedGymBuddyBackup(input);
  if (!validation.ok) return { success: false, error: validation.error };

  const current = safeStorage.get(STORE_KEY, storage);
  if (!current.ok) return { success: false, error: "Storage is unavailable." };

  const importBackupKey = `formFlowGymBuddy_v1_importBackup_${Date.now()}`;
  if (current.value !== null) {
    const backupResult = safeStorage.set(importBackupKey, current.value, storage);
    if (!backupResult.ok) return { success: false, error: "The current data could not be backed up." };
  }

  const mainResult = safeStorage.set(STORE_KEY, JSON.stringify(validation.migrated), storage);
  if (!mainResult.ok) return { success: false, error: "The backup could not replace the current data." };

  let draftResult = { ok: true, error: null };
  if (validation.completionDraft) {
    const writeResult = writeCompletionFormDraft(storage, validation.completionDraft);
    draftResult = { ok: writeResult.success, error: writeResult.error };
  } else {
    draftResult = safeStorage.remove(COMPLETION_DRAFT_KEY, storage);
  }
  if (!draftResult.ok) {
    if (current.value !== null) safeStorage.set(STORE_KEY, current.value, storage);
    else safeStorage.remove(STORE_KEY, storage);
    return { success: false, error: "The imported completion draft could not be saved." };
  }
  return { success: true, preview: validation.preview, backupKey: current.value !== null ? importBackupKey : null };
}

function buildCompleteDataExport(data, exportedAt = new Date().toISOString(), completionDraft = null) {
  const { dailyPlan: _dailyPlan, ...persistedData } = data;
  Object.keys(persistedData).forEach((key) => {
    if (/credential|password|secret|token|api.?key|private.?key|auth/i.test(key)) delete persistedData[key];
  });
  const validDraft = normalizeCompletionFormDraft(completionDraft);
  return {
    manifest: {
      app: "Gym Buddy",
      appVersion: "1.0.0",
      schemaVersion: MAIN_SCHEMA_VERSION,
      exportDate: exportedAt
    },
    format: "gym-buddy-complete-backup",
    version: 1,
    exportedAt,
    completionDraft: validDraft,
    data: persistedData
  };
}

function buildDailyPlan(mode = "home", focus = "balanced", options = {}) {
  const normalizedMode = normalizeMode(mode);
  const preferredFocus = normalizePlanGoal(focus);
  const goal = normalizePlanGoal(options.goal ?? preferredFocus);
  const effectiveFocus = preferredFocus === "balanced" ? goal : preferredFocus;

  const focusMap = {
    home: {
      balanced: ["home-foundation", "home-mobility"],
      cardio: ["home-cardio", "home-mobility"],
      strength: ["home-foundation", "home-cardio"],
      mobility: ["home-mobility", "home-foundation"]
    },
    gym: {
      balanced: ["gym-full", "gym-cardio"],
      cardio: ["gym-cardio", "gym-strength"],
      strength: ["gym-strength", "gym-full"],
      mobility: ["gym-full", "gym-cardio"]
    }
  };

  const picks = focusMap[normalizedMode]?.[effectiveFocus] || focusMap[normalizedMode].balanced;
  const workout = picks.map((id) => workouts.find((candidate) => candidate.id === id)).find(Boolean) || null;

  return {
    location: normalizedMode,
    focus: effectiveFocus,
    goal,
    workoutId: workout?.id || null,
    title: workout?.title || "No suitable workout available",
    description: workout?.description || `No ${normalizedMode} workout is currently available for this focus.`,
    duration: workout ? Number(workout.duration) : 0,
    summary: workout
      ? `${effectiveFocus[0].toUpperCase()}${effectiveFocus.slice(1)} focus for ${normalizedMode === "home" ? "at home" : "at the gym"}`
      : `No ${normalizedMode} workout is currently available for this focus.`,
    steps: workout ? [...workout.moves] : []
  };
}

function summarizeWorkoutHistory(pattern) {
  if (!pattern || pattern.dominant === "none") return "";
  return pattern.patternSummary;
}

const EXERCISE_FOCUS_KEYWORDS = {
  strength: [
    "squat", "squats", "push up", "push ups", "bench press", "bench presses",
    "deadlift", "deadlifts", "lunge", "lunges", "pull up", "pull ups",
    "row", "rows", "bicep curl", "bicep curls", "biceps curl", "biceps curls",
    "shoulder press", "shoulder presses"
  ],
  cardio: [
    "run", "running", "jog", "jogging", "cycle", "cycling", "jump rope",
    "skip", "skipping", "swim", "swimming", "walk", "walking"
  ],
  mobility: ["stretch", "stretches", "stretching", "mobility", "flexibility", "yoga"]
};

function classifyWorkoutExerciseFocus(exerciseName) {
  const normalized = String(exerciseName || "").trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");
  if (!normalized) return [];

  const words = normalized.split(" ");
  return Object.entries(EXERCISE_FOCUS_KEYWORDS)
    .filter(([, keywords]) => keywords.some((keyword) => {
      const keywordWords = keyword.split(" ");
      return words.some((_, startIndex) => keywordWords.every((word, offset) =>
        words[startIndex + offset] === word
      ));
    }))
    .map(([category]) => category);
}

function getWorkoutFocusSummary(logs = []) {
  const categoryCounts = { strength: 0, cardio: 0, mobility: 0 };
  let classifiableSessionCount = 0;
  (Array.isArray(logs) ? logs : []).forEach((log) => {
    if (log?.archived) return;
    const categories = new Set(getWorkoutLogExercises(log)
      .flatMap((exercise) => classifyWorkoutExerciseFocus(exercise.name)));
    if (!categories.size) return;
    classifiableSessionCount += 1;
    categories.forEach((category) => {
      categoryCounts[category] += 1;
    });
  });

  const rankedCategories = Object.entries(categoryCounts)
    .sort((left, right) => right[1] - left[1]);
  if (!classifiableSessionCount) {
    return { status: "unknown", categoryCounts, classifiableSessionCount, rankedCategories };
  }

  const [leadingCategory, leadingCount] = rankedCategories[0];
  const [nextCategory, nextCount] = rankedCategories[1];
  const hasClearLead = classifiableSessionCount === 1
    ? leadingCount > nextCount
    : leadingCount - nextCount >= 2;
  return {
    status: hasClearLead ? "lead" : "mixed",
    category: leadingCategory,
    categoryCounts,
    classifiableSessionCount,
    rankedCategories
  };
}

function buildRecentFocusInsight(logs, asOf) {
  const todayKey = getLocalDateKey(asOf);
  const windowStart = new Date(asOf);
  windowStart.setHours(0, 0, 0, 0);
  windowStart.setDate(windowStart.getDate() - 27);
  const startKey = getLocalDateKey(windowStart);
  const recentLogs = logs.filter((log) => log.date >= startKey && log.date <= todayKey);

  if (!recentLogs.length) {
    return {
      label: "Recent focus",
      value: "No recent activity",
      detail: "No eligible workout activity was recorded in the last 28 days."
    };
  }

  const focusSummary = getWorkoutFocusSummary(recentLogs);
  if (focusSummary.status === "unknown") {
    const includesArchivedActivity = recentLogs.some((log) => log.archived);
    return {
      label: "Recent focus",
      value: "Not enough detail",
      detail: includesArchivedActivity
        ? "Recent activity includes workouts whose exercise details are unavailable. Record exercise names to see a focus."
        : "Record exercise names in recent workouts to see a focus."
    };
  }

  const { rankedCategories, classifiableSessionCount } = focusSummary;
  const [leadingCategory, leadingCount] = rankedCategories[0];

  if (focusSummary.status === "lead") {
    const categoryLabel = leadingCategory.charAt(0).toUpperCase() + leadingCategory.slice(1);
    return {
      label: "Recent focus",
      value: `${categoryLabel} focus`,
      detail: classifiableSessionCount === 1
        ? `One recent workout included ${leadingCategory} exercises. More sessions will help show whether this is a pattern.`
        : `Recent exercise details show ${leadingCategory} exercises in ${leadingCount} sessions, ahead of other categories.`
    };
  }

  const breakdown = rankedCategories.filter(([, count]) => count > 0)
    .map(([category, count]) => {
      const label = category.charAt(0).toUpperCase() + category.slice(1);
      return `${label}: ${count} ${count === 1 ? "session" : "sessions"}`;
    }).join(", ");
  return {
    label: "Recent focus",
    value: "Mixed focus",
    detail: classifiableSessionCount === 1
      ? `One recent workout included exercises across multiple categories (${breakdown}). More sessions will help show a pattern.`
      : `Recent exercise details are close across categories (${breakdown}), so there is no clear lead.`
  };
}

function buildProgressInsights(logs = [], asOf = new Date(), archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity, asOf).map((log) => ({
    ...log,
    name: String(log.name || log.title || "Workout").trim() || "Workout",
    duration: Number(log.duration) || 0,
    location: log.archived ? "" : normalizeLocation(log.location),
    date: String(log.date || "")
  }));
  const recentFocus = buildRecentFocusInsight(safeLogs, asOf);

  if (safeLogs.some((log) => log.archived)) {
    const stats = getStats(safeLogs, asOf, []);
    const streak = calculateStreak(safeLogs, asOf, []);
    const calendar = buildHabitCalendar(safeLogs, asOf, []);
    return [
      { label: "Workout activity", value: `${stats.total} sessions`, detail: "Includes archived activity; detailed workout logs were cleared." },
      { label: "Total duration", value: `${stats.minutes} min`, detail: "Duration totals are preserved from the original workout records." },
      { label: "Activity this week", value: `${stats.week} / 3 sessions`, detail: "Counts current and archived workout activity." },
      { label: "Activity rhythm", value: `${streak} day${streak === 1 ? "" : "s"} · ${calendar.activeDays} active days this month`, detail: "Dates and streaks are based on retained activity records." },
      recentFocus
    ];
  }

  if (!safeLogs.length) {
    return [
      { label: "First workout", value: "0 sessions", detail: "Log your first session to unlock personal progress insights." },
      { label: "Your base", value: "Start small", detail: "A short, regular session is enough to build momentum." },
      { label: "Focus", value: "Gentle consistency", detail: "Aim for regular movement instead of perfection." },
      recentFocus
    ];
  }

  const byLocation = safeLogs.reduce((acc, log) => {
    acc[log.location] = (acc[log.location] || 0) + 1;
    return acc;
  }, {});

  const sortedLocations = Object.entries(byLocation).sort((a, b) => b[1] - a[1]);
  const preferredLocation = sortedLocations[0] ? sortedLocations[0][0] : "home";

  const weekly = getStats(safeLogs, asOf).week;
  const averageMinutes = Math.round(safeLogs.reduce((sum, log) => sum + log.duration, 0) / safeLogs.length);
  const streak = calculateStreak(safeLogs, asOf);

  return [
    {
      label: "Your usual place",
      value: locationLabel(preferredLocation),
      detail: `${byLocation[preferredLocation]} sessions have happened ${preferredLocation === "gym" ? "at the gym" : "at home"}.`
    },
    recentFocus,
    {
      label: "This week",
      value: `${weekly} / 3 sessions`,
      detail: weekly >= 3 ? "You’ve reached your gentle weekly goal." : `${Math.max(3 - weekly, 0)} more session${Math.max(3 - weekly, 0) === 1 ? "" : "s"} to meet your goal.`
    },
    {
      label: "Average session",
      value: `${averageMinutes} min`,
      detail: `Across ${safeLogs.length} logged workout${safeLogs.length === 1 ? "" : "s"}, your usual session lasts about ${averageMinutes} minutes.`
    },
    {
      label: "Streak",
      value: `${streak} day${streak === 1 ? "" : "s"}`,
      detail: streak > 0 ? "You’ve kept a steady rhythm recently." : "A rest day is still part of a healthy routine."
    }
  ].slice(0, 4);
}

function buildMilestoneStatus(logs = [], asOf = new Date(), archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity, asOf).map((log) => ({
    ...log,
    name: String(log.name || log.title || "Workout").trim() || "Workout",
    duration: Number(log.duration) || 0,
    location: normalizeLocation(log.location),
    date: String(log.date || "")
  }));

  const milestones = [
    { label: "Starter", target: 3 },
    { label: "Steady", target: 8 },
    { label: "Momentum", target: 15 },
    { label: "Strong routine", target: 25 }
  ];

  const totalSessions = safeLogs.length;
  const currentMilestone = milestones.filter((item) => totalSessions >= item.target).pop() || { label: "Starter", target: 3 };
  const nextMilestone = milestones.find((item) => totalSessions < item.target) || {
    label: currentMilestone.label,
    target: totalSessions || 3
  };

  const nextTarget = nextMilestone.target || Math.max(totalSessions + 1, 3);
  const progress = totalSessions >= nextTarget ? 100 : Math.min(100, Math.max(0, (totalSessions / nextTarget) * 100));
  const remaining = Math.max(nextTarget - totalSessions, 0);

  return {
    label: currentMilestone.label,
    nextTarget: `${nextTarget} sessions`,
    progress,
    detail: remaining > 0
      ? `${remaining} more session${remaining === 1 ? "" : "s"} to reach ${nextMilestone.label.toLowerCase()} status.`
      : `${currentMilestone.label} milestone unlocked. Keep the habit going and celebrate the consistency.`,
    totalSessions,
    totalMinutes: safeLogs.reduce((sum, log) => sum + log.duration, 0)
  };
}

function buildAchievementStatus(logs = [], asOf = new Date(), archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity, asOf).map((log) => ({
    ...log,
    name: String(log.name || log.title || "Workout").trim() || "Workout",
    duration: Number(log.duration) || 0,
    location: normalizeLocation(log.location),
    date: String(log.date || "")
  }));

  const totalSessions = safeLogs.length;
  const totalMinutes = safeLogs.reduce((sum, log) => sum + log.duration, 0);
  const longestSession = safeLogs.reduce((max, log) => Math.max(max, log.duration), 0);
  const weekStats = getStats(safeLogs, asOf, []);
  const weekScore = weekStats.week;
  const weeklyMinutes = weekStats.weekMinutes;
  const streakCount = calculateStreak(safeLogs, asOf, []);

  return [
    {
      id: "first-session",
      icon: "✦",
      title: "First session",
      description: safeLogs.some((log) => log.archived)
        ? "A workout is included in your preserved activity history."
        : "Log your first workout.",
      target: 1,
      progress: Math.min(totalSessions, 1),
      unlocked: totalSessions >= 1,
      value: totalSessions
    },
    {
      id: "steady-rhythm",
      icon: "✓",
      title: "Steady rhythm",
      description: "Complete 3 sessions in a week.",
      target: 3,
      progress: Math.min(weekScore, 3),
      unlocked: weekScore >= 3,
      value: weekScore
    },
    {
      id: "habit-builder",
      icon: "◎",
      title: "Habit builder",
      description: "Hold a 3-day streak.",
      target: 3,
      progress: Math.min(streakCount, 3),
      unlocked: streakCount >= 3,
      value: streakCount
    },
    {
      id: "long-session",
      icon: "↗",
      title: "Long session",
      description: "Reach a 30-minute workout.",
      target: 30,
      progress: Math.min(longestSession, 30),
      unlocked: longestSession >= 30,
      value: longestSession
    },
    {
      id: "weekly-commitment",
      icon: "▣",
      title: "Weekly commitment",
      description: "Move for 90 minutes total this week.",
      target: 90,
      progress: Math.min(weeklyMinutes, 90),
      unlocked: weeklyMinutes >= 90,
      value: weeklyMinutes
    }
  ];
}

function buildWeeklySummary(logs = [], asOf = new Date(), archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity, asOf).map((log) => ({
    ...log,
    name: String(log.name || log.title || "Workout").trim() || "Workout",
    duration: Number(log.duration) || 0,
    location: log.archived ? "" : normalizeLocation(log.location),
    date: String(log.date || "")
  }));

  if (!safeLogs.length) {
    return {
      sessions: 0,
      minutes: 0,
      avgSession: 0,
      focus: "No activity",
      headline: "Your week is still open — start with one short session.",
      note: "A small step today sets the tone for the rest of the week.",
      streak: 0,
      target: 3
    };
  }

  const weekStats = getStats(safeLogs, asOf, []);
  const week = getLocalWeekRange(asOf);
  const weekLogs = safeLogs.filter((log) => log.date >= week.start && log.date < week.end);
  const focusSummary = getWorkoutFocusSummary(weekLogs);
  const focusLabel = focusSummary.status === "lead"
    ? `${focusSummary.category.charAt(0).toUpperCase()}${focusSummary.category.slice(1)} focus`
    : focusSummary.status === "mixed"
      ? "Mixed focus"
      : weekLogs.length ? "Not enough detail" : "No activity";
  const sessions = weekStats.week;
  const minutes = weekStats.weekMinutes;
  const avgSession = Math.round(minutes / Math.max(sessions, 1));
  const streak = calculateStreak(safeLogs, asOf, []);
  const target = 3;

  const headline = sessions >= target
    ? `Momentum is strong this week — ${sessions} sessions logged.`
    : `This week is building — ${sessions} of ${target} sessions completed.`;

  const note = sessions === 0
    ? "No workout sessions have been recorded this week yet. Start with one short session when you’re ready."
    : sessions >= target
      ? `You’ve kept a steady rhythm and are ready for a short recovery or stretch session if you need to reset.`
      : `Your average session is ${avgSession} minutes. Keep it simple and consistent to build a stronger habit.`;
  const activityNote = safeLogs.some((log) => log.archived)
    ? `${note} Archived activity totals are included; detailed workout logs were cleared.`
    : note;

  return {
    sessions,
    minutes,
    avgSession,
    focus: focusLabel,
    headline,
    note: activityNote,
    streak,
    target
  };
}

function buildRecoveryStatus(logs = [], asOf = new Date(), archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity, asOf).map((log) => ({
    ...log,
    name: String(log.name || log.title || "Workout").trim() || "Workout",
    duration: Number(log.duration) || 0,
    location: normalizeLocation(log.location),
    date: String(log.date || "")
  }));

  if (!safeLogs.length) {
    return {
      label: "Fresh start",
      status: "balanced",
      suggestion: "Keep it light and steady. A 10-minute session is enough to begin with confidence.",
      note: "Consistency beats intensity at the start."
    };
  }

  const recentLogs = safeLogs.slice().sort((left, right) => left.date.localeCompare(right.date)).slice(-5);
  const recentMinutes = recentLogs.reduce((sum, log) => sum + log.duration, 0);
  const recentAverage = recentMinutes / Math.max(recentLogs.length, 1);
  const heavyDays = recentLogs.filter((log) => Number(log.duration) >= 30).length;
  const hasHighLoad = recentMinutes >= 120 || heavyDays >= 3 || recentAverage >= 28;

  if (hasHighLoad) {
    return {
      label: "Recovery check",
      status: "recovery",
      suggestion: "Your recent load is a bit high. Keep today light with a recovery walk, easy stretch, or shorter session.",
      note: "Recovery is part of progress. A lighter day helps you keep going longer."
    };
  }

  if (recentMinutes >= 60) {
    return {
      label: "Balanced rhythm",
      status: "balanced",
      suggestion: "Your rhythm looks steady. Keep today comfortable and consistent instead of pushing harder.",
      note: "Steady pacing is easier to keep than a perfect week."
    };
  }

  return {
    label: "Light and easy",
    status: "light",
    suggestion: "A short, easy session is the right move today. Keep it comfortable and let the habit stay strong.",
    note: "You are in a good place to keep building without burning out."
  };
}

function buildAdaptiveWeeklyPlan(logs = [], goal = "balanced", mode = "home", archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity).map((log) => ({
    ...log,
    name: String(log.name || log.title || "Workout").trim() || "Workout",
    duration: Number(log.duration) || 0,
    location: normalizeLocation(log.location),
    date: String(log.date || "")
  }));

  const recent = safeLogs.slice(-5);
  const minutes = recent.reduce((sum, log) => sum + log.duration, 0);
  const average = recent.length ? minutes / recent.length : 0;
  const goalKey = normalizePlanGoal(goal);
  const sessionMode = normalizeMode(mode);

  const days = [
    { day: "Mon", type: "focus", title: "Strength or cardio session", target: "30–40 min" },
    { day: "Tue", type: "light", title: "Easy mobility or stretch", target: "10–15 min" },
    { day: "Wed", type: "focus", title: "Main workout block", target: "25–35 min" },
    { day: "Thu", type: "recovery", title: "Rest or gentle walk", target: "10–20 min" },
    { day: "Fri", type: "focus", title: "Strength or cardio session", target: "20–30 min" },
    { day: "Sat", type: "light", title: "Optional mobility reset", target: "10–15 min" },
    { day: "Sun", type: "recovery", title: "Recovery and reset", target: "Rest or gentle stretch" }
  ];

  if (goalKey === "mobility") {
    days[0].title = "Mobility flow";
    days[2].title = "Stretch + strength balance";
    days[4].title = "Mobility block";
  }

  if (goalKey === "strength") {
    days[0].title = "Strength session";
    days[2].title = "Lower-body or full-body strength";
    days[4].title = "Strength + form work";
  }

  if (goalKey === "cardio") {
    days[0].title = "Cardio block";
    days[2].title = "Steady cardio session";
    days[4].title = "Low-impact cardio";
  }

  if (sessionMode === "gym") {
    days[0].title = `${days[0].title} at the gym`;
    days[2].title = `${days[2].title} at the gym`;
    days[4].title = `${days[4].title} at the gym`;
  }

  if (average >= 28 || minutes >= 120) {
    days.forEach((day) => {
      if (day.type === "focus") day.type = "light";
      if (day.type === "light") day.title = "Recovery or mobility focus";
    });
    days[3].type = "recovery";
    days[6].type = "recovery";
    days[3].title = "Full recovery day";
    days[6].title = "Rest or very easy movement";
  }

  return {
    days,
    note: `Keep the week simple: a few strong days, a few lighter days, and room to recover.`,
    focus: goalKey,
    mode: sessionMode
  };
}

function buildHabitCalendar(logs = [], asOf = new Date(), archivedActivity = []) {
  const safeLogs = getWorkoutActivityRecords(logs, archivedActivity, asOf).map((log) => ({
    ...log,
    name: String(log.name || log.title || "Workout").trim() || "Workout",
    duration: Number(log.duration) || 0,
    location: normalizeLocation(log.location),
    date: String(log.date || "")
  }));

  const today = new Date(asOf);
  today.setHours(0, 0, 0, 0);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const firstWeekday = (monthStart.getDay() + 6) % 7;
  const totalCells = Math.ceil((firstWeekday + monthEnd.getDate()) / 7) * 7;
  const startGrid = new Date(monthStart);
  startGrid.setDate(monthStart.getDate() - firstWeekday);

  const logsByDate = new Map();
  safeLogs.forEach((log) => {
    if (!logsByDate.has(log.date)) logsByDate.set(log.date, []);
    logsByDate.get(log.date).push(log);
  });
  const days = [];
  let currentStreak = 0;
  let bestStreak = 0;

  for (let i = 0; i < totalCells; i += 1) {
    const current = new Date(startGrid);
    current.setDate(startGrid.getDate() + i);
    const dateKey = getLocalDateKey(current);
    const dayLogs = logsByDate.get(dateKey) || [];
    const logCount = dayLogs.length;
    const minutes = dayLogs.reduce((sum, log) => sum + log.duration, 0);
    const active = logCount > 0;
    const isCurrentMonth = current.getMonth() === today.getMonth();

    if (isCurrentMonth && active) {
      currentStreak += 1;
      bestStreak = Math.max(bestStreak, currentStreak);
    } else {
      currentStreak = 0;
    }

    days.push({
      date: dateKey,
      active,
      logCount,
      minutes,
      dayNumber: current.getDate(),
      isCurrentMonth,
      label: current.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      longLabel: current.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }),
      dayLabel: current.toLocaleDateString(undefined, { weekday: "short" })
    });
  }

  const currentMonthDays = days.filter((day) => day.isCurrentMonth);
  const activeDays = currentMonthDays.filter((day) => day.active).length;
  const totalMinutes = currentMonthDays.reduce((sum, day) => sum + day.minutes, 0);
  const summary = activeDays === 0
    ? "No workouts logged this month yet. One short session is a great place to start."
    : activeDays >= 12
      ? "Strong habit rhythm this month — your consistency is building nicely."
      : activeDays >= 5
        ? "A good rhythm is forming. Keep showing up with short sessions."
        : "Your habit is building. A few focused sessions can create real momentum.";

  return {
    days,
    activeDays,
    bestStreak,
    summary,
    totalMinutes
  };
}

function analyzeWorkoutPattern(logs = [], archivedActivity = []) {
  const recentLogs = getWorkoutActivityRecords(logs, archivedActivity).slice(-6);
  if (!recentLogs.length) {
    return {
      dominant: "none",
      guidance: "balanced",
      cue: "Start with a short, easy session and keep the effort low while you build momentum.",
      patternSummary: "No eligible workout activity is available to identify a recent focus."
    };
  }

  const focusSummary = getWorkoutFocusSummary(recentLogs);
  if (focusSummary.status === "unknown") {
    const includesArchivedActivity = recentLogs.some((log) => log.archived);
    return {
      dominant: "unknown",
      guidance: "balanced",
      cue: "Exercise details are insufficient to infer a recent focus. Keep the next session comfortable and aligned with your goal.",
      patternSummary: includesArchivedActivity
        ? "Recent activity includes archived workout details. Those details are not available because workout details were cleared; exercise focus cannot be inferred."
        : "Recent workout activity is available, but exercise details are insufficient to identify a focus."
    };
  }

  if (focusSummary.status === "mixed") {
    const missingDetailsNote = recentLogs.length > focusSummary.classifiableSessionCount
      ? " Some recent sessions do not include classifiable exercise details."
      : "";
    return {
      dominant: "mixed",
      guidance: "balanced",
      cue: "Your recent logged exercises span multiple categories. Keep the next session comfortable and aligned with your goal.",
      patternSummary: `${focusSummary.classifiableSessionCount === 1
        ? "One recent workout included exercises from multiple categories; more sessions are needed to identify a broader pattern."
        : "Your recent logged exercises show a mixed focus."}${missingDetailsNote}`
    };
  }

  const dominant = focusSummary.category;
  const missingDetailsNote = recentLogs.length > focusSummary.classifiableSessionCount
    ? " Some recent sessions do not include classifiable exercise details."
    : "";
  const patternSummary = `${focusSummary.classifiableSessionCount === 1
    ? `One recent workout included ${dominant} exercises; more sessions are needed to identify a broader pattern.`
    : `Your recent logged exercises lean ${dominant}.`}${missingDetailsNote}`;

  if (dominant === "cardio") {
    return {
      dominant,
      guidance: "mobility",
      cue: "Recent logged exercises include cardio. A gentle mobility session is one option if it fits your goal.",
      patternSummary
    };
  }

  if (dominant === "strength") {
    return {
      dominant,
      guidance: "recovery",
      cue: "Recent logged exercises include strength. A comfortable recovery or mobility session is one option.",
      patternSummary
    };
  }

  if (dominant === "mobility") {
    return {
      dominant,
      guidance: "strength",
      cue: "Recent logged exercises include mobility. A short strength session could add variety if it fits your goal.",
      patternSummary
    };
  }

  return {
    dominant: "unknown",
    guidance: "balanced",
    cue: "Exercise details are insufficient to infer a recent focus. Keep the next session comfortable and aligned with your goal.",
    patternSummary: "Recent workout activity is available, but exercise details are insufficient to identify a focus."
  };
}

function buildNextRecommendation(logs = [], goal = "balanced", mode = "home", archivedActivity = []) {
  const goalKey = normalizePlanGoal(goal);
  const sessionGoal = normalizeMode(mode);
  const pattern = analyzeWorkoutPattern(logs, archivedActivity);
  const strongestSignal = pattern.guidance === "recovery"
    ? "mobility"
    : pattern.guidance === "balanced"
      ? goalKey
      : pattern.guidance;

  const labelMap = {
    cardio: sessionGoal === "gym" ? "Treadmill or bike block" : "Easy march + step flow",
    strength: sessionGoal === "gym" ? "Machine strength circuit" : "Chair squat + wall press pairing",
    mobility: sessionGoal === "gym" ? "Mobility reset between sets" : "Stretch and reset flow",
    balanced: sessionGoal === "gym" ? "Short full-body gym session" : "Short full-body bodyweight session"
  };

  const weeklyTarget = 3;
  const completedThisWeek = getStats(logs, new Date(), archivedActivity).week;
  const remaining = Math.max(weeklyTarget - completedThisWeek, 0);

  const goalText = remaining > 0
    ? `You still need ${remaining} more session${remaining === 1 ? "" : "s"} this week.`
    : "You’ve reached your weekly goal, so the best next step is a shorter, recovery-friendly session or stretch reset.";

  const title = remaining > 0
    ? `Next best move: ${labelMap[strongestSignal] || "A short, steady session"}`
    : "Good momentum: keep the rhythm steady";

  const balancedGuidance = pattern.dominant === "cardio"
    ? "If you want to balance recent cardio exercises, a gentle mobility block is one option."
    : pattern.dominant === "strength"
      ? "A comfortable recovery or mobility session could complement recent strength exercises."
      : pattern.dominant === "mobility"
        ? "A short strength session could add variety if it fits your goal."
        : pattern.dominant === "mixed"
          ? "Recent logged exercises show a mix of categories; keep the next session comfortable and goal-aligned."
          : pattern.dominant === "unknown"
            ? "Exercise details are insufficient to infer a focus, so this suggestion follows your saved goal."
            : "No eligible workout activity is available to guide a focus, so this suggestion follows your saved goal.";

  const result = {
    badge: "Recommended next step",
    title,
    reason: `${goalText} ${pattern.patternSummary} ${balancedGuidance}`,
    action: remaining > 0 ? "Pick a 10–20 minute session and log it when you finish." : "Give yourself a recovery-friendly follow-up session or a gentle stretch day.",
    focus: strongestSignal
  };

  return result;
}

function getWorkoutExerciseProgressRecords(logs = []) {
  return getWorkoutActivityRecords(logs).filter((record) => !record.archived);
}

function buildPerformanceSnapshot(logs = []) {
  const entries = [];
  getWorkoutExerciseProgressRecords(logs).forEach((log) => {
    const workoutIdentity = log.activityIdentity;
    getWorkoutLogExercises(log).forEach((exercise) => {
      const movement = String(exercise.name || "").trim();
      const sets = Number(exercise.sets);
      const reps = Number(exercise.reps);
      if (!movement || !Number.isInteger(sets) || sets < 1 || sets > 99
        || !Number.isInteger(reps) || reps < 1 || reps > 999) return;

      const weight = Number(exercise.weight);
      entries.push({
        movement,
        key: movement.toLowerCase(),
        workoutIdentity,
        sets,
        reps,
        weight: Number.isFinite(weight) && weight > 0 ? weight : 0,
        weightUnit: exercise.weightUnit === "lb" ? "lb" : "kg",
        date: String(log.date || "")
      });
    });
  });

  const grouped = new Map();
  entries.forEach((entry) => {
    if (!grouped.has(entry.key)) grouped.set(entry.key, []);
    grouped.get(entry.key).push(entry);
  });

  const movements = [...grouped.values()].map((records) => {
    records.sort((a, b) => b.date.localeCompare(a.date));
    const latest = records[0];
    const previous = latest.weight > 0
      ? records.find((record) => record.date < latest.date
        && record.weight > 0
        && record.weightUnit === latest.weightUnit)
      : null;
    return {
      movement: latest.movement,
      sets: latest.sets,
      reps: latest.reps,
      weight: latest.weight,
      weightUnit: latest.weightUnit,
      date: latest.date,
      previousWeight: previous ? previous.weight : null,
      recordCount: new Set(records.map((record) => record.workoutIdentity)).size
    };
  }).sort((a, b) => b.date.localeCompare(a.date));

  return {
    movements: movements.slice(0, 4),
    movementCount: grouped.size,
    totalSets: entries.reduce((sum, entry) => sum + entry.sets, 0),
    totalReps: entries.reduce((sum, entry) => sum + entry.sets * entry.reps, 0)
  };
}

function buildExerciseProgressHistory(logs = []) {
  const grouped = new Map();
  getWorkoutExerciseProgressRecords(logs).forEach((log) => {
    const workoutIdentity = log.activityIdentity;
    const date = String(log.date || "");
    if (!isValidDateKey(date)) return;

    getWorkoutLogExercises(log).forEach((exercise) => {
      const movement = String(exercise.name || "").trim();
      const sets = Number(exercise.sets);
      const reps = Number(exercise.reps);
      if (!movement || !Number.isInteger(sets) || sets < 1 || sets > 99
        || !Number.isInteger(reps) || reps < 1 || reps > 999) return;

      const key = movement.toLowerCase();
      if (!grouped.has(key)) grouped.set(key, { key, movement, entries: [] });
      const weight = Number(exercise.weight);
      const hasWeight = Number.isFinite(weight) && weight > 0;
      const notes = typeof exercise.notes === "string" ? exercise.notes.trim() : "";
      grouped.get(key).entries.push({
        workoutIdentity,
        date,
        sets,
        reps,
        weight: hasWeight ? weight : null,
        weightUnit: hasWeight ? (exercise.weightUnit === "lb" ? "lb" : "kg") : null,
        ...(notes ? { notes } : {})
      });
    });
  });

  return [...grouped.values()].map((group) => {
    group.entries.sort((a, b) => a.date.localeCompare(b.date));
    return {
      key: group.key,
      movement: group.movement,
      recordCount: new Set(group.entries.map((entry) => entry.workoutIdentity)).size,
      history: group.entries
    };
  }).sort((a, b) => {
    const latestDateDifference = b.history[b.history.length - 1].date
      .localeCompare(a.history[a.history.length - 1].date);
    return latestDateDifference || a.movement.localeCompare(b.movement);
  });
}

function buildExerciseWeightCharts(history = [], movement = "Exercise") {
  const weightedEntries = history.filter((entry) => Number.isFinite(entry.weight)
    && entry.weight > 0
    && ["kg", "lb"].includes(entry.weightUnit));
  if (!weightedEntries.length) {
    return {
      charts: [],
      message: "No positive recorded weights for this exercise yet. Sets and reps remain available in the history above."
    };
  }

  const entriesByUnit = new Map();
  weightedEntries.forEach((entry) => {
    if (!entriesByUnit.has(entry.weightUnit)) entriesByUnit.set(entry.weightUnit, []);
    entriesByUnit.get(entry.weightUnit).push(entry);
  });
  const charts = [];
  const messages = [];

  entriesByUnit.forEach((entries, unit) => {
    const sessionCount = new Set(entries.map((entry) => entry.workoutIdentity)).size;
    if (sessionCount < 2) {
      messages.push(`${unit}: weights are recorded for only ${sessionCount} workout session; another session is needed for a history chart.`);
      return;
    }

    const width = 640;
    const height = 240;
    const left = 64;
    const right = 620;
    const top = 24;
    const bottom = 184;
    const values = entries.map((entry) => entry.weight);
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    const valuePadding = maximum === minimum ? Math.max(maximum * 0.08, 1) : (maximum - minimum) * 0.12;
    const domainMinimum = Math.max(0, minimum - valuePadding);
    const domainMaximum = maximum + valuePadding;
    const dateValues = entries.map((entry) => new Date(`${entry.date}T00:00:00`).getTime());
    const dateMinimum = Math.min(...dateValues);
    const dateMaximum = Math.max(...dateValues);
    const entriesPerDate = new Map();
    entries.forEach((entry) => entriesPerDate.set(entry.date, (entriesPerDate.get(entry.date) || 0) + 1));
    const dateOffsets = new Map();
    const pointMarkup = entries.map((entry, index) => {
      const dateValue = dateValues[index];
      const baseX = dateMaximum === dateMinimum
        ? (left + right) / 2
        : left + ((dateValue - dateMinimum) / (dateMaximum - dateMinimum)) * (right - left);
      const offsetIndex = dateOffsets.get(entry.date) || 0;
      dateOffsets.set(entry.date, offsetIndex + 1);
      const sameDateCount = entriesPerDate.get(entry.date);
      const dateOffset = sameDateCount > 1
        ? (offsetIndex - (sameDateCount - 1) / 2) * 9
        : 0;
      const x = Math.max(left, Math.min(right, baseX + dateOffset));
      const y = bottom - ((entry.weight - domainMinimum) / (domainMaximum - domainMinimum)) * (bottom - top);
      const title = `${formatDate(entry.date)} · ${entry.weight} ${unit} · ${entry.sets} sets × ${entry.reps} reps`;
      return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="5" class="exercise-weight-point"><title>${escapeHTML(title)}</title></circle>`;
    }).join("");
    const gridMarkup = Array.from({ length: 4 }, (_, index) => {
      const y = top + ((bottom - top) / 3) * index;
      const value = domainMaximum - ((domainMaximum - domainMinimum) / 3) * index;
      return `<g class="exercise-weight-gridline"><line x1="${left}" y1="${y.toFixed(2)}" x2="${right}" y2="${y.toFixed(2)}"></line><text x="${left - 8}" y="${(y + 4).toFixed(2)}" text-anchor="end">${value.toFixed(value >= 10 ? 0 : 1)} ${unit}</text></g>`;
    }).join("");
    const chartLabel = `${movement} recorded weights in ${unit}. Each point is one recorded exercise entry, including repeated entries within a workout. Dates run from oldest to newest; only this unit is shown.`;
    charts.push({
      unit,
      sessionCount,
      markup: `<div class="exercise-weight-chart">
        <h4>Recorded weight · ${unit}</h4>
        <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHTML(chartLabel)}">
          ${gridMarkup}
          <line class="exercise-weight-axis" x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}"></line>
          ${pointMarkup}
          <text class="exercise-weight-date" x="${left}" y="${bottom + 24}">${escapeHTML(formatDate(entries[0].date))}</text>
          <text class="exercise-weight-date" x="${right}" y="${bottom + 24}" text-anchor="end">${escapeHTML(formatDate(entries[entries.length - 1].date))}</text>
        </svg>
        <p>Each dot is an individual recorded entry; repeated entries in one session are shown separately.</p>
      </div>`
    });
  });

  return {
    charts,
    message: messages.join(" ")
  };
}

function buildCoachReply(text, state = {}) {
  const goal = normalizePlanGoal(state.goal || state.planFocus || "balanced");
  const mode = normalizeMode(state.mode || "home");
  const goalLabel = { balanced: "balanced", cardio: "cardio", strength: "strength", mobility: "mobility" }[goal] || "balanced";
  const locationLabelText = mode === "gym" ? "at the gym" : "at home";
  const pattern = analyzeWorkoutPattern(state.logs || [], state.archivedActivity || []);
  const historyHint = summarizeWorkoutHistory(pattern);
  const contextLine = `You’ve set your focus to ${goalLabel} and usually train ${locationLabelText}.`;

  const responseRules = [
    {
      match: /beginner plan|beginner workout|make me a plan|routine/i, reply: ({ goal, mode, historyHint, pattern }) => {
        const patternNote = pattern.dominant === "cardio"
          ? "If you want to balance recent cardio exercises, a gentle mobility block is one option."
          : pattern.dominant === "strength"
            ? "A comfortable recovery or mobility session could complement recent strength exercises."
            : pattern.dominant === "mobility"
              ? "A short strength block could add variety if it fits your goal."
              : pattern.dominant === "mixed"
                ? "Choose a comfortable session that fits your goal and the mix of exercises you enjoy."
                : pattern.dominant === "unknown"
                  ? "There isn't enough exercise detail to infer a focus, so choose a comfortable session that fits your goal."
                  : "There isn't eligible workout history to guide a focus yet. Start with a comfortable session.";
        const intro = `${historyHint ? `${historyHint} ` : ""}${patternNote} Let's keep it simple for your ${goal} goal.`;
        return `${intro} Try this 15–20 minute session for ${mode === "gym" ? "the gym" : "home"}:\n\n1. Easy warm-up — 3 minutes\n2. Main movement block — 8–12 minutes\n3. Strength or cardio focus — 2 sets of 8–10\n4. Cool-down or stretch — 3 minutes\n\nKeep the effort easy to moderate, and stop early if you feel strained. I can make this even more specific if you want a ${goal} version.`;
      }
    },
    { match: /home|no equipment|at home/i, reply: ({ goal }) => `Home workout idea 🌿\n\n• Start with a 3-minute easy warm-up\n• Choose a ${goal === "strength" ? "chair squat or wall push-up" : goal === "cardio" ? "march or step-touch flow" : goal === "mobility" ? "stretch and mobility reset" : "full-body bodyweight circuit"}\n• Keep it to 10–20 minutes\n• Finish with a gentle cooldown\n\nYou don't need equipment to begin. Start with a small version and keep the pace comfortable.` },
    { match: /gym|machines|equipment/i, reply: ({ goal, mode }) => `At the gym, it's completely okay to start with just a few machines. For your ${goal} goal in ${mode === "gym" ? "the gym" : "your setup"}, try a 5-minute easy warm-up, then pick one or two beginner-friendly movements such as a leg press, row, chest press, or treadmill warm-up. Begin with light resistance and controlled repetitions.` },
    { match: /squat/i, reply: () => `A beginner-friendly squat tip:\n\n1. Stand with feet around shoulder-width apart.\n2. Push your hips back as if reaching for a chair.\n3. Keep your feet grounded and your knees comfortable.\n4. Stand back up smoothly.\n\nTry sitting down and standing up from a sturdy chair first. A smaller range is absolutely fine. Stop if you feel pain.` },
    { match: /push.?up/i, reply: () => `Try a wall push-up first:\n\n1. Place your palms on a wall at chest height.\n2. Step back a little and keep your body comfortable and steady.\n3. Bend your elbows, bringing your chest toward the wall.\n4. Push back smoothly.\n\nStanding closer to the wall makes it easier. Quality and comfort matter more than doing lots of reps.` },
    { match: /motivat|unmotivated|lazy|can't start|hard to start/i, reply: () => `That feeling is normal — you don't have to wait for motivation to arrive. 🌱\n\nTry the two-minute start: put on comfortable clothes and move gently for just two minutes. After that, you can stop or continue. Both choices are okay. A short session still counts, and rest is part of a healthy routine too.` },
    { match: /progress|track|log/i, reply: () => `You can track your journey in **My progress**. After a session, choose “Log a workout,” add the duration and how it felt, then save it. Your weekly sessions and total minutes will update automatically on this device. Focus on consistency and how you feel, not just numbers.` },
    { match: /timer|rest|interval/i, reply: () => `Your timer is ready in the Workout timer tab. You can choose 30 seconds, 1 minute, 5 minutes, or 10 minutes. For a gentle interval, try 30 seconds of easy movement followed by 60 seconds of rest. You can pause or reset any time.` },
    { match: /pain|injur|dizz|medical|sick|hurt/i, reply: () => `Please don't push through pain, dizziness, or feeling unwell. Stop the exercise and tell a trusted adult or qualified health professional if symptoms continue or concern you. I can offer general exercise education, but I can't assess injuries or replace a qualified clinician.` },
    { match: /weight loss|lose weight|fat|diet|calorie/i, reply: () => `A good starting point is building habits that help you feel well: regular movement you enjoy, enough rest, and balanced meals. You don't need extreme workouts or restrictive eating. If you have a specific health goal, a qualified health professional can help you find an approach that's right for you.` },
    { match: /hello|hi\b|hey\b|yo\b/i, reply: ({ goal, mode, historyHint }) => `Hey! 👋 Good to have you here. ${historyHint ? `${historyHint}. ` : ""}You’re aiming for a ${goal} plan and usually train ${mode === "gym" ? "at the gym" : "at home"}. We can build around that, or keep it simple and start with a short, easy session.` }
  ];

  const found = responseRules.find(r => r.match.test(text));
  if (found) {
    return found.reply({ goal, mode, locationLabelText, historyHint, pattern });
  }

  return `Good question! 🌿 ${contextLine} ${historyHint ? `${historyHint}. ` : ""}A helpful beginner rule is to start small, learn the movement slowly, and give yourself permission to rest. I can help with a simple beginner plan, home workouts, gym basics, squats, wall push-ups, or using your progress tracker. What would you like to focus on first?\n\n(I'm a demo coach with preset responses, so I may not understand every question.)`;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    normalizeLocation,
    normalizeMode,
    normalizeTheme,
    normalizePlanGoal,
    normalizeTrainingLevel,
    getDefaultTrainingDays,
    getSessionLengthOptions,
    getDefaultSessionLength,
    createWorkoutDurationVariant,
    resolveEquipmentInventorySelection,
    normalizeEquipmentName,
    normalizeEquipmentInventory,
    hasEquipment,
    checkRequiredEquipment,
    evaluateExerciseEquipmentCompatibility,
    evaluateWorkoutEquipmentCompatibility,
    normalizeCanonicalPreferences,
    createCanonicalPreferences,
    updateCanonicalPreferences,
    isValidDateKey,
    normalizeWorkoutExercises,
    getWorkoutLogExercises,
    normalizeWorkoutLog,
    normalizeWorkoutLogs,
    migrateAppData,
    getFilteredWorkoutLogs,
    getWorkoutHistoryViewState,
    getWorkoutHistoryDetails,
    getWorkoutHistoryExerciseSummary,
    getCanonicalWorkoutLogs,
    getWorkoutActivityRecords,
    validateWorkoutLog,
    getLevelChangeSuggestion,
    getFitnessAssessmentResult,
    getRecentConsistencyScore,
    getAssessmentTiming,
    getTrainingLevelLabel,
    getLevelPlanMeta,
    getWorkoutPoolForLevel,
    workouts,
    isEquipmentFreeWorkout,
    applyWorkoutPreferences,
    getRecommendedWorkout,
    getDailyRecommendedWorkout,
    getDailyWorkoutNoMatchMessage,
    buildLevelWeeklyPlan,
    getLocalWeekStartDateKey,
    normalizeTrainingPlan,
    generateTrainingPlan,
    initializeTrainingPlanState,
    refreshFutureScheduledTrainingPlanState,
    getScheduledWorkoutSession,
    getDailyTrainingPlanDisplay,
    getDashboardWorkoutSelection,
    reconcileTrainingPlanCompletions,
    getTrainingPlanWeekSessions,
    completeTrainingPlanSession,
    reopenTrainingPlanSession,
    commitWorkoutLogToState,
    deleteWorkoutLogFromState,
    reopenSessionsForDeletedLogs,
    archiveWorkoutActivity,
    clearWorkoutHistoryState,
    buildCompleteDataExport,
    validateImportedGymBuddyBackup,
    applyImportedGymBuddyBackup,
    getMissedTrainingSessions,
    markPastTrainingSessionsMissed,
    findNextAvailablePreferredTrainingDate,
    markMissedTrainingSessionsInState,
    getMissedSessionRescheduleRecommendation,
    rescheduleMissedTrainingSession,
    keepTrainingSessionMissed,
    calculateLevelPlanStats,
    getPlanGuidance,
    buildWeeklyRoutine,
    getWorkoutStepDurationSeconds,
    getGuidedWorkoutStepDurations,
    getWorkoutDurationMinutes,
    getActiveWorkoutDurationMinutes,
    getWorkoutCompletionDurationMinutes,
    normalizeActiveWorkoutTimer,
    getRestoredActiveWorkoutTimer,
    normalizeActiveWorkoutExerciseResults,
    upsertActiveWorkoutExerciseResult,
    normalizeActiveWorkoutSession,
    getActiveWorkoutElapsedMilliseconds,
    formatActiveWorkoutDurationClock,
    pauseActiveWorkoutSession,
    resumeActiveWorkoutSession,
    completeActiveWorkoutSession,
    getWorkoutCompletionStatusLabel,
    normalizeCompletionFormDraft,
    getCompletionFormDraftForSession,
    readCompletionFormDraft,
    writeCompletionFormDraft,
    clearCompletionFormDraft,
    formatWorkoutElapsedTime,
    getTimerRemainingMilliseconds,
    getTimerRemainingSeconds,
    safeStorage,
    buildPerformanceSnapshot,
    buildExerciseProgressHistory,
    buildExerciseWeightCharts,
    getStats,
    calculateStreak,
    locationLabel,
    updateLogById,
    deleteLogById,
    buildDailyPlan,
    buildCoachReply,
    buildProgressInsights,
    buildNextRecommendation,
    buildMilestoneStatus,
    buildAchievementStatus,
    buildWeeklySummary,
    buildRecoveryStatus,
    buildAdaptiveWeeklyPlan,
    buildHabitCalendar,
    analyzeWorkoutPattern,
    tutorials,
    getExerciseImageUrl,
    getTutorialImageFrames,
    getWorkoutImagePath,
    getExerciseImagePath
  };
}

if (typeof document !== "undefined") {
  let activeModalBackdrop = null;
  let activeModalOpener = null;
  let activeModalEscapeAction = null;
  let exerciseProgressExpanded = false;
  let selectedExerciseProgressKey = "";
  const modalFocusableSelector = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])"
  ].join(",");

  function getModalFocusableElements(backdrop) {
    return [...backdrop.querySelectorAll(modalFocusableSelector)].filter((element) =>
      !element.closest("[hidden]") && element.getClientRects().length > 0
    );
  }

  function showAccessibleModal(backdrop, initialFocus, escapeAction) {
    activeModalBackdrop = backdrop;
    activeModalOpener = document.activeElement;
    activeModalEscapeAction = escapeAction;
    backdrop.classList.add("open");
    backdrop.setAttribute("aria-hidden", "false");
    const dialog = backdrop.querySelector('[role="dialog"]');
    const focusTarget = initialFocus || getModalFocusableElements(backdrop)[0] || dialog;
    focusTarget?.focus();
  }

  function hideAccessibleModal(backdrop, restoreFocus = true) {
    const wasActive = activeModalBackdrop === backdrop;
    backdrop.classList.remove("open");
    backdrop.setAttribute("aria-hidden", "true");
    if (!wasActive) return;

    const opener = activeModalOpener;
    activeModalBackdrop = null;
    activeModalOpener = null;
    activeModalEscapeAction = null;
    if (restoreFocus && opener?.isConnected) opener.focus();
  }

  document.addEventListener("keydown", (event) => {
    if (!activeModalBackdrop) return;
    if (event.key === "Escape") {
      if (activeModalEscapeAction) {
        event.preventDefault();
        activeModalEscapeAction();
      }
      return;
    }
    if (event.key !== "Tab") return;

    const dialog = activeModalBackdrop.querySelector('[role="dialog"]');
    const focusable = getModalFocusableElements(activeModalBackdrop);
    if (!focusable.length) {
      event.preventDefault();
      dialog?.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!activeModalBackdrop.contains(document.activeElement)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  function saveData() {
    if (storageLoadError || !storageAvailable) {
      showToast("Saved data could not be read. Browser storage was left unchanged.");
      return false;
    }
    const result = safeStorage.set(STORE_KEY, JSON.stringify(appData));
    if (!result.ok) {
      storageAvailable = false;
      console.error("Could not save Form & Flow data.", result.error);
      showToast("Your changes could not be saved in this browser.");
      return false;
    }
    storageAvailable = true;
    return true;
  }
  function applyTheme(theme) {
    const normalizedTheme = normalizeTheme(theme);
    document.documentElement.dataset.theme = normalizedTheme;
    const isLight = normalizedTheme === "light";
    const themeToggle = $("#themeToggle");
    themeToggle.setAttribute("aria-pressed", String(isLight));
    themeToggle.setAttribute("aria-label", `Switch to ${isLight ? "dark" : "light"} mode`);
    themeToggle.title = `Switch to ${isLight ? "dark" : "light"} mode`;
    themeToggle.querySelector("span").textContent = isLight ? "☾" : "☀";
    $("#themeColorMeta").content = isLight ? "#F4F7F2" : "#0B0F14";
  }
  function keepActiveNavigationVisible() {
    if (!$(".app-shell").classList.contains("nav-layout-top")) return;
    const navigation = $(".side-nav");
    const activeLink = navigation.querySelector(".nav-link.active");
    if (!activeLink || navigation.scrollWidth <= navigation.clientWidth) return;
    const navigationBounds = navigation.getBoundingClientRect();
    const activeBounds = activeLink.getBoundingClientRect();
    if (activeBounds.left < navigationBounds.left) {
      navigation.scrollBy({ left: activeBounds.left - navigationBounds.left - 1, behavior: "smooth" });
    } else if (activeBounds.right > navigationBounds.right) {
      navigation.scrollBy({ left: activeBounds.right - navigationBounds.right + 1, behavior: "smooth" });
    }
  }
  function applyNavigationLayout(layout) {
    const normalizedLayout = layout === "top" ? "top" : "sidebar";
    appData.navigationLayout = normalizedLayout;
    $(".app-shell").classList.toggle("nav-layout-top", normalizedLayout === "top");
    $("#navigationLayout").value = normalizedLayout;
    setMobileNavigationOpen(false, false);
    keepActiveNavigationVisible();
  }
  function setMobileNavigationOpen(open, restoreFocus = true) {
    const sidebar = $("#sidebar");
    const menuButton = $("#mobileMenu");
    const isMobileDrawer = window.innerWidth <= 800 && !$(".app-shell").classList.contains("nav-layout-top");
    const shouldOpen = Boolean(open && isMobileDrawer);
    const focusInsideSidebar = sidebar.contains(document.activeElement);

    sidebar.classList.toggle("open", shouldOpen);
    menuButton.setAttribute("aria-expanded", String(shouldOpen));
    menuButton.setAttribute("aria-label", shouldOpen ? "Close navigation" : "Open navigation");

    if (shouldOpen) {
      sidebar.inert = false;
      sidebar.setAttribute("aria-hidden", "false");
      sidebar.querySelector(".nav-link")?.focus();
    } else {
      if (restoreFocus && isMobileDrawer && focusInsideSidebar) menuButton.focus();
      sidebar.inert = isMobileDrawer;
      sidebar.setAttribute("aria-hidden", String(isMobileDrawer));
    }
  }
  function toggleTheme() {
    const previousTheme = normalizeTheme(appData.theme);
    const nextTheme = previousTheme === "dark" ? "light" : "dark";
    appData.theme = nextTheme;
    if (!saveData()) {
      appData.theme = previousTheme;
      applyTheme(previousTheme);
      return;
    }
    applyTheme(nextTheme);
  }
  function showToast(message) { const toast = $("#toast"); toast.textContent = message; toast.classList.add("show"); clearTimeout(showToast.timeout); showToast.timeout = setTimeout(() => toast.classList.remove("show"), 2500); }
  function goTo(page, targetId = "") {
    const valid = ["dashboard", "beginner", "workouts", "tutorials", "progress", "timer", "coach"];
    if (!valid.includes(page)) page = "dashboard";
    $$(".page").forEach(p => p.classList.toggle("active", p.id === `page-${page}`));
    $$(".nav-link").forEach(a => a.classList.toggle("active", a.dataset.page === page));
    keepActiveNavigationVisible();
    const beginnerLabel = getTrainingLevelLabel(appData.planLevel || appData.trainingLevel || "beginner");
    $("#pageCrumb").textContent = ({
      dashboard: "Overview",
      beginner: `${beginnerLabel} plan`,
      workouts: "Workouts",
      tutorials: "Exercise tutorials",
      progress: "My progress",
      timer: "Workout timer",
      coach: "AI gym buddy"
    })[page];
    if ($("#sidebar").classList.contains("open")) setMobileNavigationOpen(false);
    if (location.hash !== `#${page}`) history.replaceState(null, "", `#${page}`);

    const scrollToDestination = () => {
      const target = page === "beginner" && targetId ? document.getElementById(targetId) : null;
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    };
    if (page === "beginner" && targetId) requestAnimationFrame(scrollToDestination);
    else scrollToDestination();
  }
  let setupWizardStep = 0;

  function renderSessionLengthChoices(level, preferredValue = "") {
    const choicesElement = $("#setupSessionLengthChoices");
    if (!choicesElement) return;
    const options = getSessionLengthOptions(level);
    const requestedValue = Number(preferredValue);
    const selectedValue = options.includes(requestedValue) ? requestedValue : getDefaultSessionLength(level);
    const descriptions = {
      beginner: ["Quick start", "Steady pace", "Build gradually"],
      intermediate: ["Focused session", "Balanced session", "Longer session"],
      professional: ["Single training block", "Extended session", "Long performance session"]
    }[normalizeTrainingLevel(level)];
    choicesElement.innerHTML = options.map((minutes, index) => `
      <button type="button" class="setup-choice${minutes === selectedValue ? " selected" : ""}"
        data-type="sessionLength" data-value="${minutes}" aria-pressed="${minutes === selectedValue}">
        <strong>${minutes} min</strong><small>${descriptions[index]}</small>
      </button>`).join("");
    $$(".setup-choice", choicesElement).forEach((button) => {
      button.addEventListener("click", () => updateSetupChoice("sessionLength", button.dataset.value));
    });
    $("#setupSessionLength").value = String(selectedValue);
  }

  function updateSetupChoice(type, value) {
    const choices = $$(`.setup-choice[data-type="${type}"]`);
    choices.forEach((button) => {
      const isSelected = button.dataset.value === value;
      button.classList.toggle("selected", isSelected);
    });

    const target = document.querySelector(`#setup${type.charAt(0).toUpperCase() + type.slice(1)}`);
    if (target) target.value = value;
  }

  function renderSetupWizard() {
    const steps = $$(".wizard-step");
    if (!steps.length) return;
    steps.forEach((step, index) => step.classList.toggle("active", index === setupWizardStep));
    $("#equipmentInventoryFieldset").hidden = $("#setupEquipmentUse").value === "no";

    const isFirst = setupWizardStep === 0;
    const isLast = setupWizardStep === steps.length - 1;
    $("#setupBack").style.display = isFirst ? "none" : "inline-flex";
    $("#setupNext").style.display = isLast ? "none" : "inline-flex";
    $("#setupSubmit").style.display = isLast ? "inline-flex" : "none";
  }

  function openSetupModal(forceFullScreen = !appData.setupComplete) {
    const modal = $("#setupModal");
    if (!modal) return;
    setupWizardStep = 0;
    $("#setupGoal").value = appData.goal || "balanced";
    $("#setupLocation").value = appData.mode === "gym" ? "gym" : "home";
    $("#setupLevel").value = appData.planLevel || appData.trainingLevel || "beginner";
    renderSessionLengthChoices($("#setupLevel").value, appData.sessionLength);
    updateSetupChoice("location", $("#setupLocation").value);
    updateSetupChoice("goal", $("#setupGoal").value);
    updateSetupChoice("level", $("#setupLevel").value);
    updateSetupChoice("sessionLength", $("#setupSessionLength").value);
    const equipmentUse = Array.isArray(appData.equipmentInventory)
      ? appData.equipmentInventory.length ? "yes" : "no"
      : appData.equipment === "none" ? "no" : "";
    updateSetupChoice("equipmentUse", equipmentUse);
    $("#setupEquipmentInventoryRecorded").value = Array.isArray(appData.equipmentInventory) ? "true" : "false";
    $$(`[name='equipmentInventory']`).forEach((input) => {
      input.checked = Array.isArray(appData.equipmentInventory)
        && appData.equipmentInventory.includes(input.value);
    });
    $$(`[name='trainingDays']`).forEach((input) => {
      input.checked = (appData.trainingDays || [1, 3, 5]).includes(Number(input.value));
    });
    renderSetupWizard();
    modal.classList.toggle("setup-fullscreen", forceFullScreen);
    showAccessibleModal(modal, $('.setup-choice[data-type="location"]'), dismissSetupModal);
  }
  function closeSetupModal() {
    const modal = $("#setupModal");
    if (!modal) return;
    modal.classList.remove("setup-fullscreen");
    hideAccessibleModal(modal);
  }
  function dismissSetupModal() {
    const previousSetupComplete = appData.setupComplete;
    appData.setupComplete = true;
    if (!saveData()) {
      appData.setupComplete = previousSetupComplete;
      showToast("Your setup choice could not be saved. Please try again.");
      return;
    }
    closeSetupModal();
  }
  function closeFitnessAssessment() {
    const modal = $("#fitnessAssessmentModal");
    hideAccessibleModal(modal);
  }
  function openFitnessAssessment() {
    const modal = $("#fitnessAssessmentModal");
    if (!modal) return;
    const latest = appData.fitnessAssessment;
    const timing = getAssessmentTiming(latest?.date);
    if (latest && !timing.eligible) {
      showToast(`Your next assessment is available in ${28 - timing.daysSince} day${28 - timing.daysSince === 1 ? "" : "s"}.`);
      return;
    }

    const form = $("#fitnessAssessmentForm");
    form.reset();
    if (latest) {
      $("#assessmentExperience").value = latest.experience || "";
      for (const [category, score] of Object.entries(latest.categories || {})) {
        const select = form.elements.namedItem(category);
        if (select && FITNESS_ASSESSMENT_OPTIONS[category]?.has(String(score))) select.value = String(score);
      }
    }
    $("#assessmentError").hidden = true;
    showAccessibleModal(modal, $("#assessmentExperience"), dismissFitnessAssessment);
  }
  function dismissFitnessAssessment() {
    const previousPromptDismissed = appData.assessmentPromptDismissed;
    appData.assessmentPromptDismissed = true;
    if (!saveData()) {
      appData.assessmentPromptDismissed = previousPromptDismissed;
      showToast("Your choice could not be saved. Please try again.");
      return;
    }
    closeFitnessAssessment();
    if (!appData.setupComplete) openSetupModal(true);
  }
  $$(`[data-page]`).forEach(a => a.addEventListener("click", e => { e.preventDefault(); goTo(a.dataset.page) }));
  $$(`[data-go]`).forEach(b => b.addEventListener("click", () => {
    if (b.dataset.go && !b.dataset.startWorkout) goTo(b.dataset.go, b.dataset.goTarget);
  }));
  $$(`[data-open-setup]`).forEach(b => b.addEventListener("click", () => openSetupModal(!appData.setupComplete)));
  $("#mobileMenu").addEventListener("click", () => {
    setMobileNavigationOpen(!$("#sidebar").classList.contains("open"));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && window.innerWidth <= 800
      && !$(".app-shell").classList.contains("nav-layout-top")
      && $("#sidebar").classList.contains("open")) {
      event.preventDefault();
      setMobileNavigationOpen(false);
    }
  });
  $("#sidebar .side-nav").addEventListener("wheel", event => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const navigation = event.currentTarget;
    const maxScrollLeft = navigation.scrollWidth - navigation.clientWidth;
    const nextScrollLeft = Math.max(0, Math.min(maxScrollLeft, navigation.scrollLeft + event.deltaY));
    if (nextScrollLeft === navigation.scrollLeft) return;
    event.preventDefault();
    navigation.scrollTo({ left: nextScrollLeft, behavior: "smooth" });
  }, { passive: false });
  window.addEventListener("resize", () => {
    keepActiveNavigationVisible();
    setMobileNavigationOpen(false);
  });
  $("#themeToggle").addEventListener("click", toggleTheme);
  $("#navigationLayout").addEventListener("change", () => {
    const previousLayout = appData.navigationLayout || "sidebar";
    applyNavigationLayout($("#navigationLayout").value);
    if (!saveData()) {
      applyNavigationLayout(previousLayout);
      showToast("Your navigation preference could not be saved.");
    }
  });
  document.addEventListener("click", e => {
    if (window.innerWidth <= 800 && $("#sidebar").classList.contains("open")
      && !$("#sidebar").contains(e.target) && !$("#mobileMenu").contains(e.target)) {
      setMobileNavigationOpen(false);
    }
  });
  $("#helpButton").addEventListener("click", () => showToast("Tip: choose a short workout, move at your own pace, and log it when you're done."));
  $$(".setup-choice").forEach((button) => {
    button.addEventListener("click", () => {
      const type = button.dataset.type;
      const value = button.dataset.value;
      updateSetupChoice(type, value);
      if (type === "location") $("#setupLocation").value = value;
      if (type === "goal") $("#setupGoal").value = value;
      if (type === "level") {
        $("#setupLevel").value = value;
        renderSessionLengthChoices(value, $("#setupSessionLength").value);
      }
      if (type === "sessionLength") $("#setupSessionLength").value = value;
      if (type === "equipmentUse") {
        const inventoryInputs = $$(`[name='equipmentInventory']`);
        if (value === "no") {
          inventoryInputs.forEach((input) => { input.checked = false; });
          $("#setupEquipmentInventoryRecorded").value = "true";
        } else {
          $("#setupEquipmentInventoryRecorded").value = inventoryInputs.some((input) => input.checked)
            ? "true"
            : "false";
        }
        renderSetupWizard();
      }
    });
  });
  $$(`[name='equipmentInventory']`).forEach((input) => {
    input.addEventListener("change", () => {
      $("#setupEquipmentInventoryRecorded").value = "true";
    });
  });
  $$(`[name='trainingDays']`).forEach((input) => {
    input.addEventListener("change", () => {
      const selectedDays = $$(`[name='trainingDays']:checked`);
      if (selectedDays.length > 5 || selectedDays.length === 0) {
        input.checked = false;
        showToast(selectedDays.length > 5 ? "Choose up to 5 training days." : "Choose at least 1 training day.");
      }
    });
  });

  $("#setupBack").addEventListener("click", () => {
    setupWizardStep = Math.max(0, setupWizardStep - 1);
    renderSetupWizard();
  });

  $("#setupNext").addEventListener("click", () => {
    if (setupWizardStep === 3 && !["yes", "no"].includes($("#setupEquipmentUse").value)) {
      showToast("Choose whether you want to use equipment.");
      return;
    }
    setupWizardStep = Math.min($$(".wizard-step").length - 1, setupWizardStep + 1);
    renderSetupWizard();
  });
  $("#updateSetup").addEventListener("click", () => openSetupModal(false));
  $("#skipSetup").addEventListener("click", dismissSetupModal);
  $("#closeSetup").addEventListener("click", dismissSetupModal);
  $("#openFitnessAssessment").addEventListener("click", openFitnessAssessment);
  $("#closeFitnessAssessment").addEventListener("click", dismissFitnessAssessment);
  $("#skipFitnessAssessment").addEventListener("click", dismissFitnessAssessment);
  $("#fitnessAssessmentModal").addEventListener("click", (event) => {
    if (event.target === $("#fitnessAssessmentModal")) dismissFitnessAssessment();
  });
  $("#fitnessAssessmentForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const answers = Object.fromEntries(formData.entries());
    const loggedConsistency = getRecentConsistencyScore(appData.logs, new Date(), appData.archivedActivity);
    const evidence = loggedConsistency === null ? "self-report" : "workout history";
    if (loggedConsistency !== null) answers.consistency = String(loggedConsistency);
    const previousHistory = appData.assessmentHistory.slice();
    if (appData.fitnessAssessment && !previousHistory.some((item) => item.id === appData.fitnessAssessment.id)) {
      previousHistory.push(appData.fitnessAssessment);
    }
    const assessment = getFitnessAssessmentResult(
      { ...answers, priorScores: previousHistory },
      { evidence }
    );
    if (!assessment.valid) {
      $("#assessmentError").textContent = assessment.error;
      $("#assessmentError").hidden = false;
      return;
    }

    const previousAssessment = appData.fitnessAssessment;
    const savedAssessmentHistory = appData.assessmentHistory;
    const previousLevel = appData.planLevel;
    const previousTrainingLevel = appData.trainingLevel;
    const timing = getAssessmentTiming(previousAssessment?.date);
    appData.fitnessAssessment = assessment.result;
    appData.assessmentHistory = [...previousHistory, assessment.result];
    appData.assessmentPromptDismissed = true;
    if (!previousAssessment || timing.eligible) {
      const planLevel = assessment.result.level === "advanced" ? "professional" : assessment.result.level;
      Object.assign(appData, updateCanonicalPreferences(appData, { level: planLevel }));
    }
    if (!saveData()) {
      appData.fitnessAssessment = previousAssessment;
      appData.assessmentHistory = savedAssessmentHistory;
      appData.assessmentPromptDismissed = false;
      Object.assign(appData, updateCanonicalPreferences(appData, { level: previousLevel || previousTrainingLevel }));
      return;
    }
    if (appData.planLevel !== previousLevel) {
      const refreshedPlan = refreshFutureScheduledTrainingPlanState(appData, saveData);
      if (!refreshedPlan.success) showToast("Your level was saved, but upcoming workout lengths could not be refreshed.");
    }
    closeFitnessAssessment();
    renderProgress();
    renderBeginnerPage();
    updateLevelProgressMeter();
    showToast(`Assessment saved · ${getTrainingLevelLabel(assessment.result.level)} · ${assessment.result.score}/100.`);
    if (!appData.setupComplete) openSetupModal(true);
  });
  $("#setupForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const chosenGoal = normalizePlanGoal($("#setupGoal").value);
    const chosenLocation = normalizeMode($("#setupLocation").value);
    const chosenLevel = normalizeTrainingLevel($("#setupLevel").value);
    const chosenSessionLength = getSessionLengthOptions(chosenLevel).includes(Number($("#setupSessionLength").value))
      ? Number($("#setupSessionLength").value)
      : getDefaultSessionLength(chosenLevel);
    const equipmentUse = $("#setupEquipmentUse").value;
    if (!["yes", "no"].includes(equipmentUse)) {
      showToast("Choose whether you want to use equipment.");
      return;
    }
    const selectedEquipment = equipmentUse === "yes"
      ? $$("[name='equipmentInventory']:checked").map((input) => input.value)
      : [];
    if (equipmentUse === "yes" && !selectedEquipment.length) {
      showToast("Choose at least one equipment item, or select No equipment.");
      return;
    }
    const equipmentSelection = resolveEquipmentInventorySelection(
      selectedEquipment,
      equipmentUse === "no" || $("#setupEquipmentInventoryRecorded").value === "true"
    );
    const chosenEquipmentInventory = equipmentSelection.equipmentInventory;
    const chosenEquipment = equipmentSelection.equipment ?? appData.equipment;
    const chosenTrainingDays = $$("[name='trainingDays']:checked").map((input) => Number(input.value));
    if (!chosenTrainingDays.length || chosenTrainingDays.length > 5) {
      showToast("Choose between 1 and 5 training days.");
      return;
    }

    const previousSetup = {
      preferences: appData.canonicalPreferences
        ? JSON.parse(JSON.stringify(appData.canonicalPreferences))
        : null,
      setupComplete: appData.setupComplete,
      dailyPlan: appData.dailyPlan
    };
    Object.assign(appData, updateCanonicalPreferences(appData, {
      goal: chosenGoal,
      focus: chosenGoal,
      location: chosenLocation,
      level: chosenLevel,
      sessionLength: chosenSessionLength,
      equipment: chosenEquipment,
      equipmentInventory: chosenEquipmentInventory,
      trainingDays: chosenTrainingDays
    }));
    appData.setupComplete = true;
    appData.dailyPlan = buildDailyPlan(appData.mode, appData.planFocus, { goal: appData.goal });
    if (!saveData()) {
      if (previousSetup.preferences) {
        Object.assign(appData, updateCanonicalPreferences(appData, previousSetup.preferences));
      }
      appData.setupComplete = previousSetup.setupComplete;
      appData.dailyPlan = previousSetup.dailyPlan;
      showToast("Your setup could not be saved. Please try again.");
      return;
    }
    syncTrainingProfile();
    setMode(appData.mode);
    refreshFutureScheduledTrainingPlanState(appData, saveData);
    closeSetupModal();
    renderBeginnerPage();
    goTo("beginner");
    showBeginnerPlanReady();
  });
  function setMode(mode, persist = true) {
    const previousPreferences = appData.canonicalPreferences
      ? JSON.parse(JSON.stringify(appData.canonicalPreferences))
      : null;
    const previousDailyPlan = appData.dailyPlan;
    Object.assign(appData, updateCanonicalPreferences(appData, { location: mode }));
    appData.dailyPlan = buildDailyPlan(mode, appData.planFocus || "balanced", {
      goal: appData.goal || appData.planFocus || "balanced"
    });
    if (persist && !saveData()) {
      if (previousPreferences) {
        Object.assign(appData, updateCanonicalPreferences(appData, previousPreferences));
      }
      appData.dailyPlan = previousDailyPlan;
      showToast("Your workout location could not be saved.");
      setMode(normalizeMode(previousPreferences?.location || appData.mode), false);
      return;
    }
    $$(".mode-option").forEach((button) => button.classList.toggle("selected", button.dataset.mode === mode));
    updateLevelProgressMeter();
    $("#heroTitle").innerHTML = mode === "home" ? "Build your<br/>foundation." : "Get comfortable<br/>with the gym.";
    $("#heroText").textContent = mode === "home"
      ? "A gentle, no-equipment session to help you build consistency and confidence."
      : "A calm introduction to basic gym machines, with light resistance and plenty of time to learn.";
    $("#heroEquipment").textContent = mode === "home" ? "⌂ No equipment" : "▦ Gym machines";
    showBeginnerPlanReady({ notify: false, render: false });
    renderWorkouts();
    renderDailyPlan();
    renderLevelPlan();
  }
  function getActiveWorkoutTemplate(session) {
    const baseWorkout = workouts.find((candidate) => candidate.id === session?.workoutId);
    return baseWorkout
      ? createWorkoutDurationVariant(baseWorkout, session.plannedDuration)
      : null;
  }

  function persistActiveWorkoutSession(session) {
    const previousSession = appData.activeWorkoutSession;
    appData.activeWorkoutSession = normalizeActiveWorkoutSession(session);
    if (!appData.activeWorkoutSession || !saveData()) {
      appData.activeWorkoutSession = previousSession;
      return false;
    }
    return true;
  }

  function createActiveWorkoutTimerSnapshot(running, remainingMs) {
    const snapshotRemainingMs = Math.max(0, Number(remainingMs) || 0);
    return normalizeActiveWorkoutTimer({
      purpose: timerPurpose,
      totalMs: timerTotal * 1000,
      remainingMs: snapshotRemainingMs,
      deadlineAt: running ? Date.now() + snapshotRemainingMs : null,
      running,
      restResumeMs: restResumeMilliseconds
    });
  }

  function persistActiveWorkoutTimerSnapshot(running = timerRunning, remainingMs = timerRemainingMs) {
    const activeSession = appData.activeWorkoutSession;
    if (!activeSession || activeSession.status === "completed") return true;
    const timer = createActiveWorkoutTimerSnapshot(running, remainingMs);
    if (!timer) return false;
    return persistActiveWorkoutSession({ ...activeSession, timer });
  }

  function beginActiveWorkoutSession(workout, planLevel, scheduledSessionId) {
    const session = normalizeActiveWorkoutSession({
      sessionId: createWorkoutSessionId(),
      workoutId: workout.id,
      plannedDuration: workout.duration,
      planLevel,
      scheduledSessionId,
      stepIndex: 0,
      elapsedMs: 0,
      startedAt: Date.now(),
      status: "running"
    });
    if (!session || !persistActiveWorkoutSession(session)) {
      showToast("The workout could not be saved for refresh recovery. Try again.");
      return false;
    }
    return true;
  }

  function finishActiveWorkoutSession(workout = selectedWorkout, completionStatus = "full") {
    const activeSession = appData.activeWorkoutSession;
    if (!workout || activeSession?.status !== "running") return;
    const elapsedSeconds = activeSession
      ? Math.floor(getActiveWorkoutElapsedMilliseconds(activeSession) / 1000)
      : 0;
    stopTimer();
    const completedSession = completeActiveWorkoutSession(activeSession, Date.now(), completionStatus);
    if (!persistActiveWorkoutSession(completedSession)) {
      appData.activeWorkoutSession = completedSession;
    }
    guidedWorkoutActive = false;
    restResumeMilliseconds = null;
    timerPurpose = "focus";
    setGuidedWorkoutVisibility(false);
    updateTimer();
    showToast("Workout complete. Nice work finishing your session.");
    openLogModal(workout, null, elapsedSeconds, appData.activeWorkoutSession?.scheduledSessionId || selectedScheduledSessionId);
  }

  function startSelectedWorkoutTimer(workout, planLevel = appData.planLevel || appData.trainingLevel || "beginner", scheduledSessionId = null) {
    if (!workout) return;
    if (appData.activeWorkoutSession) {
      if (appData.activeWorkoutSession.status === "completed") {
        openActiveWorkoutCompletion();
      } else {
        goTo("timer");
        showToast("Your active workout is ready to resume.");
      }
      return;
    }
    const scheduledSession = scheduledSessionId
      ? getScheduledWorkoutSession(appData.trainingPlan, scheduledSessionId, workout.id)
      : null;
    if (scheduledSessionId && !scheduledSession) {
      showToast("This scheduled workout is no longer available.");
      return;
    }
    const exactWorkout = scheduledSession
      ? createWorkoutDurationVariant(
        workouts.find((candidate) => candidate.id === scheduledSession.workoutId),
        scheduledSession.plannedDuration
      )
      : workout;
    if (!exactWorkout) {
      showToast("This workout is no longer available in the library.");
      return;
    }
    stopTimer();
    selectedWorkout = exactWorkout;
    selectedScheduledSessionId = scheduledSessionId;
    selectedWorkoutPlanLevel = normalizeTrainingLevel(planLevel);
    guidedWorkoutActive = Array.isArray(exactWorkout.moves) && exactWorkout.moves.length > 0;
    guidedWorkoutStepIndex = 0;
    setGuidedWorkoutVisibility(guidedWorkoutActive);
    goTo("timer");
    if (guidedWorkoutActive) {
      renderGuidedWorkoutStep();
    } else {
      const seconds = Math.max(60, Number(exactWorkout.duration) * 60 || 1200);
      setTimer(seconds);
    }
    if (!beginActiveWorkoutSession(exactWorkout, selectedWorkoutPlanLevel, scheduledSessionId)) return;
    toggleTimer();
    showToast(`${exactWorkout.title} started. Your active workout time is tracking.`);
  }

  function setGuidedWorkoutVisibility(visible) {
    $("#guidedStepPanel").hidden = !visible;
    $("#guidedStepControls").hidden = !visible;
    $("#timerPresets").classList.toggle("hidden", visible);
    setCustomTimerVisibility(!visible);
  }

  function renderGuidedWorkoutStep() {
    if (!selectedWorkout || !guidedWorkoutActive) return;
    const step = selectedWorkout.moves[guidedWorkoutStepIndex];
    const seconds = getGuidedWorkoutStepDurations(selectedWorkout)[guidedWorkoutStepIndex]
      || getWorkoutStepDurationSeconds(step);
    $("#guidedWorkoutName").textContent = selectedWorkout.title;
    $("#guidedStepCount").textContent = `STEP ${guidedWorkoutStepIndex + 1} OF ${selectedWorkout.moves.length}`;
    $("#guidedStepTitle").textContent = `Step ${guidedWorkoutStepIndex + 1}`;
    $("#guidedStepDescription").textContent = step;
    $("#guidedStepTimerNote").textContent = `Suggested timer: ${timerFormat(seconds)}. Move on whenever you finish this step.`;
    $("#guidedStepPrevious").disabled = guidedWorkoutStepIndex === 0;
    $("#guidedStepNext").textContent = guidedWorkoutStepIndex === selectedWorkout.moves.length - 1 ? "Finish workout" : "Next step";
    renderGuidedWorkoutExerciseResult();
    setTimer(seconds, "guided-step");
  }

  function setGuidedExerciseFormOpen(open) {
    const form = $("#guidedExerciseForm");
    const toggle = $("#guidedExerciseToggle");
    form.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = getGuidedWorkoutExerciseResult()
      ? "Edit completed exercise"
      : "Record exercise results";
  }

  function getGuidedWorkoutExerciseResult(stepIndex = guidedWorkoutStepIndex) {
    return appData.activeWorkoutSession?.completedExercises
      ?.find((result) => result.stepIndex === stepIndex) || null;
  }

  function renderGuidedWorkoutExerciseResult() {
    const result = getGuidedWorkoutExerciseResult();
    $("#guidedExerciseName").value = result?.name || "";
    $("#guidedExerciseSets").value = result ? String(result.sets) : "";
    $("#guidedExerciseReps").value = result ? String(result.reps) : "";
    $("#guidedExerciseWeight").value = result?.weight === undefined ? "" : String(result.weight);
    $("#guidedExerciseUnit").value = result?.weightUnit === "lb" ? "lb" : "kg";
    $("#guidedExerciseNotes").value = result?.notes || "";
    const recorded = $("#guidedExerciseRecorded");
    recorded.hidden = !result;
    recorded.textContent = result
      ? `Completed exercise recorded: ${result.name} · ${result.sets} sets × ${result.reps} reps.`
      : "";
    setGuidedExerciseFormOpen(false);
  }

  function moveGuidedWorkoutStep(direction) {
    if (!guidedWorkoutActive || !selectedWorkout) return;
    if (appData.activeWorkoutSession?.status === "paused") {
      showToast("Resume your workout before changing steps.");
      return;
    }
    const nextIndex = guidedWorkoutStepIndex + direction;
    if (nextIndex < 0) return;
    if (nextIndex >= selectedWorkout.moves.length) {
      finishActiveWorkoutSession(selectedWorkout, "full");
      return;
    }
    guidedWorkoutStepIndex = nextIndex;
    if (appData.activeWorkoutSession) {
      const updatedSession = { ...appData.activeWorkoutSession, stepIndex: nextIndex };
      if (!persistActiveWorkoutSession(updatedSession)) {
        appData.activeWorkoutSession = updatedSession;
      }
    }
    renderGuidedWorkoutStep();
    toggleTimer();
  }

  $("#guidedStepPrevious").addEventListener("click", () => moveGuidedWorkoutStep(-1));
  $("#guidedStepNext").addEventListener("click", () => moveGuidedWorkoutStep(1));
  $("#guidedFinishEarly").addEventListener("click", () => {
    if (!guidedWorkoutActive || appData.activeWorkoutSession?.status !== "running") return;
    if (!window.confirm("Finish this workout early? It will be saved as partially completed.")) return;
    finishActiveWorkoutSession(selectedWorkout, "partial");
  });
  $("#guidedExerciseToggle").addEventListener("click", () => {
    const activeStatus = appData.activeWorkoutSession?.status;
    if (!guidedWorkoutActive || !["running", "paused"].includes(activeStatus)) return;
    setGuidedExerciseFormOpen($("#guidedExerciseForm").hidden);
  });
  $("#guidedExerciseCancel").addEventListener("click", () => renderGuidedWorkoutExerciseResult());
  $("#guidedExerciseForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const activeSession = appData.activeWorkoutSession;
    if (!guidedWorkoutActive || !activeSession || !["running", "paused"].includes(activeSession.status)) return;
    const weight = $("#guidedExerciseWeight").value.trim();
    const result = {
      stepIndex: guidedWorkoutStepIndex,
      name: $("#guidedExerciseName").value.trim(),
      sets: $("#guidedExerciseSets").value,
      reps: $("#guidedExerciseReps").value,
      weight,
      weightUnit: $("#guidedExerciseUnit").value,
      notes: $("#guidedExerciseNotes").value.trim()
    };
    const completedExercises = upsertActiveWorkoutExerciseResult(
      activeSession.completedExercises || [],
      result
    );
    if (!persistActiveWorkoutSession({ ...activeSession, completedExercises })) {
      showToast("The exercise result could not be saved. Your active session was not changed.");
      return;
    }
    renderGuidedWorkoutExerciseResult();
    updateWorkoutTimerControl();
    showToast("Completed exercise saved.");
  });

  function getWorkoutGuide(workout) {
    const id = workout.id || "";
    if (id.includes("mobility")) {
      return {
        focus: "Mobility and flexibility",
        guidance: "Move slowly through a comfortable range and breathe normally. Do not bounce or force a stretch; pause if anything hurts."
      };
    }
    if (id.includes("cardio")) {
      return {
        focus: "Cardio and conditioning",
        guidance: "Begin at an easy pace and follow the work and recovery times in the steps. Slow down if you cannot speak comfortably, and take an extra rest whenever needed."
      };
    }
    if (id.includes("foundation") || id.includes("full")) {
      return {
        focus: "Full-body strength and movement",
        guidance: "Work through each movement with control, taking a short break between exercises as needed. Choose the easier option when listed and stop if you feel pain, dizziness, or unwell."
      };
    }
    return {
      focus: "Strength training",
      guidance: "Choose a resistance you can control with steady form. Rest between sets, move smoothly rather than rushing, and stop if you feel pain, dizziness, or unwell."
    };
  }

  function showWorkoutPlan(workout) {
    if (!workout || !Array.isArray(workout.moves)) return;
    selectedWorkout = workout;
    const guide = getWorkoutGuide(workout);
    $("#workoutPlanTitle").textContent = workout.title;
    $("#workoutPlanFocus").textContent = guide.focus.toUpperCase();
    $("#workoutPlanDescription").textContent = workout.description;
    $("#workoutPlanMeta").replaceChildren(...[
      `${workout.duration} minutes`,
      workout.level,
      workout.location === "gym" ? "At the gym" : "At home",
      workout.equipment
    ].map((text) => {
      const item = document.createElement("span");
      item.textContent = text;
      return item;
    }));
    $("#workoutPlanSteps").replaceChildren(...workout.moves.map((move) => {
      const item = document.createElement("li");
      item.textContent = move;
      return item;
    }));
    $("#workoutPlanGuidance").textContent = guide.guidance;
    const modal = $("#workoutPlanModal");
    showAccessibleModal(modal, $("#closeWorkoutPlan"), closeWorkoutPlan);
  }

  function closeWorkoutPlan(restoreFocus = true) {
    hideAccessibleModal($("#workoutPlanModal"), restoreFocus);
  }

  $("#closeWorkoutPlan").addEventListener("click", closeWorkoutPlan);
  $("#cancelWorkoutPlan").addEventListener("click", closeWorkoutPlan);
  $("#workoutPlanModal").addEventListener("click", (event) => {
    if (event.target === $("#workoutPlanModal")) closeWorkoutPlan();
  });
  $("#startGuidedWorkout").addEventListener("click", () => {
    const workout = selectedWorkout;
    closeWorkoutPlan(false);
    startSelectedWorkoutTimer(workout, selectedWorkoutPlanLevel, selectedScheduledSessionId);
    $("#timerStart").focus();
  });

  function applyCustomTimer() {
    const input = $("#customTimerMinutes");
    if (!input) return;
    const minutes = Math.min(Math.max(Number(input.value) || 5, 1), 180);
    input.value = String(minutes);
    const seconds = minutes * 60;
    setTimer(seconds);
    showToast(`${minutes}-minute timer set.`);
  }

  function renderBeginnerPage() {
    const titleEl = $("#beginnerPlanTitle");
    const summaryEl = $("#beginnerPlanSummary");
    const durationEl = $("#beginnerPlanDuration");
    const levelEl = $("#beginnerPlanLevel");
    const locationEl = $("#beginnerPlanLocation");
    const stepsEl = $("#beginnerPlanSteps");
    const guidanceEl = $("#beginnerPlanGuidance");
    const routineEl = $("#beginnerPlanRoutine");
    const startButton = $("#beginnerStartWorkout");
    const setupButton = $("[data-open-setup='true']");

    if (!titleEl || !summaryEl || !durationEl || !levelEl || !locationEl || !stepsEl || !startButton) return;

    const planLevel = normalizeTrainingLevel(appData.planLevel || appData.trainingLevel || "beginner");
    const dailyDisplay = getDailyTrainingPlanDisplay(appData.trainingPlan);
    const scheduledWorkout = dailyDisplay.workout;
    const locationText = appData.mode === "home" ? "At home" : "At the gym";
    const currentLevel = getTrainingLevelLabel(planLevel);
    const levelMeta = getLevelPlanMeta(planLevel);
    const isScheduledForToday = dailyDisplay.type === "workout";
    const heroTitle = dailyDisplay.type === "workout"
      ? scheduledWorkout.title
      : dailyDisplay.type === "completed"
        ? `${scheduledWorkout?.title || "Workout"} completed`
        : dailyDisplay.type === "rest"
          ? "Rest and recover"
          : dailyDisplay.type === "upcoming"
            ? `Upcoming: ${scheduledWorkout?.title || "workout"}`
            : "No workout scheduled";
    const workoutFocus = scheduledWorkout?.focus || appData.goal || appData.planFocus || "balanced";
    const nextWorkoutSummary = dailyDisplay.nextWorkoutSession && dailyDisplay.nextWorkout
      ? `Next workout: ${dailyDisplay.nextWorkout.title} on ${formatDate(dailyDisplay.nextWorkoutSession.date)}.`
      : "No upcoming workout is currently scheduled.";
    titleEl.textContent = heroTitle;
    summaryEl.textContent = dailyDisplay.type === "workout"
      ? `${scheduledWorkout.duration}-minute ${scheduledWorkout.level} workout scheduled for today. ${scheduledWorkout.description}`
      : dailyDisplay.type === "completed"
        ? `You completed ${scheduledWorkout?.title || "today's scheduled workout"}. ${nextWorkoutSummary}`
        : dailyDisplay.type === "rest"
          ? `Today is a scheduled rest day. Rest and recover. ${nextWorkoutSummary}`
          : dailyDisplay.type === "upcoming"
            ? `${scheduledWorkout?.title || "Your next workout"} is scheduled for ${formatDate(dailyDisplay.session.date)}.`
            : "There is no scheduled workout for today or the upcoming days.";
    durationEl.textContent = scheduledWorkout && dailyDisplay.type === "workout"
      ? `${scheduledWorkout.duration} min`
      : dailyDisplay.type === "completed"
        ? "Completed"
        : dailyDisplay.type === "rest" ? "Rest day" : dailyDisplay.type === "upcoming" ? "Upcoming" : "No session";
    levelEl.textContent = currentLevel;
    locationEl.textContent = locationText;
    $("#beginnerPlanFocus").textContent = dailyDisplay.type === "workout"
      ? `${workoutFocus.toUpperCase()} · TODAY'S SCHEDULE`
      : dailyDisplay.type === "rest" ? "REST AND RECOVER" : dailyDisplay.type.toUpperCase();
    stepsEl.innerHTML = scheduledWorkout && dailyDisplay.type === "workout"
      ? scheduledWorkout.moves.map((step) => `<li>${escapeHTML(step)}</li>`).join("")
      : "";
    if (guidanceEl) guidanceEl.textContent = dailyDisplay.type === "workout"
      ? getPlanGuidance(workoutFocus)
      : dailyDisplay.type === "rest" ? "Recovery is part of your training plan." : nextWorkoutSummary;
    if (routineEl) routineEl.textContent = buildWeeklyRoutine(appData.goal || appData.planFocus || "balanced", appData.frequency);
    startButton.disabled = !isScheduledForToday;
    startButton.innerHTML = isScheduledForToday
      ? `${levelMeta.startButton} <span>↗</span>`
      : dailyDisplay.type === "completed" ? "Workout complete" : dailyDisplay.type === "rest" ? "Rest day" : "Upcoming";
    startButton.onclick = isScheduledForToday
      ? () => startSelectedWorkoutTimer(scheduledWorkout, planLevel, dailyDisplay.session.id)
      : null;
    if (setupButton) setupButton.innerHTML = `${levelMeta.startButton} <span>↗</span>`;
    $("#beginnerBackToDashboard").onclick = () => goTo("dashboard");
    renderLevelPlan();
  }

  function renderLevelPlan({ markPastSessions = true } = {}) {
    const daysElement = $("#levelPlanDays");
    if (!daysElement) return;

    if (markPastSessions) {
      const missedMarking = markMissedTrainingSessionsInState(appData, new Date(), saveData);
      if (!missedMarking.success && !storageLoadError) {
        showToast("Missed workouts could not be saved. Your schedule was not changed.");
      }
    }

    const level = normalizeTrainingLevel(appData.planLevel || appData.trainingLevel || "beginner");
    const plan = reconcileTrainingPlanCompletions(appData.trainingPlan, appData.logs);
    const missedSessionsElement = $("#missedTrainingSessions");
    const rescheduledSessions = $("#rescheduledSessions");
    const stats = calculateLevelPlanStats(
      appData.logs,
      level,
      new Date(),
      appData.trainingPlan,
      appData.archivedActivity
    );
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    let weekStart = getLocalDateKey(monday);
    let weeklySessions = getTrainingPlanWeekSessions(plan, weekStart, appData.logs);
    const todayKey = getLocalDateKey(today);
    const hasUpcomingWorkout = weeklySessions.some(({ date, session, workout }) =>
      date >= todayKey
      && workout
      && ["scheduled", "rescheduled"].includes(session?.status)
    );
    if (!hasUpcomingWorkout) {
      monday.setDate(monday.getDate() + 7);
      weekStart = getLocalDateKey(monday);
      weeklySessions = getTrainingPlanWeekSessions(plan, weekStart, appData.logs);
    }

    $("#levelPlanPoints").textContent = String(stats.points);
    $("#levelPlanStreak").textContent = String(stats.streak);
    $("[data-level-plan='beginner']").classList.toggle("active", level === "beginner");
    $("[data-level-plan='intermediate']").classList.toggle("active", level === "intermediate");
    $("[data-level-plan='professional']").classList.toggle("active", level === "professional");

    daysElement.innerHTML = weeklySessions.map(({ date, weekday, session, workout, completed }) => {
      const scheduledDate = parseLocalDateKey(date);
      const title = workout?.title || (session?.type === "rest" ? "Rest and recover" : "No session scheduled");
      const detail = workout
        ? `${workout.duration} min · ${workout.equipment}`
        : session?.type === "rest" ? "Take time to rest and recover." : "No workout is scheduled for this day.";
      const action = workout && ["scheduled", "rescheduled"].includes(session.status)
        ? `<button class="level-day-action" type="button" data-start-workout="${escapeHTML(workout.id)}" data-scheduled-session-id="${escapeHTML(session.id)}">View plan <span aria-hidden="true">↗</span></button>`
        : session?.type === "rest"
          ? `<span class="level-day-rest">Recovery</span>`
          : session?.status === "missed"
            ? `<span class="level-day-rest">Missed</span>`
            : completed ? `<span class="level-day-rest">Completed</span>` : "";
      return `<article class="level-plan-day ${session?.type === "rest" ? "recovery" : workout ? "training" : "rest"} ${completed ? "completed" : ""}">
        <div class="level-plan-day-date"><span>${weekday.slice(0, 3)}</span><strong>${scheduledDate.getDate()}</strong>${completed ? '<span class="level-day-check" aria-label="Completed">✓</span>' : ""}</div>
        <strong class="level-plan-day-title">${escapeHTML(title)}</strong>
        <small>${escapeHTML(detail || "")}</small>
        ${action}
      </article>`;
    }).join("");

    if (missedSessionsElement) {
      const missedSessions = getMissedTrainingSessions(appData.trainingPlan, new Date(), appData.logs);
      missedSessionsElement.innerHTML = missedSessions.length
        ? `<h3>Missed scheduled workouts</h3>${missedSessions.map((session) => {
          const workout = workouts.find((candidate) => candidate.id === session.workoutId);
          const recommendation = session.rescheduleDeclined
            ? { date: "" }
            : getMissedSessionRescheduleRecommendation(appData, session.id);
          const actions = session.rescheduleDeclined
            ? `<small>You chose to keep this session marked as missed.</small>`
            : recommendation.date
              ? `<p>Suggested replacement: ${escapeHTML(formatDate(recommendation.date))}</p>
                <div class="missed-session-actions">
                  <button class="secondary-button compact" type="button" data-confirm-missed-reschedule="${escapeHTML(session.id)}" data-recommended-date="${escapeHTML(recommendation.date)}">Move workout</button>
                  <button class="level-day-reschedule" type="button" data-keep-missed="${escapeHTML(session.id)}">Keep missed</button>
                </div>`
              : `<p>No suitable preferred training day is available in the next four weeks.</p>
                <button class="level-day-reschedule" type="button" data-keep-missed="${escapeHTML(session.id)}">Keep missed</button>`;
          return `<article class="missed-training-session">
            <div>
              <strong>${escapeHTML(workout?.title || "Unavailable workout")}</strong>
              <small>Originally scheduled for ${escapeHTML(formatDate(session.rescheduledFrom || session.date))}</small>
              ${actions}
            </div>
          </article>`;
        }).join("")}`
        : "";
    }

    const activeReschedules = (appData.rescheduledSessions || []).filter((item) => item.planLevel === level);
    const canonicalReschedules = normalizeTrainingPlan(appData.trainingPlan).sessions.filter((session) => session.type === "workout"
      && session.rescheduledFrom
      && ["rescheduled", "completed"].includes(session.status));
    if (rescheduledSessions) {
      rescheduledSessions.innerHTML = activeReschedules.length || canonicalReschedules.length
        ? `<h3>Rescheduled sessions</h3>${activeReschedules.map((item) => {
          const workout = workouts.find((candidate) => candidate.id === item.workoutId);
          if (!workout) return "";
          const complete = getCanonicalWorkoutLogs(appData.logs)
            .some((log) => log.workoutId === item.workoutId && log.date === item.date);
          return `<article class="rescheduled-session ${complete ? "completed" : ""}">
            <div><strong>${escapeHTML(workout.title)}</strong><small>${escapeHTML(formatDate(item.date))}${complete ? " · Completed" : " · Moved session"}</small></div>
            ${complete ? '<span aria-label="Completed">✓</span>' : `<button class="level-day-action" type="button" data-start-workout="${workout.id}" data-plan-level="${level}">Start session ↗</button>`}
          </article>`;
        }).join("")}${canonicalReschedules.map((session) => {
          const workout = workouts.find((candidate) => candidate.id === session.workoutId);
          const complete = session.status === "completed";
          return `<article class="rescheduled-session ${complete ? "completed" : ""}">
            <div><strong>${escapeHTML(workout?.title || "Unavailable workout")}</strong><small>${escapeHTML(formatDate(session.date))} · ${complete ? "Completed" : "Rescheduled"} from ${escapeHTML(formatDate(session.rescheduledFrom))}</small></div>
            ${complete || !workout ? (complete ? '<span aria-label="Completed">✓</span>' : "") : `<button class="level-day-action" type="button" data-start-workout="${escapeHTML(workout.id)}" data-plan-level="${level}" data-scheduled-session-id="${escapeHTML(session.id)}">Start session ↗</button>`}
          </article>`;
        }).join("")}`
        : "";
    }
  }

  function renderFitnessAssessment() {
    const latest = appData.fitnessAssessment
      || (appData.assessmentHistory.length ? appData.assessmentHistory[appData.assessmentHistory.length - 1] : null);
    const scoreElement = $("#assessmentOverallScore");
    const levelElement = $("#assessmentLevelLabel");
    const categoryElement = $("#assessmentCategoryScores");
    const historyList = $("#assessmentHistoryList");
    const historyNote = $("#assessmentHistoryNote");
    const nextDue = $("#assessmentNextDue");
    const action = $("#openFitnessAssessment");
    const recommendation = $("#assessmentRecommendation");
    if (!scoreElement || !levelElement || !categoryElement || !historyList) return;

    if (!latest) {
      scoreElement.textContent = "Not assessed";
      levelElement.textContent = "Complete a self-check";
      categoryElement.innerHTML = '<p class="assessment-empty">Your strength, endurance, technique, mobility, and consistency scores will show here. Skipped categories are not counted.</p>';
      historyNote.textContent = "Your results and category changes will appear here after your first assessment.";
      historyList.innerHTML = "";
      nextDue.textContent = "Optional · you can skip any activity.";
      action.textContent = "Start fitness assessment";
      action.disabled = false;
      recommendation.hidden = true;
      return;
    }

    const levelLabels = { beginner: "Beginner", intermediate: "Intermediate", professional: "Professional" };
    const categoryLabels = {
      strength: "Strength",
      endurance: "Endurance",
      technique: "Technique",
      mobility: "Mobility",
      consistency: "Consistency"
    };
    const timing = getAssessmentTiming(latest.date);
    scoreElement.textContent = `${Number(latest.score)} / 100`;
    levelElement.textContent = `${levelLabels[latest.level] || "Beginner"} level`;
    categoryElement.innerHTML = Object.entries(FITNESS_ASSESSMENT_WEIGHTS).map(([category]) => {
      const value = Number(latest.categories?.[category]);
      const rated = Number.isFinite(value);
      return `<div class="assessment-category-row ${rated ? "" : "skipped"}">
        <div class="assessment-category-label"><span>${categoryLabels[category]}</span><strong>${rated ? `${value}/100` : "Skipped"}</strong></div>
        ${rated ? `<div class="assessment-category-track" role="progressbar" aria-label="${categoryLabels[category]} score" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}"><span style="width:${Math.min(Math.max(value, 0), 100)}%"></span></div>` : '<p>Not included in your overall score.</p>'}
      </div>`;
    }).join("");

    const history = (appData.assessmentHistory || [])
      .filter((entry) => entry && /^\d{4}-\d{2}-\d{2}$/.test(String(entry.date || "")))
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 6);
    historyNote.textContent = history.length > 1
      ? "Compare your latest results with earlier snapshots. Small changes are normal."
      : "Reassess in 4–6 weeks to compare your progress.";
    historyList.innerHTML = history.map((entry, index) => {
      const scoreChange = Number.isFinite(Number(entry.scoreChange)) ? Number(entry.scoreChange) : null;
      const changeLabel = index === 0 || scoreChange === null
        ? "First snapshot"
        : `${scoreChange > 0 ? "+" : ""}${scoreChange} points`;
      const entryLevel = levelLabels[entry.level] || "Beginner";
      const answered = entry.categories && typeof entry.categories === "object"
        ? Object.keys(FITNESS_ASSESSMENT_WEIGHTS).filter((key) => Number.isFinite(Number(entry.categories[key]))).length
        : 0;
      return `<li><time datetime="${escapeHTML(entry.date)}">${escapeHTML(formatDate(entry.date))}</time>
        <span>${Number(entry.score)}/100 · ${escapeHTML(entryLevel)}</span>
        <small>${escapeHTML(changeLabel)} · ${answered}/5 categories</small></li>`;
    }).join("");

    if (timing.eligible) {
      action.textContent = "Reassess fitness";
      action.disabled = false;
      nextDue.textContent = timing.daysSince >= 35
        ? "Reassessment due · suggested every 5 weeks"
        : `Available now · suggested in ${timing.daysUntilSuggested} day${timing.daysUntilSuggested === 1 ? "" : "s"}`;
    } else {
      action.textContent = "Reassess fitness";
      action.disabled = true;
      nextDue.textContent = `Next assessment in ${28 - timing.daysSince} day${28 - timing.daysSince === 1 ? "" : "s"} · suggested at 5 weeks`;
    }

    const ratedCategories = Object.entries(latest.categories || {})
      .filter(([category, value]) => category in FITNESS_ASSESSMENT_WEIGHTS && Number.isFinite(Number(value)))
      .sort((a, b) => Number(a[1]) - Number(b[1]));
    if (ratedCategories.length) {
      const [focus, value] = ratedCategories[0];
      const recommendationText = {
        strength: "Try a strength session with controlled, comfortable resistance and rest whenever you need.",
        endurance: "Try a low-impact cardio session at a pace where you can still speak comfortably.",
        technique: "Choose a balanced session and focus on a few familiar movements with steady form.",
        mobility: "A gentle mobility session can help you practise a comfortable range without forcing a stretch.",
        consistency: "Choose a short session that fits your week; a manageable routine matters more than intensity."
      }[focus];
      const focusForWorkout = ["strength", "endurance", "mobility"].includes(focus)
        ? ({ endurance: "cardio" }[focus] || focus)
        : "balanced";
      const suggestedWorkout = getDailyRecommendedWorkout(
        latest.level === "advanced" ? "professional" : latest.level,
        appData.mode,
        focusForWorkout,
        appData
      );
      recommendation.innerHTML = `<strong>A gentle next step for ${categoryLabels[focus].toLowerCase()} (${Number(value)}/100)</strong>
        <p>${recommendationText}</p>
        ${suggestedWorkout
          ? `<button type="button" class="secondary-button compact" data-start-workout="${suggestedWorkout.id}">View ${escapeHTML(suggestedWorkout.title)} <span aria-hidden="true">↗</span></button>`
          : "<p>No suitable daily workout matches your preferences and equipment inventory. Try changing your focus, location, session length, or equipment.</p>"}`;
      recommendation.hidden = false;
    } else {
      recommendation.hidden = true;
    }
  }

  function showBeginnerPlanReady({ notify = true, render = true } = {}) {
    const dashboardPlanLink = $("#dashboardPlanLink");
    const dashboardTodayWorkout = $("#dashboardTodayWorkout");
    const setDashboardWorkoutAction = (workout, scheduledSessionId = "") => {
      if (!dashboardTodayWorkout) return;
      const hasScheduledWorkout = Boolean(workout && scheduledSessionId);
      dashboardTodayWorkout.hidden = !hasScheduledWorkout;
      if (!hasScheduledWorkout) {
        delete dashboardTodayWorkout.dataset.startWorkout;
        delete dashboardTodayWorkout.dataset.scheduledSessionId;
        return;
      }
      dashboardTodayWorkout.dataset.startWorkout = workout.id;
      dashboardTodayWorkout.dataset.scheduledSessionId = scheduledSessionId;
    };
    if (dashboardPlanLink) dashboardPlanLink.innerHTML = "View your plan <span aria-hidden=\"true\">↗</span>";

    const planLevel = normalizeTrainingLevel(appData.planLevel || appData.trainingLevel || "beginner");
    const selectedFocus = appData.planFocus || appData.goal || "balanced";
    const workoutSelection = getDashboardWorkoutSelection(appData.trainingPlan, {
      ...appData,
      planLevel
    });
    const recommended = workoutSelection.workout;
    if (["rest", "completed"].includes(workoutSelection.type)) {
      const { dailyDisplay } = workoutSelection;
      const isRestDay = workoutSelection.type === "rest";
      const nextWorkoutSummary = dailyDisplay.nextWorkoutSession && dailyDisplay.nextWorkout
        ? ` Next workout: ${dailyDisplay.nextWorkout.title} on ${formatDate(dailyDisplay.nextWorkoutSession.date)}.`
        : "";
      $("#heroTitle").textContent = isRestDay ? "Today is a rest day" : "Today's workout is complete";
      $("#heroText").textContent = isRestDay
        ? `Rest and recover.${nextWorkoutSummary}`
        : `You completed ${dailyDisplay.workout?.title || "today's scheduled workout"}.${nextWorkoutSummary}`;
      $("#heroEquipment").textContent = isRestDay ? "Rest and recover" : "Completed today";
      setDashboardWorkoutAction(null);

      if (render) {
        renderDailyPlan();
        renderBeginnerPage();
      }
      return;
    }

    if (!recommended) {
      const focusLabel = ({ balanced: "Balanced", cardio: "Cardio", strength: "Strength", mobility: "Mobility" })[
        normalizePlanGoal(selectedFocus)
      ] || "Balanced";
      const todayPlan = getDailyTrainingPlanDisplay(appData.trainingPlan);
      const scheduledWorkout = todayPlan.type === "workout" ? todayPlan.workout : null;
      if (scheduledWorkout) {
        $("#heroTitle").textContent = "Today's workout is set.";
        $("#heroText").textContent = `${scheduledWorkout.title} is in your plan today. No verified ${focusLabel.toLowerCase()} match fits your current setup. Choose another focus below or view today's workout.`;
        setDashboardWorkoutAction(scheduledWorkout, todayPlan.session.id);
      } else {
        $("#heroTitle").textContent = `No ${focusLabel.toLowerCase()} workout match right now.`;
        $("#heroText").textContent = getDailyWorkoutNoMatchMessage(selectedFocus, "below");
        setDashboardWorkoutAction(null);
      }
      $("#heroEquipment").textContent = appData.mode === "home" ? "⌂ At home" : "▦ At the gym";
      if (render) {
        renderDailyPlan();
        renderBeginnerPage();
      }
      return;
      }
    const goalLabel = { balanced: "balanced", cardio: "cardio", strength: "strength", mobility: "mobility" }[recommended.focus] || "balanced";
    const levelMeta = getLevelPlanMeta(planLevel);
    const prefix = `Your ${levelMeta.label.toLowerCase()} plan is ready.`;

    setDashboardWorkoutAction(recommended, workoutSelection.scheduledSessionId);
    $("#heroTitle").innerHTML = `${prefix}<br/><span style="font-size:0.75em;display:block;margin-top:6px;">${recommended.title}</span>`;
    $("#heroText").textContent = workoutSelection.scheduledSessionId
      ? `${recommended.description} Scheduled for today: ${recommended.duration}-minute ${goalLabel} workout.`
      : `Start with ${recommended.title}. This ${recommended.duration}-minute ${goalLabel} session is designed for ${levelMeta.label.toLowerCase()} progress and a steady, realistic challenge.`;
    const equipmentLabel = recommended.equipment || "Equipment varies";
    $("#heroEquipment").textContent = `${recommended.location === "home" ? "⌂" : "▦"} ${equipmentLabel}`;
    if (notify) showToast(`Your ${levelMeta.label.toLowerCase()} plan is ready. Start with ${recommended.title}.`);
    if (render) {
      renderDailyPlan();
      renderBeginnerPage();
    }
  }
  $$(".mode-option").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
  function exercisePhotoHTML(imageId, frame, contextName, wrapperClass = "") {
    const imageUrl = getExerciseImagePath(imageId, frame);
    const fallbackUrl = getExerciseImageUrl(imageId, frame);
    const imageName = EXERCISE_IMAGE_NAMES[imageId];
    const unavailable = !imageUrl;
    const alt = unavailable
      ? `No matching exercise demonstration is available for ${contextName}.`
      : `${imageName} demonstration, frame ${frame + 1}.`;

    return `<span class="exercise-photo-frame ${escapeHTML(wrapperClass)}${unavailable ? " is-unavailable" : ""}">
      <img class="exercise-db-photo" src="${escapeHTML(imageUrl || EXERCISE_FALLBACK_IMAGE)}" alt="${escapeHTML(alt)}"
        data-exercise-name="${escapeHTML(contextName)}" data-source-url="${escapeHTML(fallbackUrl || "")}"
        data-source-fallback-applied="${unavailable}" data-fallback-applied="${unavailable}" loading="lazy"
        decoding="async" />
      <span class="exercise-photo-label" aria-hidden="true">${unavailable ? "Demo image unavailable" : "Exercise demonstration"}</span>
    </span>`;
  }

  document.addEventListener("error", (event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;

    if (image.classList.contains("workout-card-image") || image.classList.contains("workout-feature-image")) {
      image.hidden = true;
      image.parentElement?.classList.remove("has-workout-image");
      return;
    }

    if (!image.classList.contains("exercise-db-photo") || image.dataset.fallbackApplied === "true") return;

    if (image.dataset.sourceFallbackApplied !== "true" && image.dataset.sourceUrl) {
      image.dataset.sourceFallbackApplied = "true";
      image.src = image.dataset.sourceUrl;
      return;
    }

    image.dataset.fallbackApplied = "true";
    image.src = EXERCISE_FALLBACK_IMAGE;
    image.alt = `Demonstration image unavailable for ${image.dataset.exerciseName}.`;
    const frame = image.closest(".exercise-photo-frame");
    frame?.classList.add("is-unavailable");
    const label = frame?.querySelector(".exercise-photo-label");
    if (label) label.textContent = "Demo image unavailable";
  }, true);

  function workoutCard(w) {
    const focusLabel = w.focus ? w.focus.charAt(0).toUpperCase() + w.focus.slice(1) : "";
    const imagePath = getWorkoutImagePath(w.id);
    return `<article class="workout-card">
      <div class="workout-card-art ${escapeHTML(w.art)}${imagePath ? " has-workout-image" : ""}">
        <span class="big-emoji" aria-hidden="true">${escapeHTML(w.emoji)}</span>
        ${imagePath ? `<img class="workout-card-image" src="${escapeHTML(imagePath)}" alt="${escapeHTML(w.title)} workout image" loading="lazy" decoding="async" />` : ""}
        <span class="duration-tag">◷ ${escapeHTML(w.duration)} MIN</span>
      </div>
      <div class="workout-card-body">
        <div class="card-tags">
          <span class="mini-tag">${w.location === "home" ? "⌂ At home" : "▦ At the gym"}</span>
          <span class="mini-tag">${escapeHTML(w.level)}</span>
          ${focusLabel ? `<span class="mini-tag workout-focus">${escapeHTML(focusLabel)} focus</span>` : ""}
        </div>
        <h3>${escapeHTML(w.title)}</h3>
        <p>${escapeHTML(w.description)}</p>
        <div class="card-bottom">
          <span title="Equipment">${escapeHTML(w.equipment)}</span>
          <button type="button" data-start-workout="${escapeHTML(w.id)}">View plan <span aria-hidden="true">↗</span></button>
        </div>
      </div>
    </article>`;
  }
  function renderWorkouts() { const q = ($("#workoutSearch")?.value || "").trim().toLowerCase(); const filtered = workouts.filter(w => (currentFilter === "all" || w.location === currentFilter) && (`${w.title} ${w.description} ${w.equipment}`).toLowerCase().includes(q)); $("#workoutGrid").innerHTML = filtered.length ? filtered.map(workoutCard).join("") : `<div class="empty-state"><strong>No workouts found</strong><p>Try another search or filter.</p></div>`; $(".nav-count").textContent = String(filtered.length); }
  $$(".filter-tab").forEach(b => b.addEventListener("click", () => { currentFilter = b.dataset.filter; $$(".filter-tab").forEach(x => x.classList.toggle("active", x === b)); renderWorkouts(); }));
  $("#workoutSearch").addEventListener("input", renderWorkouts);
  function startWorkout(id, planLevel = appData.planLevel || appData.trainingLevel || "beginner", scheduledSessionId = null, plannedDuration = null) {
    const baseWorkout = workouts.find(x => x.id === id);
    if (!baseWorkout) return;
    const scheduledSession = scheduledSessionId
      ? getScheduledWorkoutSession(appData.trainingPlan, scheduledSessionId, id)
      : null;
    if (scheduledSessionId && !scheduledSession) {
      showToast("This scheduled workout is no longer available.");
      return;
    }
    selectedScheduledSessionId = scheduledSessionId;
    selectedWorkoutPlanLevel = normalizeTrainingLevel(planLevel);
    showWorkoutPlan(createWorkoutDurationVariant(baseWorkout, scheduledSession?.plannedDuration || plannedDuration));
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-start-workout]"); if (b) startWorkout(b.dataset.startWorkout, b.dataset.planLevel, b.dataset.scheduledSessionId, Number(b.dataset.plannedDuration) || null); });
  function renderTutorialLibrary(query = "", listSelector = "#tutorialList", limit = 0) {
    const list = $(listSelector);
    if (!list) return;
    const normalizedQuery = query.trim().toLowerCase();
    const matches = tutorials.map((tutorial, index) => ({ tutorial, index }))
      .filter(({ tutorial }) => `${tutorial.name} ${tutorial.level} ${tutorial.intro}`.toLowerCase().includes(normalizedQuery));
    const visibleMatches = limit ? matches.slice(0, limit) : matches;

    list.innerHTML = visibleMatches.map(({ tutorial, index }) => {
      const image = getTutorialImageFrames(tutorial.name)[0];
      return `<button class="tutorial-item ${index === selectedTutorial ? "selected" : ""}" data-tutorial="${index}"><span class="tutorial-item-icon">${exercisePhotoHTML(image?.id || null, image?.frame ?? 0, tutorial.name)}</span><span><strong>${tutorial.name}</strong><small>${tutorial.level}</small></span><span class="arrow">↗</span></button>`;
    }).join("");
    if (listSelector === "#tutorialList") $("#tutorialEmptyState").hidden = matches.length > 0;
  }

  function renderTutorials() {
    const tutorial = tutorials[selectedTutorial];
    const imageFrames = getTutorialImageFrames(tutorial.name);
    const visibleImages = imageFrames.length ? imageFrames : [{ id: null, frame: 0 }];
    $("#tutorialFeature").innerHTML = `<div class="exercise-demonstrations${visibleImages.length === 1 ? " single" : ""}" role="group" aria-label="Exercise demonstration images">${visibleImages.map((image) => exercisePhotoHTML(image.id, image.frame, tutorial.name, "exercise-demonstration")).join("")}</div><span class="pill pill-light">${tutorial.level.toUpperCase()}</span><h2>${tutorial.name}</h2><p>${tutorial.intro}</p><div class="tutorial-cues">${tutorial.cues.map(cue => `<div class="tutorial-cue"><span>✓</span><span>${cue}</span></div>`).join("")}</div><p style="margin-top:16px;font-size:10px;color:#f1c9a9"><strong>Watch out:</strong> ${tutorial.avoid}</p><p style="font-size:10px;color:#c4d7ca"><strong>Easier option:</strong> ${tutorial.easier}</p>`;
    $("#tutorialLibraryTitle").textContent = `Exercise dictionary · ${tutorials.length} guides`;
    renderTutorialLibrary($("#tutorialSearch")?.value || "");
    renderTutorialLibrary("", "#tutorialPreviewList", 6);
  }

  function closeTutorialLibrary() {
    const modal = $("#tutorialLibraryModal");
    hideAccessibleModal(modal);
  }

  $("#openTutorialLibrary").addEventListener("click", () => {
    const modal = $("#tutorialLibraryModal");
    $("#tutorialSearch").value = "";
    renderTutorialLibrary();
    showAccessibleModal(modal, $("#tutorialSearch"), closeTutorialLibrary);
  });
  $("#closeTutorialLibrary").addEventListener("click", closeTutorialLibrary);
  $("#tutorialLibraryModal").addEventListener("click", (event) => {
    if (event.target === $("#tutorialLibraryModal")) closeTutorialLibrary();
  });
  $("#tutorialSearch").addEventListener("input", (event) => renderTutorialLibrary(event.target.value));
  document.addEventListener("click", e => {
    const tutorialButton = e.target.closest("[data-tutorial]");
    if (tutorialButton) {
      selectedTutorial = Number(tutorialButton.dataset.tutorial);
      renderTutorials();
      if (tutorialButton.closest("#tutorialLibraryModal")) closeTutorialLibrary();
    }
  });
  function renderDailyPlan() {
    const container = $("#dailyPlan");
    if (!container) return;

    const dailyDisplay = getDailyTrainingPlanDisplay(appData.trainingPlan);
    const workout = dailyDisplay.workout;
    const isScheduledForToday = dailyDisplay.type === "workout";
    const title = isScheduledForToday || dailyDisplay.type === "upcoming"
      ? workout?.title || "No suitable workout available"
      : dailyDisplay.type === "completed"
        ? `${workout?.title || "Workout"} completed`
        : dailyDisplay.type === "rest"
          ? "Rest and recover"
          : "No workout scheduled";
    const description = isScheduledForToday
      ? workout.description
      : dailyDisplay.type === "completed"
        ? "Today's scheduled workout is complete. Your workout remains in your schedule and history."
        : dailyDisplay.type === "rest"
          ? "Today is a scheduled rest day. Take time to rest and recover."
          : dailyDisplay.type === "upcoming"
            ? `Upcoming workout scheduled for ${formatDate(dailyDisplay.session.date)}.`
            : "There is no scheduled workout for today or the upcoming days.";
    const steps = isScheduledForToday ? workout.moves : [];
    const nextWorkoutSummary = dailyDisplay.nextWorkoutSession && dailyDisplay.nextWorkout
      && ["completed", "rest"].includes(dailyDisplay.type)
      ? `<p class="daily-plan-upcoming">Next workout: ${escapeHTML(dailyDisplay.nextWorkout.title)} · ${escapeHTML(formatDate(dailyDisplay.nextWorkoutSession.date))}</p>`
      : "";
    const startWorkoutChoice = isScheduledForToday
      ? workout
      : ["rest", "completed"].includes(dailyDisplay.type)
        ? null
        : createWorkoutDurationVariant(getDailyRecommendedWorkout(
        appData.planLevel || appData.trainingLevel || "beginner",
        appData.mode,
        appData.planFocus || appData.goal || "balanced",
        appData
      ), appData.sessionLength);
    const scheduleLabel = {
      workout: "TODAY'S SCHEDULE",
      completed: "COMPLETED TODAY",
      rest: "REST DAY",
      upcoming: "UPCOMING WORKOUT",
      unavailable: "TODAY'S PLAN"
    }[dailyDisplay.type];
    const planSummary = dailyDisplay.type === "workout"
      ? `${workout.duration} min · Scheduled for today`
      : dailyDisplay.type === "completed"
        ? "Completed"
        : dailyDisplay.type === "rest"
          ? "Rest and recover"
          : dailyDisplay.type === "upcoming"
            ? `Scheduled for ${formatDate(dailyDisplay.session.date)}`
            : "No session scheduled";

    const focusLabels = [
      { value: "balanced", label: "Balanced" },
      { value: "cardio", label: "Cardio" },
      { value: "strength", label: "Strength" },
      { value: "mobility", label: "Mobility" }
    ];

    container.innerHTML = `
      <div class="plan-header">
        <div>
          <p class="eyebrow">${scheduleLabel}</p>
          <h3>${escapeHTML(title)}</h3>
        </div>
        <span class="plan-tag">${escapeHTML(planSummary)}</span>
      </div>
      <div class="plan-focus-group">
        ${focusLabels.map((item) => `<button class="plan-focus ${appData.planFocus === item.value ? "active" : ""}" data-plan-focus="${item.value}" aria-pressed="${appData.planFocus === item.value}">${item.label}</button>`).join("")}
      </div>
      <p>${escapeHTML(description)}</p>
      ${steps.length
        ? `<ul class="plan-steps">${steps.map((step) => `<li>${escapeHTML(step)}</li>`).join("")}</ul>`
        : ""}
      ${nextWorkoutSummary}
      <div class="plan-footer">
        <strong>${isScheduledForToday ? `${workout.duration} min` : escapeHTML(planSummary)}</strong>
        ${isScheduledForToday
          ? `<button class="primary-button compact-plan" type="button" data-start-workout="${escapeHTML(workout.id)}" data-scheduled-session-id="${escapeHTML(dailyDisplay.session.id)}">Start workout <span aria-hidden="true">↗</span></button>`
          : dailyDisplay.type === "rest"
            ? '<span class="plan-unavailable">Rest day</span>'
            : dailyDisplay.type === "completed"
              ? '<span class="plan-unavailable">Workout complete</span>'
          : startWorkoutChoice
            ? `<button class="primary-button compact-plan" type="button" data-start-workout="${escapeHTML(startWorkoutChoice.id)}" data-planned-duration="${startWorkoutChoice.duration}">Start workout <span aria-hidden="true">↗</span></button>`
            : `<span class="plan-unavailable">${escapeHTML(getDailyWorkoutNoMatchMessage(appData.planFocus || appData.goal || "balanced"))}</span>`}
      </div>
    `;
    $$("[data-plan-focus]").forEach((button) => {
      const isSelected = button.dataset.planFocus === (appData.planFocus || "balanced");
      button.classList.toggle("active", isSelected);
      button.setAttribute("aria-pressed", String(isSelected));
    });
  }

  function setPlanFocus(focus) {
    const previousPreferences = appData.canonicalPreferences
      ? JSON.parse(JSON.stringify(appData.canonicalPreferences))
      : null;
    const previousDailyPlan = appData.dailyPlan;
    Object.assign(appData, updateCanonicalPreferences(appData, { focus }));
    appData.dailyPlan = buildDailyPlan(appData.mode, appData.planFocus, { goal: appData.goal });
    if (!saveData()) {
      if (previousPreferences) {
        Object.assign(appData, updateCanonicalPreferences(appData, previousPreferences));
      }
      appData.dailyPlan = previousDailyPlan;
      showToast("Your workout focus could not be saved.");
      return;
    }
    showBeginnerPlanReady();
    renderDailyPlan();
  }

  function renderWorkoutHistory() {
    const allLogs = Array.isArray(appData.logs) ? appData.logs : [];
    const searchInput = $("#historySearch");
    const locationFilter = $("#historyLocationFilter");
    const feelingFilter = $("#historyFeelingFilter");
    const sortOrder = $("#historySortOrder");
    const clearFiltersButton = $("#clearHistoryFilters");
    const historyNoMatch = $("#historyNoMatch");
    const logRows = $("#logRows");
    const logCards = $("#logCards");
    const emptyLog = $("#emptyLog");
    const tableWrap = $(".table-wrap");

    if (feelingFilter) {
      const feelingsByKey = new Map();
      allLogs.forEach((log) => {
        const feeling = String(log.feeling || "Good").trim() || "Good";
        const key = feeling.toLowerCase();
        if (!feelingsByKey.has(key)) feelingsByKey.set(key, feeling);
      });
      const feelings = [...feelingsByKey.values()]
        .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }));
      const nextValues = ["all", ...feelings];
      const currentValues = Array.from(feelingFilter.options, (option) => option.value);
      const optionsChanged = currentValues.length !== nextValues.length
        || currentValues.some((value, index) => value !== nextValues[index]);
      if (optionsChanged) {
        const selectedFeeling = feelingFilter.value;
        feelingFilter.innerHTML = `<option value="all">All feelings</option>${feelings.map((feeling) => `
          <option value="${escapeHTML(feeling)}">${escapeHTML(feeling)}</option>
        `).join("")}`;
        feelingFilter.value = nextValues.includes(selectedFeeling) ? selectedFeeling : "all";
      }
    }

    const filters = {
      search: searchInput?.value || "",
      location: locationFilter?.value || "all",
      feeling: feelingFilter?.value || "all",
      sort: sortOrder?.value || "newest"
    };
    const visibleLogs = getFilteredWorkoutLogs(allLogs, filters);
    const viewState = getWorkoutHistoryViewState(allLogs, visibleLogs);
    const historyEntries = visibleLogs.map((log) => {
      const name = escapeHTML(log.name);
      const date = formatDate(log.date);
      const location = escapeHTML(locationLabel(log.location));
      const duration = `${Number(log.duration)} min`;
      const feeling = escapeHTML(log.feeling);
      const exerciseSummary = getWorkoutHistoryExerciseSummary(log);
      const renderedExerciseSummary = escapeHTML(exerciseSummary || "—");
      return {
        row: `
          <tr>
            <td>${name}</td>
            <td>${date}</td>
            <td><span class="location-pill">${location}</span></td>
            <td>${duration}</td>
            <td><span class="feeling-dot"></span>${feeling}</td>
            <td>${renderedExerciseSummary}</td>
            <td>
              <div class="table-actions">
                <button type="button" class="table-action details" data-view-log="${log.id}">View details</button>
                <button type="button" class="table-action edit" data-edit-log="${log.id}">Correct</button>
                <button type="button" class="table-action delete" data-delete-log="${log.id}">Delete</button>
              </div>
            </td>
          </tr>`,
        card: `
          <article class="history-card" role="listitem">
            <div class="history-card-header">
              <div class="history-card-title">
                <h3>${name}</h3>
                <span class="location-pill">${location}</span>
              </div>
              <div class="history-card-duration">
                <strong>${duration}</strong>
                <span>Duration</span>
              </div>
            </div>
            <div class="history-card-meta">
              <div><span class="history-card-label">Completed</span><time datetime="${escapeHTML(log.date)}">${date}</time></div>
              <div><span class="history-card-label">Feeling</span><span class="history-card-feeling"><span class="feeling-dot"></span>${feeling}</span></div>
            </div>
            <div class="history-card-exercise">
              <span class="history-card-label">Exercises</span>
              <p>${exerciseSummary ? renderedExerciseSummary : "No exercise details recorded."}</p>
            </div>
            <div class="history-card-actions">
              <button type="button" class="table-action details" data-view-log="${log.id}" aria-label="View details for ${name}">View details</button>
              <button type="button" class="table-action edit" data-edit-log="${log.id}" aria-label="Correct ${name}">Correct</button>
              <button type="button" class="table-action delete" data-delete-log="${log.id}" aria-label="Delete ${name}">Delete</button>
            </div>
          </article>`
      };
    });

    if (logRows) logRows.innerHTML = historyEntries.map((entry) => entry.row).join("");
    if (logCards) logCards.innerHTML = historyEntries.map((entry) => entry.card).join("");
    if (emptyLog) emptyLog.style.display = viewState === "empty" ? "block" : "none";
    if (historyNoMatch) historyNoMatch.hidden = viewState !== "no-matches";
    if (tableWrap) tableWrap.style.display = viewState === "results" ? "block" : "none";
    if (clearFiltersButton) {
      const hasActiveFilters = Boolean(filters.search.trim()
        || filters.location !== "all"
        || filters.feeling !== "all"
        || filters.sort !== "newest");
      clearFiltersButton.hidden = !hasActiveFilters || viewState === "no-matches";
    }
  }

  function clearWorkoutHistoryFilters() {
    $("#historySearch").value = "";
    $("#historyLocationFilter").value = "all";
    $("#historyFeelingFilter").value = "all";
    $("#historySortOrder").value = "newest";
    renderWorkoutHistory();
  }

  function openWorkoutDetails(logId) {
    const log = appData.logs.find((item) => Number(item.id) === Number(logId));
    const details = getWorkoutHistoryDetails(log);
    if (!log || !details) {
      showToast("This workout is no longer in your history. Refresh and try again.");
      return;
    }

    $("#workoutDetailsName").textContent = details.name;
    $("#workoutDetailsDate").textContent = formatDate(details.date);
    $("#workoutDetailsDuration").textContent = details.duration === null ? "Not recorded" : `${details.duration} min`;
    $("#workoutDetailsLocation").textContent = details.location;
    $("#workoutDetailsFeeling").textContent = details.feeling;
    $("#workoutDetailsNotes").textContent = details.notes;
    $("#workoutDetailsNotesSection").hidden = !details.notes;
    $("#workoutDetailsExerciseList").innerHTML = details.exercises.map((exercise) => `
      <article class="workout-detail-exercise">
        <h4>${escapeHTML(exercise.name)}</h4>
        <div class="workout-detail-exercise-measures">
          <span>${exercise.sets} ${exercise.sets === 1 ? "set" : "sets"}</span>
          <span>${exercise.reps} ${exercise.reps === 1 ? "rep" : "reps"} per set</span>
          ${exercise.weight > 0 ? `<span>${exercise.weight} ${exercise.weightUnit}</span>` : ""}
        </div>
        ${exercise.notes ? `<p>${escapeHTML(exercise.notes)}</p>` : ""}
      </article>
    `).join("");
    const exerciseEmpty = $("#workoutDetailsExerciseEmpty");
    const exerciseRecorded = $("#workoutDetailsExerciseRecorded");
    exerciseEmpty.hidden = details.exercises.length > 0;
    exerciseRecorded.hidden = details.exercises.length === 0;

    const modal = $("#workoutDetailsModal");
    modal.querySelector("[data-detail-edit]").dataset.detailEdit = String(log.id);
    modal.querySelector("[data-detail-delete]").dataset.detailDelete = String(log.id);
    showAccessibleModal(modal, $("#closeWorkoutDetails"), closeWorkoutDetailsModal);
  }

  function closeWorkoutDetailsModal(restoreFocus = true) {
    hideAccessibleModal($("#workoutDetailsModal"), restoreFocus);
  }

  function handleDeleteWorkoutLog(logId, focusHistory = false, closeDetails = false) {
    if (!storageAvailable) {
      showToast("Storage is unavailable. This workout cannot be deleted.");
      return false;
    }
    if (!window.confirm("Delete this workout from history? This cannot be undone.")) return false;
    if (closeDetails) closeWorkoutDetailsModal(false);
    const result = deleteWorkoutLogFromState(appData, logId, saveData);
    if (!result.success) {
      if (result.error === "missing-log") showToast("This workout is no longer in your history. Refresh and try again.");
      renderProgress();
      if (focusHistory) $("#historySearch").focus();
      return false;
    }
    renderProgress();
    renderDailyPlan();
    renderBeginnerPage();
    showToast("Workout removed.");
    if (focusHistory) $("#historySearch").focus();
    return true;
  }

  function renderExerciseProgressPanel(focusTarget = null) {
    const performanceSnapshot = $("#performanceSnapshot");
    if (!performanceSnapshot) return;

    const performance = buildPerformanceSnapshot(appData.logs);
    const historyGroups = buildExerciseProgressHistory(appData.logs);
    const historyByKey = new Map(historyGroups.map((group) => [group.key, group]));
    const snapshotKeys = new Set(performance.movements.map((item) => item.movement.trim().toLowerCase()));
    const summaries = [
      ...performance.movements,
      ...historyGroups
        .filter((group) => !snapshotKeys.has(group.key))
        .map((group) => {
          const latest = group.history[group.history.length - 1];
          const previous = latest.weight !== null
          ? [...group.history].reverse().find((entry) => entry.date < latest.date
              && entry.weight !== null && entry.weightUnit === latest.weightUnit)
            : null;
          return {
            movement: group.movement,
            sets: latest.sets,
            reps: latest.reps,
            weight: latest.weight || 0,
            weightUnit: latest.weightUnit || "kg",
            date: latest.date,
            previousWeight: previous ? previous.weight : null,
            recordCount: group.recordCount
          };
        })
    ];
    if (!historyByKey.has(selectedExerciseProgressKey)) selectedExerciseProgressKey = "";

    if (!performance.movementCount) {
      performanceSnapshot.innerHTML = appData.archivedActivity.length
        ? `<p class="performance-empty">Workout totals and dates are preserved, but exercise details from cleared logs cannot be shown here.</p>`
        : `<p class="performance-empty">Add an exercise, sets, and reps when logging a session to see your training progress here. Tracking is optional.</p>`;
      return;
    }

    const visibleSummaries = exerciseProgressExpanded ? summaries : summaries.slice(0, 4);
    const selected = historyByKey.get(selectedExerciseProgressKey);
    const chart = selected ? buildExerciseWeightCharts(selected.history, selected.movement) : null;
    const historyMarkup = selected
      ? `<section class="exercise-progress-details" id="selectedExerciseDetails" aria-live="polite">
          <div class="exercise-progress-details-heading">
            <div><h3>${escapeHTML(selected.movement)}</h3><p>${selected.recordCount} distinct workout ${selected.recordCount === 1 ? "session" : "sessions"}</p></div>
          </div>
          <ol class="exercise-progress-history">
            ${selected.history.map((entry, index) => {
              const isNewest = index === selected.history.length - 1;
              const recordedWeight = entry.weight !== null ? `${entry.weight} ${entry.weightUnit}` : "";
              return `<li class="exercise-progress-history-entry${isNewest ? " is-newest" : ""}">
                <div class="exercise-progress-history-date"><strong>${escapeHTML(formatDate(entry.date))}</strong>${isNewest ? '<span>Newest</span>' : ""}</div>
                <p>${entry.sets} ${entry.sets === 1 ? "set" : "sets"} × ${entry.reps} ${entry.reps === 1 ? "rep" : "reps"}${recordedWeight ? ` · ${escapeHTML(recordedWeight)}` : ""}</p>
                ${entry.notes ? `<p class="exercise-progress-entry-notes">${escapeHTML(entry.notes)}</p>` : ""}
              </li>`;
            }).join("")}
          </ol>
          <div class="exercise-progress-charts" aria-label="Recorded exercise weight history">
            ${chart.charts.map((unitChart) => unitChart.markup).join("")}
            ${chart.message ? `<p class="performance-empty">${escapeHTML(chart.message)}</p>` : ""}
          </div>
        </section>`
      : `<div class="exercise-progress-details exercise-progress-details-empty" id="selectedExerciseDetails" aria-live="polite">Select an exercise to view its recorded history.</div>`;

    performanceSnapshot.innerHTML = `
      <div class="performance-totals">
        <span>${performance.movementCount} movement${performance.movementCount === 1 ? "" : "s"} tracked</span>
        <span>${performance.totalSets} sets · ${performance.totalReps} reps logged</span>
      </div>
      <div class="performance-movements" role="group" aria-label="Recorded exercises, ordered by most recent activity">
        ${visibleSummaries.map((item) => {
          const key = item.movement.trim().toLowerCase();
          const load = item.weight > 0 ? ` · ${item.weight} ${item.weightUnit}` : "";
          const change = item.previousWeight !== null && item.weight > item.previousWeight
            ? " · Load increased"
            : item.previousWeight !== null && item.weight < item.previousWeight
              ? " · Load adjusted"
              : "";
          const isSelected = selectedExerciseProgressKey === key;
          return `<button type="button" class="performance-movement${isSelected ? " is-selected" : ""}" data-exercise-progress-select="${escapeHTML(key)}" aria-pressed="${isSelected}" aria-controls="selectedExerciseDetails" aria-label="Select ${escapeHTML(item.movement)}, recorded in ${item.recordCount} ${item.recordCount === 1 ? "workout session" : "workout sessions"}">
            <strong>${escapeHTML(item.movement)}</strong>
            <span>${item.sets} × ${item.reps} reps${escapeHTML(load)}</span>
            <small>${escapeHTML(formatDate(item.date))}${escapeHTML(change)}</small>
            <small class="performance-session-count">${item.recordCount} ${item.recordCount === 1 ? "session" : "sessions"}</small>
          </button>`;
        }).join("")}
      </div>
      ${summaries.length > 4
        ? `<div class="performance-list-controls"><button type="button" class="secondary-button" data-exercise-progress-toggle aria-expanded="${exerciseProgressExpanded}" aria-controls="performanceExerciseList">${exerciseProgressExpanded ? "Show Less" : "View All Exercises"}</button></div>`
        : ""}
      ${appData.archivedActivity.length
        ? '<p class="performance-empty">Exercise details from cleared logs are not included in this movement breakdown.</p>'
        : ""}
      ${historyMarkup}
    `;

    const movementList = performanceSnapshot.querySelector(".performance-movements");
    if (movementList) movementList.id = "performanceExerciseList";
    if (focusTarget?.type === "toggle") {
      performanceSnapshot.querySelector("[data-exercise-progress-toggle]")?.focus();
    } else if (focusTarget?.type === "selection") {
      [...performanceSnapshot.querySelectorAll("[data-exercise-progress-select]")]
        .find((button) => button.dataset.exerciseProgressSelect === focusTarget.key)
        ?.focus();
    }
  }

  function renderProgress({ preserveTrainingPlan = false } = {}) {
    if (!preserveTrainingPlan) syncTrainingProfile();
    renderLevelPlan({ markPastSessions: !preserveTrainingPlan });
    updateLevelProgressMeter();
    const s = getStats(appData.logs, new Date(), appData.archivedActivity);
    const statSessions = $("#statSessions");
    const statMinutes = $("#statMinutes");
    const statStreak = $("#statStreak");
    const sessionBar = $("#sessionBar");
    const progressTotal = $("#progressTotal");
    const progressTime = $("#progressTime");
    const progressLevelName = $("#progressLevelName");
    const progressLevelMeta = $("#progressLevelMeta");
    const progressLevelMessage = $("#progressLevelMessage");
    const levelChangeSuggestion = $("#levelChangeSuggestion");
    const goalCount = $("#goalCount");
    const goalBar = $("#goalBar");
    const goalMessage = $("#goalMessage");
    const insightGrid = $("#insightGrid");
    const dashboardInsight = $("#dashboardInsight");
    const weeklySummary = $("#weeklySummary");
    const weeklyActivityChart = $("#weeklyActivityChart");
    const recoveryStatus = $("#recoveryStatus");
    const habitSummary = $("#habitSummary");
    const habitCalendar = $("#habitCalendar");
    const achievementGrid = $("#achievementGrid");
    const exportHistoryButton = $("#exportHistory");
    const clearHistoryButton = $("#clearHistory");
    const milestone = buildMilestoneStatus(appData.logs, new Date(), appData.archivedActivity);
    const milestoneCount = $("#milestoneCount");
    const milestoneTarget = $("#milestoneTarget");
    const milestoneBar = $("#milestoneBar");
    const milestoneMessage = $("#milestoneMessage");
    renderFitnessAssessment();

    if (statSessions) statSessions.innerHTML = `${s.week} <small>/ 3</small>`;
    if (statMinutes) statMinutes.innerHTML = `${s.minutes} <small>min</small>`;
    if (statStreak) statStreak.innerHTML = `${calculateStreak(appData.logs, new Date(), appData.archivedActivity)} <small>days</small>`;
    if (sessionBar) sessionBar.style.width = `${Math.min((s.week / 3) * 100, 100)}%`;
    if (progressTotal) progressTotal.textContent = String(s.total);
    if (progressTime) progressTime.textContent = `${s.minutes} min`;

    const levelMeta = getLevelProgressMeta();
    const levelName = getTrainingLevelLabel(levelMeta.level);
    if (progressLevelName) progressLevelName.textContent = levelName;
    if (progressLevelMeta) progressLevelMeta.textContent = levelMeta.label;
    if (progressLevelMessage) progressLevelMessage.textContent = appData.fitnessAssessment
      ? "Your assessment guides your plan level. Workout duration or session count alone never changes it."
      : "Complete an optional self-assessment to set your plan level. Workout duration or session count alone never changes it.";
    if (levelChangeSuggestion) {
      levelChangeSuggestion.innerHTML = "";
    }

    if (goalCount) goalCount.textContent = String(Math.min(s.week, 3));
    if (goalBar) goalBar.style.width = `${Math.min((s.week / 3) * 100, 100)}%`;
    if (goalMessage) {
      goalMessage.textContent = s.week >= 3
        ? "You reached your weekly goal — lovely work. Remember that recovery matters, too."
        : `${3 - s.week} more ${3 - s.week === 1 ? "session" : "sessions"} to reach your gentle weekly goal. Any duration counts.`;
    }
    if (weeklySummary || weeklyActivityChart) {
      const weekly = buildWeeklySummary(appData.logs, new Date(), appData.archivedActivity);
      const weekRange = getLocalWeekRange();
      const weekStart = parseLocalDateKey(weekRange.start);
      const validLogs = getWorkoutActivityRecords(appData.logs, appData.archivedActivity);
      const weekLogs = validLogs
        .filter((log) => log.date >= weekRange.start && log.date < weekRange.end);
      const todayKey = getLocalDateKey(new Date());
      const dailyActivity = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(weekStart);
        date.setDate(date.getDate() + index);
        const dateKey = getLocalDateKey(date);
        const minutes = weekLogs
          .filter((log) => log.date === dateKey)
          .reduce((total, log) => total + Number(log.duration), 0);
        return {
          dateKey,
          label: date.toLocaleDateString(undefined, { weekday: "short" }),
          weekday: date.toLocaleDateString(undefined, { weekday: "long" }),
          minutes,
          isToday: dateKey === todayKey
        };
      });
      const maxDailyMinutes = Math.max(...dailyActivity.map((day) => day.minutes), 0);
      const averageDailyMinutes = Math.round(weekly.minutes / 7);
      const hasWorkoutHistory = validLogs.length > 0;
      const emptyChartState = weekLogs.length
        ? ""
        : `<div class="weekly-chart-empty">
            <span class="weekly-chart-empty-mark" aria-hidden="true">✦</span>
            <div>
              <strong>${hasWorkoutHistory ? "A fresh week starts here" : "Your week starts here"}</strong>
              <span>${hasWorkoutHistory ? "No sessions in this week yet. Your history is still here." : "Log a workout to see your activity build."}</span>
            </div>
          </div>`;
      if (weeklySummary) weeklySummary.innerHTML = `
        <div class="weekly-summary-header">
          <div>
            <p class="eyebrow">WEEKLY SNAPSHOT</p>
            <h2>${escapeHTML(weekly.headline)}</h2>
          </div>
          <span class="summary-badge">${escapeHTML(weekly.focus)}</span>
        </div>
        <div class="weekly-summary-grid">
          <div><strong>${weekly.sessions}</strong><span>sessions</span></div>
          <div><strong>${weekly.minutes}</strong><span>minutes</span></div>
          <div><strong>${weekly.avgSession}</strong><span>avg / session</span></div>
          <div><strong>${weekly.streak}</strong><span>day streak</span></div>
        </div>
        <p>${escapeHTML(weekly.note)}</p>
      `;
      if (weeklyActivityChart) weeklyActivityChart.innerHTML = `
        <div class="weekly-activity-block">
          <div class="weekly-activity-heading">
            <div class="weekly-activity-title">
              <span class="weekly-activity-kicker">WEEKLY ACTIVITY</span>
              <strong>Minutes in motion</strong>
            </div>
            <div class="weekly-activity-metrics" aria-label="Weekly workout minutes">
              <div><strong>${weekly.minutes}</strong><span>total min</span></div>
              <div><strong>${averageDailyMinutes}</strong><span>daily avg · 7 days</span></div>
            </div>
          </div>
          ${emptyChartState}
          <div class="weekly-activity-chart" role="group" aria-label="Workout minutes by day this week">
            ${dailyActivity.map((day, index) => {
              const height = maxDailyMinutes > 0 ? Math.max((day.minutes / maxDailyMinutes) * 100, day.minutes > 0 ? 6 : 0) : 0;
              const tooltipDate = `${day.weekday}, ${formatDate(day.dateKey)}`;
              const tooltip = `${tooltipDate} · ${Math.round(day.minutes)} workout minutes`;
              return `<div class="activity-day${day.isToday ? " is-today" : ""}${day.minutes > 0 ? " has-activity" : ""}" role="img" tabindex="0" aria-label="${escapeHTML(tooltip)}" style="--bar-index:${index}">
                <span class="activity-value">${Math.round(day.minutes)}<span class="activity-value-unit"> min</span></span>
                <div class="activity-track" aria-hidden="true"><i style="height:${height}%"></i></div>
                <span class="activity-day-label">${escapeHTML(day.label)}</span>
                <span class="activity-tooltip" aria-hidden="true">
                  <strong>${escapeHTML(tooltipDate)}</strong>
                  <span>${Math.round(day.minutes)} workout minutes</span>
                </span>
              </div>`;
            }).join("")}
          </div>
        </div>
      `;
    }
    if (recoveryStatus) {
      const recovery = buildRecoveryStatus(appData.logs, new Date(), appData.archivedActivity);
      recoveryStatus.innerHTML = `
        <div class="recovery-header">
          <div>
            <p class="eyebrow">RECOVERY CHECK</p>
            <h3>${escapeHTML(recovery.label)}</h3>
          </div>
          <span class="recovery-pill ${escapeHTML(recovery.status)}">${escapeHTML(recovery.status)}</span>
        </div>
        <p>${escapeHTML(recovery.suggestion)}</p>
        <small>${escapeHTML(recovery.note)}</small>
      `;
    }
    if (milestoneCount) milestoneCount.textContent = String(milestone.totalSessions);
    if (milestoneTarget) milestoneTarget.textContent = `of ${milestone.nextTarget}`;
    if (milestoneBar) milestoneBar.style.width = `${Math.min(milestone.progress, 100)}%`;
    if (milestoneMessage) milestoneMessage.textContent = milestone.detail;
    if (habitSummary) {
      const calendar = buildHabitCalendar(appData.logs, new Date(), appData.archivedActivity);
      habitSummary.textContent = calendar.summary;
    }
    if (habitCalendar) {
      const calendar = buildHabitCalendar(appData.logs, new Date(), appData.archivedActivity);
      const monthLabel = new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const weekdayLabels = [
        { short: "Mon", full: "Monday" },
        { short: "Tue", full: "Tuesday" },
        { short: "Wed", full: "Wednesday" },
        { short: "Thu", full: "Thursday" },
        { short: "Fri", full: "Friday" },
        { short: "Sat", full: "Saturday" },
        { short: "Sun", full: "Sunday" }
      ];
      const calendarWeeks = [];
      for (let index = 0; index < calendar.days.length; index += 7) {
        calendarWeeks.push(calendar.days.slice(index, index + 7));
      }
      habitCalendar.innerHTML = `
        <table class="habit-calendar-table">
          <caption class="habit-calendar-sr-only">Workout activity for ${escapeHTML(monthLabel)}</caption>
          <thead>
            <tr class="habit-weekdays">
              ${weekdayLabels.map(({ short, full }) => `<th scope="col" aria-label="${full}">${short}</th>`).join("")}
            </tr>
          </thead>
          <tbody class="habit-month-grid">
            ${calendarWeeks.map((week) => `
              <tr>
                ${week.map((day) => {
                  const dateLabel = new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric"
                  });
                  const activityLabel = day.active
                    ? `${day.logCount} workout${day.logCount === 1 ? "" : "s"}`
                    : "No workout";
                  const monthContext = day.isCurrentMonth ? "" : ", outside the displayed month";
                  return `
                    <td>
                      <div class="habit-cell ${day.active ? "active" : ""} ${day.isCurrentMonth ? "current-month" : "other-month"}" title="${escapeHTML(`${day.longLabel}: ${activityLabel}`)}">
                        <span aria-hidden="true">${day.dayNumber}</span>
                        <span class="habit-calendar-sr-only">${escapeHTML(`${dateLabel}: ${activityLabel}${monthContext}`)}</span>
                      </div>
                    </td>
                  `;
                }).join("")}
              </tr>
            `).join("")}
          </tbody>
        </table>
      `;
    }
    if (achievementGrid) {
      const achievements = buildAchievementStatus(appData.logs, new Date(), appData.archivedActivity);
      achievementGrid.innerHTML = achievements.map((item) => `
        <article class="achievement-card ${item.unlocked ? "unlocked" : ""}">
          <div class="achievement-header">
            <span class="achievement-icon">${escapeHTML(item.icon)}</span>
            <div>
              <strong>${escapeHTML(item.title)}</strong>
              <small>${escapeHTML(item.description)}</small>
            </div>
          </div>
          <div class="achievement-track"><span style="width: ${Math.min((item.progress / item.target) * 100, 100)}%"></span></div>
          <div class="achievement-meta">
            <span>${escapeHTML(String(item.value))}/${escapeHTML(String(item.target))}</span>
            <span>${item.unlocked ? "Unlocked" : "In progress"}</span>
          </div>
        </article>
      `).join("");
    }
    const insightMarkup = buildProgressInsights(appData.logs, new Date(), appData.archivedActivity).map((item) => `
        <article class="insight-card">
          <span class="insight-label">${escapeHTML(item.label)}</span>
          <strong>${escapeHTML(item.value)}</strong>
          <p>${escapeHTML(item.detail)}</p>
        </article>
      `);
    if (insightGrid) insightGrid.innerHTML = insightMarkup.join("");
    if (dashboardInsight) dashboardInsight.innerHTML = insightMarkup[0] || "";
    renderExerciseProgressPanel();
    if (exportHistoryButton) exportHistoryButton.disabled = false;
    if (clearHistoryButton) clearHistoryButton.disabled = appData.logs.length === 0 || !storageAvailable;
    renderWorkoutHistory();
  }

  function createWorkoutSessionId() {
    let candidate = "";
    do {
      candidate = typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    } while (appData.logs.some((log) => log.sessionId === candidate));
    return candidate;
  }

  function createLogExerciseRow(exercise = {}) {
    const row = document.createElement("div");
    row.className = "log-exercise-entry";
    row.innerHTML = `
      <div class="log-exercise-entry-heading">
        <strong data-log-exercise-heading>Exercise</strong>
        <button type="button" class="log-exercise-remove" data-remove-log-exercise aria-label="Remove exercise">Remove</button>
      </div>
      <label>Exercise name <span class="log-exercise-field-meta">Required</span>
        <input type="text" data-log-exercise-name maxlength="60" placeholder="e.g. Goblet squat" autocomplete="off">
      </label>
      <div class="form-row log-exercise-measures">
        <label>Sets <span class="log-exercise-field-meta">Required</span>
          <input type="number" data-log-exercise-sets min="1" max="99" step="1" inputmode="numeric" placeholder="e.g. 3">
        </label>
        <label>Reps per set <span class="log-exercise-field-meta">Required</span>
          <input type="number" data-log-exercise-reps min="1" max="999" step="1" inputmode="numeric" placeholder="e.g. 8">
        </label>
      </div>
      <div class="form-row log-exercise-load">
        <label>Weight <span class="log-exercise-field-meta">Optional</span>
          <input type="number" data-log-exercise-weight min="0" max="9999" step="0.5" inputmode="decimal" placeholder="Optional">
        </label>
        <label>Unit <span class="log-exercise-field-meta">Optional</span>
          <select data-log-exercise-unit>
            <option value="kg">kg</option>
            <option value="lb">lb</option>
          </select>
        </label>
      </div>
      <label>Exercise notes <span class="log-exercise-field-meta">Optional</span>
        <textarea data-log-exercise-notes rows="2" maxlength="1000" placeholder="Optional notes for this movement"></textarea>
      </label>
    `;
    if (exercise.id !== undefined && exercise.id !== null) {
      row.dataset.exerciseId = String(exercise.id);
    }
    row.querySelector("[data-log-exercise-name]").value = String(exercise.name || "");
    row.querySelector("[data-log-exercise-sets]").value = exercise.sets ? String(exercise.sets) : "";
    row.querySelector("[data-log-exercise-reps]").value = exercise.reps ? String(exercise.reps) : "";
    row.querySelector("[data-log-exercise-weight]").value = exercise.weight ? String(exercise.weight) : "";
    row.querySelector("[data-log-exercise-unit]").value = exercise.weightUnit === "lb" ? "lb" : "kg";
    row.querySelector("[data-log-exercise-notes]").value = typeof exercise.notes === "string" ? exercise.notes : "";
    return row;
  }

  function updateLogExerciseRowLabels() {
    $$("#logExerciseList .log-exercise-entry").forEach((row, index) => {
      const exerciseLabel = `Exercise ${index + 1}`;
      row.querySelector("[data-log-exercise-heading]").textContent = exerciseLabel;
      row.querySelector("[data-remove-log-exercise]").setAttribute("aria-label", `Remove ${exerciseLabel}`);
    });
  }

  function renderLogExerciseRows(exercises = [], preserveEmptyRows = false) {
    const list = $("#logExerciseList");
    const recordedExercises = Array.isArray(exercises)
      ? exercises.filter((exercise) => exercise
        && typeof exercise === "object"
        && !Array.isArray(exercise)
        && (preserveEmptyRows || hasWorkoutExerciseContent(exercise)))
      : [];
    list.replaceChildren();
    recordedExercises.forEach((exercise) => {
      list.append(createLogExerciseRow(exercise));
    });
    updateLogExerciseRowLabels();
    $("#logExerciseEmptyState").hidden = recordedExercises.length > 0;
  }

  function collectLogExerciseValues() {
    return $$("#logExerciseList .log-exercise-entry").map((row) => {
      const weight = row.querySelector("[data-log-exercise-weight]").value.trim();
      const exercise = {
        name: row.querySelector("[data-log-exercise-name]").value.trim(),
        sets: row.querySelector("[data-log-exercise-sets]").value.trim(),
        reps: row.querySelector("[data-log-exercise-reps]").value.trim(),
        weight,
        weightUnit: row.querySelector("[data-log-exercise-unit]").value,
        notes: row.querySelector("[data-log-exercise-notes]").value.trim()
      };
      if (row.dataset.exerciseId) exercise.id = row.dataset.exerciseId;
      return exercise;
    });
  }

  function setLogValidationMessage(message = "") {
    const validationMessage = $("#logValidationMessage");
    validationMessage.textContent = message;
    validationMessage.hidden = !message;
  }

  function getCompletionDraftStorage() {
    try {
      return typeof localStorage === "undefined" ? null : localStorage;
    } catch {
      return null;
    }
  }

  function reportCompletionDraftFailure(error, message) {
    console.error("Could not update the temporary workout completion draft.", error);
    showToast(message);
  }

  function saveCompletionFormDraft() {
    const activeSession = appData.activeWorkoutSession;
    if (!completionDraftSessionId || logSessionId !== completionDraftSessionId
      || activeSession?.status !== "completed"
      || activeSession.sessionId !== completionDraftSessionId) {
      return true;
    }

    const exercises = $$("#logExerciseList .log-exercise-entry").map((row) => ({
      ...(row.dataset.exerciseId ? { id: row.dataset.exerciseId } : {}),
      name: row.querySelector("[data-log-exercise-name]").value,
      sets: row.querySelector("[data-log-exercise-sets]").value,
      reps: row.querySelector("[data-log-exercise-reps]").value,
      weight: row.querySelector("[data-log-exercise-weight]").value,
      weightUnit: row.querySelector("[data-log-exercise-unit]").value,
      notes: row.querySelector("[data-log-exercise-notes]").value
    }));
    const result = writeCompletionFormDraft(getCompletionDraftStorage(), {
      version: COMPLETION_DRAFT_VERSION,
      sessionId: completionDraftSessionId,
      values: {
        name: $("#logName").value,
        location: $("#logLocation").value,
        duration: $("#logDuration").value,
        feeling: $("#logFeeling").value,
        date: $("#logDate").value,
        notes: $("#logNotes").value,
        exercises
      }
    });
    if (result.success) return true;
    if (!completionDraftWarningShown) {
      completionDraftWarningShown = true;
      reportCompletionDraftFailure(result.error, "Unsaved workout edits could not be saved for recovery.");
    }
    return false;
  }

  function restoreCompletionFormDraft(sessionId) {
    const result = readCompletionFormDraft(getCompletionDraftStorage());
    if (result.error) {
      completionDraftWarningShown = true;
      reportCompletionDraftFailure(result.error, "The saved workout draft could not be read.");
      return false;
    }
    if (result.discarded) showToast("An invalid or outdated workout draft was discarded.");
    const draft = getCompletionFormDraftForSession(result.draft, sessionId);
    if (!draft) return false;

    const { values } = draft;
    $("#logName").value = values.name;
    $("#logLocation").value = values.location;
    $("#logDuration").value = values.duration;
    $("#logFeeling").value = values.feeling;
    $("#logDate").value = values.date;
    $("#logNotes").value = values.notes;
    renderLogExerciseRows(values.exercises, true);
    return true;
  }

  function clearCompletionDraftForSession(sessionId, message) {
    const result = clearCompletionFormDraft(getCompletionDraftStorage(), sessionId);
    if (result.success) return true;
    reportCompletionDraftFailure(result.error, message);
    return false;
  }

  function finishCompletionSession(sessionId) {
    if (!sessionId) return { success: false, draftCleared: false };
    const previousSession = appData.activeWorkoutSession;
    const sessionMatches = previousSession?.sessionId === sessionId;
    if (sessionMatches) appData.activeWorkoutSession = null;

    const draftCleared = clearCompletionDraftForSession(
      sessionId,
      "The workout session ended, but its temporary draft could not be cleared."
    );

    if (!sessionMatches) {
      return { success: true, draftCleared };
    }
    if (!saveData()) {
      appData.activeWorkoutSession = previousSession;
      return { success: false, draftCleared };
    }
    return { success: true, draftCleared };
  }

  function openLogModal(w = null, logId = null, guidedElapsedSeconds = null, scheduledSessionId = null) {
    const isWorkoutTemplate = Boolean(w && typeof w === "object" && !("date" in w)
      && typeof w.id === "string" && typeof w.title === "string");
    const log = isWorkoutTemplate ? null : (w && typeof w === "object" && "date" in w ? w : (logId !== null ? appData.logs.find(item => Number(item.id) === Number(logId)) : null));
    const activeSession = appData.activeWorkoutSession;
    const completedSessionMatches = isWorkoutTemplate
      && activeSession?.status === "completed"
      && activeSession.workoutId === w.id;
    const trackedElapsedSeconds = completedSessionMatches
      ? getActiveWorkoutElapsedMilliseconds(activeSession) / 1000
      : guidedElapsedSeconds;
    const durationConfirmation = $("#guidedDurationConfirmation");
    const hasGuidedDuration = isWorkoutTemplate
      && (completedSessionMatches || Number.isFinite(trackedElapsedSeconds));
    const linkedScheduledSessionId = isWorkoutTemplate
      ? scheduledSessionId
        || (activeSession?.workoutId === w.id ? activeSession.scheduledSessionId : null)
        || selectedScheduledSessionId
      : log?.scheduledSessionId || null;
    const linkedSessionAvailable = !linkedScheduledSessionId
      || (isWorkoutTemplate
        ? Boolean(getScheduledWorkoutSession(appData.trainingPlan, linkedScheduledSessionId, w.id))
        : normalizeTrainingPlan(appData.trainingPlan).sessions.some((session) => session.id === linkedScheduledSessionId
          && session.status === "completed"
          && session.completedLogId === Number(log?.id)
          && session.workoutId === log?.workoutId));
    if (!linkedSessionAvailable) {
      showToast("This scheduled workout is no longer available.");
      return;
    }
    $("#logModal").classList.toggle("workout-complete-mode", hasGuidedDuration);
    durationConfirmation.hidden = true;
    durationConfirmation.textContent = "";
    logPlanLevel = normalizeTrainingLevel(isWorkoutTemplate
      ? activeSession?.workoutId === w.id
        ? activeSession.planLevel
        : selectedWorkoutPlanLevel
      : log?.planLevel || appData.planLevel || appData.trainingLevel || "beginner");
    logWorkoutId = isWorkoutTemplate ? w.id : log?.workoutId || null;
    logSessionId = log?.sessionId
      || (isWorkoutTemplate && activeSession?.workoutId === w.id
        ? activeSession.sessionId
        : isWorkoutTemplate || !log ? createWorkoutSessionId() : null);
    completionDraftSessionId = completedSessionMatches ? activeSession.sessionId : null;
    completionDraftWarningShown = false;
    logCompletionStatus = isWorkoutTemplate
      ? activeSession?.workoutId === w.id ? activeSession.completionStatus || null : null
      : log?.completionStatus || null;
    logScheduledSessionId = linkedScheduledSessionId;
    const completionStatus = $("#completionStatus");
    completionStatus.textContent = getWorkoutCompletionStatusLabel(logCompletionStatus);
    completionStatus.classList.toggle("is-partial", logCompletionStatus === "partial");
    completionStatus.classList.toggle("is-unavailable", !["full", "partial"].includes(logCompletionStatus));
    $("#completionReviewHeader").hidden = !hasGuidedDuration;

    if (isWorkoutTemplate) {
      editingLogId = null;
      $("#logName").value = w.title;
      $("#logLocation").value = locationLabel(w.location);
      const currentDuration = Number($("#logDuration").value);
      const preserveCompletionDuration = completedSessionMatches
        && completionDurationSessionId === activeSession.sessionId
        && Number.isInteger(currentDuration)
        && currentDuration >= 1
        && currentDuration <= 300;
      if (completedSessionMatches) {
        $("#logDuration").value = getWorkoutCompletionDurationMinutes(
          activeSession,
          currentDuration,
          preserveCompletionDuration
        );
        completionDurationSessionId = activeSession.sessionId;
      } else {
        completionDurationSessionId = null;
        $("#logDuration").value = hasGuidedDuration
          ? getWorkoutDurationMinutes(trackedElapsedSeconds)
          : w.duration;
      }
      durationConfirmation.hidden = !hasGuidedDuration;
      durationConfirmation.textContent = hasGuidedDuration
        ? `Tracked workout time: ${formatWorkoutElapsedTime(trackedElapsedSeconds)}. Confirm or adjust the duration below before saving.`
        : "";
    } else if (log) {
      editingLogId = Number(log.id);
      $("#logName").value = log.name;
      $("#logLocation").value = locationLabel(log.location);
      $("#logDuration").value = log.duration;
      $("#logFeeling").value = log.feeling || "Good";
      $("#logDate").value = log.date;
    } else {
      editingLogId = null;
      $("#logName").value = "";
      $("#logLocation").value = locationLabel(appData.mode);
      $("#logDuration").value = 20;
    }

    const existingExercises = log && Array.isArray(log.exercises)
      ? normalizeWorkoutExercises(log.exercises)
      : [];
    const confirmedExercises = completedSessionMatches
      ? normalizeWorkoutExercises(activeSession.completedExercises || [])
      : [];
    renderLogExerciseRows(existingExercises.length
      ? existingExercises
      : confirmedExercises.length
        ? confirmedExercises
        : getWorkoutLogExercises(log));
    $("#logNotes").value = typeof log?.notes === "string" ? log.notes : "";
    setLogValidationMessage();

    if (editingLogId === null) {
      $("#logFeeling").value = "Good";
      $("#logDate").value = getLocalDateKey(new Date());
    }

    if (completionDraftSessionId) restoreCompletionFormDraft(completionDraftSessionId);

    $("#modalTitle").textContent = hasGuidedDuration
      ? "Workout Complete"
      : editingLogId !== null ? "Correct Record" : "Log a workout";
    $("#saveLogButton").innerHTML = editingLogId !== null
      ? "Save correction <span>✓</span>"
      : hasGuidedDuration ? "Save Workout <span>✓</span>" : "Save workout <span>✓</span>";
    $("#cancelLog").textContent = hasGuidedDuration && activeSession?.status === "completed"
      ? "Discard workout"
      : "Cancel";
    showAccessibleModal($("#logModal"), $("#logName"), closeLogModal);
  }

  function openActiveWorkoutCompletion() {
    const session = appData.activeWorkoutSession;
    if (!session || session.status !== "completed") return;
    const workout = getActiveWorkoutTemplate(session);
    if (!workout) {
      showToast("This completed workout is unavailable in the library. Its session is still saved.");
      return;
    }
    let scheduledSessionId = session.scheduledSessionId;
    if (scheduledSessionId && !getScheduledWorkoutSession(appData.trainingPlan, scheduledSessionId, session.workoutId)) {
      const unlinkedSession = { ...session, scheduledSessionId: null };
      if (!persistActiveWorkoutSession(unlinkedSession)) {
        appData.activeWorkoutSession = unlinkedSession;
      }
      scheduledSessionId = null;
    }
    selectedWorkout = workout;
    selectedWorkoutPlanLevel = session.planLevel;
    selectedScheduledSessionId = scheduledSessionId;
    openLogModal(
      workout,
      null,
      Math.floor(getActiveWorkoutElapsedMilliseconds(session) / 1000),
      scheduledSessionId
    );
  }

  function restoreActiveWorkoutSession() {
    let session = appData.activeWorkoutSession;
    if (!session) return;
    if (appData.logs.some((log) => log.sessionId === session.sessionId)) {
      finishCompletionSession(session.sessionId);
      return;
    }
    const workout = getActiveWorkoutTemplate(session);
    if (!workout) {
      showToast("An active workout could not be found in the library. Its saved session was retained.");
      return;
    }
    if (session.scheduledSessionId
      && !getScheduledWorkoutSession(appData.trainingPlan, session.scheduledSessionId, session.workoutId)) {
      session = { ...session, scheduledSessionId: null };
      if (!persistActiveWorkoutSession(session)) appData.activeWorkoutSession = session;
    }
    selectedWorkout = workout;
    selectedWorkoutPlanLevel = session.planLevel;
    selectedScheduledSessionId = session.scheduledSessionId;
    guidedWorkoutActive = Array.isArray(workout.moves) && workout.moves.length > 0;
    guidedWorkoutStepIndex = guidedWorkoutActive
      ? Math.min(session.stepIndex, workout.moves.length - 1)
      : 0;
    setGuidedWorkoutVisibility(guidedWorkoutActive);
    goTo("timer");
    if (session.status === "completed") {
      guidedWorkoutActive = false;
      setGuidedWorkoutVisibility(false);
      openActiveWorkoutCompletion();
      return;
    }
    if (guidedWorkoutActive) {
      renderGuidedWorkoutStep();
    } else {
      setTimer(Math.max(60, Number(workout.duration) * 60 || 1200));
    }
    const restoredTimer = getRestoredActiveWorkoutTimer(session.timer);
    if (restoredTimer) {
      timerPurpose = restoredTimer.purpose;
      timerTotal = restoredTimer.totalMs / 1000;
      timerRemainingMs = restoredTimer.remainingMs;
      timerRemaining = Math.min(Math.ceil(timerTotal), Math.ceil(timerRemainingMs / 1000));
      timerEndTime = null;
      timerRunning = false;
      restResumeMilliseconds = restoredTimer.restResumeMs;
      updateTimer();
      if (session.status === "running"
        && restoredTimer.purpose === "rest"
        && restoredTimer.remainingMs === 0
        && restoredTimer.restResumeMs !== null) {
        resumeTimerAfterRestBreak();
      } else if (session.status === "running" && restoredTimer.running) {
        toggleTimer();
      } else {
        persistActiveWorkoutTimerSnapshot(false, timerRemainingMs);
      }
    } else if (session.status === "running") {
      toggleTimer();
    } else {
      updateWorkoutTimerControl();
    }
    showToast(session.status === "running"
      ? "Your workout session was restored."
      : "Your paused workout session was restored.");
  }

  function closeLogModal({ persistDraft = true } = {}) {
    if (persistDraft) saveCompletionFormDraft();
    logSubmissionInProgress = false;
    $("#saveLogButton").disabled = false;
    setLogValidationMessage();
    editingLogId = null;
    logPlanLevel = null;
    logWorkoutId = null;
    logSessionId = null;
    logCompletionStatus = null;
    logScheduledSessionId = null;
    completionDraftSessionId = null;
    completionDraftWarningShown = false;
    selectedScheduledSessionId = null;
    $("#guidedDurationConfirmation").hidden = true;
    $("#guidedDurationConfirmation").textContent = "";
    $("#logModal").classList.remove("workout-complete-mode");
    $("#modalTitle").textContent = "Log a workout";
    $("#saveLogButton").innerHTML = "Save workout <span>✓</span>";
    $("#cancelLog").textContent = "Cancel";
    hideAccessibleModal($("#logModal"));
    updateWorkoutTimerControl();
  }

  function discardCompletedWorkoutSession() {
    const activeSession = appData.activeWorkoutSession;
    if (!activeSession || activeSession.status !== "completed") {
      closeLogModal();
      return;
    }
    const result = finishCompletionSession(activeSession.sessionId);
    if (!result.success) return;
    closeLogModal({ persistDraft: false });
    selectedWorkout = null;
    guidedWorkoutActive = false;
    setGuidedWorkoutVisibility(false);
    $("#timerStart").innerHTML = "▶ Start timer";
    updateTimer();
    persistActiveWorkoutTimerSnapshot(false, timerRemainingMs);
    if (result.draftCleared) showToast("Completed workout discarded.");
  }

  function openClearHistoryModal() {
    const modal = $("#clearHistoryModal");
    $("#confirmClearHistory").disabled = !storageAvailable;
    showAccessibleModal(modal, $("#cancelClearHistory"), closeClearHistoryModal);
  }

  function closeClearHistoryModal() {
    const modal = $("#clearHistoryModal");
    hideAccessibleModal(modal);
  }

  function exportWorkoutHistory() {
    const draftRead = readCompletionFormDraft(getCompletionDraftStorage());
    const content = buildCompleteDataExport(
      appData,
      new Date().toISOString(),
      draftRead.draft
    );

    try {
      const blob = new Blob([JSON.stringify(content, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `gym-buddy-complete-backup-${getLocalDateKey(new Date())}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Complete data backup exported.");
    } catch (error) {
      console.error("Could not export complete data backup.", error);
      showToast("Complete data backup could not be exported. Please try again.");
    }
  }

  function closeImportBackupModal() {
    pendingImportBackup = null;
    $("#confirmImportBackup").disabled = true;
    hideAccessibleModal($("#importBackupModal"));
  }

  $("#importHistory").addEventListener("click", () => {
    if (!storageAvailable) {
      showToast("Storage is unavailable. A backup cannot be imported.");
      return;
    }
    $("#importHistoryFile").value = "";
    $("#importHistoryFile").click();
  });
  $("#importHistoryFile").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validation = validateImportedGymBuddyBackup(text);
      if (!validation.ok) {
        showToast(validation.error);
        return;
      }
      pendingImportBackup = text;
      $("#importBackupPreview").textContent =
        `This backup contains ${validation.preview.workoutLogCount} workout logs and `
        + `${validation.preview.draftCount} completion draft.`
        + " Importing replaces this browser's current Gym Buddy data.";
      $("#confirmImportBackup").disabled = false;
      showAccessibleModal($("#importBackupModal"), $("#cancelImportBackup"), closeImportBackupModal);
    } catch {
      showToast("The selected backup could not be read.");
    }
  });
  $("#closeImportBackup").addEventListener("click", closeImportBackupModal);
  $("#cancelImportBackup").addEventListener("click", closeImportBackupModal);
  $("#importBackupModal").addEventListener("click", (event) => {
    if (event.target === $("#importBackupModal")) closeImportBackupModal();
  });
  $("#confirmImportBackup").addEventListener("click", () => {
    if (!pendingImportBackup) return;
    const result = applyImportedGymBuddyBackup(pendingImportBackup);
    if (!result.success) {
      showToast(result.error);
      return;
    }
    closeImportBackupModal();
    showToast("Backup imported.");
    window.location.reload();
  });

  function clearWorkoutHistory() {
    if (!storageAvailable) {
      showToast("Storage is unavailable. Workout history cannot be cleared.");
      return;
    }
    const result = clearWorkoutHistoryState(appData, saveData);
    if (!result.success) {
      renderProgress({ preserveTrainingPlan: true });
      return;
    }

    closeClearHistoryModal();
    renderProgress({ preserveTrainingPlan: true });
    showToast("Workout logs cleared. Your Training Plan and assessment history are preserved.");
  }

  $("#historySearch").addEventListener("input", renderWorkoutHistory);
  ["historyLocationFilter", "historyFeelingFilter", "historySortOrder"].forEach((id) => {
    $(`#${id}`).addEventListener("change", renderWorkoutHistory);
  });
  $$("[data-clear-history-filters]").forEach((button) => {
    button.addEventListener("click", clearWorkoutHistoryFilters);
  });
  $("#exportHistory").addEventListener("click", exportWorkoutHistory);
  $("#clearHistory").addEventListener("click", openClearHistoryModal);
  $("#closeClearHistory").addEventListener("click", closeClearHistoryModal);
  $("#cancelClearHistory").addEventListener("click", closeClearHistoryModal);
  $("#confirmClearHistory").addEventListener("click", clearWorkoutHistory);
  window.addEventListener("storage", (event) => {
    if (event.key !== STORE_KEY && event.key !== COMPLETION_DRAFT_KEY) return;
    $("#storageConflictBanner").hidden = false;
  });
  $("#reloadStorageConflict").addEventListener("click", () => window.location.reload());
  $("#clearHistoryModal").addEventListener("click", (event) => {
    if (event.target === $("#clearHistoryModal")) closeClearHistoryModal();
  });
  document.addEventListener("click", (event) => {
    const levelPlanButton = event.target.closest("[data-level-plan]");
    if (levelPlanButton) {
      const previousPreferences = appData.canonicalPreferences
        ? JSON.parse(JSON.stringify(appData.canonicalPreferences))
        : null;
      Object.assign(appData, updateCanonicalPreferences(appData, { level: levelPlanButton.dataset.levelPlan }));
      if (saveData()) {
        const refreshedPlan = refreshFutureScheduledTrainingPlanState(appData, saveData);
        if (!refreshedPlan.success) showToast("Your level was saved, but upcoming workout lengths could not be refreshed.");
      } else if (previousPreferences) {
        Object.assign(appData, updateCanonicalPreferences(appData, previousPreferences));
        showToast("Your training level could not be saved.");
      }
      renderBeginnerPage();
      renderProgress();
      $("#pageCrumb").textContent = `${getTrainingLevelLabel(appData.planLevel)} plan`;
      return;
    }

    const acceptLevelSuggestion = event.target.closest("[data-accept-level-suggestion]");
    if (acceptLevelSuggestion) {
      const previousPreferences = appData.canonicalPreferences
        ? JSON.parse(JSON.stringify(appData.canonicalPreferences))
        : null;
      Object.assign(appData, updateCanonicalPreferences(appData, { level: acceptLevelSuggestion.dataset.acceptLevelSuggestion }));
      if (!saveData()) {
        if (previousPreferences) {
          Object.assign(appData, updateCanonicalPreferences(appData, previousPreferences));
        }
        showToast("Your training level could not be saved.");
        return;
      }
      const refreshedPlan = refreshFutureScheduledTrainingPlanState(appData, saveData);
      if (!refreshedPlan.success) showToast("Your level was saved, but upcoming workout lengths could not be refreshed.");
      renderBeginnerPage();
      renderProgress();
      updateLevelProgressMeter();
      showToast(`Your plan level is now ${getTrainingLevelLabel(appData.planLevel)}. You can change it any time.`);
      return;
    }

    const planButton = event.target.closest("[data-plan-focus]");
    if (planButton) {
      setPlanFocus(planButton.dataset.planFocus);
      return;
    }

    const refreshButton = event.target.closest("[data-generate-plan]");
    if (refreshButton) {
      const previousDailyPlan = appData.dailyPlan;
      appData.dailyPlan = buildDailyPlan(appData.mode, appData.planFocus || "balanced", { goal: appData.goal || appData.planFocus || "balanced" });
      if (!saveData()) {
        appData.dailyPlan = previousDailyPlan;
        showToast("The fresh plan could not be saved.");
        return;
      }
      renderDailyPlan();
      showToast("Fresh plan ready.");
      return;
    }

    const confirmRescheduleButton = event.target.closest("[data-confirm-missed-reschedule]");
    if (confirmRescheduleButton) {
      const sessionId = confirmRescheduleButton.dataset.confirmMissedReschedule;
      const proposedDate = confirmRescheduleButton.dataset.recommendedDate;
      const result = rescheduleMissedTrainingSession(appData, sessionId, proposedDate, {
        persist: saveData
      });
      if (!result.success) {
        renderLevelPlan();
        if (result.error === "date-unavailable") {
          showToast("That date is no longer available. Review the updated recommendation.");
        } else if (result.error === "no-available-date") {
          showToast("No suitable preferred training day is currently available.");
        } else if (result.error === "storage-failed") {
          showToast("The move could not be saved. Your schedule was not changed.");
        } else {
          showToast("This missed workout is no longer available to reschedule.");
        }
        return;
      }
      renderLevelPlan();
      showToast(`Workout moved to ${formatDate(result.date)}.`);
      return;
    }

    const keepMissedButton = event.target.closest("[data-keep-missed]");
    if (keepMissedButton) {
      const result = keepTrainingSessionMissed(appData, keepMissedButton.dataset.keepMissed, saveData);
      if (!result.success) {
        if (result.error === "storage-failed") {
          showToast("Your choice could not be saved. The schedule was not changed.");
        } else {
          showToast("This missed workout is no longer available.");
        }
        renderLevelPlan();
        return;
      }
      renderLevelPlan();
      showToast("The workout will remain marked as missed.");
      return;
    }

    const exerciseProgressButton = event.target.closest("[data-exercise-progress-select]");
    if (exerciseProgressButton) {
      selectedExerciseProgressKey = exerciseProgressButton.dataset.exerciseProgressSelect || "";
      renderExerciseProgressPanel({
        type: "selection",
        key: selectedExerciseProgressKey
      });
      return;
    }

    const exerciseProgressToggle = event.target.closest("[data-exercise-progress-toggle]");
    if (exerciseProgressToggle) {
      exerciseProgressExpanded = !exerciseProgressExpanded;
      renderExerciseProgressPanel({ type: "toggle" });
      return;
    }

    const deleteButton = event.target.closest("[data-delete-log]");
    if (deleteButton) {
      handleDeleteWorkoutLog(Number(deleteButton.dataset.deleteLog));
      return;
    }

    const detailEditButton = event.target.closest("[data-detail-edit]");
    if (detailEditButton) {
      const log = appData.logs.find((item) => Number(item.id) === Number(detailEditButton.dataset.detailEdit));
      closeWorkoutDetailsModal();
      if (log) openLogModal(log);
      return;
    }

    const detailDeleteButton = event.target.closest("[data-detail-delete]");
    if (detailDeleteButton) {
      const logId = Number(detailDeleteButton.dataset.detailDelete);
      handleDeleteWorkoutLog(logId, true, true);
      return;
    }

    const detailsButton = event.target.closest("[data-view-log]");
    if (detailsButton) {
      openWorkoutDetails(Number(detailsButton.dataset.viewLog));
      return;
    }

    const editButton = event.target.closest("[data-edit-log]");
    if (editButton) {
      const logId = Number(editButton.dataset.editLog);
      const log = appData.logs.find(item => Number(item.id) === logId);
      if (log) {
        openLogModal(log);
      }
    }
  });

  $("#openLog").addEventListener("click", () => openLogModal());
  $("#emptyLogButton").addEventListener("click", () => openLogModal());
  $("#closeModal").addEventListener("click", closeLogModal);
  $("#addLogExercise").addEventListener("click", () => {
    const list = $("#logExerciseList");
    list.append(createLogExerciseRow());
    updateLogExerciseRowLabels();
    $("#logExerciseEmptyState").hidden = true;
    setLogValidationMessage();
    saveCompletionFormDraft();
    list.querySelector(".log-exercise-entry:last-child [data-log-exercise-name]").focus();
  });
  $("#logExerciseList").addEventListener("click", (event) => {
    const removeButton = event.target.closest("[data-remove-log-exercise]");
    if (!removeButton) return;
    const row = removeButton.closest(".log-exercise-entry");
    const focusTarget = row.nextElementSibling?.querySelector("[data-log-exercise-name]")
      || row.previousElementSibling?.querySelector("[data-log-exercise-name]")
      || $("#addLogExercise");
    row.remove();
    updateLogExerciseRowLabels();
    $("#logExerciseEmptyState").hidden = $("#logExerciseList").children.length > 0;
    setLogValidationMessage();
    saveCompletionFormDraft();
    focusTarget.focus();
  });
  $("#logForm").addEventListener("input", () => {
    setLogValidationMessage();
    saveCompletionFormDraft();
  });
  $("#logForm").addEventListener("change", () => {
    setLogValidationMessage();
    saveCompletionFormDraft();
  });
  $("#closeWorkoutDetails").addEventListener("click", () => closeWorkoutDetailsModal());
  $("#workoutDetailsModal").addEventListener("click", (event) => {
    if (event.target === $("#workoutDetailsModal")) closeWorkoutDetailsModal();
  });
  $("#logModal").addEventListener("click", (event) => {
    if (event.target === $("#logModal")) closeLogModal();
  });
  $("#cancelLog").addEventListener("click", () => {
    if (appData.activeWorkoutSession?.status === "completed"
      && appData.activeWorkoutSession.sessionId === logSessionId) {
      discardCompletedWorkoutSession();
      return;
    }
    closeLogModal();
  });
  $("#logForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (logSubmissionInProgress) return;
    const exercises = collectLogExerciseValues();
    const notes = $("#logNotes").value.trim();
    const rawPayload = {
      name: $("#logName").value,
      location: $("#logLocation").value,
      duration: $("#logDuration").value,
      feeling: $("#logFeeling").value,
      date: $("#logDate").value,
      exercises,
      notes
    };
    const validation = validateWorkoutLog(rawPayload);
    if (!validation.valid) {
      setLogValidationMessage(validation.error);
      showToast(validation.error);
      return;
    }
    const normalizedExercises = normalizeWorkoutExercises(exercises);
    const firstExercise = normalizedExercises[0] || null;
    const wasEditing = editingLogId !== null;
    const payload = {
      name: rawPayload.name.trim(),
      location: normalizeLocation($("#logLocation").value),
      duration: Number(rawPayload.duration),
      feeling: rawPayload.feeling,
      date: rawPayload.date,
      planLevel: logPlanLevel || normalizeTrainingLevel(appData.planLevel || appData.trainingLevel || "beginner"),
      workoutId: logWorkoutId,
      scheduledSessionId: logScheduledSessionId,
      movement: firstExercise?.name || "",
      sets: firstExercise?.sets || 0,
      reps: firstExercise?.reps || 0,
      weight: firstExercise?.weight || 0,
      weightUnit: firstExercise?.weightUnit || "kg",
      exercises: normalizedExercises,
      ...(notes || wasEditing ? { notes } : {}),
      sessionId: logSessionId,
      ...(logCompletionStatus ? { completionStatus: logCompletionStatus } : {})
    };

    logSubmissionInProgress = true;
    $("#saveLogButton").disabled = true;
    const completedSessionToClear = !wasEditing
      && appData.activeWorkoutSession?.status === "completed"
      && appData.activeWorkoutSession.sessionId === logSessionId
      ? appData.activeWorkoutSession
      : null;
    if (completedSessionToClear) appData.activeWorkoutSession = null;
    const result = commitWorkoutLogToState(appData, payload, {
      editingId: editingLogId,
      persist: saveData
    });
    if (!result.success) {
      if (completedSessionToClear) appData.activeWorkoutSession = completedSessionToClear;
      if (result.error === "duplicate-session") {
        if (completedSessionToClear) finishCompletionSession(completedSessionToClear.sessionId);
        showToast("This workout session has already been saved.");
        closeLogModal();
      } else if (result.error === "missing-log") {
        logSubmissionInProgress = false;
        $("#saveLogButton").disabled = false;
        showToast("This workout is no longer in your history. Refresh and try again.");
      } else if (result.error === "missing-session-id") {
        logSubmissionInProgress = false;
        $("#saveLogButton").disabled = false;
        showToast("This workout form is no longer active. Reopen it to save.");
      } else if (result.error === "session-unavailable" || result.error === "session-already-completed") {
        logSubmissionInProgress = false;
        $("#saveLogButton").disabled = false;
        showToast("This scheduled workout has already been completed or is no longer available.");
      } else {
        logSubmissionInProgress = false;
        $("#saveLogButton").disabled = false;
        showToast("The workout could not be saved. Your history was not changed.");
      }
      renderProgress();
      return;
    }
    if (completedSessionToClear) finishCompletionSession(completedSessionToClear.sessionId);
    closeLogModal({ persistDraft: false });
    renderProgress();
    renderDailyPlan();
    renderBeginnerPage();
    showToast(wasEditing ? "Workout updated." : "Workout logged. You showed up — that counts!");
  });
  function timerFormat(seconds) { return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`; }
  function updateWorkoutTimerControl() {
    const activeSession = appData.activeWorkoutSession;
    $("#guidedFinishEarly").disabled = !guidedWorkoutActive || activeSession?.status !== "running";
    $("#guidedExerciseToggle").disabled = !guidedWorkoutActive
      || !["running", "paused"].includes(activeSession?.status);
    if (!activeSession) {
      $("#timerStart").innerHTML = timerRunning
        ? "Ⅱ Pause timer"
        : timerRemainingMs <= 0
          ? "↺ Start again"
          : timerRemainingMs < timerTotal * 1000 ? "▶ Resume timer" : "▶ Start timer";
      return;
    }
    $("#timerStart").innerHTML = activeSession.status === "running"
      ? timerPurpose === "rest" && !timerRunning ? "▶ Start rest timer" : "Ⅱ Pause workout"
      : activeSession.status === "paused"
        ? "▶ Resume workout"
        : "↗ Finish saving";
  }
  function toggleActiveWorkoutSession() {
    const activeSession = appData.activeWorkoutSession;
    if (!activeSession) {
      toggleTimer();
      return;
    }
    if (activeSession.status === "completed") {
      openActiveWorkoutCompletion();
      return;
    }
    if (activeSession.status === "running") {
      const now = Date.now();
      const remainingMs = timerRunning && Number.isFinite(timerEndTime)
        ? getTimerRemainingMilliseconds(timerEndTime, performance.now())
        : timerRemainingMs;
      const pausedSession = {
        ...pauseActiveWorkoutSession(activeSession, now),
        timer: createActiveWorkoutTimerSnapshot(false, remainingMs)
      };
      if (!persistActiveWorkoutSession(pausedSession)) return;
      stopTimer();
      updateTimer();
      updateWorkoutTimerControl();
      return;
    }
    const resumedSession = resumeActiveWorkoutSession(activeSession, Date.now());
    if (!persistActiveWorkoutSession(resumedSession)) return;
    toggleTimer();
    updateWorkoutTimerControl();
  }
  function updateTimer() {
    if (timerRunning && Number.isFinite(timerEndTime)) {
      const now = performance.now();
      timerRemainingMs = getTimerRemainingMilliseconds(timerEndTime, now);
      timerRemaining = Math.min(Math.ceil(timerTotal), getTimerRemainingSeconds(timerEndTime, now));
    }
    updateActiveWorkoutDuration();
    $("#timerDisplay").textContent = timerFormat(timerRemaining);
    $("#timerProgress").style.strokeDashoffset = 729 * (1 - timerRemaining / Math.max(timerTotal, 1));
    $("#timerStatus").innerHTML = timerRunning ? "<i></i> TIMER IS RUNNING" : "<i></i> READY WHEN YOU ARE";
    $("#timerLabel").textContent = timerRemaining === 0
      ? "COMPLETE"
      : timerPurpose === "rest" ? "REST" : timerPurpose === "guided-step" ? "STEP TIMER" : "REST / FOCUS";
    updateWorkoutTimerControl();
  }

  function updateActiveWorkoutDuration() {
    const indicator = $("#activeWorkoutDuration");
    const display = $("#activeWorkoutDurationDisplay");
    const session = appData.activeWorkoutSession;
    const visible = session && ["running", "paused"].includes(session.status);
    indicator.hidden = !visible;
    if (visible) display.textContent = formatActiveWorkoutDurationClock(session);
  }

  function startTimerInterval() {
    if (timerInterval !== null) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (timerRunning) {
        updateTimer();
        if (timerRemaining === 0) completeTimer();
      } else if (appData.activeWorkoutSession?.status === "running") {
        updateActiveWorkoutDuration();
      } else {
        clearInterval(timerInterval);
        timerInterval = null;
      }
    }, 250);
  }

  function stopTimer() {
    const now = performance.now();
    if (timerRunning && Number.isFinite(timerEndTime)) {
      timerRemainingMs = getTimerRemainingMilliseconds(timerEndTime, now);
      timerRemaining = Math.min(Math.ceil(timerTotal), getTimerRemainingSeconds(timerEndTime, now));
    }
    if (timerInterval !== null) clearInterval(timerInterval);
    timerInterval = null;
    timerRunning = false;
    timerEndTime = null;
  }

  function setCustomTimerVisibility(visible) {
    const customTimerBlock = $("#customTimer");
    if (!customTimerBlock) return;
    customTimerBlock.classList.toggle("hidden", !visible);
    customTimerBlock.setAttribute("aria-hidden", String(!visible));
  }

  function setTimer(seconds, purpose = "focus") {
    stopTimer();
    timerPurpose = purpose;
    if (purpose !== "rest") restResumeMilliseconds = null;
    timerTotal = seconds;
    timerRemaining = Math.ceil(seconds);
    timerRemainingMs = seconds * 1000;
    timerEndTime = null;
    const customInput = $("#customTimerMinutes");
    if (customInput) customInput.value = String(Math.max(1, Math.round(seconds / 60)));
    const isRestTimer = purpose === "rest" || (purpose === "focus" && seconds <= 60);
    setCustomTimerVisibility(!isRestTimer && !guidedWorkoutActive);
    $$(".timer-presets button").forEach((button) => {
      button.classList.toggle("active", Number(button.dataset.seconds) === seconds);
    });
    $("#timerStart").innerHTML = "▶ Start timer";
    updateTimer();
    if (appData.activeWorkoutSession?.status === "running") startTimerInterval();
  }

  function resumeTimerAfterRestBreak() {
    if (restResumeMilliseconds === null) return false;
    const resumeMilliseconds = restResumeMilliseconds;
    setTimer(resumeMilliseconds / 1000, guidedWorkoutActive ? "guided-step" : "focus");
    toggleTimer();
    showToast("Rest complete. Back to your workout.");
    return true;
  }

  function completeTimer() {
    if (!timerRunning || !Number.isFinite(timerEndTime)
      || getTimerRemainingSeconds(timerEndTime, performance.now()) > 0) return;

    const completedPurpose = timerPurpose;
    stopTimer();
    timerRemaining = 0;
    timerRemainingMs = 0;
    $("#timerStart").innerHTML = "↺ Start again";
    updateTimer();
    if (completedPurpose === "rest" && resumeTimerAfterRestBreak()) {
      return;
    }
    persistActiveWorkoutTimerSnapshot(false, timerRemainingMs);
    showToast(completedPurpose === "guided-step"
      ? "Step timer finished. Move on whenever you are ready."
      : "Timer complete. Take a breath and check in with yourself.");
    try { if ("vibrate" in navigator) navigator.vibrate([150, 80, 150]); } catch (e) { }
    if (completedPurpose === "focus"
      && !guidedWorkoutActive
      && appData.activeWorkoutSession?.status === "running") {
      finishActiveWorkoutSession(selectedWorkout);
    } else if (completedPurpose === "guided-step"
      && appData.activeWorkoutSession?.status === "running") {
      startTimerInterval();
    }
  }

  function beginRestBreak(seconds = 30) {
    if (timerPurpose !== "rest") {
      const remainingMilliseconds = timerRunning && Number.isFinite(timerEndTime)
        ? getTimerRemainingMilliseconds(timerEndTime, performance.now())
        : timerRemainingMs;
      if (timerRunning && remainingMilliseconds === 0) {
        completeTimer();
        return;
      }
      restResumeMilliseconds = Math.max(1000,
        Number(remainingMilliseconds > 0 ? remainingMilliseconds : timerTotal * 1000) || 300000);
    }
    setTimer(seconds, "rest");
    if (appData.activeWorkoutSession?.status === "paused") {
      persistActiveWorkoutTimerSnapshot(false, timerRemainingMs);
      return;
    }
    toggleTimer();
  }

  function toggleTimer() {
    if (timerRunning) {
      if (Number.isFinite(timerEndTime)
        && getTimerRemainingSeconds(timerEndTime, performance.now()) === 0) {
        completeTimer();
        return;
      }
      stopTimer();
      $("#timerStart").innerHTML = "▶ Resume timer";
      updateTimer();
      persistActiveWorkoutTimerSnapshot(false, timerRemainingMs);
      return;
    }
    if (timerRemainingMs <= 0) {
      timerRemaining = timerTotal;
      timerRemainingMs = timerTotal * 1000;
    }
    timerRunning = true;
    timerEndTime = performance.now() + timerRemainingMs;
    $("#timerStart").innerHTML = "Ⅱ Pause timer";
    updateTimer();
    persistActiveWorkoutTimerSnapshot(true, timerRemainingMs);
    startTimerInterval();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !timerRunning) return;
    updateTimer();
    if (timerRemaining === 0) completeTimer();
  });
  $$(".timer-presets button").forEach(b => b.addEventListener("click", () => {
    const seconds = Number(b.dataset.seconds);
    if (seconds <= 60) {
      beginRestBreak(seconds);
      return;
    }
    setTimer(seconds);
    const customInput = $("#customTimerMinutes");
    if (customInput) customInput.value = String(Math.max(1, Math.round(seconds / 60)));
  }));
  const customTimerInput = $("#customTimerMinutes");
  const applyCustomTimerButton = $("#applyCustomTimer");
  if (applyCustomTimerButton) {
    applyCustomTimerButton.addEventListener("click", applyCustomTimer);
  }
  if (customTimerInput) {
    customTimerInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        applyCustomTimer();
      }
    });
  }
  $("#timerStart").addEventListener("click", () => {
    if (appData.activeWorkoutSession?.status === "running"
      && timerPurpose === "rest"
      && !timerRunning) {
      toggleTimer();
    } else if (appData.activeWorkoutSession) {
      toggleActiveWorkoutSession();
    } else {
      toggleTimer();
    }
  });
  $("#timerReset").addEventListener("click", () => setTimer(timerTotal, timerPurpose));
  $("#startInterval").addEventListener("click", () => { beginRestBreak(30); const customInput = $("#customTimerMinutes"); if (customInput) customInput.value = "1"; goTo("timer"); showToast("Rest break set. You’ll return to your workout when it ends."); });
  function addMessage(text, who) { const row = document.createElement("div"); row.className = `message-row ${who === "user" ? "user-row" : ""}`; const av = document.createElement("div"); av.className = "message-avatar"; av.textContent = who === "user" ? "Y" : "✳"; const bubble = document.createElement("div"); bubble.className = `message ${who === "user" ? "user-message" : "assistant-message"}`; const meta = document.createElement("small"); meta.textContent = who === "user" ? "YOU · NOW" : "FLOW · NOW"; const p = document.createElement("p"); p.textContent = text; bubble.append(meta, p); row.append(av, bubble); $("#chatMessages").append(row); $("#chatMessages").scrollTop = $("#chatMessages").scrollHeight; }
  function sendChat(text) { const trimmed = text.trim(); if (!trimmed) return; addMessage(trimmed, "user"); $("#chatInput").value = ""; setTimeout(() => addMessage(buildCoachReply(trimmed, { goal: appData.goal, mode: appData.mode, logs: appData.logs, archivedActivity: appData.archivedActivity }), "assistant"), 180); }
  $("#chatForm").addEventListener("submit", e => { e.preventDefault(); sendChat($("#chatInput").value); });
  $$(".suggestion-chips button").forEach(b => b.addEventListener("click", () => sendChat(b.textContent)));
  $("#clearChat").addEventListener("click", () => { $("#chatMessages").innerHTML = ""; addMessage("Chat cleared. I'm here whenever you're ready — what would you like help with?", "assistant"); });
  function renderAll() {
    Object.assign(appData, updateCanonicalPreferences(appData));
    appData.dailyPlan = buildDailyPlan(appData.mode, appData.planFocus || "balanced", { goal: appData.goal });
    const trainingPlanInitialization = appData.setupComplete
      ? initializeTrainingPlanState(appData, saveData)
      : { attempted: true };
    updateLevelProgressMeter();
    setMode(normalizeMode(appData.mode || "home"), !trainingPlanInitialization.attempted);
    renderWorkouts();
    renderTutorials();
    renderProgress();
    renderDailyPlan();
    renderBeginnerPage();
    updateTimer();
    if (storageLoadError) {
      showToast("Saved data could not be read. Browser storage was left unchanged.");
    }
    if (!appData.fitnessAssessment && !appData.assessmentPromptDismissed) {
      setTimeout(openFitnessAssessment, 150);
    } else if (!appData.setupComplete) {
      setTimeout(() => openSetupModal(true), 150);
    }
  }

  applyTheme(appData.theme);
  applyNavigationLayout(appData.navigationLayout);
  renderAll();
  const initialPage = location.hash.replace("#", "");
  goTo(["dashboard", "beginner", "workouts", "tutorials", "progress", "timer", "coach"].includes(initialPage) ? initialPage : "dashboard");
  restoreActiveWorkoutSession();
}
