// The rider models are single static meshes. Gives them a small skeleton, so the rider can lean out of
// the saddle and reach for the serke while the horse stays upright.
import * as THREE from "three";
import { clamp } from "./mathUtils.js";

// Joints in model units: x across the horse, y up, z forward
const JOINTS = {
  hips: { at: [0, -0.3, -0.1], parent: null },
  spine: { at: [0, -0.14, -0.27], parent: "hips" },
  chest: { at: [0, 0.18, -0.27], parent: "spine" },
  head: { at: [0, 0.64, -0.2], parent: "chest" },
  armL: { at: [-0.16, 0.5, -0.26], parent: "chest" },
  foreL: { at: [-0.3, 0.24, -0.14], parent: "armL" },
  armR: { at: [0.16, 0.5, -0.26], parent: "chest" },
  foreR: { at: [0.3, 0.24, -0.14], parent: "armR" },
  thighL: { at: [-0.15, -0.27, -0.2], parent: "hips" },
  shinL: { at: [-0.48, -0.47, 0.18], parent: "thighL" },
  thighR: { at: [0.15, -0.27, -0.2], parent: "hips" },
  shinR: { at: [0.48, -0.47, 0.18], parent: "thighR" }
};
const JOINT_NAMES = Object.keys(JOINTS);
const HAND = [0.2, 0.22, 0.36]; // mirrored for the left hand
const BONE_PREFIX = "rider_rig_";

// How far each part turns at a full reach, radians
const LEAN = { hips: 0.6, spine: 0.62, chest: 0.6, head: -0.55 };
const SWING = { spine: 0.24, chest: 0.26, twist: -0.32 };
const LEG_CLAMP = { thigh: 0.52, shin: 0.32 };
const HIPS_OUT = 0.27;
const HIPS_DOWN = 0.34;
const ARM_STRETCH = 0.2;

function boneWeights(x, y, z) {
  const { smoothstep } = THREE.MathUtils;
  const side = x < 0 ? "L" : "R";
  const spine = smoothstep(y, -0.22, -0.02);
  const chest = smoothstep(y, 0.06, 0.32);
  const head = smoothstep(y, 0.6, 0.7);
  // Sleeves stand clear of the torso; the hands reach forward to the reins
  const arm = y > 0.62 || y < 0.04
    ? 0
    : Math.max(smoothstep(Math.abs(x), 0.12, 0.19), smoothstep(z, -0.02, 0.08) * smoothstep(Math.abs(x), 0.02, 0.06));
  const fore = smoothstep(z, -0.2, -0.04) * (1 - smoothstep(y, 0.3, 0.42));
  const leg = (1 - smoothstep(y, -0.3, -0.14)) * smoothstep(Math.abs(x), 0.1, 0.28);
  const shin = 1 - smoothstep(y, -0.6, -0.42);
  const body = 1 - arm;
  const hips = body * (1 - head) * (1 - chest) * (1 - spine);

  return [
    [`fore${side}`, arm * fore],
    [`arm${side}`, arm * (1 - fore)],
    ["head", body * head],
    ["chest", body * (1 - head) * chest],
    ["spine", body * (1 - head) * (1 - chest) * spine],
    [`thigh${side}`, hips * leg * (1 - shin)],
    [`shin${side}`, hips * leg * shin],
    ["hips", hips * (1 - leg)]
  ].sort((a, b) => b[1] - a[1]).slice(0, 4);
}

/** Replaces a static rider mesh, whose vertices are already in model space, with a skinned one. */
export function rigRiderMesh(mesh) {
  const position = mesh.geometry.attributes.position;
  const indices = new Uint16Array(position.count * 4);
  const weights = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i += 1) {
    const influences = boneWeights(position.getX(i), position.getY(i), position.getZ(i));
    const total = influences.reduce((sum, [, weight]) => sum + weight, 0) || 1;
    influences.forEach(([name, weight], slot) => {
      indices[i * 4 + slot] = JOINT_NAMES.indexOf(name);
      weights[i * 4 + slot] = weight / total;
    });
  }
  mesh.geometry.setAttribute("skinIndex", new THREE.BufferAttribute(indices, 4));
  mesh.geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));

  const bones = {};
  JOINT_NAMES.forEach((name) => {
    const { at, parent } = JOINTS[name];
    const bone = new THREE.Bone();
    bone.name = BONE_PREFIX + name;
    bone.position.fromArray(at);
    if (parent) {
      bone.position.sub(new THREE.Vector3().fromArray(JOINTS[parent].at));
      bones[parent].add(bone);
    }
    bones[name] = bone;
  });

  const skinned = new THREE.SkinnedMesh(mesh.geometry, mesh.material);
  skinned.name = mesh.name || "rider";
  skinned.castShadow = true;
  skinned.receiveShadow = true;
  skinned.frustumCulled = false; // the bounds do not follow the pose
  skinned.add(bones.hips);
  skinned.updateMatrixWorld(true);
  skinned.bind(new THREE.Skeleton(JOINT_NAMES.map((name) => bones[name])));
  mesh.parent.add(skinned);
  mesh.removeFromParent();
}

