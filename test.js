const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MAIN_SCHEMA_VERSION = 4;

const { normalizeLocation, normalizeMode, normalizeTheme, normalizeCanonicalPreferences, createCanonicalPreferences,
getDefaultTrainingDays, getSessionLengthOptions, getDefaultSessionLength,
resolveEquipmentInventorySelection, updateCanonicalPreferences,
normalizeEquipmentName, normalizeEquipmentInventory, hasEquipment, checkRequiredEquipment,
evaluateExerciseEquipmentCompatibility, evaluateWorkoutEquipmentCompatibility,
    isValidDateKey, normalizeWorkoutExercises, getWorkoutLogExercises, normalizeWorkoutLog, normalizeWorkoutLogs,
    migrateAppData,
    getFilteredWorkoutLogs, getWorkoutHistoryViewState,
    getWorkoutHistoryDetails, getWorkoutHistoryExerciseSummary,
    getCanonicalWorkoutLogs, validateWorkoutLog, getStats, calculateStreak, getLevelChangeSuggestion,
    getFitnessAssessmentResult, getRecentConsistencyScore, getAssessmentTiming,
    updateLogById, deleteLogById, buildDailyPlan, buildCoachReply, buildProgressInsights, buildNextRecommendation,
    buildMilestoneStatus, buildHabitCalendar, buildAchievementStatus, buildWeeklySummary, buildRecoveryStatus,
    buildAdaptiveWeeklyPlan, getLevelPlanMeta, getTrainingLevelLabel, getWorkoutPoolForLevel, workouts,
    isEquipmentFreeWorkout, applyWorkoutPreferences, getRecommendedWorkout, getDailyRecommendedWorkout,
    getDailyWorkoutNoMatchMessage,
    buildLevelWeeklyPlan, calculateLevelPlanStats, getPlanGuidance, buildWeeklyRoutine,
    getLocalWeekStartDateKey, normalizeTrainingPlan, generateTrainingPlan, initializeTrainingPlanState,
    refreshFutureScheduledTrainingPlanState,
    getScheduledWorkoutSession, getDailyTrainingPlanDisplay, reconcileTrainingPlanCompletions,
    getDashboardWorkoutSelection,
    getTrainingPlanWeekSessions, completeTrainingPlanSession, reopenTrainingPlanSession,
    commitWorkoutLogToState, deleteWorkoutLogFromState, reopenSessionsForDeletedLogs,
    archiveWorkoutActivity, clearWorkoutHistoryState, buildCompleteDataExport,
    validateImportedGymBuddyBackup, applyImportedGymBuddyBackup, safeStorage, getWorkoutActivityRecords,
    analyzeWorkoutPattern,
    getMissedTrainingSessions, markPastTrainingSessionsMissed, findNextAvailablePreferredTrainingDate,
    markMissedTrainingSessionsInState, getMissedSessionRescheduleRecommendation,
    rescheduleMissedTrainingSession, keepTrainingSessionMissed,
    getWorkoutStepDurationSeconds, getGuidedWorkoutStepDurations, getWorkoutDurationMinutes,
    getActiveWorkoutDurationMinutes, getWorkoutCompletionDurationMinutes,
    normalizeActiveWorkoutTimer, getRestoredActiveWorkoutTimer, normalizeActiveWorkoutSession,
    normalizeActiveWorkoutExerciseResults, upsertActiveWorkoutExerciseResult,
    getActiveWorkoutElapsedMilliseconds, formatActiveWorkoutDurationClock,
    pauseActiveWorkoutSession, resumeActiveWorkoutSession,
    completeActiveWorkoutSession, getWorkoutCompletionStatusLabel,
    normalizeCompletionFormDraft, getCompletionFormDraftForSession,
    readCompletionFormDraft, writeCompletionFormDraft, clearCompletionFormDraft,
    formatWorkoutElapsedTime,
    getTimerRemainingMilliseconds, getTimerRemainingSeconds,
    buildPerformanceSnapshot, buildExerciseProgressHistory, buildExerciseWeightCharts, tutorials,
    getExerciseImageUrl, getTutorialImageFrames, getWorkoutImagePath, getExerciseImagePath,
    createWorkoutDurationVariant } = require('./script.js');

const phase102Today = new Date();
const phase102TodayKey = `${phase102Today.getFullYear()}-${String(phase102Today.getMonth() + 1).padStart(2, '0')}-${String(phase102Today.getDate()).padStart(2, '0')}`;

const workoutImageIds = [
    'home-foundation', 'home-equipment-balanced', 'home-beginner-strength', 'home-cardio', 'home-mobility',
    'home-intermediate-balanced', 'home-intermediate-strength', 'home-intermediate-cardio',
    'home-professional-balanced', 'home-professional-strength', 'home-professional-cardio',
    'gym-strength', 'gym-equipment-balanced', 'gym-full', 'gym-cardio', 'gym-mobility',
    'gym-intermediate-balanced', 'gym-intermediate-strength',
    'gym-professional-strength', 'gym-professional-balanced', 'gym-professional-cardio',
    'gym-intermediate-cardio'
];
for (const workoutId of workoutImageIds) {
    const imagePath = getWorkoutImagePath(workoutId);
    assert.ok(imagePath, `Expected a named image for ${workoutId}.`);
    assert.equal(fs.existsSync(path.join(__dirname, decodeURIComponent(imagePath))), true, `Missing workout image: ${imagePath}`);
}
assert.equal(getWorkoutImagePath('missing-workout'), null);

const unmatchedTutorials = [
    'Wall push-up', 'Glute bridge', 'March in place', 'Hip hinge', 'Bird dog',
    'Cat-cow movement', 'Low-impact jumping jack', 'Chair sit-to-stand',
    'Side steps and step-touch', 'Floor push-up', 'Fast-feet drill', 'Squat pulse'
];
assert.equal(tutorials.length, 41);
assert.deepEqual(
    tutorials.filter((tutorial) => getTutorialImageFrames(tutorial.name).length === 0).map((tutorial) => tutorial.name),
    unmatchedTutorials,
    'Only exercises without a close dataset match should use the fallback image.'
);
assert.equal(getTutorialImageFrames('Shoulder rolls and hip circles').length, 2,
    'Combined movement guides should show a relevant image for each movement.');
assert.equal(getExerciseImageUrl('Bodyweight_Squat', 0).endsWith('/Bodyweight_Squat/0.jpg'), true);
assert.equal(getExerciseImageUrl('Bodyweight_Squat', 2), null);
assert.equal(getExerciseImageUrl('Unmatched_Exercise', 0), null);
assert.equal(getExerciseImagePath('Bodyweight_Squat', 0), 'images.png/optimized/exercises/Bodyweight_Squat_0.webp');
assert.equal(getExerciseImagePath('Unmatched_Exercise', 0), null);
assert.equal(getTutorialImageFrames('Bodyweight squat')[0].fallbackUrl,
    getExerciseImageUrl('Bodyweight_Squat', 0), 'The upstream JPEG remains available as an image fallback.');
const tutorialImagePaths = tutorials.flatMap((tutorial) =>
    getTutorialImageFrames(tutorial.name).map((frame) => frame.url));
assert.equal(tutorialImagePaths.length, 58, 'Every matched tutorial frame should have an optimized local image.');
for (const imagePath of tutorialImagePaths) {
    assert.equal(fs.existsSync(path.join(__dirname, decodeURIComponent(imagePath))), true,
        `Missing tutorial image: ${imagePath}`);
}

const highAssessmentAnswers = {
    experience: 'over-2-years',
    strength: '90',
    endurance: '90',
    technique: '90',
    mobility: '90',
    consistency: '90'
};
const highAssessment = getFitnessAssessmentResult(highAssessmentAnswers, { date: new Date(2026, 2, 29, 12) });
assert.equal(highAssessment.valid, true);
assert.equal(highAssessment.result.score, 90);
assert.equal(highAssessment.result.level, 'advanced');
assert.equal(getFitnessAssessmentResult({
    experience: 'new', strength: '25', endurance: '25', technique: '25', mobility: '25', consistency: '20'
}).result.level, 'beginner');
assert.equal(getFitnessAssessmentResult({
    experience: '6-to-24-months', strength: '45', endurance: '45', technique: '45', mobility: '45', consistency: '65'
}).result.level, 'intermediate');
assert.equal(getFitnessAssessmentResult({
    experience: 'new', strength: '90', endurance: '90', technique: '90', mobility: '90', consistency: '90'
}).result.level, 'intermediate', 'Advanced classification requires established exercise experience.');
assert.equal(getFitnessAssessmentResult({
    experience: 'over-2-years', strength: '90', endurance: '90', technique: '90', mobility: '90'
}).result.level, 'intermediate', 'Advanced classification requires consistency evidence.');
const skippedAssessment = getFitnessAssessmentResult({
    experience: 'new', strength: '90', endurance: '', technique: '90', mobility: '45', consistency: ''
});
assert.equal(skippedAssessment.valid, true);
assert.equal(skippedAssessment.result.score, 80, 'Skipped categories should be excluded and remaining weights normalized.');
assert.equal(skippedAssessment.result.level, 'intermediate', 'Missing core category or consistency evidence prevents an advanced level.');
const skippedStrengthAndEndurance = getFitnessAssessmentResult({
    experience: 'over-2-years', strength: '', endurance: '', technique: '90', mobility: '70', consistency: '65'
});
assert.equal(skippedStrengthAndEndurance.valid, true, 'Users may skip both strength and endurance when uncomfortable assessing either.');
assert.equal(skippedStrengthAndEndurance.result.level, 'intermediate', 'Missing strength or endurance evidence prevents an advanced level.');
assert.equal(getFitnessAssessmentResult({ experience: 'new', strength: '45', technique: '45' }).valid, false);
assert.equal(getFitnessAssessmentResult({ experience: 'invalid', strength: '45', endurance: '45', technique: '45' }).valid, false);
const comparedAssessment = getFitnessAssessmentResult({
    ...highAssessmentAnswers,
    priorScores: [{ date: '2026-03-01', score: 45, level: 'intermediate' }]
}, { date: new Date(2026, 2, 29, 12) });
assert.equal(comparedAssessment.result.scoreChange, 45);
assert.equal(comparedAssessment.result.levelChanged, true);
assert.equal(getAssessmentTiming('2026-03-01', new Date(2026, 2, 28, 12)).eligible, false);
assert.equal(getAssessmentTiming('2026-03-01', new Date(2026, 2, 29, 12)).eligible, true);
assert.equal(getAssessmentTiming('2026-03-01', new Date(2026, 3, 5, 12)).daysUntilSuggested, 0);
assert.equal(getRecentConsistencyScore([], new Date(2026, 2, 29, 12)), null);
assert.equal(getRecentConsistencyScore([
    { date: '2026-02-31', duration: 20 }, { date: '2026-03-10', duration: 20 }
], new Date(2026, 2, 29, 12)), 20, 'Impossible calendar dates are not treated as workout activity.');
assert.equal(getRecentConsistencyScore([
    { date: '2026-03-02', duration: 20 }, { date: '2026-03-03', duration: 20 },
    { date: '2026-03-04', duration: 20 }, { date: '2026-03-05', duration: 20 }
], new Date(2026, 2, 29, 12)), 65);
assert.equal(getRecentConsistencyScore([
    { date: '2026-03-02', duration: 20 }, { date: '2026-03-03', duration: 20 },
    { date: '2026-03-04', duration: 20 }, { date: '2026-03-05', duration: 20 },
    { date: '2026-03-06', duration: 20 }, { date: '2026-03-07', duration: 20 },
    { date: '2026-03-08', duration: 20 }, { date: '2026-03-09', duration: 20 },
    { date: '2026-03-10', duration: 20 }, { date: '2026-03-11', duration: 20 },
    { date: '2026-03-12', duration: 20 }, { date: '2026-03-13', duration: 20 }
], new Date(2026, 2, 29, 12)), 90);
const assessmentWithLoggedConsistency = getFitnessAssessmentResult({
    experience: 'new',
    strength: '45',
    endurance: '45',
    technique: '45',
    mobility: '45',
    consistency: String(getRecentConsistencyScore([
        { date: '2026-03-02', duration: 20 }, { date: '2026-03-03', duration: 20 },
        { date: '2026-03-04', duration: 20 }, { date: '2026-03-05', duration: 20 }
    ], new Date(2026, 2, 29, 12)))
});
assert.equal(assessmentWithLoggedConsistency.valid, true);
assert.equal(assessmentWithLoggedConsistency.result.categories.consistency, 65);

assert.equal(normalizeLocation('At home'), 'home');
assert.equal(normalizeLocation('At the gym'), 'gym');
assert.equal(normalizeLocation('Gym'), 'gym');
assert.equal(normalizeMode('unknown'), 'home');
assert.equal(normalizeMode('gym'), 'gym');
assert.equal(normalizeTheme('light'), 'light');
assert.equal(normalizeTheme('dark'), 'dark');
assert.equal(normalizeTheme('unknown'), 'dark');
assert.equal(normalizeTheme(), 'dark');
assert.deepEqual([1, 2, 3, 4, 5].map(getDefaultTrainingDays), [
    [1], [1, 4], [1, 3, 5], [1, 2, 4, 6], [1, 2, 3, 4, 5]
], 'Default weekdays follow the selected frequency.');
assert.deepEqual(getSessionLengthOptions('beginner'), [10, 20, 30]);
assert.deepEqual(getSessionLengthOptions('intermediate'), [30, 45, 60]);
assert.deepEqual(getSessionLengthOptions('professional'), [60, 75, 90]);
assert.deepEqual(['beginner', 'intermediate', 'professional'].map(getDefaultSessionLength), [20, 45, 60]);
assert.deepEqual(createCanonicalPreferences({ frequency: 2 }).trainingDays, [1, 4],
    'Missing training days use the frequency-specific defaults.');
assert.deepEqual(createCanonicalPreferences({ frequency: 4, trainingDays: [0, 8] }).trainingDays, [1, 2, 4, 6],
    'Training days without valid weekdays use the frequency-specific defaults.');
assert.equal(createCanonicalPreferences({ level: 'intermediate' }).sessionLength, 45,
    'An intermediate plan defaults to a realistic 45-minute session.');
assert.equal(createCanonicalPreferences({ level: 'professional' }).sessionLength, 60,
    'A professional plan defaults to a realistic 60-minute session.');
assert.equal(createCanonicalPreferences({ level: 'professional', sessionLength: 75 }).sessionLength, 75,
    'A selected professional session length is preserved.');
assert.deepEqual(createCanonicalPreferences({
    goal: 'strength',
    planFocus: 'cardio',
    planLevel: 'intermediate',
    trainingLevel: 'professional',
    mode: 'gym',
    equipment: 'none',
    sessionLength: 30,
    trainingDays: [1, 4, 6]
}), {
    goal: 'strength',
    focus: 'cardio',
    level: 'intermediate',
    location: 'gym',
    equipment: 'none',
    equipmentInventory: [],
    sessionLength: 30,
    trainingDays: [1, 4, 6]
});
assert.deepEqual(createCanonicalPreferences({
    focus: ' MOBILITY ',
    planFocus: 'cardio',
    level: 'INTERMEDIATE',
    planLevel: 'professional',
    location: 'GYM',
    mode: 'home'
}), {
    goal: 'balanced',
    focus: 'mobility',
    level: 'intermediate',
    location: 'gym',
    equipment: 'any',
    equipmentInventory: null,
    sessionLength: 45,
    trainingDays: [1, 3, 5]
}, 'Valid canonical preferences take precedence over legacy values.');
assert.deepEqual(createCanonicalPreferences({
    focus: 'invalid',
    planFocus: 'cardio',
    level: 'invalid',
    trainingLevel: 'professional',
    location: 'invalid',
    mode: 'gym'
}), {
    goal: 'balanced',
    focus: 'cardio',
    level: 'professional',
    location: 'gym',
    equipment: 'any',
    equipmentInventory: null,
    sessionLength: 60,
    trainingDays: [1, 3, 5]
}, 'Invalid canonical preferences fall back to legacy values.');
assert.equal(createCanonicalPreferences({ equipment: 'any' }).equipmentInventory, null,
    'Legacy users with equipment set to any remain inventory-unrecorded.');
assert.deepEqual(createCanonicalPreferences({ equipment: 'none' }).equipmentInventory, [],
    'Legacy no-equipment preference upgrades to an explicit empty inventory.');
assert.deepEqual(createCanonicalPreferences({
    equipment: 'any',
    equipmentInventory: []
}), {
    goal: 'balanced',
    focus: 'balanced',
    level: 'beginner',
    location: 'home',
    equipment: 'none',
    equipmentInventory: [],
    sessionLength: 20,
    trainingDays: [1, 3, 5]
}, 'An explicitly saved empty inventory stays distinct from a missing inventory.');
assert.deepEqual(createCanonicalPreferences({
    equipment: 'none',
    equipmentInventory: ['dumbbells', 'exercise mat']
}).equipmentInventory, ['dumbbells', 'exercise mat'],
'A saved inventory takes precedence over the legacy equipment mode.');
assert.deepEqual(normalizeCanonicalPreferences({
    equipmentInventory: ['Dumbbells', 'barbell', 'dumbbells', 'Chair', 'unknown']
}).equipmentInventory, ['dumbbells', 'barbell', 'chair'],
'Equipment inventory normalization lowercases, filters, and removes duplicates.');
assert.deepEqual(resolveEquipmentInventorySelection(['dumbbells', 'jump rope'], true), {
    equipment: 'any',
    equipmentInventory: ['dumbbells', 'jump rope']
}, 'Multiple equipment selections are retained.');
assert.deepEqual(resolveEquipmentInventorySelection(['dumbbells', 'none'], true), {
    equipment: 'none',
    equipmentInventory: []
}, 'No equipment remains exclusive even if a stale item is also present.');
assert.deepEqual(resolveEquipmentInventorySelection([], false), {
    equipment: null,
    equipmentInventory: null
}, 'An untouched legacy inventory remains unrecorded.');
assert.equal(createCanonicalPreferences({ trainingDays: [1, 4, 6] }).trainingDays.length, 3,
    'Frequency remains derived from the canonical training-day list.');
assert.deepEqual(normalizeCanonicalPreferences({ trainingDays: [1, 2, 4, 6, 7] }).trainingDays,
    [1, 2, 4, 6, 7], 'Preferred training days support multiple weekdays within the existing limit.');
assert.deepEqual(createCanonicalPreferences(), {
    goal: 'balanced',
    focus: 'balanced',
    level: 'beginner',
    location: 'home',
    equipment: 'any',
    equipmentInventory: null,
    sessionLength: 20,
    trainingDays: [1, 3, 5]
}, 'Missing legacy preference fields use existing defaults.');
assert.deepEqual(createCanonicalPreferences({
    goal: 'cardio',
    planFocus: 'mobility'
}), {
    goal: 'cardio',
    focus: 'mobility',
    level: 'beginner',
    location: 'home',
    equipment: 'any',
    equipmentInventory: null,
    sessionLength: 20,
    trainingDays: [1, 3, 5]
}, 'Conflicting goal and planFocus values remain distinct.');
assert.equal(createCanonicalPreferences({
    planLevel: 'professional',
    trainingLevel: 'beginner'
}).level, 'professional', 'planLevel takes precedence over trainingLevel.');
assert.equal(createCanonicalPreferences({
    trainingLevel: 'intermediate'
}).level, 'intermediate', 'trainingLevel is the fallback when planLevel is absent.');
assert.deepEqual(normalizeCanonicalPreferences({
    trainingDays: [0, 8, 'invalid', 4, 4]
}).trainingDays, [4], 'Invalid and duplicate weekdays are removed.');
assert.deepEqual(normalizeCanonicalPreferences({
    trainingDays: [0, 8, 'invalid']
}).trainingDays, [1, 3, 5], 'An empty valid weekday set uses the existing weekday defaults.');
const preferenceSourceWithUnrelatedData = {
    goal: 'strength',
    planFocus: 'cardio',
    unrelatedSavedValue: 'keep-me'
};
const canonicalFromUnrelatedRecord = createCanonicalPreferences(preferenceSourceWithUnrelatedData);
assert.equal(canonicalFromUnrelatedRecord.goal, 'strength');
assert.equal(canonicalFromUnrelatedRecord.focus, 'cardio');
assert.equal(Object.hasOwn(canonicalFromUnrelatedRecord, 'unrelatedSavedValue'), false);
assert.equal(preferenceSourceWithUnrelatedData.unrelatedSavedValue, 'keep-me',
    'Constructing canonical preferences does not mutate unrelated saved fields.');
const existingScheduledSessions = { version: 2, sessions: [{ id: 'keep-session' }] };
const setupPreferenceState = updateCanonicalPreferences({
    trainingPlan: existingScheduledSessions,
    unrelatedSavedValue: 'keep-me'
}, {
    goal: 'strength',
    focus: 'strength',
    level: 'intermediate',
    location: 'gym',
    equipment: 'none',
    equipmentInventory: [],
    sessionLength: 30,
    trainingDays: [1, 4, 6]
});
assert.deepEqual(setupPreferenceState.canonicalPreferences, {
    goal: 'strength',
    focus: 'strength',
    level: 'intermediate',
    location: 'gym',
    equipment: 'none',
    equipmentInventory: [],
    sessionLength: 30,
    trainingDays: [1, 4, 6]
}, 'Setup updates all canonical preferences.');
assert.deepEqual([
    setupPreferenceState.goal, setupPreferenceState.planFocus, setupPreferenceState.planLevel,
    setupPreferenceState.trainingLevel, setupPreferenceState.mode, setupPreferenceState.frequency
], ['strength', 'strength', 'intermediate', 'intermediate', 'gym', 3],
'Setup keeps legacy fields synchronized and derives frequency.');
assert.equal(setupPreferenceState.trainingPlan, existingScheduledSessions,
    'Preference updates preserve scheduled sessions.');
assert.equal(setupPreferenceState.unrelatedSavedValue, 'keep-me',
    'Preference updates preserve unrelated saved data.');
const inventoryPreferenceState = updateCanonicalPreferences(setupPreferenceState, {
    equipmentInventory: ['dumbbells', 'resistance bands', 'jump rope']
});
assert.deepEqual(inventoryPreferenceState.canonicalPreferences.equipmentInventory,
    ['dumbbells', 'resistance bands', 'jump rope'],
'Multiple selected equipment items are stored canonically.');
assert.equal(inventoryPreferenceState.equipment, 'any',
    'A non-empty equipment inventory remains compatible with legacy any mode.');
assert.equal(inventoryPreferenceState.unrelatedSavedValue, 'keep-me',
    'Updating equipment inventory preserves unrelated user data.');
assert.equal(inventoryPreferenceState.trainingPlan, existingScheduledSessions,
    'Updating equipment inventory preserves existing scheduled sessions.');
const serializedInventoryState = JSON.parse(JSON.stringify(inventoryPreferenceState));
assert.deepEqual(serializedInventoryState.canonicalPreferences.equipmentInventory,
    ['dumbbells', 'resistance bands', 'jump rope'],
'Equipment inventory survives preference serialization.');
const focusedPreferenceState = updateCanonicalPreferences(setupPreferenceState, { focus: 'mobility' });
assert.deepEqual([
    focusedPreferenceState.canonicalPreferences.goal, focusedPreferenceState.canonicalPreferences.focus,
    focusedPreferenceState.goal, focusedPreferenceState.planFocus
], ['strength', 'mobility', 'strength', 'mobility'],
'Dashboard focus changes do not change the broader goal.');
const locatedPreferenceState = updateCanonicalPreferences(focusedPreferenceState, { location: 'home' });
assert.deepEqual([locatedPreferenceState.canonicalPreferences.location, locatedPreferenceState.mode], ['home', 'home'],
    'Location updates keep canonical and legacy fields synchronized.');
const leveledPreferenceState = updateCanonicalPreferences(locatedPreferenceState, { level: 'professional' });
assert.deepEqual([
    leveledPreferenceState.canonicalPreferences.level,
    leveledPreferenceState.planLevel,
    leveledPreferenceState.trainingLevel
], ['professional', 'professional', 'professional'],
'Level updates keep canonical and legacy fields synchronized.');
assert.equal(isValidDateKey('2026-02-28'), true);
assert.equal(isValidDateKey('2026-02-30'), false);
assert.equal(isValidDateKey('2026-2-03'), false);
const normalizedLegacyLogs = normalizeWorkoutLogs([
    { id: 7, name: '  Legacy workout  ', duration: '25', date: '2026-10-28', legacyField: 'kept' },
    { id: 7, name: 'Invalid legacy entry', duration: 'not-a-number', date: 'invalid-date' },
    null
]);
assert.equal(normalizedLegacyLogs.length, 3, 'Normalization preserves every stored log row.');
assert.equal(normalizedLegacyLogs[0].name, 'Legacy workout');
assert.equal(normalizedLegacyLogs[0].duration, 25);
assert.equal(normalizedLegacyLogs[0].legacyField, 'kept');
assert.equal(Object.prototype.hasOwnProperty.call(normalizedLegacyLogs[0], 'exercises'), false,
    'Legacy records are not unnecessarily migrated to the new exercise array.');
assert.equal(Object.prototype.hasOwnProperty.call(normalizedLegacyLogs[0], 'notes'), false,
    'Legacy records do not gain optional notes unless notes were stored.');
assert.notEqual(normalizedLegacyLogs[0].id, normalizedLegacyLogs[1].id, 'Duplicate stored IDs are repaired.');
assert.equal(normalizedLegacyLogs[1].duration, 0);
assert.equal(normalizedLegacyLogs[1].date, 'invalid-date');
assert.equal(normalizedLegacyLogs[2].date, '');
assert.equal(normalizeWorkoutLog({ duration: -5 }).duration, 0);
const undatedLogVariants = normalizeWorkoutLogs([
    { id: 710, duration: 20 },
    { id: 711, duration: 20, date: null },
    { id: 712, duration: 20, date: '' },
    { id: 713, duration: 20, date: '   ' }
]);
assert.deepEqual(undatedLogVariants.map(log => log.date), ['', '', '', ''],
'Missing, null, empty, and whitespace-only dates remain undated during normalization.');
assert.equal(normalizeWorkoutLog({
    id: 714, duration: 20, date: 'not-a-date'
}).date, 'not-a-date', 'Malformed non-empty date values remain available for review.');
assert.equal(normalizeWorkoutLog({
    id: 715, duration: 20, date: '2026-10-26'
}).date, '2026-10-26', 'Valid historical dates remain unchanged.');
assert.equal(normalizeWorkoutLog({
    id: 716, duration: 20, date: '2099-01-01'
}).date, '2099-01-01', 'Valid future dates remain preserved by normalization.');
const multiExerciseWorkout = normalizeWorkoutLog({
    id: 740,
    name: 'Strength session',
    location: 'home',
    duration: 35,
    feeling: 'Good',
    date: '2026-10-28',
    planLevel: 'beginner',
    workoutId: 'home-beginner-strength',
    scheduledSessionId: 'scheduled-740',
    sessionId: 'session-740',
    exercises: [
        { id: 'squat', name: 'Goblet squat', sets: '3', reps: '8', weight: '12.5', weightUnit: 'kg', notes: 'Controlled reps' },
        { id: 'push-up', name: 'Push-up', sets: 2, reps: 10 }
    ],
    notes: '  Felt strong  '
}, 0, '2026-10-28');
assert.deepEqual(multiExerciseWorkout.exercises, [
    { id: 'squat', name: 'Goblet squat', sets: 3, reps: 8, weight: 12.5, weightUnit: 'kg', notes: 'Controlled reps' },
    { id: 'push-up', name: 'Push-up', sets: 2, reps: 10 }
], 'Multiple exercises preserve optional weight and notes while normalizing entered values.');
assert.equal(multiExerciseWorkout.notes, 'Felt strong');
assert.deepEqual(getWorkoutLogExercises(multiExerciseWorkout), multiExerciseWorkout.exercises);
const legacyExerciseWorkout = normalizeWorkoutLog({
    id: 742,
    movement: 'Dumbbell row',
    sets: 3,
    reps: 10,
    weight: 20,
    weightUnit: 'lb'
}, 0, '2026-10-28');
assert.deepEqual(getWorkoutLogExercises(legacyExerciseWorkout), [{
    id: 'legacy-742', name: 'Dumbbell row', sets: 3, reps: 10, weight: 20, weightUnit: 'lb'
}], 'Legacy flat exercise fields are readable as one exercise without changing their stored shape.');
assert.deepEqual(getWorkoutLogExercises({
    id: 743, movement: 'Wall push-up', sets: 2, reps: 10, weight: 0, weightUnit: 'kg'
}), [{ id: 'legacy-743', name: 'Wall push-up', sets: 2, reps: 10 }],
'Legacy zero weight is treated as an absent optional load.');
assert.deepEqual(getWorkoutLogExercises({ id: 744, name: 'No exercise details' }), []);
assert.deepEqual(normalizeWorkoutLog({
    exercises: [{ id: 'empty', name: '', sets: '', reps: '', weight: '', notes: '' }]
}, 0, '2026-10-28').exercises, [], 'An empty optional exercise row is not normalized into a saved exercise.');
const preservedWorkoutFields = normalizeWorkoutLog({
    id: 745, name: 'Preserved record', location: 'gym', duration: 28, feeling: 'Good', date: '2026-10-28',
    planLevel: 'beginner', workoutId: 'gym-beginner-strength', scheduledSessionId: 'scheduled-745',
    sessionId: 'session-745', movement: 'Bench press', sets: 3, reps: 8, weight: 30, weightUnit: 'kg',
    exercises: [{ name: 'Bench press', sets: 3, reps: 8 }], notes: 'Keep existing fields'
}, 0, '2026-10-28');
for (const [field, expected] of Object.entries({
    id: 745, name: 'Preserved record', location: 'gym', duration: 28, feeling: 'Good', date: '2026-10-28',
    planLevel: 'beginner', workoutId: 'gym-beginner-strength', scheduledSessionId: 'scheduled-745',
    sessionId: 'session-745', movement: 'Bench press', sets: 3, reps: 8, weight: 30, weightUnit: 'kg'
})) {
    assert.equal(preservedWorkoutFields[field], expected, `New exercise data preserves the existing ${field} field.`);
}
const fullWorkoutDetails = getWorkoutHistoryDetails({
    id: 501, name: 'Recorded session', date: '2026-11-27', duration: 42, location: 'gym',
    feeling: 'Challenging', movement: 'Goblet squat', sets: 3, reps: 8, weight: 12.5, weightUnit: 'kg'
});
assert.deepEqual(fullWorkoutDetails, {
    name: 'Recorded session', date: '2026-11-27', duration: 42, location: 'At the gym',
    feeling: 'Challenging', movement: 'Goblet squat', sets: 3, reps: 8, weight: 12.5, weightUnit: 'kg',
    notes: '', exercises: [{ id: 'legacy-501', name: 'Goblet squat', sets: 3, reps: 8, weight: 12.5, weightUnit: 'kg' }]
}, 'Workout detail data reflects only the selected record’s stored information.');
const multipleExerciseDetails = getWorkoutHistoryDetails(multiExerciseWorkout);
assert.deepEqual(multipleExerciseDetails.exercises, multiExerciseWorkout.exercises,
    'Details expose all recorded movements and their optional fields.');
assert.equal(multipleExerciseDetails.notes, 'Felt strong', 'Workout notes are available to the details dialog.');
assert.equal(getWorkoutHistoryExerciseSummary(multiExerciseWorkout), '2 exercises',
    'History summarizes multi-exercise logs without overcrowding the row or card.');
assert.equal(getWorkoutHistoryExerciseSummary(legacyExerciseWorkout), '1 exercise · Dumbbell row',
    'History continues showing the movement name for legacy records.');
assert.equal(getWorkoutHistoryExerciseSummary({ id: 744 }), '',
    'History reports no exercise summary when no exercise data was recorded.');
const noExerciseWorkoutDetails = getWorkoutHistoryDetails({
    id: 502, name: 'Manual session', date: '2026-11-26', duration: 20, location: 'home', feeling: 'Good'
});
assert.equal(noExerciseWorkoutDetails.movement, '');
assert.equal(noExerciseWorkoutDetails.sets, null);
assert.equal(noExerciseWorkoutDetails.reps, null);
assert.equal(noExerciseWorkoutDetails.weight, null);
assert.deepEqual(noExerciseWorkoutDetails.exercises, []);
assert.equal(noExerciseWorkoutDetails.notes, '');
const zeroWeightWorkoutDetails = getWorkoutHistoryDetails({
    movement: 'Wall push-up', sets: 2, reps: 10, weight: 0, weightUnit: 'lb'
});
assert.equal(zeroWeightWorkoutDetails.weight, null, 'Zero or missing weight is not shown as a recorded load.');
assert.equal(zeroWeightWorkoutDetails.weightUnit, 'lb');
assert.equal(getWorkoutHistoryDetails({ duration: 0 }).duration, null,
    'A zero duration is presented as unavailable rather than a misleading completed duration.');
assert.equal(getWorkoutHistoryDetails(null), null);
const historyFilterLogs = [
    { id: 3, name: 'Morning Run', location: 'home', duration: 40, date: '2026-11-25', feeling: 'Energetic' },
    { id: 1, name: 'Evening Strength', location: 'At the gym', duration: 20, date: '2026-11-26', feeling: 'Good' },
    { id: 2, name: 'Home Strength', location: 'At home', duration: 60, date: '2026-11-25', feeling: 'Good' },
    { id: 4, name: 'Gym Recovery', location: 'gym', duration: 20, date: '2026-11-23', feeling: 'Tired', movement: 'Squat' }
];
const originalHistoryFilterLogs = JSON.parse(JSON.stringify(historyFilterLogs));
const historyFilterIds = filters => getFilteredWorkoutLogs(historyFilterLogs, filters).map(log => log.id);
assert.deepEqual(historyFilterIds({ search: 'mOrNiNg' }), [3], 'Workout-name search is case-insensitive.');
assert.deepEqual(historyFilterIds({ search: 'squat' }), [], 'Search matches workout names only, not exercise details.');
assert.deepEqual(historyFilterIds({ location: 'home' }), [2, 3], 'Home filtering uses normalized locations.');
assert.deepEqual(historyFilterIds({ location: 'gym' }), [1, 4], 'Gym filtering uses normalized locations.');
assert.deepEqual(historyFilterIds({ feeling: 'Good' }), [1, 2]);
assert.deepEqual(historyFilterIds({ feeling: 'energetic' }), [3], 'Legacy/imported feeling labels remain filterable.');
assert.deepEqual(historyFilterIds({ feeling: 'Tired' }), [4]);
assert.deepEqual(historyFilterIds({ feeling: 'all' }), [1, 2, 3, 4], 'The All feelings option does not filter records.');
assert.deepEqual(historyFilterIds({ search: 'STRENGTH', location: 'home', feeling: 'good' }), [2],
    'Search, location, and feeling filters compose together.');
assert.deepEqual(historyFilterIds({ search: 'no matching workout' }), []);
assert.deepEqual(historyFilterIds({ sort: 'newest' }), [1, 2, 3, 4],
    'Newest-first remains the default and ties are resolved by ID.');
assert.deepEqual(historyFilterIds({ sort: 'oldest' }), [4, 2, 3, 1]);
assert.deepEqual(historyFilterIds({ sort: 'longest' }), [2, 3, 1, 4],
    'Longest-duration ties are resolved by newest date, then ID.');
assert.deepEqual(historyFilterIds({ sort: 'shortest' }), [1, 4, 3, 2],
    'Shortest-duration ties are resolved by newest date, then ID.');
assert.equal(getWorkoutHistoryViewState([], []), 'empty', 'No stored records use the original empty-history state.');
assert.equal(getWorkoutHistoryViewState(historyFilterLogs, []), 'no-matches',
    'Existing records with no filter matches use a distinct no-match state.');
assert.equal(getWorkoutHistoryViewState(historyFilterLogs, [historyFilterLogs[0]]), 'results');
const historyFilterDate = new Date(2026, 10, 28, 12);
const historyStatsBeforeFilters = getStats(historyFilterLogs, historyFilterDate);
const historyExportBeforeFilters = buildCompleteDataExport({ logs: historyFilterLogs }, '2026-11-28T12:00:00.000Z');
getFilteredWorkoutLogs(historyFilterLogs, { search: 'strength', location: 'home', feeling: 'Good', sort: 'longest' });
assert.deepEqual(historyFilterLogs, originalHistoryFilterLogs, 'Filtering and sorting never mutate stored log records.');
assert.deepEqual(getStats(historyFilterLogs, historyFilterDate), historyStatsBeforeFilters,
    'History filters do not change statistics computed from the full log set.');
assert.deepEqual(historyExportBeforeFilters.data.logs, originalHistoryFilterLogs,
    'Exports include every original log, not a filtered view.');
assert.equal(validateWorkoutLog({
    name: 'Workout', location: 'At home', duration: 20, feeling: 'Good', date: '2026-10-28',
    movement: '', sets: '', reps: '', weight: ''
}).valid, true);
const localToday = new Date();
const localTodayKey = `${localToday.getFullYear()}-${String(localToday.getMonth() + 1).padStart(2, '0')}-${String(localToday.getDate()).padStart(2, '0')}`;
const newWorkoutTodayPayload = {
    name: 'Today workout', location: 'At home', duration: 20, feeling: 'Good', date: localTodayKey
};
assert.equal(validateWorkoutLog(newWorkoutTodayPayload).valid, true,
'A new workout with the form default of today remains valid.');
assert.equal(normalizeWorkoutLog({ ...newWorkoutTodayPayload, id: 717 }).date, localTodayKey,
'An explicitly dated new workout retains the date supplied by the form.');
assert.equal(validateWorkoutLog({
    name: 'Workout', location: 'At home', duration: 301, feeling: 'Good', date: '2026-10-28'
}).valid, false);
assert.equal(validateWorkoutLog({
    name: 'Workout', location: 'At home', duration: 20, feeling: 'Good', date: '2026-02-30'
}).valid, false);
assert.equal(validateWorkoutLog({
    name: 'Workout', location: 'At home', duration: 20, feeling: 'Good', date: '2099-01-01'
}).valid, false);
assert.equal(validateWorkoutLog({
    name: 'Workout', location: 'invalid', duration: 20, feeling: 'Good', date: '2026-10-28'
}).valid, false);
assert.equal(validateWorkoutLog({
    name: 'Workout', location: 'At home', duration: 20, feeling: 'Good', date: '2026-10-28',
    movement: 'Squat', sets: '2', reps: ''
}).valid, false, 'Partial exercise details cannot be saved.');
const exerciseValidationBase = {
    name: 'Workout', location: 'At home', duration: 20, feeling: 'Good', date: '2026-10-28'
};
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [
        { id: 'one', name: 'Squat', sets: '3', reps: '8', weight: '12.5', weightUnit: 'kg', notes: 'Slow tempo' },
        { name: 'Push-up', sets: 2, reps: 10 }
    ],
    notes: 'Good session'
}).valid, true, 'A complete multi-exercise record accepts optional per-exercise and workout notes.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: 'Bodyweight squat', sets: 3, reps: 12 }]
}).valid, true, 'Weight and notes are optional for a valid exercise.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: 'Bodyweight squat', sets: 3, reps: 12, weight: '', notes: '' }]
}).valid, true, 'Blank optional weight and notes do not block saving.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{}, { id: 'blank', name: '', sets: '', reps: '', weight: '', notes: '' }]
}).valid, true, 'Empty optional exercise entries are ignored.');
assert.deepEqual(normalizeWorkoutExercises([
    {}, { id: 'blank', name: '', sets: '', reps: '', weight: '', notes: '' }
]), []);
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: 'Squat', sets: 0, reps: 8 }]
}).valid, false, 'Sets must be positive.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: 'Squat', sets: 3, reps: 1.5 }]
}).valid, false, 'Reps must be a positive whole number.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: '', sets: 3, reps: 8 }]
}).valid, false, 'A nonempty exercise entry requires a name.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: 'Squat', sets: '', reps: 8 }]
}).valid, false, 'A nonempty exercise entry requires sets.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: 'Squat', sets: 3, reps: '' }]
}).valid, false, 'A nonempty exercise entry requires reps.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: ['not an exercise object']
}).valid, false, 'Malformed exercise entries are rejected.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: 'Squat', sets: 3, reps: 8, weight: -1 }]
}).valid, false, 'Optional weight is validated when supplied.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [{ name: 'Squat', sets: 3, reps: 8, notes: 12 }]
}).valid, false, 'Exercise notes must be text when supplied.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    exercises: [],
    notes: 'Workout-level notes are optional'
}).valid, true, 'A workout without exercise details can still be saved.');
assert.equal(validateWorkoutLog({
    ...exerciseValidationBase,
    notes: 12
}).valid, false, 'Workout-level notes must be text when supplied.');
const exerciseCommitPayload = {
    ...exerciseValidationBase,
    duration: 32,
    sessionId: 'exercise-phase-one-session',
    exercises: [
        { id: 'exercise-one', name: 'Deadlift', sets: 3, reps: 5, weight: 40, weightUnit: 'kg' },
        { id: 'exercise-two', name: 'Plank', sets: 3, reps: 30, notes: 'Seconds per set' }
    ],
    notes: 'Logged without changing session identity'
};
const exerciseCommitState = { logs: [], trainingPlan: null };
assert.equal(commitWorkoutLogToState(exerciseCommitState, exerciseCommitPayload, { persist: () => true }).success, true);
assert.deepEqual(exerciseCommitState.logs[0].exercises, exerciseCommitPayload.exercises);
assert.equal(exerciseCommitState.logs[0].sessionId, exerciseCommitPayload.sessionId);
assert.equal(commitWorkoutLogToState(exerciseCommitState, exerciseCommitPayload, { persist: () => true }).error,
    'duplicate-session', 'Exercise details do not change duplicate-session protection.');
assert.equal(exerciseCommitState.logs.length, 1);
assert.deepEqual(getStats(exerciseCommitState.logs, new Date(2026, 9, 28, 12)), {
    week: 1, total: 1, minutes: 32, weekMinutes: 32
}, 'Workout statistics continue to use the saved date and duration, independent of exercise details.');
const exerciseExport = buildCompleteDataExport(
    { logs: exerciseCommitState.logs },
    '2026-10-28T12:00:00.000Z'
);
assert.deepEqual(exerciseExport.data.logs, exerciseCommitState.logs,
    'Export retains new exercise data and top-level notes without changing the existing log structure.');
assert.equal(getTrainingLevelLabel('intermediate'), 'Intermediate');
assert.equal(getTrainingLevelLabel('professional'), 'Professional');
assert.equal(getLevelPlanMeta('intermediate').heading, 'Your intermediate plan.');
assert.equal(getLevelPlanMeta('intermediate').startButton, 'Start my intermediate plan');
assert.ok(getWorkoutPoolForLevel('intermediate', 'home').length >= 1);
assert.ok(getWorkoutPoolForLevel('intermediate', 'home').some(workout => workout.level.toLowerCase().includes('intermediate')));
assert.equal(getRecommendedWorkout('beginner', 'home', 'strength').id, 'home-beginner-strength',
    'A verified bodyweight strength option is available without assuming equipment.');
assert.equal(getRecommendedWorkout('intermediate', 'home', 'balanced').id, 'home-intermediate-balanced',
    'A verified bodyweight balanced workout can be recommended with unknown inventory.');
assert.equal(getRecommendedWorkout('intermediate', 'home', 'cardio').id, 'home-intermediate-cardio');
assert.equal(getRecommendedWorkout('professional', 'gym', 'balanced').id, 'gym-bodyweight-balanced');
assert.equal(getRecommendedWorkout('professional', 'gym', 'cardio').id, 'gym-floor-cardio',
    'A compatible all-level cardio workout is used when the level-specific option needs equipment.');
assert.equal(getRecommendedWorkout('beginner', 'gym', 'mobility').id, 'gym-mobility');
const shortEquipmentFreeWorkout = getRecommendedWorkout('beginner', 'home', 'mobility', { sessionLength: 10, equipment: 'none' });
assert.ok(shortEquipmentFreeWorkout.duration <= 10);
assert.equal(isEquipmentFreeWorkout(shortEquipmentFreeWorkout), true,
    'Equipment-free recommendations must have a catalog label with an explicit no-equipment option.');
assert.equal(getRecommendedWorkout('beginner', 'home', 'strength', { equipment: 'none' }).id, 'home-beginner-strength',
    'Optional chair support does not prevent the bodyweight strength workout from being equipment-free.');
assert.equal(getRecommendedWorkout('beginner', 'gym', 'strength', { equipment: 'any' }).id, 'gym-bodyweight-strength',
    'An unrecorded equipment preference still permits an explicitly equipment-free workout.');
assert.equal(getRecommendedWorkout('beginner', 'gym', 'strength', { equipment: 'none' }).id, 'gym-bodyweight-strength',
    'A gym strength recommendation can use its explicit equipment-free alternative.');
assert.equal(applyWorkoutPreferences([{ equipment: 'Machines' }], { equipment: 'none' }), null,
    'Equipment filtering returns no match when no candidate is equipment-free.');

const reviewFreeWorkout = workouts.find(workout => workout.id === 'home-cardio');
assert.equal(applyWorkoutPreferences([{
    ...reviewFreeWorkout,
    equipmentRequirements: { ...reviewFreeWorkout.equipmentRequirements, reviewRequired: true }
}], {}), null, 'Workout-level review flags block recommendations.');
assert.equal(applyWorkoutPreferences([{
    ...reviewFreeWorkout,
    exerciseEquipment: reviewFreeWorkout.exerciseEquipment.map((exercise, index) =>
        index === 0 ? { ...exercise, reviewRequired: true } : exercise)
}], {}), null, 'Exercise-level review flags block recommendations.');
assert.equal(evaluateWorkoutEquipmentCompatibility(
    workouts.find(workout => workout.id === 'home-dumbbell-strength'), null
).compatible, false, 'Unknown inventory cannot confirm required dumbbells.');
assert.equal(evaluateWorkoutEquipmentCompatibility(
    workouts.find(workout => workout.id === 'home-cardio'), null
).compatible, true, 'Unknown inventory can confirm a fully equipment-free workout.');
assert.equal(evaluateWorkoutEquipmentCompatibility(
    workouts.find(workout => workout.id === 'home-dumbbell-strength'), []
).compatible, false, 'An explicitly empty inventory does not satisfy required dumbbells.');

const ordinaryDumbbellStrength = getRecommendedWorkout('beginner', 'home', 'strength', {
    equipmentInventory: ['dumbbells']
});
assert.equal(ordinaryDumbbellStrength.id, 'home-dumbbell-strength',
    'Ordinary recommendations can select an inventory-specific workout when its equipment is recorded.');
assert.equal(evaluateWorkoutEquipmentCompatibility(ordinaryDumbbellStrength, ['dumbbells']).compatible, true);
assert.equal(getRecommendedWorkout('beginner', 'home', 'strength', {
    equipmentInventory: ['resistance bands']
}).id, 'home-band-strength', 'Inventory filtering can select a compatible equipment-specific alternative.');
assert.equal(getRecommendedWorkout('beginner', 'home', 'balanced', {
    equipmentInventory: ['dumbbells']
}).id, 'home-dumbbell-circuit',
    'A partial inventory selects the compatible balanced alternative rather than assuming a bench.');
assert.equal(getRecommendedWorkout('beginner', 'home', 'balanced', {
    equipmentInventory: ['dumbbells', 'bench']
}).id, 'home-equipment-balanced');
assert.equal(getRecommendedWorkout('beginner', 'home', 'balanced', {
    equipmentInventory: []
}).id, 'home-foundation', 'An explicit empty inventory selects the verified equipment-free balanced option.');

assert.equal(getDailyRecommendedWorkout('beginner', 'home', 'strength').id, 'home-beginner-strength',
    'Daily recommendations can use the verified bodyweight strength option when inventory is unknown.');
assert.equal(getDailyRecommendedWorkout('beginner', 'home', 'balanced', {
    equipmentInventory: []
}).id, 'home-foundation', 'Daily recommendations use a verified no-equipment balanced option.');
const dailyDumbbellStrength = getDailyRecommendedWorkout('beginner', 'home', 'strength', {
    equipmentInventory: ['dumbbells']
});
assert.equal(dailyDumbbellStrength.id, 'home-dumbbell-strength');
assert.equal(evaluateWorkoutEquipmentCompatibility(dailyDumbbellStrength, ['dumbbells']).compatible, true);

const dumbbellGymStrength = getDailyRecommendedWorkout('beginner', 'gym', 'strength', {
    equipmentInventory: ['gym machines', 'dumbbells']
});
assert.equal(dumbbellGymStrength.id, 'gym-strength',
    'A recorded inventory with the required machine and dumbbells permits the compatible gym strength workout.');
assert.equal(evaluateWorkoutEquipmentCompatibility(dumbbellGymStrength, ['gym machines', 'dumbbells']).compatible, true);

const verifiedGymBalanced = getDailyRecommendedWorkout('beginner', 'gym', 'balanced', {
    equipmentInventory: ['dumbbells', 'bench', 'exercise mat', 'treadmill', 'gym machines']
});
assert.equal(verifiedGymBalanced.id, 'gym-equipment-balanced',
    'The new beginner gym balanced workout is recommended when its stated machine and dumbbell requirements are present.');
assert.deepEqual(verifiedGymBalanced.equipmentRequirements.required, ['gym machines', 'dumbbells']);
assert.equal(evaluateWorkoutEquipmentCompatibility(verifiedGymBalanced,
    ['dumbbells', 'bench', 'exercise mat', 'treadmill', 'gym machines']).compatible, true);
assert.deepEqual(verifiedGymBalanced.exerciseEquipment[3].alternativeGroups[0].map((option) => option.required),
    [['chest press machine'], ['dumbbells', 'bench']],
    'The gym balanced chest press accepts the specified machine or dumbbell-and-bench option.');
assert.equal(getDailyRecommendedWorkout('beginner', 'gym', 'balanced', {
    equipmentInventory: ['gym machines']
}).id, 'gym-bodyweight-balanced',
    'A gym balanced workout falls back to its verified no-equipment option when the selected inventory is insufficient.');
assert.equal(getRecommendedWorkout('beginner', 'gym', 'balanced').id, 'gym-bodyweight-balanced',
    'Without inventory, gym recommendations can use the all-level equipment-free workout.');
assert.equal(getRecommendedWorkout('beginner', 'gym', 'strength', { equipment: 'none' }).id, 'gym-bodyweight-strength',
    'An exact-level equipment-dependent recommendation falls back to a compatible all-level strength workout.');
assert.equal(getRecommendedWorkout('beginner', 'gym', 'cardio', { equipment: 'none' }).id, 'gym-floor-cardio',
    'An exact-level machine-based cardio recommendation falls back to compatible no-equipment cardio.');

const homeBalancedInventory = ['dumbbells', 'bench', 'exercise mat', 'treadmill', 'gym machines'];
const verifiedHomeBalanced = getDailyRecommendedWorkout('beginner', 'home', 'balanced', {
    equipmentInventory: homeBalancedInventory
});
assert.equal(verifiedHomeBalanced.id, 'home-equipment-balanced',
    'The new beginner home balanced workout matches the selected dumbbells and bench.');
assert.deepEqual(verifiedHomeBalanced.equipmentRequirements.required, ['dumbbells', 'bench']);
assert.deepEqual(verifiedHomeBalanced.equipmentRequirements.optional, ['exercise mat']);
assert.equal(evaluateWorkoutEquipmentCompatibility(verifiedHomeBalanced, ['dumbbells', 'bench']).compatible, true,
    'A mat is optional and does not block the home workout.');
assert.equal(getDailyRecommendedWorkout('beginner', 'home', 'balanced', {
    equipmentInventory: ['treadmill', 'gym machines']
}).id, 'home-foundation',
    'The no-equipment home balanced option remains available when inventory lacks the equipment-based workout requirements.');
assert.equal(getRecommendedWorkout('beginner', 'home', 'balanced').id, 'home-foundation',
    'The corrected home foundation metadata makes the no-equipment balanced match available.');
assert.ok(['home', 'gym'].every((mode) => buildLevelWeeklyPlan('beginner', mode)
    .every((day) => !['home-equipment-balanced', 'gym-equipment-balanced'].includes(day.workout?.id))),
'Equipment-specific workouts stay out of plans until an inventory is recorded.');
assert.equal(workouts.find((workout) => workout.id === 'home-foundation').equipmentRequirements.reviewRequired, false,
    'The home foundation exercises have explicit equipment-free options and no longer require review.');
assert.match(getDailyWorkoutNoMatchMessage('balanced'), /balanced workout.*choose another focus/i,
    'No-match guidance names the selected focus and tells the user where to choose another.');
const unchangedFocusPreferences = { equipmentInventory: ['treadmill', 'gym machines'], planFocus: 'balanced' };
assert.equal(getDailyRecommendedWorkout('beginner', 'home', unchangedFocusPreferences.planFocus,
    unchangedFocusPreferences).id, 'home-foundation',
    'A verified equipment-free balanced workout remains available when the recorded gear does not match.');
assert.equal(unchangedFocusPreferences.planFocus, 'balanced',
    'Checking a no-match does not silently change the selected focus.');
assert.equal(getDailyRecommendedWorkout('beginner', 'home', 'cardio', unchangedFocusPreferences).id, 'home-treadmill-cardio',
    'The user can select a different focus and receive a verified matching workout.');
assert.equal(unchangedFocusPreferences.planFocus, 'balanced',
    'Trying another focus leaves preferences unchanged until the user explicitly selects it.');
const locationChangedPreferences = updateCanonicalPreferences({
    mode: 'gym',
    planFocus: 'balanced',
    equipmentInventory: homeBalancedInventory
}, { location: 'home' });
assert.equal(locationChangedPreferences.mode, 'home');
assert.equal(locationChangedPreferences.planFocus, 'balanced',
    'Changing location preserves the selected focus when the current focus has no match.');
assert.deepEqual(locationChangedPreferences.equipmentInventory, homeBalancedInventory,
    'Changing location preserves the selected equipment inventory.');

const multiEquipmentCardio = getDailyRecommendedWorkout('intermediate', 'gym', 'cardio', {
    equipmentInventory: ['treadmill', 'dumbbells', 'exercise mat']
});
assert.equal(multiEquipmentCardio.id, 'gym-intermediate-cardio',
    'Multiple inventory items allow the matching intermediate gym cardio workout without changing its focus or level.');
assert.equal(evaluateWorkoutEquipmentCompatibility(
    multiEquipmentCardio,
    ['treadmill', 'dumbbells', 'exercise mat']
).compatible, true);

const noEquipmentMobility = getDailyRecommendedWorkout('beginner', 'home', 'mobility', {
    equipmentInventory: []
});
assert.equal(noEquipmentMobility.id, 'home-mobility',
    'An explicitly empty inventory can recommend a fully verified equipment-free workout.');
assert.equal(evaluateWorkoutEquipmentCompatibility(noEquipmentMobility, []).compatible, true);
const noMachineGymStrength = getDailyRecommendedWorkout('beginner', 'gym', 'strength', {
    equipmentInventory: ['treadmill']
});
assert.equal(noMachineGymStrength.id, 'gym-bodyweight-strength',
    'Unavailable gym equipment falls back to the compatible equipment-free strength option.');
assert.equal(evaluateWorkoutEquipmentCompatibility(noMachineGymStrength, ['treadmill']).compatible, true);
const verifiedIntermediateGymBalanced = getDailyRecommendedWorkout('intermediate', 'gym', 'balanced', {
    equipmentInventory: ['gym machines', 'treadmill', 'exercise bike', 'dumbbells', 'barbell', 'bench']
});
assert.equal(verifiedIntermediateGymBalanced.id, 'gym-intermediate-machine-circuit',
    'A verified same-focus workout can replace the review-flagged intermediate gym balanced candidate.');
assert.equal(evaluateWorkoutEquipmentCompatibility(verifiedIntermediateGymBalanced,
    ['gym machines', 'treadmill', 'exercise bike', 'dumbbells', 'barbell', 'bench']).compatible, true);

assert.equal(getDailyRecommendedWorkout('beginner', 'home', 'cardio', { equipmentInventory: [] }).id, 'home-cardio',
    'Recorded inventories continue to respect beginner-level recommendations.');
assert.equal(getDailyRecommendedWorkout('intermediate', 'home', 'cardio', { equipmentInventory: [] }).id, 'home-intermediate-cardio',
    'Recorded inventories continue to respect intermediate-level recommendations.');
assert.equal(getDailyRecommendedWorkout('professional', 'home', 'cardio', { equipmentInventory: [] }).id, 'home-professional-cardio',
    'Recorded inventories continue to respect professional-level recommendations.');
const durationMatchedCardio = getDailyRecommendedWorkout('beginner', 'gym', 'cardio', {
    equipmentInventory: ['treadmill'], sessionLength: 20
});
assert.equal(durationMatchedCardio.id, 'gym-cardio',
    'Recorded inventories retain location, focus, and session-duration preferences.');
assert.equal(durationMatchedCardio.duration, 20);
assert.equal(getDailyRecommendedWorkout('beginner', 'gym', 'cardio', {
    equipmentInventory: ['treadmill'], sessionLength: 10
}).id, 'gym-cardio',
    'When no cardio session is as short as requested, the nearest matching-focus workout is chosen instead of another focus.');

assert.equal(getRecommendedWorkout('beginner', 'gym', 'strength', { equipment: 'any' }).id, 'gym-bodyweight-strength',
    'An unrecorded legacy equipment preference still permits an explicitly equipment-free workout.');
assert.equal(getDailyRecommendedWorkout('beginner', 'gym', 'strength', {
    equipment: 'any', equipmentInventory: null
}).id, 'gym-bodyweight-strength',
    'Daily recommendations use the equipment-free fallback when inventory remains unknown.');
const equipmentWeeklyPlan = buildLevelWeeklyPlan('beginner', 'home', {
    goal: 'balanced',
    equipment: 'any',
    equipmentInventory: ['dumbbells', 'bench'],
    trainingDays: [1, 2, 3, 5]
});
const equipmentWeeklyWorkouts = equipmentWeeklyPlan
    .filter(day => day.type === 'training' && day.workout)
    .map(day => day.workout);
assert.ok(equipmentWeeklyWorkouts.some(workout => workout.id === 'home-equipment-balanced'),
    'A new weekly plan can schedule a verified workout using selected equipment.');
assert.equal(equipmentWeeklyPlan.find(day => day.weekday === 1).workout.id, 'home-equipment-balanced',
    'The first training day prioritizes a compatible workout that uses the selected equipment.');
assert.ok(equipmentWeeklyWorkouts.every(workout =>
    evaluateWorkoutEquipmentCompatibility(workout, ['dumbbells', 'bench']).compatible
), 'Every newly generated workout is compatible with the selected equipment.');
const dumbbellUsePlan = buildLevelWeeklyPlan('beginner', 'home', {
    goal: 'balanced',
    equipmentInventory: ['dumbbells'],
    trainingDays: [1, 2]
});
assert.deepEqual(
    dumbbellUsePlan.filter(day => day.type === 'training').map(day => day.workout.id),
    ['home-dumbbell-circuit', 'home-dumbbell-strength'],
    'When dumbbells are selected, the planner searches other focuses for compatible dumbbell workouts before using free alternatives.'
);
const jumpRopeUsePlan = buildLevelWeeklyPlan('beginner', 'gym', {
    goal: 'balanced',
    equipmentInventory: ['jump rope'],
    trainingDays: [1]
});
assert.equal(jumpRopeUsePlan.find(day => day.type === 'training').workout.id, 'gym-jump-rope-cardio',
    'Equipment-specific cardio is chosen when it is the compatible way to use the selected gym equipment.');
const unknownEquipmentWeeklyPlan = buildLevelWeeklyPlan('beginner', 'home', {
    goal: 'balanced',
    equipment: 'any',
    equipmentInventory: null,
    trainingDays: [1, 3, 5]
});
const unknownEquipmentWeeklyWorkouts = unknownEquipmentWeeklyPlan
    .filter(day => day.type === 'training' && day.workout)
    .map(day => day.workout);
assert.ok(unknownEquipmentWeeklyWorkouts.length > 0
    && unknownEquipmentWeeklyWorkouts.every(isEquipmentFreeWorkout),
'Weekly fallback only chooses verified equipment-free workouts when inventory is unknown.');
assert.ok(unknownEquipmentWeeklyWorkouts.every(workout =>
    !workout.equipmentRequirements.reviewRequired
        && workout.exerciseEquipment.every(exercise => !exercise.reviewRequired)
), 'Unknown-inventory weekly plans never include workout- or exercise-level review flags.');
const variedEquipmentWeek = buildLevelWeeklyPlan('beginner', 'home', {
    goal: 'balanced',
    equipment: 'any',
    equipmentInventory: ['dumbbells', 'bench'],
    trainingDays: [1, 2, 3, 4, 5]
});
const variedEquipmentWorkoutIds = variedEquipmentWeek
    .filter(day => day.type === 'training' && day.workout)
    .map(day => day.workout.id);
assert.ok(variedEquipmentWorkoutIds.includes('home-equipment-balanced')
    && variedEquipmentWorkoutIds.includes('home-dumbbell-circuit'),
    'Repeated balanced sessions rotate between distinct workouts that use the selected dumbbells.');
const bandEquipmentWeek = buildLevelWeeklyPlan('beginner', 'home', {
    goal: 'balanced',
    equipment: 'any',
    equipmentInventory: ['resistance bands'],
    trainingDays: [1, 2]
});
assert.ok(bandEquipmentWeek.some(day => day.workout?.id === 'home-band-strength'),
    'A selected resistance band can appear in a compatible weekly workout.');
const additionalEquipmentCoverage = [
    ['home', 'barbell', 'home-barbell-strength'],
    ['home', 'bench', 'home-bench-strength'],
    ['home', 'exercise mat', 'home-mat-mobility'],
    ['home', 'chair', 'home-chair-strength'],
    ['home', 'treadmill', 'home-treadmill-cardio'],
    ['home', 'exercise bike', 'home-bike-cardio'],
    ['home', 'jump rope', 'home-jump-rope-cardio'],
    ['home', 'gym machines', 'home-machine-strength'],
    ['gym', 'dumbbells', 'gym-dumbbell-strength'],
    ['gym', 'barbell', 'gym-barbell-strength'],
    ['gym', 'resistance bands', 'gym-band-strength'],
    ['gym', 'kettlebell', 'gym-kettlebell-strength'],
    ['gym', 'bench', 'gym-bench-strength'],
    ['gym', 'exercise mat', 'gym-mat-mobility'],
    ['gym', 'chair', 'gym-chair-strength'],
    ['gym', 'jump rope', 'gym-jump-rope-cardio']
];
for (const [location, equipment, expectedWorkoutId] of additionalEquipmentCoverage) {
    const weeklyPlan = buildLevelWeeklyPlan('beginner', location, {
        goal: 'balanced',
        equipment: 'any',
        equipmentInventory: [equipment],
        trainingDays: [1, 2, 3, 4, 5]
    });
    assert.ok(weeklyPlan.some(day => day.workout?.id === expectedWorkoutId),
        `The ${location} weekly plan includes a workout for selected ${equipment}.`);
    const workout = workouts.find(candidate => candidate.id === expectedWorkoutId);
    assert.equal(evaluateWorkoutEquipmentCompatibility(workout, [equipment]).compatible, true,
        `The ${expectedWorkoutId} workout uses only available ${equipment}.`);
}
const scheduledEquipmentPlan = generateTrainingPlan({
    preferences: {
        planLevel: 'beginner',
        mode: 'home',
        goal: 'balanced',
        equipment: 'any',
        equipmentInventory: ['dumbbells', 'bench'],
        trainingDays: [1]
    },
    weekStart: '2026-11-02'
});
assert.deepEqual(
    scheduledEquipmentPlan.sessions.filter(session => session.type === 'workout').map(session => session.workoutId),
    ['home-equipment-balanced'],
    'Generated scheduled sessions use a verified workout that matches the selected equipment.'
);
const scheduledProfessionalPlan = generateTrainingPlan({
    preferences: {
        planLevel: 'professional',
        mode: 'home',
        goal: 'balanced',
        sessionLength: 75,
        trainingDays: [1]
    },
    weekStart: '2026-11-02'
});
const scheduledProfessionalSession = scheduledProfessionalPlan.sessions.find(session => session.type === 'workout');
assert.equal(scheduledProfessionalSession.plannedDuration, 75,
    'New professional sessions save their selected plan duration.');
const scheduledProfessionalWeek = getTrainingPlanWeekSessions(scheduledProfessionalPlan, '2026-11-02');
assert.equal(scheduledProfessionalWeek[0].workout.duration, 75,
    'The weekly calendar displays the selected professional session length.');
assert.ok(scheduledProfessionalWeek[0].workout.moves.some(move => /Additional balanced block/.test(move)),
    'The scheduled professional workout includes extended guided steps.');
const olderProfessionalSession = {
    id: 'older-professional-session',
    date: '2026-11-17',
    type: 'workout',
    status: 'scheduled',
    workoutId: 'home-professional-balanced',
    completedLogId: null,
    rescheduledFrom: null,
    createdAt: '2026-11-10T12:00:00.000Z'
};
const olderProfessionalPlanState = {
    planLevel: 'professional',
    mode: 'home',
    goal: 'balanced',
    sessionLength: 90,
    trainingDays: [2],
    trainingPlan: { version: 2, weekStarts: ['2026-11-16'], sessions: [olderProfessionalSession] }
};
initializeTrainingPlanState(olderProfessionalPlanState, () => true, { weekStart: '2026-11-16' });
const updatedProfessionalSession = olderProfessionalPlanState.trainingPlan.sessions
    .find(session => session.id === olderProfessionalSession.id);
assert.equal(updatedProfessionalSession.date, olderProfessionalSession.date);
assert.equal(updatedProfessionalSession.plannedDuration, 90,
    'Startup adds the selected duration to older future sessions without changing their schedule identity.');
const equipmentFreeWeeklyPlan = buildLevelWeeklyPlan('beginner', 'home', {
    goal: 'balanced',
    equipment: 'none',
    equipmentInventory: [],
    trainingDays: [1, 2, 3, 5]
});
const equipmentFreeWeeklyWorkouts = equipmentFreeWeeklyPlan
    .filter(day => day.type === 'training' && day.workout)
    .map(day => day.workout);
assert.equal(equipmentFreeWeeklyWorkouts.length, 4,
    'A no-equipment week fills every selected training day when verified workouts are available.');
assert.ok(equipmentFreeWeeklyWorkouts.every(workout =>
    evaluateWorkoutEquipmentCompatibility(workout, []).compatible
), 'A no-equipment plan only schedules verified equipment-free workouts.');
assert.equal(new Set(equipmentFreeWeeklyWorkouts.map(workout => workout.id)).size, equipmentFreeWeeklyWorkouts.length,
    'A no-equipment home week uses distinct workouts when compatible alternatives are available.');
const equipmentFreeGymWeek = buildLevelWeeklyPlan('beginner', 'gym', {
    goal: 'balanced',
    equipment: 'none',
    equipmentInventory: [],
    trainingDays: [1, 3, 5]
});
const equipmentFreeGymWorkouts = equipmentFreeGymWeek
    .filter(day => day.type === 'training' && day.workout)
    .map(day => day.workout);
assert.deepEqual(equipmentFreeGymWorkouts.map(workout => workout.id), [
    'gym-bodyweight-balanced', 'gym-bodyweight-strength', 'gym-floor-cardio'
], 'No-equipment gym plans use distinct balanced, strength, and cardio options.');
assert.ok(equipmentFreeGymWorkouts.every(workout =>
    evaluateWorkoutEquipmentCompatibility(workout, []).compatible
), 'No-equipment gym plan alternatives all match an empty equipment inventory.');
const scheduledEquipmentFreePlan = generateTrainingPlan({
    preferences: {
        planLevel: 'beginner',
        mode: 'home',
        goal: 'balanced',
        equipment: 'none',
        equipmentInventory: [],
        trainingDays: [1, 2, 3, 5]
    },
    weekStart: '2026-11-02'
});
const scheduledEquipmentFreeWorkouts = scheduledEquipmentFreePlan.sessions
    .filter(session => session.type === 'workout')
    .map(session => workouts.find(workout => workout.id === session.workoutId));
assert.ok(scheduledEquipmentFreeWorkouts.length > 0
    && scheduledEquipmentFreeWorkouts.every(workout => evaluateWorkoutEquipmentCompatibility(workout, []).compatible),
    'Generated no-equipment sessions only include verified equipment-free workouts.');
assert.deepEqual(
    scheduledEquipmentFreePlan.sessions.filter(session => session.type === 'workout').map(session => session.date),
    ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-06'],
    'Every chosen no-equipment training weekday receives a scheduled workout, using another verified focus when needed.'
);
const incompleteNoEquipmentPlan = generateTrainingPlan({
    preferences: {
        planLevel: 'beginner',
        mode: 'home',
        goal: 'balanced',
        equipment: 'none',
        equipmentInventory: [],
        trainingDays: [1, 3, 5, 6]
    },
    weekStart: '2026-11-16',
    createdAt: '2026-11-15T12:00:00.000Z'
});
incompleteNoEquipmentPlan.sessions = incompleteNoEquipmentPlan.sessions
    .filter(session => !['2026-11-16', '2026-11-18'].includes(session.date));
const existingNoEquipmentSessions = structuredClone(incompleteNoEquipmentPlan.sessions);
const incompleteNoEquipmentState = {
    planLevel: 'beginner',
    mode: 'home',
    goal: 'balanced',
    equipment: 'none',
    equipmentInventory: [],
    trainingDays: [1, 3, 5, 6],
    trainingPlan: incompleteNoEquipmentPlan
};
const noEquipmentBackfill = initializeTrainingPlanState(incompleteNoEquipmentState, () => true, {
    weekStart: '2026-11-16',
    createdAt: '2026-11-15T12:00:00.000Z'
});
assert.equal(noEquipmentBackfill.success, true);
assert.deepEqual(
    incompleteNoEquipmentState.trainingPlan.sessions
        .filter(session => session.type === 'workout' && ['2026-11-16', '2026-11-18'].includes(session.date))
        .map(session => session.date),
    ['2026-11-16', '2026-11-18'],
    'Startup plan initialization fills previously missing selected days with verified no-equipment sessions.'
);
for (const session of existingNoEquipmentSessions) {
    assert.deepEqual(incompleteNoEquipmentState.trainingPlan.sessions.find(candidate => candidate.id === session.id), session,
        'Filling a missing day leaves existing sessions exactly as saved.');
}
const priorUpcomingPlan = generateTrainingPlan({
    preferences: {
        planLevel: 'beginner',
        mode: 'home',
        goal: 'balanced',
        equipment: 'any',
        trainingDays: [1, 2, 3, 5]
    },
    weekStart: '2026-11-16',
    createdAt: '2026-11-15T12:00:00.000Z'
});
priorUpcomingPlan.sessions = priorUpcomingPlan.sessions.map(session => {
    if (session.date === '2026-11-17') return { ...session, status: 'missed' };
    if (session.date === '2026-11-18') return { ...session, status: 'completed', completedLogId: 77 };
    return session;
});
const refreshPlanState = {
    planLevel: 'beginner',
    mode: 'home',
    goal: 'balanced',
    equipment: 'any',
    equipmentInventory: ['dumbbells', 'bench'],
    trainingDays: [1, 2, 3, 5],
    trainingPlan: priorUpcomingPlan,
    logs: [{ id: 77, date: '2026-11-18', workoutId: 'home-mobility' }],
    unrelatedSavedValue: 'keep-me'
};
const completedBeforeRefresh = structuredClone(refreshPlanState.trainingPlan.sessions.find(session => session.date === '2026-11-18'));
const missedBeforeRefresh = structuredClone(refreshPlanState.trainingPlan.sessions.find(session => session.date === '2026-11-17'));
const refreshResult = refreshFutureScheduledTrainingPlanState(refreshPlanState, () => true, {
    today: '2026-11-15',
    createdAt: '2026-11-15T12:00:00.000Z'
});
assert.equal(refreshResult.success, true);
assert.deepEqual(refreshPlanState.trainingPlan.sessions.find(session => session.date === '2026-11-18'), completedBeforeRefresh,
    'Refreshing upcoming sessions preserves completed scheduled history exactly.');
assert.deepEqual(refreshPlanState.trainingPlan.sessions.find(session => session.date === '2026-11-17'), missedBeforeRefresh,
    'Refreshing upcoming sessions preserves missed sessions exactly.');
assert.ok(refreshPlanState.trainingPlan.sessions
    .filter(session => session.status === 'scheduled' && session.type === 'workout')
    .every(session => evaluateWorkoutEquipmentCompatibility(
        workouts.find(workout => workout.id === session.workoutId), ['dumbbells', 'bench']
    ).compatible), 'Refreshed future sessions match the selected equipment.');
assert.ok(refreshPlanState.trainingPlan.sessions.some(session =>
    session.status === 'scheduled' && session.workoutId === 'home-equipment-balanced'
), 'Refreshing upcoming sessions applies the selected equipment to a suitable workout.');
assert.deepEqual(refreshPlanState.logs, [{ id: 77, date: '2026-11-18', workoutId: 'home-mobility' }]);
assert.equal(refreshPlanState.unrelatedSavedValue, 'keep-me');
const expectedWorkoutIdsAndTitles = [
    ['home-foundation', 'Full-body foundation'],
    ['home-equipment-balanced', 'Dumbbell & bench balance'],
    ['home-dumbbell-circuit', 'Dumbbell full-body circuit'],
    ['home-dumbbell-strength', 'Dumbbell strength basics'],
    ['home-band-strength', 'Resistance-band strength'],
    ['home-kettlebell-strength', 'Kettlebell strength basics'],
    ['home-barbell-strength', 'Light barbell basics'],
    ['home-bench-strength', 'Bench-supported strength'],
    ['home-mat-mobility', 'Mat mobility reset'],
    ['home-chair-strength', 'Chair strength starter'],
    ['home-treadmill-cardio', 'Easy treadmill walk'],
    ['home-bike-cardio', 'Easy exercise-bike ride'],
    ['home-jump-rope-cardio', 'Beginner jump-rope intervals'],
    ['home-machine-strength', 'Home machine basics'],
    ['home-beginner-strength', 'Home strength basics'],
    ['home-cardio', 'Feel-good cardio'],
    ['home-mobility', 'Stretch & reset'],
    ['home-intermediate-balanced', 'Balanced body circuit'],
    ['home-intermediate-strength', 'Strength rhythm'],
    ['home-intermediate-dumbbell-strength', 'Dumbbell strength builder'],
    ['home-intermediate-treadmill-cardio', 'Treadmill pace intervals'],
    ['home-intermediate-cardio', 'Power step circuit'],
    ['home-professional-balanced', 'Total-body performance flow'],
    ['home-professional-strength', 'Strength endurance block'],
    ['home-professional-barbell-strength', 'Barbell strength and control'],
    ['home-professional-kettlebell-strength', 'Kettlebell strength endurance'],
    ['home-professional-cardio', 'Threshold cardio flow'],
    ['gym-strength', 'Gym strength starter'],
    ['gym-equipment-balanced', 'Machines & dumbbells balance'],
    ['gym-full', 'Full-body gym basics'],
    ['gym-cardio', 'Easy cardio session'],
    ['gym-mobility', 'Gym mobility reset'],
    ['gym-bodyweight-balanced', 'Gym bodyweight basics'],
    ['gym-bodyweight-strength', 'Gym floor strength'],
    ['gym-floor-cardio', 'Low-impact gym cardio'],
    ['gym-intermediate-balanced', 'Balanced gym circuit'],
    ['gym-intermediate-machine-circuit', 'Machine strength circuit'],
    ['gym-intermediate-dumbbell-strength', 'Dumbbell push-pull builder'],
    ['gym-intermediate-strength', 'Gym strength builder'],
    ['gym-intermediate-cardio', 'Intervals for power'],
    ['gym-professional-strength', 'Heavy compound focus'],
    ['gym-professional-balanced', 'Performance full-body session'],
    ['gym-professional-strength-circuit', 'Advanced strength circuit'],
    ['gym-professional-bike-intervals', 'Professional bike endurance intervals'],
    ['gym-professional-cardio', 'Performance interval circuit'],
    ['gym-dumbbell-strength', 'Gym dumbbell basics'],
    ['gym-barbell-strength', 'Gym barbell basics'],
    ['gym-band-strength', 'Gym resistance-band basics'],
    ['gym-kettlebell-strength', 'Gym kettlebell basics'],
    ['gym-bench-strength', 'Gym bench basics'],
    ['gym-mat-mobility', 'Gym mat mobility'],
    ['gym-chair-strength', 'Gym chair strength'],
    ['gym-jump-rope-cardio', 'Gym jump-rope intervals']
];
assert.deepEqual(workouts.map(({ id, title }) => [id, title]), expectedWorkoutIdsAndTitles,
    'Existing workout IDs and titles are unchanged.');
assert.ok(workouts.every((workout) => {
    const metadata = workout.equipmentRequirements;
    return metadata
        && Array.isArray(metadata.required)
        && Array.isArray(metadata.alternativeGroups)
        && metadata.alternativeGroups.every((group) => Array.isArray(group)
            && group.length >= 2 && group.every((equipment) => typeof equipment === 'string'))
        && Array.isArray(metadata.optional)
        && typeof metadata.equipmentFree === 'boolean'
        && typeof metadata.reviewRequired === 'boolean'
        && typeof metadata.reviewNote === 'string'
        && (!metadata.reviewRequired || metadata.reviewNote.length > 0);
}), 'Every workout has valid structured equipment metadata.');
assert.deepEqual(
    workouts.filter((workout) => workout.equipmentRequirements.equipmentFree).map((workout) => workout.id),
    [
        'home-foundation', 'home-beginner-strength', 'home-cardio', 'home-mobility',
        'home-intermediate-balanced', 'home-intermediate-strength', 'home-intermediate-cardio',
        'home-professional-balanced', 'home-professional-cardio', 'gym-mobility',
        'gym-bodyweight-balanced', 'gym-bodyweight-strength', 'gym-floor-cardio'
    ],
    'Catalog entries with verified bodyweight or no-equipment options are identified as equipment-free.'
);
assert.deepEqual(workouts.find((workout) => workout.id === 'gym-strength')
    .equipmentRequirements.required, ['gym machines'],
'Required equipment is distinct from optional equipment.');
assert.deepEqual(workouts.find((workout) => workout.id === 'gym-cardio')
    .equipmentRequirements.alternativeGroups, [['treadmill', 'stationary bike']],
'Alternative equipment is represented as an alternative group.');
assert.deepEqual(workouts.find((workout) => workout.id === 'home-beginner-strength')
    .equipmentRequirements.optional, ['chair'],
'Optional equipment is represented separately.');
assert.ok(workouts.some((workout) => workout.equipmentRequirements.reviewRequired),
    'Ambiguous catalog entries are explicitly flagged for review.');
assert.ok(workouts.every((workout) =>
    Array.isArray(workout.exerciseEquipment)
    && workout.exerciseEquipment.length === workout.moves.length
    && workout.exerciseEquipment.every((exercise, index) =>
        exercise.exercise === workout.moves[index]
        && Array.isArray(exercise.required)
        && Array.isArray(exercise.alternativeGroups)
        && exercise.alternativeGroups.every((group) => Array.isArray(group)
            && group.length >= 2
            && group.every((option) => typeof option.label === 'string'
                && Array.isArray(option.required)
                && typeof option.equipmentFree === 'boolean'))
        && Array.isArray(exercise.optional)
        && typeof exercise.equipmentFree === 'boolean'
        && typeof exercise.reviewRequired === 'boolean'
        && typeof exercise.reviewNote === 'string'
        && (!exercise.reviewRequired || exercise.reviewNote.length > 0)
    )
), 'Every exercise has valid equipment metadata paired to its unchanged catalog text.');
const intermediateGymBalanced = workouts.find((workout) => workout.id === 'gym-intermediate-balanced');
assert.ok(intermediateGymBalanced.exerciseEquipment.filter((exercise) => exercise.required.length > 0).length >= 3
    && intermediateGymBalanced.equipmentRequirements.reviewRequired,
'One workout can represent distinct exercise requirements and retain its workout-level review flag.');
const homeIntermediateCardioMoves = workouts.find((workout) => workout.id === 'home-intermediate-cardio').exerciseEquipment;
assert.deepEqual(homeIntermediateCardioMoves[1].alternativeGroups[0].map((option) => option.exercise),
    ['step-ups', 'alternating knee drives'],
'Exercise alternatives are attached to the step-up movement, not the whole workout.');
assert.deepEqual(homeIntermediateCardioMoves[3].alternativeGroups[0].map((option) => option.exercise),
    ['jump rope', 'fast feet'],
'Jump rope and fast feet alternatives are attached to their own exercise.');
const professionalHomeStrength = workouts.find((workout) => workout.id === 'home-professional-strength');
assert.deepEqual(professionalHomeStrength.exerciseEquipment[2].alternativeGroups[0].map((option) => [
    option.exercise, option.required, option.equipmentFree
]), [
    ['push-ups', [], true],
    ['band presses', ['resistance band'], false]
], 'Push-up and band-press alternatives carry their own equipment requirements.');
assert.deepEqual(workouts.find((workout) => workout.id === 'home-mobility')
    .exerciseEquipment[1].optional, ['exercise mat'],
'Optional equipment is attached to the relevant exercise.');
assert.deepEqual(workouts.find((workout) => workout.id === 'gym-intermediate-strength')
    .exerciseEquipment[2].alternativeGroups[0].map((option) => option.required),
[['dumbbells'], ['chest press machine']],
'Dumbbell and machine options remain associated with the same press exercise.');
assert.ok(workouts.every((workout) => {
    const allMovesCanBeEquipmentFree = workout.exerciseEquipment.every((exercise) =>
        !exercise.reviewRequired
        && (exercise.equipmentFree || exercise.alternativeGroups.some((group) =>
            group.some((option) => option.equipmentFree)))
    );
    return !workout.equipmentRequirements.equipmentFree || (
        allMovesCanBeEquipmentFree
        && !workout.equipmentRequirements.reviewRequired
        && workout.equipmentRequirements.required.length === 0
    );
}), 'Workout-level equipment-free status requires an equipment-free option for every exercise.');
assert.ok(workouts.every((workout) => workout.moves.length === workout.exerciseEquipment.length),
    'Backward-compatible workout selectors retain the existing moves arrays.');
assert.deepEqual(normalizeEquipmentInventory(['Dumbbell', 'Stationary Bike', 'resistance band', 'unknown']),
    {
        recorded: true,
        status: 'recorded',
        items: ['dumbbells', 'exercise bike', 'resistance bands'],
        unknownItems: ['unknown']
    }, 'Equipment inventories normalize aliases, duplicates, and unrecognized values.');
assert.equal(normalizeEquipmentInventory([]).recorded, true,
    'An explicitly empty equipment inventory is recorded.');
assert.equal(normalizeEquipmentInventory(null).recorded, false,
    'A legacy inventory that was never recorded remains distinguishable.');
assert.equal(hasEquipment(['gym machines'], 'leg press machine'), true,
    'The gym-machines inventory matches a specific catalog machine requirement.');
assert.equal(hasEquipment(['chair'], 'chair'), true,
    'A saved chair inventory matches chair-dependent exercise requirements.');
assert.deepEqual(checkRequiredEquipment(['dumbbells', 'barbell'], ['dumbbells']).missingEquipment,
    ['barbell'], 'Required equipment checks report only unavailable items.');

const legPressMetadata = workouts.find((workout) => workout.id === 'gym-strength').exerciseEquipment[1];
assert.equal(evaluateExerciseEquipmentCompatibility(legPressMetadata, ['gym machines']).compatible, true,
    'An exercise is compatible when the user has its required equipment.');
const missingLegPressEquipment = evaluateExerciseEquipmentCompatibility(legPressMetadata, []);
assert.equal(missingLegPressEquipment.compatible, false);
assert.deepEqual(missingLegPressEquipment.missingEquipment, ['leg press machine'],
    'An explicitly empty inventory reports missing required equipment.');
assert.equal(missingLegPressEquipment.inventoryStatus, 'recorded');
const chairSquatMetadata = workouts.find((workout) => workout.id === 'home-foundation').exerciseEquipment[1];
assert.deepEqual(chairSquatMetadata.required, []);
assert.deepEqual(chairSquatMetadata.optional, ['chair']);
const chairSquatWithChair = evaluateExerciseEquipmentCompatibility(chairSquatMetadata, ['chair']);
assert.equal(chairSquatWithChair.compatible, true,
    'Chair support is optional for the bodyweight squat alternative.');
assert.deepEqual(chairSquatWithChair.missingEquipment, []);
assert.deepEqual(chairSquatWithChair.unresolvedMetadata, []);

const balancedBikeMetadata = intermediateGymBalanced.exerciseEquipment[3];
assert.deepEqual(balancedBikeMetadata.alternativeGroups[0].map((option) => option.required),
    [['treadmill'], ['stationary bike']],
    'The intermediate balanced bike exercise matches its workout-level treadmill/bike alternatives.');
assert.deepEqual(evaluateExerciseEquipmentCompatibility(balancedBikeMetadata, ['treadmill'])
    .availableAlternatives.map((option) => option.label), ['treadmill']);
assert.deepEqual(evaluateExerciseEquipmentCompatibility(balancedBikeMetadata, ['exercise bike'])
    .availableAlternatives.map((option) => option.label), ['stationary bike']);

const professionalFinisherWorkout = workouts.find((workout) => workout.id === 'gym-professional-strength');
const professionalFinisherMetadata = professionalFinisherWorkout.exerciseEquipment[4];
assert.deepEqual(professionalFinisherMetadata.alternativeGroups[0].map((option) => option.required),
    [['sled'], ['stationary bike']],
    'The professional finisher retains its specifically identified sled and bike alternatives.');
assert.equal(professionalFinisherMetadata.reviewRequired, false,
    'The fully specified finisher alternatives do not need an exercise-level review flag.');
assert.equal(professionalFinisherWorkout.equipmentRequirements.reviewRequired, true,
    'Unresolved equipment elsewhere in the professional workout remains flagged at workout level.');
assert.equal(evaluateExerciseEquipmentCompatibility(professionalFinisherMetadata, ['exercise bike']).compatible, true);

const pressAlternatives = workouts.find((workout) => workout.id === 'gym-intermediate-strength').exerciseEquipment[2];
const availablePressAlternative = evaluateExerciseEquipmentCompatibility(pressAlternatives, ['dumbbells']);
assert.equal(availablePressAlternative.compatible, true,
    'A valid equipment alternative makes the exercise compatible.');
assert.deepEqual(availablePressAlternative.availableAlternatives.map((option) => option.label),
    ['dumbbell bench press'], 'Only alternatives supported by inventory are returned as available.');
assert.deepEqual(availablePressAlternative.optionalEquipment, [],
    'Exercise optional equipment is returned separately and is not required.');

const optionalMatExercise = workouts.find((workout) => workout.id === 'home-mobility').exerciseEquipment[1];
const optionalMatResult = evaluateExerciseEquipmentCompatibility(optionalMatExercise, []);
assert.equal(optionalMatResult.compatible, true,
    'Optional equipment does not prevent an otherwise equipment-free exercise from matching.');
assert.deepEqual(optionalMatResult.missingEquipment, []);

const verifiedFreeExercise = workouts.find((workout) => workout.id === 'home-cardio').exerciseEquipment[0];
assert.equal(evaluateExerciseEquipmentCompatibility(verifiedFreeExercise, []).compatible, true,
    'A verified equipment-free exercise works with an explicit empty inventory.');
assert.equal(evaluateExerciseEquipmentCompatibility(verifiedFreeExercise, null).compatible, true,
    'A verified equipment-free exercise remains compatible with unrecorded inventory.');

const legacyRequiredExercise = evaluateExerciseEquipmentCompatibility(legPressMetadata, null);
assert.equal(legacyRequiredExercise.compatible, false,
    'Unrecorded inventory does not imply access to required equipment.');
assert.equal(legacyRequiredExercise.inventoryStatus, 'unrecorded');
assert.deepEqual(legacyRequiredExercise.missingEquipment, [],
    'Unrecorded inventory does not falsely claim specific items are missing.');

const missingExerciseMetadata = evaluateExerciseEquipmentCompatibility({ exercise: 'Unspecified move' }, []);
assert.equal(missingExerciseMetadata.compatible, false,
    'Missing exercise metadata is not assumed to be equipment-free.');
assert.ok(missingExerciseMetadata.unresolvedMetadata.length > 0);
const ambiguousExercise = workouts.find((workout) => workout.id === 'home-foundation').exerciseEquipment[1];
const ambiguousExerciseResult = evaluateExerciseEquipmentCompatibility(ambiguousExercise, ['chair']);
assert.equal(ambiguousExerciseResult.compatible, true,
    'The explicit bodyweight/chair alternative no longer requires metadata review.');
assert.deepEqual(ambiguousExerciseResult.unresolvedMetadata, []);

const gymStrengthWorkout = workouts.find((workout) => workout.id === 'gym-strength');
const compatibleGymWorkout = evaluateWorkoutEquipmentCompatibility(gymStrengthWorkout, ['gym machines']);
assert.equal(compatibleGymWorkout.compatible, true,
    'Workout compatibility requires all exercises and workout-level requirements to match.');
assert.equal(compatibleGymWorkout.exercises.length, gymStrengthWorkout.moves.length);
const gymCardioAlternatives = evaluateWorkoutEquipmentCompatibility(
    workouts.find((workout) => workout.id === 'gym-cardio'),
    ['treadmill']
);
assert.equal(gymCardioAlternatives.compatible, true);
assert.ok(gymCardioAlternatives.availableAlternatives.some((alternative) =>
    alternative.scope === 'workout' && alternative.equipment === 'treadmill'
), "Workout-level alternatives identify the user's available option.");
const incompatibleGymWorkout = evaluateWorkoutEquipmentCompatibility(gymStrengthWorkout, []);
assert.equal(incompatibleGymWorkout.compatible, false);
assert.ok(incompatibleGymWorkout.missingEquipment.includes('leg press machine'));
const unresolvedWorkout = evaluateWorkoutEquipmentCompatibility(
    workouts.find((workout) => workout.id === 'home-foundation'),
    ['chair']
);
assert.equal(unresolvedWorkout.compatible, true,
    'The home foundation workout is compatible with a chair or with no equipment.');
assert.deepEqual(unresolvedWorkout.unresolvedMetadata, []);
assert.ok(workouts.every((workout) => {
    const result = evaluateWorkoutEquipmentCompatibility(workout, []);
    return typeof result.compatible === 'boolean'
        && result.exercises.length === workout.moves.length;
}), 'The compatibility engine returns a structured result for every catalog workout.');
assert.match(getPlanGuidance('cardio'), /speak comfortably/);
assert.match(getPlanGuidance('strength'), /resistance/);
assert.match(getPlanGuidance('mobility'), /force a stretch/);
assert.match(buildWeeklyRoutine('strength', 4), /4 sessions this week.*nonconsecutive days/);
assert.equal(tutorials.length, 41);
assert.ok(tutorials.every(tutorial => tutorial.name && tutorial.intro && tutorial.cues.length >= 3 && tutorial.avoid && tutorial.easier));
assert.equal(new Set(tutorials.map(tutorial => tutorial.name.trim().toLowerCase())).size, tutorials.length);
assert.ok(tutorials.some(tutorial => tutorial.name === 'Split squat'));
assert.ok(tutorials.some(tutorial => tutorial.name === 'Jump rope'));
assert.ok(tutorials.some(tutorial => tutorial.name === 'Chest press machine'));
const beginnerWeek = buildLevelWeeklyPlan('beginner', 'home');
const professionalWeek = buildLevelWeeklyPlan('professional', 'gym');
assert.equal(beginnerWeek.length, 7);
assert.equal(beginnerWeek[0].workout.level, 'Beginner');
assert.equal(professionalWeek[0].workout.id, 'gym-bodyweight-balanced');
assert.equal(professionalWeek[0].workout.level, 'All levels',
    'Weekly planning keeps the balanced focus by selecting the compatible all-level bodyweight option.');
assert.equal(isEquipmentFreeWorkout(professionalWeek[0].workout), true);
assert.equal(beginnerWeek[3].type, 'recovery');
assert.equal(beginnerWeek[6].type, 'rest');
const personalizedWeek = buildLevelWeeklyPlan('beginner', 'home', {
    goal: 'mobility',
    sessionLength: 10,
    equipment: 'none',
    trainingDays: [2, 4]
});
assert.deepEqual(personalizedWeek.filter(day => day.type === 'training').map(day => day.weekday), [2, 4]);
assert.ok(personalizedWeek.filter(day => day.type === 'training')
    .every(day => day.workout === null || day.workout.duration <= 10));
const personalizedWorkouts = personalizedWeek.filter(day => day.type === 'training').map(day => day.workout);
assert.notEqual(personalizedWorkouts[0]?.id, personalizedWorkouts[1]?.id,
    'A second short no-equipment session uses another compatible workout instead of repeating mobility.');
assert.ok(personalizedWorkouts.every(workout => evaluateWorkoutEquipmentCompatibility(workout, []).compatible));

const preferredDaysPlan = generateTrainingPlan({
    preferences: {
        planLevel: 'beginner',
        mode: 'home',
        goal: 'strength',
        equipment: 'none',
        sessionLength: 20,
        trainingDays: [1, 3]
    },
    weekStart: '2026-11-02',
    createdAt: '2026-11-01T12:00:00.000Z'
});
assert.deepEqual(preferredDaysPlan.weekStarts, ['2026-11-02']);
assert.equal(preferredDaysPlan.sessions.length, 7,
    'Each chosen training day receives a verified match while all other days remain represented.');
assert.deepEqual(
    preferredDaysPlan.sessions.filter(session => session.type === 'workout').map(session => session.date),
    ['2026-11-02', '2026-11-04']
);
assert.deepEqual(
    preferredDaysPlan.sessions.filter(session => session.type === 'workout').map(session => session.workoutId),
    ['home-beginner-strength', 'home-mobility'],
    'The preferred days use distinct compatible workouts instead of repeating the same plan.'
);
assert.equal(getRecommendedWorkout('beginner', 'home', 'strength', {
    equipment: 'none', sessionLength: 20
}).id, 'home-beginner-strength');
assert.ok(preferredDaysPlan.sessions.every(session => session.status === 'scheduled'));
assert.ok(preferredDaysPlan.sessions.every(session => session.type !== 'workout' || session.workoutId));
assert.ok(preferredDaysPlan.sessions.filter(session => session.type === 'rest').every(session => session.workoutId === null));
assert.equal(new Set(preferredDaysPlan.sessions.map(session => session.id)).size, 7);
assert.equal(new Set(preferredDaysPlan.sessions.map(session => session.date)).size, 7);

const alternateDaysPlan = generateTrainingPlan({
    preferences: {
        trainingLevel: 'beginner',
        mode: 'home',
        goal: 'cardio',
        trainingDays: [2, 4]
    },
    weekStart: '2026-11-02'
});
assert.deepEqual(
    alternateDaysPlan.sessions.filter(session => session.type === 'workout').map(session => session.date),
    ['2026-11-03', '2026-11-05']
);
assert.notDeepEqual(
    alternateDaysPlan.sessions.filter(session => session.type === 'workout').map(session => session.workoutId),
    preferredDaysPlan.sessions.filter(session => session.type === 'workout').map(session => session.workoutId)
);

const completedMonday = {
    id: 'completed-monday',
    date: '2026-11-02',
    type: 'workout',
    status: 'completed',
    workoutId: 'home-cardio',
    completedLogId: 101,
    rescheduledFrom: null,
    createdAt: '2026-11-02T18:00:00.000Z'
};
const regeneratedPlan = generateTrainingPlan({
    preferences: {
        planLevel: 'beginner',
        mode: 'home',
        goal: 'mobility',
        trainingDays: [2, 5]
    },
    existingPlan: preferredDaysPlan,
    weekStart: '2026-11-02',
    createdAt: '2026-11-03T12:00:00.000Z'
});
for (const existingSession of preferredDaysPlan.sessions) {
    assert.deepEqual(regeneratedPlan.sessions.find(session => session.id === existingSession.id), existingSession,
        'Regeneration must preserve every existing scheduled session, even when preferences change.');
}
const preservedExistingSession = regeneratedPlan.sessions.find(session => session.id === preferredDaysPlan.sessions[0].id);
assert.notEqual(preservedExistingSession, preferredDaysPlan.sessions[0],
    'Generated plans must not share mutable session objects with their input.');
preservedExistingSession.status = 'missed';
assert.notEqual(preferredDaysPlan.sessions[0].status, 'missed');
const multiWeekPlan = generateTrainingPlan({
    preferences: { mode: 'home', trainingDays: [1, 3] },
    existingPlan: preferredDaysPlan,
    weekStart: '2026-11-09'
});
assert.equal(multiWeekPlan.sessions.length, 14,
    'Weekly replenishment represents every date when verified workouts are available for the chosen days.');
assert.deepEqual(multiWeekPlan.weekStarts, ['2026-11-02', '2026-11-09']);
assert.equal(new Set(multiWeekPlan.sessions.map(session => session.date)).size, 14);
assert.equal(new Set(multiWeekPlan.sessions.map(session => session.id)).size, 14);
const planWithCompletedSession = generateTrainingPlan({
    preferences: { mode: 'home', trainingDays: [1, 3] },
    existingPlan: { version: 1, weekStart: '2026-11-02', sessions: [completedMonday] },
    weekStart: '2026-11-02'
});
assert.deepEqual(planWithCompletedSession.sessions.find(session => session.date === '2026-11-02'), completedMonday);
assert.equal(planWithCompletedSession.sessions.length, 7);
assert.equal(new Set(planWithCompletedSession.sessions.map(session => session.date)).size, 7);
assert.deepEqual(
    generateTrainingPlan({
        preferences: { mode: 'home', trainingDays: [1, 3] },
        existingPlan: planWithCompletedSession,
        weekStart: '2026-11-02'
    }).sessions,
    planWithCompletedSession.sessions,
    'Repeated generation must be idempotent and preserve session IDs.'
);

assert.equal(getLocalWeekStartDateKey(new Date(2026, 10, 8, 12)), '2026-11-02',
    'A Sunday input should resolve to that week’s Monday using local calendar dates.');
const sundayPlan = generateTrainingPlan({
    preferences: { mode: 'home', trainingDays: [7] },
    weekStart: '2026-11-08'
});
assert.deepEqual(sundayPlan.weekStarts, ['2026-11-02']);
assert.equal(sundayPlan.sessions.find(session => session.type === 'workout').date, '2026-11-08');
const yearBoundaryPlan = generateTrainingPlan({
    preferences: { mode: 'home', trainingDays: [7] },
    weekStart: '2027-01-03'
});
assert.deepEqual(yearBoundaryPlan.weekStarts, ['2026-12-28']);
assert.equal(yearBoundaryPlan.sessions.find(session => session.type === 'workout').date, '2027-01-03');

const missingTrainingPlan = normalizeTrainingPlan(undefined);
assert.equal(missingTrainingPlan.version, 2);
assert.deepEqual(missingTrainingPlan.sessions, []);
const invalidTrainingPlan = normalizeTrainingPlan({
    version: 99,
    weekStart: 'not-a-date',
    sessions: [
        { id: 'invalid-date', date: '2026-02-30', type: 'workout', status: 'scheduled', workoutId: 'home-cardio' },
        { id: 'invalid-type', date: '2026-11-02', type: 'optional', status: 'scheduled', workoutId: null },
        completedMonday
    ]
});
assert.equal(invalidTrainingPlan.version, 2);
assert.equal(invalidTrainingPlan.sessions.length, 1);
assert.equal(invalidTrainingPlan.sessions[0].id, 'completed-monday');
assert.equal(invalidTrainingPlan.sessions[0].completedLogId, 101);
assert.deepEqual(invalidTrainingPlan.weekStarts, ['2026-11-02']);
assert.equal(Object.hasOwn(invalidTrainingPlan, 'weekStart'), false);

const duplicateDatePlan = normalizeTrainingPlan({
    weekStarts: ['2026-11-02'],
    sessions: [
        { id: 'scheduled-copy', date: '2026-11-02', type: 'workout', status: 'scheduled', workoutId: 'home-cardio' },
        completedMonday,
        { id: 'scheduled-next', date: '2026-11-03', type: 'workout', status: 'scheduled', workoutId: 'home-cardio' },
        { id: 'scheduled-duplicate-id', date: '2026-11-04', type: 'workout', status: 'scheduled', workoutId: 'home-cardio' }
    ]
});
assert.equal(duplicateDatePlan.sessions.length, 3);
assert.equal(duplicateDatePlan.sessions.find(session => session.date === '2026-11-02').id, 'completed-monday',
    'Completed sessions take precedence over incomplete duplicates for the same date.');
assert.equal(new Set(duplicateDatePlan.sessions.map(session => session.id)).size, 3,
    'Normalized session IDs must be unique.');
assert.ok(duplicateDatePlan.sessions.every(session => isValidDateKey(session.date)));

const historicalUnavailableWorkout = normalizeTrainingPlan({
    sessions: [{
        id: 'removed-completed',
        date: '2026-11-05',
        type: 'workout',
        status: 'completed',
        workoutId: 'removed-workout',
        completedLogId: 55,
        rescheduledFrom: null,
        createdAt: '2026-11-05T10:00:00.000Z'
    }]
});
assert.equal(historicalUnavailableWorkout.sessions.length, 1,
    'Completed history must remain even when its workout is no longer in the catalog.');
assert.equal(historicalUnavailableWorkout.sessions[0].workoutId, 'removed-workout');
assert.equal(historicalUnavailableWorkout.sessions[0].workoutUnavailable, true);
const unavailableScheduledWorkout = normalizeTrainingPlan({
    sessions: [{
        id: 'invalid-scheduled',
        date: '2026-11-05',
        type: 'workout',
        status: 'scheduled',
        workoutId: 'missing-workout'
    }]
});
assert.equal(unavailableScheduledWorkout.sessions.length, 0,
    'Unknown workouts must not remain as valid scheduled sessions.');
assert.deepEqual(normalizeTrainingPlan({
    weekStart: '2026-11-05',
    sessions: []
}).weekStarts, ['2026-11-02'], 'Legacy single-week data should normalize to the multi-week structure.');

const migrationStorage = new Map();
const legacyUserState = {
    goal: 'cardio',
    planFocus: 'cardio',
    mode: 'gym',
    planLevel: 'intermediate',
    trainingLevel: 'intermediate',
    equipment: 'any',
    sessionLength: 30,
    trainingDays: [2, 6],
    logs: [{ id: 22, name: 'Existing workout', date: '2026-11-03', duration: 25 }],
    assessmentHistory: [{ id: 'assessment-1', date: '2026-10-01', score: 60 }],
    rescheduledSessions: [{ id: 'legacy-reschedule', workoutId: 'gym-cardio', date: '2026-11-07' }],
    trainingPlan: undefined
};
const saveLegacyState = () => {
    migrationStorage.set('formFlowGymBuddy_v1', JSON.stringify(legacyUserState));
    return true;
};
const initialScheduleResult = initializeTrainingPlanState(legacyUserState, saveLegacyState, {
    weekStart: '2026-11-02',
    createdAt: '2026-11-01T12:00:00.000Z'
});
assert.deepEqual(initialScheduleResult, { success: true, changed: true, generated: true, attempted: true });
assert.deepEqual(
    legacyUserState.trainingPlan.sessions.filter(session => session.type === 'workout').map(session => session.date),
    ['2026-11-03', '2026-11-07', '2026-11-10', '2026-11-14']
);
assert.equal(legacyUserState.trainingPlan.sessions.length, 14);
assert.deepEqual(legacyUserState.trainingPlan.weekStarts, ['2026-11-02', '2026-11-09']);
assert.equal(legacyUserState.logs[0].id, 22);
assert.equal(legacyUserState.assessmentHistory[0].id, 'assessment-1');
assert.equal(legacyUserState.rescheduledSessions[0].id, 'legacy-reschedule');
assert.equal(migrationStorage.size, 1);
const persistedLegacyState = JSON.parse(migrationStorage.get('formFlowGymBuddy_v1'));
assert.deepEqual(persistedLegacyState.trainingDays, [2, 6]);
assert.equal(persistedLegacyState.logs[0].id, 22);
assert.equal(persistedLegacyState.assessmentHistory[0].id, 'assessment-1');
assert.equal(persistedLegacyState.rescheduledSessions[0].id, 'legacy-reschedule');

const firstPersistedSessionIds = legacyUserState.trainingPlan.sessions.map(session => session.id);
const repeatedInitialization = initializeTrainingPlanState(legacyUserState, () => {
    assert.fail('An unchanged initialized plan should not trigger another storage write.');
}, {
    weekStart: '2026-11-02'
});
assert.deepEqual(repeatedInitialization, { success: true, changed: false, generated: false, attempted: false });
assert.deepEqual(legacyUserState.trainingPlan.sessions.map(session => session.id), firstPersistedSessionIds);

const validPlanLoadState = {
    mode: 'home',
    trainingDays: [1, 3],
    planLevel: 'beginner',
    trainingPlan: JSON.parse(JSON.stringify(persistedLegacyState.trainingPlan))
};
let validPlanWrites = 0;
const validPlanLoadResult = initializeTrainingPlanState(validPlanLoadState, () => {
    validPlanWrites += 1;
    return true;
}, { weekStart: '2026-11-02' });
assert.deepEqual(validPlanLoadResult, { success: true, changed: false, generated: false, attempted: false });
assert.equal(validPlanWrites, 0);
assert.deepEqual(validPlanLoadState.trainingPlan, persistedLegacyState.trainingPlan);

const partialRollingPlan = normalizeTrainingPlan({
    sessions: [
        completedMonday,
        {
            id: 'historical-completed',
            date: '2026-10-30',
            type: 'workout',
            status: 'completed',
            workoutId: 'home-cardio',
            completedLogId: 99,
            rescheduledFrom: null,
            createdAt: '2026-10-30T12:00:00.000Z'
        },
        {
            id: 'following-week-missed',
            date: '2026-11-10',
            type: 'workout',
            status: 'missed',
            workoutId: 'home-cardio',
            completedLogId: null,
            rescheduledFrom: null,
            createdAt: '2026-11-10T12:00:00.000Z'
        },
        {
            id: 'following-week-rescheduled',
            date: '2026-11-13',
            type: 'workout',
            status: 'rescheduled',
            workoutId: 'home-cardio',
            completedLogId: null,
            rescheduledFrom: '2026-11-06',
            createdAt: '2026-11-06T12:00:00.000Z'
        }
    ]
});
const preservedRollingSessions = JSON.parse(JSON.stringify(partialRollingPlan.sessions));
const rollingPlanState = {
    mode: 'home',
    planLevel: 'beginner',
    trainingDays: [2, 4],
    trainingPlan: partialRollingPlan
};
const rollingPlanResult = initializeTrainingPlanState(rollingPlanState, () => true, {
    weekStart: '2026-11-02',
    createdAt: '2026-11-01T12:00:00.000Z'
});
assert.deepEqual(rollingPlanResult, { success: true, changed: true, generated: true, attempted: true });
assert.equal(rollingPlanState.trainingPlan.sessions.length, 15,
    'Replenishment fills both rolling weeks while retaining history outside the window.');
assert.deepEqual(
    rollingPlanState.trainingPlan.sessions.filter(session => session.date >= '2026-11-02' && session.date <= '2026-11-15')
        .map(session => session.date),
    Array.from({ length: 14 }, (_, index) => {
        const date = new Date(2026, 10, 2, 12);
        date.setDate(date.getDate() + index);
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }),
    'Replenishment adds only missing dates in the current and following weeks.'
);
assert.deepEqual(rollingPlanState.trainingPlan.weekStarts, ['2026-10-26', '2026-11-02', '2026-11-09']);
assert.deepEqual(
    rollingPlanState.trainingPlan.sessions
        .filter(session => session.status === 'scheduled' && session.type === 'workout'
            && !preservedRollingSessions.some(existing => existing.id === session.id))
        .map(session => session.date),
    ['2026-11-03', '2026-11-05', '2026-11-12'],
    'Only newly missing dates use the currently saved training-day preferences.'
);
for (const preservedSession of preservedRollingSessions) {
    assert.deepEqual(
        rollingPlanState.trainingPlan.sessions.find(session => session.id === preservedSession.id),
        preservedSession,
        `Replenishment preserves existing session ${preservedSession.id}.`
    );
}
assert.equal(new Set(rollingPlanState.trainingPlan.sessions.map(session => session.date)).size, 15);
assert.equal(new Set(rollingPlanState.trainingPlan.sessions.map(session => session.id)).size, 15);
rollingPlanState.trainingDays = [1];
const rollingPlanBeforePreferenceChange = JSON.parse(JSON.stringify(rollingPlanState.trainingPlan));
assert.deepEqual(initializeTrainingPlanState(rollingPlanState, () => {
    assert.fail('An already replenished schedule must remain idempotent after preferences change.');
}, {
    weekStart: '2026-11-02',
    createdAt: '2026-11-01T12:00:00.000Z'
}), { success: true, changed: false, generated: false, attempted: false });
assert.deepEqual(
    rollingPlanState.trainingPlan.sessions,
    rollingPlanBeforePreferenceChange.sessions,
    'Changing preferences does not replace any existing session.'
);

const reloadStoredState = JSON.parse(migrationStorage.get('formFlowGymBuddy_v1'));
const reloadedTrainingPlan = normalizeTrainingPlan(reloadStoredState.trainingPlan);
assert.deepEqual(reloadedTrainingPlan.sessions, legacyUserState.trainingPlan.sessions);

const malformedPlanState = {
    mode: 'home',
    trainingDays: [1, 5],
    planLevel: 'beginner',
    trainingPlan: { version: 2, weekStarts: ['invalid'], sessions: [{ date: 'not-a-date' }] }
};
const malformedRecovery = initializeTrainingPlanState(malformedPlanState, () => true, {
    weekStart: '2026-11-02'
});
assert.deepEqual(malformedRecovery, { success: true, changed: true, generated: true, attempted: true });
assert.equal(malformedPlanState.trainingPlan.sessions.length, 14);
assert.deepEqual(
    malformedPlanState.trainingPlan.sessions.filter(session => session.type === 'workout').map(session => session.date),
    ['2026-11-02', '2026-11-06', '2026-11-09', '2026-11-13']
);

const failedSaveState = {
    mode: 'home',
    trainingDays: [1, 3],
    trainingPlan: { version: 2, weekStarts: [], sessions: [] },
    preservedField: 'unchanged'
};
const planBeforeFailedSave = JSON.stringify(failedSaveState.trainingPlan);
const failedSaveResult = initializeTrainingPlanState(failedSaveState, () => false, {
    weekStart: '2026-11-02'
});
assert.deepEqual(failedSaveResult, { success: false, changed: false, generated: false, attempted: true });
assert.equal(JSON.stringify(failedSaveState.trainingPlan), planBeforeFailedSave,
    'A failed storage save must restore the prior in-memory plan.');
assert.equal(failedSaveState.preservedField, 'unchanged');

const scheduledWorkoutPlan = generateTrainingPlan({
    preferences: { mode: 'home', planLevel: 'beginner', goal: 'strength', trainingDays: [1, 3] },
    weekStart: '2026-10-12',
    createdAt: '2026-10-11T12:00:00.000Z'
});
const scheduledWorkoutSession = scheduledWorkoutPlan.sessions.find(session => session.type === 'workout');
assert.ok(scheduledWorkoutSession);
assert.equal(scheduledWorkoutSession.status, 'scheduled',
    'Selecting or starting a workout does not itself complete its scheduled session.');
assert.equal(
    getScheduledWorkoutSession(scheduledWorkoutPlan, scheduledWorkoutSession.id, scheduledWorkoutSession.workoutId).workoutId,
    scheduledWorkoutSession.workoutId,
    'A scheduled session resolves only to its exact catalog workout.'
);
assert.equal(getScheduledWorkoutSession(scheduledWorkoutPlan, scheduledWorkoutSession.id, 'different-workout'), null);
assert.equal(getScheduledWorkoutSession(scheduledWorkoutPlan, 'missing-session', scheduledWorkoutSession.workoutId), null);

const scheduledLogPayload = {
    name: 'Scheduled workout',
    location: 'home',
    duration: 22,
    feeling: 'Good',
    date: scheduledWorkoutSession.date,
    planLevel: 'beginner',
    workoutId: scheduledWorkoutSession.workoutId,
    scheduledSessionId: scheduledWorkoutSession.id,
    movement: '',
    sets: '',
    reps: '',
    weight: '',
    weightUnit: 'kg',
    sessionId: 'logged-scheduled-session'
};
assert.equal(validateWorkoutLog(scheduledLogPayload).valid, true,
    'Existing log validation remains compatible with scheduled-session metadata.');
const scheduledLogState = {
    logs: [],
    trainingPlan: scheduledWorkoutPlan
};
const scheduledLogCommit = commitWorkoutLogToState(scheduledLogState, scheduledLogPayload, { persist: () => true });
assert.equal(scheduledLogCommit.success, true);
const persistedScheduledLog = scheduledLogState.logs[0];
const completedScheduledSession = scheduledLogState.trainingPlan.sessions.find(session => session.id === scheduledWorkoutSession.id);
assert.equal(persistedScheduledLog.scheduledSessionId, scheduledWorkoutSession.id);
assert.equal(persistedScheduledLog.workoutId, scheduledWorkoutSession.workoutId);
assert.equal(completedScheduledSession.status, 'completed');
assert.equal(completedScheduledSession.completedLogId, persistedScheduledLog.id);
assert.equal(completedScheduledSession.workoutId, persistedScheduledLog.workoutId);
assert.deepEqual(getMissedTrainingSessions(
    scheduledLogState.trainingPlan,
    '2026-10-13',
    scheduledLogState.logs
), [], 'A newly completed scheduled workout is immediately excluded from missed recommendations.');
const completedWeekSessions = getTrainingPlanWeekSessions(
    scheduledLogState.trainingPlan,
    '2026-10-12',
    scheduledLogState.logs
);
const completedWeekEntry = completedWeekSessions.find(entry => entry.session?.id === scheduledWorkoutSession.id);
assert.equal(completedWeekEntry.completed, true,
    'The weekly card completion indicator comes from the exact canonical session status.');
assert.equal(completedWeekEntry.workout.id, scheduledWorkoutSession.workoutId);
const unlinkedSameDateLog = { ...persistedScheduledLog, scheduledSessionId: null };
const unlinkedWeekEntry = getTrainingPlanWeekSessions(
    scheduledWorkoutPlan,
    '2026-10-12',
    [unlinkedSameDateLog]
).find(entry => entry.session?.id === scheduledWorkoutSession.id);
assert.equal(unlinkedWeekEntry.completed, false,
    'A log on the same date without the exact session association cannot add a completion tick.');
assert.deepEqual(getMissedTrainingSessions(scheduledWorkoutPlan, '2026-10-13', [unlinkedSameDateLog])
    .map(session => session.id), [scheduledWorkoutSession.id],
    'Unlinked same-day logs cannot silently complete or suppress missed canonical sessions.');

const staleLinkedPlan = {
    ...scheduledLogState.trainingPlan,
    sessions: scheduledLogState.trainingPlan.sessions.map(session => session.id === scheduledWorkoutSession.id
        ? { ...session, status: 'scheduled', completedLogId: null }
        : session)
};
const reconciledStalePlan = reconcileTrainingPlanCompletions(staleLinkedPlan, scheduledLogState.logs);
const reconciledSession = reconciledStalePlan.sessions.find(session => session.id === scheduledWorkoutSession.id);
assert.equal(reconciledSession.status, 'completed');
assert.equal(reconciledSession.completedLogId, persistedScheduledLog.id);
assert.deepEqual(getMissedTrainingSessions(staleLinkedPlan, '2026-10-13', scheduledLogState.logs), [],
    'A linked completion log prevents a stale scheduled status from being reported as missed.');
const staleLinkedState = {
    logs: JSON.parse(JSON.stringify(scheduledLogState.logs)),
    trainingPlan: JSON.parse(JSON.stringify(staleLinkedPlan))
};
const staleLinkSaveResult = markMissedTrainingSessionsInState(staleLinkedState, '2026-10-13', () => true);
assert.deepEqual(staleLinkSaveResult, { success: true, changed: true });
assert.equal(staleLinkedState.trainingPlan.sessions
    .find(session => session.id === scheduledWorkoutSession.id).status, 'completed',
    'Schedule rendering persists reconciliation of an explicit completion link.');
const refreshState = {
    logs: JSON.parse(JSON.stringify(scheduledLogState.logs)),
    trainingPlan: JSON.parse(JSON.stringify(scheduledLogState.trainingPlan))
};
initializeTrainingPlanState(refreshState, () => true, { weekStart: '2026-10-12' });
const refreshedCompletedSession = refreshState.trainingPlan.sessions
    .find(session => session.id === scheduledWorkoutSession.id);
assert.equal(refreshedCompletedSession.status, 'completed',
    'Loading an existing saved plan preserves its completed session status.');
assert.equal(refreshedCompletedSession.completedLogId, persistedScheduledLog.id);
const duplicateStalePlan = normalizeTrainingPlan({
    sessions: [
        {
            ...scheduledWorkoutSession,
            id: 'stale-duplicate-session',
            status: 'scheduled',
            completedLogId: null
        },
        completedScheduledSession
    ]
});
assert.equal(duplicateStalePlan.sessions.length, 1);
assert.equal(duplicateStalePlan.sessions[0].status, 'completed',
    'Duplicate date normalization retains completion over a stale scheduled duplicate.');
assert.deepEqual(getMissedTrainingSessions(duplicateStalePlan, '2026-10-13', scheduledLogState.logs), [],
    'Stale duplicate session data cannot make a completed date appear as missed.');
const duplicateLinkedPlan = reconcileTrainingPlanCompletions({
    sessions: [
        { ...scheduledWorkoutSession, id: 'a-linked-session', status: 'scheduled', completedLogId: null },
        { ...scheduledWorkoutSession, id: 'z-stale-session', status: 'scheduled', completedLogId: null }
    ]
}, [{
    ...persistedScheduledLog,
    scheduledSessionId: 'a-linked-session'
}]);
assert.equal(duplicateLinkedPlan.sessions.length, 1);
assert.equal(duplicateLinkedPlan.sessions[0].id, 'a-linked-session');
assert.equal(duplicateLinkedPlan.sessions[0].status, 'completed',
    'An explicit linked completion wins over a duplicate scheduled session before normalization.');
assert.deepEqual(getMissedTrainingSessions(duplicateLinkedPlan, '2026-10-13', [{
    ...persistedScheduledLog,
    scheduledSessionId: 'a-linked-session'
}]), []);

const incompletePastPlan = normalizeTrainingPlan({
    sessions: [{
        id: 'genuinely-incomplete',
        date: '2026-11-02',
        type: 'workout',
        status: 'scheduled',
        workoutId: 'home-cardio',
        completedLogId: null,
        rescheduledFrom: null,
        createdAt: '2026-11-02T12:00:00.000Z'
    }]
});
assert.deepEqual(getMissedTrainingSessions(incompletePastPlan, '2026-11-10').map(session => session.id),
    ['genuinely-incomplete'], 'A genuinely incomplete past session remains eligible for missed detection.');
assert.equal(completeTrainingPlanSession(
    scheduledLogState.trainingPlan,
    scheduledWorkoutSession.id,
    scheduledWorkoutSession.workoutId,
    persistedScheduledLog.id + 1
), null, 'A scheduled session already completed cannot be completed a second time.');
const duplicateCompletion = commitWorkoutLogToState(scheduledLogState, {
    ...scheduledLogPayload,
    sessionId: 'second-attempt'
}, { persist: () => assert.fail('Duplicate completion must not be persisted.') });
assert.deepEqual(duplicateCompletion, { success: false, error: 'session-unavailable' });
assert.equal(scheduledLogState.logs.length, 1);

const editedScheduledLog = commitWorkoutLogToState(scheduledLogState, {
    ...scheduledLogPayload,
    name: 'Edited scheduled workout',
    duration: 28
}, { editingId: persistedScheduledLog.id, persist: () => true });
assert.equal(editedScheduledLog.success, true);
assert.equal(scheduledLogState.logs[0].name, 'Edited scheduled workout');
assert.equal(scheduledLogState.logs[0].scheduledSessionId, scheduledWorkoutSession.id);
assert.equal(scheduledLogState.trainingPlan.sessions
    .find(session => session.id === scheduledWorkoutSession.id).status, 'completed');
assert.equal(
    scheduledLogState.trainingPlan.sessions.find(session => session.id === scheduledWorkoutSession.id).completedLogId,
    persistedScheduledLog.id,
    'Editing a linked log retains the session completion link.'
);
const editedLinkedLogState = {
    logs: JSON.parse(JSON.stringify(scheduledLogState.logs)),
    trainingPlan: JSON.parse(JSON.stringify(scheduledLogState.trainingPlan))
};
const editedLinkedLogDate = commitWorkoutLogToState(editedLinkedLogState, {
    ...scheduledLogPayload,
    date: '2026-10-11',
    sessionId: persistedScheduledLog.sessionId
}, { editingId: persistedScheduledLog.id, persist: () => true });
assert.equal(editedLinkedLogDate.success, true);
assert.equal(editedLinkedLogState.trainingPlan.sessions
    .find(session => session.id === scheduledWorkoutSession.id).status, 'completed');
assert.equal(calculateLevelPlanStats(
    editedLinkedLogState.logs,
    'beginner',
    new Date(2026, 9, 13, 12),
    editedLinkedLogState.trainingPlan
).streak, 1, 'Editing a linked log does not move or break its canonical scheduled-day streak.');
assert.equal(calculateStreak(editedLinkedLogState.logs, new Date(2026, 9, 13, 12)), 0,
    'The general activity streak reflects the edited log date independently.');

const linkedDeleteState = {
    logs: [persistedScheduledLog],
    trainingPlan: scheduledLogState.trainingPlan
};
const linkedDelete = deleteWorkoutLogFromState(linkedDeleteState, persistedScheduledLog.id, () => true);
assert.equal(linkedDelete.success, true);
assert.equal(linkedDeleteState.logs.length, 0);
const reopenedSession = linkedDeleteState.trainingPlan.sessions.find(session => session.id === scheduledWorkoutSession.id);
assert.equal(reopenedSession.status, 'scheduled');
assert.equal(reopenedSession.completedLogId, null);
assert.deepEqual(getMissedTrainingSessions(linkedDeleteState.trainingPlan, '2026-10-13', linkedDeleteState.logs)
    .map(session => session.id), [scheduledWorkoutSession.id],
    'Deleting a linked historical log reopens its session, which is then eligible for missed detection.');
assert.equal(calculateLevelPlanStats(
    linkedDeleteState.logs,
    'beginner',
    new Date(2026, 9, 13, 12),
    linkedDeleteState.trainingPlan
).streak, 0, 'Deleting a linked log reopens its old scheduled workout and breaks the planned streak.');
const bulkReopenedPlan = reopenSessionsForDeletedLogs(scheduledLogState.trainingPlan, [persistedScheduledLog]);
assert.equal(bulkReopenedPlan.sessions.find(session => session.id === scheduledWorkoutSession.id).status, 'scheduled');

const manualLogState = { logs: [], trainingPlan: scheduledWorkoutPlan };
const manualLogPayload = {
    ...scheduledLogPayload,
    name: 'Manual workout',
    workoutId: null,
    scheduledSessionId: null,
    sessionId: 'manual-log-session'
};
const manualLogCommit = commitWorkoutLogToState(manualLogState, manualLogPayload, { persist: () => true });
assert.equal(manualLogCommit.success, true);
assert.equal(manualLogState.logs[0].scheduledSessionId, null);
assert.equal(manualLogState.trainingPlan.sessions.find(session => session.id === scheduledWorkoutSession.id).status, 'scheduled');
assert.equal(normalizeWorkoutLog({ ...manualLogPayload, id: 700 }).scheduledSessionId, null,
    'Legacy/manual logs remain unlinked unless a scheduled ID was explicitly stored.');

const storageFailureState = { logs: [], trainingPlan: scheduledWorkoutPlan };
const stateBeforeFailedLogSave = JSON.stringify(storageFailureState);
const failedScheduledLogCommit = commitWorkoutLogToState(storageFailureState, {
    ...scheduledLogPayload,
    sessionId: 'failed-storage-session'
}, { persist: () => false });
assert.deepEqual(failedScheduledLogCommit, { success: false, error: 'storage-failed' });
assert.equal(JSON.stringify(storageFailureState), stateBeforeFailedLogSave,
    'Storage failure must roll back both the new log and session completion.');
const failedDeleteState = {
    logs: [persistedScheduledLog],
    trainingPlan: scheduledLogState.trainingPlan
};
const beforeFailedDelete = JSON.stringify(failedDeleteState);
assert.deepEqual(deleteWorkoutLogFromState(failedDeleteState, persistedScheduledLog.id, () => false), {
    success: false,
    error: 'storage-failed'
});
assert.equal(JSON.stringify(failedDeleteState), beforeFailedDelete,
    'Failed deletion must restore both the log and linked schedule session.');

const clearHistorySession = (id, date, status = 'scheduled', type = 'workout') => ({
    id,
    date,
    type,
    status,
    workoutId: type === 'workout' ? 'home-cardio' : null,
    completedLogId: status === 'completed' ? 100 : null,
    rescheduledFrom: status === 'rescheduled' ? '2026-10-09' : null
});
const clearHistoryState = {
    logs: [
        { id: 101, scheduledSessionId: 'completed-linked' },
        { id: 102, scheduledSessionId: null }
    ],
    trainingPlan: {
        version: 2,
        weekStarts: ['2026-10-12'],
        sessions: [
            {
                id: 'completed-linked',
                date: '2026-10-12',
                type: 'workout',
                status: 'completed',
                workoutId: 'home-cardio',
                completedLogId: 101,
                rescheduledFrom: '2026-10-05'
            },
            {
                id: 'completed-unlinked',
                date: '2026-10-13',
                type: 'workout',
                status: 'completed',
                workoutId: 'home-foundation',
                completedLogId: 999,
                rescheduledFrom: null
            },
            clearHistorySession('clear-scheduled', '2026-10-14', 'scheduled'),
            clearHistorySession('clear-missed', '2026-10-15', 'missed'),
            clearHistorySession('clear-rescheduled', '2026-10-16', 'rescheduled'),
            clearHistorySession('clear-rest', '2026-10-17', 'scheduled', 'rest')
        ]
    },
    rescheduledSessions: [{ id: 'legacy-reschedule', date: '2026-10-20' }],
    fitnessAssessment: { id: 'assessment-current', score: 72 },
    assessmentHistory: [{ id: 'assessment-previous', date: '2026-10-01', score: 65, categories: {} }],
    trainingDays: [1, 3, 5],
    trainingLevel: 'intermediate',
    planLevel: 'intermediate',
    goal: 'strength',
    frequency: 3,
    mode: 'home',
    setupComplete: true,
    assessmentPromptDismissed: true,
    unrelatedSavedValue: { keep: true },
    credentials: { password: 'must-not-export' },
    accessToken: 'must-not-export-either',
    apiKey: 'must-not-export-either',
    dailyPlan: { derived: true }
};
const clearHistoryBefore = JSON.parse(JSON.stringify(clearHistoryState));
const expectedClearedTrainingPlan = JSON.parse(JSON.stringify(clearHistoryBefore.trainingPlan));
expectedClearedTrainingPlan.sessions[0].completedLogId = null;
assert.deepEqual(clearWorkoutHistoryState(clearHistoryState, () => true), { success: true });
assert.deepEqual(clearHistoryState.logs, []);
assert.deepEqual(clearHistoryState.trainingPlan, expectedClearedTrainingPlan,
    'Only the deleted log link changes; every canonical schedule record and field remains.');
assert.deepEqual(clearHistoryState.trainingPlan.sessions.map(session => ({
    id: session.id,
    type: session.type,
    status: session.status,
    workoutId: session.workoutId,
    completedLogId: session.completedLogId,
    rescheduledFrom: session.rescheduledFrom
})), [
    { id: 'completed-linked', type: 'workout', status: 'completed', workoutId: 'home-cardio', completedLogId: null, rescheduledFrom: '2026-10-05' },
    { id: 'completed-unlinked', type: 'workout', status: 'completed', workoutId: 'home-foundation', completedLogId: 999, rescheduledFrom: null },
    { id: 'clear-scheduled', type: 'workout', status: 'scheduled', workoutId: 'home-cardio', completedLogId: null, rescheduledFrom: null },
    { id: 'clear-missed', type: 'workout', status: 'missed', workoutId: 'home-cardio', completedLogId: null, rescheduledFrom: null },
    { id: 'clear-rescheduled', type: 'workout', status: 'rescheduled', workoutId: 'home-cardio', completedLogId: null, rescheduledFrom: '2026-10-09' },
    { id: 'clear-rest', type: 'rest', status: 'scheduled', workoutId: null, completedLogId: null, rescheduledFrom: null }
]);
assert.deepEqual(clearHistoryState.trainingPlan.weekStarts, clearHistoryBefore.trainingPlan.weekStarts);
assert.deepEqual(clearHistoryState.rescheduledSessions, clearHistoryBefore.rescheduledSessions);
assert.deepEqual(clearHistoryState.fitnessAssessment, clearHistoryBefore.fitnessAssessment);
assert.deepEqual(clearHistoryState.assessmentHistory, clearHistoryBefore.assessmentHistory);
assert.deepEqual(clearHistoryState.trainingDays, clearHistoryBefore.trainingDays);
assert.equal(clearHistoryState.planLevel, clearHistoryBefore.planLevel);
assert.equal(clearHistoryState.setupComplete, clearHistoryBefore.setupComplete);
assert.deepEqual(clearHistoryState.unrelatedSavedValue, clearHistoryBefore.unrelatedSavedValue);

const failedClearHistoryState = JSON.parse(JSON.stringify(clearHistoryBefore));
assert.deepEqual(clearWorkoutHistoryState(failedClearHistoryState, () => false), {
    success: false,
    error: 'storage-failed'
});
assert.deepEqual(failedClearHistoryState, clearHistoryBefore,
    'Failed history clearing restores logs and every linked plan record.');

const exportSourceState = {
    ...clearHistoryBefore,
    theme: 'light',
    mode: 'gym',
    goal: 'strength',
    planFocus: 'strength',
    frequency: 3,
    trainingLevel: 'intermediate',
    sessionLength: 30,
    equipment: 'any',
    assessmentPromptDismissed: true,
    dailyPlan: { derived: true }
};
const exportSourceBefore = JSON.parse(JSON.stringify(exportSourceState));
const exportedBackup = buildCompleteDataExport(exportSourceState, '2026-11-08T12:00:00.000Z');
assert.equal(exportedBackup.format, 'gym-buddy-complete-backup');
assert.equal(exportedBackup.version, 1);
assert.equal(exportedBackup.exportedAt, '2026-11-08T12:00:00.000Z');
for (const key of [
    'logs', 'trainingPlan', 'rescheduledSessions', 'fitnessAssessment', 'assessmentHistory',
    'theme', 'mode', 'goal', 'planFocus', 'frequency', 'trainingLevel', 'planLevel',
    'sessionLength', 'equipment', 'trainingDays', 'setupComplete', 'assessmentPromptDismissed',
    'unrelatedSavedValue'
]) {
    assert.deepEqual(exportedBackup.data[key], exportSourceState[key], `Backup includes ${key} without changing its type or value.`);
}
assert.equal(Object.hasOwn(exportedBackup.data, 'dailyPlan'), false,
    'Derived daily plan UI data is not included in the backup.');
assert.equal(Object.hasOwn(exportedBackup.data, 'credentials'), false);
assert.equal(Object.hasOwn(exportedBackup.data, 'accessToken'), false);
assert.equal(Object.hasOwn(exportedBackup.data, 'apiKey'), false);
assert.deepEqual(exportSourceState, exportSourceBefore, 'Building an export does not mutate application state.');
const historyMarkup = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
assert.match(historyMarkup, /Export complete backup/);
assert.match(historyMarkup, /Training Plan sessions and\s+rescheduling history, assessment results and history/);

const activityHistoryDate = new Date(2026, 9, 28, 12);
const activityHistoryLogs = [
    { id: 501, sessionId: 'activity-session-1', scheduledSessionId: 'activity-plan-1', workoutId: 'home-cardio', planLevel: 'beginner', date: '2026-10-26', duration: 20, name: 'Cardio detail', location: 'home', movement: 'March', sets: 2, reps: 10 },
    { id: 502, sessionId: 'activity-session-2', scheduledSessionId: null, workoutId: 'home-foundation', planLevel: 'beginner', date: '2026-10-27', duration: 30, name: 'Strength detail', location: 'gym', movement: 'Squat', sets: 3, reps: 8 },
    { id: 503, sessionId: 'activity-session-3', scheduledSessionId: null, workoutId: null, date: '2026-10-28', duration: 15, name: 'Manual detail', location: 'home' }
];
const activityHistoryState = {
    logs: JSON.parse(JSON.stringify(activityHistoryLogs)),
    trainingPlan: {
        version: 2,
        weekStarts: ['2026-10-26'],
        sessions: [{
            id: 'activity-plan-1',
            date: '2026-10-26',
            type: 'workout',
            status: 'completed',
            workoutId: 'home-cardio',
            completedLogId: 501,
            rescheduledFrom: null,
            createdAt: '2026-10-26T12:00:00.000Z'
        }]
    },
    archivedActivity: [],
    trainingDays: [1, 3, 5],
    rescheduledSessions: [{ id: 'preserved-reschedule', date: '2026-10-29' }],
    fitnessAssessment: { id: 'preserved-assessment', score: 70 },
    assessmentHistory: [{ id: 'preserved-assessment-history', date: '2026-10-01', score: 65, categories: {} }],
    unrelatedSavedValue: 'unchanged'
};
const activityStatsBeforeClear = getStats(activityHistoryState.logs, activityHistoryDate);
const activityStreakBeforeClear = calculateStreak(activityHistoryState.logs, activityHistoryDate);
const activityCalendarBeforeClear = buildHabitCalendar(activityHistoryState.logs, activityHistoryDate);
const activityWeeklyBeforeClear = buildWeeklySummary(activityHistoryState.logs, activityHistoryDate);
const activityMilestoneBeforeClear = buildMilestoneStatus(activityHistoryState.logs, activityHistoryDate);
const activityAchievementsBeforeClear = buildAchievementStatus(activityHistoryState.logs, activityHistoryDate);
const activityRecoveryBeforeClear = buildRecoveryStatus(activityHistoryState.logs, activityHistoryDate);
const activityLevelStatsBeforeClear = calculateLevelPlanStats(
    activityHistoryState.logs,
    'beginner',
    activityHistoryDate,
    activityHistoryState.trainingPlan
);
const activityConsistencyBeforeClear = getRecentConsistencyScore(activityHistoryState.logs, activityHistoryDate);
const activityAdaptivePlanBeforeClear = buildAdaptiveWeeklyPlan(activityHistoryState.logs, 'balanced', 'home');
const failedActivityArchiveState = JSON.parse(JSON.stringify({
    ...activityHistoryState,
    archivedActivity: [{
        identity: 'session:previous-archive',
        logId: 499,
        date: '2026-10-25',
        duration: 10,
        workoutId: null,
        scheduledSessionId: null,
        planLevel: ''
    }]
}));
const failedActivityArchiveBefore = JSON.parse(JSON.stringify(failedActivityArchiveState));
assert.deepEqual(clearWorkoutHistoryState(failedActivityArchiveState, () => false), {
    success: false,
    error: 'storage-failed'
});
assert.deepEqual(failedActivityArchiveState, failedActivityArchiveBefore,
    'A failed clear rolls back both newly archived activity and all original state.');
assert.equal(getStats([
    ...activityHistoryLogs,
    { id: 504, sessionId: 'same-day-distinct-workout', date: '2026-10-26', duration: 5 }
], activityHistoryDate).total, activityHistoryLogs.length + 1,
'Distinct workout identities on the same date remain separately countable.');
assert.equal(getWorkoutActivityRecords(
    [{ id: 505, sessionId: 'current-plan-copy', scheduledSessionId: 'activity-plan-1', date: '2026-10-26', duration: 20 }],
    [{ identity: 'session:archived-plan-copy', date: '2026-10-26', duration: 20, scheduledSessionId: 'activity-plan-1' }],
    activityHistoryDate
).length, 1, 'A scheduled session link deduplicates matching current and archived activity.');
assert.deepEqual(archiveWorkoutActivity(
    [{ id: 506, sessionId: 'second-plan-copy', scheduledSessionId: 'activity-plan-1', date: '2026-10-26', duration: 20 }],
    [{ identity: 'session:archived-plan-copy', date: '2026-10-26', duration: 20, scheduledSessionId: 'activity-plan-1' }]
), [{ identity: 'session:archived-plan-copy', date: '2026-10-26', duration: 20, scheduledSessionId: 'activity-plan-1' }],
'Re-clearing does not add another archive entry for an already archived scheduled session.');
assert.deepEqual(clearWorkoutHistoryState(activityHistoryState, () => true), { success: true });
assert.deepEqual(activityHistoryState.logs, []);
assert.equal(activityHistoryState.trainingPlan.sessions[0].status, 'completed');
assert.equal(activityHistoryState.trainingPlan.sessions[0].completedLogId, null);
assert.equal(getWorkoutActivityRecords(
    [activityHistoryLogs[0]],
    activityHistoryState.archivedActivity,
    activityHistoryDate
).length, activityHistoryLogs.length,
'A live log and its archived copy deduplicate by stable workout identity, not date.');
assert.deepEqual(
    activityHistoryState.archivedActivity.map(({ identity, date, duration, scheduledSessionId }) => ({
        identity, date, duration, scheduledSessionId
    })),
    [
        { identity: 'session:activity-session-1', date: '2026-10-26', duration: 20, scheduledSessionId: 'activity-plan-1' },
        { identity: 'session:activity-session-2', date: '2026-10-27', duration: 30, scheduledSessionId: null },
        { identity: 'session:activity-session-3', date: '2026-10-28', duration: 15, scheduledSessionId: null }
    ],
    'The archive preserves original activity dates, durations, identities, and explicit session links.'
);
assert.deepEqual(getStats(activityHistoryState.logs, activityHistoryDate, activityHistoryState.archivedActivity),
    activityStatsBeforeClear, 'Clearing logs preserves total and weekly session counts and duration.');
assert.equal(calculateStreak(activityHistoryState.logs, activityHistoryDate, activityHistoryState.archivedActivity),
    activityStreakBeforeClear, 'Clearing logs preserves the general activity streak.');
assert.deepEqual(buildHabitCalendar(
    activityHistoryState.logs,
    activityHistoryDate,
    activityHistoryState.archivedActivity
), activityCalendarBeforeClear, 'Clearing logs preserves historical calendar indicators and daily durations.');
const activityWeeklyAfterClear = buildWeeklySummary(
    activityHistoryState.logs,
    activityHistoryDate,
    activityHistoryState.archivedActivity
);
for (const key of ['sessions', 'minutes', 'avgSession', 'streak', 'target', 'headline']) {
    assert.equal(activityWeeklyAfterClear[key], activityWeeklyBeforeClear[key],
        `Weekly ${key} remains unchanged after clearing detailed logs.`);
}
assert.equal(activityWeeklyAfterClear.focus, 'Not enough detail',
    'Weekly summary distinguishes archived activity without exercise details from a known focus.');
assert.deepEqual(
    buildMilestoneStatus(activityHistoryState.logs, activityHistoryDate, activityHistoryState.archivedActivity),
    activityMilestoneBeforeClear
);
assert.deepEqual(
    buildAchievementStatus(activityHistoryState.logs, activityHistoryDate, activityHistoryState.archivedActivity)
        .map(({ id, value, progress, unlocked }) => ({ id, value, progress, unlocked })),
    activityAchievementsBeforeClear.map(({ id, value, progress, unlocked }) => ({ id, value, progress, unlocked }))
);
assert.deepEqual(
    buildRecoveryStatus(activityHistoryState.logs, activityHistoryDate, activityHistoryState.archivedActivity),
    activityRecoveryBeforeClear
);
assert.deepEqual(
    calculateLevelPlanStats(
        activityHistoryState.logs,
        'beginner',
        activityHistoryDate,
        activityHistoryState.trainingPlan,
        activityHistoryState.archivedActivity
    ),
    activityLevelStatsBeforeClear,
    'Plan points and completed-session streak can use archived explicit session links.'
);
assert.equal(
    getRecentConsistencyScore(
        activityHistoryState.logs,
        activityHistoryDate,
        activityHistoryState.archivedActivity
    ),
    activityConsistencyBeforeClear
);
assert.deepEqual(
    buildAdaptiveWeeklyPlan(activityHistoryState.logs, 'balanced', 'home', activityHistoryState.archivedActivity),
    activityAdaptivePlanBeforeClear,
    'Duration-based adaptive planning retains its aggregate history.'
);
assert.deepEqual(activityHistoryState.rescheduledSessions, [{ id: 'preserved-reschedule', date: '2026-10-29' }]);
assert.deepEqual(activityHistoryState.fitnessAssessment, { id: 'preserved-assessment', score: 70 });
assert.deepEqual(activityHistoryState.assessmentHistory, [{ id: 'preserved-assessment-history', date: '2026-10-01', score: 65, categories: {} }]);
assert.equal(activityHistoryState.unrelatedSavedValue, 'unchanged');
assert.equal(activityHistoryState.archivedActivity.some(item => Object.hasOwn(item, 'name')
    || Object.hasOwn(item, 'movement') || Object.hasOwn(item, 'sets')),
false, 'Workout archive intentionally excludes detailed log fields.');
assert.equal(getWorkoutActivityRecords(
    activityHistoryState.logs,
    [...activityHistoryState.archivedActivity, activityHistoryState.archivedActivity[0]],
    activityHistoryDate
).length, activityStatsBeforeClear.total,
'Stable activity identities prevent repeated archival from double-counting.');
assert.deepEqual(clearWorkoutHistoryState(activityHistoryState, () => true), { success: true });
assert.deepEqual(getStats(activityHistoryState.logs, activityHistoryDate, activityHistoryState.archivedActivity),
    activityStatsBeforeClear, 'Repeated history clearing does not duplicate archived statistics.');
const archiveAwareAchievements = buildAchievementStatus(
    activityHistoryState.logs,
    activityHistoryDate,
    activityHistoryState.archivedActivity
);
assert.equal(archiveAwareAchievements.find(item => item.id === 'first-session').value, activityStatsBeforeClear.total);
assert.equal(archiveAwareAchievements.find(item => item.id === 'long-session').value, 30);
assert.equal(buildProgressInsights(
    activityHistoryState.logs,
    activityHistoryDate,
    activityHistoryState.archivedActivity
).some(item => /archive|cleared/i.test(item.detail)), true,
'Insights disclose that archived activity has no retained workout details.');
assert.match(analyzeWorkoutPattern([], activityHistoryState.archivedActivity).patternSummary, /details are not available/);
assert.match(buildNextRecommendation(
    activityHistoryState.logs,
    'balanced',
    'home',
    activityHistoryState.archivedActivity
).reason, /details were cleared/);
assert.match(buildCoachReply('make me a plan', {
    goal: 'balanced',
    mode: 'home',
    logs: activityHistoryState.logs,
    archivedActivity: activityHistoryState.archivedActivity
}), /details were cleared|details are not available/);
assert.deepEqual(buildPerformanceSnapshot(activityHistoryState.logs), {
    movements: [],
    movementCount: 0,
    totalSets: 0,
    totalReps: 0
}, 'Deleted movement details are not reconstructed from the aggregate archive.');

const postClearLog = {
    name: 'New logged workout',
    location: 'home',
    duration: 25,
    feeling: 'Good',
    date: '2026-10-28',
    movement: '',
    sets: '',
    reps: '',
    weight: '',
    weightUnit: 'kg',
    planLevel: 'beginner',
    workoutId: null,
    scheduledSessionId: null,
    sessionId: 'post-clear-session'
};
assert.equal(commitWorkoutLogToState(activityHistoryState, postClearLog, { persist: () => true }).success, true,
    'Normal new workout logging remains available alongside archived activity.');
assert.equal(getStats(activityHistoryState.logs, activityHistoryDate, activityHistoryState.archivedActivity).total,
    activityStatsBeforeClear.total + 1);
const archiveAwareBackup = buildCompleteDataExport(activityHistoryState, '2026-11-08T12:00:00.000Z');
assert.deepEqual(archiveAwareBackup.data.archivedActivity, activityHistoryState.archivedActivity,
    'Complete exports include the archived historical activity.');
const statsBeforeClearingNewLog = getStats(
    activityHistoryState.logs,
    activityHistoryDate,
    activityHistoryState.archivedActivity
);
assert.deepEqual(clearWorkoutHistoryState(activityHistoryState, () => true), { success: true });
assert.deepEqual(getStats(
    activityHistoryState.logs,
    activityHistoryDate,
    activityHistoryState.archivedActivity
), statsBeforeClearingNewLog, 'Clearing newly logged activity preserves aggregate totals.');
assert.deepEqual(clearWorkoutHistoryState(activityHistoryState, () => true), { success: true });
assert.deepEqual(getStats(
    activityHistoryState.logs,
    activityHistoryDate,
    activityHistoryState.archivedActivity
), statsBeforeClearingNewLog, 'Repeated clears remain idempotent after new logs are archived.');
assert.match(fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8'), /archivedActivity/,
    'Backward-compatible app state recognizes archived activity.');

const phase4Today = new Date(2026, 10, 10, 12);
const phase4DateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const phase4DateOffset = (date, offset) => {
    const result = new Date(date);
    result.setDate(result.getDate() + offset);
    return phase4DateKey(result);
};
const phase4Session = (id, date, status = 'scheduled', type = 'workout') => ({
    id,
    date,
    type,
    status,
    workoutId: type === 'workout' ? 'home-cardio' : null,
    completedLogId: status === 'completed' ? 100 : null,
    rescheduledFrom: status === 'rescheduled' ? phase4DateOffset(new Date(`${date}T12:00:00`), -7) : null,
    createdAt: `${date}T12:00:00.000Z`
});
const phase4Plan = sessions => normalizeTrainingPlan({ version: 2, weekStarts: [], sessions });
const displayToday = new Date(2026, 10, 5, 23, 30);
const displayTodayKey = phase4DateKey(displayToday);
const displayNextDate = phase4DateOffset(displayToday, 2);
const dailyDisplayScheduledPlan = phase4Plan([
    phase4Session('daily-today', displayTodayKey),
    phase4Session('daily-next', displayNextDate)
]);
const scheduledDailyDisplay = getDailyTrainingPlanDisplay(dailyDisplayScheduledPlan, displayToday);
assert.equal(scheduledDailyDisplay.type, 'workout');
assert.equal(scheduledDailyDisplay.session.id, 'daily-today');
assert.equal(scheduledDailyDisplay.workout.id, 'home-cardio');
assert.equal(scheduledDailyDisplay.workout.title, 'Feel-good cardio');
assert.equal(scheduledDailyDisplay.date, displayTodayKey,
    'Daily schedule selection uses the browser-local calendar date.');

const completedDailyDisplay = getDailyTrainingPlanDisplay(phase4Plan([
    { ...phase4Session('daily-completed', displayTodayKey, 'completed'), completedLogId: 81 },
    phase4Session('daily-after-completion', displayNextDate, 'scheduled')
]), displayToday);
assert.equal(completedDailyDisplay.type, 'completed');
assert.equal(completedDailyDisplay.session.status, 'completed');
assert.equal(completedDailyDisplay.session.completedLogId, 81);
assert.equal(completedDailyDisplay.nextWorkoutSession.id, 'daily-after-completion');
assert.equal(completedDailyDisplay.nextWorkout.id, 'home-cardio');

const restDailyDisplay = getDailyTrainingPlanDisplay(phase4Plan([
    phase4Session('daily-rest', displayTodayKey, 'scheduled', 'rest'),
    phase4Session('daily-after-rest', displayNextDate, 'scheduled')
]), displayToday);
assert.equal(restDailyDisplay.type, 'rest');
assert.equal(restDailyDisplay.session.type, 'rest');
assert.equal(restDailyDisplay.nextWorkoutSession.id, 'daily-after-rest');

const upcomingDailyDisplay = getDailyTrainingPlanDisplay(phase4Plan([
    phase4Session('daily-future', displayNextDate, 'scheduled')
]), displayToday);
assert.equal(upcomingDailyDisplay.type, 'upcoming');
assert.equal(upcomingDailyDisplay.session.id, 'daily-future');
assert.equal(upcomingDailyDisplay.workout.id, 'home-cardio');
assert.equal(upcomingDailyDisplay.session.date, displayNextDate,
    'A future workout remains labelled as upcoming, not today.');
assert.equal(getDailyTrainingPlanDisplay(phase4Plan([]), displayToday).type, 'unavailable');

const dashboardPreferences = {
    planLevel: 'beginner',
    trainingLevel: 'beginner',
    mode: 'home',
    planFocus: 'balanced',
    goal: 'balanced',
    sessionLength: 20,
    equipmentInventory: null
};
const dailyDisplayScheduledPlanBefore = JSON.parse(JSON.stringify(dailyDisplayScheduledPlan));
const dashboardScheduledSelection = getDashboardWorkoutSelection(
    dailyDisplayScheduledPlan,
    dashboardPreferences,
    displayToday
);
assert.equal(dashboardScheduledSelection.type, 'scheduled');
assert.equal(dashboardScheduledSelection.workout.title, 'Feel-good cardio',
    'The Dashboard uses the valid workout assigned to today.');
assert.equal(dashboardScheduledSelection.workout.id, scheduledDailyDisplay.session.workoutId,
    'The Dashboard workout ID matches the saved session workout ID.');
assert.equal(dashboardScheduledSelection.workout.description, workouts.find(
    workout => workout.id === scheduledDailyDisplay.session.workoutId
).description);
assert.equal(dashboardScheduledSelection.workout.duration, scheduledDailyDisplay.workout.duration);
assert.equal(dashboardScheduledSelection.workout.equipment, scheduledDailyDisplay.workout.equipment);
assert.equal(dashboardScheduledSelection.scheduledSessionId, scheduledDailyDisplay.session.id,
    'The Dashboard start action retains the exact scheduled session ID.');
assert.deepEqual(dailyDisplayScheduledPlan, dailyDisplayScheduledPlanBefore,
    'Resolving a scheduled Dashboard workout does not modify existing schedule records.');

const dashboardRestPlan = phase4Plan([
    phase4Session('dashboard-rest-today', displayTodayKey, 'scheduled', 'rest'),
    phase4Session('dashboard-rest-next', displayNextDate)
]);
const dashboardRestPlanBefore = JSON.parse(JSON.stringify(dashboardRestPlan));
const dashboardRestSelection = getDashboardWorkoutSelection(
    dashboardRestPlan,
    dashboardPreferences,
    displayToday
);
assert.equal(dashboardRestSelection.type, 'rest',
    'A scheduled rest day is returned as a distinct Dashboard state.');
assert.equal(dashboardRestSelection.workout, null,
    'A scheduled rest day does not fall back to a workout recommendation.');
assert.equal(dashboardRestSelection.scheduledSessionId, null);
assert.equal(dashboardRestSelection.dailyDisplay.type, restDailyDisplay.type);
assert.equal(dashboardRestSelection.dailyDisplay.date, restDailyDisplay.date);
assert.equal(dashboardRestSelection.dailyDisplay.nextWorkoutSession.id, 'dashboard-rest-next');
assert.equal(dashboardRestSelection.dailyDisplay.nextWorkoutSession.date, displayNextDate);
assert.equal(dashboardRestSelection.dailyDisplay.nextWorkout.id, 'home-cardio');
assert.deepEqual(dashboardRestPlan, dashboardRestPlanBefore,
    'Resolving a rest day does not mutate training-plan data.');

const completedDashboardPlan = phase4Plan([
    { ...phase4Session('dashboard-completed-today', displayTodayKey, 'completed'), completedLogId: 81 },
    phase4Session('dashboard-completed-next', displayNextDate)
]);
const completedDashboardSelection = getDashboardWorkoutSelection(
    completedDashboardPlan,
    dashboardPreferences,
    displayToday
);
assert.equal(completedDashboardSelection.type, 'completed');
assert.equal(completedDashboardSelection.workout, null,
    'A completed scheduled workout is not surfaced as an uncompleted Dashboard recommendation.');

const expectedDashboardFallback = createWorkoutDurationVariant(
    getDailyRecommendedWorkout(
        dashboardPreferences.planLevel,
        dashboardPreferences.mode,
        dashboardPreferences.planFocus,
        dashboardPreferences
    ),
    dashboardPreferences.sessionLength
);
const noScheduleDashboardSelection = getDashboardWorkoutSelection(
    phase4Plan([]),
    dashboardPreferences,
    displayToday
);
assert.equal(noScheduleDashboardSelection.workout.id, expectedDashboardFallback.id,
    'Without a workout scheduled today, the Dashboard keeps its setup-based recommendation.');
assert.equal(noScheduleDashboardSelection.scheduledSessionId, null);

const invalidDashboardPlan = {
    version: 2,
    sessions: [{
        id: 'invalid-dashboard-session',
        date: displayTodayKey,
        type: 'workout',
        status: 'scheduled',
        workoutId: 'missing-workout-id'
    }]
};
const invalidDashboardPlanBefore = JSON.parse(JSON.stringify(invalidDashboardPlan));
const invalidDashboardSelection = getDashboardWorkoutSelection(
    invalidDashboardPlan,
    dashboardPreferences,
    displayToday
);
assert.equal(invalidDashboardSelection.workout.id, expectedDashboardFallback.id,
    'An invalid scheduled workout ID safely falls back to the setup-based recommendation.');
assert.equal(invalidDashboardSelection.type, 'unavailable');
assert.equal(invalidDashboardSelection.scheduledSessionId, null);
assert.deepEqual(invalidDashboardPlan, invalidDashboardPlanBefore,
    'Resolving an invalid schedule does not modify saved schedule records.');

const futureOnlyDashboardPlan = phase4Plan([
    phase4Session('future-dashboard-session', displayNextDate)
]);
const futureOnlyDashboardPlanBefore = JSON.parse(JSON.stringify(futureOnlyDashboardPlan));
const futureOnlyDashboardSelection = getDashboardWorkoutSelection(
    futureOnlyDashboardPlan,
    dashboardPreferences,
    displayToday
);
assert.equal(futureOnlyDashboardSelection.workout.id, expectedDashboardFallback.id,
    "A workout scheduled for another day does not replace today's recommendation.");
assert.equal(futureOnlyDashboardSelection.scheduledSessionId, null);
assert.deepEqual(futureOnlyDashboardPlan, futureOnlyDashboardPlanBefore,
    'Dashboard selection leaves existing schedule records unchanged.');

const missedFixture = phase4Plan([
    phase4Session('missed-session', '2026-11-09'),
    phase4Session('completed-session', '2026-11-08', 'completed'),
    phase4Session('rest-session', '2026-11-07', 'scheduled', 'rest'),
    phase4Session('rescheduled-session', '2026-11-06', 'rescheduled')
]);
assert.deepEqual(
    getMissedTrainingSessions(missedFixture, phase4Today).map(session => session.id).sort(),
    ['missed-session', 'rescheduled-session']
);
const markedMissedFixture = markPastTrainingSessionsMissed(missedFixture, phase4Today);
assert.equal(markedMissedFixture.sessions.find(session => session.id === 'missed-session').status, 'missed');
assert.equal(markedMissedFixture.sessions.find(session => session.id === 'completed-session').status, 'completed');
assert.equal(markedMissedFixture.sessions.find(session => session.id === 'rest-session').status, 'scheduled');
const nowMissedRescheduledSession = markedMissedFixture.sessions.find(session => session.id === 'rescheduled-session');
assert.equal(nowMissedRescheduledSession.status, 'missed');
assert.equal(nowMissedRescheduledSession.id, 'rescheduled-session');
assert.equal(nowMissedRescheduledSession.workoutId, 'home-cardio');
assert.equal(nowMissedRescheduledSession.rescheduledFrom, '2026-10-30');
assert.equal(markPastTrainingSessionsMissed(markedMissedFixture, phase4Today).sessions
    .find(session => session.id === 'missed-session').status, 'missed',
    'Repeated missed detection must not process an already-missed session again.');
assert.equal(markPastTrainingSessionsMissed(markedMissedFixture, phase4Today).sessions
    .find(session => session.id === 'rescheduled-session').status, 'missed',
    'An overdue rescheduled session transitions only once and keeps its missed status.');

const nextPreferredDate = phase4DateOffset(phase4Today, 1);
const occupiedCandidatePlan = phase4Plan([
    phase4Session('occupied-next-date', nextPreferredDate)
]);
assert.equal(findNextAvailablePreferredTrainingDate(occupiedCandidatePlan, {
    trainingDays: [1, 2, 3, 4, 5, 6, 7],
    today: phase4Today,
    maxDays: 28
}), phase4DateOffset(phase4Today, 3),
'Occupied dates and adjacent workout days are both skipped.');
assert.equal(findNextAvailablePreferredTrainingDate(phase4Plan([]), {
    trainingDays: [1],
    today: phase4Today,
    maxDays: 28
}), '2026-11-16', 'Only a saved preferred training day may be recommended.');
assert.equal(findNextAvailablePreferredTrainingDate(phase4Plan([
    phase4Session('close-recovery-day', phase4DateOffset(phase4Today, 2))
]), {
    trainingDays: [3, 4],
    today: phase4Today,
    maxDays: 28
}), '2026-11-18', 'Recovery spacing prevents scheduling on the day before an existing workout.');
assert.equal(findNextAvailablePreferredTrainingDate(phase4Plan([]), {
    trainingDays: [],
    today: phase4Today
}), '', 'No preferred training days means there is no replacement date.');

const mondayBoundary = new Date(2026, 10, 9, 12);
const fullyOccupiedPreferredDates = [7, 14, 21, 28]
    .map(offset => phase4Session(`boundary-${offset}`, phase4DateOffset(mondayBoundary, offset)));
assert.equal(findNextAvailablePreferredTrainingDate(phase4Plan(fullyOccupiedPreferredDates), {
    trainingDays: [1],
    today: mondayBoundary,
    maxDays: 28
}), '', 'The search never selects a preferred date beyond the four-week boundary.');
assert.equal(findNextAvailablePreferredTrainingDate(phase4Plan([]), {
    trainingDays: [1],
    today: mondayBoundary,
    maxDays: 0
}), '', 'A zero-day search window remains empty.');

const rescheduleLegacy = [{ id: 'legacy-kept', date: '2026-11-12', originalDate: '2026-11-05' }];
const rescheduleState = {
    trainingDays: [3],
    logs: [],
    rescheduledSessions: rescheduleLegacy,
    trainingPlan: phase4Plan([phase4Session('move-me', '2026-11-09', 'missed')])
};
assert.deepEqual(getMissedSessionRescheduleRecommendation(rescheduleState, 'move-me', {
    today: phase4Today
}).date, '2026-11-11');
const movedSession = rescheduleMissedTrainingSession(rescheduleState, 'move-me', '2026-11-11', {
    today: phase4Today,
    persist: () => true
});
assert.deepEqual(movedSession, { success: true, date: '2026-11-11' });
const movedTrainingSession = rescheduleState.trainingPlan.sessions.find(session => session.id === 'move-me');
assert.equal(movedTrainingSession.date, '2026-11-11');
assert.equal(movedTrainingSession.status, 'rescheduled');
assert.equal(movedTrainingSession.workoutId, 'home-cardio');
assert.equal(movedTrainingSession.rescheduledFrom, '2026-11-09');
assert.deepEqual(rescheduleState.rescheduledSessions, rescheduleLegacy,
    'Canonical moves must preserve legacy rescheduling history.');

const multipleMissedRescheduleState = {
    trainingDays: [3],
    logs: [],
    rescheduledSessions: [],
    trainingPlan: phase4Plan([
        phase4Session('missed-first', '2026-11-02', 'missed'),
        phase4Session('missed-second', '2026-11-04', 'missed'),
        phase4Session('missed-third', '2026-11-06', 'missed')
    ])
};
assert.deepEqual(
    ['missed-first', 'missed-second', 'missed-third'].map(sessionId =>
        getMissedSessionRescheduleRecommendation(multipleMissedRescheduleState, sessionId, {
            today: phase4Today
        }).date
    ),
    ['2026-11-11', '2026-11-18', '2026-11-25'],
    'Multiple missed sessions receive distinct, recovery-spaced replacement dates.'
);
assert.deepEqual(rescheduleMissedTrainingSession(
    multipleMissedRescheduleState,
    'missed-first',
    '2026-11-11',
    { today: phase4Today, persist: () => true }
), { success: true, date: '2026-11-11' });
assert.deepEqual(getMissedSessionRescheduleRecommendation(
    multipleMissedRescheduleState,
    'missed-second',
    { today: phase4Today }
).date, '2026-11-18', 'Remaining recommendations stay valid after an earlier session is moved.');
assert.deepEqual(rescheduleMissedTrainingSession(
    multipleMissedRescheduleState,
    'missed-second',
    '2026-11-18',
    { today: phase4Today, persist: () => true }
), { success: true, date: '2026-11-18' });
assert.deepEqual(getMissedSessionRescheduleRecommendation(
    multipleMissedRescheduleState,
    'missed-third',
    { today: phase4Today }
).date, '2026-11-25', 'Sequential moves do not clash with earlier replacement dates.');

const rejectedRescheduleState = {
    trainingDays: [3],
    logs: [],
    rescheduledSessions: [],
    trainingPlan: phase4Plan([phase4Session('keep-me-missed', '2026-11-09', 'missed')])
};
assert.deepEqual(keepTrainingSessionMissed(rejectedRescheduleState, 'keep-me-missed', () => true), { success: true });
assert.equal(rejectedRescheduleState.trainingPlan.sessions[0].status, 'missed');
assert.equal(rejectedRescheduleState.trainingPlan.sessions[0].rescheduleDeclined, true);
assert.equal(getMissedSessionRescheduleRecommendation(rejectedRescheduleState, 'keep-me-missed', {
    today: phase4Today
}).session, null, 'Rejecting a recommendation keeps the session missed without repeating the prompt.');

const changedAvailabilityState = {
    trainingDays: [3],
    logs: [],
    rescheduledSessions: [],
    trainingPlan: phase4Plan([
        phase4Session('date-changed-missed', '2026-11-09', 'missed')
    ])
};
changedAvailabilityState.trainingPlan.sessions.push(phase4Session('newly-occupied', '2026-11-11'));
const changedAvailability = rescheduleMissedTrainingSession(
    changedAvailabilityState,
    'date-changed-missed',
    '2026-11-11',
    { today: phase4Today, persist: () => assert.fail('An occupied proposed date must not be persisted.') }
);
assert.equal(changedAvailability.success, false);
assert.equal(changedAvailability.error, 'date-unavailable');
assert.equal(changedAvailability.recommendedDate, '2026-11-18');
assert.equal(changedAvailabilityState.trainingPlan.sessions
    .find(session => session.id === 'date-changed-missed').date, '2026-11-09');

const failedRescheduleState = {
    trainingDays: [3],
    logs: [],
    rescheduledSessions: [],
    trainingPlan: phase4Plan([phase4Session('storage-failure-missed', '2026-11-09', 'missed')])
};
const beforeFailedReschedule = JSON.stringify(failedRescheduleState);
assert.deepEqual(rescheduleMissedTrainingSession(failedRescheduleState, 'storage-failure-missed', '2026-11-11', {
    today: phase4Today,
    persist: () => false
}), { success: false, error: 'storage-failed', recommendedDate: '' });
assert.equal(JSON.stringify(failedRescheduleState), beforeFailedReschedule,
    'Failed persistence restores the exact original canonical schedule.');

const failedMissedMarkState = {
    trainingPlan: phase4Plan([phase4Session('failed-mark-session', '2026-11-09')])
};
const beforeFailedMissedMark = JSON.stringify(failedMissedMarkState.trainingPlan);
assert.deepEqual(markMissedTrainingSessionsInState(failedMissedMarkState, phase4Today, () => false), {
    success: false,
    changed: false
});
assert.equal(JSON.stringify(failedMissedMarkState.trainingPlan), beforeFailedMissedMark,
    'A failed missed-state save rolls back the status change.');
const failedKeepMissedState = {
    trainingPlan: phase4Plan([phase4Session('failed-keep-session', '2026-11-09', 'missed')])
};
const beforeFailedKeepMissed = JSON.stringify(failedKeepMissedState.trainingPlan);
assert.deepEqual(keepTrainingSessionMissed(failedKeepMissedState, 'failed-keep-session', () => false), {
    success: false,
    error: 'storage-failed'
});
assert.equal(JSON.stringify(failedKeepMissedState.trainingPlan), beforeFailedKeepMissed,
    'A failed rejection save leaves the missed session unchanged.');

const scriptSource = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
const setupMarkup = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const styleSource = fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8');
assert.match(setupMarkup,
    /<button class="mobile-menu" id="mobileMenu" type="button" aria-label="Open navigation"\s+aria-controls="sidebar" aria-expanded="false">/,
    'The mobile navigation control starts closed and identifies the sidebar it controls.');
const mobileNavigationSource = scriptSource.match(/function setMobileNavigationOpen\(open, restoreFocus = true\) \{([\s\S]*?)\n  \}/);
assert.ok(mobileNavigationSource, 'Mobile navigation open and close state uses one helper.');
assert.match(mobileNavigationSource[1], /menuButton\.setAttribute\("aria-expanded", String\(shouldOpen\)\)/,
    'The mobile navigation helper exposes whether the drawer is expanded.');
assert.match(mobileNavigationSource[1], /menuButton\.setAttribute\("aria-label", shouldOpen \? "Close navigation" : "Open navigation"\)/,
    'The menu button label reflects its current action.');
assert.match(mobileNavigationSource[1], /sidebar\.inert = isMobileDrawer/,
    'A closed mobile drawer is inert so its contents cannot receive keyboard focus.');
assert.match(mobileNavigationSource[1], /sidebar\.setAttribute\("aria-hidden", String\(isMobileDrawer\)\)/,
    'The closed mobile drawer is hidden from assistive technology while desktop navigation remains available.');
assert.match(mobileNavigationSource[1], /sidebar\.querySelector\("\.nav-link"\)\?\.focus\(\)/,
    'Opening the drawer moves keyboard focus to its first navigation link.');
assert.match(mobileNavigationSource[1], /sidebar\.contains\(document\.activeElement\)[\s\S]*?menuButton\.focus\(\)/,
    'Closing the drawer restores focus when it would otherwise remain in hidden navigation.');
assert.match(mobileNavigationSource[1], /window\.innerWidth <= 800[\s\S]*?nav-layout-top/,
    'The drawer open state applies only to the mobile sidebar navigation mode.');
assert.match(scriptSource,
    /\$\("#mobileMenu"\)\.addEventListener\("click", \(\) => \{\s*setMobileNavigationOpen\(!\$\("#sidebar"\)\.classList\.contains\("open"\)\);\s*\}\);/,
    'The menu button opens and closes the mobile drawer through the accessible state helper.');
assert.match(scriptSource,
    /document\.addEventListener\("keydown", \(event\) => \{\s*if \(event\.key === "Escape"[\s\S]*?setMobileNavigationOpen\(false\);/,
    'Escape closes an open mobile drawer and uses the same focus-restoring path.');
assert.match(scriptSource,
    /if \(\$\("#sidebar"\)\.classList\.contains\("open"\)\) setMobileNavigationOpen\(false\)/,
    'Following a sidebar link closes the drawer without leaving focus inside it.');
assert.match(scriptSource,
    /window\.addEventListener\("resize", \(\) => \{\s*keepActiveNavigationVisible\(\);\s*setMobileNavigationOpen\(false\);/,
    'Resizing into mobile mode closes and hides the drawer, restoring focus if needed.');
assert.match(styleSource,
    /@media \(max-width: 800px\) \{[\s\S]*?\.app-shell:not\(\.nav-layout-top\) \.sidebar:not\(\.open\)\s*\{\s*visibility: hidden;\s*pointer-events: none;/,
    'The closed mobile sidebar is hidden from focus navigation without altering desktop visibility.');
assert.match(styleSource,
    /\.app-shell:not\(\.nav-layout-top\) \.sidebar\.open\s*\{\s*visibility: visible;\s*pointer-events: auto;/,
    'Opening the mobile drawer restores its visibility and pointer interaction.');
assert.match(styleSource,
    /transition: transform \.25s, visibility 0s linear \.25s;[\s\S]*?\.app-shell:not\(\.nav-layout-top\) \.sidebar\.open\s*\{[\s\S]*?transition-delay: 0s;/,
    'The drawer keeps its existing slide transition before becoming visually hidden.');
const progressPageMarkup = setupMarkup.match(/<section class="page" id="page-progress">([\s\S]*?)<\/section>\s*<section class="page" id="page-timer">/);
assert.ok(progressPageMarkup, 'The Progress page markup remains available for navigation checks.');
const progressJumpNav = progressPageMarkup[1].match(/<nav class="progress-jump-nav" aria-label="Progress page sections">([\s\S]*?)<\/nav>/);
assert.ok(progressJumpNav, 'The Progress page provides a labelled semantic section-navigation landmark.');
const progressJumpTargets = [
    ['weeklySummary', 'Weekly snapshot'],
    ['fitnessAssessmentHeading', 'Fitness assessment'],
    ['progressOverview', 'Activity overview'],
    ['achievementTracker', 'Achievement tracker'],
    ['progressInsights', 'Progress insights'],
    ['exerciseProgress', 'Exercise progress'],
    ['habitCalendarPanel', 'Habit calendar'],
    ['workoutLogHeading', 'Workout log']
];
for (const [targetId, label] of progressJumpTargets) {
    assert.match(progressJumpNav[1], new RegExp(`<a href="#${targetId}">${label}<\\/a>`),
        `The ${label} quick link targets its existing Progress section.`);
    assert.equal(
        (progressPageMarkup[1].match(new RegExp(`id="${targetId}"`, 'g')) || []).length,
        1,
        `The ${label} quick-link target exists exactly once within the Progress page.`
    );
}
const progressSectionOrder = [
    'weeklySummary',
    'progressOverview',
    'fitnessAssessmentHeading',
    'progressInsights',
    'exerciseProgress',
    'habitCalendarPanel',
    'achievementTracker',
    'workoutLogHeading'
].map((targetId) => progressPageMarkup[1].indexOf(`id="${targetId}"`));
assert.ok(progressSectionOrder.every((position) => position >= 0),
    'Every major Progress section in the requested order exists.');
assert.deepEqual(progressSectionOrder, [...progressSectionOrder].sort((a, b) => a - b),
    'The Progress sections follow the requested order from Weekly Snapshot through Workout Log.');
assert.equal((progressPageMarkup[1].match(/<h1\b/g) || []).length, 1,
    'The Progress page has exactly one main H1.');
assert.match(progressPageMarkup[1], /<section class="progress-overview" id="progressOverview" aria-labelledby="progressOverviewHeading">[\s\S]*?<h2 class="visually-hidden" id="progressOverviewHeading">Activity overview<\/h2>/,
    'Activity Overview is a labelled section with an H2 without adding visible content.');
assert.match(progressPageMarkup[1], /<h3 class="eyebrow">TOTAL WORKOUTS<\/h3>/,
    'The all-time totals card has an H3 heading.');
assert.match(progressPageMarkup[1], /<h2 id="fitnessAssessmentHeading">Fitness assessment<\/h2>/);
assert.match(progressPageMarkup[1], /<h2>Progress insights<\/h2>/);
assert.match(progressPageMarkup[1], /<h2>Exercise progress<\/h2>/);
assert.match(progressPageMarkup[1], /<h2>Habit calendar<\/h2>/);
assert.match(progressPageMarkup[1], /<h2>Achievement tracker<\/h2>/);
assert.match(progressPageMarkup[1], /<h2 id="workoutLogHeading">Workout log<\/h2>/);
assert.match(progressPageMarkup[1], /<h3>Training level<\/h3>[\s\S]*?<h3>Weekly movement goal<\/h3>[\s\S]*?<h3>Consistency checkpoint<\/h3>/,
    'Activity Overview card headings remain H3 children of its H2.');
assert.match(progressPageMarkup[1], /<h2 id="fitnessAssessmentHeading">Fitness assessment<\/h2>[\s\S]*?<h3>Assessment history<\/h3>/,
    'Assessment history is nested under the Fitness Assessment H2.');
const weeklySummaryRendererSource = scriptSource.match(/if \(weeklySummary\) weeklySummary\.innerHTML = `([\s\S]*?)`;/);
assert.ok(weeklySummaryRendererSource, 'The dynamic Weekly Snapshot renderer remains available.');
assert.match(weeklySummaryRendererSource[1], /<h2>\$\{escapeHTML\(weekly\.headline\)\}<\/h2>/,
    'The dynamic Weekly Snapshot uses an H2.');
const exerciseProgressRendererSource = scriptSource.match(/const historyMarkup = selected[\s\S]*?performanceSnapshot\.innerHTML = `([\s\S]*?)`;\s*\n\s*const movementList/);
assert.ok(exerciseProgressRendererSource, 'The dynamic Exercise Progress renderer remains available.');
assert.match(exerciseProgressRendererSource[0], /<h3>\$\{escapeHTML\(selected\.movement\)\}<\/h3>/,
    'Selected exercise details use H3 headings under Exercise Progress.');
assert.match(scriptSource, /<h4>Recorded weight · \$\{unit\}<\/h4>/,
    'Weight chart headings are H4 subsections of the selected exercise detail.');
assert.match(scriptSource, /history-card-title">\s*<h3>\$\{name\}<\/h3>/,
    'Generated workout-history cards use H3 headings under Workout Log.');
assert.match(setupMarkup, /<h2 id="workoutDetailsName">Workout details<\/h2>[\s\S]*?<h3 id="workoutDetailsNotesHeading">Workout notes<\/h3>[\s\S]*?<h3 id="workoutDetailsExerciseHeading">Exercise details<\/h3>/,
    'Workout-details dialog subsections use H3 headings under the dialog H2.');
assert.match(scriptSource, /workoutDetailsExerciseList"\)\.innerHTML = details\.exercises\.map\(\(exercise\) => `[\s\S]*?<h4>\$\{escapeHTML\(exercise\.name\)\}<\/h4>/,
    'Generated exercise names use H4 headings below the dialog Exercise details H3.');
assert.match(setupMarkup, /<h2 id="workoutPlanTitle">Workout plan<\/h2>[\s\S]*?<h3>Workout steps<\/h3>/,
    'The workout-plan dialog keeps its H2 title and nested H3 subsection.');
assert.match(styleSource, /\.weekly-summary-header :is\(h2, h3\)/,
    'Weekly Snapshot retains its existing styling after its heading is promoted to H2.');
assert.match(styleSource, /\.panel :is\(h2, h3\)[\s\S]*?font-size: 20px/,
    'Panel heading styles cover both major H2 and nested H3 headings.');
assert.match(styleSource, /\.exercise-progress-details-heading h3[\s\S]*?font-size: 17px/);
assert.match(styleSource, /\.exercise-weight-chart h4[\s\S]*?font-size: 13px/);
assert.equal((progressPageMarkup[1].match(/class="progress-jump-nav"/g) || []).length, 1,
    'The Progress page has one compact section-navigation menu.');
assert.match(styleSource, /#page-progress \.progress-jump-nav ul\s*\{[\s\S]*?flex-wrap:\s*wrap/,
    'Progress quick links wrap naturally on narrower screens.');
assert.match(styleSource, /#page-progress \.progress-jump-nav a:focus-visible\s*\{[\s\S]*?outline:\s*2px solid var\(--color-accent\)/,
    'Progress quick links have a visible keyboard-focus indicator.');
assert.match(styleSource, /#page-progress :is\([\s\S]*?#weeklySummary[\s\S]*?scroll-margin-top:\s*20px/,
    'Progress navigation targets have scroll margin so section starts are not obscured.');
const habitCalendarRendererSource = scriptSource.match(/if \(habitCalendar\) \{([\s\S]*?)\n    \}\n    if \(achievementGrid\)/);
assert.ok(habitCalendarRendererSource, 'The Progress page has a dedicated habit-calendar renderer.');
assert.match(habitCalendarRendererSource[1], /<table class="habit-calendar-table">/,
    'The informational calendar uses native table semantics.');
assert.match(habitCalendarRendererSource[1], /<caption class="habit-calendar-sr-only">Workout activity for \$\{escapeHTML\(monthLabel\)\}/,
    'The calendar table has an accessible month and year caption.');
assert.match(habitCalendarRendererSource[1], /<th scope="col" aria-label="\$\{full\}">/,
    'Weekday column headers expose their full names to assistive technology.');
assert.match(habitCalendarRendererSource[1], /const dateLabel = new Date\(`\$\{day\.date\}T12:00:00`\)\.toLocaleDateString/,
    'Calendar cells derive a full accessible date from each unchanged date key.');
assert.match(habitCalendarRendererSource[1], /const activityLabel = day\.active[\s\S]*?day\.logCount/,
    'Calendar cell descriptions include the existing workout count.');
assert.match(habitCalendarRendererSource[1], /const monthContext = day\.isCurrentMonth/,
    'Adjacent-month dates are identified in their accessible descriptions.');
assert.doesNotMatch(habitCalendarRendererSource[1], /tabindex|role="button"|<button/,
    'Informational calendar days do not advertise keyboard interaction.');
assert.match(styleSource, /\.habit-calendar-sr-only,\s*\.visually-hidden\s*\{[\s\S]*?clip-path:\s*inset\(50%\)/,
    'Calendar date descriptions remain available to screen readers without changing the visual layout.');
const modalManagerSource = scriptSource.match(/let activeModalBackdrop = null;([\s\S]*?)\n\n  function saveData\(\)/);
assert.ok(modalManagerSource, 'A shared modal keyboard manager should be defined.');
assert.match(modalManagerSource[1], /activeModalEscapeAction\(\)/,
    'Escape should invoke the active modal dismissal action.');
assert.match(modalManagerSource[1], /event\.shiftKey \? last : first/,
    'Tabbing from outside the active modal should respect Shift+Tab direction.');
assert.match(modalManagerSource[1], /event\.shiftKey && document\.activeElement === first/,
    'Shift+Tab from the first control should wrap to the last control.');
assert.match(modalManagerSource[1], /!event\.shiftKey && document\.activeElement === last/,
    'Tab from the last control should wrap to the first control.');
assert.match(modalManagerSource[1], /opener\.focus\(\)/,
    'Closing a modal should restore focus to its opener.');
const dialogMarkup = [...setupMarkup.matchAll(/<div[^>]*role="dialog"[^>]*>/g)].map(([tag]) => tag);
assert.equal(dialogMarkup.length, 8, 'The existing dialogs, workout details, and backup import dialog remain present.');
assert.ok(dialogMarkup.every((tag) => /tabindex="-1"/.test(tag)),
    'Every dialog can receive focus when it has no visible controls.');
assert.match(scriptSource, /showAccessibleModal\(modal, \$\("#assessmentExperience"\), dismissFitnessAssessment\)/,
    'The fitness assessment opens with focus and an Escape dismissal action.');
assert.match(scriptSource, /showAccessibleModal\(\$\("#logModal"\), \$\("#logName"\), closeLogModal\)/,
    'The workout log opens with focus and an Escape dismissal action.');
assert.match(styleSource, /@media \(max-width: 560px\) \{\s*#logModal:not\(\.workout-complete-mode\)\s*\{\s*padding:\s*10px;\s*\}\s*#logModal:not\(\.workout-complete-mode\) \.workout-log-modal\s*\{\s*max-height:\s*calc\(100vh - 20px\);\s*max-height:\s*calc\(100dvh - 20px\);\s*overflow-y:\s*auto;/,
    'The mobile edit modal is viewport-constrained and scrollable without changing completion modal styles.');
assert.match(scriptSource, /showAccessibleModal\(modal, \$\('.setup-choice\[data-type="location"\]'\), dismissSetupModal\)/,
    'The setup wizard opens with focus and an Escape dismissal action.');
const timerImplementationSource = scriptSource.match(/function updateTimer\(\) \{([\s\S]*?)\n  document\.addEventListener\("visibilitychange"/);
assert.ok(timerImplementationSource, 'The timestamp-based timer and visibility handler remain available.');
assert.doesNotMatch(timerImplementationSource[1], /timerRemaining--/,
    'Timer progression is based on timestamps rather than one-second decrements.');
assert.match(timerImplementationSource[1], /performance\.now\(\)/,
    'The timer compares against a monotonic clock.');
assert.match(timerImplementationSource[1], /timerEndTime = performance\.now\(\) \+ timerRemainingMs/,
    'Starting or resuming a timer creates an end time from the exact remaining milliseconds.');
assert.match(timerImplementationSource[1], /if \(!timerRunning \|\| !Number\.isFinite\(timerEndTime\)/,
    'Timer completion is guarded so it can only run once.');
assert.match(timerImplementationSource[1], /updateActiveWorkoutDuration\(\)/,
    'The existing timer update refreshes the total workout duration indicator.');
assert.match(scriptSource, /function startTimerInterval\(\)[\s\S]*?setInterval\(/,
    'The active duration display reuses the existing timer interval.');
assert.equal((scriptSource.match(/setInterval\(/g) || []).length, 1,
    'Workout duration does not add a competing interval.');
assert.match(setupMarkup, /id="activeWorkoutDuration" hidden role="timer"[\s\S]*?id="activeWorkoutDurationDisplay"/,
    'The timer page contains an accessible, initially-hidden active workout duration display.');
assert.match(styleSource, /\.active-workout-duration\[hidden\]\s*\{\s*display:\s*none\s*;?\s*\}/,
    'The active duration display stays hidden when no workout session is active.');
assert.match(setupMarkup, /id="logCards" role="list" aria-label="Workout history"/,
    'Responsive history cards have a labeled list container.');
assert.match(setupMarkup, /id="historySearch" type="search"/);
assert.match(setupMarkup, /id="historyLocationFilter"/);
assert.match(setupMarkup, /id="historyFeelingFilter"/);
assert.match(setupMarkup, /id="historySortOrder"[\s\S]*?value="newest"[\s\S]*?value="oldest"[\s\S]*?value="longest"[\s\S]*?value="shortest"/);
assert.match(setupMarkup, /id="historyNoMatch" role="status"[\s\S]*?No workouts match your search or filters\./);
const historyRendererSource = scriptSource.match(/function renderWorkoutHistory\(\) \{([\s\S]*?)\n  \}\n\n  function clearWorkoutHistoryFilters/);
assert.ok(historyRendererSource, 'History controls and both presentations use the dedicated history renderer.');
assert.match(historyRendererSource[1], /const visibleLogs = getFilteredWorkoutLogs\(allLogs, filters\)/);
assert.match(historyRendererSource[1], /const historyEntries = visibleLogs\.map\(\(log\) => \{/);
assert.match(historyRendererSource[1], /historyEntries\.map\(\(entry\) => entry\.row\)/);
assert.match(historyRendererSource[1], /historyEntries\.map\(\(entry\) => entry\.card\)/,
    'Desktop rows and mobile cards render the same filtered and sorted records.');
assert.match(historyRendererSource[0], /data-edit-log="\$\{log\.id\}"/);
assert.match(historyRendererSource[0], /data-delete-log="\$\{log\.id\}"/);
assert.match(historyRendererSource[0], /data-view-log="\$\{log\.id\}"/);
assert.match(historyRendererSource[0], /data-detail-edit|data-edit-log/);
assert.match(historyRendererSource[1], /getWorkoutHistoryExerciseSummary\(log\)/,
    'History rows and cards summarize exercises through the same compatibility helper.');
assert.match(historyRendererSource[1], /renderedExerciseSummary/,
    'User-entered exercise names are escaped before they enter the history markup.');
assert.match(setupMarkup, /id="workoutDetailsModal"[\s\S]*?role="dialog"[\s\S]*?aria-labelledby="workoutDetailsName"/);
assert.match(setupMarkup, /No exercise details were recorded for this workout\./);
assert.match(setupMarkup, /id="workoutDetailsExerciseList"/);
assert.match(setupMarkup, /id="workoutDetailsNotesSection"[\s\S]*?id="workoutDetailsNotes"/);
assert.match(setupMarkup, /data-detail-edit>Correct Record</);
assert.match(setupMarkup, /data-detail-edit/);
assert.match(setupMarkup, /data-detail-delete/);
const workoutDetailsSource = scriptSource.match(/function openWorkoutDetails\(logId\) \{([\s\S]*?)\n  \}\n\n  function closeWorkoutDetailsModal/);
assert.ok(workoutDetailsSource, 'Workout details are opened by stable record ID.');
assert.match(workoutDetailsSource[1], /appData\.logs\.find\(\(item\) => Number\(item\.id\) === Number\(logId\)\)/);
assert.match(workoutDetailsSource[1], /\.textContent = details\.name/);
assert.match(workoutDetailsSource[1], /details\.exercises\.map/);
assert.match(workoutDetailsSource[1], /escapeHTML\(exercise\.name\)/);
assert.match(workoutDetailsSource[1], /escapeHTML\(exercise\.notes\)/);
assert.match(workoutDetailsSource[1], /details\.notes/);
assert.match(workoutDetailsSource[1], /exercise\.weight > 0/);
assert.match(workoutDetailsSource[1], /modal\.querySelector\("\[data-detail-edit\]"\)\.dataset\.detailEdit = String\(log\.id\)/);
assert.match(workoutDetailsSource[1], /modal\.querySelector\("\[data-detail-delete\]"\)\.dataset\.detailDelete = String\(log\.id\)/);
assert.match(workoutDetailsSource[1], /showAccessibleModal\(modal, \$\("#closeWorkoutDetails"\), closeWorkoutDetailsModal\)/);
const detailsActionsSource = scriptSource.match(/const detailEditButton = event\.target\.closest\("\[data-detail-edit\]"\);([\s\S]*?)const editButton = event\.target\.closest\("\[data-edit-log\]"\);/);
assert.ok(detailsActionsSource, 'Detail actions use the existing edit and delete state operations.');
assert.match(detailsActionsSource[1], /closeWorkoutDetailsModal\(\);\s*if \(log\) openLogModal\(log\)/,
    'Correcting a record closes details before opening the existing form for the selected record.');
assert.match(detailsActionsSource[1], /handleDeleteWorkoutLog\(logId, true, true\)/,
    'Deleting from details routes through the shared confirmation and deletion handler.');
const deleteHandlerSource = scriptSource.match(/function handleDeleteWorkoutLog\(logId, focusHistory = false, closeDetails = false\) \{([\s\S]*?)\n  \}/);
assert.ok(deleteHandlerSource, 'History deletion uses one shared handler.');
assert.match(deleteHandlerSource[1], /window\.confirm\(/,
    'Deleting a workout requires explicit confirmation.');
assert.match(deleteHandlerSource[1], /if \(closeDetails\) closeWorkoutDetailsModal\(false\)[\s\S]*?deleteWorkoutLogFromState\(appData, logId, saveData\)/,
    'The details dialog closes only after confirmation and before history is changed.');
assert.match(scriptSource, /function handleDeleteWorkoutLog\(logId, focusHistory = false, closeDetails = false\)/);
assert.match(scriptSource, /#closeWorkoutDetails"\)\.addEventListener\("click", \(\) => closeWorkoutDetailsModal\(\)\)/);
assert.match(scriptSource, /#workoutDetailsModal"\)\.addEventListener\("click", \(event\) => \{\s*if \(event\.target === \$\("#workoutDetailsModal"\)\) closeWorkoutDetailsModal\(\)/);
assert.match(historyRendererSource[1], /allLogs\.forEach\(\(log\) => \{[\s\S]*?log\.feeling/,
    'Feeling options are derived from every stored record, including legacy values.');
const clearHistoryFiltersSource = scriptSource.match(/function clearWorkoutHistoryFilters\(\) \{([\s\S]*?)\n  \}/);
assert.ok(clearHistoryFiltersSource, 'A single clear-filters handler resets history controls.');
assert.match(clearHistoryFiltersSource[1], /historySearch"\)\.value = ""/);
assert.match(clearHistoryFiltersSource[1], /historyLocationFilter"\)\.value = "all"/);
assert.match(clearHistoryFiltersSource[1], /historyFeelingFilter"\)\.value = "all"/);
assert.match(clearHistoryFiltersSource[1], /historySortOrder"\)\.value = "newest"/);
assert.match(scriptSource, /getStats\(appData\.logs, new Date\(\), appData\.archivedActivity\)/,
    'Statistics continue to use all stored logs rather than the filtered history view.');
assert.match(scriptSource, /function exportWorkoutHistory\(\) \{\s*const draftRead = readCompletionFormDraft\(getCompletionDraftStorage\(\)\)[\s\S]*?buildCompleteDataExport\(\s*appData[\s\S]*?draftRead\.draft/,
    'Export continues to include the full application data, independent of history filters.');
assert.match(styleSource, /\n@media\(max-width:800px\) \{\s*\.log-panel \.table-wrap\s*\{\s*display:\s*none !important\s*\}\s*\.history-cards:not\(:empty\)\s*\{\s*display:\s*grid/);
assert.match(styleSource, /@media\(max-width:560px\) \{[\s\S]*?\.history-cards:not\(:empty\)\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
assert.match(styleSource, /\.history-filter-toolbar\s*\{[\s\S]*?grid-template-columns:\s*minmax\(180px,\s*1\.8fr\)/);
assert.match(styleSource, /\.table-action\.details\s*\{[\s\S]*?background:\s*var\(--color-accent\)/);
assert.match(styleSource, /\.workout-details-modal\s*\{[\s\S]*?max-height:\s*min\(760px,\s*calc\(100vh - 40px\)\)[\s\S]*?overflow-y:\s*auto/);
assert.match(styleSource, /@media \(max-width: 560px\) \{\s*\.workout-details-modal\s*\{[\s\S]*?max-height: calc\(100dvh - 20px\)/);
assert.match(styleSource, /@media\(max-width:1150px\)\s*\{\s*\.history-filter-toolbar\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
assert.match(styleSource, /\.history-no-match\[hidden\]\s*\{\s*display:\s*none/);
const restoreWorkoutSource = scriptSource.match(/function restoreActiveWorkoutSession\(\) \{([\s\S]*?)\n  function closeLogModal/);
assert.ok(restoreWorkoutSource, 'The active workout refresh restoration path remains available.');
assert.match(restoreWorkoutSource[1], /getRestoredActiveWorkoutTimer\(session\.timer\)/,
    'Refresh restoration derives the countdown from the persisted timer deadline.');
assert.match(restoreWorkoutSource[1], /timerRemainingMs = restoredTimer\.remainingMs/,
    'Refresh restoration applies the persisted remainder before updating the display.');
assert.match(restoreWorkoutSource[1], /session\.status === "running" && restoredTimer\.running[\s\S]*?toggleTimer\(\)/,
    'Only a timer that was running before refresh is automatically resumed.');
assert.match(restoreWorkoutSource[1], /restoredTimer\.purpose === "rest"[\s\S]*?restoredTimer\.remainingMs === 0[\s\S]*?resumeTimerAfterRestBreak\(\)/,
    'An expired rest found during refresh transitions to the exercise timer instead of staying at zero.');
assert.match(scriptSource, /document\.addEventListener\("visibilitychange"[\s\S]*?updateTimer\(\)[\s\S]*?completeTimer\(\)/,
    'Returning to the tab refreshes remaining time and completes an expired timer.');
const setModeSource = scriptSource.match(/function setMode\(mode, persist = true\) \{([\s\S]*?)\n  \}\n[\s\S]*?function startSelectedWorkoutTimer/);
assert.ok(setModeSource, 'The location-change handler remains available for regression checks.');
assert.match(setModeSource[1], /showBeginnerPlanReady\(\{ notify: false, render: false \}\)/,
    'Changing location refreshes the current-focus hero without rerendering schedules or showing a ready toast.');
assert.match(scriptSource, /if \(notify\) showToast\(`Your \$\{levelMeta\.label\.toLowerCase\(\)\} plan is ready/,
    'The setup-completion toast is suppressed for silent location-driven hero refreshes.');
assert.match(scriptSource, /getDailyWorkoutNoMatchMessage\(selectedFocus, "below"\)/,
    'The no-match hero explanation names the selected focus and points to the focus buttons below it.');
assert.match(scriptSource, /todayPlan\.type === "workout" \? todayPlan\.workout : null/,
    'The dashboard explains when a scheduled workout exists despite a missing focus-specific recommendation.');
assert.match(scriptSource, /const equipmentLabel = recommended\.equipment \|\| "Equipment varies"/,
    'The beginner-plan badge reflects equipment for the recommended workout.');
const dashboardReadySource = scriptSource.match(/function showBeginnerPlanReady\([\s\S]*?\n  \}\n  \$\$\("\.mode-option"\)/);
assert.ok(dashboardReadySource, 'The Dashboard recommendation renderer remains available.');
assert.match(dashboardReadySource[0], /getDashboardWorkoutSelection\(appData\.trainingPlan/);
assert.match(dashboardReadySource[0], /if \(\["rest", "completed"\]\.includes\(workoutSelection\.type\)\)/);
assert.match(dashboardReadySource[0], /Today is a rest day/);
assert.match(dashboardReadySource[0], /Next workout: \$\{dailyDisplay\.nextWorkout\.title\} on \$\{formatDate\(dailyDisplay\.nextWorkoutSession\.date\)\}/);
assert.match(dashboardReadySource[0], /dashboardPlanLink\.innerHTML = "View your plan/);
assert.match(dashboardReadySource[0], /setDashboardWorkoutAction\(null\)/);
assert.match(dashboardReadySource[0], /setDashboardWorkoutAction\(scheduledWorkout, todayPlan\.session\.id\)/);
assert.match(dashboardReadySource[0], /setDashboardWorkoutAction\(recommended, workoutSelection\.scheduledSessionId\)/);
assert.match(dashboardReadySource[0], /dashboardTodayWorkout\.dataset\.startWorkout = workout\.id/);
assert.match(setupMarkup, /id="dashboardPlanLink"[^>]*data-go="beginner"[^>]*data-go-target="weeklyTrainingPlan"/,
    'The Dashboard plan action targets the existing weekly Training Plan section.');
assert.match(setupMarkup, /id="dashboardTodayWorkout"[^>]*hidden/,
    'The separate Dashboard workout-start action is hidden unless a workout is scheduled today.');
assert.match(setupMarkup, /class="level-plan panel" id="weeklyTrainingPlan"/,
    'The navigation target is the existing weekly plan section.');
assert.match(dashboardReadySource[0], /recommended\.description[\s\S]*?recommended\.duration/);
assert.match(scriptSource, /document\.addEventListener\("click", e => \{ const b = e\.target\.closest\("\[data-start-workout\]"\); if \(b\) startWorkout\(b\.dataset\.startWorkout, b\.dataset\.planLevel, b\.dataset\.scheduledSessionId/,
    'The separate Dashboard workout action starts the same workout and scheduled session displayed in its hero.');
assert.match(scriptSource, /if \(b\.dataset\.go && !b\.dataset\.startWorkout\) goTo\(b\.dataset\.go, b\.dataset\.goTarget\)/,
    'Dashboard plan navigation passes its section target through the established route handler.');
const goToSource = scriptSource.match(/function goTo\(page, targetId = ""\) \{([\s\S]*?)\n  \}\n  let setupWizardStep/);
assert.ok(goToSource, 'The established page navigation function remains available.');
assert.match(goToSource[1], /page === "beginner" && targetId \? document\.getElementById\(targetId\) : null/);
assert.match(goToSource[1], /target\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\)/);
assert.match(goToSource[1], /else window\.scrollTo\(\{ top: 0, behavior: "smooth" \}\)/);
const beginnerPageSource = scriptSource.match(/function renderBeginnerPage\(\) \{([\s\S]*?)\n  \}\n\n  function renderLevelPlan/);
assert.ok(beginnerPageSource, 'The Beginner Plan renderer remains available.');
assert.match(beginnerPageSource[1], /getDailyTrainingPlanDisplay\(appData\.trainingPlan\)/);
assert.match(beginnerPageSource[1], /Today is a scheduled rest day\. Rest and recover\./);
assert.match(beginnerPageSource[1], /nextWorkoutSummary/);
assert.match(beginnerPageSource[1], /\$\("#beginnerBackToDashboard"\)\.onclick = \(\) => goTo\("dashboard"\)/,
    'The existing Back to overview control remains unchanged.');
const dailyPlanRenderSource = scriptSource.match(/function renderDailyPlan\(\) \{([\s\S]*?)\n  \}\n\n  function setPlanFocus/);
assert.ok(dailyPlanRenderSource, 'The compact daily plan renderer remains available.');
assert.match(dailyPlanRenderSource[1], /\["rest", "completed"\]\.includes\(dailyDisplay\.type\)\s*\?\s*null/);
assert.match(dailyPlanRenderSource[1], /dailyDisplay\.type === "rest"\s*\?\s*'<span class="plan-unavailable">Rest day<\/span>'/);
assert.match(dailyPlanRenderSource[1], /dailyDisplay\.type === "completed"\s*\?\s*'<span class="plan-unavailable">Workout complete<\/span>'/);
const weeklyPlanRenderSource = scriptSource.match(/function renderLevelPlan\([\s\S]*?\n  \}\n\n  function renderFitnessAssessment/);
assert.ok(weeklyPlanRenderSource, 'The weekly plan renderer remains available for regression checks.');
assert.match(weeklyPlanRenderSource[0], /const hasUpcomingWorkout[\s\S]*?if \(!hasUpcomingWorkout\)[\s\S]*?monday\.setDate\(monday\.getDate\(\) \+ 7\)/,
    'When this week is over, the plan view shows the next upcoming week.');
for (const equipment of [
    'dumbbells', 'barbell', 'resistance bands', 'kettlebell', 'bench', 'exercise mat', 'chair',
    'treadmill', 'exercise bike', 'gym machines', 'jump rope'
]) {
    assert.match(setupMarkup, new RegExp(`name="equipmentInventory" value="${equipment}"`),
        `The startup wizard offers ${equipment} inventory selection.`);
}
assert.match(setupMarkup, /data-step="4"[\s\S]*?data-type="equipmentUse" data-value="yes"[\s\S]*?data-type="equipmentUse" data-value="no"[\s\S]*?data-step="5"/,
    'The wizard asks whether to use equipment before the final setup step.');
assert.match(scriptSource, /\$\("#equipmentInventoryFieldset"\)\.hidden = \$\("#setupEquipmentUse"\)\.value === "no"/,
    'Choosing no equipment hides the equipment checklist.');
assert.match(styleSource, /\.equipment-inventory-fieldset\[hidden\]\s*\{\s*display:\s*none\s*;?\s*\}/,
    'The equipment checklist CSS respects its hidden state.');
assert.match(scriptSource, /setupWizardStep === 3 && !\["yes", "no"\]\.includes\(\$\("#setupEquipmentUse"\)\.value\)/,
    'The wizard requires an equipment choice before continuing.');
assert.match(setupMarkup, /data-step="5"[\s\S]*?Preferred training days[\s\S]*?name="trainingDays" value="1"[\s\S]*?name="trainingDays" value="7"/,
    'The Monday–Sunday training-day multi-select remains in Step 5.');
assert.match(setupMarkup, /id="setupSessionLengthChoices"/);
assert.match(scriptSource, /beginner: \[10, 20, 30\],[\s\S]*intermediate: \[30, 45, 60\],[\s\S]*professional: \[60, 75, 90\]/,
    'The startup wizard uses duration choices appropriate to each plan level.');
assert.match(scriptSource, /renderSessionLengthChoices\(value, \$\("#setupSessionLength"\)\.value\)/,
    'Changing plan level updates the session-length choices in the wizard.');
assert.match(scriptSource, /equipmentInventory: chosenEquipmentInventory/,
    'Startup submission saves selected equipment in canonical preferences.');
assert.match(scriptSource, /selectedDays\.length > 5 \|\| selectedDays\.length === 0/,
    'Training days retain the 1–5 selection validation.');
assert.match(scriptSource, /const selectedEquipment = equipmentUse === "yes"[\s\S]*?: \[\];[\s\S]*?equipmentUse === "no" \|\| \$\("#setupEquipmentInventoryRecorded"\)\.value === "true"/,
    'Choosing no equipment saves an explicitly empty inventory.');
assert.match(scriptSource, /const trainingPlanInitialization = appData\.setupComplete\s*\? initializeTrainingPlanState\(appData, saveData\)/,
    'The app waits for startup preferences before generating a new weekly plan.');
assert.match(scriptSource, /setMode\(appData\.mode\);\s*refreshFutureScheduledTrainingPlanState\(appData, saveData\);/,
    'Submitting setup refreshes future scheduled sessions from the chosen equipment preferences.');
assert.match(scriptSource, /function finishActiveWorkoutSession[\s\S]*?openLogModal\(workout, null, elapsedSeconds, appData\.activeWorkoutSession\?\.scheduledSessionId \|\| selectedScheduledSessionId\)/,
    'Workout completion must pass its persisted scheduled-session ID into the log flow.');
assert.match(scriptSource, /finishActiveWorkoutSession\(selectedWorkout, "full"\)/,
    'Reaching the final guided step classifies the workout as fully completed.');
const earlyFinishHandler = scriptSource.match(/\$\("#guidedFinishEarly"\)\.addEventListener\("click", \(\) => \{([\s\S]*?)\n  \}\);/);
assert.ok(earlyFinishHandler, 'Guided workouts expose a Finish early action.');
assert.match(setupMarkup, /id="guidedFinishEarly" disabled>Finish Early<\/button>/,
    'Finish Early is initially disabled until a guided session is running.');
assert.ok(earlyFinishHandler[1].indexOf('window.confirm(') < earlyFinishHandler[1].indexOf('finishActiveWorkoutSession('),
    'Early completion requires confirmation before the active session changes.');
assert.match(earlyFinishHandler[1], /if \(!window\.confirm\([\s\S]*?\)\) return;/,
    'Cancelling early completion returns before any finish operation.');
assert.match(earlyFinishHandler[1], /finishActiveWorkoutSession\(selectedWorkout, "partial"\)/,
    'Confirming early completion classifies the workout as partially completed.');
const finishActiveWorkoutSource = scriptSource.match(/function finishActiveWorkoutSession\([\s\S]*?\n  \}\n\n  function startSelectedWorkoutTimer/);
assert.ok(finishActiveWorkoutSource, 'There is a single guarded finish transition for active workouts.');
assert.match(finishActiveWorkoutSource[0], /activeSession\?\.status !== "running"/,
    'Repeated finish actions cannot complete a session that is no longer running.');
assert.match(scriptSource, /\$\("#guidedFinishEarly"\)\.disabled = !guidedWorkoutActive \|\| activeSession\?\.status !== "running"/,
    'Finish early is available only while a guided session is running.');
assert.match(scriptSource, /\.\.\.\(logCompletionStatus \? \{ completionStatus: logCompletionStatus \} : \{\}\)/,
    'The completion classification is included in the existing workout-log payload when present.');
assert.match(setupMarkup, /id="guidedExerciseToggle"[\s\S]*?aria-controls="guidedExerciseForm"/,
    'Guided steps expose an explicit exercise-results control.');
assert.match(setupMarkup, /id="guidedExerciseForm" hidden[\s\S]*?id="guidedExerciseName"[\s\S]*?id="guidedExerciseSets"[\s\S]*?id="guidedExerciseReps"[\s\S]*?id="guidedExerciseWeight"[\s\S]*?id="guidedExerciseUnit"[\s\S]*?id="guidedExerciseNotes"/,
    'The guided completion form captures actual exercise details without prefilled plan values.');
assert.match(scriptSource, /function normalizeActiveWorkoutExerciseResults\([\s\S]*?resultsByStep\.set\(stepIndex, normalized\)/,
    'Confirmed results are validated and deduplicated by their stable guided-step index.');
assert.match(scriptSource, /function upsertActiveWorkoutExerciseResult\([\s\S]*?entry\.stepIndex !== stepIndex/,
    'Saving a correction replaces the existing result for that guided step.');
const guidedExerciseSaveHandler = scriptSource.match(/\$\("#guidedExerciseForm"\)\.addEventListener\("submit", \(event\) => \{([\s\S]*?)\n  \}\);/);
assert.ok(guidedExerciseSaveHandler, 'Exercise results save only through explicit form submission.');
assert.match(guidedExerciseSaveHandler[1], /upsertActiveWorkoutExerciseResult[\s\S]*?persistActiveWorkoutSession/,
    'Explicitly submitted exercise results are persisted in the active session.');
assert.match(scriptSource, /renderGuidedWorkoutExerciseResult\(\);\s*setTimer\(seconds, "guided-step"\)/,
    'Rendering the current step reloads saved results without deriving results from instruction text.');
assert.match(scriptSource, /const confirmedExercises = completedSessionMatches[\s\S]*?activeSession\.completedExercises/,
    'The completion form prepopulates only explicitly confirmed results from its matching active session.');
assert.match(scriptSource, /renderLogExerciseRows\(existingExercises\.length[\s\S]*?confirmedExercises\.length[\s\S]*?getWorkoutLogExercises\(log\)/,
    'Explicit guided results remain the completion form input and are not inferred from workout instructions.');
assert.match(setupMarkup, /id="guidedExerciseRecorded" role="status"/,
    'A saved guided exercise result is announced accessibly.');
assert.match(styleSource, /\.guided-exercise-form\[hidden\]\s*\{\s*display:\s*none\s*\}/,
    'The guided exercise editor respects its hidden state.');
const completionModalSource = scriptSource.match(/function openLogModal\([\s\S]*?\n  function openActiveWorkoutCompletion/);
assert.ok(completionModalSource, 'The workout completion form uses the existing log modal.');
assert.match(completionModalSource[0], /completedSessionMatches[\s\S]*?getWorkoutCompletionDurationMinutes\(\s*activeSession/,
    'The completion duration field reads its default directly from the matching persisted session.');
assert.match(completionModalSource[0], /completionDurationSessionId === activeSession\.sessionId[\s\S]*?preserveCompletionDuration/,
    'Reopening the same completion form retains a valid user correction.');
assert.match(completionModalSource[0], /logCompletionStatus = isWorkoutTemplate[\s\S]*?activeSession\.completionStatus/,
    'Reopening a restored completion form reads its completion classification from the active session.');
assert.match(completionModalSource[0], /completionStatus\.textContent = getWorkoutCompletionStatusLabel\(logCompletionStatus\)/,
    'The completion summary displays the exact status used by the save payload.');
assert.match(setupMarkup, /<section class="completion-review-summary" aria-label="Workout summary">[\s\S]*?id="completionReviewHeader"[\s\S]*?id="completionStatus"[\s\S]*?id="logName"[\s\S]*?id="logDuration"[\s\S]*?id="logDate"[\s\S]*?<\/section>/,
    'The completion summary contains the existing editable name, duration, and date fields.');
assert.match(scriptSource, /duration: \$\("#logDuration"\)\.value/);
assert.match(scriptSource, /date: \$\("#logDate"\)\.value/,
    'Saving reads duration and date from the same editable fields displayed in the summary.');
assert.match(styleSource, /#logModal\.workout-complete-mode \.completion-review-summary\s*\{\s*display:\s*grid/);
assert.match(styleSource, /@media \(max-width: 560px\)[\s\S]*?#logModal\.workout-complete-mode \.completion-review-summary\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/,
    'The completion summary uses a compact mobile layout.');
assert.match(setupMarkup, /<legend>Exercise Review<\/legend>/,
    'Exercise results have a clear review section heading.');
assert.match(setupMarkup, /id="logExerciseEmptyState"[\s\S]*?No exercise results were recorded during this workout\.[\s\S]*?add exercises manually/i,
    'The exercise review explains the empty state and manual entry option.');
const logExerciseRendererSource = scriptSource.match(/function renderLogExerciseRows\([\s\S]*?\n  \}\n\n  function collectLogExerciseValues/);
assert.ok(logExerciseRendererSource, 'The exercise review list has a dedicated renderer.');
assert.match(logExerciseRendererSource[0], /recordedExercises\.forEach[\s\S]*?createLogExerciseRow\(exercise\)[\s\S]*?updateLogExerciseRowLabels\(\)[\s\S]*?logExerciseEmptyState"\)\.hidden = recordedExercises\.length > 0/,
    'No recorded results render as an empty state instead of a blank exercise row.');
const addExerciseHandler = scriptSource.match(/\$\("#addLogExercise"\)\.addEventListener\("click", \(\) => \{([\s\S]*?)\n  \}\);/);
assert.ok(addExerciseHandler, 'The manual Add exercise handler remains available.');
assert.match(addExerciseHandler[1], /createLogExerciseRow\(\)[\s\S]*?updateLogExerciseRowLabels\(\)[\s\S]*?logExerciseEmptyState"\)\.hidden = true/,
    'Manually adding the first exercise replaces the empty state with an editable row.');
assert.match(scriptSource, /function updateLogExerciseRowLabels\(\)[\s\S]*?Exercise \$\{index \+ 1\}[\s\S]*?Remove \$\{exerciseLabel\}/,
    'Multiple exercise rows receive consistent visible numbers and accessible remove labels.');
assert.match(scriptSource, /function createLogExerciseRow\([\s\S]*?Exercise name <span class="log-exercise-field-meta">Required<\/span>[\s\S]*?Sets <span class="log-exercise-field-meta">Required<\/span>[\s\S]*?Reps per set <span class="log-exercise-field-meta">Required<\/span>[\s\S]*?Weight <span class="log-exercise-field-meta">Optional<\/span>[\s\S]*?Exercise notes <span class="log-exercise-field-meta">Optional<\/span>/,
    'Exercise rows identify required and optional fields.');
assert.match(scriptSource, /logExerciseEmptyState"\)\.hidden = \$\("#logExerciseList"\)\.children\.length > 0/,
    'Removing the final exercise restores the empty state.');
assert.match(setupMarkup, /id="logExerciseList" class="log-exercise-list"/,
    'The existing workout form includes a shared list for repeatable exercise entries.');
assert.match(setupMarkup, /id="addLogExercise"[^>]*>Add exercise/,
    'The workout form exposes an Add exercise control.');
assert.match(setupMarkup, /id="logNotes"[^>]*>[\s\S]*?<\/textarea>/,
    'Workout-level notes have a separate optional field.');
assert.match(scriptSource, /function createLogExerciseRow\([\s\S]*?data-log-exercise-name[\s\S]*?data-log-exercise-sets[\s\S]*?data-log-exercise-reps[\s\S]*?data-log-exercise-weight[\s\S]*?data-log-exercise-notes/,
    'Each dynamic row supports a name, sets, reps, optional weight, and exercise notes.');
assert.match(scriptSource, /\$\("#addLogExercise"\)\.addEventListener\("click"[\s\S]*?createLogExerciseRow\(\)/,
    'The Add exercise handler appends a row to the existing form.');
assert.match(scriptSource, /\$\("#logExerciseList"\)\.addEventListener\("click"[\s\S]*?data-remove-log-exercise[\s\S]*?remove\(\)/,
    'Exercise rows can be removed through one delegated handler.');
assert.match(scriptSource, /function collectLogExerciseValues\(\)[\s\S]*?return \$\$[\s\S]*?\.map\(/,
    'Exercise rows serialize together from the shared form list.');
assert.match(scriptSource, /if \(logSubmissionInProgress\) return;[\s\S]*?validateWorkoutLog\(rawPayload\)[\s\S]*?normalizeWorkoutExercises\(exercises\)/,
    'Submission validates the exercise list and guards against duplicate submissions.');
assert.match(scriptSource, /exercises: normalizedExercises,[\s\S]*?\.\.\.\(notes \|\| wasEditing \? \{ notes \} : \{\}\)/,
    'Saved records contain the exercise array and optional workout-level notes.');
assert.match(scriptSource, /getWorkoutLogExercises\(log\)/,
    'Editing legacy records uses the Phase 1 compatibility helper to populate an exercise row.');
assert.match(scriptSource, /\$\("#cancelLog"\)\.addEventListener\("click"[\s\S]*?discardCompletedWorkoutSession\(\)/,
    'The existing discard behavior for completed sessions remains connected.');
assert.match(scriptSource, /function closeLogModal\(\{ persistDraft = true \} = \{\}\)[\s\S]*?if \(persistDraft\) saveCompletionFormDraft\(\)/,
    'Ordinary modal dismissal persists the current completion draft before resetting form identity.');
assert.match(scriptSource, /function restoreCompletionFormDraft\(sessionId\)[\s\S]*?getCompletionFormDraftForSession\(result\.draft, sessionId\)[\s\S]*?renderLogExerciseRows\(values\.exercises, true\)/,
    'Completion drafts restore only into the exact session and retain even newly added blank exercise rows.');
const removeLogExerciseHandler = scriptSource.match(/\$\("#logExerciseList"\)\.addEventListener\("click", \(event\) => \{([\s\S]*?)\n  \}\);/);
assert.ok(removeLogExerciseHandler, 'Exercise removal uses the existing delegated handler.');
assert.match(removeLogExerciseHandler[1], /row\.remove\(\)[\s\S]*?saveCompletionFormDraft\(\)/,
    'Removing an exercise persists the updated draft row list.');
const addLogExerciseHandler = scriptSource.match(/\$\("#addLogExercise"\)\.addEventListener\("click", \(\) => \{([\s\S]*?)\n  \}\);/);
assert.ok(addLogExerciseHandler, 'Manual exercise addition uses the existing handler.');
assert.match(addLogExerciseHandler[1], /list\.append\(createLogExerciseRow\(\)\)[\s\S]*?saveCompletionFormDraft\(\)/,
    'Adding an exercise persists the updated draft row list.');
assert.match(scriptSource, /\$\("#logForm"\)\.addEventListener\("input", \(\) => \{\s*setLogValidationMessage\(\);\s*saveCompletionFormDraft\(\);[\s\S]*?\$\("#logForm"\)\.addEventListener\("change", \(\) => \{\s*setLogValidationMessage\(\);\s*saveCompletionFormDraft\(\);/,
    'Editing workout fields or exercise values persists the current draft.');
assert.match(scriptSource, /function dismissSetupModal\(\)[\s\S]*?previousSetupComplete[\s\S]*?if \(!saveData\(\)\)[\s\S]*?appData\.setupComplete = previousSetupComplete/,
    'Dismissing setup keeps the setup state unchanged when saving fails.');
assert.match(scriptSource, /function dismissFitnessAssessment\(\)[\s\S]*?previousPromptDismissed[\s\S]*?if \(!saveData\(\)\)[\s\S]*?appData\.assessmentPromptDismissed = previousPromptDismissed/,
    'Dismissing an assessment keeps the prompt state unchanged when saving fails.');
assert.match(scriptSource, /\$\("#setupForm"\)\.addEventListener\("submit"[\s\S]*?previousSetup[\s\S]*?if \(!saveData\(\)\)[\s\S]*?appData\.setupComplete = previousSetup\.setupComplete/,
    'Setup submission rolls back setup preferences when persistence fails.');
assert.match(scriptSource, /function setMode\(mode, persist = true\)[\s\S]*?if \(persist && !saveData\(\)\)[\s\S]*?previousPreferences[\s\S]*?previousDailyPlan/,
    'Location changes roll back preferences and daily plans when persistence fails.');
assert.match(scriptSource, /function setPlanFocus\(focus\)[\s\S]*?previousPreferences[\s\S]*?if \(!saveData\(\)\)[\s\S]*?appData\.dailyPlan = previousDailyPlan/,
    'Changing workout focus rolls back both preferences and the generated plan when saving fails.');
assert.match(scriptSource, /function openLogModal[\s\S]*?completionDraftSessionId = completedSessionMatches \? activeSession\.sessionId : null[\s\S]*?if \(completionDraftSessionId\) restoreCompletionFormDraft\(completionDraftSessionId\)/,
    'Draft restoration is limited to the matching completed active workout session.');
const completionDraftSubmitHandler = scriptSource.match(/\$\("#logForm"\)\.addEventListener\("submit", \(event\) => \{([\s\S]*?)\n  \}\);/);
assert.ok(completionDraftSubmitHandler, 'The workout form keeps its existing submit handler.');
assert.match(completionDraftSubmitHandler[1], /if \(completedSessionToClear\) finishCompletionSession\(completedSessionToClear\.sessionId\)[\s\S]*?closeLogModal\(\{ persistDraft: false \}\)/,
    'A successful completion save clears only its matching draft and does not recreate it on close.');
assert.match(completionDraftSubmitHandler[1], /if \(result\.error === "duplicate-session"\)[\s\S]*?finishCompletionSession\(completedSessionToClear\.sessionId\)/,
    'A duplicate-session save uses the shared completion-ending cleanup path.');
const discardCompletedSessionSource = scriptSource.match(/function discardCompletedWorkoutSession\(\) \{([\s\S]*?)\n  \}\n\n  function openClearHistoryModal/);
assert.ok(discardCompletedSessionSource, 'Completed-session discard uses its dedicated handler.');
assert.match(discardCompletedSessionSource[1], /const result = finishCompletionSession\(activeSession\.sessionId\)[\s\S]*?if \(!result\.success\) return;/,
    'Explicit discard uses shared cleanup and stays open when ending the session cannot be saved.');
assert.match(scriptSource, /function finishCompletionSession\(sessionId\)/,
    'The shared completion-ending function is available.');
assert.match(scriptSource, /const sessionMatches = previousSession\?\.sessionId === sessionId[\s\S]*?clearCompletionDraftForSession[\s\S]*?saveData\(\)/,
    'The shared completion-ending function clears the matching draft and active session through one path.');
assert.match(scriptSource, /if \(appData\.logs\.some\(\(log\) => log\.sessionId === session\.sessionId\)\)[\s\S]*?finishCompletionSession\(session\.sessionId\)/,
    'Refresh restoration clears a completed session when its log already exists.');
const completionDraftStorageKey = 'formFlowGymBuddy_completionDraft_v1';
assert.match(scriptSource, /const STORE_KEY = "formFlowGymBuddy_v1"/,
    'Completion drafts do not replace the existing application storage key.');
const completionDraft = {
    version: 1,
    sessionId: 'completed-session-draft-test',
    values: {
        name: 'Edited workout',
        location: 'At the gym',
        duration: '17',
        feeling: 'Challenging',
        date: '2026-12-05',
        notes: 'Workout notes preserved',
        exercises: [
            {
                id: 'guided-step-0',
                name: 'Updated squat',
                sets: '4',
                reps: '9',
                weight: '20',
                weightUnit: 'kg',
                notes: 'edited recorded row'
            },
            {
                name: 'Manual row',
                sets: '2',
                reps: '12',
                weight: '',
                weightUnit: 'lb',
                notes: 'added row'
            },
            {
                name: '',
                sets: '',
                reps: '',
                weight: '',
                weightUnit: 'kg',
                notes: ''
            }
        ]
    }
};
const completionDraftStorageData = new Map();
const completionDraftStorage = {
    getItem(key) {
        assert.equal(key, completionDraftStorageKey);
        return completionDraftStorageData.has(key) ? completionDraftStorageData.get(key) : null;
    },
    setItem(key, value) {
        assert.equal(key, completionDraftStorageKey);
        completionDraftStorageData.set(key, value);
    },
    removeItem(key) {
        assert.equal(key, completionDraftStorageKey);
        completionDraftStorageData.delete(key);
    }
};
assert.equal(writeCompletionFormDraft(completionDraftStorage, completionDraft).success, true,
    'A valid completion form draft can be saved in its own storage key.');
assert.deepEqual(readCompletionFormDraft(completionDraftStorage).draft, completionDraft,
    'Workout fields and edited, manually added, and blank exercise rows round-trip through the draft store.');
assert.equal(getCompletionFormDraftForSession(completionDraft, completionDraft.sessionId).sessionId,
    completionDraft.sessionId, 'A draft restores for its exact workout session ID.');
assert.equal(getCompletionFormDraftForSession(completionDraft, 'different-session'), null,
    'A draft from another workout session is never restored.');
assert.equal(completionDraftStorageData.has('formFlowGymBuddy_v1'), false,
    'Draft persistence does not write to the final workout storage key.');
assert.equal(writeCompletionFormDraft({
    setItem() {
        throw new Error('Storage unavailable');
    }
}, completionDraft).success, false, 'A storage failure is reported rather than treated as a saved draft.');
const failedDraftCommitState = { logs: [], trainingPlan: null };
const failedDraftCommit = commitWorkoutLogToState(failedDraftCommitState, {
    name: completionDraft.values.name,
    location: 'gym',
    duration: 17,
    feeling: completionDraft.values.feeling,
    date: completionDraft.values.date,
    sessionId: completionDraft.sessionId
}, { persist: () => false });
assert.equal(failedDraftCommit.error, 'storage-failed');
assert.deepEqual(readCompletionFormDraft(completionDraftStorage).draft, completionDraft,
    'A failed workout-log save leaves the matching completion draft available for recovery.');
const successfulDraftCommitState = { logs: [], trainingPlan: null };
const successfulDraftCommit = commitWorkoutLogToState(successfulDraftCommitState, {
    name: completionDraft.values.name,
    location: 'gym',
    duration: 17,
    feeling: completionDraft.values.feeling,
    date: completionDraft.values.date,
    sessionId: completionDraft.sessionId
}, { persist: () => true });
assert.equal(successfulDraftCommit.success, true);
assert.deepEqual(clearCompletionFormDraft(completionDraftStorage, completionDraft.sessionId), {
    success: true, error: null, cleared: true
}, 'A successful save clears the draft associated with that exact session.');
assert.equal(readCompletionFormDraft(completionDraftStorage).draft, null);
assert.equal(writeCompletionFormDraft(completionDraftStorage, completionDraft).success, true);
assert.equal(clearCompletionFormDraft(completionDraftStorage, 'different-session').cleared, false,
    'Discarding another session cannot clear this session’s draft.');
assert.equal(readCompletionFormDraft(completionDraftStorage).draft.sessionId, completionDraft.sessionId,
    'An ordinary close or mismatched discard retains the untouched draft.');
const safeStorageBehaviorMap = new Map();
const safeStorageBehavior = {
    getItem(key) { return safeStorageBehaviorMap.has(key) ? safeStorageBehaviorMap.get(key) : null; },
    setItem(key, value) { safeStorageBehaviorMap.set(key, String(value)); },
    removeItem(key) { safeStorageBehaviorMap.delete(key); }
};
assert.equal(safeStorage.check(safeStorageBehavior).ok, true);
const corruptedJson = safeStorage.parseJson('{bad json');
assert.equal(corruptedJson.ok, false);
assert.equal(corruptedJson.corrupted, true);
assert.equal(corruptedJson.rawValue, '{bad json',
    'Corrupted JSON is reported with the raw value available for recovery.');
assert.equal(safeStorage.set('quota-test', 'value', {
    setItem() { throw new DOMException('Quota exceeded', 'QuotaExceededError'); }
}).ok, false, 'Quota-style storage failures are reported instead of throwing.');
assert.equal(safeStorage.get('read-test', {
    getItem() { throw new DOMException('Blocked', 'SecurityError'); }
}).ok, false, 'Private-mode or security failures are reported safely.');
const corruptMainRead = safeStorage.parseJson('{broken-main');
const corruptMainBackup = safeStorage.backupCorrupted('formFlowGymBuddy_v1', corruptMainRead.rawValue, safeStorageBehavior);
assert.equal(corruptMainBackup.ok, true);
assert.equal(safeStorageBehaviorMap.get('formFlowGymBuddy_v1_corruptedBackup'), '{broken-main',
    'Corrupted main storage preserves the original raw value.');
const importData = {
    schemaVersion: 4,
    logs: [{ id: 1, name: 'Imported workout', duration: 20, date: '2026-12-01', location: 'home' }],
    trainingPlan: { version: 2, weekStarts: [], sessions: [] },
    activeWorkoutSession: null
};
const importedDraft = { ...completionDraft, sessionId: 'imported-draft-session' };
const importBackup = buildCompleteDataExport(importData, '2026-12-09T12:00:00.000Z', importedDraft);
const importValidation = validateImportedGymBuddyBackup(importBackup);
assert.equal(importValidation.ok, true);
assert.equal(importValidation.preview.workoutLogCount, 1);
assert.equal(importValidation.preview.draftCount, 1);
assert.equal(validateImportedGymBuddyBackup({ format: 'not-gym-buddy', data: {} }).ok, false,
    'Invalid backup envelopes are rejected before any storage change.');
assert.equal(validateImportedGymBuddyBackup({
    format: 'gym-buddy-complete-backup',
    data: { schemaVersion: MAIN_SCHEMA_VERSION, logs: 'not-a-list' }
}).ok, false, 'Invalid workout history is rejected before import.');
const importStorageMap = new Map([
    ['formFlowGymBuddy_v1', JSON.stringify({ schemaVersion: 4, logs: [{ id: 99, name: 'Existing', duration: 10, date: '2026-12-01' }] })]
]);
const importStorage = {
    getItem(key) { return importStorageMap.has(key) ? importStorageMap.get(key) : null; },
    setItem(key, value) { importStorageMap.set(key, String(value)); },
    removeItem(key) { importStorageMap.delete(key); }
};
const originalImportRaw = importStorageMap.get('formFlowGymBuddy_v1');
const importResult = applyImportedGymBuddyBackup(importBackup, importStorage);
assert.equal(importResult.success, true);
assert.equal(JSON.parse(importStorageMap.get('formFlowGymBuddy_v1')).logs[0].name, 'Imported workout');
assert.equal(JSON.parse(importStorageMap.get('formFlowGymBuddy_v1')).schemaVersion, 4);
assert.equal([...importStorageMap.keys()].some((key) => key.startsWith('formFlowGymBuddy_v1_importBackup_')), true,
    'A successful import backs up the current main data.');
assert.equal(readCompletionFormDraft(importStorage).draft.sessionId, 'imported-draft-session');
const failedImportStorageMap = new Map([['formFlowGymBuddy_v1', originalImportRaw]]);
const failedImportStorage = {
    getItem(key) { return failedImportStorageMap.has(key) ? failedImportStorageMap.get(key) : null; },
    setItem(key, value) {
        if (key === 'formFlowGymBuddy_completionDraft_v1') throw new Error('Draft write failed');
        failedImportStorageMap.set(key, String(value));
    },
    removeItem(key) { failedImportStorageMap.delete(key); }
};
const failedImportResult = applyImportedGymBuddyBackup(importBackup, failedImportStorage);
assert.equal(failedImportResult.success, false);
assert.equal(failedImportStorageMap.get('formFlowGymBuddy_v1'), originalImportRaw,
    'A failed import restores the original main value without partial replacement.');
assert.match(scriptSource, /window\.addEventListener\("storage", \(event\)[\s\S]*?storageConflictBanner"\)\.hidden = false/,
    'Another tab changing the main or draft key shows the conflict banner.');
for (const malformedValue of [
    '{invalid json',
    JSON.stringify({ ...completionDraft, version: 0 }),
    JSON.stringify({ ...completionDraft, values: { ...completionDraft.values, exercises: [{}] } }),
    JSON.stringify({ ...completionDraft, values: { ...completionDraft.values, date: '2026-02-30' } })
]) {
    completionDraftStorageData.set(completionDraftStorageKey, malformedValue);
    const malformedDraftResult = readCompletionFormDraft(completionDraftStorage);
    assert.equal(malformedDraftResult.draft, null);
    assert.equal(malformedDraftResult.discarded, true);
    assert.equal(completionDraftStorageData.has(completionDraftStorageKey), false,
        'Malformed or outdated draft data is discarded without affecting workout logs.');
}
assert.match(scriptSource, /duration: \$\("#logDuration"\)\.value/,
    'The duration field value is the one submitted to workout history.');
assert.match(scriptSource, /startSelectedWorkoutTimer\(workout, selectedWorkoutPlanLevel, selectedScheduledSessionId\)/,
    'The guided workout launch must retain the selected scheduled-session ID.');
assert.match(scriptSource, /b\.dataset\.scheduledSessionId/,
    'Workout selection must accept a scheduled-session ID from the selected schedule entry.');

assert.ok(/const STORE_KEY = "formFlowGymBuddy_v1"/.test(fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8')),
    'The existing LocalStorage key must remain unchanged.');
const legacyPreferences = { trainingDays: [2, 6], goal: 'cardio', unrelatedSavedValue: 'keep-me' };
const normalizedLegacyPlan = normalizeTrainingPlan(legacyPreferences.trainingPlan);
assert.deepEqual(legacyPreferences.trainingDays, [2, 6]);
assert.equal(legacyPreferences.unrelatedSavedValue, 'keep-me');
assert.deepEqual(normalizedLegacyPlan.sessions, []);
const legacyStoredData = {
    goal: 'cardio',
    planFocus: 'mobility',
    planLevel: 'professional',
    trainingLevel: 'beginner',
    mode: 'gym',
    trainingDays: [2, 6],
    unrelatedSavedValue: 'keep-me',
    logs: []
};
const localStorageKeysRead = [];
const localStorageWrites = [];
const storageCompatibilityContext = vm.createContext({
    module: { exports: {} },
    localStorage: {
        getItem(key) {
            localStorageKeysRead.push(key);
            return JSON.stringify(legacyStoredData);
        },
        setItem(key, value) {
            localStorageWrites.push({ key, value });
        }
    }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8'), storageCompatibilityContext);
const loadedLegacyData = vm.runInContext('appData', storageCompatibilityContext);
assert.deepEqual(localStorageKeysRead, ['formFlowGymBuddy_v1']);
assert.equal(loadedLegacyData.equipmentInventory, null,
    'Legacy records without inventory remain unrecorded.');
assert.equal(loadedLegacyData.goal, 'cardio');
assert.equal(loadedLegacyData.planFocus, 'mobility');
assert.equal(loadedLegacyData.planLevel, 'professional');
assert.equal(loadedLegacyData.trainingLevel, 'professional');
assert.equal(loadedLegacyData.mode, 'gym');
assert.deepEqual(Array.from(loadedLegacyData.trainingDays), [2, 6]);
assert.equal(loadedLegacyData.unrelatedSavedValue, 'keep-me');
assert.deepEqual(Array.from(loadedLegacyData.trainingPlan.sessions), []);
assert.deepEqual(Array.from(loadedLegacyData.archivedActivity), [],
    'Legacy saved data without an activity archive loads with an empty archive.');
assert.equal(loadedLegacyData.activeWorkoutSession, null,
    'Legacy saved data without an active workout remains compatible.');
assert.equal(loadedLegacyData.schemaVersion, 4,
    'Legacy app data is upgraded to the main schema version on load.');
assert.deepEqual(localStorageWrites.map((entry) => entry.key),
    ['formFlowGymBuddy_v1_preMigrationBackup', 'formFlowGymBuddy_v1'],
    'Legacy app data is backed up before migration and the migrated value is persisted.');
assert.deepEqual(JSON.parse(localStorageWrites[0].value), legacyStoredData,
    'The migration backup preserves the original unversioned data.');
const unversionedMigration = migrateAppData({
    goal: 'strength',
    mode: 'gym',
    planLevel: 'intermediate',
    trainingDays: [1, 3, 5],
    logs: [{ id: 1, name: 'Legacy strength', duration: 20, date: '2026-12-01', location: 'gym' }],
    activeWorkoutSession: null,
    trainingPlan: null
});
assert.equal(unversionedMigration.schemaVersion, 4,
    'Unversioned app data advances through the numbered migration steps.');
assert.equal(unversionedMigration.canonicalPreferences.level, 'intermediate');
assert.equal(unversionedMigration.canonicalPreferences.location, 'gym');
assert.equal(unversionedMigration.logs.length, 1);
assert.equal(unversionedMigration.trainingPlan.version, 2);
const persistedActiveWorkoutSession = {
    sessionId: 'active-session-refresh',
    workoutId: 'home-cardio',
    plannedDuration: 20,
    planLevel: 'beginner',
    scheduledSessionId: null,
    stepIndex: 1,
    elapsedMs: 12500,
    startedAt: 50000,
    timer: {
        purpose: 'guided-step',
        totalMs: 300000,
        remainingMs: 300000,
        deadlineAt: 350000,
        running: true,
        restResumeMs: null
    },
    status: 'running'
};
const activeWorkoutStorageContext = vm.createContext({
    module: { exports: {} },
    localStorage: {
        getItem(key) {
            assert.equal(key, 'formFlowGymBuddy_v1');
            return JSON.stringify({ schemaVersion: 4, activeWorkoutSession: persistedActiveWorkoutSession });
        },
        setItem() {
            throw new Error('Restoring an active workout must not write to LocalStorage.');
        }
    }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8'), activeWorkoutStorageContext);
const restoredActiveWorkoutData = vm.runInContext('appData', activeWorkoutStorageContext);
assert.equal(restoredActiveWorkoutData.activeWorkoutSession.sessionId, 'active-session-refresh');
assert.equal(restoredActiveWorkoutData.activeWorkoutSession.stepIndex, 1);
assert.equal(restoredActiveWorkoutData.activeWorkoutSession.elapsedMs, 12500);
assert.equal(restoredActiveWorkoutData.activeWorkoutSession.startedAt, 50000);
assert.equal(restoredActiveWorkoutData.activeWorkoutSession.status, 'running',
    'A running workout session is restored from the existing LocalStorage record.');
assert.equal(restoredActiveWorkoutData.activeWorkoutSession.timer.deadlineAt, 350000,
    'The running step timer deadline is preserved in the same LocalStorage session.');
const inventoryStorageContext = vm.createContext({
    module: { exports: {} },
    localStorage: {
        getItem(key) {
            assert.equal(key, 'formFlowGymBuddy_v1');
            return JSON.stringify({ ...serializedInventoryState, schemaVersion: 4 });
        },
        setItem() {
            throw new Error('Loading inventory preferences must not write to LocalStorage.');
        }
    }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8'), inventoryStorageContext);
const loadedInventoryData = vm.runInContext('appData', inventoryStorageContext);
assert.deepEqual(Array.from(loadedInventoryData.equipmentInventory),
    ['dumbbells', 'resistance bands', 'jump rope'],
'Saved equipment inventory reloads from the existing LocalStorage record.');
assert.deepEqual(Array.from(loadedInventoryData.canonicalPreferences.equipmentInventory),
    ['dumbbells', 'resistance bands', 'jump rope'],
'Reloaded canonical preferences retain the selected equipment.');
assert.deepEqual(Array.from(loadedInventoryData.trainingDays), [1, 4, 6],
'Preferred training days persist with the equipment inventory.');
assert.equal(loadedInventoryData.unrelatedSavedValue, 'keep-me',
    'Reloading inventory preferences preserves unrelated user data.');
const emptyInventoryState = updateCanonicalPreferences({
    equipment: 'any',
    equipmentInventory: null,
    unrelatedSavedValue: 'keep-empty'
}, { equipmentInventory: [] });
const emptyInventoryStorageContext = vm.createContext({
    module: { exports: {} },
    localStorage: {
        getItem() {
            return JSON.stringify({ ...emptyInventoryState, schemaVersion: 4 });
        },
        setItem() {
            throw new Error('Loading an empty equipment inventory must not write to LocalStorage.');
        }
    }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8'), emptyInventoryStorageContext);
const loadedEmptyInventoryData = vm.runInContext('appData', emptyInventoryStorageContext);
assert.deepEqual(Array.from(loadedEmptyInventoryData.equipmentInventory), [],
    'An explicitly empty inventory remains empty after reload.');
assert.equal(loadedEmptyInventoryData.equipment, 'none',
    'An explicitly empty inventory reloads with the compatible legacy no-equipment value.');
assert.equal(loadedEmptyInventoryData.unrelatedSavedValue, 'keep-empty',
    'Reloading an empty inventory preserves unrelated user data.');

const plannedStatsSession = (id, date, status, type = 'workout') => ({
    id,
    date,
    type,
    status,
    workoutId: type === 'workout' ? 'home-cardio' : null,
    completedLogId: null,
    rescheduledFrom: null,
    createdAt: `${date}T12:00:00.000Z`
});
const consecutivePlannedStatsPlan = normalizeTrainingPlan({
    sessions: [
        plannedStatsSession('stats-mon', '2026-10-26', 'completed'),
        plannedStatsSession('stats-tue', '2026-10-27', 'completed'),
        plannedStatsSession('stats-wed-rest', '2026-10-28', 'scheduled', 'rest')
    ]
});
const beginnerPlanStats = calculateLevelPlanStats([
    { date: '2026-10-26', planLevel: 'beginner', duration: 20 },
    { date: '2026-10-27', planLevel: 'beginner', duration: 20 },
    { date: '2026-10-27', planLevel: 'professional', duration: 20 }
], 'beginner', new Date(2026, 9, 28, 12), consecutivePlannedStatsPlan);
assert.deepEqual(beginnerPlanStats, { points: 10, sessions: 2, streak: 2 });
assert.deepEqual(calculateLevelPlanStats([
    { date: '2026-10-26', planLevel: 'beginner', duration: 20 },
    { date: '2026-10-27', planLevel: 'professional', duration: 20 }
], 'beginner', new Date(2026, 9, 28, 12), normalizeTrainingPlan({
    sessions: [
        plannedStatsSession('stats-monday-completed', '2026-10-26', 'completed'),
        plannedStatsSession('stats-tuesday-missed', '2026-10-27', 'missed'),
        plannedStatsSession('stats-wednesday-rest', '2026-10-28', 'scheduled', 'rest')
    ]
})), { points: 5, sessions: 1, streak: 0 });
const restBetweenPlannedWorkouts = normalizeTrainingPlan({
    sessions: [
        plannedStatsSession('rest-streak-mon', '2026-10-26', 'completed'),
        plannedStatsSession('rest-streak-tue', '2026-10-27', 'scheduled', 'rest'),
        plannedStatsSession('rest-streak-wed', '2026-10-28', 'completed')
    ]
});
assert.equal(calculateLevelPlanStats([
    { date: '2026-10-26', planLevel: 'beginner', duration: 20 },
    { date: '2026-10-28', planLevel: 'beginner', duration: 20 }
], 'beginner', new Date(2026, 9, 28, 12), restBetweenPlannedWorkouts).streak, 2,
'A canonical scheduled rest day preserves the planned-day streak without earning a point.');
assert.deepEqual(calculateLevelPlanStats(
    [],
    'beginner',
    new Date(2026, 9, 28, 12),
    normalizeTrainingPlan({
        sessions: [plannedStatsSession('only-rest', '2026-10-28', 'scheduled', 'rest')]
    })
), { points: 0, sessions: 0, streak: 0 },
'Rest days alone never award completion points or planned streak credit.');
assert.deepEqual(calculateLevelPlanStats([
    { date: '2026-10-26', planLevel: 'beginner', duration: 20 },
    { date: '2026-10-26', planLevel: 'beginner', duration: 15 },
    { date: '2026-10-27', planLevel: 'beginner', duration: 20 }
], 'beginner', new Date(2026, 9, 28, 12), consecutivePlannedStatsPlan),
{ points: 10, sessions: 2, streak: 2 },
'Multiple workouts on one scheduled date contribute one point-day and one streak day.');
const refreshPlannedStats = JSON.parse(JSON.stringify(consecutivePlannedStatsPlan));
assert.deepEqual(
    calculateLevelPlanStats([
        { date: '2026-10-26', planLevel: 'beginner', duration: 20 },
        { date: '2026-10-27', planLevel: 'beginner', duration: 20 }
    ], 'beginner', new Date(2026, 9, 28, 12), refreshPlannedStats),
    beginnerPlanStats,
    'Reloading the same schedule and logs does not change the planned-day streak.'
);
assert.equal(getLevelPlanMeta('professional').heading, 'Your professional plan.');
assert.equal(getLevelPlanMeta('professional').startButton, 'Start my professional plan');
assert.ok(getWorkoutPoolForLevel('professional', 'gym').length >= 1);
assert.ok(getWorkoutPoolForLevel('professional', 'gym').some(workout => workout.level.toLowerCase().includes('professional')));
assert.equal(getWorkoutStepDurationSeconds('March in place — 2 min'), 120);
assert.equal(getWorkoutStepDurationSeconds('Repeat 6 times: 1 min brisk, then 1 min easy'), 720);
assert.equal(getWorkoutStepDurationSeconds('Chair squats — 2 sets of 8'), 180);
const professionalBaseWorkout = workouts.find(workout => workout.id === 'home-professional-balanced');
const professional90MinuteWorkout = createWorkoutDurationVariant(professionalBaseWorkout, 90);
assert.equal(professional90MinuteWorkout.duration, 90);
assert.ok(professionalBaseWorkout.moves.every(move => professional90MinuteWorkout.moves.includes(move)),
    'Longer duration variants retain the original movement instructions.');
assert.ok(professional90MinuteWorkout.moves.some(move => /Extended warm-up — 5 min/.test(move))
    && professional90MinuteWorkout.moves.some(move => /Additional balanced block — 15 min/.test(move))
    && professional90MinuteWorkout.moves.some(move => /Extended cool-down — 5 min/.test(move)),
    'A longer professional session adds timed warm-up, controlled work, and cool-down blocks.');
assert.equal(professional90MinuteWorkout.exerciseEquipment.length, professional90MinuteWorkout.moves.length,
    'Extended guided steps retain matching equipment metadata.');
assert.deepEqual(professional90MinuteWorkout.equipmentRequirements, professionalBaseWorkout.equipmentRequirements,
    'Extending a session keeps the original equipment requirements.');
const beginner10MinuteWorkout = createWorkoutDurationVariant(
    workouts.find(workout => workout.id === 'home-cardio'), 10
);
assert.equal(beginner10MinuteWorkout.duration, 10);
assert.equal(beginner10MinuteWorkout.moves.length, 3,
    'A short beginner choice keeps a warm-up, main movement, and cool-down.');
assert.equal(beginner10MinuteWorkout.exerciseEquipment.length, beginner10MinuteWorkout.moves.length);
for (const workout of [...workouts, professional90MinuteWorkout, beginner10MinuteWorkout]) {
    const stepDurations = getGuidedWorkoutStepDurations(workout);
    assert.equal(stepDurations.length, workout.moves.length,
        `${workout.id} has one guided duration for every exercise step.`);
    assert.ok(stepDurations.every(seconds => Number.isInteger(seconds) && seconds > 0),
        `${workout.id} has positive, whole-second guided exercise durations.`);
    assert.equal(stepDurations.reduce((total, seconds) => total + seconds, 0), workout.duration * 60,
        `${workout.id} guided exercise durations total the selected workout duration.`);
}
const extendedDumbbellWorkout = createWorkoutDurationVariant(
    workouts.find(workout => workout.id === 'home-dumbbell-circuit'), 90
);
assert.equal(evaluateWorkoutEquipmentCompatibility(extendedDumbbellWorkout, ['dumbbells']).compatible, true);
assert.equal(evaluateWorkoutEquipmentCompatibility(extendedDumbbellWorkout, []).compatible, false,
    'Longer equipment-based sessions continue to require the selected equipment.');
assert.equal(getWorkoutDurationMinutes(0), 1);
assert.equal(getWorkoutDurationMinutes(29), 1);
assert.equal(getWorkoutDurationMinutes(30), 1);
assert.equal(getWorkoutDurationMinutes(90), 2);
assert.equal(getWorkoutDurationMinutes(Number.NaN), 1);
assert.equal(formatWorkoutElapsedTime(0), '0 sec');
assert.equal(formatWorkoutElapsedTime(59), '59 sec');
assert.equal(formatWorkoutElapsedTime(60), '1 min');
assert.equal(formatWorkoutElapsedTime(102), '1 min 42 sec');
assert.equal(formatWorkoutElapsedTime(Number.NaN), '0 sec');
assert.equal(formatActiveWorkoutDurationClock({ elapsedMs: 0, status: 'paused' }), '00:00');
assert.equal(formatActiveWorkoutDurationClock({ elapsedMs: 754000, status: 'paused' }), '12:34',
    'The live workout indicator uses a fixed-width minutes:seconds display.');
assert.equal(formatActiveWorkoutDurationClock({ elapsedMs: 6000000, status: 'paused' }), '100:00',
    'The live duration display supports workouts longer than 99 minutes.');
const liveDurationSession = normalizeActiveWorkoutSession({
    sessionId: 'live-duration-session',
    workoutId: 'home-cardio',
    plannedDuration: 20,
    planLevel: 'beginner',
    stepIndex: 0,
    elapsedMs: 740000,
    startedAt: 5000,
    status: 'running'
});
assert.equal(formatActiveWorkoutDurationClock(liveDurationSession, 39000), '12:54',
    'The live workout display adds timestamp-tracked running time to its accumulated session duration.');
const frozenLiveDurationSession = pauseActiveWorkoutSession(liveDurationSession, 39000);
assert.equal(formatActiveWorkoutDurationClock(frozenLiveDurationSession, 99000), '12:54',
    'The live workout display remains frozen while the workout session is paused.');
assert.equal(getTimerRemainingSeconds(5000, 0), 5);
assert.equal(getTimerRemainingSeconds(4999, 1), 5, 'The display rounds partial seconds up while time remains.');
assert.equal(getTimerRemainingSeconds(5000, 5000), 0);
assert.equal(getTimerRemainingMilliseconds(10000, 2500), 7500,
    'Pausing retains the exact sub-second remainder for a later resume.');
const resumedTimerEnd = 5000 + getTimerRemainingMilliseconds(10000, 2500);
assert.equal(getTimerRemainingMilliseconds(resumedTimerEnd, 8500), 4000,
    'Resuming from the exact remainder does not add a rounded second.');
const timerRefreshStorage = JSON.stringify({
    sessionId: 'timer-refresh-session',
    workoutId: 'home-cardio',
    plannedDuration: 20,
    planLevel: 'beginner',
    scheduledSessionId: null,
    stepIndex: 1,
    elapsedMs: 50000,
    startedAt: 1000000,
    status: 'running',
    timer: {
        purpose: 'guided-step',
        totalMs: 300000,
        remainingMs: 300000,
        deadlineAt: 1300000,
        running: true,
        restResumeMs: null
    }
});
const timerRefreshSession = normalizeActiveWorkoutSession(JSON.parse(timerRefreshStorage));
const timerAfterRefresh = getRestoredActiveWorkoutTimer(timerRefreshSession.timer, 1050000);
assert.equal(timerAfterRefresh.remainingMs, 250000,
    'A refresh restores the timer from its saved wall-clock deadline, excluding time already elapsed.');
assert.equal(timerAfterRefresh.running, true,
    'A timer that was running before refresh resumes running afterward.');
assert.equal(formatActiveWorkoutDurationClock(timerRefreshSession, 1050000), '01:40',
    'The total workout display restores elapsed duration from the persisted session timestamp.');
const refreshedTimerDisplaySeconds = Math.ceil(timerAfterRefresh.remainingMs / 1000);
assert.equal(`${String(Math.floor(refreshedTimerDisplaySeconds / 60)).padStart(2, '0')}:${String(refreshedTimerDisplaySeconds % 60).padStart(2, '0')}`,
    '04:10', 'The restored timer display shows the remaining time rather than restarting at five minutes.');
const pausedTimerAfterRefresh = getRestoredActiveWorkoutTimer(normalizeActiveWorkoutTimer({
    purpose: 'guided-step',
    totalMs: 300000,
    remainingMs: 125000,
    deadlineAt: null,
    running: false,
    restResumeMs: null
}), 9000000);
assert.equal(pausedTimerAfterRefresh.remainingMs, 125000,
    'An explicitly paused timer keeps its saved remainder across refresh.');
assert.equal(pausedTimerAfterRefresh.running, false,
    'An explicitly paused timer stays paused after refresh.');
function getTimerFunctionSource(name) {
    const match = scriptSource.match(new RegExp(`function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?\\n  \\}`));
    assert.ok(match, `The ${name} timer transition remains available.`);
    return match[0];
}
function createTimerTransitionHarness(initial = {}) {
    const persistedSnapshots = [];
    const elements = new Map();
    const scope = {
        now: 5000,
        wallNow: 1000000,
        timerRunning: false,
        timerEndTime: null,
        timerRemainingMs: 0,
        timerRemaining: 0,
        timerTotal: 0,
        timerPurpose: 'guided-step',
        timerInterval: null,
        restResumeMilliseconds: null,
        guidedWorkoutActive: true,
        appData: { activeWorkoutSession: { status: 'running' } },
        ...initial
    };
    const context = vm.createContext(scope);
    scope.performance = { now: () => scope.now };
    scope.$ = (selector) => {
        if (!elements.has(selector)) {
            elements.set(selector, {
                innerHTML: '',
                value: '',
                classList: { toggle() {} }
            });
        }
        return elements.get(selector);
    };
    scope.$$ = () => [];
    scope.setCustomTimerVisibility = () => {};
    scope.startTimerInterval = () => {};
    scope.updateTimer = () => {};
    scope.updateWorkoutTimerControl = () => {};
    scope.getTimerRemainingMilliseconds = getTimerRemainingMilliseconds;
    scope.getTimerRemainingSeconds = getTimerRemainingSeconds;
    scope.clearInterval = () => {};
    scope.setInterval = () => 1;
    scope.showToast = () => {};
    scope.persistActiveWorkoutTimerSnapshot = (running = scope.timerRunning, remainingMs = scope.timerRemainingMs) => {
        persistedSnapshots.push(normalizeActiveWorkoutTimer({
            purpose: scope.timerPurpose,
            totalMs: scope.timerTotal * 1000,
            remainingMs,
            deadlineAt: running ? scope.wallNow + remainingMs : null,
            running,
            restResumeMs: scope.restResumeMilliseconds
        }));
        return true;
    };
    for (const name of [
        'stopTimer', 'setTimer', 'toggleTimer', 'beginRestBreak',
        'resumeTimerAfterRestBreak', 'completeTimer'
    ]) {
        scope[name] = vm.runInContext(`(${getTimerFunctionSource(name)})`, context);
    }
    return { scope, persistedSnapshots };
}
const restStartHarness = createTimerTransitionHarness({
    now: 5000,
    timerRunning: true,
    timerEndTime: 15000,
    timerRemainingMs: 10000,
    timerRemaining: 10,
    timerTotal: 15
});
restStartHarness.scope.beginRestBreak(30);
const persistedRestTimer = restStartHarness.persistedSnapshots.at(-1);
assert.equal(persistedRestTimer.purpose, 'rest');
assert.equal(persistedRestTimer.remainingMs, 30000);
assert.equal(persistedRestTimer.restResumeMs, 10000,
    'Starting rest immediately persists both the running rest countdown and exercise remainder.');
assert.equal(persistedRestTimer.running, true,
    'Starting a rest break starts its countdown immediately.');
const restoredRestTimer = getRestoredActiveWorkoutTimer(
    persistedRestTimer,
    restStartHarness.scope.wallNow + 5000
);
assert.equal(restoredRestTimer.purpose, 'rest');
assert.equal(restoredRestTimer.remainingMs, 25000,
    'Refreshing during rest restores the remaining countdown from its persisted deadline.');
assert.equal(restoredRestTimer.restResumeMs, 10000);
assert.equal(restoredRestTimer.running, true);
const pausedRestHarness = createTimerTransitionHarness({
    timerPurpose: 'guided-step',
    timerRemainingMs: 12000,
    timerTotal: 20,
    appData: { activeWorkoutSession: { status: 'paused' } }
});
pausedRestHarness.scope.beginRestBreak(30);
assert.equal(pausedRestHarness.scope.timerRunning, false,
    'Starting a rest while the workout is explicitly paused keeps the timer paused.');
assert.equal(pausedRestHarness.persistedSnapshots.at(-1).purpose, 'rest');
assert.equal(pausedRestHarness.persistedSnapshots.at(-1).running, false);
const restCompletionHarness = createTimerTransitionHarness({
    now: 9000,
    timerRunning: true,
    timerEndTime: 9000,
    timerRemainingMs: 0,
    timerRemaining: 0,
    timerPurpose: 'rest',
    timerTotal: 30,
    restResumeMilliseconds: 12000
});
restCompletionHarness.scope.completeTimer();
assert.equal(restCompletionHarness.scope.timerPurpose, 'guided-step');
assert.equal(restCompletionHarness.scope.timerRunning, true,
    'Completing rest automatically starts the next exercise countdown.');
assert.equal(restCompletionHarness.scope.timerRemainingMs, 12000);
assert.equal(restCompletionHarness.scope.restResumeMilliseconds, null);
assert.deepEqual(restCompletionHarness.persistedSnapshots.map(({ purpose, running }) => ({ purpose, running })),
    [{ purpose: 'guided-step', running: true }],
    'Rest completion persists the running exercise timer instead of persisting an expired rest timer.');
const refreshedExerciseTimer = getRestoredActiveWorkoutTimer(
    restCompletionHarness.persistedSnapshots.at(-1),
    restCompletionHarness.scope.wallNow + 1000
);
assert.equal(refreshedExerciseTimer.purpose, 'guided-step');
assert.equal(refreshedExerciseTimer.remainingMs, 11000);
assert.equal(refreshedExerciseTimer.running, true,
    'Refreshing immediately after rest completion restores the running exercise countdown.');
const expiredRestTimer = getRestoredActiveWorkoutTimer(normalizeActiveWorkoutTimer({
    purpose: 'rest',
    totalMs: 30000,
    remainingMs: 30000,
    deadlineAt: 999000,
    running: true,
    restResumeMs: 12000
}), 1000000);
assert.equal(expiredRestTimer.remainingMs, 0);
assert.equal(expiredRestTimer.running, false,
    'An expired rest is not incorrectly restored as a running countdown.');
const expiredRestHarness = createTimerTransitionHarness({
    timerPurpose: 'rest',
    timerTotal: 30,
    timerRemainingMs: 0,
    timerRemaining: 0,
    restResumeMilliseconds: expiredRestTimer.restResumeMs
});
assert.equal(expiredRestHarness.scope.resumeTimerAfterRestBreak(), true);
assert.equal(expiredRestHarness.scope.timerPurpose, 'guided-step');
assert.equal(expiredRestHarness.scope.timerRunning, true,
    'Restoration of an expired rest immediately resumes the exercise timer.');
assert.equal(expiredRestHarness.persistedSnapshots.at(-1).purpose, 'guided-step');
assert.equal(expiredRestHarness.persistedSnapshots.at(-1).running, true);
const skipRestHarness = createTimerTransitionHarness({
    now: 5000,
    timerRunning: true,
    timerEndTime: 25000,
    timerRemainingMs: 20000,
    timerRemaining: 20,
    timerPurpose: 'rest',
    timerTotal: 30,
    restResumeMilliseconds: 45000,
    selectedWorkout: { moves: ['First movement', 'Next movement'] },
    guidedWorkoutStepIndex: 0,
    appData: { activeWorkoutSession: { status: 'running', stepIndex: 0 } }
});
skipRestHarness.scope.persistActiveWorkoutSession = (session) => {
    skipRestHarness.scope.appData.activeWorkoutSession = session;
    return true;
};
skipRestHarness.scope.renderGuidedWorkoutStep = () => {
    skipRestHarness.scope.stopTimer();
    skipRestHarness.scope.timerPurpose = 'guided-step';
    skipRestHarness.scope.restResumeMilliseconds = null;
    skipRestHarness.scope.timerTotal = 45;
    skipRestHarness.scope.timerRemaining = 45;
    skipRestHarness.scope.timerRemainingMs = 45000;
};
skipRestHarness.scope.moveGuidedWorkoutStep = vm.runInContext(
    `(${getTimerFunctionSource('moveGuidedWorkoutStep')})`,
    skipRestHarness.scope
);
skipRestHarness.scope.moveGuidedWorkoutStep(1);
assert.equal(skipRestHarness.scope.guidedWorkoutStepIndex, 1);
assert.equal(skipRestHarness.scope.timerPurpose, 'guided-step');
assert.equal(skipRestHarness.scope.timerRunning, true);
assert.equal(skipRestHarness.scope.restResumeMilliseconds, null,
    'Moving to the next step during rest skips the rest and clears its saved return state.');
assert.equal(skipRestHarness.persistedSnapshots.at(-1).purpose, 'guided-step');
assert.equal(skipRestHarness.persistedSnapshots.at(-1).running, true);
const timestampWorkoutSession = normalizeActiveWorkoutSession({
    sessionId: 'timestamp-session',
    workoutId: 'home-cardio',
    plannedDuration: 20,
    planLevel: 'beginner',
    scheduledSessionId: null,
    stepIndex: 1,
    elapsedMs: 250,
    startedAt: 1000,
    status: 'running'
});
const explicitlyConfirmedExercise = {
    stepIndex: 1,
    name: 'Goblet squat',
    sets: '3',
    reps: '8',
    weight: '12.5',
    weightUnit: 'kg',
    notes: 'Controlled reps'
};
const savedExerciseResults = upsertActiveWorkoutExerciseResult([], explicitlyConfirmedExercise);
assert.deepEqual(savedExerciseResults, [{
    id: 'guided-step-1',
    stepIndex: 1,
    name: 'Goblet squat',
    sets: 3,
    reps: 8,
    weight: 12.5,
    weightUnit: 'kg',
    notes: 'Controlled reps'
}], 'Only an explicitly submitted exercise result is recorded, with actual entered details.');
assert.deepEqual(normalizeActiveWorkoutExerciseResults([
    explicitlyConfirmedExercise,
    { stepIndex: 2, name: 'Unconfirmed instruction', sets: '', reps: '' },
    { stepIndex: 1, name: 'Updated squat', sets: 4, reps: 6 },
    { stepIndex: 3, name: '', sets: 2, reps: 8 }
]), [{
    id: 'guided-step-1',
    stepIndex: 1,
    name: 'Updated squat',
    sets: 4,
    reps: 6
}], 'Invalid or incomplete entries are excluded and duplicate guided-step results resolve to the latest correction.');
const updatedExerciseResults = upsertActiveWorkoutExerciseResult(savedExerciseResults, {
    ...explicitlyConfirmedExercise,
    name: 'Goblet squat corrected',
    sets: 4
});
assert.equal(updatedExerciseResults.length, 1, 'Updating a result does not create a duplicate record for its guided step.');
assert.equal(updatedExerciseResults[0].name, 'Goblet squat corrected');
assert.equal(updatedExerciseResults[0].sets, 4);
assert.deepEqual(upsertActiveWorkoutExerciseResult([], {
    stepIndex: 0, name: 'Bodyweight squat', sets: '2', reps: '10', weight: '', weightUnit: 'kg', notes: ''
}), [{
    id: 'guided-step-0', stepIndex: 0, name: 'Bodyweight squat', sets: 2, reps: 10
}], 'Weight and notes may be left blank for an explicitly confirmed exercise.');
const sessionWithExerciseResults = normalizeActiveWorkoutSession({
    sessionId: 'session-with-exercise-results',
    workoutId: 'home-cardio',
    plannedDuration: 20,
    stepIndex: 1,
    elapsedMs: 250,
    startedAt: 1000,
    status: 'running',
    completionStatus: 'partial',
    completedExercises: savedExerciseResults
});
const restoredSessionWithExerciseResults = normalizeActiveWorkoutSession(
    JSON.parse(JSON.stringify(sessionWithExerciseResults))
);
assert.deepEqual(restoredSessionWithExerciseResults.completedExercises, savedExerciseResults,
    'Explicit exercise results survive session serialization and refresh normalization.');
assert.equal(restoredSessionWithExerciseResults.completionStatus, 'partial',
    'Exercise result normalization preserves the Phase 2.1 completion classification.');
const fullSessionWithExerciseResults = completeActiveWorkoutSession({
    ...sessionWithExerciseResults,
    completionStatus: undefined
}, 15000, 'full');
assert.equal(fullSessionWithExerciseResults.completionStatus, 'full',
    'Full completion classification coexists with confirmed exercise results.');
assert.deepEqual(fullSessionWithExerciseResults.completedExercises, savedExerciseResults,
    'Completing a full workout retains its explicitly recorded exercises.');
assert.equal(Object.prototype.hasOwnProperty.call(normalizeActiveWorkoutSession({
    ...timestampWorkoutSession
}), 'completedExercises'), false, 'Legacy active sessions without exercise results remain unchanged.');
const completionFormExercises = normalizeWorkoutExercises(restoredSessionWithExerciseResults.completedExercises);
assert.deepEqual(completionFormExercises, [{
    id: 'guided-step-1',
    name: 'Goblet squat',
    sets: 3,
    reps: 8,
    weight: 12.5,
    weightUnit: 'kg',
    notes: 'Controlled reps'
}], 'Confirmed session results transfer into the existing editable logs.exercises shape.');
assert.equal(getActiveWorkoutElapsedMilliseconds(timestampWorkoutSession, 3500), 2750,
    'Timestamp tracking includes time across rest breaks and exercise transitions.');
const pausedWorkoutSession = pauseActiveWorkoutSession(timestampWorkoutSession, 3500);
assert.equal(pausedWorkoutSession.status, 'paused');
assert.equal(getActiveWorkoutElapsedMilliseconds(pausedWorkoutSession, 100000), 2750,
    'Explicitly paused time is excluded from active workout duration.');
const resumedWorkoutSession = resumeActiveWorkoutSession(pausedWorkoutSession, 10000);
assert.equal(getActiveWorkoutElapsedMilliseconds(resumedWorkoutSession, 12500), 5250,
    'Resuming continues from saved active milliseconds using a new timestamp.');
const restInclusiveSession = normalizeActiveWorkoutSession({
    ...timestampWorkoutSession,
    elapsedMs: 0,
    startedAt: 1000
});
assert.equal(getActiveWorkoutElapsedMilliseconds(restInclusiveSession, 31000), 30000,
    'Workout timestamps include an active rest break.');
const sessionPausedAfterRest = pauseActiveWorkoutSession(restInclusiveSession, 31000);
assert.equal(getActiveWorkoutElapsedMilliseconds(sessionPausedAfterRest, 90000), 30000,
    'Explicitly paused time after a rest break is excluded from workout duration.');
const sessionResumedAfterRest = resumeActiveWorkoutSession(sessionPausedAfterRest, 90000);
assert.equal(getActiveWorkoutElapsedMilliseconds(sessionResumedAfterRest, 105000), 45000,
    'Workout duration resumes after the explicit pause without counting the paused interval.');
const completedWorkoutSession = completeActiveWorkoutSession(resumedWorkoutSession, 15000);
assert.equal(completedWorkoutSession.status, 'completed');
assert.equal(completedWorkoutSession.elapsedMs, 7750);
assert.equal(completedWorkoutSession.startedAt, null);
const fullCompletedWorkoutSession = completeActiveWorkoutSession(timestampWorkoutSession, 15000, 'full');
assert.equal(fullCompletedWorkoutSession.completionStatus, 'full',
    'Final-step completion retains the explicit full classification.');
const partialCompletedWorkoutSession = completeActiveWorkoutSession(timestampWorkoutSession, 15000, 'partial');
assert.equal(partialCompletedWorkoutSession.completionStatus, 'partial',
    'Early completion retains the explicit partial classification.');
assert.equal(getWorkoutCompletionStatusLabel('full'), 'Full Workout',
    'The completion summary labels a full workout accurately.');
assert.equal(getWorkoutCompletionStatusLabel('partial'), 'Partial Workout',
    'The completion summary labels a partial workout accurately.');
assert.equal(getWorkoutCompletionStatusLabel(undefined), 'Completion status unavailable',
    'Legacy sessions without a completion classification use a neutral label.');
assert.equal(getWorkoutCompletionStatusLabel(null), 'Completion status unavailable',
    'Missing completion classifications never infer a full or partial workout.');
assert.equal(normalizeActiveWorkoutSession(JSON.parse(JSON.stringify(partialCompletedWorkoutSession))).completionStatus,
    'partial', 'A partial classification survives active-session serialization and normalization.');
assert.equal(Object.prototype.hasOwnProperty.call(normalizeActiveWorkoutSession(
    JSON.parse(JSON.stringify(timestampWorkoutSession))
), 'completionStatus'), false, 'Legacy active sessions remain valid and unclassified.');
assert.equal(normalizeActiveWorkoutSession({ ...timestampWorkoutSession, startedAt: null }), null,
    'Malformed running sessions are not restored.');
const sessionBeforeCompletionRefresh = normalizeActiveWorkoutSession({
    sessionId: 'completion-refresh-session',
    workoutId: 'home-cardio',
    plannedDuration: 20,
    planLevel: 'beginner',
    scheduledSessionId: null,
    stepIndex: 1,
    elapsedMs: 12000,
    startedAt: 100000,
    status: 'running'
});
const refreshedSessionBeforeCompletion = normalizeActiveWorkoutSession(
    JSON.parse(JSON.stringify(sessionBeforeCompletionRefresh))
);
const persistedCompletedWorkoutSession = normalizeActiveWorkoutSession(JSON.parse(JSON.stringify(
    completeActiveWorkoutSession(refreshedSessionBeforeCompletion, 179000, 'partial')
)));
assert.equal(persistedCompletedWorkoutSession.elapsedMs, 91000,
    'The completed session retains active elapsed milliseconds after a refresh before completion.');
assert.equal(persistedCompletedWorkoutSession.completionStatus, 'partial',
    'Refresh restoration retains the session completion classification.');
assert.equal(getActiveWorkoutDurationMinutes(persistedCompletedWorkoutSession), 2,
    'The persisted completed session rounds 91 seconds to two whole minutes.');
assert.equal(getWorkoutCompletionDurationMinutes(persistedCompletedWorkoutSession, 20), 2,
    'The completion form defaults to the duration calculated from the persisted session.');
assert.equal(getWorkoutCompletionDurationMinutes(persistedCompletedWorkoutSession, 7, true), 7,
    'Reopening the same completion form preserves a valid user-edited duration.');
assert.equal(getWorkoutCompletionDurationMinutes(persistedCompletedWorkoutSession, '', true), 2,
    'An empty completion field is replaced with the calculated duration, not a default.');
assert.equal(getActiveWorkoutDurationMinutes({
    ...persistedCompletedWorkoutSession,
    elapsedMs: 89999
}), 1, 'Elapsed time below 90 seconds rounds to one whole minute.');
assert.equal(getActiveWorkoutDurationMinutes({
    ...persistedCompletedWorkoutSession,
    elapsedMs: 90000
}), 2, 'A 90-second session rounds to two whole minutes.');
assert.equal(getActiveWorkoutDurationMinutes({
    ...persistedCompletedWorkoutSession,
    elapsedMs: 30000
}), 1, 'The minimum duration is one minute.');
const statsWorkoutSession = { ...timestampWorkoutSession, elapsedMs: 0, startedAt: 1000 };
const timestampWorkoutDuration = getActiveWorkoutDurationMinutes(statsWorkoutSession, 1801000);
const timestampWorkoutState = { logs: [], trainingPlan: { version: 2, weekStarts: [], sessions: [] } };
const timestampWorkoutCommit = commitWorkoutLogToState(timestampWorkoutState, {
    name: 'Timestamp workout',
    location: 'home',
    duration: timestampWorkoutDuration,
    feeling: 'Good',
    date: '2026-10-28',
    workoutId: 'home-cardio',
    scheduledSessionId: null,
    sessionId: 'timestamp-session-saved'
}, { persist: () => true });
assert.equal(timestampWorkoutCommit.success, true);
assert.equal(getStats(timestampWorkoutState.logs, new Date(2026, 9, 29)).weekMinutes, 30,
    'The saved timestamp-derived duration contributes to weekly statistics.');
const completionDuration = getWorkoutCompletionDurationMinutes(persistedCompletedWorkoutSession, 20);
const completedDurationState = { logs: [], trainingPlan: { version: 2, weekStarts: [], sessions: [] } };
const completedDurationSave = commitWorkoutLogToState(completedDurationState, {
    name: 'Completed workout',
    location: 'home',
    duration: completionDuration,
    feeling: 'Good',
    date: '2026-10-28',
    workoutId: persistedCompletedWorkoutSession.workoutId,
    scheduledSessionId: null,
    sessionId: persistedCompletedWorkoutSession.sessionId,
    completionStatus: persistedCompletedWorkoutSession.completionStatus,
    exercises: completionFormExercises
}, { persist: () => true });
assert.equal(completedDurationSave.success, true);
assert.equal(completedDurationState.logs[0].duration, 2,
    'The duration calculated from the persisted completed session is saved to workout history.');
assert.equal(completedDurationState.logs[0].completionStatus, 'partial',
    'The completion classification is retained in the saved workout log.');
assert.deepEqual(completedDurationState.logs[0].exercises, completionFormExercises,
    'Explicitly confirmed exercises enter the existing saved workout-log exercise array.');
assert.equal(normalizeWorkoutLog({
    id: 9202, name: 'Full workout', duration: 10, date: '2026-10-28', completionStatus: 'full'
}).completionStatus, 'full', 'Full completion classification survives workout-log normalization.');
assert.equal(Object.prototype.hasOwnProperty.call(normalizeWorkoutLog({
    id: 9201, name: 'Legacy log', duration: 10, date: '2026-10-28'
}), 'completionStatus'), false, 'Legacy workout logs remain valid and unclassified.');
assert.equal(getStats(completedDurationState.logs, new Date(2026, 9, 29)).weekMinutes, 2,
    'Weekly statistics use the duration saved from the completed workout session.');
const editedCompletionClassification = updateLogById(completedDurationState.logs, completedDurationSave.logId, {
    name: 'Corrected partial workout'
});
assert.equal(editedCompletionClassification[0].completionStatus, 'partial',
    'Editing the existing workout record preserves its completion classification.');
const duplicateActiveSessionState = {
    logs: [{ id: 1, sessionId: 'timestamp-session-saved' }],
    trainingPlan: { version: 2, weekStarts: [], sessions: [] }
};
assert.deepEqual(commitWorkoutLogToState(duplicateActiveSessionState, {
    name: 'Duplicate timestamp workout',
    location: 'home',
    duration: timestampWorkoutDuration,
    feeling: 'Good',
    date: '2026-10-28',
    workoutId: 'home-cardio',
    scheduledSessionId: null,
    sessionId: 'timestamp-session-saved'
}, { persist: () => assert.fail('A duplicate workout session must not be persisted.') }),
{ success: false, error: 'duplicate-session' });
assert.equal(duplicateActiveSessionState.logs.length, 1,
    'Re-saving a restored active session cannot create a duplicate workout record.');
const activeWorkoutStartImplementation = scriptSource.match(/function startSelectedWorkoutTimer\([\s\S]*?\n  \}\n\n  function setGuidedWorkoutVisibility/);
assert.ok(activeWorkoutStartImplementation, 'The existing workout start path remains available.');
assert.match(activeWorkoutStartImplementation[0], /beginActiveWorkoutSession[\s\S]*?toggleTimer\(\)/,
    'Starting a workout persists its timestamp session and starts the existing timer.');
assert.equal((scriptSource.match(/#timerStart"\)\.addEventListener/g) || []).length, 1,
    'The existing timer control has a single event listener for pause and resume.');
const stopTimerImplementation = scriptSource.match(/function stopTimer\(\) \{([\s\S]*?)\n  \}\n\n  function setCustomTimerVisibility/);
assert.ok(stopTimerImplementation, 'The existing countdown timer stop path remains available.');
assert.doesNotMatch(stopTimerImplementation[1], /appData\.activeWorkoutSession/,
    'Countdown timer transitions do not pause or truncate workout-level elapsed time.');
assert.doesNotMatch(scriptSource, /guidedWorkoutElapsedMs|guidedWorkoutRunStartedAt|addGuidedWorkoutElapsedMs/,
    'Workout duration has one timestamp-based tracker rather than a competing timer counter.');
assert.match(scriptSource, /const now = Date\.now\(\);[\s\S]*?pauseActiveWorkoutSession\(activeSession, now\)/);
assert.match(scriptSource, /resumeActiveWorkoutSession\(activeSession, Date\.now\(\)\)/);
assert.equal(validateWorkoutLog({
    name: 'Timed workout', location: 'home', duration: getWorkoutDurationMinutes(102),
    feeling: 'Good', date: '2026-10-28'
}).valid, true, 'A confirmed elapsed duration remains valid for workout logging.');
assert.equal(validateWorkoutLog({
    name: 'Partial workout', location: 'home', duration: 8, feeling: 'Good', date: '2026-10-28',
    completionStatus: 'partial'
}).valid, true, 'A partially completed workout remains valid for the existing log flow.');
assert.equal(validateWorkoutLog({
    name: 'Legacy workout', location: 'home', duration: 8, feeling: 'Good', date: '2026-10-28'
}).valid, true, 'Legacy workout logs without a completion classification remain valid.');
assert.equal(validateWorkoutLog({
    name: 'Invalid classification', location: 'home', duration: 8, feeling: 'Good', date: '2026-10-28',
    completionStatus: 'unknown'
}).valid, false, 'Only the supported completion classifications are accepted.');
const manageableSessions = [
    { date: '2026-10-25', planLevel: 'beginner', feeling: 'Okay' },
    { date: '2026-10-26', planLevel: 'beginner', feeling: 'Good' },
    { date: '2026-10-27', planLevel: 'beginner', feeling: 'Relaxing' },
    { date: '2026-10-28', planLevel: 'beginner', feeling: 'Good' }
];
assert.deepEqual(getLevelChangeSuggestion(manageableSessions, 'beginner'), {
    currentLevel: 'beginner',
    nextLevel: 'intermediate',
    manageableSessions: 3,
    totalSessions: 4
});
assert.equal(getLevelChangeSuggestion(manageableSessions.slice(0, 3), 'beginner'), null);
assert.equal(getLevelChangeSuggestion([
    { date: '2026-10-25', planLevel: 'beginner', feeling: 'Okay' },
    { date: '2026-10-26', planLevel: 'beginner', feeling: 'Good' },
    { date: '2026-10-27', planLevel: 'beginner', feeling: 'Challenging' },
    { date: '2026-10-28', planLevel: 'beginner', feeling: 'Challenging' }
], 'beginner'), null);
assert.equal(getLevelChangeSuggestion(manageableSessions, 'professional'), null);

const logs = [
    { id: 1, date: '2026-10-26', duration: 20, location: 'home' },
    { id: 2, date: '2026-10-27', duration: 25, location: 'gym' },
    { id: 3, date: '2026-10-28', duration: 30, location: 'home' }
];

const fixedDate = new Date(2026, 9, 28, 12);
assert.equal(calculateStreak([
    { id: 21, date: '2026-10-26', duration: 20 },
    { id: 22, date: '2026-10-27', duration: 20 },
    { id: 23, date: '2026-10-27', duration: 15 }
], new Date(2026, 9, 27, 12)), 2,
'Multiple workout logs on one calendar date count as one general activity streak day.');
const streakEditLogs = [
    { id: 24, date: '2026-10-26', duration: 20 },
    { id: 25, date: '2026-10-27', duration: 20 }
];
assert.equal(calculateStreak(streakEditLogs, new Date(2026, 9, 27, 12)), 2);
const editedStreakLogs = updateLogById(streakEditLogs, 25, { date: '2026-10-24' });
assert.equal(calculateStreak(editedStreakLogs, new Date(2026, 9, 27, 12)), 1,
'Editing a log date recalculates the general activity streak.');
assert.equal(calculateStreak(deleteLogById(streakEditLogs, 25), new Date(2026, 9, 27, 12)), 1,
'Deleting a log recalculates the general activity streak.');
const stats = getStats(logs, fixedDate);
assert.equal(stats.week, 3);
assert.equal(stats.minutes, 75);
assert.equal(calculateStreak(logs, fixedDate), 3);
assert.equal(calculateStreak(logs, new Date(2026, 10, 1, 12)), 0,
    'An old streak should not remain active after more than one rest day.');
const dataQualityLogs = [
    { id: 10, name: 'First session', duration: 20, date: '2026-10-26', sessionId: 'session-one' },
    { id: 11, name: 'Duplicate submit', duration: 20, date: '2026-10-26', sessionId: 'session-one' },
    { id: 12, name: 'Second session', duration: 30, date: '2026-10-28' },
    { id: 13, name: 'Next week', duration: 45, date: '2026-11-02' },
    { id: 14, name: 'Impossible date', duration: 10, date: '2026-02-30' },
    { id: 15, name: 'Outside form limit', duration: 301, date: '2026-10-27' }
];
assert.deepEqual(getStats(dataQualityLogs, fixedDate), {
    week: 2, total: 2, minutes: 50, weekMinutes: 50
}, 'Dashboard stats ignore duplicate session submissions, invalid records, and next-week dates.');
const alignedWeeklySummary = buildWeeklySummary(dataQualityLogs, fixedDate);
assert.equal(alignedWeeklySummary.sessions, 2);
assert.equal(alignedWeeklySummary.minutes, 50);
assert.equal(alignedWeeklySummary.streak, 1);
assert.equal(getCanonicalWorkoutLogs(dataQualityLogs, fixedDate).length, 2);
const alignedInsights = buildProgressInsights(dataQualityLogs, fixedDate);
assert.ok(alignedInsights.some(item => item.label === 'This week' && item.value === '2 / 3 sessions'));
assert.equal(buildAchievementStatus(dataQualityLogs, fixedDate).find(item => item.id === 'steady-rhythm').value, 2);
const undatedActivityLogs = undatedLogVariants.map((log, index) => ({
    ...log,
    name: `Undated workout ${index + 1}`,
    sessionId: `undated-session-${index + 1}`,
    movement: 'Squat',
    sets: 2,
    reps: 8,
    planLevel: 'beginner'
}));
assert.deepEqual(getStats(undatedActivityLogs, fixedDate), {
    week: 0, total: 0, minutes: 0, weekMinutes: 0
}, 'Undated records do not contribute to weekly or total activity statistics.');
assert.equal(calculateStreak(undatedActivityLogs, fixedDate), 0);
const undatedCalendar = buildHabitCalendar(undatedActivityLogs, fixedDate);
assert.equal(undatedCalendar.activeDays, 0);
assert.equal(undatedCalendar.totalMinutes, 0);
assert.equal(buildProgressInsights(undatedActivityLogs, fixedDate)
    .find(item => item.label === 'Recent focus').value, 'No recent activity');
assert.equal(buildWeeklySummary(undatedActivityLogs, fixedDate).sessions, 0);
assert.equal(buildWeeklySummary(undatedActivityLogs, fixedDate).minutes, 0);
assert.equal(buildAchievementStatus(undatedActivityLogs, fixedDate)
    .find(item => item.id === 'first-session').value, 0);
assert.equal(buildRecoveryStatus(undatedActivityLogs, fixedDate).label, 'Fresh start');
assert.deepEqual(
    buildAdaptiveWeeklyPlan(undatedActivityLogs, 'balanced', 'home'),
    buildAdaptiveWeeklyPlan([], 'balanced', 'home'),
    'Undated records do not affect the recent-five-session adaptive plan.'
);
assert.equal(getRecentConsistencyScore(undatedActivityLogs, fixedDate), null);
assert.deepEqual(calculateLevelPlanStats(
    undatedActivityLogs, 'beginner', fixedDate
), { points: 0, sessions: 0, streak: 0 });
assert.deepEqual(buildPerformanceSnapshot(undatedActivityLogs), {
    movements: [], movementCount: 0, totalSets: 0, totalReps: 0
});
assert.deepEqual(buildExerciseProgressHistory(undatedActivityLogs), []);
assert.equal(getFilteredWorkoutLogs(undatedActivityLogs).length, undatedActivityLogs.length,
    'Undated records remain available in Workout History.');
assert.equal(getWorkoutHistoryDetails(undatedActivityLogs[0]).date, '',
    'Workout History details retain an empty date rather than displaying today.');
assert.deepEqual(archiveWorkoutActivity(undatedActivityLogs, []), [],
    'Clear-history archival does not assign a date or archive invalid activity as today.');
const undatedClearState = {
    logs: undatedActivityLogs,
    archivedActivity: [],
    trainingPlan: { sessions: [] }
};
assert.deepEqual(clearWorkoutHistoryState(undatedClearState, () => true), { success: true });
assert.deepEqual(undatedClearState.logs, []);
assert.deepEqual(undatedClearState.archivedActivity, [],
    'Clearing history retains the existing design: undated records are removed, not falsely archived as valid activity.');
const invalidAndFutureActivityLogs = [
    normalizeWorkoutLog({
        id: 721,
        name: 'Malformed date workout',
        duration: 20,
        date: 'not-a-date',
        movement: 'Squat',
        sets: 2,
        reps: 8
    }),
    {
        id: 720,
        name: 'Future workout',
        duration: 20,
        date: '2099-01-01',
        movement: 'Walking',
        sets: 2,
        reps: 8
    }
];
assert.deepEqual(getStats(invalidAndFutureActivityLogs, fixedDate), {
    week: 0, total: 0, minutes: 0, weekMinutes: 0
});
assert.equal(calculateStreak(invalidAndFutureActivityLogs, fixedDate), 0);
assert.equal(buildHabitCalendar(invalidAndFutureActivityLogs, fixedDate).activeDays, 0);
assert.equal(buildProgressInsights(invalidAndFutureActivityLogs, fixedDate)
    .find(item => item.label === 'Recent focus').value, 'No recent activity');
assert.equal(buildWeeklySummary(invalidAndFutureActivityLogs, fixedDate).sessions, 0);
assert.equal(buildAchievementStatus(invalidAndFutureActivityLogs, fixedDate)
    .find(item => item.id === 'first-session').value, 0);
assert.equal(getRecentConsistencyScore(invalidAndFutureActivityLogs, fixedDate), null);
assert.deepEqual(buildPerformanceSnapshot(invalidAndFutureActivityLogs), {
    movements: [], movementCount: 0, totalSets: 0, totalReps: 0
});
assert.deepEqual(buildExerciseProgressHistory(invalidAndFutureActivityLogs), []);
assert.equal(getFilteredWorkoutLogs(invalidAndFutureActivityLogs).length, 2,
    'Malformed and future records remain in Workout History for review.');
const undatedPlan = normalizeTrainingPlan({
    version: 2,
    weekStarts: ['2026-10-26'],
    sessions: [{
        id: 'date-integrity-session',
        date: '2026-10-27',
        type: 'workout',
        status: 'scheduled',
        workoutId: 'home-cardio',
        completedLogId: null,
        rescheduledFrom: null,
        createdAt: '2026-10-20T12:00:00.000Z'
    }]
});
const undatedScheduledLog = {
    id: 718,
    name: 'Undated scheduled workout',
    duration: 20,
    date: '',
    workoutId: 'home-cardio',
    scheduledSessionId: 'date-integrity-session',
    sessionId: 'date-integrity-undated',
    planLevel: 'beginner'
};
assert.equal(getTrainingPlanWeekSessions(
    undatedPlan, '2026-10-26', [undatedScheduledLog]
).find(day => day.date === '2026-10-27').session.status, 'scheduled',
'A scheduled workout without a valid date does not reconcile as completed.');
assert.deepEqual(calculateLevelPlanStats(
    [undatedScheduledLog], 'beginner', fixedDate, undatedPlan
), { points: 0, sessions: 0, streak: 0 });
const validScheduledLog = {
    ...undatedScheduledLog,
    date: '2026-10-27',
    sessionId: 'date-integrity-valid'
};
assert.equal(getTrainingPlanWeekSessions(
    undatedPlan, '2026-10-26', [validScheduledLog]
).find(day => day.date === '2026-10-27').session.status, 'completed',
'A validly dated scheduled workout remains eligible for plan reconciliation.');

const historicalWorkout = normalizeWorkoutLog({
    id: 719,
    name: 'Historical squat session',
    duration: 20,
    date: '2026-10-26',
    movement: 'Squat',
    sets: 3,
    reps: 8
});
assert.equal(historicalWorkout.date, '2026-10-26');
assert.equal(getStats([historicalWorkout], fixedDate).total, 1);
assert.equal(getStats([historicalWorkout], fixedDate).week, 1);
assert.equal(calculateStreak([historicalWorkout], new Date(2026, 9, 26, 12)), 1);
assert.equal(buildHabitCalendar([historicalWorkout], fixedDate).activeDays, 1);
assert.equal(buildHabitCalendar([historicalWorkout], fixedDate).totalMinutes, 20);
assert.equal(buildProgressInsights([historicalWorkout], fixedDate)
    .find(item => item.label === 'Recent focus').value, 'Strength focus');
assert.equal(getWorkoutHistoryDetails(historicalWorkout).date, '2026-10-26');
const futureWorkout = normalizeWorkoutLog({
    id: 720,
    name: 'Future workout',
    duration: 20,
    date: '2026-11-01',
    movement: 'Walking',
    sets: 2,
    reps: 8
});
assert.equal(futureWorkout.date, '2026-11-01');
assert.equal(getStats([futureWorkout], fixedDate).total, 0,
'A preserved valid future date remains excluded by canonical activity eligibility.');
const performance = buildPerformanceSnapshot([
    { movement: 'Goblet squat', sets: 3, reps: 8, weight: 10, weightUnit: 'kg', duration: 20, date: '2026-10-26' },
    { movement: 'Goblet Squat', sets: 3, reps: 10, weight: 12, weightUnit: 'kg', duration: 20, date: '2026-10-28' },
    { movement: 'Wall push-up', sets: 2, reps: 8, duration: 20, date: '2026-10-29' }
]);
assert.equal(performance.movementCount, 2);
assert.equal(performance.totalSets, 8);
assert.equal(performance.totalReps, 70);
assert.equal(performance.movements.find(item => item.movement === 'Goblet Squat').previousWeight, 10);
const multiExercisePerformanceLogs = [
    {
        id: 501, name: 'Multi exercise session one', duration: 30, date: '2026-10-26',
        sessionId: 'performance-session-one', movement: 'Ignored legacy projection',
        sets: 99, reps: 99, weight: 99, weightUnit: 'kg',
        exercises: [
            { id: 'squat-a', name: 'Goblet Squat', sets: 3, reps: 8, weight: 10, weightUnit: 'kg' },
            { id: 'squat-b', name: ' goblet squat ', sets: 1, reps: 5, weight: 12, weightUnit: 'kg' },
            { id: 'row-a', name: 'Dumbbell Row', sets: 2, reps: 10, weight: 20, weightUnit: 'lb' },
            { id: 'db-row-a', name: 'DB Row', sets: 2, reps: 8, weight: 10, weightUnit: 'kg' },
            { id: 'deadlift-a', name: 'Romanian Deadlift', sets: 2, reps: 8, weight: 20, weightUnit: 'kg' },
            { id: 'invalid-exercise', name: 'Skipped movement', sets: 0, reps: 10 }
        ]
    },
    {
        id: 502, name: 'Legacy exercise session', duration: 25, date: '2026-10-27',
        sessionId: 'performance-session-two',
        movement: 'dumbbell row', sets: 2, reps: 12, weight: 0, weightUnit: 'lb'
    },
    {
        id: 503, name: 'Multi exercise session two', duration: 30, date: '2026-10-28',
        sessionId: 'performance-session-three', movement: 'Ignored second projection',
        sets: 88, reps: 88, weight: 88, weightUnit: 'kg',
        exercises: [
            { id: 'squat-c', name: ' GOBLET SQUAT ', sets: 2, reps: 10 },
            { id: 'row-c', name: 'Dumbbell row', sets: 3, reps: 8, weight: 25, weightUnit: 'lb' },
            { id: 'db-row-c', name: 'DB Row', sets: 1, reps: 20, weight: 44, weightUnit: 'lb' },
            { id: 'deadlift-c', name: 'Romanian Deadlift', sets: 3, reps: 8, weight: 44, weightUnit: 'lb' },
            { id: 'calf-raise-c', name: 'Calf raise', sets: 1, reps: 12 }
        ]
    }
];
const multiExercisePerformance = buildPerformanceSnapshot(multiExercisePerformanceLogs);
assert.equal(multiExercisePerformance.movementCount, 5,
    'Every valid exercise is included, while capitalization and surrounding whitespace are normalized conservatively.');
assert.equal(multiExercisePerformance.movements.length, 4,
    'The exercise snapshot retains its four-movement presentation limit.');
assert.equal(multiExercisePerformance.totalSets, 22,
    'Set totals include every valid exercise and ignore flat compatibility projections.');
assert.equal(multiExercisePerformance.totalReps, 205,
    'Rep totals sum valid reps-per-set multiplied by sets across all exercises.');
const performanceMovement = name => multiExercisePerformance.movements.find(item => item.movement.toLowerCase() === name.toLowerCase());
const gobletProgress = performanceMovement('Goblet squat');
assert.equal(gobletProgress.recordCount, 2,
    'Repeated same-name exercises in one workout count once toward workout frequency.');
assert.equal(gobletProgress.weight, 0);
assert.equal(gobletProgress.previousWeight, null,
    'A latest exercise entry without weight is not reported as a load decrease.');
const dumbbellRowProgress = performanceMovement('Dumbbell row');
assert.equal(dumbbellRowProgress.recordCount, 3,
    'Frequency counts distinct workouts, including a legacy flat-field record.');
assert.equal(dumbbellRowProgress.previousWeight, 20,
    'Only positive earlier weights in the same unit are eligible for comparison; zero is ignored.');
assert.equal(dumbbellRowProgress.weight, 25);
assert.equal(dumbbellRowProgress.weightUnit, 'lb');
assert.equal(performanceMovement('DB Row').previousWeight, null,
    'Different units are not compared, and DB Row remains distinct from Dumbbell Row.');
assert.equal(getStats(multiExercisePerformanceLogs, new Date(2026, 9, 29, 12)).total, 3,
    'Multiple exercises do not inflate workout-level session totals.');
assert.equal(getStats(multiExercisePerformanceLogs, new Date(2026, 9, 29, 12)).minutes, 85,
    'Multiple exercises do not inflate workout-level duration totals.');
const detailedExerciseHistory = buildExerciseProgressHistory(multiExercisePerformanceLogs);
assert.equal(detailedExerciseHistory.length, 5,
    'The full exercise history contains groups beyond the initial four-card snapshot.');
assert.deepEqual(buildExerciseProgressHistory([]), [],
    'An empty workout history produces no exercise groups for the empty state.');
assert.equal(multiExercisePerformance.movements.length, 4,
    'The existing snapshot output shape and four-card summary remain unchanged.');
assert.deepEqual(detailedExerciseHistory.map(item => item.movement),
    ['Calf raise', 'DB Row', 'Dumbbell Row', 'Goblet Squat', 'Romanian Deadlift'],
    'Exercise history is ordered by latest recorded activity without merging aliases.');
const detailedGobletHistory = detailedExerciseHistory.find(item => item.key === 'goblet squat');
assert.equal(detailedGobletHistory.recordCount, 2,
    'Repeated entries in one workout contribute only one workout session.');
assert.equal(detailedGobletHistory.history.length, 3,
    'All valid repeated exercise entries remain available in chronological history.');
assert.deepEqual(detailedGobletHistory.history.map(item => item.date),
    ['2026-10-26', '2026-10-26', '2026-10-28']);
assert.equal(detailedGobletHistory.history[0].notes, undefined);
assert.equal(detailedGobletHistory.history[2].weight, null,
    'Missing exercise weights remain unavailable rather than becoming zero.');
const detailedLegacyHistory = detailedExerciseHistory.find(item => item.key === 'dumbbell row');
assert.equal(detailedLegacyHistory.recordCount, 3,
    'Legacy flat-field entries remain part of the exercise history and session count.');
assert.equal(detailedLegacyHistory.history[1].weight, null,
    'A legacy zero weight is not treated as a recorded load.');
const repeatedEntryChart = buildExerciseWeightCharts(detailedGobletHistory.history, 'Goblet squat');
assert.equal(repeatedEntryChart.charts.length, 0,
    'Repeated weights from one workout are not presented as a multi-session trend.');
assert.match(repeatedEntryChart.message, /only 1 workout session/);
const dumbbellRowChart = buildExerciseWeightCharts(detailedLegacyHistory.history, 'Dumbbell row');
assert.equal(dumbbellRowChart.charts.length, 1);
assert.equal(dumbbellRowChart.charts[0].unit, 'lb');
assert.equal((dumbbellRowChart.charts[0].markup.match(/class="exercise-weight-point"/g) || []).length, 2,
    'Every positive compatible weight entry is plotted as its own point.');
const mixedUnitChart = buildExerciseWeightCharts([
    { workoutIdentity: 'mixed-one', date: '2026-10-20', sets: 2, reps: 8, weight: 10, weightUnit: 'kg' },
    { workoutIdentity: 'mixed-two', date: '2026-10-21', sets: 2, reps: 8, weight: 22, weightUnit: 'lb' }
], 'Mixed unit exercise');
assert.equal(mixedUnitChart.charts.length, 0,
    'Different units from different workouts are never combined into a trend.');
assert.match(mixedUnitChart.message, /kg:/);
assert.match(mixedUnitChart.message, /lb:/);
const noWeightChart = buildExerciseWeightCharts([
    { workoutIdentity: 'no-weight', date: '2026-10-20', sets: 2, reps: 8, weight: null, weightUnit: null }
], 'Unweighted exercise');
assert.equal(noWeightChart.charts.length, 0);
assert.match(noWeightChart.message, /No positive recorded weights/);
const orderedExerciseGroups = buildExerciseProgressHistory([
    {
        id: 880, name: 'History one', duration: 20, date: '2026-10-20', sessionId: 'history-one',
        exercises: [
            { name: '  Floor Press ', sets: 2, reps: 8, notes: 'Controlled reps' },
            { name: 'floor press', sets: 1, reps: 6, weight: 10, weightUnit: 'kg' },
            { name: 'DB Row', sets: 2, reps: 10, weight: 12, weightUnit: 'kg' }
        ]
    },
    {
        id: 881, name: 'History two', duration: 22, date: '2026-10-22', sessionId: 'history-two',
        exercises: [{ name: 'FLOOR PRESS', sets: 3, reps: 8, weight: 11, weightUnit: 'kg' }]
    },
    {
        id: 882, name: 'History three', duration: 18, date: '2026-10-23', sessionId: 'history-three',
        exercises: [
            { name: 'Chest press', sets: 2, reps: 9 },
            { name: 'Calf raise', sets: 3, reps: 12 },
            { name: 'Lat pulldown', sets: 2, reps: 10 },
            { name: 'Wall sit', sets: 2, reps: 30 }
        ]
    },
    {
        id: 883, name: 'Invalid date', duration: 20, date: '2026-02-31', sessionId: 'invalid-date',
        exercises: [{ name: 'Should not appear', sets: 2, reps: 8 }]
    },
    {
        id: 884, name: 'Invalid duration', duration: 0, date: '2026-10-24', sessionId: 'invalid-duration',
        exercises: [{ name: 'Should not appear either', sets: 2, reps: 8 }]
    }
]);
assert.deepEqual(orderedExerciseGroups.map(item => item.movement),
    ['Calf raise', 'Chest press', 'Lat pulldown', 'Wall sit', 'Floor Press', 'DB Row'],
    'Exercise groups are ordered by most recent record, with ties remaining consistently grouped.');
assert.equal(orderedExerciseGroups.find(item => item.key === 'floor press').recordCount, 2);
assert.equal(orderedExerciseGroups.find(item => item.key === 'floor press').history.length, 3,
    'Case and surrounding whitespace variants group together while preserving each entry.');
assert.equal(orderedExerciseGroups.find(item => item.key === 'floor press').history[0].notes, 'Controlled reps');
assert.equal(orderedExerciseGroups.some(item => item.key === 'dumbbell row'), false,
    'Similar exercise aliases are not automatically merged.');
assert.equal(orderedExerciseGroups.length, 6,
    'Invalid dates and invalid workout records are excluded safely.');
assert.equal(buildPerformanceSnapshot(multiExercisePerformanceLogs).movements.length, 4,
    'The existing four-item snapshot presentation remains unchanged.');

const scheduledExerciseDedupLogs = [
    {
        id: 850, name: 'Scheduled session original', duration: 25, date: '2020-06-01',
        sessionId: 'scheduled-exercise-session-one', scheduledSessionId: 'scheduled-exercise-one',
        exercises: [
            { name: 'Split squat', sets: 2, reps: 8 },
            { name: 'split squat', sets: 1, reps: 6 },
            { name: 'Wall push-up', sets: 2, reps: 10 }
        ]
    },
    {
        id: 851, name: 'Duplicate scheduled session', duration: 25, date: '2020-06-01',
        sessionId: 'scheduled-exercise-session-duplicate', scheduledSessionId: 'scheduled-exercise-one',
        exercises: [{ name: 'Should not appear', sets: 3, reps: 12 }]
    },
    {
        id: 852, name: 'Different scheduled session', duration: 20, date: '2020-06-02',
        sessionId: 'scheduled-exercise-session-two', scheduledSessionId: 'scheduled-exercise-two',
        exercises: [{ name: 'Split squat', sets: 3, reps: 8 }]
    },
    {
        id: 853, name: 'Unscheduled legacy session', duration: 15, date: '2020-06-03',
        sessionId: 'unscheduled-legacy-session',
        movement: 'Split squat', sets: 1, reps: 10
    }
];
const scheduledExerciseAsOf = new Date(2020, 5, 10, 12);
assert.equal(getWorkoutActivityRecords(scheduledExerciseDedupLogs, [], scheduledExerciseAsOf).length, 3,
    'Different session IDs sharing a scheduledSessionId count as one workout activity.');
const scheduledExerciseSnapshot = buildPerformanceSnapshot(scheduledExerciseDedupLogs);
assert.equal(scheduledExerciseSnapshot.movements.some(item => item.movement === 'Should not appear'), false,
    'Exercise snapshots omit the duplicate scheduled-session record.');
assert.equal(scheduledExerciseSnapshot.movements.some(item => item.movement === 'Wall push-up'), true,
    'Distinct exercise entries in the retained scheduled workout remain available.');
assert.equal(scheduledExerciseSnapshot.movements.find(item => item.movement === 'Split squat').recordCount, 3,
    'Exercise frequency counts distinct scheduled sessions and the unscheduled legacy workout.');
assert.equal(scheduledExerciseSnapshot.totalSets, 9,
    'Repeated exercise entries in the retained workout remain included in exercise totals.');
const scheduledExerciseHistory = buildExerciseProgressHistory(scheduledExerciseDedupLogs);
const scheduledSplitSquatHistory = scheduledExerciseHistory.find(item => item.key === 'split squat');
assert.equal(scheduledSplitSquatHistory.recordCount, 3,
    'Detailed exercise history counts shared scheduledSessionIds once and distinct scheduled IDs separately.');
assert.equal(scheduledSplitSquatHistory.history.length, 4,
    'Repeated exercise entries in one retained workout are preserved alongside distinct sessions.');
assert.equal(scheduledExerciseHistory.some(item => item.key === 'should not appear'), false,
    'Detailed exercise history omits exercises from the duplicate scheduled-session record.');
assert.equal(scheduledExerciseHistory.some(item => item.key === 'wall push-up'), true,
    'Detailed exercise history retains other exercises from the retained workout.');

const updated = updateLogById(logs, 2, { duration: 40, name: 'Updated workout' });
assert.equal(updated.find(log => log.id === 2).duration, 40);
assert.equal(updated.find(log => log.id === 2).name, 'Updated workout');

const correctionTarget = {
    id: 920, name: 'Original record', location: 'home', duration: 25, feeling: 'Good',
    date: '2026-10-27', planLevel: 'beginner', workoutId: 'home-beginner-strength',
    scheduledSessionId: 'scheduled-920', sessionId: 'session-920',
    movement: 'Goblet squat', sets: 2, reps: 8, weight: 10, weightUnit: 'kg',
    exercises: [{ id: 'existing-squat', name: 'Goblet squat', sets: 2, reps: 8, weight: 10, weightUnit: 'kg' }]
};
const unrelatedRecord = { id: 921, name: 'Unrelated workout', duration: 15, date: '2026-10-27' };
const correctedRecords = updateLogById([correctionTarget, unrelatedRecord], 920, {
    name: 'Corrected record', location: 'gym', duration: 32, feeling: 'Challenging',
    date: '2026-10-28', notes: 'Form correction', movement: 'Row',
    sets: 3, reps: 10, weight: 20, weightUnit: 'lb',
    exercises: [
        { id: 'existing-squat', name: 'Goblet squat', sets: 3, reps: 10, weight: 12, weightUnit: 'kg', notes: 'Updated load' },
        { id: 'added-row', name: 'Dumbbell row', sets: 3, reps: 10, weight: 20, weightUnit: 'lb' }
    ]
});
assert.equal(correctedRecords.length, 2, 'Correcting a record does not create a duplicate.');
assert.equal(correctedRecords[0].id, correctionTarget.id, 'Correction preserves the existing record ID.');
assert.equal(correctedRecords[0].sessionId, correctionTarget.sessionId, 'Correction preserves session identity.');
assert.equal(correctedRecords[0].scheduledSessionId, correctionTarget.scheduledSessionId);
assert.equal(correctedRecords[0].name, 'Corrected record');
assert.equal(correctedRecords[0].location, 'gym');
assert.equal(correctedRecords[0].duration, 32);
assert.equal(correctedRecords[0].date, '2026-10-28');
assert.equal(correctedRecords[0].notes, 'Form correction');
assert.deepEqual(getWorkoutLogExercises(correctedRecords[0]).map(exercise => exercise.name),
    ['Goblet squat', 'Dumbbell row'], 'Correction supports existing and newly added exercises.');
const correctedWithRemoval = updateLogById(correctedRecords, 920, {
    exercises: [{ id: 'added-row', name: 'Dumbbell row', sets: 3, reps: 10, weight: 20, weightUnit: 'lb' }],
    movement: 'Dumbbell row', sets: 3, reps: 10, weight: 20, weightUnit: 'lb'
});
assert.deepEqual(getWorkoutLogExercises(correctedWithRemoval[0]).map(exercise => exercise.name),
    ['Dumbbell row'], 'Correction can remove exercise entries without touching the record identity.');
assert.equal(correctedWithRemoval[1].name, unrelatedRecord.name, 'Correction leaves unrelated history records unchanged.');

const remaining = deleteLogById(updated, 2);
assert.equal(remaining.length, 2);
assert.equal(remaining.some(log => log.id === 2), false);

const homePlan = buildDailyPlan('home', 'cardio');
assert.equal(homePlan.location, 'home');
assert.equal(homePlan.workoutId, 'home-cardio');
assert.equal(homePlan.title, 'Feel-good cardio');
assert.equal(homePlan.duration, 15);
assert.equal(homePlan.description, 'Easy, low-impact movement to build a comfortable cardio habit.');
assert.deepEqual(homePlan.steps, [
    'Easy march — 3 min',
    'Side steps — 3 min',
    'Step-touch — 3 min',
    'Slow march — 2 min',
    'Cool-down breathing — 2 min'
], 'Daily plan steps must match the workout record launched by its workout ID.');

const strengthPlan = buildDailyPlan('home', 'balanced', { goal: 'strength' });
assert.equal(strengthPlan.goal, 'strength');
assert.equal(strengthPlan.workoutId, 'home-foundation');
assert.equal(strengthPlan.title, 'Full-body foundation');
assert.equal(strengthPlan.duration, 20);
assert.ok(strengthPlan.steps.some(step => step.toLowerCase().includes('squat') || step.toLowerCase().includes('push') || step.toLowerCase().includes('bridge')));

const gymPlan = buildDailyPlan('gym', 'cardio');
assert.equal(gymPlan.workoutId, 'gym-cardio');
assert.equal(gymPlan.title, 'Easy cardio session');
assert.equal(gymPlan.duration, 20);
assert.deepEqual(gymPlan.steps, [
    '3-minute easy start',
    '12 minutes at a comfortable pace',
    '3 minutes gradually slower',
    '2 minutes of gentle stretching'
]);

const personalizedCoachReply = buildCoachReply('make me a plan', { goal: 'strength', mode: 'gym' });
assert.match(personalizedCoachReply.toLowerCase(), /strength|gym/);

const historyAwareReply = buildCoachReply('make me a plan', {
    goal: 'balanced',
    mode: 'home',
    logs: [
        {
            name: 'Morning Session', location: 'home', duration: 20, date: phase102TodayKey,
            exercises: [{ name: 'Squat', sets: 2, reps: 8 }]
        },
        {
            name: 'Upper Body Day', location: 'home', duration: 10, date: phase102TodayKey,
            exercises: [{ name: 'Running', sets: 2, reps: 8 }]
        }
    ]
});
assert.match(historyAwareReply.toLowerCase(), /recent|mixed focus/);

const insights = buildProgressInsights([
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-26' },
    { name: 'Stretch & reset', location: 'home', duration: 15, date: '2026-10-27' },
    { name: 'Chair squat flow', location: 'home', duration: 25, date: '2026-10-28' },
    { name: 'Feel-good cardio', location: 'home', duration: 30, date: '2026-10-29' }
]);
assert.ok(Array.isArray(insights));
assert.ok(insights.length >= 3);
assert.ok(insights.some(item => /cardio|mobility|strength|home/i.test(`${item.label} ${item.value} ${item.detail}`)));

const recentFocusAsOf = new Date(2026, 10, 30, 12);
const makeRecentFocusLog = (id, overrides = {}) => ({
    id,
    sessionId: `recent-focus-session-${id}`,
    name: 'General workout',
    location: 'home',
    duration: 20,
    date: '2026-11-30',
    ...overrides
});
const getRecentFocusInsight = (logs, archivedActivity = []) => buildProgressInsights(
    logs,
    recentFocusAsOf,
    archivedActivity
).find(item => item.label === 'Recent focus');

const strengthExerciseNames = [
    'Squat', 'Push-up', 'Bench press', 'Deadlift', 'Lunge', 'Pull-up',
    'Bent-over row', 'Bicep curl', 'Shoulder press'
];
const cardioExerciseNames = [
    'Running', 'Jogging', 'Cycling', 'Jump rope', 'Skipping', 'Swimming', 'Walking'
];
const mobilityExerciseNames = ['Stretching', 'Mobility', 'Flexibility', 'Yoga'];
const exerciseEntries = names => names.map(name => ({ name, sets: 2, reps: 8 }));
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(960, {
        name: 'Cardio title must not override exercises',
        exercises: exerciseEntries(strengthExerciseNames)
    })
]).value, 'Strength focus',
'Actual multi-exercise details drive focus, with each exercise name in the strength list recognized.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(961, { exercises: exerciseEntries(cardioExerciseNames) })
]).value, 'Cardio focus',
'Running, jogging, cycling, jump rope, skipping, swimming, and walking names classify as cardio.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(962, { exercises: exerciseEntries(mobilityExerciseNames) })
]).value, 'Mobility focus',
'Stretching, mobility, flexibility, and yoga names classify as mobility.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(963, {
        name: 'Recovery session',
        movement: 'Shoulder press',
        sets: 2,
        reps: 8
    })
]).value, 'Strength focus',
'Legacy flat-field exercise records contribute their movement name.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(964, {
        name: 'Cardio strength workout',
        exercises: [{ name: 'Rowing machine', sets: 2, reps: 8 }]
    })
]).value, 'Not enough detail',
'Unrecognized names and workout titles do not force a category classification.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(965, { name: 'Cardio workout' })
]).value, 'Not enough detail',
'A workout without exercise details is not classified from its title.');
assert.match(getRecentFocusInsight([
    makeRecentFocusLog(966, { exercises: exerciseEntries(['Squat']) })
]).detail, /One recent workout.*More sessions will help show whether this is a pattern/,
'A single classifiable workout is described cautiously rather than as an established pattern.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(967, {
        exercises: exerciseEntries(['Squat', 'Deadlift', 'Lunge', 'Walking'])
    })
]).value, 'Mixed focus',
'One workout containing exercises from multiple categories is reported as mixed.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(968, { exercises: exerciseEntries(['Squat']) }),
    makeRecentFocusLog(969, { exercises: exerciseEntries(['Yoga']) })
]).value, 'Mixed focus',
'Similar category session counts are reported as mixed.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(984, { exercises: exerciseEntries(['Squat']) }),
    makeRecentFocusLog(985, { exercises: exerciseEntries(['Deadlift']) }),
    makeRecentFocusLog(986, { exercises: exerciseEntries(['Walking']) })
]).value, 'Mixed focus',
'A one-session difference between category counts is treated as close rather than a clear lead.');
assert.equal(getRecentFocusInsight([]).value, 'No recent activity',
'An empty workout history displays the no-recent-activity state.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(970, { date: '2026-11-02', exercises: exerciseEntries(['Squat']) }),
    makeRecentFocusLog(971, { date: '2026-11-01', exercises: exerciseEntries(['Deadlift']) })
]).value, 'No recent activity',
'Workouts outside the trailing 28 local calendar days do not affect recent focus.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(972, { date: '2026-11-02', exercises: exerciseEntries(['Squat']) }),
    makeRecentFocusLog(973, { date: '2026-11-03', exercises: exerciseEntries(['Walking']) })
]).value, 'Cardio focus',
'The 28-day window includes its start date and excludes the preceding date.');
assert.equal(getRecentFocusInsight([
    makeRecentFocusLog(974, { exercises: exerciseEntries(['Squat']) }),
    makeRecentFocusLog(975, { date: '2026-12-01', exercises: exerciseEntries(['Running']) }),
    makeRecentFocusLog(976, { date: '2026-02-30', exercises: exerciseEntries(['Running']) })
]).value, 'Strength focus',
'Future and invalid-date records are excluded from recent focus.');

const scheduledRecentFocusLogs = [
    makeRecentFocusLog(977, {
        date: '2026-11-29',
        sessionId: 'recent-focus-scheduled-one',
        scheduledSessionId: 'recent-focus-plan-one',
        exercises: exerciseEntries(['Squat', 'Deadlift', 'Squat'])
    }),
    makeRecentFocusLog(978, {
        date: '2026-11-29',
        sessionId: 'recent-focus-scheduled-duplicate',
        scheduledSessionId: 'recent-focus-plan-one',
        exercises: exerciseEntries(['Running'])
    }),
    makeRecentFocusLog(979, {
        sessionId: 'recent-focus-scheduled-two',
        scheduledSessionId: 'recent-focus-plan-two',
        exercises: exerciseEntries(['Lunge'])
    })
];
const scheduledRecentFocus = getRecentFocusInsight(scheduledRecentFocusLogs);
assert.equal(scheduledRecentFocus.value, 'Strength focus',
'Duplicate scheduled-session records are counted once while a distinct scheduled session remains separate.');
assert.match(scheduledRecentFocus.detail, /in 2 sessions/,
'Repeated strength entries within one workout contribute only one category session.');
const unscheduledRecentFocus = getRecentFocusInsight([
    makeRecentFocusLog(980, {
        sessionId: 'recent-focus-unscheduled-one',
        exercises: exerciseEntries(['Squat'])
    }),
    makeRecentFocusLog(981, {
        sessionId: 'recent-focus-unscheduled-two',
        exercises: exerciseEntries(['Deadlift'])
    })
]);
assert.match(unscheduledRecentFocus.detail, /in 2 sessions/,
'Distinct records without scheduled-session IDs retain their existing session behavior.');
const archivedRecentFocus = getRecentFocusInsight([], [{
    identity: 'session:recent-focus-archived',
    date: '2026-11-29',
    duration: 20,
    scheduledSessionId: null
}]);
assert.equal(archivedRecentFocus.value, 'Not enough detail',
'Recent archived activity without exercise details does not invent an exercise focus.');

const unchangedInsightMetrics = buildProgressInsights([
    makeRecentFocusLog(982, { duration: 20, exercises: exerciseEntries(['Squat']) }),
    makeRecentFocusLog(983, { duration: 40, exercises: exerciseEntries(['Deadlift']) })
], recentFocusAsOf);
assert.equal(unchangedInsightMetrics.find(item => item.label === 'Your usual place').detail,
    '2 sessions have happened at home.');
assert.equal(unchangedInsightMetrics.find(item => item.label === 'This week').value, '2 / 3 sessions');
assert.equal(unchangedInsightMetrics.find(item => item.label === 'Average session').value, '30 min',
'The Recent Focus change leaves existing location, weekly, and average-session insights unchanged.');

const unifiedFocusAsOf = new Date();
unifiedFocusAsOf.setHours(12, 0, 0, 0);
const unifiedFocusDateKey = `${unifiedFocusAsOf.getFullYear()}-${String(unifiedFocusAsOf.getMonth() + 1).padStart(2, '0')}-${String(unifiedFocusAsOf.getDate()).padStart(2, '0')}`;
const unifiedFocusDateDaysAgo = (days) => {
    const date = new Date(unifiedFocusAsOf);
    date.setDate(date.getDate() - days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const makeUnifiedFocusLog = (id, name, exerciseNames, overrides = {}) => ({
    id,
    sessionId: `unified-focus-session-${id}`,
    name,
    location: 'home',
    duration: 20,
    date: unifiedFocusDateKey,
    ...(Array.isArray(exerciseNames) ? { exercises: exerciseEntries(exerciseNames) } : {}),
    ...overrides
});
const unifiedRecentFocus = logs => buildProgressInsights(logs, unifiedFocusAsOf)
    .find(item => item.label === 'Recent focus').value;
const unifiedWeeklyFocus = logs => buildWeeklySummary(logs, unifiedFocusAsOf).focus;

const genericSquatLog = makeUnifiedFocusLog(1001, 'Morning Session', ['Squat']);
assert.equal(unifiedRecentFocus([genericSquatLog]), 'Strength focus');
assert.equal(unifiedWeeklyFocus([genericSquatLog]), 'Strength focus');
assert.equal(analyzeWorkoutPattern([genericSquatLog]).dominant, 'strength',
    'Generic workout titles do not override the recorded squat exercise.');
const conflictingTitleSquatLog = makeUnifiedFocusLog(1007, 'Cardio workout', ['Squat']);
assert.equal(analyzeWorkoutPattern([conflictingTitleSquatLog]).dominant, 'strength',
    'A title that conflicts with exercise details does not influence pattern analysis.');

const upperBodyRunningLog = makeUnifiedFocusLog(1002, 'Upper Body Day', ['Running']);
assert.equal(unifiedRecentFocus([upperBodyRunningLog]), 'Cardio focus');
assert.equal(unifiedWeeklyFocus([upperBodyRunningLog]), 'Cardio focus');
assert.equal(analyzeWorkoutPattern([upperBodyRunningLog]).dominant, 'cardio');

const mixedExerciseLog = makeUnifiedFocusLog(1003, 'Morning Session', ['Squat', 'Running']);
assert.equal(unifiedRecentFocus([mixedExerciseLog]), 'Mixed focus');
assert.equal(unifiedWeeklyFocus([mixedExerciseLog]), 'Mixed focus');
assert.equal(analyzeWorkoutPattern([mixedExerciseLog]).dominant, 'mixed',
    'A single workout with exercises from multiple categories remains mixed.');

const unrecognizedExerciseLog = makeUnifiedFocusLog(1004, 'Morning Session', ['Burpee']);
assert.equal(unifiedRecentFocus([unrecognizedExerciseLog]), 'Not enough detail');
assert.equal(unifiedWeeklyFocus([unrecognizedExerciseLog]), 'Not enough detail');
assert.equal(analyzeWorkoutPattern([unrecognizedExerciseLog]).dominant, 'unknown',
    'Unrecognized exercise names are not assigned to a category.');
const futurePatternDate = new Date(unifiedFocusAsOf);
futurePatternDate.setDate(futurePatternDate.getDate() + 1);
const futurePatternDateKey = `${futurePatternDate.getFullYear()}-${String(futurePatternDate.getMonth() + 1).padStart(2, '0')}-${String(futurePatternDate.getDate()).padStart(2, '0')}`;
const patternDateEligibilityLogs = [
    makeUnifiedFocusLog(1008, 'Valid squat', ['Squat']),
    makeUnifiedFocusLog(1009, 'Invalid date cardio', ['Running'], { date: '2026-02-30' }),
    makeUnifiedFocusLog(1015, 'Undated cardio', ['Running'], { date: '' }),
    makeUnifiedFocusLog(1016, 'Future cardio', ['Running'], { date: futurePatternDateKey })
];
assert.equal(analyzeWorkoutPattern(patternDateEligibilityLogs).dominant, 'strength',
    'Pattern analysis excludes undated, invalid, and future activity through canonical eligibility.');

const legacySquatLog = makeUnifiedFocusLog(1005, 'Morning Session', null, {
    movement: 'Squat',
    sets: 2,
    reps: 8
});
assert.equal(unifiedRecentFocus([legacySquatLog]), 'Strength focus');
assert.equal(unifiedWeeklyFocus([legacySquatLog]), 'Strength focus');
assert.equal(analyzeWorkoutPattern([legacySquatLog]).dominant, 'strength',
    'Legacy flat-field exercise details use the same classification rules.');

const repeatedStrengthWithCardioLog = makeUnifiedFocusLog(
    1006,
    'Generic title',
    ['Squat', 'Squat', 'Deadlift', 'Running']
);
assert.equal(unifiedRecentFocus([repeatedStrengthWithCardioLog]), 'Mixed focus');
assert.equal(unifiedWeeklyFocus([repeatedStrengthWithCardioLog]), 'Mixed focus');
assert.equal(analyzeWorkoutPattern([repeatedStrengthWithCardioLog]).dominant, 'mixed',
    'Repeated same-category exercises count once per session rather than overpowering another category.');

const deduplicatedPatternLogs = [
    makeUnifiedFocusLog(1010, 'Generic session', ['Running'], { scheduledSessionId: 'pattern-plan-cardio' }),
    makeUnifiedFocusLog(1011, 'Generic session', ['Running'], { scheduledSessionId: 'pattern-plan-cardio' }),
    makeUnifiedFocusLog(1012, 'Generic session', ['Squat'], { scheduledSessionId: 'pattern-plan-strength-1' }),
    makeUnifiedFocusLog(1013, 'Generic session', ['Squat'], { scheduledSessionId: 'pattern-plan-strength-2' }),
    makeUnifiedFocusLog(1014, 'Generic session', ['Squat'], { scheduledSessionId: 'pattern-plan-strength-3' })
];
assert.equal(getWorkoutActivityRecords(deduplicatedPatternLogs, [], unifiedFocusAsOf).length, 4);
assert.equal(analyzeWorkoutPattern(deduplicatedPatternLogs).dominant, 'strength',
    'Duplicate scheduled sessions contribute only once to workout-pattern analysis.');
assert.equal(unifiedWeeklyFocus(deduplicatedPatternLogs), 'Strength focus');
assert.match(buildNextRecommendation(deduplicatedPatternLogs).reason, /lean strength/);

const conflictingScheduledRecords = [
    makeUnifiedFocusLog(1020, 'First stored copy', ['Squat'], { scheduledSessionId: 'conflicting-plan-session' }),
    makeUnifiedFocusLog(1021, 'Later conflicting copy', ['Running'], { scheduledSessionId: 'conflicting-plan-session' })
];
const retainedConflictingRecord = getWorkoutActivityRecords(conflictingScheduledRecords, [], unifiedFocusAsOf);
assert.equal(retainedConflictingRecord.length, 1);
assert.equal(retainedConflictingRecord[0].id, 1020);
assert.equal(getWorkoutLogExercises(retainedConflictingRecord[0])[0].name, 'Squat');
assert.equal(analyzeWorkoutPattern(conflictingScheduledRecords).dominant, 'strength',
    'The first eligible stored record is retained when duplicate scheduled records disagree.');
const reversedConflictingRecord = getWorkoutActivityRecords(
    conflictingScheduledRecords.slice().reverse(),
    [],
    unifiedFocusAsOf
);
assert.equal(reversedConflictingRecord[0].id, 1021,
    'First-eligible retention follows input order; duplicate selection behavior remains unchanged.');

const duplicateSessionIdentityLogs = [
    makeUnifiedFocusLog(1070, 'First stored session copy', ['Running'], {
        sessionId: 'shared-pattern-session'
    }),
    makeUnifiedFocusLog(1071, 'Duplicate session copy', ['Squat'], {
        sessionId: 'shared-pattern-session'
    }),
    makeUnifiedFocusLog(1072, 'Distinct strength session one', ['Squat']),
    makeUnifiedFocusLog(1073, 'Distinct strength session two', ['Deadlift'])
];
const retainedSessionIdentityRecords = getWorkoutActivityRecords(
    duplicateSessionIdentityLogs,
    [],
    unifiedFocusAsOf
);
assert.equal(retainedSessionIdentityRecords.length, 3,
    'Duplicate session IDs collapse while distinct session IDs remain eligible.');
assert.equal(
    retainedSessionIdentityRecords.find(record => record.sessionId === 'shared-pattern-session').id,
    1070,
    'The first eligible record with a repeated session ID is retained.');
assert.equal(analyzeWorkoutPattern(duplicateSessionIdentityLogs).dominant, 'mixed',
    'A duplicate session with conflicting exercises does not inflate strength into a category lead.');
assert.equal(
    analyzeWorkoutPattern(duplicateSessionIdentityLogs).patternSummary,
    analyzeWorkoutPattern(retainedSessionIdentityRecords).patternSummary,
    'Pattern counts are unchanged when duplicate session identities are removed explicitly.');
const sessionIdentityRecommendation = buildNextRecommendation(duplicateSessionIdentityLogs);
assert.match(sessionIdentityRecommendation.reason, /mixed focus/);
assert.doesNotMatch(sessionIdentityRecommendation.reason, /lean strength/);
const sessionIdentityCoachReply = buildCoachReply('make me a plan', {
    goal: 'balanced',
    mode: 'home',
    logs: duplicateSessionIdentityLogs
});
assert.match(sessionIdentityCoachReply.toLowerCase(), /mixed focus|mix of exercises/);
assert.doesNotMatch(sessionIdentityCoachReply.toLowerCase(), /cardio-heavy|strength-heavy|lean strength/);

const outOfOrderPatternLogs = [];
for (let daysAgo = 1; daysAgo <= 6; daysAgo += 1) {
    outOfOrderPatternLogs.push(makeUnifiedFocusLog(
        1030 + daysAgo,
        'Generic title',
        daysAgo <= 4 ? ['Running'] : ['Squat'],
        { date: unifiedFocusDateDaysAgo(daysAgo) }
    ));
}
for (let daysAgo = 7; daysAgo <= 12; daysAgo += 1) {
    outOfOrderPatternLogs.push(makeUnifiedFocusLog(
        1030 + daysAgo,
        'Generic title',
        ['Squat'],
        { date: unifiedFocusDateDaysAgo(daysAgo) }
    ));
}
assert.equal(analyzeWorkoutPattern(outOfOrderPatternLogs).dominant, 'cardio',
    'Pattern analysis selects the six most recent sessions by date, regardless of storage order.');
assert.match(buildCoachReply('make me a plan', { logs: outOfOrderPatternLogs }).toLowerCase(), /lean cardio/);

const emptyPattern = analyzeWorkoutPattern([]);
assert.equal(emptyPattern.dominant, 'none');
assert.equal(unifiedWeeklyFocus([]), 'No activity');
assert.equal(unifiedRecentFocus([]), 'No recent activity');
assert.match(buildNextRecommendation([]).reason, /no eligible workout activity/i);
const emptyHistoryCoachReply = buildCoachReply('make me a plan', { logs: [] });
assert.match(emptyHistoryCoachReply, /eligible workout history/i);
assert.doesNotMatch(emptyHistoryCoachReply.toLowerCase(), /cardio-heavy|recent logs are cardio|recent logged exercises lean/);

const noExerciseDetailLog = makeUnifiedFocusLog(1074, 'Cardio workout');
const unavailableDetailCoachReply = buildCoachReply('make me a plan', {
    goal: 'balanced',
    mode: 'home',
    logs: [noExerciseDetailLog]
});
assert.match(unavailableDetailCoachReply, /exercise details are insufficient|isn't enough exercise detail/i);
assert.doesNotMatch(unavailableDetailCoachReply.toLowerCase(), /cardio-heavy|recent logs are cardio|recent logged exercises lean cardio/);
const unclassifiedExerciseCoachReply = buildCoachReply('make me a plan', {
    goal: 'balanced',
    mode: 'home',
    logs: [unrecognizedExerciseLog]
});
assert.match(unclassifiedExerciseCoachReply, /exercise details are insufficient|isn't enough exercise detail/i);
assert.doesNotMatch(unclassifiedExerciseCoachReply.toLowerCase(), /cardio-heavy|recent logs are cardio|recent logged exercises lean cardio/);
const mixedExerciseCoachReply = buildCoachReply('make me a plan', {
    goal: 'balanced',
    mode: 'home',
    logs: [mixedExerciseLog]
});
assert.match(mixedExerciseCoachReply.toLowerCase(), /mix of exercises|mixed focus/);
assert.doesNotMatch(mixedExerciseCoachReply.toLowerCase(), /lean strength|lean cardio|lean mobility|strength-heavy|cardio-heavy/);
assert.match(buildNextRecommendation([mixedExerciseLog]).reason, /multiple categories|mix of categories/);
assert.doesNotMatch(buildNextRecommendation([mixedExerciseLog]).reason, /lean strength|lean cardio|lean mobility/);

const priorWeekActivity = makeUnifiedFocusLog(1040, 'Cardio title', ['Running'], {
    date: unifiedFocusDateDaysAgo(14)
});
const emptyCurrentWeek = buildWeeklySummary([priorWeekActivity], unifiedFocusAsOf);
assert.equal(emptyCurrentWeek.focus, 'No activity');
assert.equal(emptyCurrentWeek.sessions, 0);
assert.equal(emptyCurrentWeek.minutes, 0,
    'Older workouts do not create a focus or activity totals for an empty current week.');
assert.match(emptyCurrentWeek.note, /No workout sessions have been recorded this week/);

const currentDetailedWithArchive = [makeUnifiedFocusLog(1050, 'Generic session', ['Squat'])];
const archivedWithoutDetails = [{
    identity: 'session:unified-pattern-archive',
    date: unifiedFocusDateKey,
    duration: 25,
    scheduledSessionId: null
}];
assert.equal(analyzeWorkoutPattern(currentDetailedWithArchive, archivedWithoutDetails).dominant, 'strength',
    'Archived records do not suppress usable exercise details from current workouts.');
assert.equal(
    buildWeeklySummary(currentDetailedWithArchive, unifiedFocusAsOf, archivedWithoutDetails).focus,
    'Strength focus'
);
assert.match(
    analyzeWorkoutPattern([], archivedWithoutDetails).patternSummary,
    /archived workout details.*not available/
);
assert.match(
    buildCoachReply('make me a plan', { logs: currentDetailedWithArchive }).toLowerCase(),
    /strength/
);
assert.doesNotMatch(
    buildCoachReply('make me a plan', { logs: [genericSquatLog] }).toLowerCase(),
    /cardio-heavy/
);

const unifiedWeeklyMetrics = buildWeeklySummary([
    makeUnifiedFocusLog(1060, 'Generic one', ['Squat'], { duration: 20 }),
    makeUnifiedFocusLog(1061, 'Generic two', ['Running'], { duration: 40 })
], unifiedFocusAsOf);
assert.equal(unifiedWeeklyMetrics.sessions, 2);
assert.equal(unifiedWeeklyMetrics.minutes, 60);
assert.equal(unifiedWeeklyMetrics.avgSession, 30);
assert.equal(unifiedWeeklyMetrics.focus, 'Mixed focus',
    'Classification changes leave weekly session, duration, and average calculations intact.');

const recommendation = buildNextRecommendation([
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-26', exercises: [{ name: 'Running', sets: 2, reps: 8 }] },
    { name: 'Stretch & reset', location: 'home', duration: 15, date: '2026-10-27', exercises: [{ name: 'Yoga', sets: 2, reps: 8 }] },
    { name: 'Chair squat flow', location: 'home', duration: 25, date: '2026-10-28', exercises: [{ name: 'Squat', sets: 2, reps: 8 }] }
], 'balanced', 'home');
assert.equal(recommendation.badge, 'Recommended next step');
assert.ok(recommendation.title.toLowerCase().includes('move') || recommendation.reason.toLowerCase().includes('session'));
assert.ok(recommendation.reason.toLowerCase().includes('mixed'));

const cardioHeavyRecommendation = buildNextRecommendation([
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-23', exercises: [{ name: 'Running', sets: 2, reps: 8 }] },
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-24', exercises: [{ name: 'Running', sets: 2, reps: 8 }] },
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-25', exercises: [{ name: 'Running', sets: 2, reps: 8 }] },
    { name: 'March in place', location: 'home', duration: 15, date: '2026-10-26', exercises: [{ name: 'Walking', sets: 2, reps: 8 }] }
], 'balanced', 'home');
assert.ok(cardioHeavyRecommendation.reason.toLowerCase().includes('balance') || cardioHeavyRecommendation.reason.toLowerCase().includes('recovery') || cardioHeavyRecommendation.reason.toLowerCase().includes('mobility'));
assert.equal(cardioHeavyRecommendation.focus, 'mobility');

const historyAwareCoachReply = buildCoachReply('make me a plan', {
    goal: 'balanced',
    mode: 'home',
    logs: [
        { name: 'Feel-good cardio', location: 'home', duration: 20, date: phase102TodayKey, exercises: [{ name: 'Running', sets: 2, reps: 8 }] },
        { name: 'Feel-good cardio', location: 'home', duration: 20, date: phase102TodayKey, exercises: [{ name: 'Running', sets: 2, reps: 8 }] },
        { name: 'Feel-good cardio', location: 'home', duration: 20, date: phase102TodayKey, exercises: [{ name: 'Running', sets: 2, reps: 8 }] }
    ]
});
assert.match(historyAwareCoachReply.toLowerCase(), /balance|mobility|recovery|cardio/);

const milestone = buildMilestoneStatus([
    { name: 'Stretch & reset', location: 'home', duration: 15, date: '2026-10-26' },
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-27' },
    { name: 'Chair squat flow', location: 'home', duration: 25, date: '2026-10-28' },
    { name: 'Gym strength starter', location: 'gym', duration: 30, date: '2026-10-29' }
]);
assert.ok(milestone.label);
assert.ok(milestone.nextTarget);
assert.ok(milestone.progress >= 0 && milestone.progress <= 100);
assert.ok(milestone.detail.toLowerCase().includes('session') || milestone.detail.toLowerCase().includes('goal'));

const calendar = buildHabitCalendar([
    { name: 'Stretch & reset', location: 'home', duration: 15, date: '2026-10-26' },
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-27' },
    { name: 'Chair squat flow', location: 'home', duration: 25, date: '2026-10-28' },
    { name: 'Gym strength starter', location: 'gym', duration: 30, date: '2026-10-29' }
]);
assert.ok(Array.isArray(calendar.days));
assert.ok(calendar.days.length >= 21);
assert.ok(calendar.activeDays >= 0);
assert.ok(calendar.bestStreak >= 0);
assert.ok(calendar.summary.toLowerCase().includes('habit') || calendar.summary.toLowerCase().includes('week') || calendar.summary.toLowerCase().includes('month'));
const monthCalendar = buildHabitCalendar([
    { name: 'Previous month', duration: 55, date: '2026-09-30' },
    { name: 'October one', duration: 15, date: '2026-10-01' },
    { name: 'October two', duration: 20, date: '2026-10-02' },
    { name: 'October end', duration: 25, date: '2026-10-31' },
    { name: 'Next month', duration: 40, date: '2026-11-01' }
], new Date(2026, 9, 31, 12));
assert.equal(monthCalendar.activeDays, 3, 'Adjacent-month grid days are excluded from the monthly active-day count.');
assert.equal(monthCalendar.totalMinutes, 60, 'Monthly minutes include only current-month workouts.');
assert.equal(monthCalendar.bestStreak, 2, 'The monthly best streak counts only current-month consecutive days.');
assert.equal(monthCalendar.days.find(day => day.date === '2026-09-30').active, true);

const habitCalendarAsOf = new Date(2026, 9, 28, 12);
const emptyHabitCalendar = buildHabitCalendar([], habitCalendarAsOf);
assert.equal(emptyHabitCalendar.activeDays, 0);
assert.match(emptyHabitCalendar.summary, /No workouts logged this month yet/,
    'An empty calendar does not imply that a habit is already building.');
const oneDayHabitCalendar = buildHabitCalendar([
    { name: 'First session', duration: 20, date: '2026-10-27' }
], habitCalendarAsOf);
assert.equal(oneDayHabitCalendar.activeDays, 1);
assert.equal(oneDayHabitCalendar.days.find(day => day.date === '2026-10-27').logCount, 1);
assert.equal(oneDayHabitCalendar.summary,
    'Your habit is building. A few focused sessions can create real momentum.',
    'The existing message remains for a user with one active workout day.');
const multipleWorkoutsSameDayCalendar = buildHabitCalendar([
    { id: 1, sessionId: 'habit-day-session-1', name: 'First workout', duration: 20, date: '2026-10-27' },
    { id: 2, sessionId: 'habit-day-session-2', name: 'Second workout', duration: 25, date: '2026-10-27' }
], habitCalendarAsOf);
const multipleWorkoutsSameDay = multipleWorkoutsSameDayCalendar.days.find(day => day.date === '2026-10-27');
assert.equal(multipleWorkoutsSameDayCalendar.activeDays, 1);
assert.equal(multipleWorkoutsSameDay.logCount, 2,
    'The accessible calendar retains the existing count of distinct workouts on a date.');
assert.equal(multipleWorkoutsSameDay.minutes, 45,
    'The accessible calendar retains the existing workout duration total for a date.');
const multipleDaysHabitCalendar = buildHabitCalendar([
    { name: 'Session one', duration: 20, date: '2026-10-20' },
    { name: 'Session two', duration: 20, date: '2026-10-22' },
    { name: 'Session three', duration: 20, date: '2026-10-24' },
    { name: 'Session four', duration: 20, date: '2026-10-26' },
    { name: 'Session five', duration: 20, date: '2026-10-28' }
], habitCalendarAsOf);
assert.equal(multipleDaysHabitCalendar.activeDays, 5);
assert.equal(multipleDaysHabitCalendar.summary,
    'A good rhythm is forming. Keep showing up with short sessions.',
    'The existing message remains for users with multiple active workout days.');
const archivedOnlyHabitCalendar = buildHabitCalendar([], habitCalendarAsOf, [{
    identity: 'session:archived-habit-calendar',
    date: '2026-10-27',
    duration: 20
}]);
assert.equal(archivedOnlyHabitCalendar.activeDays, 1,
    'Archived activity contributes to the calendar through its retained date and duration.');
assert.equal(archivedOnlyHabitCalendar.summary, oneDayHabitCalendar.summary,
    'Archived-only activity receives the same summary as equivalent current activity.');

const achievements = buildAchievementStatus([
    { name: 'Stretch & reset', location: 'home', duration: 15, date: '2026-10-26' },
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-27' },
    { name: 'Chair squat flow', location: 'home', duration: 25, date: '2026-10-28' },
    { name: 'Gym strength starter', location: 'gym', duration: 30, date: '2026-10-29' }
]);
assert.ok(Array.isArray(achievements));
assert.ok(achievements.length >= 3);
assert.ok(achievements.some(item => item.title.toLowerCase().includes('session') || item.title.toLowerCase().includes('journey')));
assert.ok(achievements.some(item => item.unlocked === true));

const weeklySummary = buildWeeklySummary([
    { name: 'Feel-good cardio', location: 'home', duration: 20, date: '2026-10-26', exercises: [{ name: 'Running', sets: 2, reps: 8 }] },
    { name: 'Stretch & reset', location: 'home', duration: 15, date: '2026-10-27', exercises: [{ name: 'Yoga', sets: 2, reps: 8 }] },
    { name: 'Chair squat flow', location: 'home', duration: 25, date: '2026-10-28', exercises: [{ name: 'Squat', sets: 2, reps: 8 }] },
    { name: 'Gym strength starter', location: 'gym', duration: 30, date: '2026-10-29', exercises: [{ name: 'Bench press', sets: 2, reps: 8 }] }
], new Date(2026, 9, 29, 12));
assert.ok(weeklySummary);
assert.equal(weeklySummary.sessions, 4);
assert.equal(weeklySummary.minutes, 90);
assert.equal(weeklySummary.focus, 'Mixed focus');
assert.ok(weeklySummary.headline.toLowerCase().includes('week') || weeklySummary.headline.toLowerCase().includes('momentum'));

const recoveryStatus = buildRecoveryStatus([
    { name: 'Feel-good cardio', location: 'home', duration: 30, date: '2026-10-24' },
    { name: 'Gym strength starter', location: 'gym', duration: 35, date: '2026-10-25' },
    { name: 'Feel-good cardio', location: 'home', duration: 30, date: '2026-10-26' },
    { name: 'Gym strength starter', location: 'gym', duration: 35, date: '2026-10-27' },
    { name: 'Feel-good cardio', location: 'home', duration: 30, date: '2026-10-28' }
]);
assert.ok(recoveryStatus);
assert.ok(recoveryStatus.label.toLowerCase().includes('recovery') || recoveryStatus.label.toLowerCase().includes('balance') || recoveryStatus.label.toLowerCase().includes('light'));
assert.ok(recoveryStatus.suggestion.toLowerCase().includes('recovery') || recoveryStatus.suggestion.toLowerCase().includes('mobility') || recoveryStatus.suggestion.toLowerCase().includes('light'));

const adaptivePlan = buildAdaptiveWeeklyPlan([
    { name: 'Feel-good cardio', location: 'home', duration: 25, date: '2026-10-24' },
    { name: 'Stretch & reset', location: 'home', duration: 15, date: '2026-10-25' },
    { name: 'Gym strength starter', location: 'gym', duration: 30, date: '2026-10-26' }
], 'balanced', 'home');
assert.ok(adaptivePlan);
assert.equal(adaptivePlan.days.length, 7);
assert.ok(adaptivePlan.days.some(day => day.type === 'recovery' || day.type === 'light'));
assert.ok(adaptivePlan.note.toLowerCase().includes('week') || adaptivePlan.note.toLowerCase().includes('rhythm'));

console.log('All tests passed');
