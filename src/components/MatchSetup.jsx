import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, CircleDot, Clock3, Cloud, Flag, HardDrive, History, LoaderCircle, LogIn, LogOut, Mail, Pencil, Play, Trophy, User, Users, X, Zap } from "lucide-react";
import { GAME_MODES, gameModeById } from "../app/gameModes.js";
import { HorseStable } from "./HorseStable.jsx";
import { Marketplace } from "./Marketplace.jsx";
import { MatchHistory } from "./MatchHistory.jsx";
import { OnlineRoomLobby } from "./OnlineRoomLobby.jsx";
import { Shop } from "./Shop.jsx";
import { AboutGame } from "./AboutGame.jsx";
import { EFIR_NEWS } from "../app/efirNews.js";
import { matchHistoryStore } from "../app/matchHistoryStore.js";
import { CONTEST_DIFFICULTIES } from "../app/contestStore.js";
import { Leaderboard } from "./Leaderboard.jsx";

const _coinFmt = new Intl.NumberFormat("ru-RU");
function formatCoins(value) {
  return _coinFmt.format(value);
}

function accountView(auth) {
  if (auth.status === "signed-in") {
    if (auth.syncStatus === "syncing") {
      return { mode: "syncing", label: "Синхронизация", title: auth.email || "Аккаунт", detail: "Обновляем облачный профиль", icon: LoaderCircle };
    }
    if (auth.syncStatus === "error") {
      return { mode: "error", label: "Ошибка", title: auth.email || "Аккаунт", detail: auth.error || "Пока сохраняем локально", icon: AlertTriangle };
    }
    return { mode: "cloud", label: "Облако", title: auth.email || "Аккаунт", detail: auth.message || "Профиль сохранён в облаке", icon: Cloud };
  }
  if (auth.syncStatus === "sent") {
    return { mode: "pending", label: "Письмо", title: auth.email || "Magic link отправлен", detail: "Открой ссылку из email, затем вернись в игру", icon: Mail };
  }
  if (auth.status === "unconfigured") {
    return { mode: "local", label: "Локально", title: "Гостевой профиль", detail: "Supabase не настроен", icon: HardDrive };
  }
  if (auth.error) {
    return { mode: "error", label: "Ошибка", title: "Гостевой профиль", detail: auth.error, icon: AlertTriangle };
  }
  return { mode: "local", label: "Локально", title: auth.message || "Гостевой профиль", detail: "Вход через email сохранит конюшню в облаке", icon: HardDrive };
}

function AccountPanel({ auth, onBackToLogin, onSignOut }) {
  const signedIn = auth.status === "signed-in";
  const view = accountView(auth);
  const AccountIcon = view.icon;

  return (
    <div className={`auth-panel ${view.mode}${signedIn ? " signed-in" : ""}`} aria-label="Аккаунт">
      <div className="auth-copy">
        <span className="auth-provider">
          <AccountIcon size={14} strokeWidth={2.6} />
          <span>{view.label}</span>
        </span>
        <strong>{view.title}</strong>
        <small>{view.detail}</small>
      </div>
      <div className="auth-actions">
        <span className={`sync-pill ${view.mode}`}>
          {view.mode === "cloud" && <CheckCircle2 size={13} strokeWidth={2.7} />}
          {view.mode === "syncing" && <LoaderCircle size={13} strokeWidth={2.7} />}
          {view.mode === "pending" && <Mail size={13} strokeWidth={2.7} />}
          {view.mode === "error" && <AlertTriangle size={13} strokeWidth={2.7} />}
          {view.mode === "local" && <HardDrive size={13} strokeWidth={2.7} />}
          <span>{view.label}</span>
        </span>
        {signedIn ? (
          <button className="auth-action" type="button" onClick={onSignOut}>
            <LogOut size={15} strokeWidth={2.5} />
            <span>Выйти</span>
          </button>
        ) : (
          <button className="auth-action" type="button" onClick={onBackToLogin}>
            <LogIn size={15} strokeWidth={2.5} />
            <span>{auth.syncStatus === "sent" ? "Другой email" : "Вход"}</span>
          </button>
        )}
      </div>
    </div>
  );
}

const COIN_PACKAGES = [
  { coins: 500,  price: "99 ₸",  bonus: null },
  { coins: 1200, price: "199 ₸", bonus: 20 },
  { coins: 3000, price: "399 ₸", bonus: 50 },
  { coins: 7000, price: "799 ₸", bonus: 75 },
];

const EMPTY_ONLINE_STATE = {
  allReady: false, canStart: false, hasRoom: false, isHost: false,
  playerReady: false, playersCount: 0, readyCount: 0,
  onlineMatchId: "", roomCode: "", status: "idle"
};

function sameOnlineState(left, right) {
  return Object.keys(EMPTY_ONLINE_STATE).every((key) => left[key] === right[key]);
}

function onlineStartLabel(lobbyState, t) {
  if (!lobbyState.hasRoom) return t("Создай или войди в комнату", "Бөлме жасаңыз немесе кіріңіз", "Create or join a room");
  if (lobbyState.status === "starting") return t("Стартуем", "Басталуда", "Starting");
  if (!lobbyState.isHost) return t("Ждем хоста", "Хостты күтеміз", "Waiting for host");
  if (!lobbyState.allReady) return t("Все должны быть готовы", "Барлығы дайын болуы керек", "Everyone must be ready");
  return t("Запустить комнату", "Бөлмені іске қосу", "Launch room");
}

