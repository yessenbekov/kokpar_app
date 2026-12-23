import { TEAM } from "./constants.js";
import { clamp, distance2D, forwardVector, normalize2D } from "./mathUtils.js";
import { findHorseContact, pushHorsesApart } from "./horseCollision.js";

const TACKLE_DROP_THRESHOLD = 0.94;
const STEAL_MAX_RELATIVE_SPEED = 13; // faster than this the rider flies past the serke
const STEAL_HOLDER_START = 0.14;
const STEAL_STAGGERED_START = -0.12;
const DROP_PICKUP_COOLDOWN = 0.5;
const TACKLE_USUAL_DISTANCE = 3.5; // horses side by side are closer, which alone does not make a better hit
const DEFENDER_WEIGHT = 1.3;
const BODY_CHECK_WEIGHT = 1.4;
const PRESS_MIN_ALIGNMENT = 0.6;
const PRESS_HOLD_SECONDS = 0.18;
const PRESS_HOLDER_DRAG = 0.5; // share of the speed lost per second
const IMPACT_MIN_SPEED = 5;
const IMPACT_SPEED_RANGE = 12;
const IMPACT_COOLDOWN = 0.7;
const STAGGER_MIN_STRENGTH = 0.4;
const DASH_AIM_RADIUS = 6.5;
const DASH_SIDE_BOOST = 2.3;
const BODY_CHECK_STAMINA_COST = 0.2;
const BODY_CHECK_LUNGE_SPEED = 4.8;
const BODY_CHECK_CONTACT_BONUS = 0.08;
const BODY_CHECK_PUSH = 2.45;
const BODY_CHECK_MISS_RECOVERY_SECONDS = 0.2;
const BODY_CHECK_HIT_RECOVERY_SECONDS = 0.34;
const IMPACT_REACTION_SECONDS = 0.44;
const TEAM_GUARD_BLOCK_RADIUS = 8.5;
const TEAM_GUARD_PUSH = 1.25;
const TEAM_GUARD_INTERVENTION_COOLDOWN = 1.1;

export const BODY_CHECK_WINDUP_SECONDS = 0.14;
export const BODY_CHECK_WINDOW_SECONDS = 0.4;
export const BODY_CHECK_COOLDOWN_SECONDS = 1.45;
export const TEAM_GUARD_RADIUS = 15;

