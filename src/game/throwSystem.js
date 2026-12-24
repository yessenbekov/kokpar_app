import { clamp, distance2D, rotate2D, angleDelta } from "./mathUtils.js";
import { GOAL_RADIUS } from "./constants.js";

export const THROW_GRAVITY = 14;
export const THROW_PREVIEW_STEPS = 40;
export const THROW_READY_EXTRA_RADIUS = 8.5;
export const LOOSE_SERKE_HEIGHT = 0.72;

const PREVIEW_STEP_SECONDS = 0.05;
const FLIGHT_SUBSTEPS = 3;
const PREVIEW_READY_COLOR = "#12b535";
const PREVIEW_AIM_COLOR = "#ffffff";
const AIR_DRAG = -Math.log(0.988) * 60;

// The charge sets how far the serke flies: it sweeps out to the full range and back until released
const CHARGE_SECONDS = 1.15;
const CHARGE_START = 0.12;
const RANGE_MIN = 2.5;
const RANGE_MAX = 15;
const RANGE_PER_SPEED = 0.5;
// The throw turns towards the goal by itself, but not behind the rider's back
const AIM_ASSIST_ANGLE = Math.PI * 0.42;
const AIM_ASSIST_EXTRA_RANGE = 8;

// Kazan: only a serke dropping in over the rim counts, the wall and the rim bounce it off
const KAZAN_RIM_HEIGHT = 2.15;
const KAZAN_MOUTH_RADIUS = GOAL_RADIUS * 0.62;
const KAZAN_WALL_RADIUS = GOAL_RADIUS * 0.8;
const KAZAN_BOUNCE = 0.4;
const KAZAN_RIM_HOP = 3.4;
const CIRCLE_LANDING_HEIGHT = 1;

const AI_ACCURACY_SCALE = 1.3; // accuracy at which the AI would never miss
const AI_ERROR = 2.95; // in goal radii, at zero accuracy from a usual distance
const AI_PRESSURE_RADIUS = 6;
const AI_PRESSURE_ERROR = 1.35;

/** One step of free flight, shared by the real serke and by the preview. */
export function stepFlight(state, dt) {
  const step = dt / FLIGHT_SUBSTEPS;
  const drag = Math.exp(-AIR_DRAG * step);
  for (let i = 0; i < FLIGHT_SUBSTEPS; i += 1) {
    state.x += state.vx * step;
    state.y += state.vy * step - THROW_GRAVITY * step * step * 0.5;
    state.z += state.vz * step;
    state.vy -= THROW_GRAVITY * step;
    state.vx *= drag;
    state.vz *= drag;
  }
}

/** Whether a serke at this point has gone into the goal. */
export function isInGoal(state, target, goalType) {
  const distance = Math.hypot(state.x - target.x, state.z - target.z);
  if (goalType !== "kazan") return distance <= GOAL_RADIUS && state.y <= CIRCLE_LANDING_HEIGHT;
  return distance <= KAZAN_MOUTH_RADIUS && state.vy < 0 && state.y <= KAZAN_RIM_HEIGHT;
}

/** Bounces the serke off the kazan's rim and wall. Returns true if it touched. */
export function bounceOffKazan(state, kazan, canGoIn = false) {
  const dx = state.x - kazan.x;
  const dz = state.z - kazan.z;
  const distance = Math.hypot(dx, dz) || 0.001;
  if (distance >= KAZAN_WALL_RADIUS || state.y > KAZAN_RIM_HEIGHT) return false;

  const nx = dx / distance;
  const nz = dz / distance;
  const outwardSpeed = state.vx * nx + state.vz * nz;
  const onRim = state.vy < 0 && state.y > KAZAN_RIM_HEIGHT - 0.6;

  if (onRim) {
    // Tips over to whichever side of the rim it hit; the wrong kazan always throws it out
    const inside = canGoIn && distance < (KAZAN_MOUTH_RADIUS + KAZAN_WALL_RADIUS) / 2;
    state.y = KAZAN_RIM_HEIGHT + 0.01;
    state.vy = KAZAN_RIM_HOP;
    state.vx = state.vx * 0.25 + nx * (inside ? -2.4 : 3);
    state.vz = state.vz * 0.25 + nz * (inside ? -2.4 : 3);
    return true;
  }

  state.x = kazan.x + nx * KAZAN_WALL_RADIUS;
  state.z = kazan.z + nz * KAZAN_WALL_RADIUS;
  if (outwardSpeed < 0) {
    state.vx -= nx * outwardSpeed * (1 + KAZAN_BOUNCE);
    state.vz -= nz * outwardSpeed * (1 + KAZAN_BOUNCE);
  }
  return true;
}

