import { useEffect, useState } from "react";
import { fetchLeaderboard, getCurrentSeason } from "../app/contestStore.js";

function getLang() {
  try { return localStorage.getItem("kokpar_lang") ?? "ru"; } catch { return "ru"; }
}
function t(ru, kz) {
  return getLang() === "kz" ? kz : ru;
}

const MEDALS = ["🥇", "🥈", "🥉"];

export function Leaderboard({ myRiderName, onClose }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const season = getCurrentSeason();

  useEffect(() => {
    fetchLeaderboard(30)
      .then(setRows)
      .catch(() => setError(t("Не удалось загрузить", "Жүктеу сәтсіз болды")));
  }, []);

  const myIndex = rows?.findIndex((r) => r.rider_name === myRiderName) ?? -1;

  return (
    <div className="lb-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lb-sheet">
        <div className="lb-header">
          <span className="lb-title">
            🏆 {t("Таблица лидеров", "Көшбасшылар кестесі")}
          </span>
          <span className="lb-season">{season}</span>
          <button className="lb-close" type="button" onClick={onClose}>✕</button>
        </div>

        <div className="lb-scroll">
          {rows === null && !error && (
            <div className="lb-loading">{t("Загружаем…", "Жүктелуде…")}</div>
          )}
          {error && <div className="lb-error">{error}</div>}
          {rows?.length === 0 && (
            <div className="lb-empty">
              {t("Пока никто не участвовал в этом сезоне.", "Бұл маусымда ешкім қатыспады.")}
            </div>
          )}
          {rows?.map((row, i) => {
            const isMe = i === myIndex;
            return (
              <div key={i} className={`lb-row${isMe ? " lb-row-me" : ""}${i < 3 ? " lb-row-top" : ""}`}>
                <span className="lb-rank">
                  {i < 3 ? MEDALS[i] : <span className="lb-rank-num">{i + 1}</span>}
                </span>
                <span className="lb-name">{row.rider_name}{isMe && <span className="lb-you"> {t("(вы)", "(сіз)")}</span>}</span>
                <span className="lb-wins">{row.wins} {t("поб.", "жең.")}</span>
                <span className="lb-pts">{row.total_points} {t("оч.", "ұп.")}</span>
              </div>
            );
          })}
        </div>

        <div className="lb-footer">
          {t("Очки: Легко ×1 · Нормально ×2 · Жёстко ×3 · ИМБА ×5", "Ұпай: Жеңіл ×1 · Орташа ×2 · Қиын ×3 · ИМБА ×5")}
        </div>
      </div>
    </div>
  );
}
