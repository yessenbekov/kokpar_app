import { angleDelta, clamp } from "./mathUtils.js";
import { TEAM } from "./constants.js";

// The host plays the match, a guest only mirrors it. A guest's own horse answers at once and is then
// pulled towards the place the host has for it; everything else comes from the host.

const INPUT_HEARTBEAT = 0.25; // an unchanged input is repeated this often
const INPUT_SILENT_SECONDS = 1.6; // the horse stops
const INPUT_LOST_SECONDS = 6; // the computer takes over
const WAIT_FOR_PLAYERS_SECONDS = 15;
const STATS_REPEAT_SECONDS = 3;
const SNAP_DISTANCE = 6;
const SMOOTH_RATE = 11;
const HISTORY_SECONDS = 1.5;
const THROW_POSE_TOLERANCE = 5; // how far from the host's copy a guest may throw from

const MOTION = ["x", "z", "vx", "vz", "rotation"];
const DETAILS = [
  "stamina", "staggerTime", "bodyCheckWindup", "bodyCheckTime", "bodyCheckRecovery", "bodyCheckCooldown",
  "impactReactionTime", "impactLean", "pickupPose", "pullPose", "throwPose", "throwWindup", "tugEffort",
  "hitFlash", "carrySide", "reach", "lean", "turnPose", "stealProtection"
];
const STATS = [
  "maxSpeed", "acceleration", "brakePower", "turnRate", "lateralGrip", "staminaDrainMultiplier",
  "staminaRecoveryMultiplier", "carrySpeedMultiplier", "contestPowerMultiplier", "tacklePowerMultiplier",
  "stabilityMultiplier", "bodyCheckPowerMultiplier", "bodyCheckLungeMultiplier"
];
const ROLES = ["idle", "pickup", "protector", "guard", "lane_guard", "escort", "tackler", "carrier"];
const PHASES = ["countdown", "live", "goal"];

const round = (value, digits = 100) => Math.round((Number(value) || 0) * digits) / digits;
const seconds = () => performance.now() / 1000;
const number = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback);

