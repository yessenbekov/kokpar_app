import { supabase } from "./supabaseClient.js";

export const CONTEST_DIFFICULTIES = [
  { key: "easy",   label: "Легко",    labelKz: "Жеңіл",   points: 1, color: "#4caf76" },
  { key: "normal", label: "Нормально",labelKz: "Орташа",  points: 2, color: "#f4c842" },
  { key: "hard",   label: "Жёстко",   labelKz: "Қиын",    points: 3, color: "#e07c3a" },
  { key: "imba",   label: "ИМБА",     labelKz: "ИМБА",    points: 5, color: "#c44bde" },
];

export function getDifficultyMeta(key) {
  return CONTEST_DIFFICULTIES.find((d) => d.key === key) ?? CONTEST_DIFFICULTIES[1];
}

export function getCurrentSeason() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export async function saveContestWin({ riderName, difficulty }) {
  if (!supabase) return;
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return;

  const meta = getDifficultyMeta(difficulty);
  const { error } = await supabase.from("contest_entries").insert({
    user_id: user.id,
    rider_name: riderName,
    difficulty: meta.key,
    points: meta.points,
    season: getCurrentSeason(),
  });
  if (error) console.warn("contest win save failed", error);
}

export async function fetchLeaderboard(limit = 30) {
  if (!supabase) return [];
  const season = getCurrentSeason();

  const { data, error } = await supabase
    .from("contest_entries")
    .select("user_id, rider_name, points, played_at")
    .eq("season", season)
    .order("played_at", { ascending: false });

  if (error || !data) return [];

  const byUser = {};
  for (const row of data) {
    if (!byUser[row.user_id]) {
      byUser[row.user_id] = { rider_name: row.rider_name, total_points: 0, wins: 0 };
    }
    byUser[row.user_id].total_points += row.points;
    byUser[row.user_id].wins += 1;
    byUser[row.user_id].rider_name = row.rider_name;
  }

  return Object.values(byUser)
    .sort((a, b) => b.total_points - a.total_points || b.wins - a.wins)
    .slice(0, limit);
}
