import { useState } from "react";
import {
  CONTEST_DAILY_LIMIT,
  CONTEST_DIFFICULTIES,
  CONTEST_PRIZE,
  getSeasonInfo,
  readLastDifficulty,
  saveLastDifficulty,
} from "../app/contestStore.js";

function difficultyLabel(diff, t) {
  return t(diff.label, diff.labelKz, diff.labelEn, diff.labelKy);
}

// Плашка конкурса на главном экране
export function ContestBanner({ t, lang, signedIn, status, onOpen }) {
  const season = getSeasonInfo(lang);
  const hasRank = signedIn && status?.rank;

  return (
    <button type="button" className="cx-banner" onClick={onOpen}>
      <span className="cx-banner-main">
        <span className="cx-banner-tags">
          <span className="cx-live"><i />LIVE</span>
          <span className="cx-ribbon">{t("Конкурс 1×1", "Конкурс 1×1", "Contest 1×1", "Конкурс 1×1")}</span>
        </span>
        <span className="cx-banner-sub">
          {season.monthName} · <em>{t(`ещё ${season.daysLeft} дн`, `${season.daysLeft} күн қалды`, `${season.daysLeft} days left`, `${season.daysLeft} күн калды`)}</em>
        </span>
      </span>
      <span className="cx-banner-side">
        {hasRank ? (
          <>
            <span className="cx-label">{t("Ваше место", "Сенің орның", "Your rank", "Сенин ордуң")}</span>
            <span className="cx-banner-rank">#{status.rank}</span>
            <span className="cx-banner-pts">{status.points} {t("очк.", "ұп.", "pts", "упай")} ›</span>
          </>
        ) : (
          <>
            <span className="cx-label">{signedIn ? t("Место пока свободно", "Орын бос", "Spot is open", "Орун бош") : t("Нужен аккаунт", "Аккаунт керек", "Account needed", "Аккаунт керек")}</span>
            <span className="cx-banner-cta">{signedIn ? t("Будь первым ›", "Бірінші бол ›", "Be first ›", "Биринчи бол ›") : t("Войти ›", "Кіру ›", "Sign in ›", "Кирүү ›")}</span>
          </>
        )}
      </span>
    </button>
  );
}

