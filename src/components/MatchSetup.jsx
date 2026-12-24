import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { gameModeById } from "../app/gameModes.js";
import { MatchOptions, matchSummary } from "./MatchOptions.jsx";
import { HorseStable } from "./HorseStable.jsx";
import { Marketplace } from "./Marketplace.jsx";
import { MatchHistory } from "./MatchHistory.jsx";
import { OnlineRoomLobby } from "./OnlineRoomLobby.jsx";
import { Shop } from "./Shop.jsx";
import { itemById } from "../app/shopItems.js";
import { hasPlayed } from "../app/firstMatch.js";
import { hasRoomInvite } from "../app/matchConfig.js";
import { AboutGame } from "./AboutGame.jsx";
import { makeLangT } from "../app/i18n.js";
import { LANGUAGES } from "../app/language.js";
import { Coins } from "./Coins.jsx";
import { CoinChip, ScreenHead } from "./ScreenHead.jsx";
import PwaInstallBanner from "./PwaInstallBanner.jsx";
import { SettingsControls } from "./SettingsControls.jsx";

export function MatchSetup({ profile, settings, auth, onBackToLogin, onSignOut, onHorseRename, onHorseDelete, onSettingChange, onStart, onQuickPlay, onShowRules, onRiderRename, onBuyItem, onBuyHorse, onEquipItem, onListItem, onCancelListing, onPurchase, onEquipFromInventory, sold, onSoldSeen }) {
  const selectedHorse = profile.ownedHorses.find((horse) => horse.id === settings.horseId) ?? profile.ownedHorses[0];
  const selectedMode = gameModeById(settings.modeId);
  const onlineMode = selectedMode.id === "online_room";
  const [navTab, setNavTab] = useState("game");
  const [editingRider, setEditingRider] = useState(false);
  const [draftRiderName, setDraftRiderName] = useState(profile.riderName);
  const [stableTab, setStableTab] = useState("stable");
  const [listingDraft, setListingDraft] = useState(null);
  // A friend's link opens their room, not the menu
  const [homeScreen, setHomeScreen] = useState(() => !(hasRoomInvite() && settings.modeId === "online_room"));
  const [stableCardOpen, setStableCardOpen] = useState(false);
  const [showCoinScreen, setShowCoinScreen] = useState(false);
  const lang = settings.lang ?? "ru";
  const t = makeLangT(lang);
  const back = t("Назад", "Артқа", "Back", "Артка");

  function goHome() {
    setHomeScreen(true);
    setNavTab("game");
  }

  function openTab(tab) {
    setHomeScreen(false);
    setNavTab(tab);
  }

  function openMode(modeId) {
    // Setting the mode resets the goal, so an unchanged mode is left alone
    if (settings.modeId !== modeId) onSettingChange("modeId", modeId);
    openTab("game");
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

  async function handleListItem(itemType, itemId, slotKey, horseId, price) {
    await onListItem?.(itemType, itemId, slotKey, horseId, price);
    setListingDraft(null);
  }

  // Match settings, the online room and the open horse card bring their own header
  const screenTitle = homeScreen
    ? null
    : navTab === "game"
      ? null
      : navTab === "stable"
        ? stableCardOpen ? null : t("Конюшня", "Қора", "Stable", "Аткана")
        : navTab === "history"
          ? t("История", "Тарих", "History", "Тарых")
          : navTab === "about"
            ? t("Об игре", "Ойын туралы", "About the game", "Оюн жөнүндө")
            : t("Настройки", "Баптаулар", "Settings", "Жөндөөлөр");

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
                <span className="home-name">{profile.riderName}</span>
                <span className="home-role">{selectedHorse.name}</span>
              </div>
              <span className="home-level-chip">{t("Ур.", "Дең.", "Lv.")} {profile.level}</span>
              <CoinChip coins={profile.coins} onClick={() => setShowCoinScreen(true)} label={t("Монеты", "Монеталар", "Coins", "Тыйындар")} />
            </div>

            <div className="home-scene-card">
              <img src="./images/modes/home-bg.webp" alt="" className="home-scene-bg" />
              {hasPlayed(profile) && <PwaInstallBanner t={t} />}
              <div className="home-scene-inner">
                <div className="home-logo">{t("КОКПАР", "КӨКПАР", "KOKPAR", "КӨК БӨРҮ")}</div>
              </div>
            </div>

            <div className="home-actions">
              {sold && (
                <div className="market-notice" role="status">
                  <span>{t("На рынке купили", "Базарда сатылды", "Sold on the market", "Базарда сатылды")}: {sold.names.map((name) => itemById(name)?.name ?? name).join(", ")}. +{sold.total}<i className="coin" /></span>
                  <button type="button" className="btn-line" onClick={onSoldSeen}>{t("Хорошо", "Жақсы", "OK", "Жакшы")}</button>
                </div>
              )}
              <button className="qm-play" type="button" onClick={onQuickPlay}>
                {t("Играть", "Ойнау", "Play", "Ойноо")}
                <small>
                  {hasPlayed(profile)
                    ? matchSummary(settings, t)
                    : t("первый матч, лёгкие соперники", "бірінші матч, жеңіл қарсыластар", "first match, easy opponents", "биринчи матч, жеңил атаандаштар")}
                </small>
              </button>
              <div className="qm-row">
                <button type="button" onClick={() => onStart({ modeId: "training" })}>{t("Тренировка", "Жаттығу", "Training", "Машыгуу")}</button>
                <button type="button" onClick={() => openMode("online_room")}>{t("С друзьями", "Достармен", "With friends", "Достор менен")}</button>
                <button type="button" onClick={() => openMode("kokpar")}>{t("Настроить матч", "Матчты баптау", "Match settings", "Матчты жөндөө")}</button>
              </div>
              <div className="qm-links">
                <button type="button" onClick={onShowRules}>{t("Как играть", "Қалай ойнайды", "How to play", "Кантип ойнойт")}</button>
                <button type="button" onClick={() => openTab("stable")}>{t("Конюшня", "Қора", "Stable", "Аткана")}</button>
                <button type="button" onClick={() => openTab("history")}>{t("История", "Тарих", "History", "Тарых")}</button>
                <button type="button" onClick={() => openTab("profile")}>{t("Настройки", "Баптаулар", "Settings", "Жөндөөлөр")}</button>
              </div>

              {auth.status !== "signed-in" && (
                <div className="home-guest-strip">
                  <span className="home-guest-dot" />
                  <span className="home-guest-text">{t("Прогресс хранится только на этом устройстве", "Прогресс тек осы құрылғыда сақталады", "Progress is kept on this device only", "Прогресс ушул түзмөктө гана сакталат")}</span>
                  <button type="button" className="home-guest-login" onClick={onBackToLogin}>{t("Войти", "Кіру", "Sign in")}</button>
                </div>
              )}

              <button type="button" className="home-about" onClick={() => openTab("about")}>{t("Об игре", "Ойын туралы", "About the game", "Оюн жөнүндө")}</button>
            </div>

          </>
        )}

        {screenTitle && (
          <ScreenHead title={screenTitle} backLabel={back} onBack={goHome}>
            {navTab === "stable" && <CoinChip coins={profile.coins} onClick={() => setShowCoinScreen(true)} label={t("Монеты", "Монеталар", "Coins", "Тыйындар")} />}
          </ScreenHead>
        )}

        {/* Scrollable content */}
        {!homeScreen && (
        <div className="setup-content">

          {/* TAB: ИГРА */}
          {navTab === "game" && (
            <div className="tab-pane">

              {/* Online lobby */}
              {onlineMode && (
                <OnlineRoomLobby
                  auth={auth}
                  profile={profile}
                  selectedHorse={selectedHorse}
                  settings={settings}
                  onTeamChange={(teamSide) => onSettingChange("teamSide", teamSide)}
                  onArenaChange={(venue) => onSettingChange("venue", venue)}
                  onBackToLogin={onBackToLogin}
                  onBack={goHome}
                  onRoomStart={onStart}
                />
              )}

              {!onlineMode && (
                <MatchOptions
                  settings={settings}
                  horse={selectedHorse}
                  t={t}
                  onChange={onSettingChange}
                  onChangeHorse={() => setNavTab("stable")}
                  onBack={goHome}
                  onStart={() => onStart()}
                />
              )}
            </div>
          )}

          {/* TAB: КОНЮШНЯ */}
          {navTab === "stable" && (
            <div className="tab-pane">
              {!stableCardOpen && (
                <div className="tabs" role="tablist">
                  {[
                    ["stable", t("Мои кони", "Аттарым", "My horses", "Аттарым")],
                    ["shop", t("Магазин", "Дүкен", "Shop", "Дүкөн")],
                    ["market", t("Рынок", "Базар", "Market", "Базар")]
                  ].map(([id, label]) => (
                    <button key={id} type="button" role="tab" aria-selected={stableTab === id} className={stableTab === id ? "active" : ""} onClick={() => setStableTab(id)}>{label}</button>
                  ))}
                </div>
              )}

              {stableTab === "stable" && (
                <HorseStable
                  ownedHorses={profile.ownedHorses}
                  horseId={settings.horseId}
                  profile={profile}
                  t={t}
                  onHorseChange={(horseId) => onSettingChange("horseId", horseId)}
                  onHorseRename={onHorseRename}
                  onHorseDelete={onHorseDelete}
                  onEquipItem={onEquipItem}
                  onListEquipment={handleListEquipment}
                  onListHorse={handleListHorse}
                  onEquipFromInventory={onEquipFromInventory}
                  onGoToShop={() => setStableTab("shop")}
                  onGoToMatch={onQuickPlay}
                  onCardOpenChange={setStableCardOpen}
                />
              )}
              {stableTab === "shop" && (
                <Shop
                  profile={profile}
                  selectedHorse={selectedHorse}
                  onBuyHorse={(typeId, coatId) => { onBuyHorse(typeId, coatId); setStableTab("stable"); }}
                  t={t}
                />
              )}
              {stableTab === "market" && (
                <Marketplace
                  t={t}
                  signedIn={auth.status === "signed-in"}
                  onSignIn={onBackToLogin}
                  profile={profile}
                  selectedHorse={selectedHorse}
                  listingDraft={listingDraft}
                  onDraftClose={() => setListingDraft(null)}
                  onGoToStable={() => setStableTab("stable")}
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
              <MatchHistory t={t} onPlay={onQuickPlay} />
            </div>
          )}

          {/* TAB: ОБ ИГРЕ */}
          {navTab === "about" && (
            <AboutGame t={t} onPlay={onQuickPlay} />
          )}

          {/* TAB: БАПТАУЛАР / НАСТРОЙКИ */}
          {navTab === "profile" && (
            <div className="tab-pane">
              <div className="set-page">
                <div className="qm-langs" role="group" aria-label="Тіл · Язык · Language">
                  {LANGUAGES.map(({ id, name }) => (
                    <button key={id} type="button" className={`qm-lang${id === lang ? " active" : ""}`} aria-pressed={id === lang} onClick={() => onSettingChange("lang", id)}>{name}</button>
                  ))}
                </div>
                <SettingsControls settings={settings} t={t} onChange={onSettingChange} inMenu />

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

                <div className="settings-footer">Kokpar 3D · v0.9.0</div>
              </div>
            </div>
          )}

        </div>
        )}

      </div>

      {showCoinScreen && (
        <Coins
          profile={profile}
          t={t}
          onBack={() => setShowCoinScreen(false)}
          onShop={() => { setShowCoinScreen(false); setStableCardOpen(false); setStableTab("shop"); openTab("stable"); }}
        />
      )}
    </section>
  );
}