export function createContactSystem({
  riders,
  kokpar,
  match,
  feedback,
  stealRadius,
  looseSerkeHeight,
  clearContest,
  resetThrowCharge,
  showMessage,
  isMountedContestParticipant,
  keepNonDuelRidersOutsideCenter,
  keepRiderOutsideKazanGoals,
  onBodyCheckImpact,
  onGuardIntervention
}) {
  function isBodyCheckDriving(rider) {
    return rider.bodyCheckTime > 0;
  }

  function isBodyCheckActive(rider) {
    return rider.bodyCheckWindup > 0 || isBodyCheckDriving(rider);
  }

  function bodyCheckPose(rider) {
    const windup = rider.bodyCheckWindup > 0
      ? 1 - rider.bodyCheckWindup / BODY_CHECK_WINDUP_SECONDS
      : 0;
    const drive = clamp(rider.bodyCheckTime / BODY_CHECK_WINDOW_SECONDS, 0, 1);
    const recovery = clamp(rider.bodyCheckRecovery / BODY_CHECK_HIT_RECOVERY_SECONDS, 0, 1);
    const impact = clamp(rider.impactReactionTime / IMPACT_REACTION_SECONDS, 0, 1);

    return { windup, drive, recovery, impact };
  }

  // The dash goes into an opponent ahead or alongside, preferably the one with the serke
  function dashDirection(rider) {
    const forward = forwardVector(rider);
    let best = null;
    let bestScore = DASH_AIM_RADIUS;
    riders.forEach((other) => {
      if (other.team === rider.team) return;
      const distance = distance2D(rider, other) || 1;
      const ahead = ((other.x - rider.x) * forward.x + (other.z - rider.z) * forward.z) / distance;
      if (distance > DASH_AIM_RADIUS || ahead < -0.35) return;
      const score = distance - (kokpar.holder === other ? 3 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = other;
      }
    });
    if (!best) return { ...forward, sideways: 0 };

    const aim = normalize2D(best.x - rider.x, best.z - rider.z);
    const sideways = Math.abs(-forward.z * aim.x + forward.x * aim.z);
    return { ...aim, sideways };
  }

  function launchBodyCheck(rider) {
    const direction = dashDirection(rider);
    const speed = Math.hypot(rider.vx, rider.vz);
    const lunge =
      BODY_CHECK_LUNGE_SPEED *
      (rider.bodyCheckLungeMultiplier ?? 1) *
      (0.76 + clamp(speed / rider.maxSpeed, 0, 1) * 0.24) *
      (1 + direction.sideways * (DASH_SIDE_BOOST - 1));

    rider.bodyCheckTime = BODY_CHECK_WINDOW_SECONDS;
    rider.hitFlash = Math.max(rider.hitFlash, 0.28);
    rider.vx += direction.x * lunge;
    rider.vz += direction.z * lunge;
  }

  function startBodyCheck(rider) {
    if (match.phase !== "live" || match.over || kokpar.holder === rider) return false;
    if (rider.bodyCheckCooldown > 0 || rider.staggerTime > 0 || rider.stamina < BODY_CHECK_STAMINA_COST) return false;
    if (isMountedContestParticipant(rider) || kokpar.throwCharging) return false;

    rider.bodyCheckWindup = BODY_CHECK_WINDUP_SECONDS;
    rider.bodyCheckTime = 0;
    rider.bodyCheckCooldown = BODY_CHECK_COOLDOWN_SECONDS;
    rider.bodyCheckRecovery = 0;
    rider.stamina = clamp(rider.stamina - BODY_CHECK_STAMINA_COST * (rider.staminaDrainMultiplier ?? 1), 0, 1);
    feedback.bodyCheck();

    if (rider.human) {
      showMessage("Силовой прием", "Выбери момент и войди корпусом в соперника.", 0.76);
    }

    return true;
  }

  function updateRiderContactState(rider, dt) {
    rider.bodyCheckCooldown = Math.max(0, rider.bodyCheckCooldown - dt);
    rider.bodyCheckRecovery = Math.max(0, rider.bodyCheckRecovery - dt);
    rider.impactReactionTime = Math.max(0, rider.impactReactionTime - dt);
    rider.pressTime = Math.max(0, (rider.pressTime ?? 0) - dt);
    rider.protectionCooldown = Math.max(0, rider.protectionCooldown - dt);
    rider.stealProtection = Math.max(0, (rider.stealProtection ?? 0) - dt);
    rider.stealCooldown = Math.max(0, (rider.stealCooldown ?? 0) - dt);

    if (rider.bodyCheckWindup > 0) {
      rider.bodyCheckWindup = Math.max(0, rider.bodyCheckWindup - dt);
      if (rider.bodyCheckWindup === 0) launchBodyCheck(rider);
      return;
    }

    if (rider.bodyCheckTime > 0) {
      rider.bodyCheckTime = Math.max(0, rider.bodyCheckTime - dt);
      if (rider.bodyCheckTime === 0 && rider.bodyCheckRecovery <= 0) {
        rider.bodyCheckRecovery = BODY_CHECK_MISS_RECOVERY_SECONDS;
      }
    }
  }

  function applyStagger(rider, seconds, push = { x: 0, z: 0 }) {
    rider.staggerTime = Math.max(rider.staggerTime, seconds);
    rider.hitFlash = Math.max(rider.hitFlash, 1);
    rider.vx += push.x;
    rider.vz += push.z;
  }

  function resolveGuardBlock(guard, opponent, relativeSpeed) {
    const holder = kokpar.holder;

    if (!holder || guard === holder || opponent === holder) return;
    if (guard.team !== holder.team || opponent.team === holder.team) return;
    if (guard.protectionCooldown > 0) return; // one shove per contact, not one per frame
    if (!["guard", "protector", "blocker", "support", "lane_guard", "lane_blocker", "escort"].includes(guard.aiRole)) return;

    const opponentDistance = distance2D(opponent, holder);
    const guardDistance = distance2D(guard, holder);

    if (opponentDistance > TEAM_GUARD_BLOCK_RADIUS || guardDistance > TEAM_GUARD_RADIUS + 4) return;

    const away = normalize2D(opponent.x - holder.x, opponent.z - holder.z);
    const pressure = clamp(
      (TEAM_GUARD_BLOCK_RADIUS - opponentDistance) / TEAM_GUARD_BLOCK_RADIUS + relativeSpeed / 18,
      0.25,
      1
    );
    const push = TEAM_GUARD_PUSH + pressure;

    opponent.vx += away.x * push;
    opponent.vz += away.z * push;
    guard.vx -= away.x * 0.35;
    guard.vz -= away.z * 0.35;
    opponent.grabCooldown = Math.max(opponent.grabCooldown, 0.24);
    opponent.bumpCooldown = Math.max(opponent.bumpCooldown, 0.14);
    guard.bumpCooldown = Math.max(guard.bumpCooldown, 0.12);
    opponent.hitFlash = Math.max(opponent.hitFlash, 0.35);

    const mountedIntervention =
      kokpar.contest.active &&
      kokpar.contest.mode === "mounted" &&
      kokpar.contest.holder === holder &&
      kokpar.contest.challenger === opponent;

    guard.protectionCooldown = TEAM_GUARD_INTERVENTION_COOLDOWN;
    if (!mountedIntervention) return;

    const holderSign = holder.team === TEAM.blue ? 1 : -1;
    const relief = 0.05 + pressure * 0.07;

    kokpar.contest.progress = clamp(kokpar.contest.progress + holderSign * relief, -1, 1);
    opponent.tugEffort = Math.max(0, (opponent.tugEffort ?? 0) - 0.15);
    setImpactReaction(guard, -0.34);
    setImpactReaction(opponent, 0.72);
    feedback.impact(relativeSpeed > 8);
    onGuardIntervention?.(guard, opponent, pressure, holder);
  }

  function tackleQuality(tackler, holder, impactBonus = 0) {
    const distance = Math.max(distance2D(tackler, holder), TACKLE_USUAL_DISTANCE);
    const toHolder = normalize2D(holder.x - tackler.x, holder.z - tackler.z);
    const tacklerForward = forwardVector(tackler);
    const holderForward = forwardVector(holder);
    const approach = clamp((tacklerForward.x * toHolder.x + tacklerForward.z * toHolder.z + 0.18) / 1.18, 0, 1);
    const relativeSpeed = Math.hypot(tackler.vx - holder.vx, tackler.vz - holder.vz);
    const speedPower = clamp(relativeSpeed / 16, 0, 1);
    const distancePower = clamp(1 - (distance - 2.1) / (stealRadius - 2.1), 0, 1);
    const holderSide = { x: -holderForward.z, z: holderForward.x };
    const toTackler = normalize2D(tackler.x - holder.x, tackler.z - holder.z);
    const sideContact = clamp(Math.abs(holderSide.x * toTackler.x + holderSide.z * toTackler.z), 0, 1);
    const staminaPower = 0.72 + tackler.stamina * 0.28;
    const holderPenalty = holder.staggerTime > 0 ? 0.08 : 0;
    const baseQuality =
      distancePower * 0.2 +
      approach * 0.24 +
      speedPower * 0.22 +
      sideContact * 0.14 +
      staminaPower * 0.1 +
      0.1 +
      impactBonus +
      holderPenalty;
    const horsePower = (tackler.tacklePowerMultiplier ?? 1) / (holder.stabilityMultiplier ?? 1);

    return clamp(baseQuality * horsePower, 0, 1);
  }

  function setImpactReaction(rider, lean) {
    rider.impactReactionTime = IMPACT_REACTION_SECONDS;
    rider.impactLean = lean;
  }

  function dropKokparFromTackle(holder, tackler, quality) {
    const push = normalize2D(holder.x - tackler.x, holder.z - tackler.z);

    kokpar.holder = null;
    kokpar.x = holder.x + push.x * 1.15;
    kokpar.y = looseSerkeHeight;
    kokpar.z = holder.z + push.z * 1.15;
    kokpar.vx = holder.vx * 0.38 + tackler.vx * 0.34 + push.x * 3.2;
    kokpar.vy = 0;
    kokpar.vz = holder.vz * 0.38 + tackler.vz * 0.34 + push.z * 3.2;
    kokpar.flightTeam = null;
    kokpar.flightScorer = null;
    kokpar.flightTime = 0;
    kokpar.lastThrowHuman = false;
    resetThrowCharge();
    kokpar.looseCooldown = 0.34;
    clearContest();

    applyStagger(holder, 0.48 + quality * 0.34, { x: push.x * 3.2, z: push.z * 3.2 });
    applyStagger(tackler, 0.18, { x: -push.x * 1.1, z: -push.z * 1.1 });
    holder.bumpCooldown = 0.88;
    // Neither of the two gets it back at once: whoever reacts first wins the pickup
    holder.grabCooldown = Math.max(holder.grabCooldown, DROP_PICKUP_COOLDOWN + 0.3);
    tackler.grabCooldown = DROP_PICKUP_COOLDOWN;
    feedback.impact(true);

    showMessage(
      tackler.human ? "Серке выбит!" : `${tackler.name} выбил серке`,
      "Он снова на земле. Готовься к борьбе за подбор.",
      1.45
    );
  }

  function staggerFromTackle(holder, tackler, quality) {
    const push = normalize2D(holder.x - tackler.x, holder.z - tackler.z);

    applyStagger(holder, 0.24 + quality * 0.22, { x: push.x * 1.8, z: push.z * 1.8 });
    holder.bumpCooldown = 0.48;

    if (tackler.human || holder.human) {
      feedback.impact();
      showMessage("Жесткий контакт", "Серке удержан, но всадника шатнуло. Самое время тянуть.", 1.05);
    }
  }

  function startMountedContest(holder, challenger) {
    const holderSign = holder.team === TEAM.blue ? 1 : -1;

    kokpar.contest.active = true;
    kokpar.contest.mode = "mounted";
    kokpar.contest.progress = holderSign * (holder.staggerTime > 0 ? STEAL_STAGGERED_START : STEAL_HOLDER_START);
    kokpar.contest.time = 0;
    kokpar.contest.leader = holder;
    kokpar.contest.holder = holder;
    kokpar.contest.challenger = challenger;

    holder.tugEffort = 0;
    challenger.tugEffort = 0;
    holder.contestEffort = null;
    challenger.contestEffort = null;
    holder.bumpCooldown = Math.max(holder.bumpCooldown, 0.28);
    holder.hitFlash = Math.max(holder.hitFlash, 0.45);
    challenger.hitFlash = Math.max(challenger.hitFlash, 0.45);

    feedback.contest();
    showMessage(
      "Серке тянут!",
      challenger.human || holder.human
        ? "Жми действие в ритм, чтобы перетянуть серке."
        : `${challenger.name} тянет серке.`,
      1.25
    );
  }

  /** Grabs at a carried serke. The rider has to come alongside at a similar speed. */
  function attemptSteal(challenger) {
    const holder = kokpar.holder;
    if (!holder || holder.team === challenger.team || kokpar.contest.active) return false;
    if (holder.stealProtection > 0 || challenger.stealCooldown > 0 || challenger.staggerTime > 0) return false;
    if (distance2D(challenger, holder) > stealRadius) return false;
    if (Math.hypot(challenger.vx - holder.vx, challenger.vz - holder.vz) > STEAL_MAX_RELATIVE_SPEED) return false;

    startMountedContest(holder, challenger);
    return true;
  }

  function resolveBodyCheckImpact(tackler, opponent, relativeSpeed, push) {
    if (tackler.team === opponent.team || !isBodyCheckDriving(tackler)) return false;

    const impactPower = clamp((0.72 + relativeSpeed / 20) * (tackler.bodyCheckPowerMultiplier ?? 1), 0.62, 1.46);
    const hitHolder = kokpar.holder === opponent;

    tackler.bodyCheckTime = 0;
    tackler.bodyCheckRecovery = BODY_CHECK_HIT_RECOVERY_SECONDS;
    tackler.hitFlash = Math.max(tackler.hitFlash, 0.8);
    opponent.hitFlash = Math.max(opponent.hitFlash, 0.9);
    setImpactReaction(tackler, sideOf(tackler, push.x, push.z) * 0.45); // leans into the hit
    setImpactReaction(opponent, sideOf(opponent, push.x, push.z));
    opponent.vx += push.x * BODY_CHECK_PUSH * impactPower;
    opponent.vz += push.z * BODY_CHECK_PUSH * impactPower;
    tackler.vx -= push.x * 0.55;
    tackler.vz -= push.z * 0.55;
    tackler.bumpCooldown = Math.max(tackler.bumpCooldown, 0.16);
    onBodyCheckImpact?.(tackler, opponent, impactPower, hitHolder);

    if (hitHolder) {
      const speedBonus = clamp((relativeSpeed - 3) / 17, 0, 0.13);
      const quality = tackleQuality(tackler, opponent, BODY_CHECK_CONTACT_BONUS + speedBonus);
      if (quality >= TACKLE_DROP_THRESHOLD && !(opponent.stealProtection > 0)) {
        dropKokparFromTackle(opponent, tackler, quality);
      } else {
        staggerFromTackle(opponent, tackler, quality);
      }
    } else {
      applyStagger(opponent, 0.2 + impactPower * 0.1, {
        x: push.x * (0.8 + impactPower * 0.55),
        z: push.z * (0.8 + impactPower * 0.55)
      });
      tackler.grabCooldown = Math.max(tackler.grabCooldown, 0.28);
      feedback.impact(relativeSpeed > 9);

      if (tackler.human || opponent.human) {
        showMessage(
          tackler.human ? "Попадание корпусом!" : `${tackler.name} ударил корпусом`,
          "Всадник сбит с траектории, но борьба продолжается.",
          1.05
        );
      }
    }

    return true;
  }

  // A rider defending against the serke carrier sets the horse firmly, a dash puts its whole weight in
  function pushWeight(rider, other) {
    const defending = kokpar.holder === other && rider.team !== other.team && rider.staggerTime <= 0;
    return (
      Math.sqrt(rider.stabilityMultiplier ?? 1) *
      (defending ? DEFENDER_WEIGHT : 1) *
      (isBodyCheckDriving(rider) ? BODY_CHECK_WEIGHT : 1)
    );
  }

  function sideOf(rider, x, z) {
    const forward = forwardVector(rider);
    return Math.sign(-forward.z * x + forward.x * z) || 1;
  }

  // Shoulder to shoulder at the same pace: both lean in, the carrier is slowed and led off the line
  function pressSideBySide(a, b, contact, dt) {
    if (contact.alignment < PRESS_MIN_ALIGNMENT || contact.flankA < 0.5 || contact.flankB < 0.5) return;

    a.pressLean = sideOf(a, contact.nx, contact.nz);
    b.pressLean = sideOf(b, -contact.nx, -contact.nz);
    a.pressTime = PRESS_HOLD_SECONDS;
    b.pressTime = PRESS_HOLD_SECONDS;

    const holder = kokpar.holder;
    if (holder !== a && holder !== b) return;
    const drag = Math.exp(-PRESS_HOLDER_DRAG * dt);
    holder.vx *= drag;
    holder.vz *= drag;
  }

  // How hard a collision without a dash was; a hit on the flank hurts, nose to nose both just stop
  function resolveCollisionImpact(a, b, contact) {
    if (contact.approachSpeed < IMPACT_MIN_SPEED) return;
    if (isBodyCheckDriving(a) || isBodyCheckDriving(b)) return; // the dash has its own impact

    const power = clamp((contact.approachSpeed - IMPACT_MIN_SPEED) / IMPACT_SPEED_RANGE, 0, 1);
    const hurtA = shake(a, b, power * (0.3 + contact.flankA * 0.7), -contact.nx, -contact.nz);
    const hurtB = shake(b, a, power * (0.3 + contact.flankB * 0.7), contact.nx, contact.nz);
    if ((hurtA || hurtB) && (a.human || b.human || kokpar.holder === a || kokpar.holder === b)) {
      feedback.impact(power > 0.6);
    }
  }

  function shake(rider, other, hit, pushX, pushZ) {
    if (rider.bumpCooldown > 0) return false;

    const strength = clamp(hit * pushWeight(other, rider) / pushWeight(rider, other), 0, 1);
    rider.bumpCooldown = IMPACT_COOLDOWN;
    setImpactReaction(rider, sideOf(rider, pushX, pushZ) * (0.3 + strength * 0.7));
    if (strength > STAGGER_MIN_STRENGTH) applyStagger(rider, 0.12 + strength * 0.3);
    return true;
  }

  function resolveRiderCollisions(dt = 1 / 60) {
    for (let i = 0; i < riders.length; i += 1) {
      for (let j = i + 1; j < riders.length; j += 1) {
        const a = riders[i];
        const b = riders[j];
        const contact = findHorseContact(a, b);
        if (!contact) continue;

        const relativeSpeed = Math.hypot(a.vx - b.vx, a.vz - b.vz);
        pushHorsesApart(a, b, contact, pushWeight(a, b), pushWeight(b, a));
        if (a.team !== b.team) {
          pressSideBySide(a, b, contact, dt);
          resolveCollisionImpact(a, b, contact);
        }

        if (a.team !== b.team) {
          if (isBodyCheckDriving(a)) resolveBodyCheckImpact(a, b, relativeSpeed, { x: contact.nx, z: contact.nz });
          else if (isBodyCheckDriving(b)) resolveBodyCheckImpact(b, a, relativeSpeed, { x: -contact.nx, z: -contact.nz });
        }

        if (kokpar.holder && a.team !== b.team && a !== kokpar.holder && b !== kokpar.holder) {
          if (a.team === kokpar.holder.team) {
            resolveGuardBlock(a, b, relativeSpeed);
          } else if (b.team === kokpar.holder.team) {
            resolveGuardBlock(b, a, relativeSpeed);
          }
        }
      }
    }

    keepNonDuelRidersOutsideCenter();
    riders.forEach(keepRiderOutsideKazanGoals);
  }

  return {
    bodyCheckPose,
    isBodyCheckActive,
    isBodyCheckDriving,
    resolveRiderCollisions,
    attemptSteal,
    startBodyCheck,
    updateRiderContactState
  };
}
