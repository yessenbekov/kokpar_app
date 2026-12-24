import { matchHistoryStore } from "../app/matchHistoryStore.js";

function relativeTime(t, isoString) {
  const minutes = Math.floor((Date.now() - new Date(isoString).getTime()) / 60000);
  if (minutes < 1) return t("только что", "жаңа ғана", "just now", "азыр эле");
  if (minutes < 60) return `${minutes} ${t("мин назад", "мин бұрын", "min ago", "мүн мурун")}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${t("ч назад", "сағ бұрын", "h ago", "саат мурун")}`;
  return `${Math.floor(hours / 24)} ${t("дн назад", "күн бұрын", "d ago", "күн мурун")}`;
}

export function MatchHistory({ t, onPlay }) {
  const history = matchHistoryStore.read().slice(0, 30);

  if (history.length === 0) {
    return (
      <div className="empty">
        <strong>{t("Матчей пока нет", "Әзірге матч жоқ", "No matches yet", "Азырынча матч жок")}</strong>
        <span>{t("Сыграй первый, и результат появится здесь.", "Біріншісін ойна, нәтижесі осында шығады.", "Play your first one and the result shows up here.", "Биринчисин ойно, жыйынтыгы ушул жерде чыгат.")}</span>
        <button type="button" className="qm-play" onClick={onPlay}>{t("Играть", "Ойнау", "Play", "Ойноо")}</button>
      </div>
    );
  }

  const wins = history.filter((entry) => entry.won).length;

  return (
    <>
      <p className="screen-note">{t("Победы", "Жеңіс", "Wins", "Жеңиш")}: {wins} {t("из", "/", "of", "/")} {history.length}</p>
      <ul className="hist">
        {history.map((entry) => {
          const result = entry.won ? "win" : entry.scoreBlue === entry.scoreRed ? "draw" : "loss";
          const label = {
            win: t("Победа", "Жеңіс", "Win", "Жеңиш"),
            draw: t("Ничья", "Тең", "Draw", "Тең"),
            loss: t("Поражение", "Жеңіліс", "Loss", "Жеңилүү")
          }[result];
          return (
            <li key={entry.id} className={result}>
              <b>{entry.scoreBlue}:{entry.scoreRed}</b>
              <div>
                <strong>{label}</strong>
                <span>
                  {entry.teamSize}×{entry.teamSize} · {entry.goalType === "kazan" ? t("казан", "қазан", "kazan", "казан") : t("круг", "шеңбер", "circle", "тегерек")} · {entry.horseName}
                </span>
              </div>
              <time dateTime={entry.playedAt}>{relativeTime(t, entry.playedAt)}</time>
            </li>
          );
        })}
      </ul>
    </>
  );
}