// Окно конкурса: статус игрока, выбор сложности, старт
export function ContestSheet({ t, lang, signedIn, status, onClose, onStart, onLogin, onLeaderboard }) {
  const [difficulty, setDifficulty] = useState(readLastDifficulty);
  const season = getSeasonInfo(lang);
  const today = status?.today ?? 0;
  const limitReached = signedIn && today >= CONTEST_DAILY_LIMIT;
  const prize = CONTEST_PRIZE ? t(CONTEST_PRIZE.ru, CONTEST_PRIZE.kz, CONTEST_PRIZE.en, CONTEST_PRIZE.ky) : "";

  function pick(key) {
    setDifficulty(key);
    saveLastDifficulty(key);
  }

  return (
    <div className="cx-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cx-sheet" role="dialog" aria-modal="true">
        <div className="cx-head">
          <span className="cx-head-title">{t("Конкурс 1×1", "Конкурс 1×1", "Contest 1×1", "Конкурс 1×1")} · {season.monthName}</span>
          <button type="button" className="cx-close" onClick={onClose} aria-label={t("Закрыть", "Жабу", "Close", "Жабуу")}>✕</button>
        </div>

        <div className="cx-body">
          {signedIn ? (
            <>
              <div className="cx-stats">
                <div><span className="cx-label">{t("Место", "Орын", "Rank", "Орун")}</span><b className="cx-gold">{status?.rank ? `#${status.rank}` : "—"}</b></div>
                <div><span className="cx-label">{t("Очки", "Ұпай", "Points", "Упай")}</span><b>{status?.points ?? 0}</b></div>
                <div><span className="cx-label">{t("Осталось", "Қалды", "Left", "Калды")}</span><b>{season.daysLeft} <small>{t("дн", "күн", "d", "күн")}</small></b></div>
              </div>
              <div className="cx-hint-row">
                <span>
                  {status?.gap
                    ? t(`До #${status.rank - 1} не хватает `, `#${status.rank - 1} орынға `, `To reach #${status.rank - 1}: `, `#${status.rank - 1} орунга `)
                    : status?.rank === 1
                      ? t("Вы лидер — удержите место", "Сен көшбасшысың — орныңды сақта", "You lead — hold on", "Сен лидерсиң — ордуңду сакта")
                      : t("Выиграйте матч — и вы в таблице", "Матчты жең — кестеге кіресің", "Win a match to get on the board", "Матчты жең — таблицага киресиң")}
                  {status?.gap ? <b>{t(`${status.gap} очк.`, `${status.gap} ұпай керек`, `${status.gap} pts`, `${status.gap} упай керек`)}</b> : null}
                </span>
                {prize && <span>{t("Приз", "Жүлде", "Prize", "Сыйлык")}: <b className="cx-gold">{prize}</b></span>}
              </div>
            </>
          ) : (
            <div className="cx-auth">
              <p>{t("Участвовать могут только игроки с аккаунтом — так очки не потеряются.", "Тек аккаунты бар ойыншылар қатыса алады — ұпайлар жоғалмайды.", "You need an account to take part — so your points are saved.", "Аккаунту бар оюнчулар гана катыша алат.")}</p>
              <button type="button" className="cx-cta" onClick={onLogin}>
                <span>{t("Войти / Регистрация", "Кіру / Тіркелу", "Sign in / Sign up", "Кирүү / Катталуу")}</span><span>▶</span>
              </button>
            </div>
          )}

          <div className="cx-label cx-section">{t("Сложность", "Қиындық", "Difficulty", "Кыйынчылык")}</div>
          <div className="cx-seg" role="radiogroup">
            {CONTEST_DIFFICULTIES.map((diff) => (
              <button
                key={diff.key}
                type="button"
                role="radio"
                aria-checked={difficulty === diff.key}
                className={`cx-seg-btn${difficulty === diff.key ? " is-on" : ""}${diff.key === "imba" ? " is-imba" : ""}`}
                onClick={() => pick(diff.key)}
              >
                <b>+{diff.points}</b>
                <span>{difficultyLabel(diff, t)}</span>
              </button>
            ))}
          </div>
          <p className="cx-rules">
            {t(
              `1×1 против ИИ · казан. Очки — только за победу. В зачёт идут до ${CONTEST_DAILY_LIMIT} побед в день`,
              `ЖИ-ға қарсы 1×1 · қазан. Ұпай тек жеңіс үшін. Күніне ${CONTEST_DAILY_LIMIT} жеңіске дейін есептеледі`,
              `1v1 vs AI · kazan. Points for wins only. Up to ${CONTEST_DAILY_LIMIT} wins a day count`,
              `ЖИге каршы 1×1 · казан. Упай жеңиш үчүн гана. Күнүнө ${CONTEST_DAILY_LIMIT} жеңишке чейин эсептелет`
            )}
            {signedIn && <> · <b>{t("сегодня", "бүгін", "today", "бүгүн")} {Math.min(today, CONTEST_DAILY_LIMIT)}/{CONTEST_DAILY_LIMIT}</b></>}
          </p>

          {signedIn && (
            <button type="button" className="cx-cta" onClick={() => onStart(difficulty)}>
              <span>{limitReached ? t("Играть без очков", "Ұпайсыз ойнау", "Play for fun", "Упайсыз ойноо") : t("Начать", "Бастау", "Start", "Баштоо")}</span><span>▶</span>
            </button>
          )}
          <button type="button" className="cx-secondary" onClick={onLeaderboard}>
            {t("Таблица лидеров", "Көшбасшылар кестесі", "Leaderboard", "Лидерлер таблицасы")}
          </button>
        </div>
      </div>
    </div>
  );
}
