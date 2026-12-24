// The kamshy, a short braided whip. The rider holds it in the right hand, urges the horse with it, and
// takes it between the teeth while carrying the serke or reaching for it with that hand, as kokpar players do.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clamp } from "./mathUtils.js";

// The model faces +z, so its left is the rider's right
export const WHIP_ARM = "L";
const WHIP_SIDE = 1; // the leanSide of that arm

// Larger than life, or it would be lost from the TV camera
const HANDLE_LENGTH = 0.46;
const LASH_LENGTH = 0.32; // each of the two joints
const HAND_GRIP = {
  at: new THREE.Vector3(0.1, -0.02, 0.5), // the fist, relative to the forearm joint
  turn: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.62, 0.62, 0.36).normalize()),
  slide: 0.1 // how far up from its lower end the handle is held
};
// During a stroke the wrist straightens and the handle continues the forearm
const STROKE_TURN = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), HAND_GRIP.at.clone().normalize());
const TEETH_GRIP = {
  at: new THREE.Vector3(0, 0.035, 0.15), // the mouth, relative to the head joint
  turn: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.68, 0.62, -0.38).normalize()),
  slide: HANDLE_LENGTH * 0.86 // bitten by the end with the lash, the handle hangs down
};

const SWAP_SECONDS = 0.14;
const TEETH_SECONDS = 0.5; // the least time it stays there, so that it does not flicker
const STRIKE_SECONDS = 0.62;
const STRIKE_PAUSE = 1.1;
const FAST = 0.8; // riders that do not sprint urge the horse on at this share of top speed

// Where the fist goes during a stroke, relative to the chest joint: up, down on the croup, back to the reins
const RAISED = new THREE.Vector3(-0.78, 0.5, 0.02);
const STRUCK = new THREE.Vector3(-0.52, -0.28, -0.62);

const GRAVITY = 15;
const AIR_DRAG = 3.4;

