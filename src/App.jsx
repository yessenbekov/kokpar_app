import { useEffect, useRef, useState } from "react";
import { saveContestWin } from "./app/contestStore.js";
import { SHOP_HORSES, horsePrice } from "./app/shopItems.js";
import { track } from "./app/analytics.js";
import { cgAdAfterMatch, cgLoadingStop, cgGameplayStart, cgGameplayStop } from "./app/crazygames.js";
import { FIRST_MATCH, hasPlayed, markRulesSeen, newcomerDefaults, rulesSeen } from "./app/firstMatch.js";
import { gameModeById } from "./app/gameModes.js";
import { makeLangT } from "./app/i18n.js";
import { initialLanguage, saveLanguage } from "./app/language.js";
import { hasRoomInvite, makeInitialHud, readUrlSettings, shouldAutoStart } from "./app/matchConfig.js";
import { claimMarketPayouts, createListing, cancelListing, purchaseListing } from "./app/marketplaceStore.js";
import { onlineMatchStore } from "./app/onlineMatches.js";
import { createOnlineMatchSync } from "./app/onlineMatchSync.js";
import { matchHistoryStore } from "./app/matchHistoryStore.js";
import { GOAL_PREFERENCE_REV, newOwnedHorse, sanitizePlayerProfile } from "./app/playerProfile.js";
import { playerProfileStore } from "./app/profileStore.js";
import { supabaseProfileStore } from "./app/supabaseProfileStore.js";
import { useSupabaseProfile } from "./app/useSupabaseProfile.js";
import { AuthGate } from "./components/AuthGate.jsx";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import { FieldRadar } from "./components/FieldRadar.jsx";
import { HowToPlay } from "./components/HowToPlay.jsx";
import { MatchHud } from "./components/MatchHud.jsx";
import { MatchReward } from "./components/MatchReward.jsx";
import { TutorialHints } from "./components/TutorialHints.jsx";
import { MatchSetup } from "./components/MatchSetup.jsx";
import { TouchControls } from "./components/TouchControls.jsx";
import { createKokparGame } from "./game/createKokparGame.js";
import { playMenuClick } from "./app/uiSound.js";
import { setMenuAmbience } from "./app/menuAmbience.js";

const JOYSTICK_RADIUS = 46;


