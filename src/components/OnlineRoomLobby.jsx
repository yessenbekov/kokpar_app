import { useEffect, useMemo, useRef, useState } from "react";
import { onlineRoomStore } from "../app/onlineRooms.js";
import { track } from "../app/analytics.js";
import { makeLangT } from "../app/i18n.js";
import { ArenaChoice, Choice } from "./MatchOptions.jsx";
import { HorseThumb } from "./HorseThumb.jsx";

// Everybody builds the same list, so each device knows who rides which horse
function rosterFrom(players) {
  const slots = { blue: 0, red: 0 };
  return players
    .filter((player) => player.team === "blue" || player.team === "red")
    .sort((a, b) => String(a.joinedAt).localeCompare(String(b.joinedAt)) || a.userId.localeCompare(b.userId))
    .map((player) => ({
      id: player.userId,
      team: player.team,
      slot: slots[player.team]++,
      riderName: player.riderName,
      horseType: player.horseType,
      horseName: player.horseName,
      coatId: player.horseCoatId
    }));
}

const KEEP_ALIVE_MS = 60000;
const CHECK_ROOM_MS = 30000;

function roomCodeFromUrl() {
  if (typeof window === "undefined") return "";
  return onlineRoomStore.normalizeCode(new URLSearchParams(window.location.search).get("room"));
}

function inviteLink(room) {
  if (!room || typeof window === "undefined") return "";
  const url = new URL(window.location.href);
  url.searchParams.set("mode", "online_room");
  url.searchParams.set("room", room.code);
  return url.toString();
}

function LobbyPlayer({ player, current, host, onKick, t }) {
  const state = host
    ? t("создатель", "бөлме иесі", "owner", "бөлмө ээси")
    : player.team === "spectator" ? "" : player.ready ? t("готов", "дайын", "ready", "даяр") : t("не готов", "дайын емес", "not ready", "даяр эмес");
  return (
    <li className={current ? "rm-player me" : "rm-player"}>
      <HorseThumb typeId={player.horseType} coatId={player.horseCoatId} />
      <div>
        <strong>{player.riderName}</strong>
        <span>{current && `${t("ты", "сен", "you", "сен")}${state && " · "}`}<b className={host || player.ready ? "ok" : ""}>{state}</b></span>
      </div>
      {onKick && (
        <button type="button" className="rm-kick" onClick={onKick} aria-label={t(`Убрать ${player.riderName}`, `${player.riderName} ойыншысын шығару`, `Remove ${player.riderName}`, `${player.riderName} оюнчусун чыгаруу`)}>×</button>
      )}
    </li>
  );
}

