import { useState } from "react";
import { makeLangT } from "../app/i18n.js";
import { ShareResult } from "./ShareResult.jsx";

/** The end of a match: who won, what the player did, what they earned, and one more go. */
export function MatchReward({ reward, onRestart, onLobby, riderName = "", lang, hostStartsNext = false }) {
  const [showShare, setShowShare] = useState(false);
  const t = makeLangT(lang);
  if (!reward) return null;

  const { won, draw, scoreBlue, scoreRed, teamSide, playerGoals, playerSteals, playerContestsWon, xpGain, coinsGain, dailyBonusCoins, leveledUp, newLevel, horseName } = reward;
  const outcome = won ? "win" : draw ? "draw" : "loss";
  const title = {
    win: t("Победа!", "Жеңіс!", "Victory!", "Жеңиш!"),
    draw: t("Ничья", "Тең ойын", "Draw", "Тең оюн"),
    loss: t("Поражение", "Жеңіліс", "Defeat", "Жеңилүү")
  }[outcome];
  const you = t("ты", "сен", "you", "сен");

  return (
    <>
      <div className={`res ${outcome}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="res-card">
          <div className="res-main">
            <h2>{title}</h2>
            <div className="res-score">
              <div><b className="blue">{scoreBlue}</b><span>{t("Синие", "Көктер", "Blue", "Көктөр")}{teamSide === "blue" && ` · ${you}`}</span></div>
              <div><b className="red">{scoreRed}</b><span>{t("Красные", "Қызылдар", "Red", "Кызылдар")}{teamSide === "red" && ` · ${you}`}</span></div>
            </div>
          </div>

          <div className="res-side">
            <dl className="res-stats">
              <div><dt>{t("Голы", "Голдар", "Goals", "Голдор")}</dt><dd>{playerGoals ?? 0}</dd></div>
              <div><dt>{t("Отборы", "Тартып алу", "Steals", "Тартып алуу")}</dt><dd>{playerSteals ?? 0}</dd></div>
              <div><dt>{t("Выиграно схваток", "Жеңген тартыс", "Fights won", "Жеңген тартыш")}</dt><dd>{playerContestsWon ?? 0}</dd></div>
            </dl>

            <ul className="res-gain">
              {(coinsGain ?? 0) > 0 && (
                <li>
                  <span>
                    {t("Монеты", "Монеталар", "Coins", "Тыйындар")}
                    {dailyBonusCoins > 0 && <small>{t(`${dailyBonusCoins} за первый матч дня`, `${dailyBonusCoins} күннің бірінші матчы үшін`, `${dailyBonusCoins} for the first match of the day`, `${dailyBonusCoins} күндүн биринчи матчы үчүн`)}</small>}
                  </span>
                  <b>+{coinsGain}<i className="coin" /></b>
                </li>
              )}
              <li>
                <span>
                  {t("Опыт коня", "Аттың тәжірибесі", "Horse experience", "Аттын тажрыйбасы")}
                  <small>{leveledUp
                    ? t(`${horseName}: новый уровень ${newLevel}!`, `${horseName}: жаңа деңгей ${newLevel}!`, `${horseName}: new level ${newLevel}!`, `${horseName}: жаңы деңгээл ${newLevel}!`)
                    : horseName}</small>
                </span>
                <b>+{xpGain}</b>
              </li>
            </ul>

            {hostStartsNext
              ? <p className="res-wait">{t("Новый матч запускает создатель комнаты", "Жаңа матчты бөлме иесі бастайды", "The room owner starts the next match", "Жаңы матчты бөлмө ээси баштайт")}</p>
              : <button className="qm-play" type="button" onClick={onRestart}>{t("Ещё раз", "Тағы бір рет", "Play again", "Дагы бир жолу")}</button>}
            <div className="pm-pair">
              <button className="btn-line" type="button" onClick={onLobby}>{t("В меню", "Мәзірге", "To menu", "Менюга")}</button>
              <button className="btn-line" type="button" onClick={() => setShowShare(true)}>{t("Поделиться", "Бөлісу", "Share", "Бөлүшүү")}</button>
            </div>
          </div>
        </div>
      </div>

      <ShareResult
        visible={showShare}
        onClose={() => setShowShare(false)}
        result={{
          won, draw, scoreBlue, scoreRed,
          goals: playerGoals ?? 0,
          tackles: playerSteals ?? 0,
          possession: reward.possession ?? 50,
          goalType: reward.goalType ?? "circle",
          teamSize: String(reward.teamSize ?? "3"),
          matchMinutes: reward.matchMinutes ?? 3
        }}
        riderName={riderName}
        horseName={horseName ?? ""}
        t={t}
      />
    </>
  );
}
