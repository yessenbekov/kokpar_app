import { supabase } from "./supabaseClient.js";

// Очки и проверки живут на сервере (supabase/migrations/015_contest_secure.sql).
// Здесь — только подписи для интерфейса.
export const CONTEST_DIFFICULTIES = [
  { key: "easy",   label: "Легко",     labelKz: "Жеңіл",  labelEn: "Easy",   labelKy: "Жеңил",  points: 1 },
  { key: "normal", label: "Нормально", labelKz: "Орташа", labelEn: "Normal", labelKy: "Орточо", points: 2 },
  { key: "hard",   label: "Жёстко",    labelKz: "Қиын",   labelEn: "Hard",   labelKy: "Кыйын",  points: 4 },
  { key: "imba",   label: "ИМБА",      labelKz: "ИМБА",   labelEn: "IMBA",   labelKy: "ИМБА",   points: 10 },
];

export const CONTEST_DAILY_LIMIT = 10;

// Приз конкурса. Пока null — строка «Приз» в окне конкурса скрыта.
// Пример: { ru: "Топ-3 — по 5 000 ⌾", kz: "Үздік 3 — 5 000 ⌾-ден", en: "Top 3 — 5,000 ⌾ each" }
export const CONTEST_PRIZE = null;

const LAST_DIFFICULTY_KEY = "kokpar_contest_difficulty";
const ALMATY_OFFSET_MS = 5 * 60 * 60 * 1000; // Казахстан: UTC+5 круглый год

export function getDifficultyMeta(key) {
  return CONTEST_DIFFICULTIES.find((d) => d.key === key) ?? CONTEST_DIFFICULTIES[1];
}

export function readLastDifficulty() {
  try {
    const value = localStorage.getItem(LAST_DIFFICULTY_KEY);
    return CONTEST_DIFFICULTIES.some((d) => d.key === value) ? value : "normal";
  } catch {
    return "normal";
  }
}

export function saveLastDifficulty(key) {
  try { localStorage.setItem(LAST_DIFFICULTY_KEY, key); } catch { /* ignore */ }
}

const MONTHS = {
  ru: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
  kz: ["Қаңтар", "Ақпан", "Наурыз", "Сәуір", "Мамыр", "Маусым", "Шілде", "Тамыз", "Қыркүйек", "Қазан", "Қараша", "Желтоқсан"],
  ky: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

// Фиксированный дедлайн конкурса (UTC+5 Алматы): 16 декабря 2026, 00:00
const CONTEST_END_AT = Date.UTC(2026, 11, 16, 0, 0, 0) - ALMATY_OFFSET_MS;

// Текущий сезон по времени Алматы: название месяца и сколько осталось до конца.
export function getSeasonInfo(lang = "ru", now = Date.now()) {
  const local = new Date(now + ALMATY_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const endsAt = CONTEST_END_AT;
  const msLeft = Math.max(0, endsAt - now);
  const totalMinutes = Math.floor(msLeft / 60000);
  const names = MONTHS[lang] ?? MONTHS.ru;
  return {
    season: `${year}-${String(month + 1).padStart(2, "0")}`,
    monthName: names[month],
    year,
    daysLeft: Math.floor(totalMinutes / 1440),
    hoursLeft: Math.floor((totalMinutes % 1440) / 60),
    minutesLeft: totalMinutes % 60,
  };
}

// Победа записывается на сервере: он сам считает очки (goals × rate), сезон и лимиты.
// Возвращает { ok, points?, reason? }.
export async function saveContestWin({ riderName, difficulty, goals }) {
  if (!supabase) return { ok: false, reason: "unconfigured" };
  const { data, error } = await supabase.rpc("submit_contest_win", {
    p_difficulty: getDifficultyMeta(difficulty).key,
    p_rider_name: riderName ?? "",
    p_goals: Math.max(0, Math.floor(goals ?? 0)),
  });
  if (error) {
    console.warn("contest win save failed", error);
    return { ok: false, reason: "error" };
  }
  return data ?? { ok: false, reason: "error" };
}

// Топ N текущего сезона + строка текущего игрока, даже если он ниже N.
export async function fetchLeaderboard(limit = 30) {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("get_contest_leaderboard", { p_limit: limit });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    rank: Number(row.rank),
    riderName: row.rider_name,
    points: Number(row.total_points),
    wins: Number(row.wins),
    isMe: Boolean(row.is_me),
  }));
}

// { season, players, rank|null, points, wins, today, gap|null }
export async function fetchMyContestStatus() {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_my_contest_status");
  if (error) {
    console.warn("contest status failed", error);
    return null;
  }
  return data ?? null;
}
