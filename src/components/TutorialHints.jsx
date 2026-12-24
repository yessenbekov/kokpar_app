import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

const STORAGE_KEY = "kokpar_hints_v1";
const AUTO_DISMISS_MS = 10000;

function isTouchDevice() {
  return ("ontouchstart" in window) || navigator.maxTouchPoints > 0;
}

function makeHints(t) {
  return [
    {
      id: "move",
      step: "1/3",
      title: t("Скачи к серке", "Серкеге жүгір", "Ride to serke"),
      text: (touch) => touch
        ? t("Веди джойстиком к жёлтому ромбу на карте", "Атты джойстикпен картадағы сары ромбқа бағытта", "Steer with the joystick to the yellow diamond on the map")
        : t("WASD или стрелки. Серке на карте это жёлтый ромб", "WASD не көрсеткілер. Серке картада сары ромб", "WASD or arrows. The yellow diamond on the map is the serke")
    },
    {
      id: "pickup",
      step: "2/3",
      title: t("Подбери серке", "Серкені ал", "Pick up serke"),
      text: (touch) => touch
        ? t("Подъедь вплотную и держи большую кнопку", "Жақын кел де, үлкен батырманы ұстап тұр", "Ride close and hold the big button")
        : t("Подъедь вплотную и держи пробел", "Жақын кел де, бос орынды ұстап тұр", "Ride close and hold Space")
    },
    {
      id: "throw",
      step: "3/3",
      title: t("Бросай в цель", "Нысанаға лақтыр", "Throw at target"),
      text: (touch) => touch
        ? t("Держи большую кнопку, отпусти на зелёной метке", "Үлкен батырманы ұста, белгі жасыл болса, жібер", "Hold the big button, let go on the green marker")
        : t("Держи пробел, отпусти на зелёной метке", "Бос орынды ұста, белгі жасыл болса, жібер", "Hold Space, let go on the green marker")
    }
  ];
}

export function TutorialHints({ active, hud, lang = "ru" }) {
  function t(ru, kz, en) {
    if (lang === "kz" || lang === "ky") return kz ?? ru;
    if (lang === "en") return en ?? ru;
    return ru;
  }

  const HINTS = makeHints(t);

  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  const [done, setDone] = useState(() => Boolean(localStorage.getItem(STORAGE_KEY)));
  const touch = useRef(isTouchDevice()).current;
  const timerRef = useRef(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!active) {
      // Left the match: the hints start over with the next one
      startedRef.current = false;
      setVisible(false);
      setStep(0);
      return;
    }
    if (done || startedRef.current) return;

    const delay = setTimeout(() => {
      startedRef.current = true;
      setVisible(true);
    }, 3500);

    return () => clearTimeout(delay);
  }, [active, done]);

  useEffect(() => {
    if (!active || !visible || done || step !== 1) return;
    const carries = ["Кокпар у тебя", "Удерживай Space", "Space — пас"];
    if (carries.some((s) => hud.carry?.startsWith(s))) {
      setStep(2);
      resetTimer();
    }
  }, [hud.carry, visible, done, step]);

  useEffect(() => {
    if (!active || !visible || done || step !== 2) return;
    if (hud.throwPower > 0) {
      setStep(3);
      resetTimer();
    }
  }, [hud.throwPower, visible, done, step]);

  useEffect(() => {
    if (!active || !visible || done || step !== 0) return;
    if (hud.serkeDistance > 0 && hud.serkeDistance < 14) {
      setStep(1);
      resetTimer();
    }
  }, [hud.serkeDistance, visible, done, step]);

  function resetTimer() {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(advanceOrDismiss, AUTO_DISMISS_MS);
  }

  function advanceOrDismiss() {
    setStep((prev) => {
      const next = prev + 1;
      if (next >= HINTS.length) {
        dismiss();
        return prev;
      }
      resetTimer();
      return next;
    });
  }

  function dismiss() {
    clearTimeout(timerRef.current);
    setVisible(false);
    setDone(true);
    localStorage.setItem(STORAGE_KEY, "1");
  }

  useEffect(() => {
    if (visible) resetTimer();
    return () => clearTimeout(timerRef.current);
  }, [visible]);

  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  if (!active || !visible || done || step >= HINTS.length || hud.moment || hud.contestActive) return null;

  const hint = HINTS[step];

  return (
    <div className="hint" role="status" aria-live="polite">
      <b>{hint.step}</b>
      <div>
        <strong>{hint.title}</strong>
        <span>{hint.text(touch)}</span>
      </div>
      <button type="button" aria-label={t("Закрыть подсказки", "Кеңестерді жабу", "Close hints")} onClick={dismiss}>
        <X size={16} strokeWidth={2.5} />
      </button>
    </div>
  );
}
