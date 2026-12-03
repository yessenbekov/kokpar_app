import { useEffect, useState } from "react";
import { CONTEST_DIFFICULTIES, fetchLeaderboard, getSeasonInfo } from "../app/contestStore.js";

const TOP = 30;

export function Leaderboard({ t, lang, onClose, onPlay }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [season, setSeason] = useState(() => getSeasonInfo(lang));

  useEffect(() => {
    let alive = true;
    fetchLeaderboard(TOP)
      .then((data) => { if (alive) setRows(data); })
      .catch(() => { if (alive) setError(t("Не удалось загрузить", "Жүктеу сәтсіз болды", "Couldn't load", "Жүктөлгөн жок")); });
    const timer = setInterval(() => setSeason(getSeasonInfo(lang)), 30000);
    return () => { alive = false; clearInterval(timer); };
  }, [lang]);

  const top = rows?.filter((r) => r.rank <= TOP) ?? [];
  const meBelow = rows?.find((r) => r.isMe && r.rank > TOP);
  const pointsLegend = CONTEST_DIFFICULTIES
    .map((d) => `${t(d.label, d.labelKz, d.labelEn, d.labelKy)} ×${d.points}`)
    .join(" · ");

  function renderRow(row) {
    const cls = ["cx-lb-row"];
    if (row.rank <= 3) cls.push(`is-top${row.rank}`);
    if (row.isMe) cls.push("is-me");
    return (
      <div key={row.rank} className={cls.join(" ")}>
        <span className="cx-lb-rank">{row.rank}</span>
        <span className="cx-lb-name">
          {row.riderName}
          {row.isMe && <em>{t("ВЫ", "СЕН", "YOU", "СЕН")}</em>}
        </span>
        <span className="cx-lb-wins">{row.wins}</span>
        <span className="cx-lb-pts">{row.points}</span>
      </div>
    );
  }

  return (
    <div className="cx-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cx-sheet cx-sheet--tall" role="dialog" aria-modal="true">
        <div className="cx-head">
          <span className="cx-head-title">{t("Табло · лидеры", "Табло · көшбасшылар", "Board · leaders", "Табло · лидерлер")}</span>
          <button type="button" className="cx-close" onClick={onClose} aria-label={t("Закрыть", "Жабу", "Close", "Жабуу")}>✕</button>
        </div>

        <div className="cx-lb-season">
          <div>
            <b>{season.monthName} {season.year}</b>
            <span>{t("Конкурс 1×1", "Конкурс 1×1", "Contest 1×1", "Конкурс 1×1")}</span>
          </div>
          <div className="cx-lb-timer">
            <span className="cx-label">{t("До конца", "Аяқталуына", "Ends in", "Аягына")}</span>
            <b>{season.daysLeft}<small>{t("дн", "күн", "d", "күн")}</small> {String(season.hoursLeft).padStart(2, "0")}:{String(season.minutesLeft).padStart(2, "0")}</b>
          </div>
        </div>

        <div className="cx-lb-row cx-lb-cols">
          <span>#</span>
          <span>{t("Всадник", "Шабандоз", "Rider", "Чабандес")}</span>
          <span>{t("Поб.", "Жең.", "W", "Жең.")}</span>
          <span>{t("Очк.", "Ұп.", "Pts", "Уп.")}</span>
        </div>

        <div className="cx-lb-scroll">
          {rows === null && !error && <div className="cx-lb-empty">{t("Загружаем…", "Жүктелуде…", "Loading…", "Жүктөлүүдө…")}</div>}
          {error && <div className="cx-lb-empty">{error}</div>}
          {rows?.length === 0 && (
            <div className="cx-lb-empty">
              <b>{t("Табло пустое", "Табло бос", "Board is empty", "Табло бош")}</b>
              {t("Выиграйте матч 1×1 — и первое место ваше.", "1×1 матчты жеңсең — бірінші орын сенікі.", "Win a 1v1 match and first place is yours.", "1×1 матчты жеңсең — биринчи орун сеники.")}
            </div>
          )}
          {top.map(renderRow)}
          {meBelow && (
            <>
              <div className="cx-lb-gap">⋯</div>
              {renderRow(meBelow)}
            </>
          )}
        </div>

        <div className="cx-lb-foot">
          <p>{pointsLegend}<br />{t("Равенство очков — выше тот, кто набрал раньше", "Ұпай тең болса — ертерек жинаған жоғары", "Ties: whoever got there first ranks higher", "Упай тең болсо — эртерээк чогулткан жогору")}</p>
          {onPlay && (
            <button type="button" className="cx-cta" onClick={onPlay}>
              <span>{t("Играть", "Ұпай жинау", "Play", "Ойноо")}</span><span>▶</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
