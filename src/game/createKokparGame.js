import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { COLORS, GOAL_RADIUS, MATCH_SECONDS, TEAM, WORLD, goalFor } from "./constants.js";
import { createGameAssetPipeline, createKazanModelInstance, createRiderModelInstance, createSerkeModelInstance } from "./assets.js";
import {
  BODY_CHECK_COOLDOWN_SECONDS,
  TEAM_GUARD_RADIUS,
  createContactSystem
} from "./contactSystem.js";
import { createMatchFeedback } from "./feedback.js";
import { DEFAULT_HORSE_TYPE_ID, horseTypeById } from "./horseTypes.js";
import { applyEquipmentToStats, applyHorseProgression } from "../app/shopItems.js";
import {
  createContestIndicatorMesh,
  createGoalMesh,
  createHorseMesh,
  createKokparMesh,
  createRider,
  disposeObject3D
} from "./entities.js";
import {
  createBodyCheckImpactMarker,
  createContestRiderMarker,
  createMountedTensionGuide,
  createPlayerArrowMarker,
  createPlayerGroundMarker,
  createRiderRoleMarker,
  createSerkeHighlight,
  updateSerkeLabel
} from "./visualIndicators.js";
import { poseRiderRig } from "./riderRig.js";
import { stepWhip, swingLash } from "./riderWhip.js";
import { clamp, distance2D, normalize2D, rotate2D, angleDelta, formatTime, forwardVector } from "./mathUtils.js";
import { createArenaV2 } from "./arenaV2.js";
import { THROW_PREVIEW_STEPS, THROW_READY_EXTRA_RADIUS, bounceOffKazan, createThrowSystem, stepFlight } from "./throwSystem.js";
import { createAISystem } from "./aiSystem.js";
import { createCameraSystem } from "./cameraSystem.js";
import {
  GRAB_RADIUS,
  MAX_GRAB_SPEED,
  MOUNTED_CONTEST_MAX_SECONDS,
  STEAL_RADIUS,
  createContestSystem
} from "./contestSystem.js";
import { createRiderMovement } from "./riderMovement.js";
import { createNetMatch } from "./netMatch.js";
import { createQualityGovernor } from "./qualityGovernor.js";
import { createDustSystem } from "./dustParticles.js";
import {
  destroyAudio,
  setAudioMuted,
  setAudioPaused,
  setCrowdIntensity,
  setMasterVolume,
  startCrowd,
  updateHoofbeats,
  updateHorseVoices
} from "./gameAudio.js";
import { fetchSamples } from "./soundSamples.js";

const KOKPAR_START = { x: 0, z: -14.5 };
const CENTER_MARK = { x: 0, z: 0 };
const START_LINE_Z = WORLD.height / 2;
const START_LANE_DEPTH = 17;
const START_CAMERA_FOCUS_Z = (START_LINE_Z + START_LANE_DEPTH * 0.62 + KOKPAR_START.z) / 2;
const START_CAMERA_POSITION = { x: -34, y: 72, z: 94 };
const CENTER_DUEL_CAMERA_POSITION = { x: -24, y: 54, z: 46 };
const ROUND_COUNTDOWN_SECONDS = 3;
const GOAL_CELEBRATION_SECONDS = 2.4;
const OUT_OF_BOUNDS_MARGIN = 0.2;
const RIDER_FIELD_EXIT_BUFFER = 10;
const START_LANE_FIELD_BUFFER = 5.0;
const START_TEAM_BOUNDARY_GAP = 2.4;
const GAIT_PHASE_MIN_RATE = 1.55;
const GAIT_PHASE_SPEED_RATE = 0.62;
const PICKUP_POSE_DECAY = 2.4;
const PULL_POSE_DECAY = 2.8;
const LOOSE_SERKE_HEIGHT = 0.72;
const CARRIED_SERKE_HEIGHT = 3.5;
const MOUNTED_SLOW_MOTION = 0.6;
const RHYTHM_SECONDS = 0.5;
const PASS_RADIUS = 7;
const LEAN_RATE = 11;
const LEAN_APPROACH_DISTANCE = 6;
const CARRY_LEAN = 0.16;
// Carried serke: laid along the horse's side under the rider's leg
const CLAMP = { forward: 0.85, side: 0.96, height: 3.75, tilt: -0.95, thickness: 0.62 };
const CLAMP_RATE = 5;
const HOLD_REACH = 0.9;
const IMPACT_ROLL = 0.24;
const PRESS_ROLL = 0.1;
const CONTACT_ROLL_RATE = 14;
const { lerp } = THREE.MathUtils;
const PLAYER_ARROW_HEIGHT = 8.4;
const KAZAN_REST_HEIGHT = 1.4;
const WINDUP_BACK = 1.5;
const WINDUP_UP = 1.5;
const KAZANS = [goalFor(TEAM.blue), goalFor(TEAM.red)];
const SERKE_GRIP_HEIGHT = 0.8;
const SERKE_LIFT_HEIGHT = 0.7;
const SERKE_LIFT_RATE = 7;
const PASS_SPEED = 19;
const PASS_MIN_EXTRA_SPACE = 2;
const TEAM_LANE_THREAT_RADIUS = 17;
const TEAM_LANE_THREAT_LOOKAHEAD = 38;
const CENTER_CIRCLE_RADIUS = 8.5;
const CENTER_CIRCLE_GUARD_BUFFER = 2.2;
const CENTER_DUEL_START_DISTANCE = CENTER_CIRCLE_RADIUS + 4;
const CENTER_DUEL_RELEASE_DISTANCE = CENTER_CIRCLE_RADIUS + 1.8;
const KAZAN_BLOCK_RADIUS = GOAL_RADIUS * 0.98;
const KAZAN_COLLISION_DAMPING = 0.74;
const CENTER_DUEL_SPOTS = {
  blue: { x: -CENTER_DUEL_START_DISTANCE, z: 0 },
  red: { x: CENTER_DUEL_START_DISTANCE, z: 0 }
};
const CENTER_SUPPORT_SPOTS = [
  { x: 18, z: -13 },
  { x: -18, z: 14 },
  { x: -15.5, z: 11.5 },
  { x: 15.5, z: -10.5 },
  { x: 22, z: 8 },
  { x: -22, z: -8 },
  { x: 8, z: 16 },
  { x: -8, z: -15 }
];
const STARTING_RIDER_SPOTS = [
  [-28, START_LINE_Z + 8],
  [-20, START_LINE_Z + 13],
  [-12, START_LINE_Z + 8],
  [-4, START_LINE_Z + 13],
  [4, START_LINE_Z + 8],
  [12, START_LINE_Z + 13],
  [20, START_LINE_Z + 8],
  [28, START_LINE_Z + 13],
  [-8, START_LINE_Z + 17],
  [8, START_LINE_Z + 17]
];

const BLUE_RIDER_NAMES = ["Сен", "Арман", "Ерлан", "Данияр", "Аян"];
const RED_RIDER_NAMES = ["Бек", "Нур", "Самат", "Руслан", "Марат"];
const AI_HORSE_ROTATION = ["argymak", "zhuyrik", "auyr", "argymak", "auyr"];

/** `people` maps a rider's index to whoever rides it: { local, riderName, horseType, horseName, coatId }. */
function createInitialRiders(teamSize, people, aiSpeedScale = 1, aiAccelScale = 1, soloOnly = false) {
  const riders = [];
  const count = soloOnly ? 1 : clamp(Math.round(teamSize), 1, 5) * 2;

  for (let index = 0; index < count; index += 1) {
    const isBlue = index % 2 === 0;
    const slot = Math.floor(index / 2);
    const person = people.get(index);
    const [x, z] = STARTING_RIDER_SPOTS[index];

    riders.push(
      createRider({
        name: person?.riderName ?? (isBlue ? BLUE_RIDER_NAMES : RED_RIDER_NAMES)[slot],
        team: isBlue ? TEAM.blue : TEAM.red,
        human: Boolean(person?.local),
        person: Boolean(person),
        x,
        z,
        color: isBlue ? (person ? COLORS.blue : COLORS.blueAlt) : COLORS.red,
        horseType: person?.horseType ?? AI_HORSE_ROTATION[(slot + (isBlue ? 0 : 1)) % AI_HORSE_ROTATION.length],
        horseName: person?.horseName ?? null,
        coatId: person?.coatId ?? null,
        aiSpeedScale,
        aiAccelScale
      })
    );
  }

  return riders;
}

function isOutsideField(point, margin = 0) {
  return (
    point.x < -WORLD.width / 2 - margin ||
    point.x > WORLD.width / 2 + margin ||
    point.z < -WORLD.height / 2 - margin ||
    point.z > WORLD.height / 2 + margin
  );
}

function distanceFromCenter(point) {
  return Math.hypot(point.x - CENTER_MARK.x, point.z - CENTER_MARK.z);
}

function createDotTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.arc(16, 16, 14, 0, Math.PI * 2);
  context.fill();
  return new THREE.CanvasTexture(canvas);
}

