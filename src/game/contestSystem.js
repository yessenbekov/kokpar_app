import { clamp, distance2D, forwardVector, normalize2D } from "./mathUtils.js";
import { TEAM } from "./constants.js";

export const GRAB_RADIUS = 4.2;
export const STEAL_RADIUS = 4.7;
export const MAX_GRAB_SPEED = 24; // above a full gallop, only a dash is too fast
export const CONTEST_RADIUS = 3.8;
const CONTEST_MAX_SECONDS = 1.1; // pushing and lifting together
export const MOUNTED_CONTEST_MAX_SECONDS = 2.35;

// Picking up with nobody around: the slower the horse, the quicker the lift
const REACH_SECONDS = 0.14;
const REACH_SPEED_SECONDS = 0.3;
const DUEL_REACH_SECONDS = 1.1; // leaves the opponent time to ride up and fight for the position
const REACH_DECAY = 3;
// Snatching it at a gallop: works past an opponent who has not reached the serke yet
const SNATCH_MIN_SPEED = 7;
const SNATCH_LEAD = 1.3;
const APPROACH_RADIUS = 8;

// Fight over a serke on the ground: push the opponent off it, then lean down and lift.
// In a centre duel both stages are longer, in open play the crowd leaves no time for it.
const PRESS = {
  open: { rate: 3.6, maxSeconds: CONTEST_MAX_SECONDS - 0.32, liftSeconds: 0.32 },
  duel: { rate: 1.5, maxSeconds: 6, liftSeconds: 0.75 }
};
const PRESS_WIN = 0.72;
const PRESS_LEAVE_RADIUS = CONTEST_RADIUS + 1.4;
const PRESS_HEAD_START = 0.4;
const PRESS_PUSH = 26;
const LIFT_DISTANCE = 1.2;
const LIFT_RESIST = 0.55;
const TEAM_PRESS_BONUS = 0.14; // each teammate crowding in with their horse, two at most
const TEAM_PRESS_MAX = 2;

// Tug of war between a mounted holder and a challenger
const MOUNTED_CONTEST_RADIUS = 5.6;
const MOUNTED_CONTEST_MIN_SECONDS = 0.65;
const MOUNTED_CONTEST_PROGRESS_RATE = 4.4;
const MOUNTED_WIN = 0.82;
const HOLDER_GRIP = 1.03;
const TUG_DISTANCE = 3.8;
const TUG_SPRING = 26;
const TUG_DRAG = 3.2;

// Effort is shared by both fights: holding the button gives a steady pull, tapping in rhythm gives more
const EFFORT_HOLD_CAP = 0.5;
const EFFORT_BUILD_RATE = 2;
const EFFORT_FADE_RATE = 0.5;
const EFFORT_STAMINA_DRAIN = 0.2;
const EFFORT_STAMINA_RECOVERY = 0.08;
const EFFORT_MIN_STAMINA = 0.08;
const DEFAULT_AI_EFFORT = 0.45;

// Breathing room after a fight, so that one ends before the next begins
const PICKUP_PROTECTION = 1;
const DUEL_PICKUP_PROTECTION = 0.45;
const STEAL_PROTECTION = 1.4;
const HOLD_PROTECTION = 1.2;
const LOSER_STEAL_COOLDOWN = 1.8;
const PLAYER_THROW_DELAY = 0.6;
const CARRIED_SERKE_HEIGHT = 3.5;