export function OnlineRoomLobby({
  auth,
  profile,
  selectedHorse,
  settings,
  onTeamChange,
  onArenaChange,
  onBackToLogin,
  onBack,
  onRoomStart
}) {
  const [room, setRoom] = useState(null);
  const [players, setPlayers] = useState([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [joinCode, setJoinCode] = useState(() => roomCodeFromUrl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [countdown, setCountdown] = useState(null);
  const [editing, setEditing] = useState(false);
  const [openRooms, setOpenRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const startedRoomRef = useRef("");
  const autoJoinedRef = useRef(false);
  const leavingRef = useRef(false);
  const goneRef = useRef(false); // this screen is closed
  const launchedRef = useRef(false); // closed because the match began
  const roomRef = useRef(null);
  const exitRef = useRef(null);
  roomRef.current = room;

  const signedIn = auth.status === "signed-in";
  const t = makeLangT(settings?.lang ?? "ru");
  const currentPlayer = useMemo(
    () => players.find((player) => player.userId === currentUserId) ?? null,
    [currentUserId, players]
  );
  const playerReady = Boolean(currentPlayer?.ready);
  const isSpectator = currentPlayer ? currentPlayer.team === "spectator" : settings.teamSide === "spectator";
  const roomSettings = room ?? settings;
  const bluePlayers = players.filter((player) => player.team === "blue");
  const redPlayers = players.filter((player) => player.team === "red");
  const spectators = players.filter((player) => player.team === "spectator");
  const activePlayers = players.filter((player) => player.team !== "spectator");
  const canCopy = typeof navigator !== "undefined" && Boolean(navigator.clipboard?.writeText);
  const isHost = Boolean(room && currentUserId && room.hostUserId === currentUserId);
  // The owner presses Start, that is ready enough
  const allReady = activePlayers.length > 0 && activePlayers.every((player) => player.ready || player.userId === room?.hostUserId);
  const alone = players.length < 2;
  const teamsFit = bluePlayers.length <= roomSettings.teamSize && redPlayers.length <= roomSettings.teamSize;
  const canHostStart = Boolean(room && room.status === "lobby" && isHost && allReady && teamsFit && !alone && currentPlayer);

  function roomMatchSettings() {
    return {
      ...settings,
      modeId: room?.modeId ?? settings.modeId,
      goalType: room?.goalType ?? settings.goalType,
      teamSize: room?.teamSize ?? settings.teamSize,
      matchMinutes: room?.matchMinutes ?? settings.matchMinutes,
      teamSide: currentPlayer?.team ?? settings.teamSide,
      onlineRoomId: room?.id ?? "",
      onlineRoomCode: room?.code ?? "",
      onlineMatchId: room?.onlineMatchId ?? "",
      onlineIsHost: isHost,
      onlinePlayerCount: players.length,
      onlinePlayerId: currentUserId,
      onlineRoster: rosterFrom(players)
    };
  }

  function hydrate(nextState) {
    if (nextState.error) {
      setError(nextState.error instanceof Error ? nextState.error.message : t("Ошибка комнаты", "Бөлме қатесі", "Room error"));
      return;
    }

    if (!nextState.room && room && !leavingRef.current) {
      // The owner closed it, or was away for too long
      setCountdown(null);
      setRoom(null);
      setPlayers([]);
      setCurrentUserId("");
      setJoinCode("");
      startedRoomRef.current = "";
      setError(isHost
        ? t("Комната закрылась: тебя долго не было", "Бөлме жабылды: сен ұзақ болмадың", "The room was closed: you were away too long", "Бөлмө жабылды: сен көпкө болгон жоксуң")
        : t("Создатель вышел, комната закрыта", "Бөлме иесі шықты, бөлме жабылды", "The owner left, the room is closed", "Бөлмө ээси чыкты, бөлмө жабылды"));
      return;
    }

    if (nextState.room && currentUserId && !nextState.players.some((p) => p.userId === currentUserId) && players.some((p) => p.userId === currentUserId)) {
      // Player disappeared from list but room is still open — kicked
      setCountdown(null);
      setRoom(null);
      setPlayers([]);
      setCurrentUserId("");
      setJoinCode("");
      startedRoomRef.current = "";
      setError(t("Вас выгнали из комнаты", "Сізді бөлмеден шығарды", "You were kicked from the room"));
      return;
    }

    setRoom(nextState.room);
    setPlayers(nextState.players);
    if (nextState.room) setError("");
  }
  const hydrateRef = useRef(hydrate);
  hydrateRef.current = hydrate;

  function abandon(leftRoom) {
    onlineRoomStore.leave(leftRoom).catch((leaveError) => console.warn("room was not left", leaveError));
  }

  useEffect(() => {
    if (!room?.id) {
      setPlayers([]);
      return undefined;
    }

    let active = true;
    onlineRoomStore.fetch(room.id).then((nextState) => {
      if (active) hydrateRef.current(nextState);
    }).catch((nextError) => {
      if (active) setError(nextError instanceof Error ? nextError.message : t("Ошибка комнаты", "Бөлме қатесі", "Room error"));
    });

    const unsubscribe = onlineRoomStore.subscribe(room.id, (nextState) => {
      if (active) hydrateRef.current(nextState);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [room?.id]);

  // Going back to the menu leaves the room; when the owner leaves, the room closes for everybody
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
      if (roomRef.current && !launchedRef.current) abandon(roomRef.current);
    };
  }, []);

  // So does closing the page
  useEffect(() => {
    if (!room?.id || !currentUserId) return undefined;
    const onPageHide = () => {
      if (!launchedRef.current) exitRef.current?.();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      exitRef.current = null;
    };
  }, [room?.id, currentUserId]);

  // And if the owner's device simply dies, the room stops being renewed and is closed a little later
  useEffect(() => {
    if (!room?.id || !currentUserId || room.status !== "lobby") return undefined;
    let active = true;
    const beat = async () => {
      try {
        const exit = await onlineRoomStore.prepareExit(room, currentUserId); // the sign-in token gets renewed too
        if (active) exitRef.current = exit;
        const nextState = await onlineRoomStore.keepAlive(room, isHost);
        if (active) hydrateRef.current(nextState);
      } catch (beatError) {
        console.warn("room check failed", beatError);
      }
    };
    const onVisible = () => {
      if (!document.hidden) beat();
    };
    beat();
    const timer = setInterval(beat, isHost ? KEEP_ALIVE_MS : CHECK_ROOM_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, [room?.id, room?.status, currentUserId, isHost]);

  useEffect(() => {
    if (!currentPlayer) return;
    if (settings.teamSide !== currentPlayer.team) onTeamChange(currentPlayer.team);
  }, [currentPlayer?.team]);

  useEffect(() => {
    if (!signedIn || room || !joinCode || autoJoinedRef.current) return;
    autoJoinedRef.current = true;
    runRoomAction(async () => {
      const nextState = await onlineRoomStore.join({ code: joinCode, profile, selectedHorse, settings });
      setCurrentUserId(nextState.currentUserId ?? "");
      return nextState;
    });
  }, [signedIn, joinCode]);

  useEffect(() => {
    if (!room?.id || !currentUserId || !currentPlayer) return undefined;

    const nextHorse = {
      riderName: profile.riderName,
      horseId: selectedHorse.id,
      horseName: selectedHorse.name,
      horseType: selectedHorse.typeId,
      horseCoatId: selectedHorse.coatId ?? null
    };

    if (
      currentPlayer.riderName === nextHorse.riderName &&
      currentPlayer.horseId === nextHorse.horseId &&
      currentPlayer.horseName === nextHorse.horseName &&
      currentPlayer.horseType === nextHorse.horseType &&
      currentPlayer.horseCoatId === nextHorse.horseCoatId
    ) {
      return undefined;
    }

    let active = true;
    onlineRoomStore.updatePlayer(room.id, nextHorse).then((nextState) => {
      if (active) hydrateRef.current(nextState);
    }).catch((nextError) => {
      if (active) setError(nextError instanceof Error ? nextError.message : "Ошибка синхронизации игрока");
    });

    return () => {
      active = false;
    };
  }, [room?.id, currentUserId, currentPlayer?.horseId, currentPlayer?.horseName, currentPlayer?.horseType, currentPlayer?.horseCoatId, currentPlayer?.riderName, profile.riderName, selectedHorse.id, selectedHorse.name, selectedHorse.typeId, selectedHorse.coatId]);

  useEffect(() => {
    if (!room?.id || room.status !== "starting" || !room.onlineMatchId || startedRoomRef.current === room.id) return;

    startedRoomRef.current = room.id;
    setCountdown(3);
  }, [room?.id, room?.onlineMatchId, room?.status, currentPlayer?.team, isHost, players.length, settings.goalType, settings.matchMinutes, settings.modeId, settings.teamSide, settings.teamSize]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      launchedRef.current = true;
      onRoomStart?.(roomMatchSettings());
      return;
    }
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  // Without a room the screen offers the open ones
  useEffect(() => {
    if (signedIn && !room) loadRooms();
  }, [signedIn, Boolean(room)]);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(""), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function runRoomAction(action) {
    setBusy(true);
    setError("");
    setCopied("");

    try {
      const nextState = await action();
      // Went back while the room was still being created or joined
      if (goneRef.current) {
        if (nextState.room && !launchedRef.current) abandon(nextState.room);
        return;
      }
      hydrate(nextState);
    } catch (nextError) {
      const msg = nextError instanceof Error ? nextError.message : "Ошибка комнаты";
      if (msg.includes("violates check constraint") && msg.includes("team_size")) {
        setError("1×1 пока недоступен — требуется обновление сервера");
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function createRoom() {
    await runRoomAction(async () => {
      const nextState = await onlineRoomStore.create({ profile, selectedHorse, settings });
      setCurrentUserId(nextState.currentUserId ?? "");
      setJoinCode(nextState.room?.code ?? "");
      track("room_created");
      return nextState;
    });
  }

  async function joinRoom(event) {
    event.preventDefault();
    await runRoomAction(async () => {
      const nextState = await onlineRoomStore.join({ code: joinCode, profile, selectedHorse, settings });
      setCurrentUserId(nextState.currentUserId ?? "");
      track("room_joined");
      return nextState;
    });
  }

  async function joinByCode(code) {
    setJoinCode(code);
    await runRoomAction(async () => {
      const nextState = await onlineRoomStore.join({ code, profile, selectedHorse, settings });
      setCurrentUserId(nextState.currentUserId ?? "");
      return nextState;
    });
  }

  async function loadRooms() {
    setLoadingRooms(true);
    try {
      setOpenRooms(await onlineRoomStore.listOpenRooms());
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Не удалось загрузить комнаты", "Бөлмелерді жүктеу мүмкін болмады", "Failed to load rooms", "Бөлмөлөрдү жүктөө мүмкүн болбоду"));
    } finally {
      setLoadingRooms(false);
    }
  }

  function startMatch() {
    if (canHostStart) runRoomAction(() => onlineRoomStore.start(room.id));
  }

  async function updateTeam(teamSide) {
    if (!room?.id) {
      onTeamChange(teamSide);
      return;
    }

    await runRoomAction(() => onlineRoomStore.updatePlayer(room.id, { teamSide, ready: false }));
  }

  async function toggleReady() {
    if (!room?.id || !currentPlayer) return;
    await runRoomAction(() => onlineRoomStore.updatePlayer(room.id, { ready: !currentPlayer.ready }));
  }

  async function updateRoomSetting(key, value) {
    if (!room?.id || !isHost) return;
    await runRoomAction(() => onlineRoomStore.updateSettings(room.id, { [key]: value }));
  }

  async function kickPlayer(userId) {
    if (!room?.id || !isHost) return;
    await runRoomAction(() => onlineRoomStore.kick(room.id, userId));
  }

  async function leaveRoom() {
    leavingRef.current = true;
    setBusy(true);
    setError("");
    setCopied("");

    try {
      await onlineRoomStore.leave(room);
      setRoom(null);
      setPlayers([]);
      setCurrentUserId("");
      setJoinCode("");
      startedRoomRef.current = "";
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : t("Ошибка выхода из комнаты", "Бөлмеден шығу қатесі", "Error leaving room"));
    } finally {
      setBusy(false);
      leavingRef.current = false;
    }
  }

  // Phones open their own "send to" sheet, computers copy the link
  async function sendInvite() {
    const url = inviteLink(room);
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ text: t(`Заходи играть в кокпар, комната ${room.code}`, `Көкпар ойнайық, бөлме ${room.code}`, `Join me for kokpar, room ${room.code}`, `Көк бөрү ойнойлу, бөлмө ${room.code}`), url });
        return;
      } catch (shareError) {
        if (shareError?.name === "AbortError") return;
      }
    }
    await copyText(url, "link");
  }

  async function copyText(value, label) {
    if (!value) return;

    try {
      if (!canCopy) throw new Error(t("Буфер обмена недоступен", "Алмасу буфері қолжетімсіз", "Clipboard unavailable"));
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setError("");
    } catch (nextError) {
      setCopied("");
      setError(nextError instanceof Error ? nextError.message : t("Не удалось скопировать", "Көшіру мүмкін болмады", "Failed to copy"));
    }
  }

  const minutes = t("мин", "мин", "min", "мүн");
  const sizeLabel = (size) => `${size}×${size}`;
  const goalLabel = (goal) => (goal === "kazan" ? t("казан", "қазан", "kazan", "казан") : t("круг", "шеңбер", "circle", "тегерек"));
  const summary = (from) => `${sizeLabel(from.teamSize)} · ${goalLabel(from.goalType)} · ${from.matchMinutes} ${minutes}`;
  const starting = room?.status === "starting";

  const page = (body, foot = null) => (
    <div className="mo rm">
      <div className="mo-head">
        <button type="button" className="mo-back" onClick={onBack} aria-label={t("Назад", "Артқа", "Back", "Артка")}>‹</button>
        <h2>{t("Игра с друзьями", "Достармен ойын", "Play with friends", "Достор менен оюн")}</h2>
      </div>
      <div className="mo-body">
        {error && <p className="lot-error" role="alert">{error}</p>}
        {body}
      </div>
      {foot && <div className="mo-foot">{foot}</div>}
    </div>
  );

  if (!signedIn) {
    return page(
      <div className="empty">
        <strong>{t("Нужен аккаунт", "Аккаунт қажет", "You need an account", "Аккаунт керек")}</strong>
        <span>{t("Войди, чтобы создать комнату или зайти к другу.", "Бөлме ашу немесе досқа қосылу үшін кір.", "Sign in to create a room or join a friend.", "Бөлмө ачуу же доско кошулуу үчүн кир.")}</span>
        <button className="qm-play" type="button" onClick={onBackToLogin}>{t("Войти", "Кіру", "Sign in", "Кирүү")}</button>
      </div>
    );
  }

  if (!room) {
    return page(
      <div className="rm-enter">
        <section>
          <h3>{t("Позови друга", "Досыңды шақыр", "Invite a friend", "Досуңду чакыр")}</h3>
          <p className="screen-note">{t("Создай комнату и отправь ему ссылку.", "Бөлме ашып, оған сілтеме жібер.", "Create a room and send them the link.", "Бөлмө ачып, ага шилтеме жөнөт.")}</p>
          <button type="button" className="qm-play" onClick={createRoom} disabled={busy}>{t("Создать комнату", "Бөлме ашу", "Create a room", "Бөлмө ачуу")}</button>
        </section>

        <section>
          <h3>{t("Тебя позвали", "Сені шақырды", "You were invited", "Сени чакырышты")}</h3>
          <form className="rm-code-form" onSubmit={joinRoom}>
            <input
              aria-label={t("Код комнаты", "Бөлме коды", "Room code", "Бөлмө коду")}
              value={joinCode}
              onChange={(e) => setJoinCode(onlineRoomStore.normalizeCode(e.target.value))}
              maxLength={6}
              autoComplete="off"
              autoCapitalize="characters"
              placeholder={t("Код комнаты", "Бөлме коды", "Room code", "Бөлмө коду")}
              disabled={busy}
            />
            <button type="submit" className="btn-line" disabled={busy || joinCode.length < 4}>{t("Войти", "Кіру", "Join", "Кирүү")}</button>
          </form>

          <div className="rm-rooms-head">
            <h3>{t("Открытые комнаты", "Ашық бөлмелер", "Open rooms", "Ачык бөлмөлөр")}</h3>
            <button type="button" onClick={loadRooms} disabled={loadingRooms}>{loadingRooms ? t("Ищем…", "Іздеуде…", "Looking…", "Изделүүдө…") : t("Обновить", "Жаңарту", "Refresh", "Жаңыртуу")}</button>
          </div>
          {openRooms.length === 0 && !loadingRooms && (
            <p className="screen-note">{t("Сейчас никто не ждёт. Создай свою комнату.", "Қазір ешкім күтіп тұрған жоқ. Өз бөлмеңді аш.", "Nobody is waiting right now. Create your own room.", "Азыр эч ким күтүп турган жок. Өз бөлмөңдү ач.")}</p>
          )}
          {openRooms.map((open) => {
            const full = open.playerCount >= open.teamSize * 2;
            return (
              <button key={open.id} type="button" className="rm-room" onClick={() => joinByCode(open.code)} disabled={busy || full}>
                <strong>{open.code}</strong>
                <span>{summary(open)}</span>
                <b>{full ? t("полная", "толық", "full", "толук") : `${open.playerCount}/${open.teamSize * 2}`}</b>
              </button>
            );
          })}
        </section>
      </div>
    );
  }

  const team = (side, name, members) => {
    const free = roomSettings.teamSize - members.length;
    return (
      <section className={`rm-team ${side}`}>
        <h3>{name}<span>{members.length}/{roomSettings.teamSize}</span></h3>
        <ul>
          {members.map((player) => (
            <LobbyPlayer
              key={player.userId}
              player={player}
              current={player.userId === currentUserId}
              host={player.userId === room.hostUserId}
              onKick={isHost && !busy && !starting && player.userId !== currentUserId ? () => kickPlayer(player.userId) : undefined}
              t={t}
            />
          ))}
        </ul>
        {free > 0 && currentPlayer?.team !== side && (
          <button type="button" className="rm-switch" onClick={() => updateTeam(side)} disabled={busy || starting}>{t("Перейти сюда", "Осы жаққа өту", "Join this team", "Бул жакка өтүү")}</button>
        )}
        {free > 0 && (
          <p className="screen-note">
            {members.length === 0 && roomSettings.teamSize === 1
              ? t("Место для друга", "Досыңның орны", "Your friend's place", "Досуңдун орду")
              : t(`Ещё мест: ${free}. За них сыграет компьютер.`, `Бос орын: ${free}. Олардың орнына компьютер ойнайды.`, `Free places: ${free}. The computer plays for them.`, `Бош орун: ${free}. Алардын ордуна компьютер ойнойт.`)}
          </p>
        )}
      </section>
    );
  };

  const startLabel = starting ? t("Стартуем", "Басталуда", "Starting", "Башталууда")
    : alone ? t("Ждём друга", "Досыңды күтеміз", "Waiting for a friend", "Досуңду күтөбүз")
      : !teamsFit ? t("В одной команде слишком много игроков", "Бір командада ойыншы тым көп", "Too many players on one team", "Бир командада оюнчу өтө көп")
        : activePlayers.length === 0 ? t("Нужен хотя бы один игрок", "Кемінде бір ойыншы керек", "At least one player is needed", "Жок дегенде бир оюнчу керек")
          : !allReady ? t("Ждём, пока все будут готовы", "Барлығы дайын болғанша күтеміз", "Waiting for everyone to be ready", "Баары даяр болгонун күтөбүз")
            : t("Начать матч", "Матчты бастау", "Start match", "Матчты баштоо");

  // One button at the bottom, always the next thing this player has to do
  const foot = isHost ? (
    <button type="button" className="qm-play" onClick={startMatch} disabled={busy || !canHostStart}>{startLabel}</button>
  ) : !isSpectator && !playerReady && !starting ? (
    <button type="button" className="qm-play" onClick={toggleReady} disabled={busy}>{t("Я готов", "Мен дайынмын", "I am ready", "Мен даярмын")}</button>
  ) : (
    <div className="rm-wait">
      <span>{starting ? startLabel : t("Ждём, когда создатель начнёт матч", "Бөлме иесі матчты бастағанын күтеміз", "Waiting for the owner to start", "Бөлмө ээси матчты баштаганын күтөбүз")}</span>
      {!isSpectator && !starting && <button type="button" className="btn-line" onClick={toggleReady} disabled={busy}>{t("Я не готов", "Дайын емеспін", "Not ready", "Даяр эмесмин")}</button>}
    </div>
  );

  return (
    <>
      {page(
        <>
          <section className="rm-invite">
            <div>
              <span>{t("Код комнаты", "Бөлме коды", "Room code", "Бөлмө коду")}</span>
              <strong>{room.code}</strong>
            </div>
            <button type="button" className={isHost && alone ? "btn-gold" : "btn-line"} onClick={sendInvite}>
              {copied === "link" ? t("Ссылка скопирована", "Сілтеме көшірілді", "Link copied", "Шилтеме көчүрүлдү") : t("Отправить ссылку", "Сілтеме жіберу", "Send the link", "Шилтеме жөнөтүү")}
            </button>
            <button type="button" className="btn-line" onClick={() => copyText(room.code, "code")}>
              {copied === "code" ? t("Код скопирован", "Код көшірілді", "Code copied", "Код көчүрүлдү") : t("Скопировать код", "Кодты көшіру", "Copy the code", "Кодду көчүрүү")}
            </button>
          </section>

          <div className="rm-teams">
            {team("blue", t("Синие", "Көктер", "Blue", "Көктөр"), bluePlayers)}
            {team("red", t("Красные", "Қызылдар", "Red", "Кызылдар"), redPlayers)}
          </div>

          {spectators.length > 0 && (
            <section className="rm-team">
              <h3>{t("Зрители", "Көрермендер", "Spectators", "Көрүүчүлөр")}</h3>
              <ul>
                {spectators.map((player) => (
                  <LobbyPlayer
                    key={player.userId}
                    player={player}
                    current={player.userId === currentUserId}
                    host={player.userId === room.hostUserId}
                    onKick={isHost && !busy && !starting && player.userId !== currentUserId ? () => kickPlayer(player.userId) : undefined}
                    t={t}
                  />
                ))}
              </ul>
            </section>
          )}

          {isHost ? (
            <button type="button" className="mo-more" aria-expanded={editing} onClick={() => setEditing(!editing)}>
              <strong>{t("Матч", "Матч", "Match", "Матч")}</strong>
              <span>{summary(roomSettings)}</span>
              <i>{editing ? t("Свернуть", "Жабу", "Close", "Жабуу") : t("Изменить", "Өзгерту", "Change", "Өзгөртүү")}</i>
            </button>
          ) : (
            <div className="mo-more rm-static">
              <strong>{t("Матч", "Матч", "Match", "Матч")}</strong>
              <span>{summary(roomSettings)}</span>
            </div>
          )}
          {isHost && editing && (
            <div className="rm-options">
              <Choice
                label={t("Игроков в команде", "Командадағы ойыншы", "Players per team", "Командадагы оюнчу")}
                value={roomSettings.teamSize}
                disabled={busy || starting}
                onChange={(value) => updateRoomSetting("teamSize", value)}
                options={[1, 3, 4, 5].map((size) => ({ id: size, name: sizeLabel(size) }))}
              />
              <Choice
                label={t("Куда бросать", "Қайда лақтыру", "Where to throw", "Кайда ыргытуу")}
                value={roomSettings.goalType}
                disabled={busy || starting}
                onChange={(value) => updateRoomSetting("goalType", value)}
                options={[
                  { id: "kazan", name: t("Казан", "Қазан", "Kazan", "Казан") },
                  { id: "circle", name: t("Круг", "Шеңбер", "Circle", "Тегерек") }
                ]}
              />
              <Choice
                label={t("Время", "Уақыт", "Time", "Убакыт")}
                value={roomSettings.matchMinutes}
                disabled={busy || starting}
                onChange={(value) => updateRoomSetting("matchMinutes", value)}
                options={[2, 3, 5].map((value) => ({ id: value, name: `${value} ${minutes}` }))}
              />
            </div>
          )}

          <ArenaChoice
            value={settings.venue}
            t={t}
            note={t("меняется только на твоём экране", "тек сенің экраныңда өзгереді", "changes on your screen only", "сенин экраныңда гана өзгөрөт")}
            onChange={onArenaChange}
          />

          <div className="rm-links">
            {!isSpectator && <button type="button" onClick={() => updateTeam("spectator")} disabled={busy || starting}>{t("Только смотреть", "Тек көру", "Just watch", "Жөн гана көрүү")}</button>}
            <button type="button" onClick={leaveRoom} disabled={busy || starting}>{isHost ? t("Закрыть комнату", "Бөлмені жабу", "Close the room", "Бөлмөнү жабуу") : t("Выйти из комнаты", "Бөлмеден шығу", "Leave the room", "Бөлмөдөн чыгуу")}</button>
          </div>
        </>,
        foot
      )}
      {countdown !== null && (
        <div className="rm-countdown" role="status">
          <span className="mm-count" key={countdown}>{countdown > 0 ? countdown : t("Старт!", "Старт!", "Go!", "Старт!")}</span>
        </div>
      )}
    </>
  );
}