export function createKokparGame(container, onHudChange, options = {}) {
  const DIFFICULTY_PRESETS = {
    easy:   { urgencyScale: 0.70, wanderScale: 1.85, speedScale: 0.87, accelScale: 0.84, bodyCheckDist: 4.5,  throwBase: 0.54, throwStam: 0.12, passRadius: 13,  tugEffort: 0.3,  stealPause: 1.5 },
    normal: { urgencyScale: 1.0,  wanderScale: 1.0,  speedScale: 1.0,  accelScale: 1.0,  bodyCheckDist: 6.3,  throwBase: 0.74, throwStam: 0.18, passRadius: 8.5, tugEffort: 0.45, stealPause: 0.8 },
    hard:   { urgencyScale: 1.18, wanderScale: 0.52, speedScale: 1.10, accelScale: 1.08, bodyCheckDist: 8.2,  throwBase: 0.88, throwStam: 0.22, passRadius: 6.0, tugEffort: 0.54, stealPause: 0.4 },
    imba:   { urgencyScale: 1.35, wanderScale: 0.28, speedScale: 1.20, accelScale: 1.15, bodyCheckDist: 11.5, throwBase: 0.90, throwStam: 0.26, passRadius: 3.5, tugEffort: 0.64, stealPause: 0.15 }
  };
  const difficultyKey = ["easy", "normal", "hard", "imba"].includes(options.difficulty) ? options.difficulty : "normal";
  const difficulty = DIFFICULTY_PRESETS[difficultyKey];

  const gameSettings = {
    goalType: options.goalType === "kazan" ? "kazan" : "circle",
    teamSize: clamp(Math.round(Number(options.teamSize) || 3), 1, 5),
    matchSeconds: clamp(Number(options.matchSeconds) || MATCH_SECONDS, 60, 15 * 60),
    horseType: horseTypeById(options.horseType).id,
    horseName: typeof options.horseName === "string" && options.horseName.trim() ? options.horseName.trim() : null,
    horseCoatId: typeof options.horseCoatId === "string" ? options.horseCoatId : null,
    onMatchEvent: typeof options.onMatchEvent === "function" ? options.onMatchEvent : null
  };
  const isTraining = options.modeId === "training";
  const isOnline = Boolean(options.onlineMatchId);
  const isOnlineGuest = isOnline && options.onlineIsHost === false;
  const isSpectator = options.teamSide === "spectator";
  const playerTeam = options.teamSide === "red" ? TEAM.red : TEAM.blue;
  const playerHorseType = horseTypeById(gameSettings.horseType);
  const playerEquipment = options.equipment ?? {};
  const playerEffectiveStats = applyHorseProgression(
    applyEquipmentToStats(playerHorseType.stats, playerEquipment),
    options.horseLevel ?? 1,
    options.horseBond ?? 0
  );
  const scoreRadius = gameSettings.goalType === "kazan" ? GOAL_RADIUS * 0.82 : GOAL_RADIUS;
  const isMobile = ("ontouchstart" in window) || navigator.maxTouchPoints > 0;
  const assetPipeline = createGameAssetPipeline();
  const sfxVolume = clamp((options.sfxVol ?? 78) / 100, 0, 1);
  const feedback = createMatchFeedback(options.feedbackEnabled !== false, sfxVolume, options.vibration !== false);
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(64, 1, 1, 2000);
  camera.position.set(0, 200, 60);

  const renderer = new THREE.WebGLRenderer({ antialias: !isMobile });
  // Bloom and MSAA at 2x cost about three times the plain render, so 1.5x is the ceiling
  const qualityLevels = isMobile
    ? [{ pixelRatio: 1.5 }, { pixelRatio: 1.1 }]
    : [{ pixelRatio: 1.5, composer: true, bloom: true }, { pixelRatio: 1.25, composer: true }, { pixelRatio: 1 }];
  let quality = qualityLevels[0];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const arenaPresentation = createArenaV2(scene, renderer, { venue: options.venue, preset: options.lightPreset === "midday" ? "noon" : options.lightPreset ?? "golden", isMobile });

  // Post-processing: bloom (desktop only to spare mobile battery)
  let composer = null;
  let bloomPass = null;
  if (!isMobile) {
    // Canvas antialiasing does not apply to offscreen targets, so the composer needs its own MSAA
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.4, 1.0);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  // Dust particle system
  const dustSystem = createDustSystem(scene, { maxParticles: isMobile ? 140 : 300 });

  // Audio
  setMasterVolume(sfxVolume);
  setAudioMuted(options.feedbackEnabled === false);
  fetchSamples(options.venue);
  startCrowd(options.venue);

  if (isMobile) {
    scene.traverse((obj) => {
      if (obj.isMesh) obj.castShadow = false;
    });
  }

  const blueKazanGlb = gameSettings.goalType === "kazan" ? createKazanModelInstance(assetPipeline, COLORS.blue) : null;
  const redKazanGlb = gameSettings.goalType === "kazan" ? createKazanModelInstance(assetPipeline, COLORS.red) : null;

  const blueGoal = createGoalMesh(COLORS.blue, gameSettings.goalType, blueKazanGlb);
  blueGoal.position.set(goalFor(TEAM.blue).x, 0, goalFor(TEAM.blue).z);
  scene.add(blueGoal);

  const redGoal = createGoalMesh(COLORS.red, gameSettings.goalType, redKazanGlb);
  redGoal.position.set(goalFor(TEAM.red).x, 0, goalFor(TEAM.red).z);
  scene.add(redGoal);
  arenaPresentation.refreshFlags();

  // Who rides which horse. Online every device builds the same list from the room.
  const localPerson = { local: true, horseType: gameSettings.horseType, horseName: gameSettings.horseName, coatId: gameSettings.horseCoatId };
  const roster = (isOnline && Array.isArray(options.onlineRoster) ? options.onlineRoster : [])
    .filter((entry) => entry.slot >= 0 && entry.slot < gameSettings.teamSize)
    .map((entry) => ({ ...entry, index: entry.slot * 2 + (entry.team === "red" ? 1 : 0) }));
  const people = new Map();
  if (roster.length > 0) {
    roster.forEach((entry) => people.set(entry.index, entry.id === options.onlinePlayerId ? localPerson : { ...entry, local: false }));
  } else if (!isSpectator) {
    people.set(playerTeam === TEAM.red && !isTraining ? 1 : 0, localPerson);
  }
  const riders = createInitialRiders(gameSettings.teamSize, people, difficulty.speedScale, difficulty.accelScale, isTraining);
  const player = riders.find(r => r.human) ?? riders[0];

  // Apply equipment bonuses to the human player's stats
  if (player && player.human) {
    const baseMaxSpeed = 19.5;
    const baseAcceleration = 27;
    const baseBrakePower = 44;
    const baseTurnRate = 4.15;
    const baseLateralGrip = 9.2;
    const s = playerEffectiveStats;
    player.maxSpeed = baseMaxSpeed * s.speed;
    player.acceleration = baseAcceleration * s.acceleration;
    player.brakePower = baseBrakePower * s.brake;
    player.turnRate = baseTurnRate * s.turn;
    player.lateralGrip = baseLateralGrip * s.grip;
    player.staminaDrainMultiplier = s.staminaDrain;
    player.staminaRecoveryMultiplier = s.staminaRecovery;
    player.carrySpeedMultiplier = s.carrySpeed;
    player.contestPowerMultiplier = s.contestPower;
    player.tacklePowerMultiplier = s.tacklePower;
    player.stabilityMultiplier = s.stability;
    player.bodyCheckPowerMultiplier = s.bodyCheckPower;
    player.bodyCheckLungeMultiplier = s.bodyCheckLunge;
  }

  function setRiderGroup(rider, nextGroup) {
    if (rider.group) {
      scene.remove(rider.group);
      disposeObject3D(rider.group);
    }

    rider.group = nextGroup;
    scene.add(rider.group);
  }

  if (player) player.equipment = playerEquipment;

  riders.forEach((rider) => {
    setRiderGroup(rider, createHorseMesh(rider.color, rider.team, rider.horseType, rider.coatId, rider.equipment ?? {}));
    rider.contestMarker = createContestRiderMarker(rider.team === TEAM.blue ? COLORS.blue : COLORS.red);
    scene.add(rider.contestMarker);
    rider.roleMarker = createRiderRoleMarker();
    scene.add(rider.roleMarker);
    if (rider.human) {
      rider.groundMarker = createPlayerGroundMarker();
      scene.add(rider.groundMarker);
      rider.arrowMarker = createPlayerArrowMarker();
      scene.add(rider.arrowMarker);
    }
  });

  const kokpar = {
    x: 0,
    y: LOOSE_SERKE_HEIGHT,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    holder: null,
    passTarget: null,
    flightTeam: null,
    flightScorer: null,
    flightTime: 0,
    lastThrowHuman: false,
    throwCharging: false,
    throwCharge: 0,
    throwOnTarget: false,
    looseCooldown: 0,
    contest: {
      active: false,
      mode: "loose",
      progress: 0,
      time: 0,
      leader: null,
      holder: null,
      challenger: null,
      maxSeconds: 1,
      phase: null, // on the ground: "press" for the position, then "lift"
      fighters: null,
      lifter: null,
      lift: 0
    },
    mesh: createKokparMesh()
  };
  scene.add(kokpar.mesh);

  function setKokparMesh(nextMesh) {
    scene.remove(kokpar.mesh);
    disposeObject3D(kokpar.mesh);
    kokpar.mesh = nextMesh;
    scene.add(kokpar.mesh);
  }

  const serkeGlowLight = new THREE.PointLight(0xffe888, 0, 14, 2);
  serkeGlowLight.name = "serkeGlow";
  scene.add(serkeGlowLight);

  const serkeHighlight = createSerkeHighlight();
  scene.add(serkeHighlight);

  const carryStrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 1, 8),
    new THREE.MeshBasicMaterial({ color: "#f7e7b8", transparent: true, opacity: 0.82 })
  );
  carryStrap.visible = false;
  scene.add(carryStrap);

  const contestTugStrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1, 8),
    new THREE.MeshBasicMaterial({ color: "#fff4c8", transparent: true, opacity: 0.74 })
  );
  contestTugStrap.visible = false;
  scene.add(contestTugStrap);

  const contestIndicator = createContestIndicatorMesh();
  scene.add(contestIndicator);

  const mountedTensionGuide = createMountedTensionGuide();
  scene.add(mountedTensionGuide);

  const bodyCheckImpactMarker = createBodyCheckImpactMarker();
  scene.add(bodyCheckImpactMarker);
  const bodyCheckImpact = {
    until: 0,
    duration: 0.42,
    x: 0,
    z: 0,
    strength: 0,
    color: "#f0c347"
  };

  const throwPreviewPositions = new Float32Array((THROW_PREVIEW_STEPS + 2) * 3);
  const throwPreviewGeometry = new THREE.BufferGeometry();
  throwPreviewGeometry.setAttribute("position", new THREE.BufferAttribute(throwPreviewPositions, 3));
  const throwPreviewLine = new THREE.Points(
    throwPreviewGeometry,
    new THREE.PointsMaterial({ color: "#ffffff", size: 0.75, map: createDotTexture(), transparent: true, depthWrite: false, toneMapped: false })
  );
  throwPreviewLine.frustumCulled = false; // the points move every frame, the cached bounds do not
  throwPreviewLine.visible = false;
  scene.add(throwPreviewLine);

  const throwLandingMarker = new THREE.Mesh(
    new THREE.TorusGeometry(1.3, 0.24, 8, 40),
    new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthTest: false, depthWrite: false, toneMapped: false })
  );
  throwLandingMarker.rotation.x = Math.PI / 2;
  throwLandingMarker.visible = false;
  scene.add(throwLandingMarker);

  const carryStrapAxis = new THREE.Vector3(0, 1, 0);
  const carryStrapStart = new THREE.Vector3();
  const riderReachTarget = new THREE.Vector3();
  const serkeRestPosition = new THREE.Vector3();
  const serkeOffset = new THREE.Vector3();
  let serkeShownHolder = null;
  const carryStrapEnd = new THREE.Vector3();
  const carryStrapDirection = new THREE.Vector3();
  const tugStrapStart = new THREE.Vector3();
  const tugStrapEnd = new THREE.Vector3();
  const tugStrapDirection = new THREE.Vector3();
  const tensionStart = new THREE.Vector3();
  const tensionEnd = new THREE.Vector3();
  const tensionDirection = new THREE.Vector3();

  const keys = new Set();
  const touchInput = {
    x: 0,
    z: 0,
    action: false
  };
  const gamepadPrev = { action: false, bodyCheck: false };
  let gamepadWasActive = false;
  const match = {
    blue: 0,
    red: 0,
    time: isTraining ? 0 : gameSettings.matchSeconds,
    over: false,
    phase: "countdown",
    countdown: ROUND_COUNTDOWN_SECONDS,
    goalPause: 0,
    goalTeam: null,
    goalScorer: null,
    countdownLabel: "Старт через",
    message: "На старт",
    submessage: "Всадники за линией. Жди свистка.",
    messageTime: ROUND_COUNTDOWN_SECONDS,
    startedEventSent: false,
    finishEventSent: false,
    duelMode: false,
    duelRiders: new Set(),
    playerGoals: 0,
    playerSteals: 0,
    playerContestsWon: 0,
    playerContestsLost: 0,
    blueHoldSec: 0,
    redHoldSec: 0,
    announcedFinal30: false,
    announcedFinal10: false,
    lastPlayerTeamScore: 0,
    lastCountdownInt: ROUND_COUNTDOWN_SECONDS
  };

  let animationFrame = 0;
  let lastFrameTime = performance.now();
  let isDestroyed = false;
  let isPaused = false;
  let assetsLoaded = false;
  const cameraDesired = new THREE.Vector3();
  const cameraLookAt = new THREE.Vector3();
  const _inputFwdVec = new THREE.Vector3();
  const cameraTrack = new THREE.Vector3(0, 0.9, START_CAMERA_FOCUS_Z);
  const cameraTrackTarget = new THREE.Vector3(0, 0.9, START_CAMERA_FOCUS_Z);
  const cameraForwardVector = new THREE.Vector3();

  function showBodyCheckImpact(tackler, opponent, power, hitHolder) {
    bodyCheckImpact.x = (tackler.x + opponent.x) * 0.5;
    bodyCheckImpact.z = (tackler.z + opponent.z) * 0.5;
    bodyCheckImpact.strength = power + (hitHolder ? 0.16 : 0);
    bodyCheckImpact.color = tackler.team === TEAM.blue ? COLORS.blue : COLORS.red;
    bodyCheckImpact.until = performance.now() / 1000 + bodyCheckImpact.duration;
  }

  function showGuardIntervention(guard, opponent, pressure, holder) {
    showBodyCheckImpact(guard, opponent, 0.72 + pressure * 0.35, false);

    if (holder.human) {
      showMessage(
        "Партнер прикрыл!",
        `${guard.name} оттеснил соперника от серке.`,
        0.92
      );
    }
  }

  const contactSystem = createContactSystem({
    riders,
    kokpar,
    match,
    feedback,
    stealRadius: STEAL_RADIUS,
    looseSerkeHeight: LOOSE_SERKE_HEIGHT,
    clearContest,
    resetThrowCharge: () => resetThrowCharge(),
    showMessage,
    isMountedContestParticipant: (rider) => isMountedContestParticipant(rider),
    keepNonDuelRidersOutsideCenter,
    keepRiderOutsideKazanGoals,
    onBodyCheckImpact: showBodyCheckImpact,
    onGuardIntervention: showGuardIntervention
  });

  const throwSystem = createThrowSystem({
    kokpar,
    match,
    player,
    riders,
    scoringGoalFor,
    goalType: gameSettings.goalType,
    targetName,
    throwPreviewLine,
    throwPreviewGeometry,
    throwPreviewPositions,
    throwLandingMarker,
    clearContest,
    showMessage,
    feedback,
    requestThrow: isOnlineGuest ? askHostToThrow : null
  });

  const {
    isThrownSerkeScoring,
    resetThrowCharge,
    startThrowCharge,
    updateThrowCharge,
    releaseThrowCharge,
    attemptThrow,
    updateThrowPreview
  } = throwSystem;

  const aiSystem = createAISystem({
    riders,
    kokpar,
    scoringGoalFor,
    opponentTeam,
    goals: [goalFor(TEAM.blue), goalFor(TEAM.red)],
    goalType: gameSettings.goalType,
    kazanBlockRadius: gameSettings.goalType === "kazan" ? KAZAN_BLOCK_RADIUS : 0,
    difficultyUrgencyScale: difficulty.urgencyScale,
    difficultyWanderScale: difficulty.wanderScale
  });

  const {
    chooseAITarget,
    keepRiderInStartLane,
    startLaneWarmupTarget,
    ridersForTeam,
    closestRider,
    sortedRidersByDistance,
    clampFieldTarget,
    supportPoint
  } = aiSystem;

  const contestSystem = createContestSystem({
    kokpar,
    match,
    riders,
    contactSystem,
    feedback,
    showMessage,
    clearContest,
    resetThrowCharge,
    actionHeldForRider,
    isPlayerControlled: (rider) => Boolean(rider.human || rider.remote),
    closestRider,
    aiDifficulty: difficulty
  });

  const {
    isMountedContestParticipant,
    isContestParticipant,
    contestCandidates,
    contestPowerForRider,
    updateContest,
    updateLoosePickup,
    tugTap,
    pullSerkeDuringMountedContest
  } = contestSystem;

  const riderMovementSystem = createRiderMovement({
    kokpar,
    match,
    riders,
    player,
    keys,
    touchInput,
    camera,
    cameraForwardVector,
    contactSystem,
    contestSystem,
    attemptThrow,
    canThrowAtTarget,
    attemptPass,
    chooseAITarget,
    startLaneWarmupTarget,
    keepRiderInStartLane,
    keepRiderOutsideCenterDuel,
    keepRiderOutsideKazanGoals,
    STARTING_RIDER_SPOTS,
    showMessage,
    mirror: isOnlineGuest,
    aiDifficulty: difficulty
  });

  const {
    applyHorseControl,
    updateRiderMovement,
    updateStartLaneMovement,
    updateRiderGaitState,
    updateRiderActionPoses,
    updateRiderThrowPose
  } = riderMovementSystem;

  const cameraSystem = createCameraSystem({
    camera,
    player,
    kokpar,
    match,
    contestCandidates,
    scoringGoalFor,
    initialMode: options.cameraMode,
    minHeight: arenaPresentation.minCameraHeight
  });

  const {
    updateCamera,
    currentCameraMode,
    cycleCameraMode,
    setCameraMode
  } = cameraSystem;

  const assetsReadyPromise = assetPipeline.readyPromise.then(() => {
    if (isDestroyed) return;

    riders.forEach((rider, index) => {
      const modelGroup = createRiderModelInstance(assetPipeline, rider, index + 1);
      if (modelGroup) setRiderGroup(rider, modelGroup);
    });

    const serkeModel = createSerkeModelInstance(assetPipeline);
    if (serkeModel) setKokparMesh(serkeModel);

    assetsLoaded = true;
    resetPositions();
    beginCountdown(
      isTraining ? "Тренировка" : "На старт",
      isTraining ? "Поле твоё. Езди, подбирай серке и бросай куда хочешь." : "Серке лежит на дальней стороне поля. Двигайся в своей зоне."
    );
    updateStadiumPresentation();
    publishHud(true);
  });

  function contestStatusText() {
    const progress = kokpar.contest.progress;
    const prefix = kokpar.contest.mode === "mounted" ? "Тянут серке" : "Борьба";
    if (kokpar.contest.lifter) {
      return kokpar.contest.lifter === player ? "Поднимаешь серке" : `${kokpar.contest.lifter.name} поднимает`;
    }
    if (isContestParticipant(player)) {
      const effort = player.tugEffort ?? 0;
      if (effort > 0.08) return `Тянешь: ${Math.round(effort * 100)}%`;
      return "Жми действие";
    }
    if (progress > 0.18) return `${prefix}: синие ведут`;
    if (progress < -0.18) return `${prefix}: красные ведут`;
    return `${prefix}: равная`;
  }

  function actionHeldForRider(rider) {
    if (rider.remote) return rider.remoteInput.action;
    return rider.human && (keys.has(" ") || touchInput.action);
  }


  function targetName() {
    return gameSettings.goalType === "kazan" ? "казан" : "круг";
  }

  function opponentTeam(team) {
    return team === TEAM.blue ? TEAM.red : TEAM.blue;
  }

  function scoringGoalFor(team) {
    return goalFor(opponentTeam(team));
  }

  function goalDistanceFor(rider) {
    const target = scoringGoalFor(rider.team);
    return Math.hypot(rider.x - target.x, rider.z - target.z);
  }

  function canThrowAtTarget(rider) {
    return goalDistanceFor(rider) <= scoreRadius + THROW_READY_EXTRA_RADIUS;
  }

  function findPassTarget(rider) {
    const opponents = riders.filter((r) => r.team !== rider.team);
    const spaceAround = (r) => Math.min(...opponents.map((opponent) => distance2D(opponent, r)));
    // Only a teammate with more room than the passer is worth a pass
    let best = null;
    let bestSpace = spaceAround(rider) + PASS_MIN_EXTRA_SPACE;
    for (const r of riders) {
      if (r === rider || r.team !== rider.team || distance2D(rider, r) > PASS_RADIUS) continue;
      const space = spaceAround(r);
      if (space > bestSpace) { bestSpace = space; best = r; }
    }
    return best;
  }

  function attemptPass(rider) {
    if (match.phase !== "live" || match.over) return false;
    if (kokpar.holder !== rider || kokpar.contest.active) return false;
    if (match.duelMode) return false; // one on one: the others wait until the serke is carried out
    const target = findPassTarget(rider);
    if (!target) return false;

    const dx = target.x - rider.x;
    const dz = target.z - rider.z;
    const dist = Math.hypot(dx, dz) || 1;

    kokpar.holder = null;
    kokpar.passTarget = target;
    kokpar.flightTeam = rider.team;
    kokpar.flightScorer = null;
    kokpar.lastThrowHuman = Boolean(rider.human);
    kokpar.flightTime = 0;

    kokpar.x = rider.x + (dx / dist) * 1.8;
    kokpar.y = CARRIED_SERKE_HEIGHT;
    kokpar.z = rider.z + (dz / dist) * 1.8;
    kokpar.vx = (dx / dist) * PASS_SPEED;
    kokpar.vy = 3;
    kokpar.vz = (dz / dist) * PASS_SPEED;
    kokpar.looseCooldown = 0.3;

    feedback.pass();
    showMessage(`Пас → ${target.name}`, "", 1.0);
    return true;
  }

  function carryStatusText() {
    if (match.phase === "goal") return match.goalTeam === TEAM.blue ? "Гол синих" : "Гол красных";
    if (kokpar.contest.active) return contestStatusText();
    if (kokpar.flightTeam) return kokpar.flightTeam === TEAM.blue ? "Бросок синих" : "Бросок красных";
    if (contactSystem.isBodyCheckActive(player)) return "Силовой прием";
    if (kokpar.holder === player) {
      if (kokpar.throwCharging) return `Сила ${Math.round(kokpar.throwCharge * 100)}%`;
      return canThrowAtTarget(player) ? "Удерживай Space" : "Удерживай Space — бросок";
    }
    if (kokpar.holder) return `${kokpar.holder.name} держит`;
    const distToSerke = distance2D(player, kokpar);
    if (distToSerke < GRAB_RADIUS && Math.hypot(player.vx, player.vz) > MAX_GRAB_SPEED) {
      return "Замедли лошадь";
    }
    return "Кокпар на поле";
  }



  function radarPoint(point) {
    return {
      x: clamp((point.x + WORLD.width / 2) / WORLD.width, 0, 1),
      z: clamp((point.z + WORLD.height / 2) / WORLD.height, 0, 1)
    };
  }

  function radarState() {
    const mountedContest = kokpar.contest.active && kokpar.contest.mode === "mounted";
    const activeContestRiders = kokpar.contest.active
      ? new Set(
          mountedContest
            ? [kokpar.contest.holder, kokpar.contest.challenger].filter(Boolean)
            : contestCandidates()
        )
      : new Set();
    const supportRoles = new Set(["guard", "protector", "lane_guard", "escort"]);

    return {
      goals: [TEAM.blue, TEAM.red].map((team) => ({
        team,
        ...radarPoint(goalFor(team))
      })),
      riders: riders.map((rider) => ({
        name: rider.name,
        team: rider.team,
        human: rider.human,
          holder: kokpar.holder === rider,
          contesting: activeContestRiders.has(rider),
          supporting: Boolean(kokpar.holder && rider.team === kokpar.holder.team && supportRoles.has(rider.aiRole)),
          checking: contactSystem.isBodyCheckActive(rider),
          ...radarPoint(rider)
      })),
      serke: {
        carried: Boolean(kokpar.holder),
        flight: Boolean(kokpar.flightTeam),
        ...radarPoint(kokpar)
      }
    };
  }

  function possessionShare(team) {
    const total = match.blueHoldSec + match.redHoldSec;
    if (total <= 0) return 50;
    const bluePct = Math.round((match.blueHoldSec / total) * 100);
    return team === TEAM.blue ? bluePct : 100 - bluePct;
  }

  // What the match shows in big letters right now
  function currentMoment() {
    if (match.over) return null;
    if (match.waiting) return { kind: "waiting" };
    if (match.hostAway) return { kind: "host_away" };
    if (match.phase === "countdown") {
      return {
        kind: "countdown",
        count: Math.max(1, Math.ceil(clamp(match.countdown, 0, ROUND_COUNTDOWN_SECONDS))),
        out: match.countdownLabel.startsWith("Аут")
      };
    }
    if (match.phase === "goal") {
      return {
        kind: "goal",
        team: match.goalTeam,
        own: match.goalTeam === player.team,
        human: match.goalScorer === player,
        scorer: match.goalScorer?.name ?? "",
        blue: match.blue,
        red: match.red
      };
    }
    if (!isTraining && match.time <= 30 && match.time > 27.5) return { kind: "final" };
    return null;
  }

  let lastHudTime = 0;
  function publishHud(force = false) {
    const now = performance.now();
    if (!force && now - lastHudTime < 50) return;
    lastHudTime = now;
    const isCountdown = match.phase === "countdown";
    const countdown = Math.max(1, Math.ceil(clamp(match.countdown, 0, ROUND_COUNTDOWN_SECONDS)));
    const mountedContest = isMountedContestParticipant(player);
    const playerFights = isContestParticipant(player);
    const contestSeconds = kokpar.contest.mode === "mounted" ? MOUNTED_CONTEST_MAX_SECONDS : kokpar.contest.maxSeconds;
    const contestBalance = mountedContest ? clamp((1 - kokpar.contest.progress) / 2, 0, 1) : 0.5;
    const contestLeadingTeam =
      mountedContest && Math.abs(kokpar.contest.progress) >= 0.08
        ? kokpar.contest.progress > 0
          ? TEAM.blue
          : TEAM.red
        : null;

    onHudChange({
      blue: match.blue,
      red: match.red,
      timer: formatTime(match.time),
      stamina: player.stamina,
      throwOnTarget: kokpar.throwCharging && kokpar.throwOnTarget,
      throwPower: kokpar.throwCharging ? kokpar.throwCharge : 0,
      tugPower: playerFights ? player.tugEffort ?? 0 : 0,
      mountedContest,
      contestBalance,
      contestLeadingTeam,
      contestActive: playerFights,
      contestProgress: kokpar.contest.progress,
      contestMode: kokpar.contest.active ? kokpar.contest.mode : null,
      // Bottom bar: time spent pushing, then how far the serke is lifted
      contestFill: !kokpar.contest.active
        ? 0
        : kokpar.contest.lifter ? kokpar.contest.lift : clamp(kokpar.contest.time / contestSeconds, 0, 1),
      contestLifter: !kokpar.contest.lifter ? null : kokpar.contest.lifter === player ? "player" : "opponent",
      // Contest time runs slower than the real clock in a mounted fight, the beat must not
      contestBeatPhase: playerFights
        ? ((kokpar.contest.time / timeScale()) % RHYTHM_SECONDS) / RHYTHM_SECONDS
        : 0,
      rhythmFeedback: playerFights ? (player.rhythmFeedback ?? null) : null,
      playerTeam: player.team,
      duelMode: match.duelMode,
      serkeCarriedBy: !kokpar.holder ? null : kokpar.holder.team === player.team ? "own" : "opponent",
      duelPositionLead: (() => {
        if (!match.duelMode || kokpar.holder || kokpar.contest.active) return null;
        const duelArr = Array.from(match.duelRiders);
        if (duelArr.length < 2) return null;
        const [a, b] = duelArr;
        const aDist = distance2D(a, kokpar);
        const bDist = distance2D(b, kokpar);
        if (Math.abs(aDist - bDist) < 1.0) return null;
        return aDist < bDist ? a.team : b.team;
      })(),
      grabBlocked:
        !kokpar.holder &&
        !kokpar.contest.active &&
        !kokpar.flightTeam &&
        match.phase === "live" &&
        !match.over &&
        distance2D(player, kokpar) < GRAB_RADIUS &&
        Math.hypot(player.vx, player.vz) > MAX_GRAB_SPEED,
      bodyCheckCooldown: clamp(player.bodyCheckCooldown / BODY_CHECK_COOLDOWN_SECONDS, 0, 1),
      bodyCheckActive: contactSystem.isBodyCheckActive(player),
      bodyCheckReady:
        match.phase === "live" &&
        !match.over &&
        player.bodyCheckCooldown <= 0 &&
        player.stamina >= 0.2 &&
        kokpar.holder !== player,
      cameraMode: currentCameraMode().label,
      horseName: player.horseName ?? gameSettings.horseName ?? playerHorseType.name,
      carry: carryStatusText(),
      serkeTeam: kokpar.holder?.team ?? kokpar.flightTeam ?? null,
      serkeDistance: kokpar.holder ? 0 : Math.round(Math.hypot(kokpar.x - player.x, kokpar.z - player.z)),
      blueScore: possessionShare(TEAM.blue),
      redScore: 100 - possessionShare(TEAM.blue),
      message: match.waiting ? "Ждём игроков" : isCountdown ? `${match.countdownLabel} ${countdown}` : match.message,
      submessage: match.submessage,
      showBanner: isCountdown || match.messageTime > 0 || match.over,
      moment: currentMoment(),
      radar: radarState()
    });
  }

  // A tug of war runs slower. Online everybody shares one clock, so only a fight between two people slows it.
  function timeScale() {
    if (!kokpar.contest.active || kokpar.contest.mode !== "mounted") return 1;
    const { holder, challenger } = kokpar.contest;
    const slow = isOnline ? holder?.person && challenger?.person : isMountedContestParticipant(player);
    return slow ? MOUNTED_SLOW_MOTION : 1;
  }

  function emitMatchEvent(type, payload = {}) {
    if (!gameSettings.onMatchEvent) return;

    gameSettings.onMatchEvent({
      type,
      phase: match.phase,
      score: {
        blue: match.blue,
        red: match.red
      },
      timer: formatTime(match.time),
      remainingSeconds: Math.max(0, Math.round(match.time)),
      ...payload
    });
  }

  function updateMatchCommentary() {
    if (match.over || match.phase !== "live" || match.messageTime > 0.4) return;

    const playerTeamScore = match[player.team];
    const opponentTeamScore = match[player.team === TEAM.blue ? TEAM.red : TEAM.blue];
    const gap = playerTeamScore - opponentTeamScore;

    if (!isTraining && match.time < 30 && !match.announcedFinal30) {
      match.announcedFinal30 = true;
      const scoreText = gap > 0 ? `Ведём ${playerTeamScore}:${opponentTeamScore}.` : gap < 0 ? `Проигрываем ${playerTeamScore}:${opponentTeamScore}.` : `Равно ${playerTeamScore}:${opponentTeamScore}.`;
      showMessage("Последние 30 секунд!", `${scoreText} Всё решается сейчас.`, 2.2);
      return;
    }

    if (!isTraining && match.time < 10 && !match.announcedFinal10) {
      match.announcedFinal10 = true;
      showMessage(gap < 0 ? "Нужен гол!" : gap === 0 ? "Нужен решающий!" : "Удержим победу!", "Финальный свисток рядом.", 1.8);
      return;
    }

    const currentPlayerTeamScore = match[player.team];
    if (currentPlayerTeamScore > match.lastPlayerTeamScore && !match.goalScorer?.human) {
      match.lastPlayerTeamScore = currentPlayerTeamScore;
    }
  }

  function updateStadiumPresentation() {
    const status =
      match.phase === "goal"
        ? match.goalTeam === TEAM.blue
          ? "Goal blue"
          : "Goal red"
        : match.phase === "countdown"
          ? match.duelMode
            ? "Center duel"
            : "Start"
          : kokpar.holder
            ? `${kokpar.holder.team} ball`
            : kokpar.flightTeam
              ? "Throw"
              : "Live";

    arenaPresentation.scoreboard.update({
      blue: match.blue,
      red: match.red,
      timer: formatTime(match.time),
      status
    });
  }

  function showMessage(message, submessage, seconds = 2.5) {
    match.message = message;
    match.submessage = submessage;
    match.messageTime = seconds;
    publishHud(true);
  }

  function beginCountdown(
    message = "На старт",
    submessage = "Всадники за линией. Можно двигаться в своей зоне.",
    countdownLabel = "Старт через"
  ) {
    match.phase = "countdown";
    match.countdown = isTraining ? 0 : ROUND_COUNTDOWN_SECONDS;
    match.lastCountdownInt = ROUND_COUNTDOWN_SECONDS;
    match.goalPause = 0;
    match.goalTeam = null;
    match.goalScorer = null;
    match.countdownLabel = countdownLabel;
    match.message = message;
    match.submessage = submessage;
    match.messageTime = ROUND_COUNTDOWN_SECONDS;
    riders.forEach((rider) => {
      rider.vx = 0;
      rider.vz = 0;
    });
    publishHud(true);
  }

  function startRound() {
    match.phase = "live";
    match.countdown = 0;
    match.goalPause = 0;
    match.goalTeam = null;
    match.goalScorer = null;
    if (!match.startedEventSent) {
      match.startedEventSent = true;
      emitMatchEvent("match_started", {
        goalType: gameSettings.goalType,
        teamSize: gameSettings.teamSize
      });
    }
    kokpar.looseCooldown = 0.2;
    riders.forEach((rider) => {
      rider.grabCooldown = 0.15;
    });
    feedback.whistle();
    showMessage(
      match.duelMode ? "Подбор!" : "Алға!",
      match.duelMode ? "Один на один за серке." : "Розыгрыш начался.",
      1.1
    );
  }

  function setTouchInput(nextInput = {}) {
    if (nextInput.action || nextInput.bodyCheck || Math.abs(nextInput.x ?? 0) > 0.01 || Math.abs(nextInput.z ?? 0) > 0.01) {
      feedback.prime();
    }
    const wasActionPressed = touchInput.action;

    if (Number.isFinite(nextInput.x)) touchInput.x = clamp(nextInput.x, -1, 1);
    if (Number.isFinite(nextInput.z)) touchInput.z = clamp(nextInput.z, -1, 1);

    if (typeof nextInput.action === "boolean") {
      touchInput.action = nextInput.action;

      if (touchInput.action && !wasActionPressed) {
        processRhythmTap();
        if (kokpar.holder === player) startThrowCharge(player);
      } else if (!touchInput.action && wasActionPressed) {
        releaseThrowCharge(player);
      }
    }

    if (nextInput.bodyCheck) playerBodyCheck();
  }

  function playerBodyCheck() {
    if (!player.human) return;
    if (contactSystem.startBodyCheck(player) && isOnlineGuest) net.countAction("checks");
  }

  function resetTouchInput() {
    touchInput.x = 0;
    touchInput.z = 0;
    touchInput.action = false;
  }

  function readGamepad() {
    const gamepads = navigator.getGamepads?.();
    if (!gamepads) return;

    for (let i = 0; i < gamepads.length; i++) {
      const gp = gamepads[i];
      if (!gp || !gp.connected) continue;

      const DEAD = 0.15;
      const gpX = Math.abs(gp.axes[0]) > DEAD ? gp.axes[0] : 0;
      const gpZ = Math.abs(gp.axes[1]) > DEAD ? gp.axes[1] : 0;
      const actionNow = !!(gp.buttons[0]?.pressed || gp.buttons[2]?.pressed);
      const bodyCheckNow = !!(gp.buttons[1]?.pressed || gp.buttons[5]?.pressed);
      const hasInput = Math.abs(gpX) > 0 || Math.abs(gpZ) > 0 || actionNow || bodyCheckNow;

      if (hasInput || gamepadWasActive) {
        setTouchInput({
          x: gpX,
          z: gpZ,
          action: actionNow,
          ...(bodyCheckNow && !gamepadPrev.bodyCheck ? { bodyCheck: true } : {})
        });
        gamepadWasActive = hasInput;
      }

      gamepadPrev.action = actionNow;
      gamepadPrev.bodyCheck = bodyCheckNow;
      return;
    }

    gamepadWasActive = false;
  }

  function processRhythmTap() {
    if (!isContestParticipant(player)) return;
    const now = performance.now();
    const lastTap = player.rhythmLastTap ?? 0;
    const interval = lastTap > 0 ? (now - lastTap) / 1000 : 999;

    let quality = "miss";

    if (interval >= 0.3 && interval <= 0.7) {
      quality = "perfect";
    } else if (interval >= 0.15 && interval <= 0.9) {
      quality = "good";
    } else if (interval > 0.9) {
      quality = "good";
    }

    player.rhythmLastTap = now;
    tugTap(player, quality);
    if (isOnlineGuest && player.human) net.countAction("taps", quality);
    player.rhythmFeedback = quality;
    player.rhythmFeedbackAge = 0;
  }

  function clearContest() {
    if (isContestParticipant(player)) {
      keys.delete(" ");
      touchInput.action = false;
      player.throwCooldown = Math.max(player.throwCooldown ?? 0, 0.6);
    }
    kokpar.contest.active = false;
    kokpar.contest.mode = "loose";
    kokpar.contest.progress = 0;
    kokpar.contest.time = 0;
    kokpar.contest.leader = null;
    kokpar.contest.holder = null;
    kokpar.contest.challenger = null;
    kokpar.contest.phase = null;
    kokpar.contest.fighters = null;
    kokpar.contest.lifter = null;
    kokpar.contest.lift = 0;
    player.rhythmLastTap = 0;
    player.rhythmFeedback = null;
    riders.forEach((rider) => {
      rider.tugEffort = 0;
    });
  }

  function resetPositions() {
    match.duelMode = false;
    match.duelRiders.clear();
    clearContest();

    riders.forEach((rider, index) => {
      rider.x = STARTING_RIDER_SPOTS[index][0];
      rider.z = STARTING_RIDER_SPOTS[index][1];
      rider.vx = 0;
      rider.vz = 0;
      rider.stamina = 1;
      rider.lean = 0;
      rider.staggerTime = 0;
      rider.hitFlash = 0;
      rider.throwCooldown = 0;
      rider.gaitPhase = rider.aiPhase;
      rider.lastSpeed = 0;
      rider.stopPose = 0;
      rider.turnPose = 0;
      rider.bodyCheckWindup = 0;
      rider.bodyCheckTime = 0;
      rider.bodyCheckCooldown = 0;
      rider.bodyCheckRecovery = 0;
      rider.impactReactionTime = 0;
      rider.impactLean = 0;
      rider.protectionCooldown = 0;
      rider.stealProtection = 0;
      rider.stealCooldown = 0;
      rider.reach = 0;
      rider.pickupPose = 0;
      rider.pullPose = 0;
      rider.throwPose = 0;
      rider.throwWindup = 0;
      rider.serkeClamp = 0;
      rider.tugEffort = 0;
      rider.rotation = Math.atan2(KOKPAR_START.z - rider.z, KOKPAR_START.x - rider.x);
      rider.grabCooldown = 0.8;
      rider.bumpCooldown = 0.3;
    });

    kokpar.x = KOKPAR_START.x;
    kokpar.y = LOOSE_SERKE_HEIGHT;
    kokpar.z = KOKPAR_START.z;
    kokpar.vx = 0;
    kokpar.vy = 0;
    kokpar.vz = 0;
    kokpar.holder = null;
    kokpar.flightTeam = null;
    kokpar.flightScorer = null;
    kokpar.flightTime = 0;
    kokpar.lastThrowHuman = false;
    kokpar.throwCharging = false;
    kokpar.throwCharge = 0;
    kokpar.looseCooldown = 0.8;
    bodyCheckImpact.until = 0;
    bodyCheckImpactMarker.visible = false;
  }

  function placeRiderAt(rider, spot, target = KOKPAR_START) {
    rider.x = spot.x;
    rider.z = spot.z;
    rider.vx = 0;
    rider.vz = 0;
    rider.lean = 0;
    rider.staggerTime = 0;
    rider.hitFlash = 0;
    rider.throwCooldown = 0;
    rider.gaitPhase = rider.aiPhase;
    rider.lastSpeed = 0;
    rider.stopPose = 0;
    rider.turnPose = 0;
    rider.bodyCheckWindup = 0;
    rider.bodyCheckTime = 0;
    rider.bodyCheckCooldown = 0;
    rider.bodyCheckRecovery = 0;
    rider.impactReactionTime = 0;
    rider.impactLean = 0;
    rider.protectionCooldown = 0;
    rider.stealProtection = 0;
    rider.stealCooldown = 0;
    rider.reach = 0;
    rider.pickupPose = 0;
    rider.pullPose = 0;
    rider.throwPose = 0;
    rider.throwWindup = 0;
    rider.serkeClamp = 0;
    rider.tugEffort = 0;
    rider.rotation = Math.atan2(target.z - rider.z, target.x - rider.x);
    rider.grabCooldown = 0.8;
    rider.bumpCooldown = 0.3;
  }

  function keepRiderOutsideCenterDuel(rider) {
    if (!match.duelMode || match.duelRiders.has(rider)) return;

    const minDistance = CENTER_CIRCLE_RADIUS + CENTER_CIRCLE_GUARD_BUFFER;
    const dx = rider.x - CENTER_MARK.x;
    const dz = rider.z - CENTER_MARK.z;
    const distance = Math.hypot(dx, dz);

    if (distance >= minDistance) return;

    const fallbackDirection = rider.team === TEAM.blue ? -1 : 1;
    const nx = distance > 0.001 ? dx / distance : fallbackDirection;
    const nz = distance > 0.001 ? dz / distance : 0;
    rider.x = CENTER_MARK.x + nx * minDistance;
    rider.z = CENTER_MARK.z + nz * minDistance;

    const inwardSpeed = rider.vx * nx + rider.vz * nz;
    if (inwardSpeed < 0) {
      rider.vx -= nx * inwardSpeed;
      rider.vz -= nz * inwardSpeed;
    }
  }

  function keepNonDuelRidersOutsideCenter() {
    riders.forEach(keepRiderOutsideCenterDuel);
  }

  function keepRiderOutsideKazanGoal(rider, goal) {
    const dx = rider.x - goal.x;
    const dz = rider.z - goal.z;
    const distance = Math.hypot(dx, dz);

    if (distance >= KAZAN_BLOCK_RADIUS) return;

    const fallbackDirection = goal.x < 0 ? 1 : -1;
    const nx = distance > 0.001 ? dx / distance : fallbackDirection;
    const nz = distance > 0.001 ? dz / distance : 0;
    const inwardSpeed = rider.vx * nx + rider.vz * nz;

    rider.x = goal.x + nx * KAZAN_BLOCK_RADIUS;
    rider.z = goal.z + nz * KAZAN_BLOCK_RADIUS;
    rider.vx *= KAZAN_COLLISION_DAMPING;
    rider.vz *= KAZAN_COLLISION_DAMPING;

    if (inwardSpeed < 0) {
      rider.vx -= nx * inwardSpeed * 1.08;
      rider.vz -= nz * inwardSpeed * 1.08;
    }

    rider.bumpCooldown = Math.max(rider.bumpCooldown, 0.12);
  }

  function keepRiderOutsideKazanGoals(rider) {
    if (gameSettings.goalType !== "kazan") return;

    keepRiderOutsideKazanGoal(rider, goalFor(TEAM.blue));
    keepRiderOutsideKazanGoal(rider, goalFor(TEAM.red));
  }

  function releaseCenterDuelIfNeeded() {
    if (!match.duelMode) return;

    const serkeStillInCircle = distanceFromCenter(kokpar) <= CENTER_DUEL_RELEASE_DISTANCE;
    const duelRiderStillInCircle = Array.from(match.duelRiders).some(
      (rider) => distanceFromCenter(rider) <= CENTER_CIRCLE_RADIUS + CENTER_CIRCLE_GUARD_BUFFER
    );

    if (serkeStillInCircle || duelRiderStillInCircle) return;

    match.duelMode = false;
    match.duelRiders.clear();
    showMessage("Игра открыта", "Серке и дуэлянты вышли из круга. Все снова в борьбе.", 1.4);
  }

  function startCenterDuel() {
    feedback.outOfBounds();
    emitMatchEvent("out_of_bounds", {
      x: Number(kokpar.x.toFixed(2)),
      z: Number(kokpar.z.toFixed(2)),
      holderTeam: kokpar.holder?.team ?? null,
      flightTeam: kokpar.flightTeam ?? null
    });

    if (isTraining) {
      kokpar.x = CENTER_MARK.x;
      kokpar.y = LOOSE_SERKE_HEIGHT;
      kokpar.z = CENTER_MARK.z;
      kokpar.vx = 0;
      kokpar.vy = 0;
      kokpar.vz = 0;
      kokpar.holder = null;
      kokpar.passTarget = null;
      kokpar.flightTeam = null;
      kokpar.flightScorer = null;
      kokpar.flightTime = 0;
      kokpar.lastThrowHuman = false;
      kokpar.throwCharging = false;
      kokpar.throwCharge = 0;
      kokpar.looseCooldown = 0.5;
      clearContest();
      beginCountdown("Серке за пределами поля", "Серке возвращён в центр.");
      return;
    }

    const blueDuelRider =
      riders.find((rider) => rider.team === TEAM.blue && rider.human) ??
      riders.find((rider) => rider.team === TEAM.blue);
    const redDuelRider = riders.find((rider) => rider.team === TEAM.red);

    match.duelMode = true;
    match.duelRiders.clear();
    if (blueDuelRider) match.duelRiders.add(blueDuelRider);
    if (redDuelRider) match.duelRiders.add(redDuelRider);

    if (blueDuelRider) placeRiderAt(blueDuelRider, CENTER_DUEL_SPOTS.blue, CENTER_MARK);
    if (redDuelRider) placeRiderAt(redDuelRider, CENTER_DUEL_SPOTS.red, CENTER_MARK);

    let supportIndex = 0;
    riders.forEach((rider) => {
      if (match.duelRiders.has(rider)) return;

      placeRiderAt(rider, CENTER_SUPPORT_SPOTS[supportIndex % CENTER_SUPPORT_SPOTS.length], CENTER_MARK);
      supportIndex += 1;
    });

    kokpar.x = CENTER_MARK.x;
    kokpar.y = LOOSE_SERKE_HEIGHT;
    kokpar.z = CENTER_MARK.z;
    kokpar.vx = 0;
    kokpar.vy = 0;
    kokpar.vz = 0;
    kokpar.holder = null;
    kokpar.passTarget = null;
    kokpar.flightTeam = null;
    kokpar.flightScorer = null;
    kokpar.flightTime = 0;
    kokpar.lastThrowHuman = false;
    kokpar.throwCharging = false;
    kokpar.throwCharge = 0;
    kokpar.looseCooldown = 0.8;
    clearContest();

    beginCountdown(
      "Аут",
      "Серке в центре. Остальные ждут рядом, но не заходят в круг.",
      "Аут. Подбор через"
    );
  }

  function scoreGoal(team) {
    feedback.goal(gameSettings.goalType === "kazan");
    match[team] += 1;
    match.phase = "goal";
    match.goalPause = GOAL_CELEBRATION_SECONDS;
    match.goalTeam = team;
    match.goalScorer = kokpar.flightScorer;
    if (match.goalScorer?.human) match.playerGoals += 1;
    emitMatchEvent("goal", {
      team,
      scorer: match.goalScorer?.name ?? null,
      goalType: gameSettings.goalType
    });

    const target = scoringGoalFor(team);
    // Comes to rest inside, sliding there from where it went in
    const restRadius = scoreRadius * 0.5;
    const offset = distance2D(kokpar, target);
    const pullIn = offset > restRadius ? restRadius / offset : 1;
    kokpar.x = target.x + (kokpar.x - target.x) * pullIn;
    kokpar.z = target.z + (kokpar.z - target.z) * pullIn;
    kokpar.y = gameSettings.goalType === "kazan" ? KAZAN_REST_HEIGHT : LOOSE_SERKE_HEIGHT;
    serkeOffset.copy(kokpar.mesh.position).sub(serkeRestPosition.set(kokpar.x, kokpar.y, kokpar.z));
    kokpar.vx = 0;
    kokpar.vy = 0;
    kokpar.vz = 0;
    kokpar.holder = null;
    kokpar.flightTeam = null;
    kokpar.flightScorer = null;
    kokpar.flightTime = 0;
    kokpar.lastThrowHuman = false;
    kokpar.looseCooldown = GOAL_CELEBRATION_SECONDS;
    resetThrowCharge();
    clearContest();
    announceGoal(team);
  }

  function announceGoal(team) {
    const playerTeam = player.team;
    const scoringTeamScore = match[team];
    const opponentTeamScore = match[team === TEAM.blue ? TEAM.red : TEAM.blue];
    const gap = scoringTeamScore - opponentTeamScore;
    const playerScored = match.goalScorer?.human;
    const playerTeamScored = team === playerTeam;

    let headline, subline;
    if (playerScored) {
      headline = gap === 0 ? "Батыр! Сравняли счёт" : gap >= 3 ? "Батыр! Разрыв растёт!" : "Батыр! Отличный гол!";
      subline = `${match.goalScorer.name} забросил серке. Продолжаем в том же духе.`;
    } else if (playerTeamScored) {
      headline = team === TEAM.blue ? "Гол! Синие забили" : "Гол! Красные забили";
      subline = `${match.goalScorer?.name ?? "Партнёр"} забросил серке. Так держать!`;
    } else {
      headline = gap >= 2 ? "Соперники уходят в отрыв" : team === TEAM.blue ? "Гол! Синие забили" : "Гол! Красные забили";
      subline = `${match.goalScorer?.name ?? "Соперник"} забросил серке. ${gap >= 1 ? "Навёрстываем!" : "Новый розыгрыш."}`;
    }
    showMessage(headline, subline, GOAL_CELEBRATION_SECONDS);
  }

  function finishGoalCelebration() {
    const goalTeam = match.goalTeam;
    resetPositions();
    if (isTraining) {
      startRound();
    } else {
      beginCountdown(
        goalTeam === TEAM.blue ? "Гол! Синие забили" : "Гол! Красные забили",
        `Серке заброшен в ${targetName()}. Новый розыгрыш после свистка.`
      );
    }
  }

  // Riders ease to a halt without input: goal celebration and after the final whistle
  function coastRiders(dt) {
    riders.forEach((rider) => {
      contactSystem.updateRiderContactState(rider, dt);
      applyHorseControl(rider, null, dt);
      rider.x = clamp(
        rider.x + rider.vx * dt,
        -WORLD.width / 2 - RIDER_FIELD_EXIT_BUFFER,
        WORLD.width / 2 + RIDER_FIELD_EXIT_BUFFER
      );
      rider.z = clamp(
        rider.z + rider.vz * dt,
        -WORLD.height / 2 - RIDER_FIELD_EXIT_BUFFER,
        START_LINE_Z + START_LANE_DEPTH
      );
      rider.throwPose = Math.max(0, (rider.throwPose ?? 0) - dt * 1.6);
      updateRiderActionPoses(rider, dt);
      keepRiderOutsideKazanGoals(rider);
      updateRiderGaitState(rider, dt);
    });
    contactSystem.resolveRiderCollisions();
  }

  function updateGoalCelebration(dt) {
    match.goalPause -= dt;
    coastRiders(dt);

    if (match.goalPause <= 0) {
      finishGoalCelebration();
    }
  }











  function finishMatch() {
    match.over = true;
    feedback.whistle();
    const winner = match.blue === match.red ? "Ничья" : match.blue > match.red ? "Синие победили" : "Красные победили";
    if (!match.finishEventSent) {
      match.finishEventSent = true;
      emitMatchEvent("match_finished", {
        winner,
        score: { blue: match.blue, red: match.red },
        playerGoals: match.playerGoals,
        playerSteals: match.playerSteals,
        playerContestsWon: match.playerContestsWon,
        playerContestsLost: match.playerContestsLost,
        possession: possessionShare(player.team)
      });
    }
    showMessage(winner, isOnlineGuest ? "Новый матч запускает создатель комнаты." : "Можно начать новый матч.", 999);
  }

  function restart() {
    match.blue = 0;
    match.red = 0;
    match.time = isTraining ? 0 : gameSettings.matchSeconds;
    match.over = false;
    match.startedEventSent = false;
    match.finishEventSent = false;
    match.playerGoals = 0;
    match.playerSteals = 0;
    match.playerContestsWon = 0;
    match.playerContestsLost = 0;
    match.blueHoldSec = 0;
    match.redHoldSec = 0;
    match.announcedFinal30 = false;
    match.announcedFinal10 = false;
    riders.forEach((rider) => { rider.breakawayCooldown = 0; });
    match.lastPlayerTeamScore = 0;
    match.lastCountdownInt = isTraining ? 0 : gameSettings.matchSeconds;
    resetPositions();
    beginCountdown(
      isTraining ? "Тренировка" : "Новый матч",
      isTraining ? "Поле твоё. Езди, подбирай серке и бросай куда хочешь." : "Серке лежит на дальней стороне поля. Двигайся в своей зоне."
    );
  }






































  function riderRoleMarkerState(rider, inContest) {
    const tugEffort = rider.tugEffort ?? 0;

    // The player has an arrow of their own overhead
    if (rider.human) return { visible: false };

    if (contactSystem.isBodyCheckActive(rider)) {
      return {
        visible: true,
        color: "#f0c347",
        core: rider.team === TEAM.blue ? COLORS.blue : COLORS.red,
        opacity: 0.94,
        scale: 1.18,
        height: 4.48
      };
    }

    if (kokpar.holder === rider) {
      return {
        visible: true,
        color: "#f0c347",
        core: "#fff3d2",
        opacity: 0.94,
        scale: 1.22 + tugEffort * 0.18,
        height: 4.55
      };
    }

    if (inContest) {
      return {
        visible: true,
        color: rider.team === TEAM.blue ? COLORS.blue : COLORS.red,
        core: "#f7e7b8",
        opacity: 0.86,
        scale: 1.06 + tugEffort * 0.18,
        height: 4.35
      };
    }

    if (!kokpar.holder || rider.team !== kokpar.holder.team) {
      return { visible: false };
    }

    if (rider.aiRole === "protector") {
      return {
        visible: true,
        color: "#f0c347",
        core: rider.team === TEAM.blue ? COLORS.blue : COLORS.red,
        opacity: 0.95,
        scale: 1.08,
        height: 4.36
      };
    }

    if (rider.aiRole === "guard" || rider.aiRole === "lane_guard") {
      return {
        visible: true,
        color: rider.team === TEAM.blue ? COLORS.blue : COLORS.red,
        core: "#f7e7b8",
        opacity: 0.82,
        scale: 0.9,
        height: 4.22
      };
    }

    if (rider.aiRole === "escort") {
      return {
        visible: true,
        color: rider.team === TEAM.blue ? COLORS.blue : COLORS.red,
        core: "#f0c347",
        opacity: 0.68,
        scale: 0.78,
        height: 4.08
      };
    }

    return { visible: false };
  }

  function updateRiderRoleMarker(rider, state, time) {
    const marker = rider.roleMarker;
    if (!marker) return;

    marker.visible = state.visible;
    if (!state.visible) return;

    const pulse = 1 + Math.sin(time * 8.6 + rider.aiPhase) * 0.06;
    const scale = (state.scale ?? 1) * pulse;

    marker.position.set(rider.x, state.height ?? 4.2, rider.z);
    marker.quaternion.copy(camera.quaternion);
    marker.scale.setScalar(scale);
    marker.userData.ring.material.color.set(state.color);
    marker.userData.core.material.color.set(state.core ?? state.color);
    marker.userData.pointer.material.color.set(state.color);
    marker.userData.ring.material.opacity = state.opacity ?? 0.78;
    marker.userData.core.material.opacity = Math.min(0.96, (state.opacity ?? 0.78) + 0.1);
    marker.userData.pointer.material.opacity = Math.max(0.44, (state.opacity ?? 0.78) - 0.18);
  }

  function riderTugPoint(rider, height = 3.18) {
    return {
      x: rider.x,
      y: height,
      z: rider.z
    };
  }

  function updateMountedTensionGuide(time) {
    const holder = kokpar.contest.holder;
    const challenger = kokpar.contest.challenger;

    mountedTensionGuide.visible = false;
    if (!holder || !challenger || kokpar.holder !== holder) return;

    const progress = clamp(kokpar.contest.progress, -1, 1);
    const holderSign = holder.team === TEAM.blue ? 1 : -1;
    const holderWinning = Math.sign(progress || holderSign) === holderSign;
    const winner = holderWinning ? holder : challenger;
    const loser = holderWinning ? challenger : holder;
    const winnerPoint = riderTugPoint(winner);
    const loserPoint = riderTugPoint(loser);

    tensionStart.set(
      loserPoint.x + (winnerPoint.x - loserPoint.x) * 0.24,
      loserPoint.y + Math.sin(time * 9.5) * 0.05,
      loserPoint.z + (winnerPoint.z - loserPoint.z) * 0.24
    );
    tensionEnd.set(
      loserPoint.x + (winnerPoint.x - loserPoint.x) * 0.76,
      winnerPoint.y + Math.sin(time * 9.5 + 0.8) * 0.05,
      loserPoint.z + (winnerPoint.z - loserPoint.z) * 0.76
    );
    tensionDirection.subVectors(tensionEnd, tensionStart);

    const length = tensionDirection.length();
    if (length < 0.4) return;

    const leaderColor = progress >= 0 ? COLORS.blue : COLORS.red;
    const advantage = clamp(Math.abs(progress), 0.18, 1);
    const opacity = 0.48 + advantage * 0.42;
    const radiusScale = 1 + advantage * 0.65 + Math.sin(time * 12) * 0.05;
    const shaft = mountedTensionGuide.userData.shaft;
    const head = mountedTensionGuide.userData.head;

    mountedTensionGuide.visible = true;
    mountedTensionGuide.position.copy(tensionStart).addScaledVector(tensionDirection, 0.5);
    mountedTensionGuide.quaternion.setFromUnitVectors(carryStrapAxis, tensionDirection.normalize());
    shaft.position.set(0, 0, 0);
    shaft.scale.set(radiusScale, Math.max(0.2, length - 0.38), radiusScale);
    head.position.set(0, length / 2, 0);
    head.scale.setScalar(0.8 + advantage * 0.42);
    shaft.material.color.set(leaderColor);
    head.material.color.set(leaderColor);
    shaft.material.opacity = opacity;
    head.material.opacity = Math.min(0.96, opacity + 0.08);
  }


  function carrySerke(rider, dt) {
    const forward = forwardVector(rider);
    const side = { x: -forward.z, z: forward.x };
    const carrySide = carrySideOf(rider);

    // Swung back and up before a throw
    const windup = rider.throwWindup ?? 0;
    const pulledAt = kokpar.contest.active && kokpar.contest.mode === "mounted";
    rider.serkeClamp = approachClamp(rider.serkeClamp, pulledAt ? 0 : 1, dt);
    const clamped = serkeClampOf(rider);
    const carryForward = lerp(0.9 - windup * WINDUP_BACK, CLAMP.forward, clamped);
    const carryOut = carrySide * lerp(1.1, CLAMP.side, clamped);

    kokpar.x = rider.x + forward.x * carryForward + side.x * carryOut;
    kokpar.y = lerp(CARRIED_SERKE_HEIGHT + windup * WINDUP_UP, CLAMP.height, clamped);
    kokpar.z = rider.z + forward.z * carryForward + side.z * carryOut;
    kokpar.vx = rider.vx;
    kokpar.vy = 0;
    kokpar.vz = rider.vz;
  }

  function updateKokpar(dt) {
    kokpar.looseCooldown = Math.max(0, kokpar.looseCooldown - dt);

    updateLoosePickup(dt);

    if (kokpar.contest.active && kokpar.contest.mode !== "mounted") {
      updateContest(dt);
      return;
    }

    if (kokpar.holder) {
      const rider = kokpar.holder;
      carrySerke(rider, dt);

      if (kokpar.contest.active && kokpar.contest.mode === "mounted") {
        updateContest(dt);
        if (kokpar.holder !== rider) return;
        if (kokpar.contest.active && kokpar.contest.mode === "mounted") {
          pullSerkeDuringMountedContest(rider);
        }
      }

      if (isOutsideField(kokpar, OUT_OF_BOUNDS_MARGIN)) {
        startCenterDuel();
        return;
      }
      releaseCenterDuelIfNeeded();
      return;
    }

    if (kokpar.flightTeam) {
      // Auto-catch for passes
      if (kokpar.passTarget) {
        const pt = kokpar.passTarget;
        if (distance2D(kokpar, pt) < GRAB_RADIUS * 1.4) {
          kokpar.holder = pt;
          kokpar.passTarget = null;
          kokpar.flightTeam = null;
          kokpar.flightScorer = null;
          kokpar.flightTime = 0;
          kokpar.lastThrowHuman = false;
          kokpar.vx = 0;
          kokpar.vy = 0;
          kokpar.vz = 0;
          kokpar.looseCooldown = 0;
          pt.throwCooldown = Math.max(pt.throwCooldown ?? 0, 1.4); // no instant return passes
          pt.stealProtection = Math.max(pt.stealProtection ?? 0, 0.6);
          if (pt === player) { feedback.passCatch(); showMessage("Поймал пас!", "", 1.0); }
          return;
        }
      }

      kokpar.flightTime += dt;
      stepFlight(kokpar, dt);

      if (isThrownSerkeScoring()) {
        scoreGoal(kokpar.flightTeam);
        return;
      }
      if (gameSettings.goalType === "kazan" && bounceOffAnyKazan()) {
        feedback.impact(false);
      }

      if (isOutsideField(kokpar, OUT_OF_BOUNDS_MARGIN)) {
        startCenterDuel();
        return;
      }

      if (kokpar.y <= LOOSE_SERKE_HEIGHT) {
        const wasShot = Boolean(kokpar.flightTeam) && !kokpar.passTarget;
        const missedByHuman = wasShot && kokpar.lastThrowHuman;

        kokpar.y = LOOSE_SERKE_HEIGHT;
        kokpar.vy = 0;
        kokpar.vx *= 0.42;
        kokpar.vz *= 0.42;
        kokpar.flightTeam = null;
        kokpar.flightScorer = null;
        kokpar.flightTime = 0;
        kokpar.lastThrowHuman = false;
        kokpar.passTarget = null;
        resetThrowCharge();
        kokpar.looseCooldown = 0.42;

        feedback.serkeLanded();
        if (wasShot) feedback.miss();
        if (missedByHuman) {
          showMessage("Мимо", "Серке упал на поле. Можно бороться за подбор.", 1.2);
        }
      }
      releaseCenterDuelIfNeeded();
      return;
    }

    kokpar.vx *= Math.pow(0.91, dt * 60);
    kokpar.vz *= Math.pow(0.91, dt * 60);
    kokpar.x += kokpar.vx * dt;
    kokpar.z += kokpar.vz * dt;
    kokpar.y = LOOSE_SERKE_HEIGHT;
    if (gameSettings.goalType === "kazan") KAZANS.forEach((kazan) => bounceOffKazan(kokpar, kazan));

    if (isOutsideField(kokpar, OUT_OF_BOUNDS_MARGIN)) {
      startCenterDuel();
      return;
    }
    releaseCenterDuelIfNeeded();
  }

  function bounceOffAnyKazan() {
    const target = kokpar.passTarget ? null : scoringGoalFor(kokpar.flightTeam);
    return KAZANS.some((kazan) => bounceOffKazan(kokpar, kazan, kazan.x === target?.x));
  }

  function updateBodyCheckImpactMarker(time) {
    const remaining = bodyCheckImpact.until - time;
    bodyCheckImpactMarker.visible = remaining > 0;
    if (remaining <= 0) return;

    const progress = 1 - remaining / bodyCheckImpact.duration;
    const scale = 0.78 + progress * (1.15 + bodyCheckImpact.strength * 0.3);
    const opacity = Math.max(0, (1 - progress) * 0.92);

    bodyCheckImpactMarker.position.set(bodyCheckImpact.x, 2.55, bodyCheckImpact.z);
    bodyCheckImpactMarker.quaternion.copy(camera.quaternion);
    bodyCheckImpactMarker.scale.setScalar(scale);
    bodyCheckImpactMarker.userData.ring.material.color.set(bodyCheckImpact.color);
    bodyCheckImpactMarker.userData.ring.material.opacity = opacity;
    bodyCheckImpactMarker.userData.slashes.forEach((slash) => {
      slash.material.color.set(bodyCheckImpact.color);
      slash.material.opacity = opacity * 0.9;
    });
  }

  // The serke stays on the side it was picked up from
  function carrySideOf(rider) {
    return rider.carrySide ?? (rider.team === TEAM.blue ? -1 : 1);
  }

  function approachClamp(current = 0, goal, dt) {
    return current + (goal - current) * (1 - Math.exp(-CLAMP_RATE * dt));
  }

  // How firmly the serke sits under the holder's leg; a throw draws it out
  function serkeClampOf(rider) {
    return (rider.serkeClamp ?? 0) * (1 - (rider.throwWindup ?? 0));
  }

  // How far the rider should lean out of the saddle right now: 0 sitting, 1 hanging down to the ground
  function targetLean(rider, mountedContest) {
    const contest = kokpar.contest;
    if (contest.lifter === rider) return 1;
    if (contest.active && contest.fighters?.includes(rider)) return 0.22;
    if (mountedContest && isMountedContestParticipant(rider)) return 0.3 + (rider.tugEffort ?? 0) * 0.15;
    if (kokpar.holder === rider) {
      return Math.max(CARRY_LEAN * (1 - serkeClampOf(rider)), clamp((rider.pickupPose ?? 0) * 1.1 - 0.2, 0, 1));
    }
    if (kokpar.holder || kokpar.flightTeam || contest.active || rider.staggerTime > 0) return 0;

    // Riding up to a loose serke: go down in advance, so that the hand is there in time
    const wantsIt = rider.human ? actionHeldForRider(rider) : rider.aiRole === "pickup";
    if (!wantsIt || (match.duelMode && !match.duelRiders.has(rider))) return 0;
    const approach = clamp(1 - (distance2D(rider, kokpar) - GRAB_RADIUS) / LEAN_APPROACH_DISTANCE, 0, 1);
    return Math.max(approach * 0.75, clamp((rider.reach ?? 0) + 0.4, 0, 1) * approach);
  }

  function updateRiderLean(rider, mountedContest, dt) {
    const rig = rider.group.userData.riderRig;
    if (!rig) return;

    const goal = targetLean(rider, mountedContest);
    const current = rider.leanPose ?? 0;
    if (kokpar.holder === rider) {
      rider.leanSide = carrySideOf(rider);
    } else if (current < 0.12) {
      const forward = forwardVector(rider);
      const sideways = -forward.z * (kokpar.x - rider.x) + forward.x * (kokpar.z - rider.z);
      rider.leanSide = sideways >= 0 ? 1 : -1;
    }
    rider.leanPose = current + (goal - current) * (1 - Math.exp(-LEAN_RATE * dt));

    const holding = kokpar.holder === rider;
    riderReachTarget.set(0, SERKE_GRIP_HEIGHT, 0);
    if (holding) riderReachTarget.applyEuler(kokpar.mesh.rotation);
    riderReachTarget.add(kokpar.mesh.position);
    if (!holding) rider.serkeClamp = approachClamp(rider.serkeClamp, 0, dt);
    const followThrough = holding ? 0 : clamp(rider.throwPose ?? 0, 0, 1);
    const side = rider.leanSide ?? 1;
    const reach = Math.max(clamp(rider.leanPose * (goal > 0 ? 5 : 2), 0, 1), followThrough, holding ? HOLD_REACH : 0);
    const whipArm = stepWhip(rig, {
      carrying: holding,
      side,
      reach,
      sprinting: match.phase === "live" && Boolean(rider.sprinting),
      speedRatio: Math.hypot(rider.vx, rider.vz) / Math.max(rider.maxSpeed, 1),
      human: rider.human,
      dt,
      onStrike: rider === player ? feedback.whip : undefined
    });
    poseRiderRig(rig, {
      side,
      lean: rider.leanPose,
      reach,
      whipArm,
      legClamp: serkeClampOf(rider),
      swing: followThrough - (holding ? rider.throwWindup ?? 0 : 0),
      targetWorld: riderReachTarget
    });
    swingLash(rig, dt);
  }

  function poseSerke(time, dt) {
    const { mesh, holder } = kokpar;
    mesh.rotation.order = "YXZ"; // heading first, so that the tilt stays along the horse's side

    if (holder) {
      const clamped = serkeClampOf(holder);
      const loosely = 1 - clamped;
      const follow = 1 - Math.exp(-SERKE_LIFT_RATE * dt);
      const heading = -holder.rotation;
      mesh.rotation.y += angleDelta(heading, mesh.rotation.y) * follow;
      mesh.rotation.x += angleDelta(loosely * (-0.2 + Math.sin(time * 6) * 0.08), mesh.rotation.x) * follow;
      mesh.rotation.z += angleDelta(clamped * CLAMP.tilt + loosely * Math.sin(time * 7.5) * 0.16, mesh.rotation.z) * follow;
      // Mirrored on the left, so that the leg fits over it the same way on both sides
      mesh.scale.set(1.1, 1.1, 1.1 * lerp(1, CLAMP.thickness, clamped) * carrySideOf(holder));
      return;
    }

    mesh.rotation.y += (1.2 + Math.hypot(kokpar.vx, kokpar.vz) * 0.12) * dt;
    if (kokpar.flightTeam) {
      mesh.rotation.x += 0.12;
      mesh.rotation.z += 0.18;
    } else {
      mesh.rotation.x = 0;
      mesh.rotation.z = 0;
    }
    mesh.scale.setScalar(kokpar.flightTeam ? 1.06 : 1);
  }

  function syncMeshes(time, dt) {
    const mountedContest = kokpar.contest.active && kokpar.contest.mode === "mounted";
    const contestParticipants =
      kokpar.contest.active
        ? new Set(
            mountedContest
              ? [kokpar.contest.holder, kokpar.contest.challenger].filter(Boolean)
              : contestCandidates()
          )
        : new Set();

    riders.forEach((rider) => {
      const speed = Math.hypot(rider.vx, rider.vz);
      const speedRatio = clamp(speed / Math.max(rider.maxSpeed, 1), 0, 1);

      const gaitPhase = rider.gaitPhase ?? time * (GAIT_PHASE_MIN_RATE + speed * GAIT_PHASE_SPEED_RATE);
      const idleBlend = clamp(1 - speedRatio / 0.16, 0, 1);
      const trotBlend = clamp(1 - Math.abs(speedRatio - 0.42) / 0.34, 0, 1);
      const gallopBlend = clamp((speedRatio - 0.46) / 0.46, 0, 1);

      const mixer = rider.group.userData.mixer;
      if (mixer && dt) {
        const walkAction = rider.group.userData.walkAction;
        const gallopAction = rider.group.userData.gallopAction;
        if (walkAction && gallopAction) {
          const ts = 0.4 + speedRatio * 1.6;
          walkAction.setEffectiveWeight(1 - gallopBlend);
          gallopAction.setEffectiveWeight(gallopBlend);
          walkAction.setEffectiveTimeScale(ts);
          gallopAction.setEffectiveTimeScale(ts);
        } else {
          mixer.timeScale = 0.3 + speedRatio * speedRatio * 3.7;
        }
        mixer.update(dt);
      }

      const riderMixer = rider.group.userData.riderMixer;
      if (riderMixer && dt) {
        const riderWalkAction = rider.group.userData.riderWalkAction;
        const riderRunAction = rider.group.userData.riderRunAction;
        const ts = Math.max(0.3, speedRatio * 2.0);
        if (riderWalkAction) { riderWalkAction.setEffectiveWeight(1 - gallopBlend); riderWalkAction.setEffectiveTimeScale(ts); }
        if (riderRunAction) { riderRunAction.setEffectiveWeight(gallopBlend); riderRunAction.setEffectiveTimeScale(ts); }
        riderMixer.update(dt);
      }

      const stopPose = clamp(rider.stopPose ?? 0, 0, 1);
      const turnPose = clamp(rider.turnPose ?? 0, 0, 1);
      const idleBreath = Math.sin(time * 2.2 + rider.aiPhase) * idleBlend;
      const isGlbHorse = !!rider.group.userData.mixer;
      const walkWave = Math.max(0, Math.sin(gaitPhase * 2));
      const gallopWave = Math.pow(Math.max(0, Math.sin(gaitPhase * 1.5 + 0.3)), 1.6);
      const bounceWave = walkWave * (1 - gallopBlend) + gallopWave * gallopBlend;
      const gaitBounce = isGlbHorse ? 0 : bounceWave * (0.03 + trotBlend * 0.07 + gallopBlend * 0.13);
      const bob = isGlbHorse ? 0 : idleBreath * 0.026 + gaitBounce - stopPose * 0.035;
      const bodyCheckState = contactSystem.bodyCheckPose(rider);
      const bodyCheckPose = Math.max(bodyCheckState.drive, bodyCheckState.windup * 0.7);
      const bodyCheckRecoveryPose = Math.max(bodyCheckState.recovery, bodyCheckState.impact);
      // Pushed over by a hit and back again, or leaning on the horse alongside
      const impactRoll = (rider.impactLean ?? 0) * Math.sin(bodyCheckState.impact * Math.PI) * IMPACT_ROLL;
      const pressRoll = rider.pressTime > 0 ? (rider.pressLean ?? 0) * PRESS_ROLL : 0;
      rider.contactRoll = lerp(rider.contactRoll ?? 0, impactRoll + pressRoll, 1 - Math.exp(-CONTACT_ROLL_RATE * (dt || 0)));
      const stride = gaitPhase + rider.aiPhase * 0.12;
      const legs = rider.group.userData.legs ?? [];
      const horseBody = rider.group.userData.body;
      const horseHead = rider.group.userData.head;
      const tail = rider.group.userData.tail;
      const arms = rider.group.userData.arms ?? [];
      const upperBody = rider.group.userData.upperBody ?? [];
      const inContest = contestParticipants.has(rider);
      const reachSide = rider.team === TEAM.blue ? -1 : 1;
      const pickupPose = clamp(
        Math.max(rider.pickupPose ?? 0, inContest && kokpar.contest.active && !mountedContest ? 1 : 0),
        0,
        1.2
      );
      const tugPose = inContest && mountedContest ? 1 : 0;
      const pullPose = clamp(Math.max(rider.pullPose ?? 0, tugPose * (0.72 + (rider.tugEffort ?? 0) * 0.32)), 0, 1.25);
      const throwPose = rider.throwPose ?? 0;
      const throwSide = rider.team === TEAM.blue ? -1 : 1;
      const posePower = inContest ? clamp(contestPowerForRider(rider), 0, 1.25) : 0;

      rider.group.position.set(rider.x, Math.max(0, bob), rider.z);
      rider.group.rotation.order = 'YXZ';
      rider.group.rotation.y = -rider.rotation;
      rider.group.rotation.x = rider.contactRoll;
      rider.group.rotation.z =
        (rider.lean ?? 0) -
        bodyCheckPose * 0.09 +
        turnPose * Math.sign(rider.lean || reachSide) * 0.08;
      updateRiderLean(rider, mountedContest, dt);

      if (horseBody) {
        horseBody.position.y =
          (rider.group.userData.bodyBaseY ?? horseBody.position.y) +
          idleBreath * 0.025 +
          gallopBlend * Math.sin(gaitPhase * 2.05) * 0.055 -
          stopPose * 0.04;
        horseBody.rotation.x =
          (rider.group.userData.bodyBaseRotationX ?? 0) +
          gallopBlend * Math.sin(gaitPhase * 2.05 + 0.4) * 0.035 -
          stopPose * 0.055;
        horseBody.rotation.z =
          (rider.group.userData.bodyBaseRotationZ ?? horseBody.rotation.z) +
          turnPose * Math.sign(rider.lean || 1) * 0.045;
      }

      if (horseHead) {
        horseHead.position.y =
          (rider.group.userData.headBaseY ?? horseHead.position.y) +
          idleBreath * 0.035 +
          speedRatio * Math.sin(gaitPhase * 1.8 + 0.35) * 0.055 -
          stopPose * 0.04;
        horseHead.rotation.x =
          (rider.group.userData.headBaseRotationX ?? 0) -
          stopPose * 0.14 +
          speedRatio * Math.sin(gaitPhase * 1.4) * 0.055;
        horseHead.rotation.z =
          (rider.group.userData.headBaseRotationZ ?? 0) +
          turnPose * Math.sign(rider.lean || 1) * 0.08;
      }

      legs.forEach((leg) => {
        const phase = stride + leg.phase;
        const isFront = (leg.baseX ?? 0) > 0;
        const isLeft = (leg.baseZ ?? 0) > 0;
        const walkSwing = Math.sin(phase * 0.85) * clamp(speedRatio * 2.6, 0, 0.34);
        const trotSwing = Math.sin(phase * 1.08) * trotBlend * 0.36;
        const gallopSwing = Math.sin(phase * 1.38 + (isFront ? 0.35 : -0.2)) * gallopBlend * 0.58;
        const swing = walkSwing + trotSwing + gallopSwing;
        const lift =
          Math.max(0, Math.cos(phase)) * clamp(speedRatio * 1.1, 0, 0.44) +
          Math.max(0, Math.sin(phase * 1.38 + (isFront ? 0.5 : -0.4))) * gallopBlend * 0.2;
        const stopBrace = stopPose * (isFront ? -0.28 : 0.18);
        const turnBrace = turnPose * (isLeft ? -0.12 : 0.12);

        leg.mesh.rotation.z = leg.baseRotationZ + swing + stopBrace + turnBrace;
        leg.mesh.rotation.x =
          leg.baseRotationX +
          Math.sin(phase + 0.45) * (0.03 + speedRatio * 0.09) +
          gallopBlend * Math.sin(phase * 1.2) * 0.08;
        leg.mesh.position.y = leg.baseY + lift * 0.16 - stopPose * (isFront ? 0.04 : 0);

        if (leg.wrap) {
          leg.wrap.rotation.z = leg.mesh.rotation.z;
          leg.wrap.rotation.x = leg.mesh.rotation.x;
          leg.wrap.position.y = leg.baseWrapY + lift * 0.11 - stopPose * (isFront ? 0.025 : 0);
        }
      });

      if (tail) {
        tail.rotation.x =
          rider.group.userData.tailBaseRotationX +
          Math.sin(time * 2.6 + rider.aiPhase) * idleBlend * 0.035 +
          Math.sin(gaitPhase * 0.9) * speedRatio * 0.075 -
          stopPose * 0.04;
        tail.rotation.z = rider.group.userData.tailBaseRotationZ + speedRatio * 0.16 + turnPose * 0.08;
      }

      upperBody.forEach((part) => {
        const tugDirection =
          mountedContest && rider === kokpar.contest.challenger
            ? 1
            : mountedContest && rider === kokpar.contest.holder
              ? -0.45
              : 0;

        part.mesh.rotation.x =
          part.baseRotationX -
          pickupPose * (0.58 + posePower * 0.06) -
          pullPose * 0.12 -
          bodyCheckPose * 0.14 -
          bodyCheckRecoveryPose * 0.08 -
          throwPose * 0.1;
        part.mesh.rotation.z =
          part.baseRotationZ +
          reachSide * pickupPose * 0.30 +
          pullPose * tugDirection * 0.12 +
          bodyCheckPose * 0.08 +
          bodyCheckRecoveryPose * 0.06 +
          throwPose * throwSide * 0.1;
        part.mesh.position.y = part.baseY - pickupPose * 0.44 - pullPose * 0.03 + throwPose * 0.03;
      });

      arms.forEach((arm) => {
        const tugDirection =
          mountedContest && rider === kokpar.contest.challenger
            ? 1
            : mountedContest && rider === kokpar.contest.holder
            ? -0.35
            : 0;
        const isThrowingArm = arm.side === throwSide;
        const isReachArm = arm.side === reachSide;

        arm.mesh.rotation.z =
          arm.baseRotationZ +
          pickupPose * (isReachArm ? 0.78 + posePower * 0.18 : 0.22) +
          pullPose * (isReachArm ? 0.56 + posePower * 0.12 : 0.24) +
          bodyCheckPose * 0.24 +
          bodyCheckRecoveryPose * 0.12 +
          throwPose * (isThrowingArm ? 0.92 : 0.2);
        arm.mesh.rotation.x =
          arm.baseRotationX +
          arm.side * pickupPose * (isReachArm ? 0.52 : 0.18) +
          arm.side * pullPose * tugDirection * 0.42 +
          arm.side * bodyCheckPose * 0.18 +
          throwPose * (isThrowingArm ? -throwSide * 0.5 : arm.side * 0.1);
        arm.mesh.position.y =
          arm.baseY -
          pickupPose * (isReachArm ? 0.28 : 0.08) -
          pullPose * 0.04 +
          throwPose * (isThrowingArm ? 0.18 : 0.02);
      });

      if (rider.contestMarker) {
        const isLeader = kokpar.contest.leader === rider;

        rider.contestMarker.visible = inContest;
        if (inContest) {
          const pulse = Math.sin(time * 8.4 + rider.aiPhase) * 0.05;
          const power = contestPowerForRider(rider);
          const markerScale = (isLeader ? 1.16 : 0.98) + power * 0.12 + pulse;

          rider.contestMarker.position.set(rider.x, 0.16, rider.z);
          rider.contestMarker.userData.ring.scale.setScalar(markerScale);
          rider.contestMarker.userData.ring.material.opacity = isLeader ? 0.92 : 0.58;
          rider.contestMarker.userData.leaderDot.visible = isLeader;
          rider.contestMarker.userData.leaderDot.scale.setScalar(1 + Math.sin(time * 11) * 0.12);
        }
      }

      updateRiderRoleMarker(rider, riderRoleMarkerState(rider, inContest), time);

      if (rider.groundMarker) {
        rider.groundMarker.visible = true;
        rider.groundMarker.position.set(rider.x, 0.06, rider.z);
        const pulse = 0.92 + Math.sin(time * 4.5) * 0.07;
        rider.groundMarker.scale.setScalar(pulse);
        rider.groundMarker.userData.ring.material.opacity = 0.75 + Math.sin(time * 4.5) * 0.18;
        rider.groundMarker.userData.disc.material.opacity = 0.18 + Math.sin(time * 4.5 + 1) * 0.08;
      }

      if (rider.arrowMarker) {
        const bob = Math.sin(time * 3.2) * 0.14;
        rider.arrowMarker.visible = true;
        rider.arrowMarker.position.set(rider.x, PLAYER_ARROW_HEIGHT + bob, rider.z);
        rider.arrowMarker.quaternion.copy(camera.quaternion);
        // Grows with distance to stay readable from the far cameras
        rider.arrowMarker.scale.setScalar(clamp(camera.position.distanceTo(rider.arrowMarker.position) / 43, 0.6, 1.25));
        rider.arrowMarker.userData.fill.material.color.set(kokpar.holder === rider ? "#ffc928" : "#ffffff");
      }
    });

    updateBodyCheckImpactMarker(time);

    const carriedHeight = kokpar.holder ? kokpar.y + Math.sin(time * 8.5) * 0.06 * (1 - serkeClampOf(kokpar.holder)) : kokpar.y;

    // kokpar.x/z already carry the physics side-offset from the holder (set in update loop)
    // When it changes hands the serke travels to the new rider instead of jumping there
    if (kokpar.holder !== serkeShownHolder) {
      if (kokpar.holder) serkeOffset.copy(kokpar.mesh.position).sub(serkeRestPosition.set(kokpar.x, carriedHeight, kokpar.z));
      else serkeOffset.set(0, 0, 0);
      serkeShownHolder = kokpar.holder;
    }
    serkeOffset.multiplyScalar(Math.exp(-SERKE_LIFT_RATE * (dt || 0)));
    const reaching = kokpar.holder || kokpar.flightTeam
      ? 0
      : kokpar.contest.lifter ? kokpar.contest.lift : clamp(Math.max(...riders.map((rider) => rider.reach ?? 0)), 0, 1);
    kokpar.mesh.position.set(kokpar.x, carriedHeight + reaching * SERKE_LIFT_HEIGHT, kokpar.z).add(serkeOffset);
    poseSerke(time, dt);

    // Glow: bright pulse when loose, dim when opponent holds, off when player holds
    {
      const heldByPlayer = Boolean(kokpar.holder?.human);
      const loose = !kokpar.holder && !kokpar.flightTeam;
      const targetIntensity = heldByPlayer ? 0 : loose ? 4.0 + Math.sin(time * 4.5) * 1.2 : 1.8;
      serkeGlowLight.intensity += (targetIntensity - serkeGlowLight.intensity) * Math.min(1, dt * 6);
      serkeGlowLight.color.set(loose ? 0xffe888 : 0xff9944);
      serkeGlowLight.position.set(kokpar.mesh.position.x, kokpar.mesh.position.y + 1.2, kokpar.mesh.position.z);

      // Ground ring + floating label: show when player does NOT hold the serke
      if (heldByPlayer) {
        serkeHighlight.visible = false;
      } else {
        serkeHighlight.visible = true;
        serkeHighlight.position.set(kokpar.mesh.position.x, 0.06, kokpar.mesh.position.z);
        // Pulse ring opacity
        const pulse = 0.55 + Math.sin(time * 3.5) * 0.15;
        serkeHighlight.userData.ring.material.opacity = pulse;
        serkeHighlight.userData.disc.material.opacity = pulse * 0.22;
        // Label: distance from player to serke
        const dist = Math.hypot(kokpar.x - player.x, kokpar.z - player.z);
        updateSerkeLabel(serkeHighlight, dist);
      }
    }

    carryStrap.visible = Boolean(kokpar.holder);
    if (kokpar.holder) {
      const holder = kokpar.holder;
      const forward = forwardVector(holder);
      const side = { x: -forward.z, z: forward.x };
      const carrySide = carrySideOf(holder);

      carryStrapStart.set(
        holder.x + forward.x * 0.25 + side.x * carrySide * 0.58,
        4.8,
        holder.z + forward.z * 0.25 + side.z * carrySide * 0.58
      );
      carryStrapEnd.set(kokpar.x, carriedHeight, kokpar.z);
      carryStrapDirection.subVectors(carryStrapEnd, carryStrapStart);

      const strapLength = carryStrapDirection.length();
      if (strapLength > 0.001) {
        carryStrap.position.copy(carryStrapStart).addScaledVector(carryStrapDirection, 0.5);
        carryStrap.scale.set(1, strapLength, 1);
        carryStrap.quaternion.setFromUnitVectors(carryStrapAxis, carryStrapDirection.normalize());
      }
    }

    const tugChallenger = mountedContest ? kokpar.contest.challenger : null;
    contestTugStrap.visible = Boolean(tugChallenger && kokpar.holder);
    if (contestTugStrap.visible) {
      const challengerForward = forwardVector(tugChallenger);
      const challengerSide = { x: -challengerForward.z, z: challengerForward.x };
      const tugSide = tugChallenger.team === TEAM.blue ? -1 : 1;

      tugStrapStart.set(
        tugChallenger.x + challengerForward.x * 0.3 + challengerSide.x * tugSide * 0.5,
        4.8,
        tugChallenger.z + challengerForward.z * 0.3 + challengerSide.z * tugSide * 0.5
      );
      tugStrapEnd.set(kokpar.x, carriedHeight, kokpar.z);
      tugStrapDirection.subVectors(tugStrapEnd, tugStrapStart);

      const tugLength = tugStrapDirection.length();
      if (tugLength > 0.001) {
        const holderSign = kokpar.contest.holder.team === TEAM.blue ? 1 : -1;
        const challengerAdvantage = clamp(-kokpar.contest.progress * holderSign, 0, 1);
        const effort = tugChallenger.tugEffort ?? 0;
        const tensionWidth = 1 + challengerAdvantage * 0.72 + effort * 0.5 + Math.sin(time * 13) * 0.04;

        contestTugStrap.position.copy(tugStrapStart).addScaledVector(tugStrapDirection, 0.5);
        contestTugStrap.scale.set(tensionWidth, tugLength, tensionWidth);
        contestTugStrap.quaternion.setFromUnitVectors(carryStrapAxis, tugStrapDirection.normalize());
        contestTugStrap.material.color.set(tugChallenger.team === TEAM.blue ? COLORS.blueAlt : COLORS.red);
        contestTugStrap.material.opacity = 0.58 + challengerAdvantage * 0.22 + effort * 0.15;
      }
    }

    if (mountedContest) {
      updateMountedTensionGuide(time);
    } else {
      mountedTensionGuide.visible = false;
    }

    contestIndicator.visible = kokpar.contest.active;
    if (kokpar.contest.active) {
      const progress = clamp(kokpar.contest.progress, -1, 1);
      const leaderColor = progress >= 0 ? COLORS.blue : COLORS.red;

      contestIndicator.position.set(kokpar.x, 2.5, kokpar.z);
      contestIndicator.scale.setScalar(1 + Math.sin(time * 7.5) * 0.04);
      contestIndicator.userData.marker.position.x = progress * 1.52;
      contestIndicator.userData.marker.material.color.set(leaderColor);
      contestIndicator.userData.ring.material.color.set(leaderColor);
      contestIndicator.userData.leaderBeam.material.color.set(leaderColor);
      contestIndicator.userData.leaderBeam.scale.setScalar(1 + Math.abs(progress) * 0.22);
      contestIndicator.rotation.y = 0;
    } else {
      riders.forEach((rider) => {
        if (rider.contestMarker) rider.contestMarker.visible = false;
      });
      contestIndicator.scale.setScalar(1);
    }

    updateThrowPreview(time);
  }


  function resize() {
    const w = container.offsetWidth;
    const h = container.offsetHeight;
    renderer.setSize(w, h, false);
    if (composer) composer.setSize(w, h);
    dustSystem.setViewportHeight(renderer.domElement.height);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  }

  // Maps physical key codes to game key names — layout-independent (fixes Russian/Kazakh keyboard)
  const KEY_CODE_MAP = {
    KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d",
    ArrowUp: "arrowup", ArrowDown: "arrowdown",
    ArrowLeft: "arrowleft", ArrowRight: "arrowright",
    Space: " ", KeyR: "r", KeyC: "c", KeyE: "e",
  };
  function resolveKey(event) {
    return KEY_CODE_MAP[event.code] ?? event.key.toLowerCase();
  }

  function onKeyDown(event) {
    feedback.prime();
    const key = resolveKey(event);
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    if (key === "r" && !isOnline) restart();
    if (key === "c" && !event.repeat) {
      cycleCameraMode();
      keys.delete(key);
      return;
    }
    if (key === "e" && !event.repeat) {
      playerBodyCheck();
      keys.delete(key);
      return;
    }
    if (key === " " && !event.repeat) {
      processRhythmTap();
      if (kokpar.holder === player) {
        if (startThrowCharge(player)) {
          keys.delete(key);
          return;
        }
      }
    }
    if (key === " " && kokpar.throwCharging) {
      keys.delete(key);
      return;
    }
    keys.add(key);
  }

  function onKeyUp(event) {
    const key = resolveKey(event);
    if (key === " " && releaseThrowCharge(player)) {
      keys.delete(key);
      return;
    }
    keys.delete(key);
  }

  const qualityGovernor = createQualityGovernor(qualityLevels, (nextQuality) => {
    quality = nextQuality;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, quality.pixelRatio);
    renderer.setPixelRatio(pixelRatio);
    composer?.setPixelRatio(pixelRatio);
    if (bloomPass) bloomPass.enabled = Boolean(quality.bloom);
    resize();
  });

  function renderScene() {
    if (composer && quality.composer) composer.render();
    else renderer.render(scene, camera);
  }

  const cameraRight = new THREE.Vector3();

  function updateAmbientAudio(dt) {
    const riding = !match.over && !isSpectator ? player : null;
    // The camera is high above, so the ears are the player's own
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    updateHoofbeats(dt, riders, riding, riding ?? kokpar, cameraRight);
    if (!match.over) updateHorseVoices(dt);

    // The crowd warms up as the serke nears a goal and during a contest
    let excitement = 0.4;
    if (match.phase === "goal") excitement = 1;
    else if (match.phase === "live" && !match.over) {
      if (kokpar.contest.active) excitement = 0.7;
      else if (kokpar.holder) excitement = 0.4 + 0.45 * clamp(1 - goalDistanceFor(kokpar.holder) / 45, 0, 1);
    }
    setCrowdIntensity(excitement);
    arenaPresentation.setExcitement(excitement);
  }

  function frame(now) {
    if (isDestroyed) return;

    if (isPaused) {
      renderScene();
      animationFrame = requestAnimationFrame(frame);
      return;
    }

    readGamepad();

    const rawDt = clamp((now - lastFrameTime) / 1000, 0, 0.033);
    if (assetsLoaded) qualityGovernor.sample(now - lastFrameTime);
    const dt = rawDt * timeScale();
    const time = now / 1000;
    lastFrameTime = now;

    if (!assetsLoaded) {
      renderScene();
      animationFrame = requestAnimationFrame(frame);
      return;
    }

    if (isOnlineGuest) {
      updateGuestMatch(dt, time);
    } else if (!match.over) {
      if (isOnline) net.watchPlayers();
      if (match.phase === "countdown") {
        if (!match.duelMode) {
          updateStartLaneMovement(dt, time);
          contactSystem.resolveRiderCollisions();
          riders.forEach(keepRiderInStartLane);
        }

        if (!match.waiting) match.countdown -= dt;
        tickCountdown();
        if (match.countdown <= 0) {
          startRound();
        }
      } else if (match.phase === "goal") {
        updateGoalCelebration(dt);
      } else {
        if (isTraining) {
          match.time += dt;
        } else {
          match.time -= dt;
          if (match.time <= 0) {
            match.time = 0;
            finishMatch();
          }
        }
        if (!match.over) {
          if (kokpar.holder?.team === "blue") match.blueHoldSec += dt;
          else if (kokpar.holder?.team === "red") match.redHoldSec += dt;
        }
        updateThrowCharge(dt);

        updateRiderMovement(dt, time);
        contactSystem.resolveRiderCollisions(dt);
        updateKokpar(dt);
      }
    } else {
      coastRiders(dt);
    }

    match.messageTime = Math.max(0, match.messageTime - dt);
    syncMeshes(time, dt);
    updateMatchCommentary();
    updateStadiumPresentation();
    arenaPresentation.update(dt, time);
    updateCamera(dt);

    // Dust particles
    dustSystem.update(dt, riders);

    updateAmbientAudio(dt);
    renderScene();

    if (player.rhythmFeedback) {
      player.rhythmFeedbackAge = (player.rhythmFeedbackAge ?? 0) + rawDt;
      if (player.rhythmFeedbackAge > 0.45) player.rhythmFeedback = null;
    }
    publishHud();
    animationFrame = requestAnimationFrame(frame);
  }

  function tickCountdown() {
    const countdownInt = Math.ceil(clamp(match.countdown, 0, ROUND_COUNTDOWN_SECONDS));
    if (match.waiting || countdownInt === match.lastCountdownInt || countdownInt < 1) return;
    feedback.countdown(countdownInt);
    match.lastCountdownInt = countdownInt;
  }

  /* Online: see netMatch.js */

  function askHostToThrow(rider, power) {
    if (kokpar.holder !== rider || rider.throwCooldown > 0) return false;
    net.countAction("throws", [power, rider.x, rider.z, rider.rotation].map((value) => Math.round(value * 1000) / 1000));
    rider.throwCooldown = 0.8;
    rider.throwPose = Math.max(rider.throwPose ?? 0, 1.25);
    feedback.throw();
    showMessage("Бросок!", "", 0.7);
    return true;
  }

  // The guest never decides anything: no pickups, fights or goals of its own
  function updateGuestMatch(dt, time) {
    if (!net.isSynced() || match.hostAway) return;
    net.smooth(dt);

    if (match.over || match.phase === "goal") {
      coastRiders(dt);
    } else if (match.phase === "countdown") {
      updateStartLaneMovement(dt, time);
      if (!match.waiting) match.countdown = Math.max(0.01, match.countdown - dt);
      tickCountdown();
    } else {
      match.time = Math.max(0, match.time - dt);
      updateThrowCharge(dt);
      updateRiderMovement(dt, time);
    }

    if (kokpar.contest.active) kokpar.contest.time += dt;
    if (kokpar.holder) {
      carrySerke(kokpar.holder, dt);
      if (kokpar.contest.active && kokpar.contest.mode === "mounted") pullSerkeDuringMountedContest(kokpar.holder);
    } else if (kokpar.flightTeam) {
      stepFlight(kokpar, dt);
      kokpar.y = Math.max(kokpar.y, LOOSE_SERKE_HEIGHT);
    }
  }

  const net = createNetMatch({
    riders,
    kokpar,
    match,
    player,
    isGuest: isOnlineGuest,
    people: roster.map((entry) => ({ id: entry.id, rider: riders[entry.index] })),
    hooks: {
      remoteTap: tugTap,
      remoteBodyCheck: (rider) => contactSystem.startBodyCheck(rider),
      remoteThrow(rider, power, pose) {
        const { x, z, rotation } = rider;
        if (pose) Object.assign(rider, pose);
        attemptThrow(rider, true, power);
        Object.assign(rider, { x, z, rotation });
      },
      playerLost: (rider) => showMessage(`${rider.name}: нет связи`, "Пока за него играет компьютер.", 2.5),
      playerBack: (rider) => showMessage(`${rider.name} снова в игре`, "", 1.6),
      hostAway(away) {
        if (away) resetThrowCharge();
      },
      restarted() {
        emitMatchEvent("match_restarted");
        restart();
      },
      newRound(isOut) {
        const goalTeam = match.goalTeam;
        resetPositions();
        if (isOut) {
          feedback.outOfBounds();
          beginCountdown("Аут", "Серке в центре. Остальные ждут рядом, но не заходят в круг.", "Аут. Подбор через");
        } else if (goalTeam) {
          beginCountdown(goalTeam === TEAM.blue ? "Гол! Синие забили" : "Гол! Красные забили", "Новый розыгрыш после свистка.");
        } else {
          beginCountdown();
        }
      },
      roundStarted: startRound,
      goal(team, scorer) {
        feedback.goal(gameSettings.goalType === "kazan");
        match.phase = "goal";
        match.goalTeam = team;
        match.goalScorer = scorer;
        if (scorer?.human) match.playerGoals += 1;
        resetThrowCharge();
        clearContest();
        announceGoal(team);
      },
      contestStarted() {
        feedback.contest();
        if (isContestParticipant(player)) showMessage(kokpar.contest.mode === "mounted" ? "Серке тянут!" : "Борьба за серке", "Жми действие в ритм.", 1.1);
      },
      contestEnded: clearContest,
      serkeChanged(before, fight) {
        const { holder } = kokpar;
        const fighters = fight ? [fight.holder, fight.challenger, ...(fight.fighters ?? [])] : [];
        const ended = fight && !kokpar.contest.active;
        if (ended && fighters.includes(player) && player.human && holder) {
          if (holder === player) match.playerContestsWon += 1;
          else if (fighters.includes(holder)) match.playerContestsLost += 1;
        }
        if (holder && holder !== before.holder) {
          const stolen = Boolean(before.holder);
          riders.forEach((rider) => { rider.reach = 0; });
          feedback.pickup(holder.team, stolen || Boolean(fight), holder === player);
          if (holder === player && player.human) {
            if (stolen) match.playerSteals += 1;
            // The button that won the serke must not throw it away at once
            player.throwCooldown = Math.max(player.throwCooldown ?? 0, 0.6);
          }
          showMessage(
            holder.human ? (stolen ? "Ты вырвал серке!" : "Кокпар у тебя") : `${holder.name} ${stolen ? "вырвал" : "поднял"} серке`,
            "",
            1.4
          );
        } else if (ended && holder && holder === before.holder && fighters.includes(player)) {
          showMessage(holder === player ? "Ты удержал серке" : `${holder.name} удержал серке`, "", 1.2);
        } else if (!holder && before.holder && kokpar.flightTeam && before.holder !== player) {
          feedback.throw();
        } else if (!holder && before.holder && !kokpar.flightTeam) {
          feedback.impact(true);
          showMessage("Серке выбит!", "Он снова на земле.", 1.4);
        } else if (!holder && before.flightTeam && !kokpar.flightTeam) {
          feedback.serkeLanded();
          if (!before.passTarget) feedback.miss();
          if (before.scorer?.human) showMessage("Мимо", "Серке упал на поле. Можно бороться за подбор.", 1.2);
        }
      },
      finished: finishMatch
    }
  });
  if (isOnline) match.waiting = isOnlineGuest || roster.length > 1;

  function getLocalPlayerInput() {
    let ax = touchInput.x ?? 0;
    let az = touchInput.z ?? 0;
    if (keys.has("arrowleft") || keys.has("a")) ax -= 1;
    if (keys.has("arrowright") || keys.has("d")) ax += 1;
    if (keys.has("arrowup") || keys.has("w")) az -= 1;
    if (keys.has("arrowdown") || keys.has("s")) az += 1;

    let dx = 0, dz = 0;
    const len = Math.hypot(ax, az);
    if (len > 0.05) {
      const fwd = _inputFwdVec;
      camera.getWorldDirection(fwd);
      const fl = Math.hypot(fwd.x, fwd.z) || 1;
      const fx = fwd.x / fl, fz = fwd.z / fl;
      dx = (-fz * ax - fx * az);
      dz = (fx * ax - fz * az);
      const dlen = Math.hypot(dx, dz) || 1;
      const strength = clamp(len, 0, 1);
      dx *= strength / dlen;
      dz *= strength / dlen;
    }

    return {
      x: Math.round(dx * 100) / 100,
      z: Math.round(dz * 100) / 100,
      action: keys.has(" ") || Boolean(touchInput.action),
      throwCharge: kokpar.throwCharging ? Math.round(kokpar.throwCharge * 100) / 100 : 0
    };
  }

  // rAF stops in a hidden tab, but the looping crowd would keep playing
  function syncAudioPause() {
    setAudioPaused(isPaused || document.hidden);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  window.addEventListener("keydown", onKeyDown, { passive: false });
  window.addEventListener("keyup", onKeyUp);
  document.addEventListener("visibilitychange", syncAudioPause);
  // iPhones start sound only when a finger is lifted
  window.addEventListener("touchend", feedback.prime, { passive: true });

  resize();
  updateStadiumPresentation();
  animationFrame = requestAnimationFrame(frame);

  return {
    assetsReadyPromise,
    restart,
    cycleCameraMode,
    setCameraMode,
    setVibration: feedback.setVibration,
    setTouchInput,
    getNetworkState: () => (assetsLoaded ? net.packState() : null),
    applyNetworkState: (state) => { if (assetsLoaded) net.applyState(state); },
    receiveNetworkInput: net.receiveInput,
    getNetworkInput: () => (assetsLoaded ? net.packInput(document.hidden ? { x: 0, z: 0, action: false, throwCharge: 0 } : getLocalPlayerInput()) : null),
    getLocalPlayerInput,
    setPaused(paused) {
      if (isOnline) return; // the others keep playing
      isPaused = paused;
      syncAudioPause();
      if (!paused) lastFrameTime = performance.now();
    },
    setFeedbackEnabled(enabled) {
      feedback.setEnabled(enabled);
      setAudioMuted(!enabled);
    },
    setSfxVolume(percent) {
      const nextVolume = clamp(percent / 100, 0, 1);
      setMasterVolume(nextVolume);
      feedback.setVolume(nextVolume);
    },
    destroy() {
      isDestroyed = true;
      resetTouchInput();
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("visibilitychange", syncAudioPause);
      window.removeEventListener("touchend", feedback.prime);
      feedback.destroy();
      dustSystem.dispose();
      arenaPresentation.dispose();
      destroyAudio();
      if (composer) composer.dispose();
      disposeObject3D(scene);
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    }
  };
}
