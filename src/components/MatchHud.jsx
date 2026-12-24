import { useEffect, useState } from "react";
import { Camera, Pause, Volume2, VolumeX } from "lucide-react";
import { makeLangT } from "../app/i18n.js";
import { MatchMoment } from "./MatchMoment.jsx";
import { SettingsControls } from "./SettingsControls.jsx";

const isTouchDevice = navigator.maxTouchPoints > 0;

export function MatchHud({
  settings,
  prefs,
  hud,
  feedbackEnabled,
  onRestart,
  onQuitMatch,
  onSetPaused,
  onCycleCamera,
  onToggleFeedback,
  onSettingChange
}) {
  const [paused, setPausedState] = useState(false);
  const [showInGameSettings, setShowInGameSettings] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  useEffect(() => {
    onSetPaused?.(paused);
  }, [paused]);

  const staminaPct = Math.round((hud.stamina ?? 1) * 100);
  const meterMode = hud.throwPower > 0 ? "throw" : hud.mountedContest ? "tug" : "stamina";
  const activePct =
    meterMode === "throw" ? Math.round(hud.throwPower * 100)
    : meterMode === "tug" ? Math.round(hud.tugPower * 100)
    : staminaPct;

  function handlePause() { setPausedState(true); setShowInGameSettings(false); setShowExitConfirm(false); }
  function handleResume() { setPausedState(false); setShowInGameSettings(false); setShowExitConfirm(false); }
  function handleQuit() { setPausedState(false); setShowInGameSettings(false); setShowExitConfirm(false); onQuitMatch?.(); }

  const t = makeLangT(prefs.lang ?? "ru");
  const isTraining = settings.modeId === "training";
  const isOnline = Boolean(settings.onlineMatchId);

  const playerHoldsSerke = hud.carry?.startsWith("Удерживай") || hud.carry?.startsWith("Сила");

  const serkeText = playerHoldsSerke
    ? t("Серке у тебя", "Серке сенде", "You have the serke", "Серке сенде")
    : hud.serkeTeam === "blue"
      ? t("Серке у синих", "Серке көктерде", "Blue has the serke", "Серке көктөрдө")
      : hud.serkeTeam === "red"
        ? t("Серке у красных", "Серке қызылдарда", "Red has the serke", "Серке кызылдарда")
        : t("Серке свободно", "Серке бос", "Serke is loose", "Серке бош");
  const lastSeconds = !isTraining && /^00:[0-2]\d$/.test(hud.timer);

  const goalLabel = settings.goalType === "kazan"
    ? t("Казан", "Қазан", "Kazan")
    : t("Круг", "Шеңбер", "Circle");

  return (
    <section className="hud" aria-label="Match status">
      <div className="hb">
        <div className="hb-bug">
          <span className={`hb-time${lastSeconds ? " hot" : ""}`}>{hud.timer}</span>
          <span className={`hb-team blue${hud.playerTeam === "blue" ? " mine" : ""}`}>{t("Синие", "Көктер", "Blue", "Көктөр")}</span>
          <b className="blue">{hud.blue}</b>
          <b className="red">{hud.red}</b>
          <span className={`hb-team red${hud.playerTeam === "red" ? " mine" : ""}`}>{t("Красные", "Қызылдар", "Red", "Кызылдар")}</span>
        </div>
        <div className={`hb-serke ${hud.serkeTeam ?? "loose"}`}>
          <i />
          <span>{serkeText}</span>
          {hud.serkeDistance > 0 && <em>{Math.round(hud.serkeDistance)} {t("м", "м", "m", "м")}</em>}
        </div>
        <div className="hb-buttons">
          <button type="button" onClick={onCycleCamera} aria-label={t("Камера", "Камера", "Camera")}><Camera size={19} strokeWidth={2.2} /></button>
          <button type="button" onClick={onToggleFeedback} aria-label={t("Звук", "Дыбыс", "Sound", "Үн")} aria-pressed={feedbackEnabled}>
            {feedbackEnabled ? <Volume2 size={19} strokeWidth={2.2} /> : <VolumeX size={19} strokeWidth={2.2} />}
          </button>
          <button type="button" onClick={handlePause} aria-label={t("Пауза", "Үзіліс", "Pause", "Тыныгуу")}><Pause size={19} strokeWidth={2.6} /></button>
        </div>
      </div>

      {!paused && <MatchMoment moment={hud.moment} t={t} />}

      {/* ── Duel mode indicator ── */}
      {hud.duelMode && !hud.contestActive && !hud.moment && (
        <div className="nh-duel-wrap">
          <div className="nh-duel-label">{t("Жекпе-жек", "Жекпе-жек", "Duel")}</div>
          <div className={`nh-duel-position${hud.duelPositionLead ? ` nh-duel-${hud.duelPositionLead}` : " nh-duel-neutral"}`}>
            {hud.serkeCarriedBy === "opponent"
              ? t("Догони и отбери", "Қуып жетіп, тартып ал", "Catch up and steal")
              : hud.serkeCarriedBy === "own"
              ? t("Вывози из круга", "Шеңберден алып шық", "Carry it out of the circle")
              : hud.duelPositionLead === "blue"
              ? t("Синие в позиции", "Көк орында", "Blue in position")
              : hud.duelPositionLead === "red"
              ? t("Красные в позиции", "Қызыл орында", "Red in position")
              : t("Борьба за позицию", "Орын үшін күрес", "Fighting for position")}
          </div>
        </div>
      )}

      {/* ── Contest bar ── */}
      {hud.contestActive && (
        <div className="nh-contest-wrap">
          <div className="nh-contest-label">
            {hud.contestMode === "mounted"
              ? t("Тянут серке", "Серке тартысы", "Tug of serke")
              : hud.contestLifter === "player"
              ? t("Поднимаешь серке!", "Серкені көтеріп жатырсың!", "Lifting the serke!")
              : hud.contestLifter === "opponent"
              ? t("Соперник поднимает — тесни!", "Қарсылас көтеріп жатыр — ығыстыр!", "Opponent is lifting — push!")
              : t("Оттесни соперника", "Қарсыласты ығыстыр", "Push the opponent off")}
          </div>
          <div className="nh-contest-tug">
            <div className="nh-ct-blue" />
            <div className="nh-ct-red" />
            <div
              className="nh-ct-thumb"
              style={{ left: `${((hud.contestProgress ?? 0) + 1) / 2 * 100}%` }}
            />
          </div>
          <div className="nh-contest-timer-bar">
            <div
              className="nh-contest-timer-fill"
              style={{
                width: `${(hud.contestFill ?? 0) * 100}%`
              }}
            />
          </div>
          <div className="nh-rhythm-row">
            <div
              className="nh-rhythm-beat"
              style={{
                opacity: Math.max(0, 1 - (hud.contestBeatPhase ?? 0) * 2.2),
                transform: `scale(${1 + (hud.contestBeatPhase ?? 0) * 0.55})`,
              }}
            />
            {hud.rhythmFeedback === "perfect" && (
              <span className="nh-rhythm-fb nh-rhythm-perfect">
                {t("ИДЕАЛЬНО", "КЕРЕМЕТ", "PERFECT")}
              </span>
            )}
            {hud.rhythmFeedback === "good" && (
              <span className="nh-rhythm-fb nh-rhythm-good">
                {t("ХОРОШО", "ЖАҚСЫ", "GOOD")}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── Bottom strip ── */}
      <div className="nh-bottom">
        {!isTouchDevice && (
          <div className="nh-actions">
            {hud.grabBlocked && (
              <div className="nh-grab-hint">{t("Замедли лошадь", "Жылдамдықты азайт", "Slow down")}</div>
            )}
            <button className={`nh-action-btn nh-action-amber${hud.grabBlocked ? " nh-action-blocked" : ""}`} type="button">
              <span className="nh-action-amber-icon" />
              {hud.contestActive
                ? hud.contestMode === "mounted"
                  ? t("Тяни в ритм", "Ырғақпен тарт", "Pull in rhythm")
                  : t("Тесни в ритм", "Ырғақпен ығыстыр", "Push in rhythm")
                : hud.throwPower > 0
                ? hud.throwOnTarget
                  ? t("Отпускай!", "Жібер!", "Release!")
                  : t("Целься…", "Көзде…", "Aim…")
                : playerHoldsSerke
                ? t("Бросить", "Лақтыру", "Throw")
                : hud.serkeCarriedBy === "opponent"
                ? t("Отобрать серке", "Серкені тартып алу", "Steal serke")
                : t("Поднять серке", "Серкені көтеру", "Pick up")}
              <kbd className="nh-action-key">Space</kbd>
            </button>
            <div className="nh-actions-row2">
              <button className="nh-action-btn nh-action-dark" type="button">
                {t("Рывок", "Ұмтылу", "Dash")}
                {hud.bodyCheckCooldown > 0 && (
                  <span className="nh-action-cooldown">
                    {(hud.bodyCheckCooldown * 1.45).toFixed(1)}с
                  </span>
                )}
                <kbd className="nh-action-key">E</kbd>
              </button>
              <div className="nh-stamina-circle-wrap">
                <svg className="nh-stamina-svg" viewBox="0 0 62 62" width="62" height="62">
                  <circle className="nh-sc-track" cx="31" cy="31" r="26" />
                  <circle
                    className={`nh-sc-fill${meterMode === "throw" ? " throw" : meterMode === "tug" ? " tug" : ""}`}
                    cx="31" cy="31" r="26"
                    strokeDasharray={`${activePct * 1.634} 163.4`}
                  />
                </svg>
                <span className="nh-stamina-pct">{activePct}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {paused && (
        <div className="nh-overlay pm-overlay">
          <div className={`pm${showInGameSettings ? " pm--settings" : ""}`} role="dialog" aria-modal="true">
            {showExitConfirm ? (
              <>
                <h2>{t("Выйти из матча?", "Матчтан шығасың ба?", "Leave the match?", "Матчтан чыгасыңбы?")}</h2>
                <p>{isTraining
                  ? t("Тренировка закончится.", "Жаттығу аяқталады.", "The training will end.", "Машыгуу бүтөт.")
                  : t("Награды за этот матч не будет.", "Бұл матч үшін сыйлық берілмейді.", "You get no reward for this match.", "Бул матч үчүн сыйлык берилбейт.")}</p>
                <button className="qm-play" type="button" onClick={() => setShowExitConfirm(false)}>{t("Остаться", "Қалу", "Stay", "Калуу")}</button>
                <button className="btn-line btn-line--danger" type="button" onClick={handleQuit}>{t("Выйти в меню", "Мәзірге шығу", "Leave to menu", "Менюга чыгуу")}</button>
              </>
            ) : showInGameSettings ? (
              <>
                <header className="sh">
                  <button type="button" className="sh-back" onClick={() => setShowInGameSettings(false)} aria-label={t("Назад", "Артқа", "Back", "Артка")}>‹</button>
                  <h2>{t("Настройки", "Баптаулар", "Settings", "Жөндөөлөр")}</h2>
                </header>
                <div className="pm-scroll"><SettingsControls settings={prefs} t={t} onChange={onSettingChange} /></div>
              </>
            ) : (
              <>
                <h2>{isOnline ? t("Меню", "Мәзір", "Menu", "Меню") : t("Пауза", "Үзіліс", "Pause", "Тыныгуу")}</h2>
                {isOnline && <p>{t("Матч с друзьями не останавливается.", "Достармен матч тоқтамайды.", "A match with friends does not stop.", "Достор менен матч токтобойт.")}</p>}
                <p>{hud.blue}:{hud.red} · {hud.timer} · {settings.teamSize}×{settings.teamSize} · {goalLabel}</p>
                <button className="qm-play" type="button" onClick={handleResume}>{t("Продолжить", "Жалғастыру", "Resume", "Улантуу")}</button>
                <div className="pm-pair">
                  <button className="btn-line" type="button" onClick={() => setShowInGameSettings(true)}>{t("Настройки", "Баптаулар", "Settings", "Жөндөөлөр")}</button>
                  <button className="btn-line" type="button" onClick={() => setShowExitConfirm(true)}>{t("Выйти", "Шығу", "Leave", "Чыгуу")}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