export function createNetMatch({ riders, kokpar, match, player, isGuest, people = [], hooks }) {
  const startedAt = seconds();
  const indexOf = (rider) => (rider ? riders.indexOf(rider) : -1);
  const at = (index) => riders[index] ?? null;

  /* ---------- host ---------- */

  const remotes = new Map();
  if (!isGuest) {
    people.forEach(({ id, rider }) => {
      if (rider && rider !== player) remotes.set(id, { rider, seen: false, at: 0, seq: 0, taps: 0, checks: 0, throws: 0, away: false });
    });
  }
  let stateSeq = 0;

  function applyStats(rider, stats) {
    rider.ownStats ??= STATS.map((key) => rider[key]);
    STATS.forEach((key, i) => {
      const usual = rider.ownStats[i];
      rider[key] = clamp(number(stats[i], usual), usual * 0.6, usual * 1.6);
    });
  }

  function receiveInput(input) {
    const remote = remotes.get(input?.u);
    if (!remote || !(input.q > remote.seq)) return;
    const { rider } = remote;
    if (remote.away) hooks.playerBack(rider);
    Object.assign(remote, { seen: true, away: false, at: seconds(), seq: input.q });
    rider.remote = true;
    rider.remoteInput = {
      x: clamp(number(input.x), -1, 1),
      z: clamp(number(input.z), -1, 1),
      action: Boolean(input.a),
      throwCharge: clamp(number(input.ch), 0, 1)
    };
    if (Array.isArray(input.st)) applyStats(rider, input.st);

    // One-off actions are counted, so a lost message does not lose them
    if (input.tp > remote.taps) {
      remote.taps = input.tp;
      hooks.remoteTap(rider, input.tq);
    }
    if (input.bc > remote.checks) {
      remote.checks = input.bc;
      hooks.remoteBodyCheck(rider);
    }
    if (input.th > remote.throws) {
      remote.throws = input.th;
      const [power, x, z, rotation] = input.tw ?? [];
      // Aimed from where the guest saw itself, or what looked like a hit would miss
      const close = Math.hypot(number(x, Infinity) - rider.x, number(z, Infinity) - rider.z) <= THROW_POSE_TOLERANCE;
      hooks.remoteThrow(rider, clamp(number(power), 0, 1), close ? { x, z, rotation: number(rotation, rider.rotation) } : null);
    }
  }

  /** Players who went silent: first their horse stops, then the computer rides it. */
  function watchPlayers() {
    const now = seconds();
    let waiting = false;
    remotes.forEach((remote) => {
      if (!remote.seen) {
        if (now - startedAt < WAIT_FOR_PLAYERS_SECONDS) waiting = true;
        return;
      }
      const silent = now - remote.at;
      if (silent > INPUT_SILENT_SECONDS) remote.rider.remoteInput = { x: 0, z: 0, action: false, throwCharge: 0 };
      if (silent > INPUT_LOST_SECONDS && !remote.away) {
        remote.away = true;
        remote.rider.remote = false;
        hooks.playerLost(remote.rider);
      }
    });
    match.waiting = waiting;
  }

  function packContest() {
    const contest = kokpar.contest;
    if (!contest.active) return 0;
    return [
      contest.mode === "mounted" ? 1 : 0, round(contest.progress), round(contest.time), contest.phase === "lift" ? 1 : 0,
      indexOf(contest.holder), indexOf(contest.challenger),
      indexOf(contest.fighters?.[0]), indexOf(contest.fighters?.[1]),
      indexOf(contest.lifter), round(contest.lift), round(contest.maxSeconds)
    ];
  }

  function packState() {
    const now = seconds();
    stateSeq += 1;
    return {
      q: stateSeq,
      ack: Object.fromEntries([...remotes].map(([id, remote]) => [id, [remote.seq, round(now - remote.at, 1000)]])),
      r: riders.map((rider) => [
        ...MOTION.map((key) => round(rider[key], key === "rotation" ? 1000 : 100)),
        ...DETAILS.map((key) => round(rider[key])),
        rider.sprinting ? 1 : 0,
        Math.max(0, ROLES.indexOf(rider.aiRole))
      ]),
      k: [
        round(kokpar.x), round(kokpar.z), round(kokpar.y), round(kokpar.vx), round(kokpar.vz), round(kokpar.vy),
        indexOf(kokpar.holder),
        kokpar.flightTeam === TEAM.blue ? 1 : kokpar.flightTeam === TEAM.red ? 2 : 0,
        indexOf(kokpar.passTarget), indexOf(kokpar.flightScorer)
      ],
      c: packContest(),
      m: {
        b: match.blue, r: match.red, t: round(match.time, 10), p: match.phase, d: match.duelMode ? 1 : 0,
        dr: [...match.duelRiders].map(indexOf), cd: round(match.countdown), w: match.waiting ? 1 : 0,
        gt: match.goalTeam, gs: indexOf(match.goalScorer), o: match.over ? 1 : 0,
        bh: round(match.blueHoldSec, 10), rh: round(match.redHoldSec, 10), h: document.hidden ? 1 : 0
      }
    };
  }

  /* ---------- guest ---------- */

  const myId = people.find((person) => person.rider === player)?.id ?? null;
  const own = { seq: 0, taps: 0, tapQuality: "good", checks: 0, throws: 0, lastThrow: null, discreteSeq: 0, sent: "", sentAt: -1, statsAt: -Infinity };
  let history = [];
  let lastState = 0;
  let synced = false;

  function countAction(kind, detail) {
    own[kind] += 1;
    if (kind === "taps") own.tapQuality = detail;
    if (kind === "throws") own.lastThrow = detail;
    own.discreteSeq = own.seq + 1; // until the host has seen it, its picture of our rider is out of date
  }

  /** What to send now, or null when the host already knows it. */
  function packInput(input) {
    if (!isGuest || !player.human || !myId) return null;
    const now = seconds();
    const message = {
      u: myId, x: input.x, z: input.z, a: input.action ? 1 : 0, ch: input.throwCharge,
      tp: own.taps, tq: own.tapQuality, bc: own.checks, th: own.throws, tw: own.lastThrow
    };
    const text = JSON.stringify({ ...message, ch: input.throwCharge > 0 ? 1 : 0, x: Math.round(input.x * 12), z: Math.round(input.z * 12) });
    if (text === own.sent && now - own.sentAt < INPUT_HEARTBEAT) return null;
    if (now - own.statsAt > STATS_REPEAT_SECONDS) {
      own.statsAt = now;
      message.st = STATS.map((key) => round(player[key], 1000));
    }
    own.sent = text;
    own.sentAt = now;
    own.seq += 1;
    history.push({ t: now, seq: own.seq, x: player.x, z: player.z });
    return { ...message, q: own.seq };
  }

  function placeAt(rider, x, z, rotation) {
    rider.x = x;
    rider.z = z;
    rider.rotation = rotation;
    rider.net = null;
  }

  function correctOwnRider(motion, ack) {
    const [x, z, vx, vz, rotation] = motion;
    const sent = history.find((entry) => entry.seq === ack?.[0]);
    if (!sent) {
      if (Math.hypot(x - player.x, z - player.z) > SNAP_DISTANCE) placeAt(player, x, z, rotation);
      return;
    }
    // Compare with where we were at that moment, not with where we are now
    const moment = sent.t + ack[1];
    const then = history.reduce((best, entry) => (Math.abs(entry.t - moment) < Math.abs(best.t - moment) ? entry : best), sent);
    const dx = x - then.x;
    const dz = z - then.z;
    if (Math.hypot(dx, dz) > SNAP_DISTANCE) {
      placeAt(player, x, z, rotation);
      player.vx = vx;
      player.vz = vz;
      history = [];
      return;
    }
    player.net = { x: dx * 0.6, z: dz * 0.6, rotation: 0 };
    // In a fight or after a hit the host pushes the horse around, our own speed is only a guess
    if (kokpar.contest.active || player.staggerTime > 0) {
      player.vx += (vx - player.vx) * 0.35;
      player.vz += (vz - player.vz) * 0.35;
    }
  }

  function applyRiders(rows, ack, snap) {
    rows.forEach((row, i) => {
      const rider = at(i);
      if (!rider) return;
      const [x, z, vx, vz, rotation] = row;
      const details = row.slice(MOTION.length);
      if (rider === player && player.human) {
        if (snap) {
          placeAt(rider, x, z, rotation);
          rider.vx = vx;
          rider.vz = vz;
          history = [];
        } else {
          correctOwnRider(row, ack);
        }
        if ((ack?.[0] ?? 0) >= own.discreteSeq) DETAILS.forEach((key, j) => {
          if (key === "lean" || key === "turnPose") return;
          rider[key] = key === "stamina" ? rider.stamina + (details[j] - rider.stamina) * 0.3 : details[j];
        });
        return;
      }
      if (snap || Math.hypot(x - rider.x, z - rider.z) > SNAP_DISTANCE) placeAt(rider, x, z, rotation);
      else rider.net = { x: x - rider.x, z: z - rider.z, rotation: angleDelta(rotation, rider.rotation) };
      rider.vx = vx;
      rider.vz = vz;
      DETAILS.forEach((key, j) => { rider[key] = details[j]; });
      rider.sprinting = details[DETAILS.length] === 1;
      rider.aiRole = ROLES[details[DETAILS.length + 1]] ?? "idle";
    });
  }

  function applyContest(row) {
    const contest = kokpar.contest;
    const wasActive = contest.active;
    if (!row) {
      if (wasActive) hooks.contestEnded();
      return;
    }
    const [mounted, progress, time, lifting, holder, challenger, blue, red, lifter, lift, maxSeconds] = row;
    const fighters = [at(blue), at(red)].filter(Boolean);
    const mode = mounted ? "mounted" : "loose";
    const fresh = !wasActive || contest.mode !== mode;
    Object.assign(contest, {
      active: true, mode, progress, maxSeconds,
      time: fresh || Math.abs(contest.time - time) > 0.25 ? time : contest.time,
      phase: mounted ? null : lifting ? "lift" : "press",
      holder: at(holder), challenger: at(challenger),
      fighters: fighters.length === 2 ? fighters : null,
      lifter: at(lifter), lift
    });
    const sides = mounted ? [contest.holder, contest.challenger] : fighters;
    contest.leader = sides.find((rider) => rider && (rider.team === TEAM.blue) === (progress >= 0)) ?? null;
    if (fresh) hooks.contestStarted();
  }

  function applySerke(row, snap) {
    const [x, z, y, vx, vz, vy, holderIndex, flight, passTarget, scorer] = row;
    const holder = at(holderIndex);
    const previous = { holder: kokpar.holder, flightTeam: kokpar.flightTeam, passTarget: kokpar.passTarget, scorer: kokpar.flightScorer };
    kokpar.holder = holder;
    kokpar.flightTeam = flight === 1 ? TEAM.blue : flight === 2 ? TEAM.red : null;
    kokpar.passTarget = at(passTarget);
    kokpar.flightScorer = at(scorer);
    if (!holder) {
      const far = snap || previous.holder || Math.hypot(x - kokpar.x, z - kokpar.z) > 3;
      const share = far ? 1 : 0.4;
      kokpar.x += (x - kokpar.x) * share;
      kokpar.z += (z - kokpar.z) * share;
      kokpar.y += (y - kokpar.y) * share;
      Object.assign(kokpar, { vx, vz, vy });
    }
    return previous;
  }

  function applyState(state) {
    if (!isGuest || !Array.isArray(state?.r) || !(state.q > lastState)) return;
    lastState = state.q;
    const { m } = state;
    if (!PHASES.includes(m.p)) return;
    const first = !synced;
    synced = true;

    const restarted = match.over && !m.o;
    if (restarted) hooks.restarted();

    const phaseChanged = match.phase !== m.p || restarted;
    const outAgain = m.p === "countdown" && Boolean(m.d) !== match.duelMode;
    const newRound = m.p === "countdown" && (phaseChanged || outAgain);
    const fought = kokpar.contest.active ? { ...kokpar.contest } : null;

    match.blue = m.b;
    match.red = m.r;
    match.blueHoldSec = m.bh;
    match.redHoldSec = m.rh;
    if (first || Math.abs(match.time - m.t) > 0.4) match.time = m.t;
    if (match.hostAway !== Boolean(m.h)) {
      match.hostAway = Boolean(m.h);
      hooks.hostAway(match.hostAway);
    }

    if (newRound) hooks.newRound(Boolean(m.d));
    match.duelMode = Boolean(m.d);
    match.duelRiders.clear();
    m.dr.forEach((index) => at(index) && match.duelRiders.add(at(index)));
    match.waiting = Boolean(m.w);
    if (m.p === "countdown") match.countdown = m.cd;

    const snap = first || newRound;
    applyRiders(state.r, state.ack?.[myId], snap);
    const previous = applySerke(state.k, snap);
    applyContest(state.c);

    if (phaseChanged && m.p === "live") hooks.roundStarted();
    if (phaseChanged && m.p === "goal") hooks.goal(m.gt, at(m.gs));
    if (!snap && !phaseChanged && m.p === "live") hooks.serkeChanged(previous, fought);
    if (m.o && !match.over) hooks.finished();
  }

  /** Every frame: slide towards the host's picture instead of jumping. */
  function smooth(dt) {
    const share = 1 - Math.exp(-SMOOTH_RATE * dt);
    riders.forEach((rider) => {
      if (!rider.net) return;
      const step = { x: rider.net.x * share, z: rider.net.z * share, rotation: rider.net.rotation * share };
      rider.x += step.x;
      rider.z += step.z;
      rider.rotation += step.rotation;
      rider.net.x -= step.x;
      rider.net.z -= step.z;
      rider.net.rotation -= step.rotation;
      if (rider === player) history.forEach((entry) => { entry.x += step.x; entry.z += step.z; });
    });
    const now = seconds();
    history.push({ t: now, x: player.x, z: player.z });
    while (history.length && now - history[0].t > HISTORY_SECONDS) history.shift();
  }

  return {
    receiveInput, watchPlayers, packState,
    packInput, applyState, smooth, countAction,
    isSynced: () => synced
  };
}