/** Finds the skeleton in a cloned rider, or returns null for models without one. */
export function findRiderRig(root) {
  const rig = {};
  root.traverse((node) => {
    if (node.isBone && node.name.startsWith(BONE_PREFIX)) rig[node.name.slice(BONE_PREFIX.length)] = node;
  });
  return rig.hips ? rig : null;
}

const target = new THREE.Vector3();
const chestTarget = new THREE.Vector3();
const direction = new THREE.Vector3();
const upperRest = new THREE.Vector3();
const foreRest = new THREE.Vector3();
const turn = new THREE.Quaternion();
const IDENTITY = new THREE.Quaternion();

// aimAt is relative to the chest joint
function aimArm(rig, suffix, aimAt, amount) {
  const arm = rig[`arm${suffix}`];
  const fore = rig[`fore${suffix}`];
  const sign = suffix === "L" ? -1 : 1;
  arm.quaternion.identity();
  fore.quaternion.identity();
  arm.scale.setScalar(1 + ARM_STRETCH * amount);
  if (amount <= 0) return;

  direction.copy(aimAt).sub(arm.position).normalize();
  upperRest.copy(fore.position).normalize();
  foreRest.set(HAND[0] * sign, HAND[1], HAND[2]).sub(target.fromArray(JOINTS[`fore${suffix}`].at)).normalize();
  arm.quaternion.copy(IDENTITY).slerp(turn.setFromUnitVectors(upperRest, direction), amount);
  fore.quaternion.copy(IDENTITY).slerp(turn.setFromUnitVectors(foreRest, upperRest), amount);
}

/**
 * side: 1 leans to the rider's right, -1 to the left. lean: 0 sitting, 1 hanging down to the ground.
 * swing: -1 drawn back before a throw, 1 thrown forward after it.
 * reach: how much the hand on that side follows targetWorld.
 * whipArm: { arm, target, amount } of the hand with the whip, or null.
 * legClamp: how much the leg on that side is wrapped over the serke, pressing it to the horse.
 */
export function poseRiderRig(rig, { side, lean, reach, swing = 0, legClamp = 0, targetWorld, whipArm = null }) {
  const amount = clamp(lean, 0, 1);
  const turnSide = side * amount;
  const hips = JOINTS.hips.at;

  rig.hips.position.set(hips[0] - turnSide * HIPS_OUT, hips[1] - amount * HIPS_DOWN, hips[2]);
  rig.hips.rotation.z = turnSide * LEAN.hips;
  rig.spine.rotation.set(amount * 0.12 + swing * SWING.spine, -side * swing * SWING.twist, turnSide * LEAN.spine);
  rig.chest.rotation.set(amount * 0.12 + swing * SWING.chest, -side * swing * SWING.twist, turnSide * LEAN.chest);
  rig.head.rotation.z = turnSide * LEAN.head;
  rig.hips.updateWorldMatrix(true, true);

  // The model faces +z, so its left is the rider's right
  const near = side > 0 ? "L" : "R";
  const far = near === "L" ? "R" : "L";
  const reachAmount = clamp(reach, 0, 1);
  const reachAt = rig.chest.worldToLocal(chestTarget.copy(targetWorld));
  const aim = (suffix, reaching) => {
    if (reaching <= 0 && whipArm?.arm === suffix) aimArm(rig, suffix, whipArm.target, whipArm.amount);
    else aimArm(rig, suffix, reachAt, reaching);
  };
  aim(near, reachAmount);
  aim(far, 0);

  ["L", "R"].forEach((suffix) => {
    const grip = suffix === near ? side * legClamp : 0;
    rig[`thigh${suffix}`].rotation.z = -grip * LEG_CLAMP.thigh;
    rig[`shin${suffix}`].rotation.z = grip * LEG_CLAMP.shin;
  });
}
