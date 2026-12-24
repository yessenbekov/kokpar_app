export function TouchControls({
  joystick,
  joystickRef,
  onJoystickStart,
  onJoystickMove,
  onJoystickRelease,
  onActionPress,
  onActionRelease,
  onBodyCheck,
  bodyCheckActive,
  bodyCheckCooldown,
  bodyCheckReady,
  holdsSerke,
  opponentHoldsSerke,
  contestMode,
  throwState,
  lang
}) {
  const t = (ru, kz, en) => lang === "kz" || lang === "ky" ? kz : lang === "en" ? (en ?? ru) : ru;
  const actionLabel = contestMode
    ? contestMode === "mounted" ? t("Тяни", "Тарт", "Pull") : t("Тесни", "Ығыстыр", "Push")
    : throwState
    ? throwState === "ready" ? t("Отпускай!", "Жібер!", "Release!") : t("Целься…", "Көзде…", "Aim…")
    : holdsSerke
    ? t("Бросить", "Лақтыру", "Throw")
    : opponentHoldsSerke
      ? t("Отобрать", "Тартып алу", "Steal")
      : t("Поднять", "Көтеру", "Pick up");
  return (
    <section className="touch-controls" aria-label="Сенсорное управление">
      <div
        className={joystick.active ? "touch-joystick active" : "touch-joystick"}
        ref={joystickRef}
        aria-label="Джойстик движения"
        role="application"
        style={{ "--stick-x": joystick.x, "--stick-z": joystick.z }}
        onPointerDown={onJoystickStart}
        onPointerMove={(event) => { if (joystick.active) onJoystickMove(event); }}
        onPointerUp={onJoystickRelease}
        onPointerCancel={onJoystickRelease}
        onLostPointerCapture={onJoystickRelease}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="touch-stick-base" />
        <span className="touch-stick-knob" />
      </div>

      <div className="touch-action-wrap">
        <button
          className={`touch-btn-dash${bodyCheckActive ? " active" : ""}${(!bodyCheckActive && !bodyCheckReady) ? " cooldown" : ""}`}
          type="button"
          aria-label={t("Рывок", "Ұмтылу", "Dash")}
          onPointerDown={onBodyCheck}
          onContextMenu={(event) => event.preventDefault()}
        >
          <span className="touch-btn-dash-label">{t("Рывок", "Ұмтылу", "Dash")}</span>
          {bodyCheckCooldown > 0 && (
            <span className="touch-btn-dash-cd">{(bodyCheckCooldown * 1.45).toFixed(1)}с</span>
          )}
        </button>
        <button
          className="touch-btn-serke"
          type="button"
          aria-label={actionLabel}
          onPointerDown={onActionPress}
          onPointerUp={onActionRelease}
          onPointerCancel={onActionRelease}
          onLostPointerCapture={onActionRelease}
          onContextMenu={(event) => event.preventDefault()}
        >
          <span className="touch-btn-serke-diamond" />
          <span className="touch-btn-serke-label">
            {actionLabel}
          </span>
        </button>
      </div>
    </section>
  );
}