export function createThrowSystem({
  kokpar,
  match,
  player,
  riders = [],
  scoringGoalFor,
  goalType,
  targetName,
  throwPreviewLine,
  throwPreviewGeometry,
  throwPreviewPositions,
  throwLandingMarker,
  clearContest,
  showMessage,
  feedback,
  requestThrow = null // a guest asks the host to throw
}) {
  const goalRadius = goalType === "kazan" ? KAZAN_MOUTH_RADIUS : GOAL_RADIUS;

  function forwardVector(rider) {
    return { x: Math.cos(rider.rotation), z: Math.sin(rider.rotation) };
  }

  function isThrownSerkeScoring() {
    return isInGoal(kokpar, scoringGoalFor(kokpar.flightTeam), goalType);
  }

  function resetThrowCharge() {
    kokpar.throwCharging = false;
    kokpar.throwCharge = 0;
    kokpar.throwOnTarget = false;
  }

  function startThrowCharge(rider) {
    if (match.phase !== "live" || match.over) return false;
    if (kokpar.holder !== rider || rider.throwCooldown > 0 || kokpar.contest.active) return false;

    kokpar.throwCharging = true;
    kokpar.throwCharge = CHARGE_START;
    kokpar.throwChargeRising = true;
    return true;
  }

  function updateThrowCharge(dt) {
    if (!kokpar.throwCharging) return;

    if (match.phase !== "live" || match.over || kokpar.holder !== player || kokpar.contest.active) {
      resetThrowCharge();
      return;
    }

    // Holding on for too long brings the landing point back, so a missed moment comes round again
    kokpar.throwCharge += (kokpar.throwChargeRising ? dt : -dt) / CHARGE_SECONDS;
    if (kokpar.throwCharge >= 1) kokpar.throwChargeRising = false;
    if (kokpar.throwCharge <= CHARGE_START) kokpar.throwChargeRising = true;
    kokpar.throwCharge = clamp(kokpar.throwCharge, CHARGE_START, 1);
    kokpar.throwOnTarget = predictThrowPath(player, kokpar.throwCharge).scores;
  }

  function releaseThrowCharge(rider) {
    if (!kokpar.throwCharging || kokpar.holder !== rider) return false;

    const power = kokpar.throwCharge;
    resetThrowCharge();
    return requestThrow ? requestThrow(rider, power) : attemptThrow(rider, true, power);
  }

  function maxRange(rider) {
    return RANGE_MAX + Math.hypot(rider.vx, rider.vz) * RANGE_PER_SPEED;
  }

  /** Velocity that brings the serke from the rider's hand down to the given distance. */
  function launch(direction, range) {
    const landingHeight = goalType === "kazan" ? KAZAN_RIM_HEIGHT : LOOSE_SERKE_HEIGHT;
    // The kazan needs a high arc that drops in from above, the circle a flatter swing
    const flightSeconds = goalType === "kazan" ? 0.95 + range * 0.022 : 0.62 + range * 0.03;
    const speed = (range * AIR_DRAG) / (1 - Math.exp(-AIR_DRAG * flightSeconds));

    return {
      x: kokpar.x,
      y: kokpar.y,
      z: kokpar.z,
      vx: direction.x * speed,
      vy: (landingHeight - kokpar.y) / flightSeconds + THROW_GRAVITY * flightSeconds * 0.5,
      vz: direction.z * speed
    };
  }

  function aimDirection(rider) {
    const forward = forwardVector(rider);
    const target = scoringGoalFor(rider.team);
    const distance = distance2D(kokpar, target);
    if (distance > maxRange(rider) + AIM_ASSIST_EXTRA_RANGE) return forward;

    const turn = angleDelta(Math.atan2(target.z - kokpar.z, target.x - kokpar.x), rider.rotation);
    // Facing away from the goal the throw goes where the horse is heading
    if (Math.abs(turn) > Math.PI * 0.75) return forward;
    return rotate2D(forward, clamp(turn, -AIM_ASSIST_ANGLE, AIM_ASSIST_ANGLE));
  }

  function isFacingGoal(rider) {
    const target = scoringGoalFor(rider.team);
    return Math.abs(angleDelta(Math.atan2(target.z - rider.z, target.x - rider.x), rider.rotation)) <= AIM_ASSIST_ANGLE;
  }

  function calculateThrowPlan(rider, chargePower) {
    return launch(aimDirection(rider), RANGE_MIN + (maxRange(rider) - RANGE_MIN) * clamp(chargePower, 0, 1));
  }

  // AI riders aim at the middle and miss by an amount set by their accuracy, distance and pressure
  function calculateAIThrowPlan(rider, accuracy) {
    const target = scoringGoalFor(rider.team);
    const distance = distance2D(kokpar, target);
    const pressed = riders.some((other) => other.team !== rider.team && distance2D(other, rider) < AI_PRESSURE_RADIUS);
    const error = (1 - clamp(accuracy / AI_ACCURACY_SCALE, 0, 1)) * AI_ERROR * goalRadius * (0.5 + distance / 24) * (pressed ? AI_PRESSURE_ERROR : 1);
    const spread = () => (Math.random() + Math.random() - 1) * error * 2;
    const range = clamp(distance + spread(), RANGE_MIN, maxRange(rider));
    return launch(rotate2D(aimDirection(rider), Math.atan2(spread() * 0.6, distance)), range);
  }

  function attemptThrow(rider, active = false, power = 0.78) {
    if (match.phase !== "live" || match.over) return false;
    if (kokpar.holder !== rider || rider.throwCooldown > 0) return false;
    if (kokpar.contest.active) return false;

    if (!active && !isFacingGoal(rider)) return false;

    // For AI riders the power stands for accuracy
    const throwPlan = active ? calculateThrowPlan(rider, power) : calculateAIThrowPlan(rider, power);

    kokpar.holder = null;
    kokpar.flightTeam = rider.team;
    kokpar.flightScorer = rider;
    kokpar.flightTime = 0;
    kokpar.lastThrowHuman = rider.human;
    resetThrowCharge();
    kokpar.x = throwPlan.x;
    kokpar.y = throwPlan.y;
    kokpar.z = throwPlan.z;
    kokpar.vx = throwPlan.vx;
    kokpar.vy = throwPlan.vy;
    kokpar.vz = throwPlan.vz;
    kokpar.looseCooldown = 0.52;
    rider.throwPose = Math.max(rider.throwPose ?? 0, 1.25);
    rider.pullPose = Math.max(rider.pullPose ?? 0, 0.36);
    rider.throwCooldown = 0.8;
    rider.grabCooldown = Math.max(rider.grabCooldown, 0.35);
    clearContest();
    feedback.throw();

    if (rider.human) {
      showMessage("Бросок!", "", 0.7);
    }

    return true;
  }

  function predictThrowPath(rider, chargePower) {
    const state = calculateThrowPlan(rider, chargePower);
    const target = scoringGoalFor(rider.team);
    const points = [{ x: state.x, y: state.y, z: state.z }];
    let scores = false;

    while (points.length <= THROW_PREVIEW_STEPS) {
      stepFlight(state, PREVIEW_STEP_SECONDS);
      points.push({ x: state.x, y: Math.max(state.y, LOOSE_SERKE_HEIGHT), z: state.z });
      scores = isInGoal(state, target, goalType);
      if (scores || state.y <= LOOSE_SERKE_HEIGHT) break;
      if (goalType === "kazan" && bounceOffKazan(state, target)) break;
    }

    return { points, scores };
  }

  function updateThrowPreview(time) {
    if (!kokpar.throwCharging || kokpar.holder !== player) {
      throwPreviewLine.visible = false;
      throwLandingMarker.visible = false;
      return;
    }

    const preview = predictThrowPath(player, kokpar.throwCharge);
    const points = preview.points;
    if (points.length < 2) {
      throwPreviewLine.visible = false;
      throwLandingMarker.visible = false;
      return;
    }

    points.forEach((point, index) => {
      const offset = index * 3;
      throwPreviewPositions[offset] = point.x;
      throwPreviewPositions[offset + 1] = point.y + 0.06;
      throwPreviewPositions[offset + 2] = point.z;
    });

    throwPreviewGeometry.setDrawRange(0, points.length);
    throwPreviewGeometry.attributes.position.needsUpdate = true;
    throwPreviewLine.material.color.set(preview.scores ? PREVIEW_READY_COLOR : PREVIEW_AIM_COLOR);
    throwPreviewLine.material.opacity = preview.scores ? 1 : 0.8;
    throwPreviewLine.visible = true;

    const landing = points[points.length - 1];
    throwLandingMarker.position.set(landing.x, goalType === "kazan" && preview.scores ? KAZAN_RIM_HEIGHT + 0.15 : 0.3, landing.z);
    throwLandingMarker.material.color.set(preview.scores ? PREVIEW_READY_COLOR : PREVIEW_AIM_COLOR);
    throwLandingMarker.material.opacity = preview.scores ? 1 : 0.8;
    throwLandingMarker.scale.setScalar((preview.scores ? 1.2 : 0.95) + Math.sin(time * 9) * 0.04);
    throwLandingMarker.visible = true;
  }

  return {
    isThrownSerkeScoring,
    resetThrowCharge,
    startThrowCharge,
    updateThrowCharge,
    releaseThrowCharge,
    calculateThrowPlan,
    attemptThrow,
    predictThrowPath,
    updateThrowPreview
  };
}
