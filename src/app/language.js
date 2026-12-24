// The language the interface starts in: the saved choice, else the one of the browser.
const KEY = "kokpar_lang";

export const LANGUAGES = [
  { id: "kz", name: "Қазақша" },
  { id: "ru", name: "Русский" },
  { id: "ky", name: "Кыргызча" },
  { id: "en", name: "English" }
];

export function initialLanguage() {
  try {
    const saved = localStorage.getItem(KEY);
    if (LANGUAGES.some((language) => language.id === saved)) return saved;
  } catch {}

  const browser = (navigator.language ?? "").toLowerCase().slice(0, 2);
  return { kk: "kz", ky: "ky", ru: "ru", en: "en" }[browser] ?? "ru";
}

export function saveLanguage(id) {
  try { localStorage.setItem(KEY, id); } catch {}
}
