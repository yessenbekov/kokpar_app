import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { COLORS } from "./constants.js";
import { coatPresetById } from "./horseTypes.js";
import { horseTypeById } from "./horseTypes.js";
import { dressRider, tuckOldHelmet } from "./riderKit.js";
import { findRiderRig, rigRiderMesh } from "./riderRig.js";
import { applyHorseDetails, prepareHorseDetails } from "./horseDetails.js";

const MODEL_MANIFEST_URL = "./models/manifest.json";

const DEFAULT_MODEL_MANIFEST = {
  riderHorse: null,
  horse: null,
  rider: null,
  riderBlue: null,
  riderRed: null,
  serke: null,
  kazan: null
};

const TEAM_MATERIAL_TOKENS = ["uniform", "jersey", "shirt", "kit", "team", "saddleblanket", "blanket", "char"];
const HORSE_MATERIAL_TOKENS = ["horse", "coat", "body", "mane", "tail"];
const SERKE_MATERIAL_TOKENS = ["serke", "kokpar", "dummy", "hide"];
const LEG_KEYS = ["fl", "fr", "bl", "br"];

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

function normalizeDescriptor(entry) {
  if (!entry) return { path: null };
  if (typeof entry === "string") return { path: entry };
  return {
    path: entry.path ?? null,
    scale: entry.scale ?? 1,
    position: entry.position ?? [0, 0, 0],
    rotation: entry.rotation ?? [0, 0, 0]
  };
}

async function loadManifest() {
  try {
    const response = await fetch(MODEL_MANIFEST_URL, { cache: "no-cache" });
    if (!response.ok) return DEFAULT_MODEL_MANIFEST;

    return {
      ...DEFAULT_MODEL_MANIFEST,
      ...(await response.json())
    };
  } catch {
    return DEFAULT_MODEL_MANIFEST;
  }
}

