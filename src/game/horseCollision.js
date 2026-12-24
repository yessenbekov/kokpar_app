import { clamp, forwardVector } from "./mathUtils.js";

// A horse is long and narrow: a segment along its back with a radius around it
const SPINE_HALF_LENGTH = 1.65;
const BODY_RADIUS = 0.98;
const SEPARATION_RATE = 0.45; // share of the overlap removed per step, softly so that pressed horses do not jitter
const BOUNCE = 0.08;
const TURN_BY_OVERLAP = 0.05;
const TURN_BY_IMPACT = 0.012;
const MAX_TURN = 0.05;

function closestOnSpine(rider, forward, point) {
  const along = clamp(
    (point.x - rider.x) * forward.x + (point.z - rider.z) * forward.z,
    -SPINE_HALF_LENGTH,
    SPINE_HALF_LENGTH
  );
  return { x: rider.x + forward.x * along, z: rider.z + forward.z * along };
}

function spineEnds(rider, forward) {
  return [-SPINE_HALF_LENGTH, SPINE_HALF_LENGTH].map((along) => ({
    x: rider.x + forward.x * along,
    z: rider.z + forward.z * along
  }));
}

/**
 * Where two horses touch, or null. The normal points from a to b, the points lie on each spine.
 */
export function findHorseContact(a, b) {
  const reach = (SPINE_HALF_LENGTH + BODY_RADIUS) * 2;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (dx * dx + dz * dz >= reach * reach) return null;

  const forwardA = forwardVector(a);
  const forwardB = forwardVector(b);
  const pairs = [
    ...spineEnds(a, forwardA).map((point) => [point, closestOnSpine(b, forwardB, point)]),
    ...spineEnds(b, forwardB).map((point) => [closestOnSpine(a, forwardA, point), point])
  ].map(([onA, onB]) => ({ onA, onB, distance: Math.hypot(onB.x - onA.x, onB.z - onA.z) }));
  const distance = Math.min(...pairs.map((pair) => pair.distance));
  if (distance >= BODY_RADIUS * 2) return null;

  // Horses side by side touch along the whole flank: blend the points instead of jumping between them
  const onA = { x: 0, z: 0 };
  const onB = { x: 0, z: 0 };
  let total = 0;
  pairs.forEach((pair) => {
    const weight = Math.exp((distance - pair.distance) * 6);
    onA.x += pair.onA.x * weight;
    onA.z += pair.onA.z * weight;
    onB.x += pair.onB.x * weight;
    onB.z += pair.onB.z * weight;
    total += weight;
  });
  [onA, onB].forEach((point) => {
    point.x /= total;
    point.z /= total;
  });

  let nx = onB.x - onA.x;
  let nz = onB.z - onA.z;
  // Spines that cross give no usable direction, the centres do
  if (nx * dx + nz * dz <= 0 || Math.hypot(nx, nz) < 0.05) {
    nx = dx;
    nz = dz;
  }
  const length = Math.hypot(nx, nz);
  nx = length > 0.001 ? nx / length : 1;
  nz = length > 0.001 ? nz / length : 0;

  return {
    nx,
    nz,
    onA,
    onB,
    penetration: BODY_RADIUS * 2 - distance,
    approachSpeed: Math.max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz),
    // 0 hit on the nose or the tail, 1 square on the flank
    flankA: 1 - Math.abs(forwardA.x * nx + forwardA.z * nz),
    flankB: 1 - Math.abs(forwardB.x * nx + forwardB.z * nz),
    alignment: forwardA.x * forwardB.x + forwardA.z * forwardB.z
  };
}

function turnFromPush(rider, point, pushX, pushZ, amount) {
  const lever = ((point.x - rider.x) * pushZ - (point.z - rider.z) * pushX) / SPINE_HALF_LENGTH;
  rider.rotation += clamp(lever * amount, -MAX_TURN, MAX_TURN);
}

/** Separates two touching horses and shares the momentum between them by weight. */
export function pushHorsesApart(a, b, contact, weightA, weightB) {
  const { nx, nz, penetration, approachSpeed } = contact;
  const shareA = weightB / (weightA + weightB);
  const shareB = 1 - shareA;
  const separation = penetration * SEPARATION_RATE;
  const impulse = approachSpeed * (1 + BOUNCE);

  a.x -= nx * separation * shareA;
  a.z -= nz * separation * shareA;
  b.x += nx * separation * shareB;
  b.z += nz * separation * shareB;
  a.vx -= nx * impulse * shareA;
  a.vz -= nz * impulse * shareA;
  b.vx += nx * impulse * shareB;
  b.vz += nz * impulse * shareB;

  // A push at the shoulder turns the horse aside, so it slides along instead of sticking
  const turn = penetration * TURN_BY_OVERLAP + approachSpeed * TURN_BY_IMPACT;
  turnFromPush(a, contact.onA, -nx, -nz, turn * shareA * 2);
  turnFromPush(b, contact.onB, nx, nz, turn * shareB * 2);
}