function painted(geometry, color) {
  const count = geometry.attributes.position.count;
  const { r, g, b } = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colors.set([r, g, b], i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

let shared = null;

function whipParts() {
  if (shared) return shared;
  const ring = (y, radius, height, color) => painted(new THREE.CylinderGeometry(radius, radius, height, 8).translate(0, y, 0), color);
  const lash = (top, bottom, color) => painted(new THREE.CylinderGeometry(top, bottom, LASH_LENGTH, 6).translate(0, -LASH_LENGTH / 2, 0), color);
  shared = {
    handle: mergeGeometries([
      painted(new THREE.CylinderGeometry(0.023, 0.028, HANDLE_LENGTH, 8).translate(0, HANDLE_LENGTH / 2, 0), "#8f3f1c"),
      ring(0.014, 0.036, 0.036, "#d9d2c0"),
      ring(HANDLE_LENGTH * 0.55, 0.03, 0.024, "#d9d2c0"),
      ring(HANDLE_LENGTH - 0.02, 0.031, 0.056, "#d9d2c0")
    ]),
    upper: lash(0.022, 0.018, "#24140c"),
    lower: mergeGeometries([
      lash(0.018, 0.012, "#24140c"),
      painted(new THREE.CylinderGeometry(0.012, 0.03, 0.09, 6).translate(0, -LASH_LENGTH, 0), "#24140c")
    ]),
    material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
  };
  return shared;
}

/** Gives the whip to one dressed rider. The rig is the one found by findRiderRig. */
export function addWhip(rig) {
  const { handle, upper, lower, material } = whipParts();
  const root = new THREE.Group();
  root.name = "kamshy";
  const stick = new THREE.Mesh(handle, material);
  stick.castShadow = true;
  const joints = [new THREE.Mesh(upper, material), new THREE.Mesh(lower, material)];
  root.add(stick, ...joints);

  const whip = {
    root,
    joints,
    inTeeth: false,
    teethTime: 0,
    size: 1,
    strike: 0, // seconds left of the current stroke
    pause: 0.4,
    target: new THREE.Vector3(),
    points: null, // the ends of the two joints and their speeds, in the world
    speeds: [new THREE.Vector3(), new THREE.Vector3()]
  };
  attach(whip, rig);
  rig.whip = whip;
}

function attach(whip, rig) {
  const grip = whip.inTeeth ? TEETH_GRIP : HAND_GRIP;
  (whip.inTeeth ? rig.head : rig[`fore${WHIP_ARM}`]).add(whip.root);
  placeHandle(whip, grip, 0);
}

function placeHandle({ root }, grip, stroke) {
  root.quaternion.copy(grip.turn).slerp(STROKE_TURN, stroke);
  root.position.set(0, -grip.slide, 0).applyQuaternion(root.quaternion).add(grip.at);
}

/**
 * Decides what the whip does this frame; call it before the rider is posed.
 * `onStrike` is called at the moment the lash comes down.
 * Returns how the whip arm should move, or null when it stays on the reins.
 */
export function stepWhip(rig, { carrying, side, reach, sprinting, speedRatio, human, dt, onStrike }) {
  const { whip } = rig;
  if (!whip) return null;

  const handBusy = carrying || (side === WHIP_SIDE && reach > 0.06);
  whip.teethTime = handBusy ? TEETH_SECONDS : Math.max(0, whip.teethTime - dt);
  const wantsTeeth = whip.teethTime > 0;
  if (wantsTeeth !== whip.inTeeth) {
    whip.size -= dt / SWAP_SECONDS;
    if (whip.size <= 0.05) {
      whip.inTeeth = wantsTeeth;
      whip.points = null;
      attach(whip, rig);
    }
  } else {
    whip.size += dt / SWAP_SECONDS;
  }
  whip.size = clamp(whip.size, 0.05, 1);
  whip.root.scale.setScalar(whip.size);

  if (wantsTeeth || whip.inTeeth) {
    if (whip.strike > 0 && !whip.inTeeth) placeHandle(whip, HAND_GRIP, 0);
    whip.strike = 0;
    return null;
  }

  if (whip.strike > 0) {
    const before = whip.strike;
    whip.strike = Math.max(0, whip.strike - dt);
    const hitAt = STRIKE_SECONDS * 0.6;
    if (before > hitAt && whip.strike <= hitAt) onStrike?.();
  } else {
    whip.pause -= dt;
    const urging = sprinting || (!human && speedRatio > FAST);
    if (urging && whip.pause <= 0) {
      whip.strike = STRIKE_SECONDS;
      // The others do it now and then, and not all together
      whip.pause = sprinting ? STRIKE_PAUSE : 2.5 + Math.random() * 4;
    } else if (!urging) {
      whip.pause = Math.max(whip.pause, human ? 0.05 : 0.3 + Math.random());
    }
  }
  if (whip.strike <= 0) {
    placeHandle(whip, HAND_GRIP, 0);
    return null;
  }

  const { smoothstep } = THREE.MathUtils;
  const progress = 1 - whip.strike / STRIKE_SECONDS;
  whip.target.lerpVectors(RAISED, STRUCK, smoothstep(progress, 0.36, 0.58));
  const amount = smoothstep(progress, 0, 0.3) * (1 - smoothstep(progress, 0.68, 1));
  placeHandle(whip, HAND_GRIP, amount * 0.75);
  return { arm: WHIP_ARM, target: whip.target, amount };
}

const anchor = new THREE.Vector3();
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const before = new THREE.Vector3();
const worldScale = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

/** Lets the lash hang and trail behind the handle; call it after the rider is posed. */
export function swingLash(rig, dt) {
  const { whip } = rig;
  if (!whip) return;
  const { root, joints, speeds } = whip;
  root.updateWorldMatrix(true, false);
  const length = LASH_LENGTH * root.getWorldScale(worldScale).x;
  anchor.set(0, HANDLE_LENGTH, 0).applyMatrix4(root.matrixWorld);

  // Started, or carried off to another place at the start of a round
  if (!whip.points || whip.points[0].distanceTo(anchor) > length * 8) {
    whip.points = [1, 2].map((n) => anchor.clone().addScaledVector(DOWN, length * n));
    speeds.forEach((speed) => speed.set(0, 0, 0));
  }

  const step = Math.min(dt, 1 / 30);
  let previous = anchor;
  whip.points.forEach((point, i) => {
    if (step > 0) {
      before.copy(point);
      speeds[i].y -= GRAVITY * step;
      speeds[i].multiplyScalar(Math.exp(-AIR_DRAG * step));
      point.addScaledVector(speeds[i], step);
    }
    point.sub(previous).setLength(length).add(previous);
    if (step > 0) speeds[i].copy(point).sub(before).divideScalar(step);
    from.copy(previous);
    to.copy(point);
    root.worldToLocal(from);
    root.worldToLocal(to);
    joints[i].position.copy(from);
    joints[i].quaternion.setFromUnitVectors(DOWN, to.sub(from).normalize());
    previous = point;
  });
}
