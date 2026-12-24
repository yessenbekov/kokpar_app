import { COAT_PRESETS, DEFAULT_HORSE_TYPE_ID, HORSE_TYPES, coatPresetById, horseTypeById } from "../game/horseTypes.js";
import { DEFAULT_MODE_ID, gameModeById } from "./gameModes.js";

const HORSE_IDS = new Set(HORSE_TYPES.map((horse) => horse.id));
const DEFAULT_OWNED_HORSES = [
  createOwnedHorse({
    id: "horse-kulager",
    name: "Құлагер",
    typeId: "argymak",
    bond: 18
  })
];

// Profiles saved before the kazan became the default all hold "circle", chosen or not.
// Without this mark the saved goal is ignored once and the default is used.
export const GOAL_PREFERENCE_REV = 2;

export const DEFAULT_PLAYER_PROFILE = {
  riderName: "Шабандоз",
  level: 1,
  coins: 200,
  reputation: 0,
  selectedHorseId: DEFAULT_OWNED_HORSES[0].id,
  selectedHorseType: DEFAULT_OWNED_HORSES[0].typeId,
  ownedHorses: DEFAULT_OWNED_HORSES,
  stableCapacity: 1,
  lastDailyBonus: null,
  inventory: [],
  language: "ru",
  onboardingDone: false,
  matchPreferences: {
    modeId: DEFAULT_MODE_ID,
    goalType: "kazan",
    goalRev: GOAL_PREFERENCE_REV,
    teamSize: 3,
    matchMinutes: 2,
    teamSide: "blue",
    lang: "ru",
    sfxVol: 78,
    musicVol: 42,
    menuSound: true,
    vibration: true,
    cameraMode: "broadcast",
    leftHand: false,
    hints: true,
    joystickSensitivity: 50
  }
};

export function newOwnedHorse(typeId, name, coatId) {
  const id = `horse-${typeId}-${Date.now()}`;
  const safeName = typeof name === "string" && name.trim() ? name.trim().slice(0, 24) : horseTypeById(typeId).name;
  const safeCoatId = coatPresetById(coatId).id;
  return createOwnedHorse({ id, name: safeName, typeId, coatId: safeCoatId });
}

function createOwnedHorse({ id, name, typeId, coatId, level = 1, xp = 0, bond = 0, equipment = {}, record = {} }) {
  const horseType = horseTypeById(typeId);
  return {
    id,
    name,
    typeId: horseType.id,
    coatId: coatPresetById(coatId ?? horseType.defaultCoatId).id,
    level,
    xp,
    bond,
    equipment: {
      saddle: equipment.saddle ?? null,
      bridle: equipment.bridle ?? null,
      blanket: equipment.blanket ?? null,
      legWraps: equipment.legWraps ?? null
    },
    record: {
      matches: record.matches ?? 0,
      wins: record.wins ?? 0,
      goals: record.goals ?? 0,
      steals: record.steals ?? 0
    }
  };
}

function safeNumber(value, fallback, allowedValues) {
  const number = Number(value);
  if (allowedValues?.includes(number)) return number;
  return Number.isFinite(number) ? number : fallback;
}

function safeText(value, fallback, maxLength = 24) {
  if (typeof value !== "string") return fallback;
  const text = value.trim();
  return text ? text.slice(0, maxLength) : fallback;
}

function sanitizeOwnedHorse(value, index = 0) {
  if (typeof value === "string") {
    const typeId = horseTypeById(value).id;
    const fallbackHorse = DEFAULT_OWNED_HORSES.find((horse) => horse.typeId === typeId) ?? DEFAULT_OWNED_HORSES[index];
    return createOwnedHorse({
      id: fallbackHorse?.id ?? `horse-${typeId}-${index + 1}`,
      name: fallbackHorse?.name ?? HORSE_TYPES.find((horse) => horse.id === typeId)?.name ?? `Ат ${index + 1}`,
      typeId
    });
  }

  const typeId = horseTypeById(value?.typeId ?? value?.horseType ?? value?.id).id;
  const fallbackHorse = DEFAULT_OWNED_HORSES[index] ?? DEFAULT_OWNED_HORSES[0];

  return createOwnedHorse({
    id: safeText(value?.id, `horse-${typeId}-${index + 1}`, 42),
    name: safeText(value?.name, fallbackHorse?.typeId === typeId ? fallbackHorse.name : horseTypeById(typeId).name),
    typeId,
    coatId: value?.coatId,
    level: Math.max(1, Math.round(safeNumber(value?.level, 1))),
    xp: Math.max(0, Math.round(safeNumber(value?.xp, 0))),
    bond: Math.max(0, Math.round(safeNumber(value?.bond, 0))),
    equipment: value?.equipment,
    record: value?.record
  });
}

function sanitizeOwnedHorses(value, legacyOwnedHorseTypes) {
  const source = Array.isArray(value) && value.length > 0 ? value : legacyOwnedHorseTypes;
  if (!Array.isArray(source)) return DEFAULT_OWNED_HORSES.map((horse) => ({ ...horse }));

  const seen = new Set();
  const owned = source
    .map((horse, index) => sanitizeOwnedHorse(horse, index))
    .filter((horse) => {
      if (!HORSE_IDS.has(horse.typeId) || seen.has(horse.id)) return false;
      seen.add(horse.id);
      return true;
    });

  return owned.length > 0 ? owned : DEFAULT_OWNED_HORSES.map((horse) => ({ ...horse }));
}

