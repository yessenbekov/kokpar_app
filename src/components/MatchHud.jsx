import { useEffect, useState } from "react";
import { Camera, Volume2, VolumeX } from "lucide-react";

const isTouchDevice = navigator.maxTouchPoints > 0;

export function MatchHud({
  settings,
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

  const [sfxVol, setSfxVol] = useState(settings.sfxVol ?? 78);
  const [musicVol, setMusicVol] = useState(settings.musicVol ?? 42);
  const [vibration, setVibration] = useState(settings.vibration ?? true);
  const [cameraModeSt, setCameraModeSt] = useState(settings.cameraMode ?? "back");
  const [leftHand, setLeftHand] = useState(settings.leftHand ?? false);
  const [hints, setHints] = useState(settings.hints ?? true);
  const [joystickSensitivity, setJoystickSensitivity] = useState(settings.joystickSensitivity ?? 50);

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

  function saveSetting(key, value) { onSettingChange?.(key, value); }

  const lang = settings.lang ?? "ru";
  function t(ru, kz, en) { return lang === "kz" ? kz : lang === "en" ? (en ?? ru) : ru; }

  const serkeLabel =
    hud.serkeTeam === "blue" ? t("Синие владеют", "Көктер иеленді", "Blue holds") :
    hud.serkeTeam === "red" ? t("Красные владеют", "Қызылдар иеленді", "Red holds") :
    t("Серке", "Серке", "Serke");

  const playerHoldsSerke = hud.carry?.startsWith("Удерживай") || hud.carry?.startsWith("Сила");

  const goalLabel = settings.goalType === "kazan"
    ? t("Казан", "Қазан", "Kazan")
    : t("Круг", "Шеңбер", "Circle");

  return (
    <section className="hud" aria-label="Match status">
      {/* ── Top bar ── */}
      <div className="nh-top">
        {/* Timer block */}
        <div className="nh-left-group">
          <div className="nh-timer-block">
            <div className="nh-timer">{hud.timer}</div>
            <div className="nh-timer-sub">{settings.teamSize}×{settings.teamSize} · {goalLabel}</div>
          </div>
          {/* Score block */}
          <div className="nh-score-block">
            <div className="nh-score-col">
              <span className="nh-score-pill nh-blue">{hud.blue}</span>
              <span className="nh-score-team">{t("Синие", "Көк", "Blue")}</span>
            </div>
            <span className="nh-score-colon">:</span>
            <div className="nh-score-col">
              <span className="nh-score-pill nh-red">{hud.red}</span>
              <span className="nh-score-team">{t("Красные", "Қызыл", "Red")}</span>
            </div>
          </div>
        </div>

        {/* Serke possession tracker */}
        <div className="nh-serke-track">
          <div className="nh-serke-top-row">
            <span className="nh-serke-label">
              <span className={`nh-serke-diamond${!hud.serkeTeam ? " active" : hud.serkeTeam === "blue" ? " blue-hold" : " red-hold"}`} />
              {serkeLabel}
            </span>
            {hud.serkeDistance > 0 && (
              <span className="nh-serke-distance">{Math.round(hud.serkeDistance)} {t("м", "м", "m")}</span>
            )}
          </div>
          <div className="nh-serke-bar">
            <div className={`nh-seg nh-seg-blue${hud.serkeTeam === "blue" ? " nh-seg-glow" : ""}`} style={{ flex: hud.blueScore ?? 50 }} />
            <div className={`nh-seg nh-seg-gold${!hud.serkeTeam ? " nh-seg-glow" : ""}`} />
            <div className={`nh-seg nh-seg-red${hud.serkeTeam === "red" ? " nh-seg-glow" : ""}`} style={{ flex: hud.redScore ?? 50 }} />
          </div>
          <div className="nh-possession-row">
            <span>{t("Владение", "Иелену", "Poss.")} {hud.blueScore ?? 50}%</span>
            <span>{hud.redScore ?? 50}%</span>
          </div>
        </div>

        {/* Icon buttons + Пауза + Выход */}
        <div className="nh-icons-wrap">
          <div className="nh-icons">
            <button className="nh-icon-btn" type="button" onClick={onCycleCamera} aria-label={t("Камера", "Камера", "Camera")}>
              <Camera size={16} strokeWidth={2.2} />
            </button>
            <button className="nh-icon-btn" type="button" onClick={onToggleFeedback} aria-label={t("Звук", "Дыбыс", "Sound")}>
              {feedbackEnabled ? <Volume2 size={16} strokeWidth={2.2} /> : <VolumeX size={16} strokeWidth={2.2} />}
            </button>
            <button className="nh-icon-btn nh-pause-icon-mobile" type="button" onClick={handlePause} aria-label={t("Пауза", "Үзіліс", "Pause")}>
              <span className="nh-pause-icon-bars"><span /><span /></span>
            </button>
          </div>
          <button className="nh-pause-top-btn" type="button" onClick={handlePause} aria-label={t("Пауза", "Үзіліс", "Pause")}>
            <span className="nh-pause-bars"><span /><span /></span>
            {t("Пауза", "Үзіліс", "Pause")}
          </button>
          <button className="nh-exit-top-btn" type="button" onClick={handlePause} aria-label={t("Выход", "Шығу", "Exit")}>
            {t("Выход", "Шығу", "Exit")}
          </button>
        </div>
      </div>

      {/* ── Duel mode indicator ── */}
      {hud.duelMode && !hud.contestActive && (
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

      {/* ── Pause overlay ── */}
      {paused && !showInGameSettings && (
        <div className="nh-overlay">
          <div className="nh-pause-panels">
            <div className="nh-pause-menu">
              <div className="nh-pause-header">
                <span className="nh-pause-icon-lg">⏸</span>
                <span className="nh-pause-title">{t("Пауза", "Үзіліс", "Pause")}</span>
              </div>
              <p className="nh-pause-subtitle">{settings.teamSize}×{settings.teamSize} · {goalLabel.toUpperCase()} · {hud.timer}</p>
              <div className="nh-pause-score-row">
                <span className="nh-pause-score-pill nh-blue">{hud.blue}</span>
                <span className="nh-score-colon">:</span>
                <span className="nh-pause-score-pill nh-red">{hud.red}</span>
              </div>
              <button className="nh-pause-btn nh-pause-amber" type="button" onClick={handleResume}>
                {t("Продолжить", "Жалғастыру", "Resume")}
              </button>
              <div className="nh-pause-grid">
                <button className="nh-pause-grid-btn" type="button" onClick={() => setShowInGameSettings(true)}>
                  {t("Настройки", "Баптаулар", "Settings")}
                </button>
                <button className="nh-pause-grid-btn" type="button" onClick={onCycleCamera}>
                  {t("Камера", "Камера", "Camera")}
                </button>
              </div>
              <button className="nh-pause-btn nh-pause-red" type="button" onClick={() => setShowExitConfirm(true)}>
                {t("Покинуть матч", "Матчтан шығу", "Quit Match")}
              </button>
            </div>
            {showExitConfirm && (
              <div className="nh-exit-confirm">
                <span className="nh-exit-status">{t("ПОДТВЕРЖДЕНИЕ", "РАСТАУ", "CONFIRM")}</span>
                <div className="nh-exit-title">{t("Выйти из матча?", "Матчтан шығу?", "Quit Match?")}</div>
                <p className="nh-exit-sub">{t("Матч зачтётся как поражение, награда за раунд не начислится.", "Матч жеңіліс деп есептеледі, раунд сыйлығы берілмейді.", "The match counts as a loss. Round reward won't be awarded.")}</p>
                <button className="nh-exit-confirm-btn nh-exit-stay" type="button" onClick={() => setShowExitConfirm(false)}>
                  {t("Остаться", "Қалу", "Stay")}
                </button>
                <button className="nh-exit-confirm-btn nh-exit-quit" type="button" onClick={handleQuit}>
                  {t("Выйти в меню", "Менюге шығу", "Exit to Menu")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── In-game settings overlay ── */}
      {paused && showInGameSettings && (
        <div className="nh-overlay">
          <div className="nh-pause-panels">
            <div className="nh-pause-menu nh-pause-menu--settings">
              <div className="nh-settings-header">
                <button type="button" className="nh-settings-back" onClick={() => setShowInGameSettings(false)}>‹</button>
                <span className="nh-pause-title">{t("Настройки", "Баптаулар", "Settings")}</span>
              </div>

              <div className="nh-settings-body">
                <div className="settings-section-label">{t("Звук", "Дыбыс", "Sound")}</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Эффекты", "Эффекттер", "Effects")}</span>
                    <input type="range" className="settings-slider" min={0} max={100} value={sfxVol}
                      style={{ "--fill": `${sfxVol}%` }}
                      onChange={(e) => { const v = Number(e.target.value); setSfxVol(v); saveSetting("sfxVol", v); }} />
                    <span className="settings-row-val">{sfxVol}%</span>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Музыка", "Музыка", "Music")}</span>
                    <input type="range" className="settings-slider" min={0} max={100} value={musicVol}
                      style={{ "--fill": `${musicVol}%` }}
                      onChange={(e) => { const v = Number(e.target.value); setMusicVol(v); saveSetting("musicVol", v); }} />
                    <span className="settings-row-val">{musicVol}%</span>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Вибрация", "Діріл", "Vibration")}</span>
                    <button type="button" className={`settings-toggle${vibration ? " on" : ""}`}
                      onClick={() => { const v = !vibration; setVibration(v); saveSetting("vibration", v); }}>
                      <span className="settings-toggle-thumb" />
                    </button>
                  </div>
                </div>

                <div className="settings-section-label">{t("Управление", "Басқару", "Controls")}</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Камера", "Камера", "Camera")}</span>
                    <div className="settings-seg-sm">
                      <button type="button" className={`settings-seg-btn-sm${cameraModeSt === "tv" ? " active" : ""}`}
                        onClick={() => { setCameraModeSt("tv"); saveSetting("cameraMode", "tv"); }}>ТВ</button>
                      <button type="button" className={`settings-seg-btn-sm${cameraModeSt !== "tv" ? " active" : ""}`}
                        onClick={() => { setCameraModeSt("back"); saveSetting("cameraMode", "back"); }}>
                        {t("За спиной", "Артта", "Behind")}
                      </button>
                    </div>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Джойстик", "Джойстик", "Joystick")}</span>
                    <input type="range" className="settings-slider" min={10} max={100} value={joystickSensitivity}
                      style={{ "--fill": `${joystickSensitivity}%` }}
                      onChange={(e) => { const v = Number(e.target.value); setJoystickSensitivity(v); saveSetting("joystickSensitivity", v); }} />
                    <span className="settings-row-val">{joystickSensitivity}</span>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Левша", "Сол қол", "Left hand")}</span>
                    <button type="button" className={`settings-toggle${leftHand ? " on" : ""}`}
                      onClick={() => { const v = !leftHand; setLeftHand(v); saveSetting("leftHand", v); }}>
                      <span className="settings-toggle-thumb" />
                    </button>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Подсказки", "Кеңестер", "Hints")}</span>
                    <button type="button" className={`settings-toggle${hints ? " on" : ""}`}
                      onClick={() => { const v = !hints; setHints(v); saveSetting("hints", v); }}>
                      <span className="settings-toggle-thumb" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