function prepareScene(root) {
  root.traverse((node) => {
    if (!node.isMesh && !node.isSkinnedMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
  });
}

// The rider models sit with their legs inside the horse. Bends the legs outwards from the hip so the
// boots rest on its flanks, and tones down the baked glow that turned the boots pure white.
function seatRider(prototype) {
  if (!prototype) return prototype;
  prototype.scene.updateMatrixWorld(true);
  const staticMeshes = [];
  prototype.scene.traverse((node) => {
    if (!node.isMesh) return;
    if (node.material?.emissiveMap) node.material.emissiveIntensity = 0.35;
    // Exported as metal, which renders almost black where there is no environment map (mobile)
    if (node.material) node.material.metalness = 0;
    if (node.isSkinnedMesh) return;

    const source = node.geometry.attributes.position;
    const positions = new Float32Array(source.count * 3);
    const vertex = new THREE.Vector3();
    for (let i = 0; i < source.count; i += 1) {
      vertex.fromBufferAttribute(source, i).applyMatrix4(node.matrixWorld);
      const belowHip = 1 - THREE.MathUtils.smoothstep(vertex.y, -0.45, -0.08);
      const fromCenter = THREE.MathUtils.smoothstep(Math.abs(vertex.x), 0.03, 0.22);
      vertex.x += Math.sign(vertex.x) * 0.2 * belowHip * fromCenter;
      tuckOldHelmet(vertex);
      vertex.toArray(positions, i * 3);
    }
    staticMeshes.push(node);
    node.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    node.geometry.computeBoundingSphere();
    node.geometry.computeBoundingBox();
  });
  // Vertices are in model space now, so the meshes that replace them need no transform
  staticMeshes.forEach(rigRiderMesh);
  return prototype;
}

async function loadTeamRiderPrototype(entry) {
  if (!entry) return null;
  // Static model (path-based) — delegate to standard loader
  if (entry.path) return loadOptionalModel(entry);
  // Animated model (walk/run GLBs)
  if (!entry.walk) return null;
  const descriptor = {
    scale: entry.scale ?? 1,
    position: entry.position ?? [0, 0, 0],
    rotation: entry.rotation ?? [0, 0, 0]
  };
  try {
    const walkGltf = await gltfLoader.loadAsync(entry.walk);
    const scene = walkGltf.scene ?? walkGltf.scenes?.[0];
    if (!scene) return null;
    prepareScene(scene);
    const animations = [...(walkGltf.animations ?? [])];
    if (entry.run) {
      try {
        const runGltf = await gltfLoader.loadAsync(entry.run);
        animations.push(...(runGltf.animations ?? []));
      } catch (e) {
        console.warn(`Could not load run animation at ${entry.run}`, e);
      }
    }
    return { scene, animations, descriptor };
  } catch (error) {
    console.warn(`Could not load team rider at ${entry.walk}.`, error);
    return null;
  }
}

async function loadOptionalModel(entry) {
  const descriptor = normalizeDescriptor(entry);
  if (!descriptor.path) return null;

  try {
    const gltf = await gltfLoader.loadAsync(descriptor.path);
    const scene = gltf.scene ?? gltf.scenes?.[0];
    if (!scene) return null;

    prepareScene(scene);
    return {
      animations: gltf.animations ?? [],
      descriptor,
      scene
    };
  } catch (error) {
    console.warn(`Could not load GLB asset at ${descriptor.path}. Falling back to procedural mesh.`, error);
    return null;
  }
}

function cloneMaterials(root) {
  root.traverse((node) => {
    if (!node.isMesh && !node.isSkinnedMesh) return;

    if (Array.isArray(node.material)) {
      node.material = node.material.map((material) => material.clone());
    } else if (node.material) {
      node.material = node.material.clone();
    }
  });
}

function clonePrototype(prototype) {
  const clone = cloneSkeleton(prototype.scene);
  cloneMaterials(clone);
  prepareScene(clone);
  clone.userData.animations = prototype.animations;
  return clone;
}

function applyTransform(object, descriptor) {
  const scale = descriptor.scale ?? 1;
  if (Array.isArray(scale)) {
    object.scale.set(scale[0] ?? 1, scale[1] ?? 1, scale[2] ?? 1);
  } else {
    object.scale.setScalar(scale);
  }

  const position = descriptor.position ?? [0, 0, 0];
  object.position.set(position[0] ?? 0, position[1] ?? 0, position[2] ?? 0);

  const rotation = descriptor.rotation ?? [0, 0, 0];
  object.rotation.set(rotation[0] ?? 0, rotation[1] ?? 0, rotation[2] ?? 0);
}

function materialSource(node, material) {
  return `${node.name ?? ""} ${node.parent?.name ?? ""} ${material?.name ?? ""}`.toLowerCase();
}

function matchesAnyToken(node, material, tokens) {
  const source = materialSource(node, material);
  return tokens.some((token) => source.includes(token));
}

function forEachMaterial(node, callback) {
  if (Array.isArray(node.material)) {
    node.material.forEach((material) => callback(material));
    return;
  }

  if (node.material) callback(node.material);
}

function setMaterialColor(material, color) {
  if (!material?.color) return;
  material.color.set(color);
  material.needsUpdate = true;
}

function horseColorForRider(rider) {
  const horseType = horseTypeById(rider.horseType);
  return coatPresetById(rider.coatId ?? horseType.defaultCoatId).coat;
}

function tintRiderModel(root, rider) {
  root.traverse((node) => {
    if (!node.isMesh && !node.isSkinnedMesh) return;

    forEachMaterial(node, (material) => {
      if (matchesAnyToken(node, material, HORSE_MATERIAL_TOKENS)) {
        setMaterialColor(material, horseColorForRider(rider));
      } else if (matchesAnyToken(node, material, TEAM_MATERIAL_TOKENS)) {
        setMaterialColor(material, rider.color);
      }
    });
  });
}

function tintSerkeModel(root) {
  const mat = new THREE.MeshStandardMaterial({ color: "#c04010", roughness: 0.88, metalness: 0.0 });
  root.traverse((node) => {
    if (!node.isMesh && !node.isSkinnedMesh) return;
    // Replace material entirely so GLB textures don't override the visible color
    node.material = Array.isArray(node.material) ? node.material.map(() => mat.clone()) : mat.clone();
  });
}

function addModelPart(root, prototype, name) {
  if (!prototype) return null;

  const part = clonePrototype(prototype);
  part.name = name;
  applyTransform(part, prototype.descriptor);
  root.add(part);
  return part;
}

function findLegKey(name) {
  return LEG_KEYS.find((key) => name.includes(`_${key}`) || name.endsWith(key)) ?? null;
}

function legPhaseFor(key) {
  return key === "fl" || key === "br" ? 0 : Math.PI;
}

function hydrateRiderModelControls(root) {
  const legNodes = [];
  const wrapByKey = new Map();

  root.traverse((node) => {
    if (node === root || !node.name) return;

    const name = node.name.toLowerCase();
    const key = findLegKey(name);

    if (name.includes("gait_wrap") && key) {
      wrapByKey.set(key, node);
      return;
    }

    if (name.includes("gait_leg") && key) {
      legNodes.push({ key, node });
      return;
    }

    if (name.includes("gait_tail")) {
      root.userData.tail = node;
      root.userData.tailBaseRotationX = node.rotation.x;
      root.userData.tailBaseRotationZ = node.rotation.z;
      return;
    }

    if (name.includes("pose_arm")) {
      root.userData.arms ??= [];
      root.userData.arms.push({
        mesh: node,
        side: name.includes("left") ? 1 : -1,
        baseRotationX: node.rotation.x,
        baseRotationZ: node.rotation.z,
        baseY: node.position.y
      });
      return;
    }

    if (name.includes("pose_torso") || name.includes("pose_chest") || name.includes("pose_head") || name.includes("pose_helmet")) {
      root.userData.upperBody ??= [];
      root.userData.upperBody.push({
        mesh: node,
        baseRotationX: node.rotation.x,
        baseRotationZ: node.rotation.z,
        baseY: node.position.y
      });
    }
  });

  if (legNodes.length > 0) {
    root.userData.legs = legNodes.map(({ key, node }) => {
      const wrap = wrapByKey.get(key);

      return {
        mesh: node,
        wrap,
        baseX: node.position.x,
        baseZ: node.position.z,
        baseY: node.position.y,
        baseWrapY: wrap?.position.y ?? 0,
        baseRotationX: node.rotation.x,
        baseRotationZ: node.rotation.z,
        phase: legPhaseFor(key)
      };
    });
  }

}

export function createGameAssetPipeline() {
  const pipeline = {
    manifest: DEFAULT_MODEL_MANIFEST,
    prototypes: {
      horse: null,
      rider: null,
      riderHorse: null,
      riderBlue: null,
      riderRed: null,
      serke: null,
      kazan: null
    },
    ready: false,
    readyPromise: null
  };

  pipeline.readyPromise = loadManifest().then(async (manifest) => {
    pipeline.manifest = manifest;

    const [riderHorse, horse, rider, riderBlue, riderRed, serke, kazan] = await Promise.all([
      loadOptionalModel(manifest.riderHorse),
      loadOptionalModel(manifest.horse),
      loadOptionalModel(manifest.rider),
      loadTeamRiderPrototype(manifest.riderBlue).then(seatRider),
      loadTeamRiderPrototype(manifest.riderRed).then(seatRider),
      loadOptionalModel(manifest.serke),
      loadOptionalModel(manifest.kazan)
    ]);

    pipeline.prototypes = { horse, rider, riderHorse, riderBlue, riderRed, serke, kazan };
    pipeline.horseDetails = horse ? prepareHorseDetails(horse.scene) : null;
    pipeline.ready = true;
    return pipeline;
  });

  return pipeline;
}

export function createRiderModelInstance(assetPipeline, rider, number = 1) {
  const { horse, rider: riderPrototype, riderHorse, riderBlue, riderRed } = assetPipeline.prototypes;
  const teamRiderPrototype = rider.team === "blue" ? riderBlue : riderRed;
  if (!riderHorse && !horse && !riderPrototype && !teamRiderPrototype) return null;

  const group = new THREE.Group();
  group.name = `${rider.name} GLB rider`;
  group.userData.assetDriven = true;

  if (riderHorse) {
    addModelPart(group, riderHorse, "combined-rider-horse");
  } else {
    const horsePart = addModelPart(group, horse, "horse");
    if (!teamRiderPrototype) {
      addModelPart(group, riderPrototype, "rider");
    }

    if (horsePart?.userData.animations?.length > 0) {
      const anims = horsePart.userData.animations;
      const walkSrc = anims.find((a) => a.name.includes("Walk Forward")) ?? anims[0];
      const gallopSrc = anims.find((a) => /Gallop Forward/.test(a.name)) ?? walkSrc;

      function stripXZ(src) {
        const tracks = src.tracks.filter((t) => {
          const isRoot = /^(Align|RootNode|Root|Object_2|Pelvis_01)\./.test(t.name);
          return !(isRoot && t.name.endsWith(".position"));
        });
        return new THREE.AnimationClip(src.name, src.duration, tracks);
      }

      const mixer = new THREE.AnimationMixer(horsePart);
      const walkAction = mixer.clipAction(stripXZ(walkSrc));
      const gallopAction = mixer.clipAction(stripXZ(gallopSrc));
      walkAction.play();
      gallopAction.play();
      walkAction.setEffectiveWeight(1);
      gallopAction.setEffectiveWeight(0);

      group.userData.mixer = mixer;
      group.userData.walkAction = walkAction;
      group.userData.gallopAction = gallopAction;

      const coatColor = new THREE.Color(horseColorForRider(rider));
      const hairColor = coatColor.clone().multiplyScalar(0.5);
      const horseMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.72 });
      const hairMat  = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.85 });
      horsePart.traverse((node) => {
        if (!node.isMesh && !node.isSkinnedMesh) return;
        const n = node.name.toLowerCase();
        node.material = (n.includes("hair") || n.includes("mane")) ? hairMat : horseMat;
      });
      if (assetPipeline.horseDetails) {
        applyHorseDetails(horsePart, assetPipeline.horseDetails, {
          coatId: rider.coatId ?? horseTypeById(rider.horseType).defaultCoatId,
          team: rider.team
        });
      }

      if (!riderPrototype && !teamRiderPrototype) {
        const saddleX = 0.9;
        const saddleY = 4.2;
        const skinMat = new THREE.MeshStandardMaterial({ color: "#f0e0c0", roughness: 0.65 });
        const clothMat = new THREE.MeshStandardMaterial({ color: rider.color, roughness: 0.55 });
        const darkMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(rider.color).multiplyScalar(0.55), roughness: 0.6 });

        const rider3D = new THREE.Group();
        rider3D.position.set(saddleX, saddleY, 0);

        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.90, 1.40, 0.55), clothMat);
        torso.position.y = 0.70;
        torso.castShadow = true;
        rider3D.add(torso);

        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.32, 6), skinMat);
        neck.position.y = 1.56;
        rider3D.add(neck);

        const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), skinMat);
        head.position.y = 1.92;
        head.castShadow = true;
        rider3D.add(head);

        const helmetBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, 0.08, 8), clothMat);
        helmetBrim.position.y = 2.10;
        rider3D.add(helmetBrim);
        const helmetTop = new THREE.Mesh(new THREE.SphereGeometry(0.40, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), clothMat);
        helmetTop.position.y = 2.10;
        rider3D.add(helmetTop);

        for (const side of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.10, 0.80, 6), clothMat);
          arm.rotation.z = side * 0.60;
          arm.rotation.x = 0.30;
          arm.position.set(side * 0.54, 0.88, 0.22);
          arm.castShadow = true;
          rider3D.add(arm);
        }

        for (const side of [-1, 1]) {
          const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.85, 6), darkMat);
          thigh.rotation.z = side * 1.42;
          thigh.position.set(side * 0.58, 0.18, 0);
          thigh.castShadow = true;
          rider3D.add(thigh);

          const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.38), darkMat);
          boot.position.set(side * 1.02, -0.38, 0.04);
          rider3D.add(boot);
        }

        group.add(rider3D);
        group.userData.rider3D = rider3D;
      }
    }
  }

  if (!assetPipeline.horseDetails) tintRiderModel(group, rider);

  if (teamRiderPrototype) {
    const riderPart = clonePrototype(teamRiderPrototype);
    riderPart.name = "team-rider";
    applyTransform(riderPart, teamRiderPrototype.descriptor);
    group.add(riderPart);
    group.userData.riderRig = findRiderRig(riderPart);
    if (group.userData.riderRig) dressRider(riderPart, group.userData.riderRig, { team: rider.team, number });

    const anims = teamRiderPrototype.animations;
    if (anims?.length > 0) {
      const walkAnim = anims.find((a) => a.name.toLowerCase().includes("walk")) ?? anims[0];
      const runAnim = anims.find((a) => a.name.toLowerCase().includes("run")) ?? walkAnim;

      const riderMixer = new THREE.AnimationMixer(riderPart);
      const riderWalkAction = riderMixer.clipAction(walkAnim);
      const riderRunAction = riderMixer.clipAction(runAnim);
      riderWalkAction.play();
      riderRunAction.play();
      riderWalkAction.setEffectiveWeight(1);
      riderRunAction.setEffectiveWeight(0);

      group.userData.riderMixer = riderMixer;
      group.userData.riderWalkAction = riderWalkAction;
      group.userData.riderRunAction = riderRunAction;
    }
  }

  hydrateRiderModelControls(group);
  return group;
}

