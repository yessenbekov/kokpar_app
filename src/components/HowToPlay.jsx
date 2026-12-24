import { makeLangT } from "../app/i18n.js";

const isTouch = () => "ontouchstart" in window || navigator.maxTouchPoints > 0;

/** The rules in three pictures. Shown before the first match and from the menu. */
export function HowToPlay({ lang, teamSide, startsMatch, onContinue, onClose }) {
  const t = makeLangT(lang);
  const touch = isTouch();

  const steps = [
    {
      image: "/images/howto/pickup.webp",
      title: t("Подними серке", "Серкені көтер", "Pick up the serke", "Серкени көтөр"),
      text: touch
        ? t("Подъедь джойстиком и держи правую кнопку", "Джойстикпен жақында, оң батырманы ұстап тұр", "Ride up with the joystick and hold the right button", "Джойстик менен жакында, оң баскычты басып тур")
        : t("Подъедь на WASD и держи пробел", "WASD арқылы жақында, бос орынды ұстап тұр", "Ride up with WASD and hold Space", "WASD менен жакында, боштукту басып тур")
    },
    {
      image: "/images/howto/ride.webp",
      title: t("Скачи к цели соперника", "Қарсыластың нысанасына шап", "Ride to the rival's goal", "Атаандаштын бутасына чап"),
      text: teamSide === "red"
        ? t("Ты за красных, твоя цель синяя", "Сен қызылдар жағындасың, нысанаң көк", "You play red, so your goal is blue", "Сен кызылдар үчүн ойнойсуң, бутаң көк")
        : t("Ты за синих, твоя цель красная", "Сен көктер жағындасың, нысанаң қызыл", "You play blue, so your goal is red", "Сен көктөр үчүн ойнойсуң, бутаң кызыл")
    },
    {
      image: "/images/howto/throw.webp",
      title: t("Брось в цель", "Нысанаға лақтыр", "Throw it in", "Бутага ыргыт"),
      text: touch
        ? t("Держи кнопку, метка стала зелёной: отпускай", "Батырманы ұста, белгі жасыл болса, жібер", "Hold the button, let go when the marker turns green", "Баскычты карма, белги жашыл болгондо кое бер")
        : t("Держи пробел, метка стала зелёной: отпускай", "Бос орынды ұста, белгі жасыл болса, жібер", "Hold Space, let go when the marker turns green", "Боштукту карма, белги жашыл болгондо кое бер")
    }
  ];

  return (
    <div className="howto" role="dialog" aria-modal="true" aria-label={t("Как играть", "Қалай ойнайды", "How to play", "Кантип ойнойт")}>
      <div className="howto-head">
        <h2>{t("Как играть", "Қалай ойнайды", "How to play", "Кантип ойнойт")}</h2>
        <button type="button" className="howto-close" onClick={onClose} aria-label={t("Закрыть", "Жабу", "Close", "Жабуу")}>✕</button>
      </div>
      <ol className="howto-steps">
        {steps.map((step, index) => (
          <li key={step.image}>
            <img src={step.image} alt="" />
            <div>
              <strong><i>{index + 1}</i>{step.title}</strong>
              <span>{step.text}</span>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" className="qm-play" onClick={onContinue}>
        {startsMatch
          ? t("Понятно, на поле!", "Түсінікті, алаңға!", "Got it, let's ride!", "Түшүнүктүү, талаага!")
          : t("Понятно", "Түсінікті", "Got it", "Түшүнүктүү")}
      </button>
    </div>
  );
}
