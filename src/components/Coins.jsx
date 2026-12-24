import { matchHistoryStore } from "../app/matchHistoryStore.js";
import { CoinChip, ScreenHead } from "./ScreenHead.jsx";

// The same amounts handleMatchFinished pays out
const FOR_MATCH = 8;
const FOR_WIN = 23;
const FIRST_OF_DAY = 50;

/** How many coins there are, what they are for and how to earn more. */
export function Coins({ profile, t, onBack, onShop }) {
  const firstToday = profile.lastDailyBonus === new Date().toISOString().slice(0, 10);
  const recent = matchHistoryStore.read().slice(0, 3);
  const rows = [
    [t("Первый матч за день", "Күннің бірінші матчы", "First match of the day", "Күндүн биринчи матчы"), FIRST_OF_DAY, firstToday],
    [t("Победа", "Жеңіс", "Win", "Жеңиш"), FOR_WIN],
    [t("Ничья или поражение", "Тең ойын не жеңіліс", "Draw or loss", "Тең оюн же жеңилүү"), FOR_MATCH]
  ];

  return (
    <div className="coins-screen">
      <ScreenHead title={t("Монеты", "Монеталар", "Coins", "Тыйындар")} backLabel={t("Назад", "Артқа", "Back", "Артка")} onBack={onBack}>
        <CoinChip coins={profile.coins} />
      </ScreenHead>
      <div className="coins-body">
        <section>
          <h3>{t("За что дают", "Не үшін беріледі", "How to earn", "Эмне үчүн берилет")}</h3>
          <ul className="coins-list">
            {rows.map(([label, amount, done]) => (
              <li key={label} className={done ? "done" : ""}>
                <span>{label}{done && <small>{t("сегодня получено", "бүгін алынды", "received today", "бүгүн алынды")}</small>}</span>
                <b>+{amount}<i className="coin" /></b>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>{t("На что тратить", "Неге жұмсалады", "What to spend on", "Эмнеге жумшалат")}</h3>
          <p className="screen-note">{t("На новых коней для своей конюшни.", "Қораңа жаңа аттар алуға.", "New horses for your stable.", "Атканаңа жаңы аттарды алууга.")}</p>
          <button type="button" className="btn-line" onClick={onShop}>{t("Открыть магазин", "Дүкенді ашу", "Open the shop", "Дүкөндү ачуу")}</button>
          {recent.length > 0 && (
            <>
              <h3>{t("Последние матчи", "Соңғы матчтар", "Recent matches", "Акыркы матчтар")}</h3>
              <ul className="coins-list">
                {recent.map((entry) => (
                  <li key={entry.id}>
                    <span>{entry.scoreBlue}:{entry.scoreRed}</span>
                    <b>+{entry.won ? FOR_WIN : FOR_MATCH}<i className="coin" /></b>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