export function createSerkeModelInstance(assetPipeline) {
  const { serke } = assetPipeline.prototypes;
  if (!serke) return null;

  const group = new THREE.Group();
  group.name = "GLB serke";
  group.userData.assetDriven = true;
  addModelPart(group, serke, "serke");
  tintSerkeModel(group);
  return group;
}

export function createKazanModelInstance(assetPipeline, teamColor) {
  const { kazan } = assetPipeline.prototypes;
  if (!kazan) return null;

  const group = new THREE.Group();
  group.name = "GLB kazan";
  group.userData.assetDriven = true;
  const part = addModelPart(group, kazan, "kazan");

  if (part) {
    const ironMat = new THREE.MeshStandardMaterial({ color: "#1a1a1c", roughness: 0.82, metalness: 0.55 });
    const rimMat = new THREE.MeshStandardMaterial({ color: teamColor ?? "#c8b89a", roughness: 0.55, metalness: 0.3 });
    part.traverse((node) => {
      if (!node.isMesh && !node.isSkinnedMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
      const src = materialSource(node, Array.isArray(node.material) ? node.material[0] : node.material);
      const hasOwnMat = node.material && (Array.isArray(node.material) ? node.material[0]?.color : node.material?.color);
      if (!hasOwnMat) {
        node.material = ["rim", "lip", "top", "inner"].some((t) => src.includes(t)) ? rimMat : ironMat;
      }
    });
  }

  return group;
}

export const MODEL_ASSET_HINTS = {
  horse: "./models/horses/horse.glb",
  rider: "./models/riders/rider.glb",
  riderHorse: "./models/horses/rider-horse.glb",
  serke: "./models/serke/serke.glb",
  kazan: "./models/kazan/kazan.glb"
};
