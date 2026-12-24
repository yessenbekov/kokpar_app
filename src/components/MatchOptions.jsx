import { useState } from "react";

export const DIFFICULTIES = [
  { id: "easy", names: ["Легко", "Жеңіл", "Easy", "Жеңил"] },
  { id: "normal", names: ["Обычно", "Орташа", "Normal", "Орточо"] },
  { id: "hard", names: ["Сложно", "Қиын", "Hard", "Кыйын"] },
  { id: "imba", names: ["Мастер", "Шебер", "Master", "Чебер"] }
];

export function matchSummary(settings, t) {
  const difficulty = DIFFICULTIES.find(({ id }) => id === settings.difficulty) ?? DIFFICULTIES[1];
  return [
    `${settings.teamSize}×${settings.teamSize}`,
    settings.goalType === "kazan" ? t("казан", "қазан", "kazan", "казан") : t("круг", "шеңбер", "circle", "тегерек"),
    t(...difficulty.names).toLowerCase(),
    `${settings.matchMinutes} ${t("мин", "мин", "min", "мүн")}`
  ].join(" · ");
}

export function Choice({ label, value, options, onChange, disabled = false }) {
  return (
    <div className="mo-group">
      <span className="mo-label">{label}</span>
      <div className="mo-row">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`mo-option${option.id === value ? " active" : ""}`}
            aria-pressed={option.id === value}
            disabled={disabled}
            onClick={() => onChange(option.id)}
          >
            <strong>{option.name}</strong>
            {option.hint && <small>{option.hint}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The field is the same everywhere, so each player may pick what they see. */
export function ArenaChoice({ value, t, onChange, note = "" }) {
  return (
    <Choice
      label={`${t("Арена", "Арена", "Arena", "Арена")}${note && ` · ${note}`}`}
      value={value ?? "stadium"}
      onChange={onChange}
      options={[
        { id: "stadium", name: t("Крытый стадион", "Жабық стадион", "Indoor stadium", "Жабык стадион") },
        { id: "steppe", name: t("Степь", "Дала", "Steppe", "Талаа") }
      ]}
    />
  );
}

/** Match settings: goal and difficulty first, the rest under "More". The start button never scrolls away. */
export function MatchOptions({ settings, horse, t, onChange, onChangeHorse, onBack, onStart }) {
  const [more, setMore] = useState(false);
  const minutes = t("мин", "мин", "min", "мүн");
  const details = [
    `${settings.teamSize}×${settings.teamSize}`,
    `${settings.matchMinutes} ${minutes}`,
    settings.teamSide === "red" ? t("красные", "қызылдар", "red", "кызылдар") : t("синие", "көктер", "blue", "көктөр"),
    horse.name
  ].join(" · ");

  return (
    <div className="mo">
      <div className="mo-head">
        <button type="button" className="mo-back" onClick={onBack} aria-label={t("Назад", "Артқа", "Back", "Артка")}>‹</button>
        <h2>{t("Настроить матч", "Матчты баптау", "Match settings", "Матчты жөндөө")}</h2>
      </div>

      <div className="mo-body">
        <Choice
          label={t("Куда бросать", "Қайда лақтыру", "Where to throw", "Кайда ыргытуу")}
          value={settings.goalType}
          onChange={(value) => onChange("goalType", value)}
          options={[
            { id: "kazan", name: t("Казан", "Қазан", "Kazan", "Казан"), hint: t("высокий, сложнее", "биік, қиынырақ", "raised, harder", "бийик, кыйыныраак") },
            { id: "circle", name: t("Круг", "Шеңбер", "Circle", "Тегерек"), hint: t("на земле, проще", "жерде, оңайырақ", "on the ground, easier", "жерде, оңоюраак") }
          ]}
        />
        <ArenaChoice value={settings.venue} t={t} onChange={(value) => onChange("venue", value)} />
        <Choice
          label={t("Соперники", "Қарсыластар", "Opponents", "Атаандаштар")}
          value={settings.difficulty ?? "normal"}
          onChange={(value) => onChange("difficulty", value)}
          options={DIFFICULTIES.map(({ id, names }) => ({ id, name: t(...names) }))}
        />

        <button type="button" className="mo-more" aria-expanded={more} onClick={() => setMore(!more)}>
          <strong>{t("Ещё", "Тағы", "More", "Дагы")}</strong>
          <span>{details}</span>
          <i>{more ? "▴" : "▾"}</i>
        </button>

        {more && (
          <>
            <Choice
              label={t("Игроков в команде", "Командадағы ойыншы", "Players per team", "Командадагы оюнчу")}
              value={settings.teamSize}
              onChange={(value) => onChange("teamSize", value)}
              options={[1, 3, 4, 5].map((size) => ({ id: size, name: `${size}×${size}` }))}
            />
            <Choice
              label={t("Время", "Уақыт", "Time", "Убакыт")}
              value={settings.matchMinutes}
              onChange={(value) => onChange("matchMinutes", value)}
              options={[2, 3, 5].map((value) => ({ id: value, name: `${value} ${minutes}` }))}
            />
            <Choice
              label={t("Твоя команда", "Сенің командаң", "Your team", "Сенин командаң")}
              value={settings.teamSide === "red" ? "red" : "blue"}
              onChange={(value) => onChange("teamSide", value)}
              options={[
                { id: "blue", name: t("Синие", "Көктер", "Blue", "Көктөр") },
                { id: "red", name: t("Красные", "Қызылдар", "Red", "Кызылдар") }
              ]}
            />
            {settings.venue === "steppe" && <Choice
              label={t("Время дня", "Күн мезгілі", "Time of day", "Күндүн мезгили")}
              value={settings.lightPreset ?? "golden"}
              onChange={(value) => onChange("lightPreset", value)}
              options={[
                { id: "golden", name: t("Закат", "Күн батуы", "Sunset", "Күн батыш") },
                { id: "midday", name: t("Полдень", "Түс", "Midday", "Түш") }
              ]}
            />}
            <button type="button" className="mo-more" onClick={onChangeHorse}>
              <strong>{t("Конь", "Ат", "Horse", "Ат")}</strong>
              <span>{horse.name}</span>
              <i>{t("Сменить", "Ауыстыру", "Change", "Алмаштыруу")}</i>
            </button>
          </>
        )}
      </div>

      <div className="mo-foot">
        <button type="button" className="qm-play" onClick={onStart}>{t("Начать матч", "Матчты бастау", "Start match", "Матчты баштоо")}</button>
      </div>
    </div>
  );
}
