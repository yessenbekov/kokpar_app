export const CAMERA_OPTIONS = [
  { id: "broadcast", names: ["ТВ", "ТВ", "TV", "ТВ"] },
  { id: "wide", names: ["Обзор", "Шолу", "Wide", "Кеңири"] },
  { id: "chase", names: ["Ближе", "Жақын", "Close", "Жакын"] },
  { id: "overhead", names: ["Сверху", "Үстінен", "Top", "Үстүнөн"] }
];

function Slider({ label, value, min, onChange }) {
  return (
    <label className="set-row">
      <span>{label}</span>
      <input type="range" min={min} max={100} value={value} style={{ "--fill": `${((value - min) / (100 - min)) * 100}%` }}
        onChange={(event) => onChange(Number(event.target.value))} />
      <output>{value}</output>
    </label>
  );
}

function Toggle({ label, value, onChange }) {
  return (
    <button type="button" className="set-row" role="switch" aria-checked={value} onClick={() => onChange(!value)}>
      <span>{label}</span>
      <i className={`set-toggle${value ? " on" : ""}`} />
    </button>
  );
}

/** Sound and control settings, the same in the menu and in the pause screen; only the menu can switch off its own sound. */
export function SettingsControls({ settings, t, onChange, inMenu = false }) {
  const camera = settings.cameraMode ?? "broadcast";
  return (
    <>
      <div className="set-group">
        <Slider label={t("Громкость", "Дыбыс", "Volume", "Үн")} value={settings.sfxVol ?? 78} min={0} onChange={(value) => onChange("sfxVol", value)} />
        {inMenu && <Toggle label={t("Звук в меню", "Мәзірдегі дыбыс", "Sound in the menu", "Менюдагы үн")} value={settings.menuSound !== false} onChange={(value) => onChange("menuSound", value)} />}
        <Toggle label={t("Вибрация", "Діріл", "Vibration", "Титирөө")} value={settings.vibration !== false} onChange={(value) => onChange("vibration", value)} />
        <Toggle label={t("Подсказки в матче", "Матчтағы кеңестер", "Hints in the match", "Матчтагы кеңештер")} value={settings.hints !== false} onChange={(value) => onChange("hints", value)} />
      </div>
      <div className="set-group">
        <div className="set-row set-row--stack">
          <span>{t("Камера", "Камера", "Camera", "Камера")}</span>
          <div className="mo-row">
            {CAMERA_OPTIONS.map(({ id, names }) => (
              <button key={id} type="button" className={`mo-option${id === camera ? " active" : ""}`} aria-pressed={id === camera} onClick={() => onChange("cameraMode", id)}>
                <strong>{t(...names)}</strong>
              </button>
            ))}
          </div>
        </div>
        <Slider label={t("Чуткость джойстика", "Джойстик сезімталдығы", "Joystick response", "Джойстик сезгичтиги")} value={settings.joystickSensitivity ?? 50} min={10} onChange={(value) => onChange("joystickSensitivity", value)} />
        <Toggle label={t("Джойстик справа", "Джойстик оң жақта", "Joystick on the right", "Джойстик оң жакта")} value={Boolean(settings.leftHand)} onChange={(value) => onChange("leftHand", value)} />
      </div>
    </>
  );
}
