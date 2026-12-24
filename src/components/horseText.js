const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const rating = (score) => Math.round(clamp(score * 72, 45, 96));

const ROLES = {
  argymak: ["Баланс", "Теңгерім", "Balanced", "Тең салмак"],
  zhuyrik: ["Скорость", "Жылдамдық", "Speed", "Ылдамдык"],
  auyr: ["Сила", "Күш", "Strength", "Күч"]
};

export function horseRole(type, t) {
  return t(...(ROLES[type.id] ?? [type.role]));
}

export function horseRatings(type, t) {
  const s = type.stats;
  return [
    { label: t("Скорость", "Жылдамдық", "Speed", "Ылдамдык"), value: rating(s.speed) },
    { label: t("Разгон", "Үдеу", "Acceleration", "Ылдамдануу"), value: rating(s.acceleration) },
    { label: t("Поворот", "Бұрылыс", "Turning", "Бурулуу"), value: rating((s.turn + s.grip + s.brake) / 3) },
    { label: t("Выносливость", "Төзімділік", "Stamina", "Чыдамкайлык"), value: rating((1 / s.staminaDrain + s.staminaRecovery) / 2) },
    { label: t("Борьба", "Күрес", "Fighting", "Күрөш"), value: rating((s.contestPower + s.tacklePower + s.bodyCheckPower + s.stability) / 4) },
    { label: t("Ход с серке", "Серкемен шабу", "With the serke", "Серке менен чабуу"), value: rating((s.carrySpeed + s.contestPower) / 2) }
  ];
}