function Demeushire({ t, onBack }) {
  const AMOUNTS = [
    { tenge: "500 ₸", label: t("шай-пұл", "шай-пұл", "tea money") },
    { tenge: "2 000 ₸", label: t("частый выбор", "жиі таңдау", "popular"), highlight: true },
    { tenge: "5 000 ₸", label: t("демеуші", "демеуші", "supporter") },
  ];
  const [selected, setSelected] = React.useState(1);
  const [monthly, setMonthly] = React.useState(false);

  return (
    <div className="tab-pane">
      <div className="wizard-step-header">
        <button type="button" className="wizard-back-btn" onClick={onBack}>‹</button>
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span className="wizard-step-title">{t("Демеушілік", "Демеушілік", "Support")}</span>
          <span style={{ font: "400 10px/1 Manrope, sans-serif", color: "rgba(214,178,110,.55)" }}>
            {t("Поддержать проект", "Жобаны қолдау", "Support the project")}
          </span>
        </div>
      </div>
      <div className="settings-page" style={{ paddingTop: 0, gap: 16 }}>

        {/* Hero banner */}
        <div className="dn-hero">
          <div className="dn-hero-overlay" />
          <div className="dn-hero-text">
            <div style={{ font: "600 18px/1.2 Oswald, sans-serif", color: "#f7ecd0" }}>
              {t("Көкпар должен жить в цифре", "Көкпар цифрда өмір сүруі керек", "Kokpar must live in digital")}
            </div>
            <div style={{ marginTop: 4, font: "400 11px/1.45 Manrope, sans-serif", color: "rgba(242,226,184,.85)" }}>
              {t("Игра без рекламы и pay-to-win. Её держат взносы игроков.", "Жарнамасыз ойын. Ойыншылар жарнамасы ұстайды.", "No ads, no pay-to-win. Kept alive by player contributions.")}
            </div>
          </div>
        </div>

        {/* Stats row */}
        <div className="dn-stats">
          <div className="dn-stat">
            <div className="dn-stat-value">1 842</div>
            <div className="dn-stat-label">{t("демеуші всего", "барлық демеуші", "total supporters")}</div>
          </div>
          <div className="dn-stat">
            <div className="dn-stat-value">68%</div>
            <div className="dn-stat-label">{t("серверы сентября", "қыркүйек серверлері", "Sept. servers")}</div>
          </div>
          <div className="dn-stat">
            <div className="dn-stat-value">0</div>
            <div className="dn-stat-label">{t("рекламы в игре", "ойындағы жарнама", "ads in-game")}</div>
          </div>
        </div>

        {/* One-time amounts */}
        <div className="dn-section">
          <div className="dn-section-row">
            <span className="dn-section-label">{t("Разовый взнос", "Бір реттік жарна", "One-time contribution")}</span>
            <span className="dn-section-sub">{t("без монет и бонусов", "монетасыз", "no coins or bonuses")}</span>
          </div>
          <div className="dn-amounts">
            {AMOUNTS.map((a, i) => (
              <button
                key={i}
                type="button"
                className={`dn-amount${selected === i ? " selected" : ""}${a.highlight ? " highlight" : ""}`}
                onClick={() => setSelected(i)}
              >
                <span className="dn-amount-val">{a.tenge}</span>
                <span className="dn-amount-label">{a.label}</span>
              </button>
            ))}
          </div>
          <button type="button" className="dn-custom">
            {t("Своя сумма", "Өз сомасы", "Custom amount")}
            <span style={{ marginLeft: "auto", font: "400 11px Manrope, sans-serif", color: "rgba(214,178,110,.6)" }}>
              {t("от 200 ₸", "200 ₸-тан", "from 200 ₸")}
            </span>
          </button>
        </div>

        {/* Monthly toggle */}
        <button
          type="button"
          className={`dn-monthly${monthly ? " on" : ""}`}
          onClick={() => setMonthly(!monthly)}
        >
          <div style={{ flex: 1 }}>
            <div style={{ font: "600 13px Manrope, sans-serif", color: "#f2e2b8" }}>
              {t("Ежемесячно · 1 000 ₸", "Ай сайын · 1 000 ₸", "Monthly · 1 000 ₸")}
            </div>
            <div style={{ marginTop: 3, font: "400 11px/1.4 Manrope, sans-serif", color: "rgba(242,226,184,.75)" }}>
              {t("Стабильный бюджет на серверы. Отменить — в один тап.", "Серверлерге тұрақты бюджет.", "Stable budget for servers. Cancel anytime.")}
            </div>
          </div>
          <span className={`dn-toggle${monthly ? " on" : ""}`}>
            <span className="dn-toggle-thumb" />
          </span>
        </button>

        {/* Perks */}
        <div className="dn-section">
          <div className="dn-section-label">{t("Что получает демеуші", "Демеуші не алады", "What supporters get")}</div>
          <div className="dn-perks">
            <span className="dn-perk dn-perk-gold">{t("Значок у ника", "Нікте белгі", "Badge by name")}</span>
            <span className="dn-perk">{t("Имя в титрах", "Титрда аты", "Name in credits")}</span>
            <span className="dn-perk">{t("Ранний доступ к картам", "Картаға ерте кіру", "Early map access")}</span>
          </div>
        </div>

        {/* CTA */}
        <button type="button" className="dn-cta">
          {t(`Поддержать ${AMOUNTS[selected].tenge}`, `Қолдау ${AMOUNTS[selected].tenge}`, `Support ${AMOUNTS[selected].tenge}`)}
        </button>
        <p style={{ font: "400 10.5px/1.5 Manrope, sans-serif", color: "rgba(214,178,110,.4)", textAlign: "center", margin: 0 }}>
          {t("Платёжная система в разработке · скоро будет доступна", "Төлем жүйесі дайындалуда", "Payment system coming soon")}
        </p>

        {/* About */}
        <div className="dn-about">
          <div style={{ font: "600 14px Oswald, sans-serif", color: "#d0a030", marginBottom: 6 }}>
            {t("Демеушілік · О нас", "Демеушілік · Біз туралы", "About us")}
          </div>
          <p style={{ font: "400 12px/1.6 Manrope, sans-serif", color: "rgba(214,178,110,.7)", margin: 0 }}>
            {t(
              "Кокпар 3D делает один разработчик с 2023 года. Никаких инвесторов, никакой рекламы. Игра живёт на взносах тех, кому важно, что традиционная казахская игра всадников существует в цифре.",
              "Кокпар 3D 2023 жылдан бастап бір әзірлеуші жасайды. Инвесторлар жоқ, жарнама жоқ.",
              "Kokpar 3D is made by one developer since 2023. No investors, no ads. The game lives on contributions from those who care that this traditional Kazakh game exists digitally."
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

const PAYMENTS_ENABLED = false;
const COINS_WIN_TOTAL = 23;  // participation 8 + win 15
const COINS_PARTICIPATION = 8;
const COINS_DAILY = 50;

function TreasuryScreen({ profile, t, onClose }) {
  const today = new Date().toISOString().slice(0, 10);
  const history = matchHistoryStore.read();
  const todayEntries = history.filter(e => e.playedAt?.slice(0, 10) === today);
  const dailyReceived = profile.lastDailyBonus === today;
  const todayGain = todayEntries.length > 0
    ? todayEntries.reduce((s, e) => s + COINS_PARTICIPATION + (e.won ? COINS_WIN_TOTAL - COINS_PARTICIPATION : 0), 0)
      + (dailyReceived ? COINS_DAILY : 0)
    : 0;
  const recent = history.slice(0, 4).map(e => {
    const won = e.won;
    const draw = e.scoreBlue === e.scoreRed;
    const scoreStr = (e.scoreBlue !== undefined && e.scoreRed !== undefined)
      ? ` ${e.scoreBlue} : ${e.scoreRed}` : "";
    const label = won
      ? t("ПОБЕДА", "ЖЕҢІС", "WIN") + scoreStr
      : draw
        ? t("НИЧЬЯ", "ТЕҢ", "DRAW") + scoreStr
        : t("ПОРАЖЕНИЕ", "ЖЕҢІЛІС", "LOSS") + scoreStr;
    const gain = COINS_PARTICIPATION + (won ? COINS_WIN_TOTAL - COINS_PARTICIPATION : 0);
    return { label, gain };
  });

  const earnRows = [
    {
      num: "01",
      label: t("ПОБЕДА В МАТЧЕ", "ЖЕҢІС МАТЧТА", "WIN A MATCH"),
      reward: COINS_WIN_TOTAL,
    },
    {
      num: "02",
      label: t("УЧАСТИЕ В МАТЧЕ", "МАТЧҚА ҚАТЫСУ", "MATCH PARTICIPATION"),
      sub: t("поражение или ничья", "жеңіліс немесе тең", "loss or draw"),
      reward: COINS_PARTICIPATION,
    },
    {
      num: "03",
      label: t("ЕЖЕДНЕВНЫЙ ВХОД", "КҮНДЕЛІКТІ КІРУ", "DAILY LOGIN"),
      reward: COINS_DAILY,
      receivedToday: dailyReceived,
    },
  ];

  const tickerItems = recent.length > 0
    ? [...recent, ...recent].map((r, i) => `${r.label} +${r.gain} ⌾`).join("  │  ")
    : null;

  return (
    <div className="treasury-wrap">
      <div className="status-bar-spacer" />
      {/* Topbar */}
      <div className="treasury-topbar">
        <button className="treasury-back" type="button" onClick={onClose} aria-label={t("Назад", "Артқа", "Back")}>‹</button>
        <div className="treasury-title-ribbon">
          <span className="treasury-title-ls">{t("ҚАЗЫНА · КАЗНА", "ҚАЗЫНА · КАЗНА", "TREASURY")}</span>
          <span className="treasury-title-pt">{t("КАЗНА", "ҚАЗЫНА", "TREASURY")}</span>
        </div>
        <div className="treasury-topbar-balance">{formatCoins(profile.coins)} ⌾</div>
      </div>

      {/* Body */}
      <div className="treasury-body">
        {/* Left panel (portrait: full width; landscape: left col) */}
        <div className="treasury-left">
          {/* Balance card */}
          <div className="treasury-balance-card">
            <div className="treasury-balance-label">{t("БАЛАНС", "БАЛАНС", "BALANCE")}</div>
            <div className="treasury-balance-amount">
              {formatCoins(profile.coins)}<span className="treasury-sym"> ⌾</span>
            </div>
            {todayGain > 0 && (
              <>
                <div className="treasury-divider" />
                <div className="treasury-today-row">
                  <span className="treasury-today-label">{t("СЕГОДНЯ", "БҮГІН", "TODAY")}</span>
                  <span className="treasury-today-gain">+{todayGain} ⌾</span>
                </div>
              </>
            )}
          </div>

          {/* Payments — portrait: after balance; landscape: below balance */}
          {!PAYMENTS_ENABLED && (
            <div className="treasury-soon-block">
              <div className="treasury-soon-badge">{t("СКОРО", "ЖАҚЫНДА", "SOON")}</div>
              <div className="treasury-soon-content">
                <div className="treasury-soon-title">{t("ПОПОЛНЕНИЕ", "ТОЛТЫРУ", "TOP-UP")}</div>
                <div className="treasury-soon-sub">{t("Наборы монет — в следующем обновлении", "Монет жинақтары — келесі жаңартуда", "Coin packs — in the next update")}</div>
              </div>
            </div>
          )}
        </div>

        {/* Right panel (portrait: full width below; landscape: right col) */}
        <div className="treasury-right">
          <div className="treasury-earn-header">
            <span>{t("КАК ЗАРАБОТАТЬ", "ҚАЛАЙ ТАБУҒА БОЛАДЫ", "HOW TO EARN")}</span>
            <span>{t("НАГРАДА", "СЫЙЛЫҚ", "REWARD")}</span>
          </div>
          {earnRows.map((row) => (
            <div key={row.num} className="treasury-earn-row">
              <span className="treasury-row-num">{row.num}</span>
              <div className="treasury-row-mid">
                <span className="treasury-row-label">{row.label}</span>
                {row.sub && <span className="treasury-row-sub">{row.sub}</span>}
                {row.receivedToday && (
                  <span className="treasury-row-done">✓ {t("ПОЛУЧЕНО", "АЛЫНДЫ", "RECEIVED")}</span>
                )}
              </div>
              <span className={`treasury-row-reward${row.receivedToday ? " treasury-row-reward--dim" : ""}`}>
                +{row.reward} ⌾
              </span>
            </div>
          ))}

          {/* Recent accruals — portrait list */}
          {recent.length > 0 && (
            <div className="treasury-recent-pt">
              <div className="treasury-recent-label">{t("ПОСЛЕДНИЕ НАЧИСЛЕНИЯ", "СОҢҒЫ ЕСЕПТЕУЛЕР", "RECENT EARNINGS")}</div>
              {recent.slice(0, 3).map((r, i) => (
                <div key={i} className="treasury-recent-row">
                  <span className="treasury-recent-item-label">{r.label}</span>
                  <span className="treasury-recent-item-gain">+{r.gain} ⌾</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent accruals — landscape ticker at bottom */}
      {tickerItems && (
        <div className="treasury-ticker-ls" aria-hidden="true">
          <div className="treasury-ticker-badge">{t("НАЧИСЛЕНИЯ", "ЕСЕПТЕУЛЕР", "EARNINGS")}</div>
          <div className="treasury-ticker-track">
            <div className="treasury-ticker-inner">{tickerItems}  │  {tickerItems}</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function MatchSetup({ profile, settings, auth, onBackToLogin, onSignOut, onHorseRename, onHorseCreate, onHorseDelete, onSettingChange, onStart, onRiderRename, onBuyItem, onBuyHorse, onExpandStable, stableSlotCost, onEquipItem, onListItem, onCancelListing, onPurchase, onEquipFromInventory }) {
  const ownedCount = profile.ownedHorses.length;
  const selectedHorse = profile.ownedHorses.find((horse) => horse.id === settings.horseId) ?? profile.ownedHorses[0];
  const selectedMode = gameModeById(settings.modeId);
  const onlineMode = selectedMode.id === "online_room";
  const [navTab, setNavTab] = useState("game");
  const [onlineReady, setOnlineReady] = useState(false);
  const [onlineStartRequest, setOnlineStartRequest] = useState(0);
  const [onlineLobbyState, setOnlineLobbyState] = useState(EMPTY_ONLINE_STATE);
  const [editingRider, setEditingRider] = useState(false);
  const [draftRiderName, setDraftRiderName] = useState(profile.riderName);
  const [stableTab, setStableTab] = useState("stable");
  const [listingDraft, setListingDraft] = useState(null);
  const [wizardStep, setWizardStep] = useState(0);
  const [homeScreen, setHomeScreen] = useState(true);
  const [stableCardOpen, setStableCardOpen] = useState(false);
  const [showCoinShop, setShowCoinShop] = useState(false);
  const [showCoinScreen, setShowCoinScreen] = useState(false);
  const [showContest, setShowContest] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  function lsGet(key, def) { try { const v = localStorage.getItem(key); return v !== null ? v : def; } catch { return def; } }
  const [lang, setLangState] = useState(() => settings.lang ?? lsGet("kokpar_lang", "ru"));
  const [sfxVol, setSfxVol] = useState(() => settings.sfxVol ?? Number(lsGet("kokpar_sfx", "78")));
  const [musicVol, setMusicVol] = useState(() => settings.musicVol ?? Number(lsGet("kokpar_music", "42")));
  const [vibration, setVibration] = useState(() => settings.vibration !== null ? settings.vibration : lsGet("kokpar_vibration", "true") !== "false");
  const [cameraMode, setCameraMode] = useState(() => settings.cameraMode ?? lsGet("kokpar_camera", "back"));
  const [leftHand, setLeftHand] = useState(() => settings.leftHand !== null ? settings.leftHand : lsGet("kokpar_lefthand", "false") === "true");
  const [hints, setHints] = useState(() => settings.hints !== null ? settings.hints : lsGet("kokpar_hints", "true") !== "false");
  const [joystickSensitivity, setJoystickSensitivity] = useState(() => settings.joystickSensitivity ?? 50);

  // Sync UI settings when Supabase profile loads (settings prop updates)
  useEffect(() => { if (settings.lang !== null && settings.lang !== undefined) setLangState(settings.lang); }, [settings.lang]);
  useEffect(() => { if (settings.sfxVol !== null && settings.sfxVol !== undefined) setSfxVol(settings.sfxVol); }, [settings.sfxVol]);
  useEffect(() => { if (settings.musicVol !== null && settings.musicVol !== undefined) setMusicVol(settings.musicVol); }, [settings.musicVol]);
  useEffect(() => { if (settings.vibration !== null && settings.vibration !== undefined) setVibration(settings.vibration); }, [settings.vibration]);
  useEffect(() => { if (settings.cameraMode !== null && settings.cameraMode !== undefined) setCameraMode(settings.cameraMode); }, [settings.cameraMode]);
  useEffect(() => { if (settings.leftHand !== null && settings.leftHand !== undefined) setLeftHand(settings.leftHand); }, [settings.leftHand]);
  useEffect(() => { if (settings.hints !== null && settings.hints !== undefined) setHints(settings.hints); }, [settings.hints]);
  useEffect(() => { if (settings.joystickSensitivity !== null && settings.joystickSensitivity !== undefined) setJoystickSensitivity(settings.joystickSensitivity); }, [settings.joystickSensitivity]);

  function saveSetting(key, value, lsKey) {
    try { localStorage.setItem(lsKey, String(value)); } catch {}
    onSettingChange?.(key, value);
  }
  function toggleLang(l) { setLangState(l); saveSetting("lang", l, "kokpar_lang"); }
  const ky = lang === "ky";
  const kz = lang === "kz";
  const en = lang === "en";
  function t(ru, kz_text, en_text, ky_text) {
    if (lang === "ky") return ky_text ?? kz_text ?? ru;
    if (lang === "kz") return kz_text ?? ru;
    if (lang === "en") return en_text ?? ru;
    return ru;
  }

  const canStart = !onlineMode || onlineLobbyState.canStart;

  function goHome() {
    setHomeScreen(true);
    setNavTab("game");
    setWizardStep(0);
  }
  const startLabel = onlineMode ? onlineStartLabel(onlineLobbyState, t) : selectedMode.startLabel;

  const handleOnlineLobbyStateChange = useCallback((nextState) => {
    setOnlineLobbyState((currentState) => (sameOnlineState(currentState, nextState) ? currentState : nextState));
  }, []);

  useEffect(() => {
    setOnlineReady(false);
    setOnlineLobbyState(EMPTY_ONLINE_STATE);
  }, [settings.modeId, settings.teamSide, settings.horseId]);

  useEffect(() => {
    setWizardStep(0);
  }, [navTab]);

  function handleStart() {
    if (onlineMode) {
      setOnlineStartRequest((r) => r + 1);
      return;
    }
    onStart();
  }

  function submitRiderName(e) {
    e.preventDefault();
    onRiderRename?.(draftRiderName);
    setEditingRider(false);
  }

  function handleListEquipment(horseId, slotKey, itemId) {
    setListingDraft({ itemType: "equipment", itemId, slotKey, horseId, defaultPrice: 200 });
    setStableTab("market");
  }

  function handleListHorse(horseId) {
    const horse = profile.ownedHorses.find((h) => h.id === horseId);
    setListingDraft({ itemType: "horse", horseId, horseName: horse?.name, defaultPrice: 800 });
    setStableTab("market");
  }

  const MODE_INITIAL = { kokpar: "К", training: "Т", online_room: "О", kokbori: "К" };
  const MODE_ICON_COLOR = { kokpar: "gold", training: "gold", online_room: "blue", kokbori: "muted" };
  const MODE_IMG = {
    kokpar: "./images/modes/mode-kokpar.webp",
    training: "./images/modes/mode-training.webp",
    online_room: "./images/modes/mode-online.webp",
  };
  const isTraining = selectedMode.id === "training";

  async function handleListItem(itemType, itemId, slotKey, horseId, price) {
    await onListItem?.(itemType, itemId, slotKey, horseId, price);
    setListingDraft(null);
  }

  return (
    <section className="setup" aria-label="Кокпар 3D">
      <div className="setup-panel stable-panel">
        <div className="status-bar-spacer" />

        {/* HOME SCREEN */}
        {homeScreen && (
          <>
            <div className="home-profile-row">
              <div className="home-avatar">{profile.riderName.slice(0, 1)}</div>
              <div className="home-profile-info">
                <span className="home-role">{t("Шабандоз", "Шабандоз", "Rider")}</span>
                <span className="home-name">{profile.riderName || "Ерлан"}</span>
              </div>
              <span className="home-level-chip">{t("Ур.", "Дең.", "Lv.")} {profile.level}</span>
              <div className="ef-air-chip"><span className="ef-air-dot" />{t("ЭФИР", "ЭФИР", "LIVE")}</div>
              <button className="home-coins-chip" type="button" onClick={() => setShowCoinShop(true)}>
                {formatCoins(profile.coins)} ⌾<span className="coins-chip-plus">+</span>
              </button>
            </div>

            <div className="home-scene-card">
              <img src="./images/modes/home-bg.webp" alt="" className="home-scene-bg" />
              <div className="home-scene-inner">
                <div className="home-scene-label">{t("СЕГОДНЯ НА АРЕНЕ", "БҮГІН АРЕНАДА", "TODAY ON ARENA")}</div>
                <div className="home-logo">{t("КОКПАР", "КӨКПАР", "KOKPAR")}</div>
                <div className="home-team-chips">
                  <div className="home-team-chip-blue">■ {t("СИНИЕ", "КӨКТЕР", "BLUE")}</div>
                  <span className="home-match-info">{settings.teamSize} × {settings.teamSize} · {String(settings.matchMinutes ?? 3).padStart(2, "0")}:00</span>
                  <div className="home-team-chip-red">■ {t("КРАСНЫЕ", "ҚЫЗЫЛДАР", "RED")}</div>
                </div>
              </div>
            </div>

            <div className="home-actions">
              <button
                className="start-button home-play-btn"
                type="button"
                onClick={() => { setHomeScreen(false); setNavTab("game"); setWizardStep(0); }}
              >
                {t("ОЙНАУ / ИГРАТЬ · PLAY", "ОЙНАУ / ОЙНАУ · PLAY", "ОЙНАУ / ИГРАТЬ · PLAY")}
              </button>
              <div className="home-sub-btns">
                <button type="button" className="home-sub-btn" onClick={() => { setHomeScreen(false); setNavTab("stable"); }}>
                  {t("Конюшня", "Қора", "Stable")}
                </button>
                <button type="button" className="home-sub-btn" onClick={() => setShowCoinScreen(true)}>
                  {t("Казна", "Қазына", "Treasury")}
                </button>
                <button type="button" className="home-sub-btn" onClick={() => { setHomeScreen(false); setNavTab("profile"); }}>
                  {t("Настройки", "Баптаулар", "Settings")}
                </button>
              </div>

              {/* Contest banner */}
              <button type="button" className="home-contest-banner" onClick={() => setShowContest(true)}>
                <span className="home-contest-icon">🏆</span>
                <span className="home-contest-copy">
                  <strong>{t("КОНКУРС · 1×1", "КОНКУРС · 1×1", "CONTEST · 1×1")}</strong>
                  <span>{t("Таблица лидеров · победи один на один", "Лидерлер кестесі · жеке жеңіс", "Leaderboard · 1v1 wins")}</span>
                </span>
                <span className="home-contest-arrow">›</span>
              </button>

              {auth.status !== "signed-in" && (
                <div className="home-guest-strip">
                  <span className="home-guest-dot" />
                  <span className="home-guest-text">{t("Гостевой профиль · сохраняется локально", "Қонақ профилі · жергілікті сақталады", "Guest profile · saved locally")}</span>
                  <button type="button" className="home-guest-login" onClick={onBackToLogin}>{t("Войти", "Кіру", "Sign in")}</button>
                </div>
              )}

              <button type="button" className="home-demeushire-row" onClick={() => { setHomeScreen(false); setNavTab("about"); }}>
                <span className="home-demeushire-icon" style={{ fontStyle: "normal", fontWeight: 700, fontSize: 13, width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(208,160,48,.18)", borderRadius: 0, color: "#d4a028" }}>i</span>
                <span className="home-demeushire-text">
                  <strong>{t("Об игре", "Ойын туралы", "About")}</strong>
                  <span>{t("Веб-версия · полная игра в разработке", "Веб-нұсқа · толық ойын әзірленуде", "Web version · full game in development")}</span>
                </span>
                <span className="home-demeushire-arrow">›</span>
              </button>
            </div>

            {/* News ticker */}
            <div className="ef-ticker" aria-hidden="true">
              <div className="ef-ticker-label">{t("ЖАҢАЛЫҚ", "ЖАҢАЛЫҚ", "NEWS")}</div>
              <div className="ef-ticker-track">
                <div className="ef-ticker-inner">
                  {[...EFIR_NEWS, ...EFIR_NEWS].map((item, i) => (
                    <span key={i} className="ef-ticker-item">{item.ru}</span>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Top bar (hidden on game step 0 and on settings — those screens have their own header) */}
        {!homeScreen && !(navTab === "game" && wizardStep === 0) && navTab !== "profile" && navTab !== "stable" && (
          <div className="setup-topbar">
            <span className="setup-topbar-title">Кокпар 3D</span>
            <button className="setup-topbar-coins" type="button" onClick={() => setShowCoinShop(true)}>
              {formatCoins(profile.coins)} ⌾<span className="coins-chip-plus">+</span>
            </button>
          </div>
        )}

        {/* Scrollable content */}
        {!homeScreen && (
        <div className="setup-content">

          {/* TAB: ИГРА */}
          {navTab === "game" && (
            <div className="tab-pane">

              {/* Step 0 — mode selection (P2 design) */}
              {wizardStep === 0 && (
                <div className="p2-mode">
                  {/* Header */}
                  <div className="p2-header">
                    <button type="button" className="p2-back-btn" onClick={goHome}>‹</button>
                    <span className="p2-title-chip">{t("РЕЖИМ", "РЕЖИМ", "MODE")}</span>
                    <span className="p2-step-counter">{t("ШАГ", "ҚАД.", "STEP")} <strong>1</strong> / 2</span>
                  </div>

                  {/* Card list */}
                  <div className="p2-card-list">
                    {GAME_MODES.map((mode, modeIdx) => {
                      const isActive = settings.modeId === mode.id;
                      const MODE_SHORT_DESC = {
                        kokpar: t("Классика · матч на круг или казан", "Матч — шеңбер немесе қазан", "Classic · circle or kazan match"),
                        training: t("Подбор серке и броски", "Серке алу және лақтыру", "Pick up serke and throw"),
                        online_room: t("Комната по коду", "Код бойынша бөлме", "Room by code")
                      };
                      const modeNum = String(modeIdx + 1).padStart(2, "0");

                      if (isActive) {
                        return (
                          <div key={mode.id} className="p2-card-active">
                            {MODE_IMG[mode.id] && (
                              <img src={MODE_IMG[mode.id]} alt={mode.name} className="p2-card-img" />
                            )}
                            <div className="p2-card-grad" />
                            <div className="p2-card-inner">
                              <div className="p2-card-numrow">
                                <span className="p2-num">{modeNum}</span>
                                <span className="p2-vybrano">{t("ВЫБРАНО", "ТАҢДАЛДЫ", "SELECTED")}</span>
                              </div>
                              <div className="p2-card-name">{mode.name}</div>
                              <p className="p2-card-desc">{MODE_SHORT_DESC[mode.id]}</p>
                              <button
                                type="button"
                                className="p2-dalye-btn"
                                disabled={selectedMode.soon}
                                onClick={() => setWizardStep(1)}
                              >
                                <span>{t("ДАЛЕЕ", "ӘРІ ҚАРАЙ", "NEXT")}</span>
                                <span>▶</span>
                              </button>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <button
                          key={mode.id}
                          type="button"
                          className={`p2-card-inactive${mode.soon ? " p2-card-soon" : ""}`}
                          disabled={mode.soon}
                          onClick={() => onSettingChange("modeId", mode.id)}
                        >
                          {MODE_IMG[mode.id] && (
                            <img src={MODE_IMG[mode.id]} alt={mode.name} className="p2-card-img-bg" />
                          )}
                          <div className="p2-card-grad-h" />
                          <div className="p2-card-inner-inactive">
                            <span className="p2-num-inactive">{modeNum}</span>
                            <div>
                              <div className="p2-card-name-inactive">{mode.name.toUpperCase()}</div>
                              <div className="p2-card-desc-inactive">{MODE_SHORT_DESC[mode.id]}</div>
                            </div>
                          </div>
                          {mode.id === "online_room" && !mode.soon && (
                            <span className="p2-live-badge">● LIVE</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Step 1 — online lobby */}
              {wizardStep >= 1 && onlineMode && (
                <div className="wizard-section">
                  <div className="wizard-step-header">
                    <button type="button" className="wizard-back-btn" onClick={() => setWizardStep(0)}>‹</button>
                    <span className="wizard-step-title">{t("Комната", "Бөлме", "Room")}</span>
                  </div>
                  <OnlineRoomLobby
                    auth={auth}
                    profile={profile}
                    selectedHorse={selectedHorse}
                    settings={settings}
                    ready={onlineReady}
                    startRequest={onlineStartRequest}
                    onReadyChange={setOnlineReady}
                    onTeamChange={(teamSide) => onSettingChange("teamSide", teamSide)}
                    onBackToLogin={onBackToLogin}
                    onLobbyStateChange={handleOnlineLobbyStateChange}
                    onRoomStart={onStart}
                  />
                  <div className="tab-footer wizard-footer">
                    <button className="start-button" type="button" onClick={handleStart} disabled={!canStart}>
                      <Play size={19} fill="currentColor" strokeWidth={2.4} />
                      <span>{startLabel}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Step 1 — match settings (kokpar / training) */}
              {wizardStep === 1 && !onlineMode && (
                <div className="wizard-section">
                  <div className="wizard-step-header">
                    <button type="button" className="wizard-back-btn" onClick={() => setWizardStep(0)}>‹</button>
                    <span className="wizard-step-title">{isTraining ? t("Тренировка", "Тренировка", "Training") : t("ПЕРЕД МАТЧЕМ", "МАТЧ АЛДЫНДА", "PRE-MATCH")}</span>
                    {!isTraining && <span className="wizard-step-counter">{t("ШАГ 2 / 2", "ҚАД. 2 / 2", "STEP 2 / 2")}</span>}
                  </div>

                  {!isTraining && (
                    <div className="match-setup-teams">
                      <div className="match-setup-team blue">
                        <span className="match-setup-team-label">{t("СИНИЕ · ВЫ", "КӨК · СІЗ", "BLUE · YOU")}</span>
                        <span className="match-setup-team-name">{profile.riderName || "Ерлан"}{(settings.teamSize ?? 3) > 1 && <><br /><small>+ {(settings.teamSize ?? 3) - 1} {t("ИИ", "ЖИ", "AI")}</small></>}</span>
                      </div>
                      <div className="match-setup-vs">
                        <span>{String(settings.matchMinutes ?? 3).padStart(2, "0")}:00</span>
                      </div>
                      <div className="match-setup-team red">
                        <span className="match-setup-team-label">{t("КРАСНЫЕ", "ҚЫЗЫЛ", "RED")}</span>
                        <span className="match-setup-team-name">{settings.teamSize ?? 3} {t("ИИ", "ЖИ", "AI")}<br /><small>{t("Норма", "Орташа", "Normal")}</small></span>
                      </div>
                    </div>
                  )}

                  <p className="wizard-label">{t("ВОРОТА", "ҚАҚПА", "GOAL")}</p>
                  <div className="wizard-side-grid">
                    <button type="button"
                      className={`wizard-option-card${settings.goalType === "kazan" ? " active" : ""}${selectedMode.goalLocked ? " disabled" : ""}`}
                      style={{ flexDirection: "column", height: "auto", padding: "13px 14px", display: "flex", alignItems: "flex-start", gap: 4 }}
                      disabled={selectedMode.goalLocked}
                      onClick={() => onSettingChange("goalType", "kazan")}>
                      <strong style={{ fontFamily: "Oswald, sans-serif", fontSize: 17, fontWeight: 600 }}>{t("Казан", "Қазан", "Kazan")}</strong>
                      <span style={{ fontFamily: "Manrope, sans-serif", fontSize: 12, color: "rgba(214,178,110,.75)" }}>{t("Препятствие", "Кедергі", "Obstacle")}</span>
                    </button>
                    <button type="button"
                      className={`wizard-option-card${settings.goalType === "circle" ? " active" : ""}${selectedMode.goalLocked ? " disabled" : ""}`}
                      style={{ flexDirection: "column", height: "auto", padding: "13px 14px", display: "flex", alignItems: "flex-start", gap: 4 }}
                      disabled={selectedMode.goalLocked}
                      onClick={() => onSettingChange("goalType", "circle")}>
                      <strong style={{ fontFamily: "Oswald, sans-serif", fontSize: 17, fontWeight: 600 }}>{t("Круг", "Шеңбер", "Circle")}</strong>
                      <span style={{ fontFamily: "Manrope, sans-serif", fontSize: 12, color: "rgba(214,178,110,.75)" }}>{t("Разметка на земле", "Жерде белгілеу", "Ground marking")}</span>
                    </button>
                  </div>

                  {!isTraining && (
                    <>
                      <p className="wizard-label">{t("Состав", "Құрам", "Teams")}</p>
                      <div className="wizard-four-grid">
                        {[1, 3, 4, 5].map((size) => (
                          <button key={size} type="button"
                            className={`wizard-option-card${settings.teamSize === size ? " active" : ""}`}
                            onClick={() => onSettingChange("teamSize", size)}>
                            {size} × {size}
                          </button>
                        ))}
                      </div>

                      <p className="wizard-label">{t("Время", "Уақыт", "Time")}</p>
                      <div className="wizard-three-grid">
                        {[
                          { minutes: 2, label: `2 ${t("мин", "мин", "min")}` },
                          { minutes: 3, label: `3 ${t("мин", "мин", "min")}` },
                          { minutes: 5, label: `5 ${t("мин", "мин", "min")}` }
                        ].map(({ minutes, label }) => (
                          <button key={minutes} type="button"
                            className={`wizard-option-card${settings.matchMinutes === minutes ? " active" : ""}`}
                            onClick={() => onSettingChange("matchMinutes", minutes)}>
                            {label}
                          </button>
                        ))}
                      </div>

                      <p className="wizard-label">{t("Сторона", "Жақ", "Side")}</p>
                      <div className="wizard-side-grid">
                        <button type="button" className={`wizard-side-card blue${settings.teamSide !== "red" ? " active" : ""}`}
                          onClick={() => onSettingChange("teamSide", "blue")}>
                          <span style={{ width: 12, height: 12, borderRadius: 3, background: "#2590d0", display: "inline-block", flexShrink: 0 }} />
                          <strong>{t("Синие", "Көк", "Blue")}</strong>
                        </button>
                        <button type="button" className={`wizard-side-card red${settings.teamSide === "red" ? " active" : ""}`}
                          onClick={() => onSettingChange("teamSide", "red")}>
                          <span style={{ width: 12, height: 12, borderRadius: 3, background: "#e04535", display: "inline-block", flexShrink: 0 }} />
                          <strong>{t("Красные", "Қызыл", "Red")}</strong>
                        </button>
                      </div>
                    </>
                  )}

                  {!isTraining && (
                    <>
                      <p className="wizard-label">{t("СОПЕРНИК", "ҚАРСЫЛАС", "OPPONENT")}</p>
                      <div className="wizard-diff-seg">
                        {[
                          { id: "easy",   label: t("ЛЕГКО", "ЖЕҢІЛ", "EASY")  },
                          { id: "normal", label: t("НОРМА", "ОРТАША", "NORMAL") },
                          { id: "hard",   label: t("ЖЁСТКО", "ҚИЫН", "HARD") },
                          { id: "imba",   label: "ИМБА" }
                        ].map(({ id, label }) => (
                          <button key={id} type="button"
                            className={`wizard-diff-seg-btn${(settings.difficulty ?? "normal") === id ? " active" : ""}${id === "imba" ? " imba" : ""}`}
                            onClick={() => onSettingChange("difficulty", id)}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <p className="wizard-label">{t("СВЕТ", "ЖАРЫҚ", "LIGHTING")}</p>
                  <div className="wizard-diff-seg">
                    {[
                      { id: "golden", label: t("ЗАКАТ", "БАТЫС", "SUNSET") },
                      { id: "midday", label: t("ПОЛДЕНЬ", "ТҮСТЕН КЕЙІН", "MIDDAY") }
                    ].map(({ id, label }) => (
                      <button key={id} type="button"
                        className={`wizard-diff-seg-btn${(settings.lightPreset ?? "golden") === id ? " active" : ""}`}
                        onClick={() => onSettingChange("lightPreset", id)}>
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="tab-footer wizard-footer">
                    <button
                      type="button"
                      className="horse-strip"
                      onClick={() => setNavTab("stable")}
                      aria-label={t("Сменить лошадь", "Жылқыны ауыстыру", "Change horse")}
                    >
                      <span className="horse-strip-avatar">{selectedHorse.name.slice(0, 1)}</span>
                      <span className="horse-strip-info">
                        <strong>{selectedHorse.name}</strong>
                        <span>Арғымақ · {t("Баланс", "Баланс", "Balance")} · {t("Ур.", "Дең.", "Lv.")} {selectedHorse.level}</span>
                      </span>
                      <span style={{ font: "700 12px Manrope, sans-serif", color: "#3aabee" }}>{t("Сменить", "Ауыстыру", "Change")}</span>
                    </button>
                    <button className="start-button home-play-btn" type="button" onClick={handleStart} disabled={!canStart}>
                      {t("НА СТАРТ", "БАСТАУ", "START")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: КОНЮШНЯ */}
          {navTab === "stable" && (
            <div className="tab-pane">
              {!stableCardOpen && (
                <div className="st4-header">
                  <button type="button" className="p2-back-btn" onClick={goHome}>‹</button>
                  <span className="st4-title-chip">{t("КОНЮШНЯ", "ҚОРА", "STABLE")}</span>
                  <span className="st4-balance-chip">{formatCoins(profile.coins)} ⌾</span>
                </div>
              )}
              {!stableCardOpen && (
                <div className="st4-tabs">
                  <button type="button" className={`st4-tab-btn${stableTab === "stable" ? " active" : ""}`} onClick={() => setStableTab("stable")}>
                    {t("КОНЮШНЯ", "ҚОРА", "STABLE")}
                  </button>
                  <button type="button" className={`st4-tab-btn${stableTab === "shop" ? " active" : ""}`} onClick={() => setStableTab("shop")}>
                    {t("МАГАЗИН", "ДҮКЕН", "SHOP")}
                  </button>
                  <button type="button" className={`st4-tab-btn${stableTab === "market" ? " active" : ""}`} onClick={() => setStableTab("market")}>
                    {t("ТОРГИ", "АУКЦИОН", "AUCTION")}
                  </button>
                </div>
              )}

              {stableTab === "stable" && (
                <HorseStable
                  ownedHorses={profile.ownedHorses}
                  stableCapacity={profile.stableCapacity}
                  horseId={settings.horseId}
                  profile={profile}
                  t={t}
                  onHorseChange={(horseId) => onSettingChange("horseId", horseId)}
                  onHorseRename={onHorseRename}
                  onHorseCreate={onHorseCreate}
                  onHorseDelete={onHorseDelete}
                  onEquipItem={onEquipItem}
                  onListEquipment={handleListEquipment}
                  onListHorse={handleListHorse}
                  onEquipFromInventory={onEquipFromInventory}
                  onExpandStable={onExpandStable}
                  stableSlotCost={stableSlotCost}
                  onGoToShop={() => setStableTab("shop")}
                  onGoToMatch={() => { setNavTab("game"); setWizardStep(0); }}
                  onCardOpenChange={setStableCardOpen}
                />
              )}
              {stableTab === "shop" && (
                <Shop profile={profile} onBuyHorse={onBuyHorse} t={t} />
              )}
              {stableTab === "market" && (
                <Marketplace
                  profile={profile}
                  listingDraft={listingDraft}
                  onListItem={handleListItem}
                  onCancelListing={onCancelListing}
                  onPurchase={onPurchase}
                />
              )}
            </div>
          )}

          {/* TAB: ИСТОРИЯ */}
          {navTab === "history" && (
            <div className="tab-pane">
              <div className="wizard-step-header">
                <button type="button" className="wizard-back-btn" onClick={goHome}>‹</button>
                <span className="wizard-step-title">{t("История", "Тарих", "History")}</span>
              </div>
              <MatchHistory t={t} />
            </div>
          )}

          {/* TAB: ОБ ИГРЕ */}
          {navTab === "about" && (
            <AboutGame t={t} onBack={goHome} auth={auth} />
          )}

          {/* TAB: ДЕМЕУШІЛІК (скрыт, оставлен для совместимости) */}
          {false && navTab === "demeushire" && (
            <Demeushire t={t} onBack={goHome} />
          )}

          {/* TAB: БАПТАУЛАР / НАСТРОЙКИ */}
          {navTab === "profile" && (
            <div className="tab-pane">
              <div className="wizard-step-header">
                <button type="button" className="wizard-back-btn" onClick={goHome}>‹</button>
                <span className="wizard-step-title">{t("Настройки", "Баптаулар", "Settings")}</span>
              </div>
              <div className="settings-page">

                {/* Language */}
                <div className="settings-section-label">{t("Язык", "Тіл", "Language")}</div>
                <div className="settings-seg">
                  <button type="button" className={`settings-seg-btn${ky ? " active" : ""}`} onClick={() => toggleLang("ky")}>Кыргызча</button>
                  <button type="button" className={`settings-seg-btn${kz ? " active" : ""}`} onClick={() => toggleLang("kz")}>Қазақша</button>
                  <button type="button" className={`settings-seg-btn${!ky && !kz && !en ? " active" : ""}`} onClick={() => toggleLang("ru")}>Русский</button>
                  <button type="button" className={`settings-seg-btn${en ? " active" : ""}`} onClick={() => toggleLang("en")}>English</button>
                </div>

                {/* Sound */}
                <div className="settings-section-label">{t("Звук", "Дыбыс", "Sound")}</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Эффекты", "Эффекттер", "Effects")}</span>
                    <input type="range" className="settings-slider" min={0} max={100} value={sfxVol}
                      style={{"--fill": sfxVol + "%"}}
                      onChange={(e) => { const v = Number(e.target.value); e.target.style.setProperty("--fill", v + "%"); setSfxVol(v); saveSetting("sfxVol", v, "kokpar_sfx"); }} />
                    <span className="settings-row-val">{sfxVol}%</span>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Музыка", "Музыка", "Music")}</span>
                    <input type="range" className="settings-slider" min={0} max={100} value={musicVol}
                      style={{"--fill": musicVol + "%"}}
                      onChange={(e) => { const v = Number(e.target.value); e.target.style.setProperty("--fill", v + "%"); setMusicVol(v); saveSetting("musicVol", v, "kokpar_music"); }} />
                    <span className="settings-row-val">{musicVol}%</span>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Вибрация", "Діріл", "Vibration")}</span>
                    <button type="button" className={`settings-toggle${vibration ? " on" : ""}`}
                      onClick={() => { const v = !vibration; setVibration(v); saveSetting("vibration", v, "kokpar_vibration"); }}>
                      <span className="settings-toggle-thumb" />
                    </button>
                  </div>
                </div>

                {/* Camera / Controls */}
                <div className="settings-section-label">{t("Управление", "Басқару", "Controls")}</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Камера", "Камера", "Camera")}</span>
                    <div className="settings-seg-sm">
                      <button type="button" className={`settings-seg-btn-sm${cameraMode === "tv" ? " active" : ""}`}
                        onClick={() => { setCameraMode("tv"); saveSetting("cameraMode", "tv", "kokpar_camera"); }}>TV</button>
                      <button type="button" className={`settings-seg-btn-sm${cameraMode === "back" ? " active" : ""}`}
                        onClick={() => { setCameraMode("back"); saveSetting("cameraMode", "back", "kokpar_camera"); }}>{t("За спиной", "Артта", "Behind")}</button>
                    </div>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Джойстик", "Джойстик", "Joystick")}</span>
                    <input type="range" className="settings-slider" min={10} max={100} value={joystickSensitivity}
                      style={{"--fill": joystickSensitivity + "%"}}
                      onChange={(e) => { const v = Number(e.target.value); e.target.style.setProperty("--fill", v + "%"); setJoystickSensitivity(v); saveSetting("joystickSensitivity", v, "kokpar_joystick"); }} />
                    <span className="settings-row-val">{joystickSensitivity}%</span>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Левша", "Сол қол", "Left-handed")}</span>
                    <button type="button" className={`settings-toggle${leftHand ? " on" : ""}`}
                      onClick={() => { const v = !leftHand; setLeftHand(v); saveSetting("leftHand", v, "kokpar_lefthand"); }}>
                      <span className="settings-toggle-thumb" />
                    </button>
                  </div>
                  <div className="settings-row">
                    <span className="settings-row-label">{t("Подсказки", "Кеңестер", "Hints")}</span>
                    <button type="button" className={`settings-toggle${hints ? " on" : ""}`}
                      onClick={() => { const v = !hints; setHints(v); saveSetting("hints", v, "kokpar_hints"); }}>
                      <span className="settings-toggle-thumb" />
                    </button>
                  </div>
                </div>

                {/* Account row — at bottom per design */}
                <div className="settings-account-row">
                  <div className="settings-account-avatar">{profile.riderName.slice(0, 1)}</div>
                  <div className="settings-account-info">
                    {editingRider ? (
                      <form className="rider-name-form" onSubmit={submitRiderName}>
                        <input aria-label={t("Имя игрока", "Ойыншы аты", "Player name")} maxLength={24} value={draftRiderName}
                          onChange={(e) => setDraftRiderName(e.target.value)} autoFocus />
                        <button type="submit"><Check size={14} strokeWidth={2.7} /></button>
                        <button type="button" onClick={() => { setEditingRider(false); setDraftRiderName(profile.riderName); }}>
                          <X size={14} strokeWidth={2.7} />
                        </button>
                      </form>
                    ) : (
                      <button type="button" className="settings-account-name-btn" onClick={() => { setDraftRiderName(profile.riderName); setEditingRider(true); }}>
                        <strong>{profile.riderName}</strong>
                        <Pencil size={11} strokeWidth={2.4} />
                      </button>
                    )}
                    <span>{auth.status === "signed-in" ? auth.email : t("Гостевой профиль", "Қонақ профилі", "Guest profile")}</span>
                  </div>
                  {auth.status === "signed-in" ? (
                    <button type="button" className="settings-signout-btn" onClick={onSignOut}>{t("Выйти", "Шығу", "Sign out")}</button>
                  ) : (
                    <button type="button" className="settings-signin-btn" onClick={onBackToLogin}>{t("Войти", "Кіру", "Sign in")}</button>
                  )}
                </div>

                <button type="button" className="demeushire-row demeushire-row--settings" onClick={() => setNavTab("about")}>
                  <span className="demeushire-icon" style={{ fontStyle: "normal", fontWeight: 700, fontSize: 12, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(208,160,48,.18)", borderRadius: 5, color: "#d4a028" }}>i</span>
                  <span className="demeushire-text">
                    <strong>{t("Об игре", "Ойын туралы", "About")}</strong>
                    <span>{t("Веб-версия · полная игра в разработке", "Веб-нұсқа · толық ойын әзірленуде", "Web version · full game in development")}</span>
                  </span>
                  <span className="demeushire-arrow">›</span>
                </button>

                <div className="settings-footer">Kokpar 3D · v0.9.0</div>
              </div>
            </div>
          )}

        </div>
        )}

        {/* Bottom navigation */}
        <nav className="bottom-nav" aria-label="Навигация">
          <button
            type="button"
            className={`bottom-nav-btn${navTab === "game" ? " active" : ""}`}
            onClick={() => setNavTab("game")}
          >
            <Play size={22} strokeWidth={2.2} />
            <span>{t("Игра", "Ойын", "Play")}</span>
          </button>
          <button
            type="button"
            className={`bottom-nav-btn${navTab === "stable" ? " active" : ""}`}
            onClick={() => setNavTab("stable")}
          >
            <Trophy size={22} strokeWidth={2.2} />
            <span>{t("Конюшня", "Қора", "Stable")}</span>
          </button>
          <button
            type="button"
            className={`bottom-nav-btn${navTab === "history" ? " active" : ""}`}
            onClick={() => setNavTab("history")}
          >
            <History size={22} strokeWidth={2.2} />
            <span>{t("История", "Тарих", "History")}</span>
          </button>
          <button
            type="button"
            className={`bottom-nav-btn${navTab === "profile" ? " active" : ""}`}
            onClick={() => setNavTab("profile")}
          >
            <User size={22} strokeWidth={2.2} />
            <span>{t("Профиль", "Профиль", "Profile")}</span>
          </button>
        </nav>

      </div>

      {/* ── Treasury (Казна) screen ── */}
      {showCoinScreen && <TreasuryScreen profile={profile} t={t} onClose={() => setShowCoinScreen(false)} />}

      {showCoinShop && (
        <div className="cshop-overlay" onClick={() => setShowCoinShop(false)}>
          <div className="cshop-sheet" onClick={(e) => e.stopPropagation()}>
            <span className="cshop-handle" />
            <div className="cshop-head">
              <span className="cshop-coin-circle" />
              <div className="cshop-head-info">
                <div className="cshop-head-title">{t("Пополнить монеты", "Монет толтыру", "Top up coins")}</div>
                <div className="cshop-head-balance">{t("Баланс", "Баланс", "Balance")} {formatCoins(profile.coins)} ⌾</div>
              </div>
            </div>
            <div className="cshop-packages">
              <div className="cshop-pkg">
                <div className="cshop-pkg-amount">300</div>
                <div className="cshop-pkg-price">299 ₸</div>
              </div>
              <div className="cshop-pkg cshop-pkg--featured">
                <span className="cshop-pkg-badge">{t("выгодно", "тиімді", "best value")}</span>
                <div className="cshop-pkg-amount">2 000</div>
                <div className="cshop-pkg-price cshop-pkg-price--featured">1 690 ₸</div>
              </div>
              <div className="cshop-pkg">
                <div className="cshop-pkg-amount">5 000</div>
                <div className="cshop-pkg-price">3 990 ₸</div>
              </div>
            </div>
            <div className="cshop-methods">
              <div className="cshop-method">Kaspi</div>
              <div className="cshop-method">Apple Pay</div>
              <div className="cshop-method">Google Play</div>
            </div>
            <button className="cshop-pay-btn" type="button" disabled>
              {t("Оплатить 1 690 ₸", "Төлеу 1 690 ₸", "Pay 1 690 ₸")}
            </button>
            <div className="cshop-ad-row">
              <div className="cshop-ad-icon">▶</div>
              <div className="cshop-ad-text">{t("Или посмотрите рекламу: +50 ⌾", "Немесе жарнама қараңыз: +50 ⌾", "Or watch an ad: +50 ⌾")}</div>
              <button className="cshop-ad-btn" type="button" disabled>{t("Смотреть", "Қарау", "Watch")}</button>
            </div>
          </div>
        </div>
      )}

      {/* Contest difficulty picker */}
      {showContest && (
        <div className="ct-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowContest(false); }}>
          <div className="ct-sheet">
            <div className="ct-header">
              <span className="ct-title">🏆 {t("Конкурс 1×1", "Конкурс 1×1", "Contest 1×1")}</span>
              <button className="ct-close" type="button" onClick={() => setShowContest(false)}>✕</button>
            </div>
            <p className="ct-desc">
              {t(
                "Выиграй матч 1×1 против ИИ. Очки зависят от сложности.",
                "1×1 матчта ЖИ-ға қарсы жең. Ұпай қиындыққа байланысты.",
                "Beat the AI in 1v1. Points depend on difficulty."
              )}
            </p>

            {auth.status !== "signed-in" ? (
              <div className="ct-auth-warn">
                <span>⚠️ {t("Для участия нужен аккаунт", "Қатысу үшін тіркелу қажет", "Account required to participate")}</span>
                <button className="ct-login-btn" type="button" onClick={() => { setShowContest(false); onBackToLogin(); }}>
                  {t("Войти / Зарегистрироваться", "Кіру / Тіркелу", "Sign in / Sign up")}
                </button>
              </div>
            ) : (
              <div className="ct-diff-list">
                {CONTEST_DIFFICULTIES.map((diff) => (
                  <button
                    key={diff.key}
                    className="ct-diff-btn"
                    type="button"
                    style={{ "--diff-color": diff.color }}
                    onClick={() => {
                      setShowContest(false);
                      onStart({ teamSize: 1, modeId: "kokpar", difficulty: diff.key, contestMode: true, goalType: "kazan" });
                    }}
                  >
                    <span className="ct-diff-label" style={{ color: diff.color }}>{t(diff.label, diff.labelKz, diff.label)}</span>
                    <span className="ct-diff-pts">
                      <span className="ct-diff-pts-num">×{diff.points}</span>
                      <span className="ct-diff-pts-text">{t("очк. за победу", "жеңіс ұпайы", "pts per win")}</span>
                    </span>
                    <span className="ct-diff-arrow">›</span>
                  </button>
                ))}
              </div>
            )}

            <button className="ct-lb-btn" type="button" onClick={() => { setShowContest(false); setShowLeaderboard(true); }}>
              📊 {t("Таблица лидеров", "Көшбасшылар кестесі", "Leaderboard")}
            </button>
          </div>
        </div>
      )}

      {/* Leaderboard */}
      {showLeaderboard && (
        <Leaderboard
          myRiderName={profile.riderName}
          onClose={() => setShowLeaderboard(false)}
        />
      )}
    </section>
  );
}
