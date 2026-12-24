import { isSupabaseConfigured, supabase, supabaseKey, supabaseUrl } from "./supabaseClient.js";
import { onlineMatchStore } from "./onlineMatches.js";

const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function randomRoomCode(length = 5) {
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    const values = window.crypto.getRandomValues(new Uint32Array(length));
    return Array.from(values, (value) => ROOM_CODE_ALPHABET[value % ROOM_CODE_ALPHABET.length]).join("");
  }

  return Array.from({ length }, () => ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)]).join("");
}

function normalizeCode(value) {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
}

function roomFromRow(row) {
  if (!row) return null;

  return {
    id: row.id,
    code: row.code,
    hostUserId: row.host_user_id,
    status: row.status,
    onlineMatchId: row.online_match_id ?? null,
    modeId: row.mode_id,
    goalType: row.goal_type,
    teamSize: row.team_size,
    matchMinutes: row.match_minutes,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function playerFromRow(row) {
  return {
    roomId: row.room_id,
    userId: row.user_id,
    riderName: row.rider_name,
    horseId: row.horse_id,
    horseName: row.horse_name,
    horseType: row.horse_type,
    horseCoatId: row.horse_coat_id ?? null,
    team: row.team_side,
    ready: Boolean(row.ready),
    joinedAt: row.joined_at,
    updatedAt: row.updated_at
  };
}

function queryError(error, fallback) {
  if (!error) return new Error(fallback);
  if (error instanceof Error) return error;
  return new Error(error.message ?? error.details ?? error.hint ?? fallback);
}

async function currentUser() {
  if (!supabase) throw new Error("Supabase не настроен");

  const { data, error } = await supabase.auth.getUser();
  if (error) throw queryError(error, "Не удалось проверить аккаунт");
  if (!data.user) throw new Error("Нужно войти в аккаунт");

  return data.user;
}

function playerRow({ user, profile, selectedHorse, teamSide }) {
  const side = teamSide === "red" ? "red" : teamSide === "spectator" ? "spectator" : "blue";
  return {
    user_id: user.id,
    rider_name: profile.riderName,
    horse_id: selectedHorse.id,
    horse_name: selectedHorse.name,
    horse_type: selectedHorse.typeId,
    horse_coat_id: selectedHorse.coatId ?? null,
    team_side: side,
    ready: false
  };
}

async function upsertPlayer(roomId, user, profile, selectedHorse, teamSide) {
  const { error } = await supabase.from("online_room_players").upsert(
    {
      room_id: roomId,
      ...playerRow({ user, profile, selectedHorse, teamSide })
    },
    { onConflict: "room_id,user_id" }
  );

  if (error) throw queryError(error, "Не удалось добавить игрока в комнату");
}

async function fetchRoom(roomId) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase не настроен");

  const { data: roomRow, error: roomError } = await supabase.from("online_rooms").select("*").eq("id", roomId).maybeSingle();
  if (roomError) throw queryError(roomError, "Не удалось загрузить комнату");
  if (!roomRow) return { room: null, players: [] };

  const { data: playerRows, error: playersError } = await supabase
    .from("online_room_players")
    .select("*")
    .eq("room_id", roomId)
    .order("joined_at", { ascending: true });

  if (playersError) throw queryError(playersError, "Не удалось загрузить игроков комнаты");

  return {
    room: roomFromRow(roomRow),
    players: (playerRows ?? []).map(playerFromRow)
  };
}

// Rooms whose owner vanished. Migration 018 adds the function; without it only the old rooms stay around
async function closeAbandonedRooms() {
  const { error } = await supabase.rpc("close_abandoned_rooms");
  if (error) console.warn("abandoned rooms were not closed", error.message);
}

const ABANDONED_AFTER_MS = 5 * 60 * 1000;

/** Rooms this player opened and did not close. `before` spares those renewed since then. */
async function closeOwnRooms(userId, before = null) {
  let query = supabase.from("online_rooms").delete().eq("host_user_id", userId).eq("status", "lobby");
  if (before) query = query.lt("updated_at", before);
  const { error } = await query;
  if (error) console.warn("own rooms were not closed", error.message);
}

export const onlineRoomStore = {
  normalizeCode,

  /** While in the lobby: the owner shows the room is alive, the others check that it still is. */
  async keepAlive(room, isHost) {
    if (isHost) {
      // The database sets updated_at itself on any update
      const { error } = await supabase.from("online_rooms").update({ status: "lobby" }).eq("id", room.id).eq("status", "lobby");
      if (error) throw queryError(error, "Нет связи с комнатой");
    } else {
      await closeAbandonedRooms();
    }
    return fetchRoom(room.id);
  },

  /**
   * Leaving as the page closes. Nothing can be awaited by then, so this returns a function that
   * already has everything it needs and sends one request that outlives the page.
   */
  async prepareExit(room, userId) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return null;
    const path = room.hostUserId === userId
      ? `online_rooms?id=eq.${room.id}`
      : `online_room_players?room_id=eq.${room.id}&user_id=eq.${userId}`;
    return () => {
      fetch(`${supabaseUrl}/rest/v1/${path}`, {
        method: "DELETE",
        keepalive: true,
        headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` }
      }).catch(() => {});
    };
  },

  async create({ profile, selectedHorse, settings }) {
    if (!isSupabaseConfigured || !supabase) throw new Error("Supabase не настроен");

    const user = await currentUser();
    await closeOwnRooms(user.id); // one player, one room
    let roomRow = null;
    let lastError = null;

    for (let attempt = 0; attempt < 4 && !roomRow; attempt += 1) {
      const { data, error } = await supabase
        .from("online_rooms")
        .insert({
          code: randomRoomCode(),
          host_user_id: user.id,
          status: "lobby",
          mode_id: settings.modeId,
          goal_type: settings.goalType,
          team_size: settings.teamSize,
          match_minutes: settings.matchMinutes
        })
        .select("*")
        .single();

      if (!error) {
        roomRow = data;
        break;
      }

      lastError = error;
      if (error.code !== "23505") break;
    }

    if (!roomRow) throw queryError(lastError, "Не удалось создать комнату");

    await upsertPlayer(roomRow.id, user, profile, selectedHorse, settings.teamSide);
    return { ...(await fetchRoom(roomRow.id)), currentUserId: user.id };
  },

  async join({ code, profile, selectedHorse, settings }) {
    if (!isSupabaseConfigured || !supabase) throw new Error("Supabase не настроен");

    const roomCode = normalizeCode(code);
    if (roomCode.length < 4) throw new Error("Введи код комнаты");

    const user = await currentUser();
    await closeAbandonedRooms();
    const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const { data: roomRow, error: roomError } = await supabase
      .from("online_rooms")
      .select("*")
      .eq("code", roomCode)
      .eq("status", "lobby")
      .gte("created_at", cutoff)
      .maybeSingle();

    if (roomError) throw queryError(roomError, "Не удалось найти комнату");
    if (!roomRow) throw new Error("Комната не найдена или истекла");

    const currentRoom = await fetchRoom(roomRow.id);
    const isSpectator = settings.teamSide === "spectator";
    const activePlayers = currentRoom.players.filter((p) => p.team !== "spectator");
    if (!isSpectator && activePlayers.length >= roomRow.team_size * 2 && !currentRoom.players.some((p) => p.userId === user.id)) {
      throw new Error("Комната заполнена");
    }

    // The smaller team gets the newcomer: two friends should end up on opposite sides
    const others = activePlayers.filter((p) => p.userId !== user.id);
    const blues = others.filter((p) => p.team === "blue").length;
    const reds = others.length - blues;
    const teamSide = isSpectator ? "spectator"
      : blues === reds && blues < roomRow.team_size ? settings.teamSide
        : blues <= reds ? "blue" : "red";
    await upsertPlayer(roomRow.id, user, profile, selectedHorse, teamSide);
    return { ...(await fetchRoom(roomRow.id)), currentUserId: user.id };
  },

  fetch: fetchRoom,

  async updatePlayer(roomId, updates) {
    if (!isSupabaseConfigured || !supabase) throw new Error("Supabase не настроен");

    const user = await currentUser();
    const row = {};

    if (updates.riderName) row.rider_name = updates.riderName;
    if (updates.horseId) row.horse_id = updates.horseId;
    if (updates.horseName) row.horse_name = updates.horseName;
    if (updates.horseType) row.horse_type = updates.horseType;
    if ("horseCoatId" in updates) row.horse_coat_id = updates.horseCoatId ?? null;
    if (updates.teamSide) {
      row.team_side = updates.teamSide === "red" ? "red" : updates.teamSide === "spectator" ? "spectator" : "blue";
    }
    if (typeof updates.ready === "boolean") row.ready = updates.ready;

    if (Object.keys(row).length === 0) return fetchRoom(roomId);

    const { error } = await supabase.from("online_room_players").update(row).eq("room_id", roomId).eq("user_id", user.id);
    if (error) throw queryError(error, "Не удалось обновить игрока комнаты");

    return fetchRoom(roomId);
  },

  async start(roomId) {
    if (!isSupabaseConfigured || !supabase) throw new Error("Supabase не настроен");

    const user = await currentUser();
    const currentRoom = await fetchRoom(roomId);
    if (!currentRoom.room) throw new Error("Комната не найдена");
    if (currentRoom.room.hostUserId !== user.id) throw new Error("Только хост может запустить комнату");

    let onlineMatchId = currentRoom.room.onlineMatchId;
    if (!onlineMatchId) {
      const { match } = await onlineMatchStore.createFromRoom(currentRoom);
      onlineMatchId = match.id;
    }

    const { error } = await supabase
      .from("online_rooms")
      .update({ status: "starting", online_match_id: onlineMatchId })
      .eq("id", roomId)
      .eq("host_user_id", user.id);

    if (error) throw queryError(error, "Не удалось запустить комнату");

    return fetchRoom(roomId);
  },

  async leave(room) {
    if (!isSupabaseConfigured || !supabase || !room) return;

    const user = await currentUser();

    if (room.hostUserId === user.id) {
      const { error } = await supabase.from("online_rooms").delete().eq("id", room.id).eq("host_user_id", user.id);
      if (error) throw queryError(error, "Не удалось закрыть комнату");
      return;
    }

    const { error } = await supabase.from("online_room_players").delete().eq("room_id", room.id).eq("user_id", user.id);
    if (error) throw queryError(error, "Не удалось выйти из комнаты");
  },

  async updateSettings(roomId, updates) {
    if (!isSupabaseConfigured || !supabase) throw new Error("Supabase не настроен");

    const user = await currentUser();
    const row = {};

    if (updates.teamSize) row.team_size = updates.teamSize;
    if (updates.goalType) row.goal_type = updates.goalType;
    if (updates.matchMinutes) row.match_minutes = updates.matchMinutes;

    if (Object.keys(row).length === 0) return fetchRoom(roomId);

    const { error } = await supabase.from("online_rooms").update(row).eq("id", roomId).eq("host_user_id", user.id);
    if (error) throw queryError(error, "Не удалось обновить настройки комнаты");

    return fetchRoom(roomId);
  },

  async kick(roomId, targetUserId) {
    if (!isSupabaseConfigured || !supabase) throw new Error("Supabase не настроен");

    const user = await currentUser();
    const { room } = await fetchRoom(roomId);
    if (!room) throw new Error("Комната не найдена");
    if (room.hostUserId !== user.id) throw new Error("Только хост может кикать игроков");

    const { error } = await supabase
      .from("online_room_players")
      .delete()
      .eq("room_id", roomId)
      .eq("user_id", targetUserId);

    if (error) throw queryError(error, "Не удалось кикнуть игрока");
    return fetchRoom(roomId);
  },

  async listOpenRooms() {
    if (!isSupabaseConfigured || !supabase) throw new Error("Supabase не настроен");

    const user = await currentUser();
    await Promise.all([
      closeAbandonedRooms(),
      closeOwnRooms(user.id, new Date(Date.now() - ABANDONED_AFTER_MS).toISOString())
    ]);
    const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from("online_rooms")
      .select("*")
      .eq("status", "lobby")
      .neq("host_user_id", user.id) // whoever looks at the list is not in a room of their own
      .gte("created_at", cutoff)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) throw queryError(error, "Не удалось загрузить список комнат");

    const rooms = (data ?? []).map(roomFromRow);
    if (rooms.length === 0) return [];

    const { data: playerRows } = await supabase
      .from("online_room_players")
      .select("room_id")
      .in("room_id", rooms.map((r) => r.id));

    const countsByRoom = {};
    (playerRows ?? []).forEach((row) => {
      countsByRoom[row.room_id] = (countsByRoom[row.room_id] ?? 0) + 1;
    });

    return rooms.map((room) => ({ ...room, playerCount: countsByRoom[room.id] ?? 0 }));
  },

  subscribe(roomId, onChange) {
    if (!isSupabaseConfigured || !supabase || !roomId) return () => {};

    const refresh = () => {
      fetchRoom(roomId)
        .then(onChange)
        .catch((error) => onChange({ room: null, players: [], error }));
    };

    const channel = supabase
      .channel(`online-room:${roomId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "online_rooms", filter: `id=eq.${roomId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "online_room_players", filter: `room_id=eq.${roomId}` }, refresh)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }
};
