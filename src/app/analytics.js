// Meta Pixel (Instagram / Facebook ads).
// Включается только на kokpar.online и только если задан VITE_META_PIXEL_ID —
// на CrazyGames / GameDistribution / Яндекс и в Capacitor-сборке пиксель не грузится.

const PIXEL_ID = import.meta.env.VITE_META_PIXEL_ID;
const UTM_KEY = "kokpar.firstTouch";
const UTM_FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid"];

// Наши внутренние события → события Meta.
// Стандартные события Meta лучше подходят для оптимизации кампаний.
const META_EVENTS = {
  game_start: { type: "trackCustom", name: "StartGame" },
  match_finished: { type: "trackCustom", name: "MatchFinished" },
  first_match_finished: { type: "trackCustom", name: "FirstMatchFinished" },
  registration: { type: "track", name: "CompleteRegistration" },
  contest_open: { type: "track", name: "ViewContent", extra: { content_name: "contest" } },
  contest_win: { type: "trackCustom", name: "ContestWin" },
  room_created: { type: "trackCustom", name: "RoomCreated" },
  room_joined: { type: "trackCustom", name: "RoomJoined" },
};

let enabled = false;
let firstTouch = {};

function captureFirstTouch() {
  try {
    const stored = JSON.parse(localStorage.getItem(UTM_KEY) || "null");
    if (stored) return stored;
    const params = new URLSearchParams(window.location.search);
    const touch = {};
    for (const field of UTM_FIELDS) {
      const value = params.get(field);
      if (value) touch[field] = value.slice(0, 100);
    }
    if (Object.keys(touch).length) localStorage.setItem(UTM_KEY, JSON.stringify(touch));
    return touch;
  } catch (_) {
    return {};
  }
}

function loadPixel(id) {
  /* eslint-disable */
  !function(f,b,e,v,n,t,s)
  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
  n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];
  s.parentNode.insertBefore(t,s)}(window, document,'script',
  'https://connect.facebook.net/en_US/fbevents.js');
  /* eslint-enable */
  // Без автонастройки Meta не шлёт SubscribedButtonClick на каждый клик — только наши события.
  window.fbq("set", "autoConfig", false, id);
  window.fbq("init", id);
  window.fbq("track", "PageView");
}

// kokpar.online редиректит на www.kokpar.online — учитываем оба варианта.
export function isKokparOnlineHost(hostname = typeof window !== "undefined" ? window.location.hostname : "") {
  return hostname === "kokpar.online" || hostname === "www.kokpar.online";
}

export function initAnalytics() {
  if (typeof window === "undefined") return;
  const forced = new URLSearchParams(window.location.search).has("pixel_debug");
  if (!PIXEL_ID || !(isKokparOnlineHost() || forced)) return;
  firstTouch = captureFirstTouch();
  loadPixel(PIXEL_ID);
  enabled = true;
}

export function track(event, props = {}) {
  if (!enabled || typeof window.fbq !== "function") return;
  const mapped = META_EVENTS[event];
  if (!mapped) return;
  try {
    window.fbq(mapped.type, mapped.name, { ...firstTouch, ...mapped.extra, ...props });
  } catch (_) {}
}
