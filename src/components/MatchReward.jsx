import { useState, useEffect } from "react";
import { Star, Target, Sword } from "lucide-react";
import { ShareResult } from "./ShareResult.jsx";

function getLang() {
  try { return localStorage.getItem("kokpar_lang") || "ru"; } catch { return "ru"; }
}

function t(ru, kz, en, ky) {
  const lang = getLang();
  if (lang === "ky") return ky ?? kz ?? ru;
  if (lang === "kz") return kz ?? ru;
  if (lang === "en") return en ?? ru;
  return ru;
}

export function MatchReward({ reward, onRestart, onLobby, riderName = "" }) {
  const [showShare, setShowShare] = useState(false);
  const [animScore, setAnimScore] = useState({ blue: 0, red: 0 });
  const [showStats, setShowStats] = useState(false);

  useEffect(() => {
    if (!reward) return;
    setAnimScore({ blue: 0, red: 0 });
    setShowStats(false);
    let countId = null;
    const t1 = setTimeout(() => {
      const steps = 12;
      let i = 0;
      countId = setInterval(() => {
        i++;
        const p = i / steps;
        setAnimScore({
          blue: Math.round(reward.scoreBlue * p),
          red: Math.round(reward.scoreRed * p),
        });
        if (i >= steps) clearInterval(countId);
      }, 60);
    }, 180);
    const t2 = setTimeout(() => setShowStats(true), 600);
    return () => { clearTimeout(t1); clearTimeout(t2); clearInterval(countId); };
  }, [reward]);

  if (!reward) return null;

  const { won, draw, scoreBlue, scoreRed, teamSide, playerGoals, playerSteals, playerContestsWon, xpGain, coinsGain, dailyBonusCoins, leveledUp, newLevel, horseName } = reward;

  return (
    <>
    <div className="mr-overlay" role="dialog" aria-modal="true" aria-label={t("Итоги матча", "Матч нәтижесі", "Match Results")}>
      <div className="mr-card">
        <div className="mr-top">
          <div className="mr-outcome-badge" data-won={won ? "true" : "false"}>
            {won
              ? t("ПОБЕДА", "ЖЕҢІС", "VICTORY")
              : draw
              ? t("НИЧЬЯ", "ТЕҢ ОЙЫН", "DRAW")
              : t("ПОРАЖЕНИЕ", "ЖЕҢІЛІС", "DEFEAT")
            }
          </div>

          <div className="mr-score-row">
            <div className={`mr-score-team mr-score-team--blue${teamSide === "blue" ? " mr-score-team--active" : ""}`}>
              {animScore.blue}
            </div>
            <div className="mr-score-sep">{t("vs", "vs", "vs")}</div>
            <div className={`mr-score-team mr-score-team--red${teamSide === "red" ? " mr-score-team--active" : ""}`}>
              {animScore.red}
            </div>
          </div>

          <div className="mr-score-labels">
            <span>{t("Синие", "Көк", "Blue")}</span>
            <span style={{ opacity: 0 }}>·</span>
            <span>{t("Красные", "Қызыл", "Red")}</span>
          </div>
        </div>

        <div className="mr-body" style={{ opacity: showStats ? 1 : 0, transform: showStats ? "none" : "translateY(8px)", transition: "opacity 0.35s ease, transform 0.35s ease" }}>
          <div className="mr-stats-panel">
            <div className="mr-stat-item">
              <span className="mr-stat-label"><Target size={13} strokeWidth={2.2} /> {t("Голы", "Голдер", "Goals")}</span>
              <span className="mr-stat-value">{playerGoals}</span>
            </div>
            <div className="mr-stat-item">
              <span className="mr-stat-label"><Sword size={13} strokeWidth={2.2} /> {t("Отборы", "Тартыстар", "Steals")}</span>
              <span className="mr-stat-value">{playerSteals}</span>
            </div>
            {(playerContestsWon ?? 0) > 0 && (
              <div className="mr-stat-item">
                <span className="mr-stat-label">⚔ {t("Борьбы", "Тартыс", "Contests")}</span>
                <span className="mr-stat-value">{playerContestsWon}</span>
              </div>
            )}
            <div className="mr-stat-item">
              <span className="mr-stat-label">{t("XP", "XP", "XP")}</span>
              <span className="mr-stat-value mr-stat-value--xp">+{xpGain}</span>
            </div>
            {(coinsGain ?? 0) > 0 && (
              <div className="mr-stat-item">
                <span className="mr-stat-label">⌾</span>
                <span className="mr-stat-value mr-stat-value--coins">+{coinsGain}</span>
              </div>
            )}
          </div>

          {dailyBonusCoins > 0 && (
            <div className="mr-daily-row">
              <span>🎁 {t("Ежедневный бонус", "Күнделікті бонус", "Daily bonus")}</span>
              <span className="mr-daily-val">+{dailyBonusCoins} ⌾</span>
            </div>
          )}

          <div className="mr-bond-row">
            <span className="mr-bond-text">{t(`Связь с ${horseName}`, `${horseName} байланысы`, `Bond with ${horseName}`)}</span>
            <span className="mr-bond-val">+1</span>
          </div>

          {leveledUp && (
            <div className="mr-levelup">
              <Star size={14} strokeWidth={2.5} />
              <span>{t(`${horseName} достиг уровня ${newLevel}!`, `${horseName} ${newLevel} деңгейге жетті!`, `${horseName} reached level ${newLevel}!`)}</span>
            </div>
          )}
        </div>

        <div className="mr-actions">
          <button className="mr-btn mr-btn--secondary" type="button" onClick={onLobby}>
            {t("В конюшню", "Қораға", "To Stable")}
          </button>
          <button
            className="mr-btn"
            type="button"
            onClick={() => setShowShare(true)}
            style={{
              border: "1px solid rgba(208,160,48,.5)",
              background: "rgba(208,160,48,.14)",
              color: "#f0c347",
            }}
          >
            ↗ {t("Поделиться", "Бөлісу", "Share")}
          </button>
          <button className="mr-btn mr-btn--primary" type="button" onClick={onRestart}>
            {t("Ещё раз", "Тағы рет", "Play again")}
          </button>
        </div>
      </div>
    </div>

    <ShareResult
      visible={showShare}
      onClose={() => setShowShare(false)}
      result={{
        won,
        draw,
        scoreBlue,
        scoreRed,
        goals: playerGoals ?? 0,
        tackles: playerSteals ?? 0,
        possession: reward.possession ?? 50,
        goalType: reward.goalType ?? "circle",
        teamSize: String(reward.teamSize ?? "3"),
        matchMinutes: reward.matchMinutes ?? 3,
      }}
      riderName={riderName}
      horseName={horseName ?? ""}
      t={t}
    />
    </>
  );
}