export function createContestSystem({
  kokpar,
  match,
  riders,
  contactSystem,
  feedback,
  showMessage,
  clearContest,
  resetThrowCharge,
  actionHeldForRider,
  isPlayerControlled = (rider) => Boolean(rider.human),
  closestRider,
  aiDifficulty = {}
}) {
  const AI_EFFORT = aiDifficulty.tugEffort ?? DEFAULT_AI_EFFORT;
  const AI_STEAL_PAUSE = aiDifficulty.stealPause ?? 0.8;

  function teamSign(rider) {
    return rider.team === TEAM.blue ? 1 : -1;
  }

  function isContestParticipant(rider) {
    const { active, holder, challenger, fighters } = kokpar.contest;
    return active && (holder === rider || challenger === rider || Boolean(fighters?.includes(rider)));
  }

  function isMountedContestParticipant(rider) {
    return (
      kokpar.contest.active &&
      kokpar.contest.mode === "mounted" &&
      (kokpar.contest.holder === rider || kokpar.contest.challenger === rider)
    );
  }

  // The same button sprints and grabs: next to the serke it only grabs, so stamina is left for the fight
  function isSerkeWithinReach(rider) {
    if (kokpar.flightTeam || kokpar.holder?.team === rider.team) return false;
    return distance2D(rider, kokpar.holder ?? kokpar) <= STEAL_RADIUS + 1.5;
  }

  function endStealAttempt(rider) {
    const pause = isPlayerControlled(rider) ? 0 : AI_STEAL_PAUSE * (0.6 + Math.random() * 0.8);
    rider.stealCooldown = Math.max(rider.stealCooldown ?? 0, LOSER_STEAL_COOLDOWN + pause);
  }

  function holderKeepsMountedContest(holder, challenger) {
    clearContest();
    holder.stealProtection = Math.max(holder.stealProtection ?? 0, HOLD_PROTECTION);
    if (challenger) endStealAttempt(challenger);

    if (holder.human || challenger?.human) {
      showMessage(
        holder.human ? "Ты удержал серке" : `${holder.name} удержал серке`,
        holder.human ? "Уходи, пока соперник отстал." : "Догони его снова или сбей корпусом.",
        1.2
      );
    }
  }

  function contestCandidates(radius = CONTEST_RADIUS) {
    if (kokpar.contest.active && kokpar.contest.mode === "mounted") {
      const holder = kokpar.contest.holder;
      const challenger = kokpar.contest.challenger;
      const candidates = [];

      if (holder && kokpar.holder === holder) candidates.push(holder);
      if (challenger && holder && distance2D(challenger, holder) <= MOUNTED_CONTEST_RADIUS) {
        candidates.push(challenger);
      }

      return candidates;
    }

    if (kokpar.contest.active) return kokpar.contest.fighters ?? [];

    return riders.filter(
      (rider) =>
        (!match.duelMode || match.duelRiders.has(rider)) &&
        distance2D(rider, kokpar) <= radius
    );
  }

  // In open play the whole team crowds the serke and helps its fighter push
  function teamPress(fighter) {
    if (match.duelMode) return 0;
    const helpers = riders.filter(
      (rider) =>
        rider !== fighter &&
        rider.team === fighter.team &&
        rider.staggerTime <= 0 &&
        distance2D(rider, kokpar) <= PRESS_LEAVE_RADIUS + 1.5
    );
    return Math.min(helpers.length, TEAM_PRESS_MAX);
  }

  // The player who reaches for the serke fights for it, even with a teammate slightly closer
  function pickFighter(candidates, team, wanting) {
    const teamRiders = candidates.filter((rider) => rider.team === team);
    return teamRiders.find((rider) => isPlayerControlled(rider) && wanting.includes(rider)) ?? closestRider(kokpar, teamRiders);
  }

  // Used by both fights and by the rider poses
  function contestPowerForRider(rider) {
    const { mode, holder, challenger, fighters } = kokpar.contest;
    const mounted = kokpar.contest.active && mode === "mounted";
    const opponent = mounted
      ? rider === holder ? challenger : holder
      : fighters?.find((fighter) => fighter !== rider);
    const staminaPower = 0.72 + rider.stamina * 0.28;
    const effortPower = 0.6 + (rider.tugEffort ?? 0) * 0.8;
    const staggerPower = rider.staggerTime > 0 ? 0.3 : 1;
    const strength = (rider.contestPowerMultiplier ?? 1) * staminaPower * effortPower * staggerPower;

    if (mounted) {
      const distance = opponent ? distance2D(rider, opponent) : 0;
      const reach = rider === holder ? HOLDER_GRIP : clamp(1 - (distance - 3.6) / (MOUNTED_CONTEST_RADIUS - 3.6) * 0.5, 0.5, 1);
      return strength * reach;
    }

    // On the ground position decides: stand over the serke and drive the horse into the opponent
    const position = clamp(1.12 - distance2D(rider, kokpar) / PRESS_LEAVE_RADIUS * 0.4, 0.7, 1.12);
    let drive = 1;
    if (opponent) {
      const forward = forwardVector(rider);
      const distance = distance2D(rider, opponent) || 1;
      const facing = (forward.x * (opponent.x - rider.x) + forward.z * (opponent.z - rider.z)) / distance;
      drive = 1 + clamp(facing, -0.5, 1) * 0.12;
    }
    return strength * position * drive * (1 + teamPress(rider) * TEAM_PRESS_BONUS);
  }

  function updateEffort(dt, fighters) {
    fighters.forEach((rider) => {
      const current = rider.tugEffort ?? 0;

      if (!isPlayerControlled(rider)) {
        // Every AI rider brings a different amount of effort to each fight
        rider.contestEffort ??= clamp(AI_EFFORT + (Math.random() - 0.5) * 0.4, 0.08, 1);
        rider.tugEffort = current + (rider.contestEffort - current) * clamp(dt * 5, 0, 1);
      } else if (actionHeldForRider(rider) && rider.stamina > EFFORT_MIN_STAMINA) {
        rider.tugEffort = current < EFFORT_HOLD_CAP
          ? Math.min(EFFORT_HOLD_CAP, current + dt * EFFORT_BUILD_RATE)
          : Math.max(EFFORT_HOLD_CAP, current - dt * EFFORT_FADE_RATE);
        rider.stamina = clamp(rider.stamina - dt * EFFORT_STAMINA_DRAIN * (rider.staminaDrainMultiplier ?? 1), 0, 1);
      } else {
        rider.tugEffort = Math.max(0, current - dt * EFFORT_FADE_RATE);
        rider.stamina = clamp(rider.stamina + dt * EFFORT_STAMINA_RECOVERY * (rider.staminaRecoveryMultiplier ?? 1), 0, 1);
      }
      rider.hitFlash = Math.max(rider.hitFlash, 0.12 + rider.tugEffort * 0.2);
    });
  }

  /** One press of the action button during a fight; returns how well it hit the beat. */
  function tugTap(rider, quality) {
    if (!isContestParticipant(rider) || rider.stamina <= EFFORT_MIN_STAMINA) return;
    const burst = quality === "perfect" ? 0.38 : quality === "good" ? 0.18 : 0.04;
    rider.tugEffort = clamp((rider.tugEffort ?? 0) + burst, 0, 1);
  }

  function countPlayerResult(winner, loser) {
    if (winner.human) match.playerContestsWon = (match.playerContestsWon ?? 0) + 1;
    else if (loser?.human) match.playerContestsLost = (match.playerContestsLost ?? 0) + 1;
  }

  function takeKokpar(rider, options = {}) {
    const contested = options.contested ?? false;
    const stolen = options.stolen ?? false;
    const mounted = options.mounted ?? false;
    const wonCenterDuel = match.duelMode;

    if (stolen && rider.human) match.playerSteals += 1;
    clearContest();
    const forward = forwardVector(rider);
    const sideways = -forward.z * (kokpar.x - rider.x) + forward.x * (kokpar.z - rider.z);
    rider.carrySide = sideways >= 0 ? 1 : -1;
    kokpar.holder = rider;
    kokpar.flightTeam = null;
    kokpar.flightScorer = null;
    kokpar.flightTime = 0;
    kokpar.lastThrowHuman = false;
    kokpar.vy = 0;
    resetThrowCharge();
    riders.forEach((other) => { other.reach = 0; });
    rider.stealProtection = stolen ? STEAL_PROTECTION : wonCenterDuel ? DUEL_PICKUP_PROTECTION : PICKUP_PROTECTION;
    // The button that won the serke must not throw it away at once
    if (isPlayerControlled(rider)) rider.throwCooldown = Math.max(rider.throwCooldown ?? 0, PLAYER_THROW_DELAY);
    if (mounted || stolen) {
      rider.pullPose = Math.max(rider.pullPose ?? 0, 1.14);
      rider.pickupPose = Math.max(rider.pickupPose ?? 0, 0.22);
    } else {
      rider.pickupPose = Math.max(rider.pickupPose ?? 0, contested ? 1.18 : 1.08);
    }
    feedback.pickup(rider.team, stolen || contested, Boolean(rider.human));

    showMessage(
      stolen
        ? rider.human
          ? mounted
            ? "Ты вырвал серке!"
            : "Чистый перехват!"
          : `${rider.name} вырвал серке`
        : contested
        ? rider.human
          ? "Ты выиграл борьбу"
          : `${rider.name} выиграл борьбу`
        : wonCenterDuel
          ? `${rider.name} поднял серке`
          : rider.human
            ? "Кокпар у тебя"
            : `${rider.name} поднял кокпар`,
      stolen
        ? mounted
          ? "Победа после борьбы на лошади."
          : "Сильный контакт и правильный угол атаки."
        : contested
        ? wonCenterDuel
          ? "Вытащи серке из круга, остальные пока не войдут."
          : "Соперник оттеснён."
        : wonCenterDuel
          ? "Вытащи серке из круга, остальные пока не войдут."
          : "Толпа закрывается.",
      1.6
    );
  }

  function startContest(blue, red) {
    const lead = clamp((distance2D(red, kokpar) - distance2D(blue, kokpar)) / CONTEST_RADIUS, -1, 1);

    clearContest();
    Object.assign(kokpar.contest, {
      active: true,
      mode: "loose",
      phase: "press",
      fighters: [blue, red],
      lifter: null,
      lift: 0,
      maxSeconds: (match.duelMode ? PRESS.duel : PRESS.open).maxSeconds,
      progress: lead * PRESS_HEAD_START, // whoever got there first has the better position
      time: 0,
      leader: lead >= 0 ? blue : red
    });
    kokpar.vx = 0;
    kokpar.vz = 0;
    [blue, red].forEach((rider) => {
      rider.reach = 0;
      rider.contestEffort = null;
    });

    feedback.contest();
    if (blue.human || red.human) {
      showMessage(
        match.duelMode ? "Жекпе-жек!" : "Борьба за серке",
        "Тесни соперника от серке: жми действие в ритм.",
        match.duelMode ? 1.6 : 0.95
      );
    }
  }

  function updateLooseContest(dt) {
    const contest = kokpar.contest;
    const [blue, red] = contest.fighters;
    const settings = match.duelMode ? PRESS.duel : PRESS.open;
    const present = contest.fighters.filter((rider) => distance2D(rider, kokpar) <= PRESS_LEAVE_RADIUS);

    if (present.length === 0) {
      clearContest();
      return;
    }

    contest.time += dt;
    updateEffort(dt, contest.fighters);

    if (present.length === 1) {
      contest.progress = teamSign(present[0]);
    } else {
      const bluePower = contestPowerForRider(blue);
      const redPower = contestPowerForRider(red);
      const resist = contest.phase === "lift" ? LIFT_RESIST : 1;
      contest.progress = clamp(
        contest.progress + ((bluePower - redPower) / (bluePower + redPower)) * settings.rate * resist * dt,
        -1,
        1
      );
    }

    const leader = contest.progress >= 0 ? blue : red;
    const loser = leader === blue ? red : blue;
    contest.leader = leader;

    // The stronger horse shoves the other one off the spot and takes its place over the serke
    const shove = Math.abs(contest.progress) * PRESS_PUSH * dt;
    const away = normalize2D(loser.x - kokpar.x, loser.z - kokpar.z);
    loser.vx += away.x * shove;
    loser.vz += away.z * shove;
    if (distance2D(leader, kokpar) > LIFT_DISTANCE) {
      const toSerke = normalize2D(kokpar.x - leader.x, kokpar.z - leader.z);
      leader.vx += toSerke.x * shove;
      leader.vz += toSerke.z * shove;
    }

    if (contest.phase === "lift") {
      const lifter = contest.lifter;
      if (lifter !== leader || lifter.staggerTime > 0) {
        // Shoved or hit while leaning down: back to fighting for the position
        contest.phase = "press";
        contest.lifter = null;
        contest.lift = 0;
        contest.time = Math.min(contest.time, settings.maxSeconds * 0.5);
        return;
      }

      contest.lift = clamp(contest.lift + dt / settings.liftSeconds, 0, 1);
      if (contest.lift >= 1) {
        countPlayerResult(lifter, loser);
        endStealAttempt(loser);
        if (match.duelMode) loser.stealCooldown = 0.5; // in a duel the loser grabs at the serke right away
        takeKokpar(lifter, { contested: true });
      }
      return;
    }

    if ((Math.abs(contest.progress) >= PRESS_WIN || contest.time >= settings.maxSeconds) && leader.staggerTime <= 0) {
      contest.phase = "lift";
      contest.lifter = leader;
      contest.lift = 0;
    }
  }

  // Both riders hold the same carcass: their horses are pulled together and ride at a common speed
  function linkRiders(holder, challenger, dt) {
    const toChallenger = normalize2D(challenger.x - holder.x, challenger.z - holder.z);
    const stretch = Math.max(0, distance2D(holder, challenger) - TUG_DISTANCE);
    const pull = stretch * TUG_SPRING * 0.5 * dt;
    const drag = clamp(TUG_DRAG * dt, 0, 0.5) * 0.5;
    const dvx = challenger.vx - holder.vx;
    const dvz = challenger.vz - holder.vz;

    holder.vx += toChallenger.x * pull + dvx * drag;
    holder.vz += toChallenger.z * pull + dvz * drag;
    challenger.vx -= toChallenger.x * pull + dvx * drag;
    challenger.vz -= toChallenger.z * pull + dvz * drag;
  }

  function updateMountedContest(dt) {
    const contest = kokpar.contest;
    const { holder, challenger } = contest;

    if (!holder || kokpar.holder !== holder || !challenger) {
      clearContest();
      return;
    }
    if (distance2D(holder, challenger) > MOUNTED_CONTEST_RADIUS) {
      countPlayerResult(holder, challenger);
      holderKeepsMountedContest(holder, challenger);
      return;
    }

    linkRiders(holder, challenger, dt);
    updateEffort(dt, [holder, challenger]);
    [holder, challenger].forEach((rider) => {
      rider.pullPose = Math.max(rider.pullPose ?? 0, 0.45 + rider.tugEffort * 0.44);
    });

    const holderPower = contestPowerForRider(holder);
    const challengerPower = contestPowerForRider(challenger);
    const sign = teamSign(holder);
    contest.time += dt;
    contest.progress = clamp(
      contest.progress +
        sign * ((holderPower - challengerPower) / (holderPower + challengerPower)) * MOUNTED_CONTEST_PROGRESS_RATE * dt,
      -1,
      1
    );

    const holderLead = contest.progress * sign;
    contest.leader = holderLead >= 0 ? holder : challenger;
    if (contest.time < MOUNTED_CONTEST_MIN_SECONDS) return;

    const timedOut = contest.time >= MOUNTED_CONTEST_MAX_SECONDS;
    if (holderLead <= -MOUNTED_WIN || (timedOut && holderLead < 0)) {
      countPlayerResult(challenger, holder);
      endStealAttempt(holder);
      takeKokpar(challenger, { contested: true, stolen: true, mounted: true });
    } else if (holderLead >= MOUNTED_WIN || timedOut) {
      countPlayerResult(holder, challenger);
      holderKeepsMountedContest(holder, challenger);
    }
  }

  function updateContest(dt) {
    if (!kokpar.contest.active) return;
    if (kokpar.contest.mode === "mounted") updateMountedContest(dt);
    else if (kokpar.holder) clearContest();
    else updateLooseContest(dt);
  }

  function findSnatcher(blue, red, wanting) {
    if (match.duelMode) return null;
    const lead = distance2D(red, kokpar) - distance2D(blue, kokpar);
    const rider = lead >= 0 ? blue : red;
    const fast = Math.hypot(rider.vx, rider.vz) >= SNATCH_MIN_SPEED;
    // Once the hand is on the serke a late opponent no longer stops it
    const ahead = Math.abs(lead) >= SNATCH_LEAD || (rider.reach ?? 0) >= 0.5;
    return fast && ahead && wanting.includes(rider) ? rider : null;
  }

  // The player holds the button on the way to a loose serke: the horse eases off for the lift
  function isApproachingLooseSerke(rider) {
    if (kokpar.holder || kokpar.flightTeam || kokpar.contest.active) return false;
    return distance2D(rider, kokpar) <= APPROACH_RADIUS;
  }

  /** Decides once per frame who picks up a serke that lies free. Riders ask for it through attemptGrab. */
  function updateLoosePickup(dt) {
    const wanting = riders.filter((rider) => rider.wantsSerke);
    riders.forEach((rider) => {
      if (!rider.wantsSerke) rider.reach = Math.max(0, (rider.reach ?? 0) - dt * REACH_DECAY);
      rider.wantsSerke = false;
    });
    if (wanting.length === 0 || kokpar.holder || kokpar.contest.active || kokpar.flightTeam || kokpar.looseCooldown > 0) return;

    const near = contestCandidates().filter((rider) => rider.staggerTime <= 0);
    const blue = pickFighter(near, TEAM.blue, wanting);
    const red = pickFighter(near, TEAM.red, wanting);
    const snatcher = blue && red ? findSnatcher(blue, red, wanting) : null;
    if (blue && red && !snatcher) {
      if (wanting.includes(blue) || wanting.includes(red)) startContest(blue, red);
      return;
    }

    const rider = snatcher ?? closestRider(kokpar, wanting);
    const speed = Math.hypot(rider.vx, rider.vz);
    const reachSeconds = match.duelMode ? DUEL_REACH_SECONDS : REACH_SECONDS;
    rider.reach = (rider.reach ?? 0) + dt / (reachSeconds + REACH_SPEED_SECONDS * clamp(speed / MAX_GRAB_SPEED, 0, 1));
    rider.pickupPose = Math.max(rider.pickupPose ?? 0, clamp(rider.reach, 0, 1));
    if (rider.reach >= 1) takeKokpar(rider);
  }

  function attemptGrab(rider, active) {
    if (match.phase !== "live" || match.over) return;
    if (match.duelMode && !match.duelRiders.has(rider)) return;
    if (kokpar.flightTeam || kokpar.contest.active) return;

    if (kokpar.holder) {
      // Only a deliberate attempt starts a tug: the player's button or the AI rider sent to tackle
      if (active || rider.aiRole === "tackler") contactSystem.attemptSteal(rider);
      return;
    }

    if (rider.grabCooldown > 0 || distance2D(rider, kokpar) > GRAB_RADIUS) return;
    if (Math.hypot(rider.vx, rider.vz) > MAX_GRAB_SPEED) return;
    rider.wantsSerke = true;
  }

  function pullSerkeDuringMountedContest(holder) {
    const challenger = kokpar.contest.challenger;
    if (!challenger || kokpar.contest.holder !== holder) return;

    const challengerFwd = forwardVector(challenger);
    const challengerSide = { x: -challengerFwd.z, z: challengerFwd.x };
    const carrySide = challenger.team === TEAM.blue ? -1 : 1;
    const reachX = challenger.x + challengerFwd.x * 0.72 + challengerSide.x * carrySide * 0.74;
    const reachZ = challenger.z + challengerFwd.z * 0.72 + challengerSide.z * carrySide * 0.74;
    const holderSign = holder.team === TEAM.blue ? 1 : -1;
    const challengerAdvantage = clamp(-kokpar.contest.progress * holderSign, 0, 1);
    const challengerEffort = challenger.tugEffort ?? 0;
    const pull = 0.12 + challengerAdvantage * 0.46 + challengerEffort * 0.1;

    kokpar.x += (reachX - kokpar.x) * pull;
    kokpar.z += (reachZ - kokpar.z) * pull;
    kokpar.y = CARRIED_SERKE_HEIGHT + 0.05 + challengerAdvantage * 0.08;
  }

  return {
    isMountedContestParticipant,
    isContestParticipant,
    isSerkeWithinReach,
    isApproachingLooseSerke,
    contestCandidates,
    contestPowerForRider,
    attemptGrab,
    updateContest,
    updateLoosePickup,
    tugTap,
    pullSerkeDuringMountedContest,
    takeKokpar,
    startContest
  };
}
