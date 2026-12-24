import { useState, useEffect } from "react";
import { isInPwa, isIos, isAndroid } from "../app/pwa.js";

const DISMISSED_KEY = "pwa_install_dismissed";

function getLang() {
  try { return localStorage.getItem("kokpar_lang") ?? "ru"; } catch { return "ru"; }
}
function t(ru, kz, en, ky) {
  const lang = getLang();
  if (lang === "ky") return ky ?? kz ?? ru;
  if (lang === "kz") return kz ?? ru;
  if (lang === "en") return en ?? ru;
  return ru;
}

/** The offer waits until `enabled`: it must not cover the way into the first match. */
export default function PwaInstallBanner({ enabled = true }) {
  const [visible, setVisible] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (isInPwa()) return;
    if (localStorage.getItem(DISMISSED_KEY) === "1") return;
    if (!isIos() && !isAndroid()) return;

    if (isAndroid()) {
      const handler = (e) => {
        e.preventDefault();
        setDeferredPrompt(e);
        setVisible(true);
      };
      window.addEventListener("beforeinstallprompt", handler);
      return () => window.removeEventListener("beforeinstallprompt", handler);
    }

    const timer = setTimeout(() => setVisible(true), 1800);
    return () => clearTimeout(timer);
  }, []);

  function dismissForever() {
    localStorage.setItem(DISMISSED_KEY, "1");
    setVisible(false);
  }

  async function handleAndroidInstall() {
    if (!deferredPrompt) return;
    setInstalling(true);
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setInstalling(false);
    if (outcome === "accepted") {
      dismissForever();
    } else {
      setVisible(false);
    }
  }

  if (!visible || !enabled) return null;

  const ios = isIos();

  return (
    <div className="pwa-bar">
        <div className="pwa-modal-top">
          <div className="pwa-app-icon">
            <img src="/icons/icon-192.png" alt="Кокпар" />
          </div>
          <div className="pwa-modal-title">
            <div className="pwa-modal-heading">
              {t("Поставь игру на экран «Домой»", "Ойынды «Бас экранға» орнатыңыз", "Add game to Home Screen")}
            </div>
            <div className="pwa-modal-sub">
              {t(
                "Полный экран без адресной строки, быстрый запуск с иконки",
                "Мекенжай жолынсыз толық экран, белгішеден жылдам іске қосу",
                "Full screen without address bar, quick launch from icon"
              )}
            </div>
          </div>
        </div>

        {ios ? (
          <div className="pwa-steps">
            <div className="pwa-step">
              <span className="pwa-step-num">1</span>
              <span>
                {t("Нажми", "Басыңыз", "Tap")}{" "}
                <span className="pwa-share-icon" aria-label="Share">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <rect x="5" y="11" width="14" height="10" rx="2" stroke="#f0c347" strokeWidth="2"/>
                    <path d="M12 3v11M9 6l3-3 3 3" stroke="#f0c347" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>{" "}
                {t("«Поделиться» в Safari", "Safari-дегі «Бөлісу»", "Share in Safari")}
              </span>
            </div>
            <div className="pwa-step">
              <span className="pwa-step-num">2</span>
              <span>
                {t("Выбери", "Таңдаңыз", "Select")}{" "}
                <span className="pwa-badge">
                  <span className="pwa-plus">+</span>
                  {t("На экран «Домой»", "«Бас экранға»", "Add to Home Screen")}
                </span>
              </span>
            </div>
            <div className="pwa-step">
              <span className="pwa-step-num">3</span>
              <span>{t("Подтверди «Добавить» и открывай игру с иконки", "«Қосу» батырмасын растаңыз және ойынды белгішеден ашыңыз", "Confirm Add and launch the game from the icon")}</span>
            </div>
          </div>
        ) : null}

        <div className="pwa-actions">
          {ios ? (
            <button className="pwa-btn-primary" onClick={dismissForever}>
              {t("Понятно", "Түсінікті", "Got it", "Түшүнүктүү")}
            </button>
          ) : (
            <button className="pwa-btn-primary" onClick={handleAndroidInstall} disabled={installing}>
              {installing ? t("Устанавливаем…", "Орнатылуда...", "Installing…") : t("Установить", "Орнату", "Install")}
            </button>
          )}
          <button className="pwa-btn-secondary" onClick={dismissForever}>
            {t("Не сейчас", "Қазір емес", "Not now", "Азыр эмес")}
          </button>
        </div>
    </div>
  );
}