export default function App() {
  const mountRef = useRef(null);
  const gameRef = useRef(null);
  const syncRef = useRef(null);
  const joystickRef = useRef(null);
  const initialProfileRef = useRef(null);
  if (!initialProfileRef.current) initialProfileRef.current = playerProfileStore.read();
  const [joystick, setJoystick] = useState({ active: false, x: 0, z: 0 });

  const [profile, setProfile] = useState(() => initialProfileRef.current);
  const [settings, setSettings] = useState(() => readUrlSettings(initialProfileRef.current));
  const [activeSettings, setActiveSettings] = useState(() => (shouldAutoStart() ? readUrlSettings(initialProfileRef.current) : null));
  const [hud, setHud] = useState(() => makeInitialHud());
  const [ready, setReady] = useState(false);
  const [sceneError, setSceneError] = useState("");
  const [feedbackEnabled, setFeedbackEnabled] = useState(() => localStorage.getItem("kokpar_feedback") !== "0");
  const [setupEntered, setSetupEntered] = useState(() => shouldAutoStart() || initialProfileRef.current.onboardingDone);
  const [signInOnly, setSignInOnly] = useState(false);
  const [rules, setRules] = useState(null); // "start" leads into the match, "menu" back to the menu
  const [matchReward, setMatchReward] = useState(null);
  const [syncStatus, setSyncStatus] = useState("idle");
  const [sold, setSold] = useState(null); // { total, names } of our offers other players bought
  const serverCoinsRef = useRef(Promise.resolve());
  const [isPortrait, setIsPortrait] = useState(() => window.innerWidth < window.innerHeight && window.innerWidth < 1024);
  const [showRotateHint, setShowRotateHint] = useState(false);
  const { authState, needsOnboarding, completeOnboarding, signInWithPassword, signInWithGoogle, signUp, resetPassword, signInWithEmail, signOut, syncProfile, applyMatchReward } = useSupabaseProfile({
    onProfileLoaded: loadSyncedProfile
  });

  function loadSyncedProfile(nextProfile) {
    setProfile(nextProfile);
    setSettings(readUrlSettings(nextProfile));
  }

  useEffect(() => {
    if (!mountRef.current || !activeSettings) return undefined;

    const settingsSnapshot = { ...activeSettings };
    const isOnlineHost = settingsSnapshot.onlineIsHost !== false;
    let matchFinished = false;
    let leaveTimer = null;
    const gameSettings = {
      ...activeSettings,
      matchSeconds: activeSettings.matchMinutes * 60,
      feedbackEnabled,
      onMatchEvent: (event) => {
        if (settingsSnapshot.onlineMatchId && isOnlineHost) {
          onlineMatchStore.recordEvent(settingsSnapshot.onlineMatchId, event).catch((error) => {
            console.warn("online match event failed", error);
          });
        }
        // The host started another match: back to the field
        if (event.type === "match_restarted") setMatchReward(null);
        if (event.type === "match_started") matchFinished = false;
        if (event.type === "match_finished") {
          matchFinished = true;
          handleMatchFinished(event, settingsSnapshot);
        }
      }
    };

    try {
      gameRef.current = createKokparGame(mountRef.current, setHud, gameSettings);
      gameRef.current.assetsReadyPromise.then(() => { setReady(true); cgLoadingStop(); }).catch(() => { setReady(true); cgLoadingStop(); });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown WebGL error";
      setSceneError(message);
      setReady(true);
      setHud({
        ...makeInitialHud(),
        message: "WebGL недоступен",
        submessage: "Открой игру в браузере с включенным аппаратным ускорением.",
        showBanner: true
      });
    }

    let stateBroadcastInterval = null;

    if (settingsSnapshot.onlineMatchId) {
      setSyncStatus("connecting");
      syncRef.current = createOnlineMatchSync({
        matchId: settingsSnapshot.onlineMatchId,
        isHost: isOnlineHost,
        onStatusChange: setSyncStatus,
        onReceiveState(state) {
          gameRef.current?.applyNetworkState(state);
        },
        onReceiveInput(input) {
          gameRef.current?.receiveNetworkInput(input);
        },
        onHostLeft() {
          if (matchFinished) return; // the result stays on the screen
          setHud((h) => ({
            ...h,
            message: "Хост вышел из игры",
            submessage: "Матч завершён. Возврат в меню…",
            showBanner: true
          }));
          leaveTimer = setTimeout(() => {
            gameRef.current?.destroy();
            gameRef.current = null;
            setActiveSettings(null);
            setReady(false);
            setSyncStatus("idle");
          }, 3000);
        }
      });

      // Supabase counts every message, sent and received (100 a second for the whole project on the free
      // plan), so the state goes out ten times a second and the input only when it changes
      stateBroadcastInterval = setInterval(() => {
        if (isOnlineHost) {
          const state = gameRef.current?.getNetworkState?.();
          if (state) syncRef.current?.sendState(state);
        } else {
          const input = gameRef.current?.getNetworkInput?.();
          if (input) syncRef.current?.sendInput(input);
        }
      }, isOnlineHost ? 100 : 50);
    }

    return () => {
      if (stateBroadcastInterval) clearInterval(stateBroadcastInterval);
      if (leaveTimer) clearTimeout(leaveTimer);
      if (isOnlineHost) syncRef.current?.notifyHostLeft();
      syncRef.current?.destroy();
      syncRef.current = null;
      setSyncStatus("idle");
      gameRef.current?.destroy();
      gameRef.current = null;
    };
  }, [activeSettings]);

  useEffect(() => {
    if (authState.status === "signed-in") setSetupEntered(true);
  }, [authState.status]);

  // When Supabase says profile is missing but we already have a local completed profile,
  // auto-sync the local profile to Supabase rather than forcing re-onboarding
  useEffect(() => {
    if (needsOnboarding && (initialProfileRef.current.onboardingDone || profile.onboardingDone)) {
      syncProfile(profile);
    }
  }, [needsOnboarding]);

  // The size comes from the page itself, not from window.innerWidth/innerHeight: iPhones may report
  // the previous size there and send no second "resize", which left the buttons outside the screen
  // until the phone was turned.
  useEffect(() => {
    const page = document.getElementById("root");
    function measure() {
      const { width, height } = page.getBoundingClientRect();
      if (!width || !height) return;
      document.documentElement.style.setProperty("--game-vw", `${width}px`);
      document.documentElement.style.setProperty("--game-vh", `${height}px`);
      setIsPortrait(width < height && width < 1024);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    window.addEventListener("pageshow", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("pageshow", measure);
    };
  }, []);

  useEffect(() => {
    if (!activeSettings || !isPortrait) return;

    setShowRotateHint(true);
    const timer = setTimeout(() => setShowRotateHint(false), 2500);

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
    if (!isIOS) {
      try {
        const el = document.documentElement;
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) req.call(el).then(() => {
          screen.orientation?.lock?.("landscape").catch(() => {});
        }).catch(() => {});
      } catch {}
    }

    return () => clearTimeout(timer);
  }, [activeSettings]);

  function setGameTouchInput(input) {
    gameRef.current?.setTouchInput?.(input);
  }

  function updateJoystick(event) {
    event.preventDefault();
    const rect = joystickRef.current?.getBoundingClientRect();
    if (!rect) return;

    const rawDx = event.clientX - (rect.left + rect.width / 2);
    const rawDz = event.clientY - (rect.top + rect.height / 2);
    // When game is rotated 90° CW in portrait, rotate input to match
    const dx = isPortrait && activeSettings ? rawDz : rawDx;
    const dz = isPortrait && activeSettings ? -rawDx : rawDz;
    const distance = Math.hypot(dx, dz);
    // At 50 full speed is at the rim; a higher setting needs a shorter push
    const radius = JOYSTICK_RADIUS * (1.5 - (settings.joystickSensitivity ?? 50) / 100);
    const scale = distance > radius ? radius / distance : 1;
    const x = (dx * scale) / radius;
    const z = (dz * scale) / radius;

    setJoystick({ active: true, x, z });
    setGameTouchInput({ x, z });
  }

  function startJoystick(event) {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateJoystick(event);
  }

  function releaseJoystick(event) {
    event.preventDefault();
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    setJoystick({ active: false, x: 0, z: 0 });
    setGameTouchInput({ x: 0, z: 0 });
  }

  function pressAction(event) {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setGameTouchInput({ action: true });
  }

  function releaseAction(event) {
    event.preventDefault();
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setGameTouchInput({ action: false });
  }

  function pressBodyCheck(event) {
    event.preventDefault();
    setGameTouchInput({ bodyCheck: true });
  }

  function releaseTouchControls(updateUi = true) {
    if (updateUi) setJoystick({ active: false, x: 0, z: 0 });
    setGameTouchInput({ x: 0, z: 0, action: false });
  }

  // Holding a button must steer the horse, not select text or bring up the browser's own menu
  useEffect(() => {
    if (!activeSettings) return undefined;
    const holdsControl = (event) => event.target.closest?.(".touch-joystick, .touch-btn-serke, .touch-btn-dash, .viewport");
    const onTouchStart = (event) => {
      if (event.cancelable && holdsControl(event)) event.preventDefault();
    };
    const onContextMenu = (event) => event.preventDefault();
    window.getSelection()?.removeAllRanges();
    document.documentElement.classList.add("in-match");
    document.addEventListener("touchstart", onTouchStart, { passive: false });
    document.addEventListener("contextmenu", onContextMenu);
    return () => {
      document.documentElement.classList.remove("in-match");
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("contextmenu", onContextMenu);
    };
  }, [Boolean(activeSettings)]);

  useEffect(() => {
    function requestFullscreen() {
      const el = document.documentElement;
      if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    }
    document.addEventListener("pointerdown", requestFullscreen, { once: true });
    return () => document.removeEventListener("pointerdown", requestFullscreen);
  }, []);

  useEffect(() => {
    function onButtonDown(e) {
      if (e.target.closest("button")) playMenuClick();
    }
    document.addEventListener("pointerdown", onButtonDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onButtonDown);
  }, []);


  useEffect(() => {
    function handleVisibilityChange() {
      if (document.hidden) releaseTouchControls();
    }

    window.addEventListener("blur", () => releaseTouchControls());
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      releaseTouchControls(false);
      window.removeEventListener("blur", releaseTouchControls);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    releaseTouchControls();
  }, [activeSettings]);

  function updateSetting(key, value) {
    const nextSettings = { ...settings, [key]: value };

    if (key === "modeId") {
      const selectedMode = gameModeById(value);
      nextSettings.modeId = selectedMode.id;
      nextSettings.goalType = selectedMode.defaultGoalType;
    }

    if (key === "horseId") {
      const selectedHorse = profile.ownedHorses.find((horse) => horse.id === value) ?? profile.ownedHorses[0];
      nextSettings.horseId = selectedHorse.id;
      nextSettings.horseType = selectedHorse.typeId;
      nextSettings.horseName = selectedHorse.name;
      nextSettings.horseCoatId = selectedHorse.coatId ?? null;
      nextSettings.horseLevel = selectedHorse.level ?? 1;
      nextSettings.horseBond = selectedHorse.bond ?? 0;
    }

    if (key === "sfxVol") {
      gameRef.current?.setSfxVolume?.(value);
      try { localStorage.setItem("kokpar_sfx", String(value)); } catch {} // menu sounds read it here
    }
    if (key === "cameraMode") gameRef.current?.setCameraMode?.(value);
    if (key === "vibration") gameRef.current?.setVibration?.(value);
    if (key === "lang") saveLanguage(value);

    setSettings(nextSettings);
    setProfile((currentProfile) =>
      saveProfile({
        ...currentProfile,
        selectedHorseId: nextSettings.horseId,
        selectedHorseType: nextSettings.horseType,
        matchPreferences: {
          modeId: nextSettings.modeId,
          goalType: nextSettings.goalType,
          goalRev: GOAL_PREFERENCE_REV,
          teamSize: nextSettings.teamSize,
          matchMinutes: nextSettings.matchMinutes,
          teamSide: nextSettings.teamSide,
          difficulty: nextSettings.difficulty,
          venue: nextSettings.venue,
          lightPreset: nextSettings.lightPreset,
          lang: nextSettings.lang,
          sfxVol: nextSettings.sfxVol,
          musicVol: nextSettings.musicVol,
          menuSound: nextSettings.menuSound,
          vibration: nextSettings.vibration,
          cameraMode: nextSettings.cameraMode,
          leftHand: nextSettings.leftHand,
          hints: nextSettings.hints,
          joystickSensitivity: nextSettings.joystickSensitivity
        }
      })
    );
  }

  function saveProfile(nextProfile) {
    const savedProfile = playerProfileStore.save(nextProfile);
    syncProfile(savedProfile);
    return savedProfile;
  }

  function handleMatchFinished(event, settingsSnapshot) {
    const { horseId, teamSide } = settingsSnapshot;
    if (teamSide === "spectator") return;
    const scoreBlue = event.score?.blue ?? 0;
    const scoreRed = event.score?.red ?? 0;
    const playerWon =
      (teamSide === "blue" && scoreBlue > scoreRed) ||
      (teamSide === "red" && scoreRed > scoreBlue);

    const fallbackReward = { won: playerWon, scoreBlue, scoreRed, xpGain: 0, coinsGain: 0, dailyBonusCoins: 0, leveledUp: false, newLevel: 1, horseName: "", playerGoals: 0, playerSteals: 0, playerContestsWon: 0, teamSide };
    const matchInfo = {
      draw: scoreBlue === scoreRed,
      possession: event.possession ?? 50,
      goalType: settingsSnapshot.goalType,
      teamSize: settingsSnapshot.teamSize,
      matchMinutes: settingsSnapshot.matchMinutes
    };
    let reward = fallbackReward;

    try {
      track("match_finished", { won: playerWon, mode: settingsSnapshot.modeId ?? "kokpar" });
    } catch (_) {}
    try { cgGameplayStop(); } catch (_) {}
    try { cgAdAfterMatch(); } catch (_) {}

    try {
      const XP_PARTICIPATION = 15;
      const XP_WIN = 25;
      const XP_PER_LEVEL = 100;
      const COINS_PARTICIPATION = 8;
      const COINS_WIN = 15;
      const DAILY_BONUS = 50;

      const currentProfile = playerProfileStore.read();
      const today = new Date().toISOString().slice(0, 10);
      const isDailyBonus = currentProfile.lastDailyBonus !== today;
      const dailyBonusCoins = isDailyBonus ? DAILY_BONUS : 0;

      const xpGain = XP_PARTICIPATION + (playerWon ? XP_WIN : 0);
      const coinsGain = COINS_PARTICIPATION + (playerWon ? COINS_WIN : 0) + dailyBonusCoins;

      if (matchHistoryStore.read().length === 0) track("first_match_finished", { won: playerWon });
      matchHistoryStore.push({
        id: String(Date.now()),
        horseName: currentProfile.ownedHorses.find((h) => h.id === horseId)?.name ?? "",
        horseId,
        modeId: settingsSnapshot.modeId ?? "classic",
        goalType: settingsSnapshot.goalType ?? "kazan",
        teamSize: settingsSnapshot.teamSize ?? 3,
        teamSide,
        scoreBlue,
        scoreRed,
        won: playerWon,
        xpGain,
        isOnline: Boolean(settingsSnapshot.onlineMatchId),
        playedAt: new Date().toISOString()
      });

      let horseReward = null;
      const updatedHorses = currentProfile.ownedHorses.map((horse) => {
        if (horse.id !== horseId) return horse;

        const newXp = (horse.xp ?? 0) + xpGain;
        const levelsGained = Math.floor(newXp / XP_PER_LEVEL);

        horseReward = {
          xpGain,
          coinsGain,
          dailyBonusCoins,
          leveledUp: levelsGained > 0,
          newLevel: horse.level + levelsGained,
          horseName: horse.name,
          won: playerWon,
          scoreBlue,
          scoreRed,
          playerGoals: event.playerGoals ?? 0,
          playerSteals: event.playerSteals ?? 0,
          playerContestsWon: event.playerContestsWon ?? 0,
          teamSide
        };

        return {
          ...horse,
          xp: newXp % XP_PER_LEVEL,
          level: horse.level + levelsGained,
          bond: Math.min(100, (horse.bond ?? 0) + 1),
          record: {
            matches: (horse.record?.matches ?? 0) + 1,
            wins: (horse.record?.wins ?? 0) + (playerWon ? 1 : 0),
            goals: (horse.record?.goals ?? 0) + (event.playerGoals ?? 0),
            steals: (horse.record?.steals ?? 0) + (event.playerSteals ?? 0)
          }
        };
      });

      reward = horseReward ?? fallbackReward;

      const totalMatches = updatedHorses.reduce((sum, h) => sum + (h.record?.matches ?? 0), 0);
      const playerLevel = Math.floor(totalMatches / 5) + 1;
      const nextProfile = saveProfile({
        ...currentProfile,
        ownedHorses: updatedHorses,
        coins: (currentProfile.coins ?? 0) + coinsGain,
        level: playerLevel,
        lastDailyBonus: isDailyBonus ? today : currentProfile.lastDailyBonus,
      });
      setProfile(nextProfile);

      if (settingsSnapshot.contestMode && playerWon && authState.status === "signed-in") {
        saveContestWin({
          riderName: currentProfile.riderName,
          difficulty: settingsSnapshot.difficulty ?? "normal",
          goals: event.playerGoals ?? 0,
        }).then((result) => {
          if (result?.ok) track("contest_win", { difficulty: settingsSnapshot.difficulty ?? "normal" });
        }).catch((error) => {
          console.warn("contest win save failed", error);
        });
      }

      applyMatchReward(horseId, reward.xpGain, playerWon).catch((error) => {
        console.warn("server reward sync failed", error);
      });
    } catch (error) {
      console.warn("handleMatchFinished error:", error);
    }

    setMatchReward({ ...reward, ...matchInfo });
  }

  function renameHorse(horseId, name) {
    const trimmedName = name.trim().slice(0, 24);
    if (!trimmedName) return;

    setProfile((currentProfile) => {
      const renamedHorses = currentProfile.ownedHorses.map((horse) =>
        horse.id === horseId ? { ...horse, name: trimmedName } : horse
      );
      const nextProfile = saveProfile({
        ...currentProfile,
        ownedHorses: renamedHorses
      });

      if (settings.horseId === horseId) {
        setSettings((currentSettings) => ({ ...currentSettings, horseName: trimmedName }));
      }

      return nextProfile;
    });
  }

  function renameRider(name) {
    const trimmedName = name.trim().slice(0, 24);
    if (!trimmedName) return;
    setProfile((currentProfile) => saveProfile({ ...currentProfile, riderName: trimmedName }));
  }

  function deleteHorse(horseId) {
    const currentProfile = playerProfileStore.read();
    if (currentProfile.ownedHorses.length <= 1) return;

    const remaining = currentProfile.ownedHorses.filter((h) => h.id !== horseId);
    const nextHorse = remaining.find((h) => h.id === currentProfile.selectedHorseId) ?? remaining[0];
    const nextProfile = saveProfile({
      ...currentProfile,
      ownedHorses: remaining,
      selectedHorseId: nextHorse.id,
      selectedHorseType: nextHorse.typeId
    });
    setProfile(nextProfile);
    setSettings((s) => ({
      ...s,
      horseId: nextHorse.id,
      horseType: nextHorse.typeId,
      horseName: nextHorse.name
    }));
  }

  function handleBuyItem(horseId, slotKey, itemId, cost) {
    const currentProfile = playerProfileStore.read();
    if (currentProfile.coins < cost) return;

    const updatedHorses = currentProfile.ownedHorses.map((horse) =>
      horse.id === horseId
        ? { ...horse, equipment: { ...horse.equipment, [slotKey]: itemId } }
        : horse
    );
    const nextProfile = saveProfile({
      ...currentProfile,
      coins: currentProfile.coins - cost,
      ownedHorses: updatedHorses
    });
    setProfile(nextProfile);
  }

  function handleBuyHorse(typeId, coatId) {
    const currentProfile = playerProfileStore.read();
    const item = SHOP_HORSES.find((shopHorse) => shopHorse.typeId === typeId);
    if (!item || currentProfile.ownedHorses.some((horse) => horse.typeId === typeId)) return;
    const price = horsePrice(item, currentProfile);
    if (currentProfile.coins < price) return;

    const horse = newOwnedHorse(typeId, item.name, coatId);
    const ownedHorses = [...currentProfile.ownedHorses, horse];
    const nextProfile = saveProfile({
      ...currentProfile,
      coins: currentProfile.coins - price,
      ownedHorses,
      stableCapacity: Math.max(currentProfile.stableCapacity, ownedHorses.length),
      selectedHorseId: horse.id,
      selectedHorseType: horse.typeId
    });
    setProfile(nextProfile);
    setSettings((s) => ({
      ...s,
      horseId: horse.id,
      horseType: horse.typeId,
      horseName: horse.name,
      horseCoatId: horse.coatId,
      horseLevel: horse.level,
      horseBond: horse.bond
    }));
  }

  function handleEquipItem(horseId, slotKey, itemId) {
    const currentProfile = playerProfileStore.read();
    const updatedHorses = currentProfile.ownedHorses.map((horse) =>
      horse.id === horseId
        ? { ...horse, equipment: { ...horse.equipment, [slotKey]: itemId } }
        : horse
    );
    const nextProfile = saveProfile({
      ...currentProfile,
      ownedHorses: updatedHorses
    });
    setProfile(nextProfile);
  }

  async function handleListItem(itemType, itemId, slotKey, horseId, price) {
    try {
      await createListing(itemType, itemId, slotKey, horseId, price);
      const currentProfile = playerProfileStore.read();
      const nextProfile = sanitizePlayerProfile({
        ...currentProfile,
        ownedHorses: itemType === "equipment"
          ? currentProfile.ownedHorses.map((h) =>
              h.id === horseId
                ? { ...h, equipment: { ...h.equipment, [slotKey]: null } }
                : h
            )
          : currentProfile.ownedHorses.filter((h) => h.id !== horseId),
        inventory: itemType === "equipment" && !horseId
          ? (currentProfile.inventory ?? []).filter((id) => id !== itemId)
          : currentProfile.inventory ?? []
      });
      playerProfileStore.save(nextProfile);
      setProfile(nextProfile);
      const mount = nextProfile.ownedHorses.find((h) => h.id === nextProfile.selectedHorseId) ?? nextProfile.ownedHorses[0];
      setSettings((s) => ({
        ...s,
        horseId: mount.id,
        horseType: mount.typeId,
        horseName: mount.name,
        horseCoatId: mount.coatId,
        horseLevel: mount.level,
        horseBond: mount.bond
      }));
      syncProfile(nextProfile);
    } catch (err) {
      console.warn("create_listing failed", err);
      throw err;
    }
  }

  // Two parallel updates of the coins could count a sale twice
  function oneAtATime(task) {
    const run = serverCoinsRef.current.then(task);
    serverCoinsRef.current = run.catch(() => {});
    return run;
  }

  // Collects the coins for what was sold while we were away or playing
  const canCollect = authState.status === "signed-in" && authState.syncStatus === "synced" && !needsOnboarding && !activeSettings;
  useEffect(() => {
    if (!canCollect) return;
    oneAtATime(async () => {
      const { total, names } = await claimMarketPayouts();
      if (!total) return;
      const currentProfile = playerProfileStore.read();
      setProfile(saveProfile({ ...currentProfile, coins: (currentProfile.coins ?? 0) + total }));
      setSold({ total, names });
    }).catch((err) => console.warn("claim_market_payouts failed", err));
  }, [canCollect]);

  // The server moves coins, horses and items itself. Taking its result keeps the level and the record of
  // a bought horse; saving our own guess would replace it with a new one.
  function takeStableFromServer() {
    return oneAtATime(readStable);
  }

  async function readStable() {
    const read = () => supabaseProfileStore.read();
    const { status, profile: serverProfile } = await read().catch(read); // worth a second try
    if (status !== "loaded") throw new Error("Profile is not available");
    const { coins, inventory, ownedHorses, stableCapacity } = serverProfile;
    setProfile(playerProfileStore.save({ ...playerProfileStore.read(), coins, inventory, ownedHorses, stableCapacity }));
  }

  async function handleCancelListing(listingId) {
    await cancelListing(listingId);
    await takeStableFromServer();
  }

  async function handlePurchase(result, cost) {
    try {
      await takeStableFromServer();
    } catch (err) {
      // Already paid for: add it here, or the next save would remove it from the server
      console.warn("reading the purchase failed", err);
      const currentProfile = playerProfileStore.read();
      const isHorse = result.item_type === "horse";
      setProfile(saveProfile({
        ...currentProfile,
        coins: Math.max(0, currentProfile.coins - cost),
        inventory: isHorse ? currentProfile.inventory ?? [] : [...(currentProfile.inventory ?? []), result.item_id],
        ownedHorses: isHorse
          ? [...currentProfile.ownedHorses, newOwnedHorse(result.horse_type_id, result.horse_name, result.horse_coat_id)]
          : currentProfile.ownedHorses
      }));
    }
  }

  function handleEquipFromInventory(horseId, slotKey, itemId) {
    const currentProfile = playerProfileStore.read();
    const nextProfile = sanitizePlayerProfile({
      ...currentProfile,
      inventory: (currentProfile.inventory ?? []).filter((id) => id !== itemId),
      ownedHorses: currentProfile.ownedHorses.map((h) =>
        h.id === horseId
          ? { ...h, equipment: { ...h.equipment, [slotKey]: itemId } }
          : h
      )
    });
    playerProfileStore.save(nextProfile);
    setProfile(nextProfile);
    syncProfile(nextProfile);
  }

  function startMatch(settingsOverride) {
    const matchSettings = settingsOverride ? { ...settings, ...settingsOverride } : settings;
    track("game_start", { mode: matchSettings.modeId ?? "kokpar" });
    cgGameplayStart();

    const el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();

    // An iPhone can leave the page shifted after its keyboard closes
    document.activeElement?.blur?.();
    window.scrollTo(0, 0);

    setHud(makeInitialHud(matchSettings));
    setReady(false);
    setSceneError("");
    setActiveSettings({ ...matchSettings });
  }

  function openSettings() {
    cgGameplayStop();
    gameRef.current?.destroy();
    gameRef.current = null;
    setActiveSettings(null);
    setReady(false);
    setSceneError("");
    setHud(makeInitialHud(settings));
  }

  function toggleFeedback() {
    const enabled = !feedbackEnabled;
    setFeedbackEnabled(enabled);
    localStorage.setItem("kokpar_feedback", enabled ? "1" : "0");
    gameRef.current?.setFeedbackEnabled?.(enabled);
  }

  async function handleSignOut() {
    await signOut();
    setSignInOnly(false);
    if (!activeSettings) setSetupEntered(false);
  }

  function backToLogin() {
    setSignInOnly(true);
    setSetupEntered(false);
  }

  function createNewcomer(lang) {
    const { horseTypeId, horseName, riderName, coatId } = newcomerDefaults(lang);
    completeOnboarding(horseTypeId, horseName, riderName, coatId, lang);
  }

  // The big button on the first screen: no forms, straight to the rules and the match
  function playAsGuest(lang) {
    setSetupEntered(true);
    if (!profile.onboardingDone) createNewcomer(lang);
    if (!rulesSeen() && !hasRoomInvite()) setRules("start");
  }

  function quickPlay() {
    if (!hasPlayed(profile) && !rulesSeen()) {
      setRules("start");
      return;
    }
    startMatch(hasPlayed(profile) ? { modeId: "kokpar" } : FIRST_MATCH);
  }

  function closeRules(startsMatch) {
    markRulesSeen();
    setRules(null);
    if (startsMatch) startMatch(hasPlayed(profile) ? { modeId: "kokpar" } : FIRST_MATCH);
  }

  // Signed in with a new account: it gets the same rider and horse as a guest does
  useEffect(() => {
    if (needsOnboarding && !profile.onboardingDone) createNewcomer(initialLanguage());
  }, [needsOnboarding]);

  const isSetup = !activeSettings;
  const menuVolume = isSetup && settings.menuSound !== false ? settings.sfxVol ?? 78 : 0;

  useEffect(() => {
    setMenuAmbience(menuVolume);
  }, [menuVolume]);

  const menuT = makeLangT(settings.lang ?? "ru");
  const showAuthGate = isSetup && !setupEntered && authState.status !== "signed-in";

  return (
    <ErrorBoundary>
    {showRotateHint && (
      <div className="rotate-hint" aria-live="polite">↻ {menuT("Поверни телефон", "Телефонды бұр", "Turn your phone", "Телефонду бур")}</div>
    )}

    <main className={`game${activeSettings && isPortrait ? " game--rotated" : ""}${settings.leftHand ? " game--lefty" : ""}`} aria-label="Kokpar Game">
      <div className="viewport" ref={mountRef} />

      {showAuthGate && (
        <AuthGate
          auth={authState}
          onPasswordSignIn={signInWithPassword}
          onGoogleSignIn={signInWithGoogle}
          onSignUp={signUp}
          onResetPassword={resetPassword}
          onEmailSignIn={signInWithEmail}
          onPlay={playAsGuest}
          signInOnly={signInOnly}
          onCancel={() => setSetupEntered(true)}
        />
      )}

      {isSetup && !showAuthGate && (
        <MatchSetup
          profile={profile}
          settings={settings}
          auth={authState}
          onBackToLogin={backToLogin}
          onSignOut={handleSignOut}
          onRiderRename={renameRider}
          onHorseRename={renameHorse}
          onHorseDelete={deleteHorse}
          onSettingChange={updateSetting}
          onStart={startMatch}
          onQuickPlay={quickPlay}
          onShowRules={() => setRules("menu")}
          onBuyItem={handleBuyItem}
          onBuyHorse={handleBuyHorse}
          onEquipItem={handleEquipItem}
          onListItem={handleListItem}
          onCancelListing={handleCancelListing}
          onPurchase={handlePurchase}
          sold={sold}
          onSoldSeen={() => setSold(null)}
          onEquipFromInventory={handleEquipFromInventory}
        />
      )}

      {activeSettings && !ready && <div className="loading-hint" role="status"><i />{menuT("Седлаем коней", "Аттарды ерттеп жатырмыз", "Saddling the horses", "Аттарды токуп жатабыз")}</div>}
      {sceneError && (
        <div className="webgl-error" role="alert">
          <strong>{menuT("3D-сцена не запустилась", "3D көрініс іске қосылмады", "The 3D scene did not start", "3D көрүнүш ишке кирген жок")}</strong>
          <span>{sceneError}</span>
        </div>
      )}

      {activeSettings && (
        <MatchHud
          settings={activeSettings}
          prefs={settings}
          hud={hud}
          feedbackEnabled={feedbackEnabled}
          onRestart={() => gameRef.current?.restart()}
          onQuitMatch={openSettings}
          onSetPaused={(paused) => gameRef.current?.setPaused(paused)}
          onCycleCamera={() => {
            const mode = gameRef.current?.cycleCameraMode?.();
            if (mode) updateSetting("cameraMode", mode.id);
          }}
          onToggleFeedback={toggleFeedback}
          onSettingChange={updateSetting}
        />
      )}

      {activeSettings && <FieldRadar radar={hud.radar} goalType={activeSettings.goalType} />}

      <TutorialHints active={Boolean(activeSettings) && ready && settings.hints !== false} hud={hud} lang={settings.lang ?? "ru"} />

      <MatchReward
        reward={matchReward}
        onRestart={() => { gameRef.current?.restart(); setMatchReward(null); }}
        onLobby={() => { openSettings(); setMatchReward(null); }}
        hostStartsNext={Boolean(activeSettings?.onlineMatchId) && activeSettings.onlineIsHost === false}
        riderName={profile?.riderName ?? ""}
        lang={settings.lang ?? "ru"}
      />

      {activeSettings?.onlineMatchId && (
        <div className={`sync-badge sync-badge--${syncStatus}`}>
          {syncStatus === "connected" ? menuT("Онлайн", "Онлайн", "Online") : syncStatus === "error" ? menuT("Ошибка сети", "Желі қатесі", "Network error") : syncStatus === "reconnecting" ? menuT("Переподключение", "Қайта қосылуда", "Reconnecting") : menuT("Подключение", "Қосылуда", "Connecting")}
        </div>
      )}

      {activeSettings && (
        <TouchControls
          joystick={joystick}
          joystickRef={joystickRef}
          onJoystickStart={startJoystick}
          onJoystickMove={updateJoystick}
          onJoystickRelease={releaseJoystick}
          onActionPress={pressAction}
          onActionRelease={releaseAction}
          onBodyCheck={pressBodyCheck}
          bodyCheckActive={hud.bodyCheckActive}
          bodyCheckCooldown={hud.bodyCheckCooldown}
          bodyCheckReady={hud.bodyCheckReady}
          holdsSerke={hud.carry?.startsWith("Удерживай") || hud.carry?.startsWith("Сила")}
          throwState={hud.throwPower > 0 ? (hud.throwOnTarget ? "ready" : "aiming") : null}
          contestMode={hud.contestActive ? hud.contestMode : null}
          opponentHoldsSerke={hud.serkeCarriedBy === "opponent"}
          lang={settings.lang ?? "ru"}
        />
      )}

      {isSetup && !showAuthGate && rules && (
        <HowToPlay
          lang={settings.lang ?? "ru"}
          teamSide={rules === "start" ? "blue" : settings.teamSide}
          startsMatch={rules === "start"}
          onContinue={() => closeRules(rules === "start")}
          onClose={() => closeRules(false)}
        />
      )}
    </main>
    </ErrorBoundary>
  );
}
