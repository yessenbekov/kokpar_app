import { useEffect, useState } from "react";
import { getInstallPrompt, isInAppBrowser, isInPwa, isIos, onInstallPromptAvailable, showInstallPrompt } from "../app/pwa.js";
import { installSteps } from "../app/installSteps.js";

const DISMISSED_KEY = "pwa_install_dismissed";

function wasDismissed() {
  try { return localStorage.getItem(DISMISSED_KEY) === "1"; } catch { return false; }
}

/** The offer to install, on top of the home picture so that it never covers a button of the menu. */
export default function PwaInstallBanner({ t }) {
  const [hidden, setHidden] = useState(() => isInPwa() || wasDismissed());
  const [prompt, setPrompt] = useState(() => getInstallPrompt());
  const [showSteps, setShowSteps] = useState(false);
  const ios = isIos();

  useEffect(() => onInstallPromptAvailable(setPrompt), []);

  function dismiss() {
    try { localStorage.setItem(DISMISSED_KEY, "1"); } catch { /* it will be offered again */ }
    setHidden(true);
  }

  async function install() {
    if (await showInstallPrompt()) dismiss();
  }

  // iPhones have no install window, only steps; elsewhere the browser says when it can install
  if (hidden || (!ios && !(prompt && matchMedia("(pointer: coarse)").matches))) return null;

  // The first step, opening the site in Safari, is only for browsers inside other apps
  const steps = installSteps("ios", t).slice(isInAppBrowser() ? 0 : 1);

  return (
    <aside className="pwa-bar">
      <div className="pwa-row">
        <img src="/icons/icon-192.png" alt="" />
        <div>
          <strong>{t("Игра на весь экран", "Толық экранда ойна", "Play full screen", "Толук экранда ойно")}</strong>
          <span>{t("Добавь иконку на телефон", "Белгішені телефонға қос", "Add the icon to your phone", "Белгичени телефонго кош")}</span>
        </div>
        {!showSteps && (
          <button type="button" className="btn-gold" onClick={ios ? () => setShowSteps(true) : install}>
            {ios ? t("Как?", "Қалай?", "How?", "Кантип?") : t("Установить", "Орнату", "Install", "Орнотуу")}
          </button>
        )}
        <button type="button" className="pwa-close" onClick={dismiss} aria-label={t("Закрыть", "Жабу", "Close", "Жабуу")}>×</button>
      </div>
      {showSteps && <ol className="ab-steps">{steps.map((step) => <li key={step}>{step}</li>)}</ol>}
    </aside>
  );
}