function sanitizeMatchPreferences(value = {}) {
  const mode = gameModeById(value.modeId);
  const savedGoal = value.goalRev === GOAL_PREFERENCE_REV && ["circle", "kazan"].includes(value.goalType) ? value.goalType : null;
  function clampVol(v, def) { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : def; }

  return {
    modeId: mode.id,
    goalType: mode.goalLocked ? mode.defaultGoalType : savedGoal ?? mode.defaultGoalType,
    goalRev: GOAL_PREFERENCE_REV,
    teamSize: [1, 3, 4, 5].includes(Number(value.teamSize)) ? Number(value.teamSize) : 3,
    matchMinutes: [2, 3, 5].includes(Number(value.matchMinutes)) ? Number(value.matchMinutes) : 2,
    teamSide: value.teamSide === "red" ? "red" : "blue",
    difficulty: ["easy", "normal", "hard", "imba"].includes(value.difficulty) ? value.difficulty : "normal",
    venue: value.venue === "steppe" ? "steppe" : "stadium",
    lightPreset: value.lightPreset === "midday" ? "midday" : "golden",
    lang: ["ru", "kz", "en", "ky"].includes(value.lang) ? value.lang : "ru",
    sfxVol: clampVol(value.sfxVol, 78),
    musicVol: clampVol(value.musicVol, 42),
    menuSound: value.menuSound !== false,
    vibration: value.vibration !== false,
    // The old "tv" and "back" values never reached the game: everyone saw the TV camera
    cameraMode: ["wide", "chase", "overhead"].includes(value.cameraMode) ? value.cameraMode : "broadcast",
    leftHand: value.leftHand === true,
    hints: value.hints !== false,
    joystickSensitivity: clampVol(value.joystickSensitivity, 50)
  };
}

export function sanitizePlayerProfile(value = {}) {
  const ownedHorses = sanitizeOwnedHorses(value.ownedHorses, value.ownedHorseTypes);
  const selectedHorseType = horseTypeById(value.selectedHorseType).id;
  const selectedHorseById = ownedHorses.find((horse) => horse.id === value.selectedHorseId);
  const selectedHorseByType = ownedHorses.find((horse) => horse.typeId === selectedHorseType);
  const selectedHorse = selectedHorseById ?? selectedHorseByType ?? ownedHorses[0];

  const hasPlayedBefore = ownedHorses.some((h) => (h.record?.matches ?? 0) > 0);
  // If the user has a custom rider name (not default) and at least one horse, onboarding was completed
  // even if the explicit flag is missing (e.g. saved before the flag was introduced)
  const hasCustomProfile =
    ownedHorses.length > 0 &&
    typeof value.riderName === "string" &&
    value.riderName.trim() !== "" &&
    value.riderName.trim() !== DEFAULT_PLAYER_PROFILE.riderName;
  const onboardingDone = value.onboardingDone === true ? true : hasPlayedBefore || hasCustomProfile;

  return {
    ...DEFAULT_PLAYER_PROFILE,
    ...value,
    riderName: typeof value.riderName === "string" && value.riderName.trim() ? value.riderName.trim() : DEFAULT_PLAYER_PROFILE.riderName,
    level: Math.max(1, Math.round(safeNumber(value.level, DEFAULT_PLAYER_PROFILE.level))),
    coins: Math.max(0, Math.round(safeNumber(value.coins, DEFAULT_PLAYER_PROFILE.coins))),
    reputation: Math.max(0, Math.round(safeNumber(value.reputation, DEFAULT_PLAYER_PROFILE.reputation))),
    selectedHorseId: selectedHorse.id,
    selectedHorseType: selectedHorse.typeId,
    ownedHorses,
    stableCapacity: Math.max(ownedHorses.length, Math.round(safeNumber(value.stableCapacity, DEFAULT_PLAYER_PROFILE.stableCapacity))),
    lastDailyBonus: typeof value.lastDailyBonus === "string" ? value.lastDailyBonus : null,
    inventory: Array.isArray(value?.inventory) ? value.inventory.filter((id) => typeof id === "string") : [],
    language: typeof value.language === "string" && ["ru", "kz", "en", "ky"].includes(value.language) ? value.language : DEFAULT_PLAYER_PROFILE.language,
    onboardingDone,
    matchPreferences: sanitizeMatchPreferences(value.matchPreferences)
  };
}

export function selectedHorseFromProfile(profile) {
  const safeProfile = sanitizePlayerProfile(profile);
  return safeProfile.ownedHorses.find((horse) => horse.id === safeProfile.selectedHorseId) ?? safeProfile.ownedHorses[0];
}

export function ownedHorseById(profile, horseId) {
  const safeProfile = sanitizePlayerProfile(profile);
  return safeProfile.ownedHorses.find((horse) => horse.id === horseId) ?? selectedHorseFromProfile(safeProfile);
}
