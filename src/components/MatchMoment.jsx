import { useEffect, useRef, useState } from "react";

/** The big words of the match: countdown, go, goal, last seconds. */
export function MatchMoment({ moment, t }) {
  const [go, setGo] = useState(false);
  const lastKind = useRef(null);

  useEffect(() => {
    const started = lastKind.current === "countdown" && moment?.kind !== "countdown";
    lastKind.current = moment?.kind ?? null;
    if (!started) return undefined;
    setGo(true);
    const timer = setTimeout(() => setGo(false), 900);
    return () => clearTimeout(timer);
  }, [moment?.kind]);

  if (moment?.kind === "waiting") {
    return <div className="mm mm--small" role="status"><span className="mm-title">{t("Ждём остальных игроков", "Қалған ойыншыларды күтеміз", "Waiting for the other players", "Калган оюнчуларды күтөбүз")}</span></div>;
  }

  if (moment?.kind === "host_away") {
    return <div className="mm mm--small" role="status"><span className="mm-title">{t("Создатель комнаты свернул игру, ждём", "Бөлме иесі ойынды жасырды, күтеміз", "The room owner switched away, waiting", "Бөлмө ээси оюнду жашырды, күтөбүз")}</span></div>;
  }

  if (moment?.kind === "countdown") {
    return (
      <div className="mm" role="status">
        <span className="mm-count" key={moment.count}>{moment.count}</span>
        <span className="mm-sub">{moment.out
          ? t("Аут, серке снова в центре", "Аут, серке қайта ортада", "Out, the serke is back in the centre", "Аут, серке кайра ортодо")
          : t("Приготовься", "Дайындал", "Get ready", "Даярдан")}</span>
      </div>
    );
  }

  if (moment?.kind === "goal") {
    const title = moment.human
      ? t("Твой гол!", "Сенің голың!", "You scored!", "Сенин голуң!")
      : moment.own
        ? t("Гол!", "Гол!", "Goal!", "Гол!")
        : t("Нам забили", "Бізге гол соқты", "They scored", "Бизге гол киргизишти");
    return (
      <div className={`mm mm--goal ${moment.team}`} role="status">
        <span className="mm-title">{title}</span>
        <span className="mm-sub">
          {moment.blue}:{moment.red}{moment.scorer && !moment.human ? ` · ${moment.scorer}` : ""}
        </span>
      </div>
    );
  }

  if (go) return <div className="mm" role="status"><span className="mm-title">{t("Вперёд!", "Алға!", "Go!", "Алга!")}</span></div>;

  if (moment?.kind === "final") {
    return <div className="mm mm--small" role="status"><span className="mm-title">{t("Последние 30 секунд", "Соңғы 30 секунд", "Last 30 seconds", "Акыркы 30 секунд")}</span></div>;
  }

  return null;
}
