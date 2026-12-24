// What a newcomer gets without filling in anything: a rider, a horse and an easy first match.
import { DEFAULT_HORSE_TYPE_ID, horseTypeById } from "../game/horseTypes.js";

const RULES_KEY = "kokpar_rules_seen";

export const FIRST_MATCH = {
  modeId: "kokpar",
  goalType: "circle",
  teamSize: 3,
  matchMinutes: 2,
  teamSide: "blue",
  difficulty: "easy"
};

export function newcomerDefaults(lang) {
  const rider = lang === "en" ? "Rider" : lang === "ky" ? "Чабандес" : "Шабандоз";
  return {
    horseTypeId: DEFAULT_HORSE_TYPE_ID,
    horseName: "Құлагер",
    // The number tells newcomers apart in the leaderboard and in rooms
    riderName: `${rider} ${100 + Math.floor(Math.random() * 900)}`,
    coatId: horseTypeById(DEFAULT_HORSE_TYPE_ID).defaultCoatId
  };
}

export function hasPlayed(profile) {
  return profile.ownedHorses.some((horse) => (horse.record?.matches ?? 0) > 0);
}

export function rulesSeen() {
  try { return localStorage.getItem(RULES_KEY) === "1"; } catch { return false; }
}

export function markRulesSeen() {
  try { localStorage.setItem(RULES_KEY, "1"); } catch {}
}
