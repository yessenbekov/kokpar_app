// Dresses the rider model for kokpar: a padded tanker's helmet, a quilted protective vest over the team
// shirt, a wide leather belt, dark breeches, knee pads and high boots.
// The clothes are painted by the position on the body, because the model's own texture shows a jockey.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { TEAM } from "./constants.js";
import { addWhip } from "./riderWhip.js";

const TEAM_CLOTH = {
  [TEAM.blue]: { shirt: "#2277cf", vest: "#123f7d" },
  [TEAM.red]: { shirt: "#d0362b", vest: "#7d1815" }
};
const LEATHER = "#4a2c18";
const BREECHES = "#35303a";
const PAD = "#17161a";
const GOLD = "#e2b23c";
const HELMET = "#4b3a30";

// The helmet in model units, relative to the head: the skull is about .15 wide and .17 long
const HELMET_CENTER = new THREE.Vector3(0, 0.825, -0.235);
const HELMET_RADII = new THREE.Vector3(0.168, 0.172, 0.186);
const BROW = 0.812; // lower edge at the forehead
const NAPE = 0.66; // lower edge at the back
const HEAD_JOINT = new THREE.Vector3(0, 0.64, -0.2);

/** Shrinks the jockey helmet, peak included, into the head, so that the new helmet covers it. */
export function tuckOldHelmet(vertex) {
  if (vertex.y < 0.805) return;
  vertex.z = Math.min(vertex.z, -0.085);
  const amount = 1 - 0.16 * THREE.MathUtils.smoothstep(vertex.y, 0.805, 0.86);
  vertex.sub(HELMET_CENTER).multiplyScalar(amount).add(HELMET_CENTER);
}

function helmetPoint(polar, around, puff = 1) {
  return new THREE.Vector3(
    Math.sin(polar) * Math.sin(around) * HELMET_RADII.x * puff,
    Math.cos(polar) * HELMET_RADII.y * puff,
    Math.sin(polar) * Math.cos(around) * HELMET_RADII.z * puff
  ).add(HELMET_CENTER);
}

function helmetShell() {
  const rings = 14;
  const segments = 32;
  const positions = [];
  const index = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    for (let segment = 0; segment <= segments; segment += 1) {
      const around = (segment / segments) * Math.PI * 2;
      // Open over the face, down to the nape behind
      const back = THREE.MathUtils.smoothstep(-Math.cos(around), -0.62, 0.1);
      const edge = THREE.MathUtils.lerp(BROW, NAPE, back);
      const lowest = Math.acos(THREE.MathUtils.clamp((edge - HELMET_CENTER.y) / HELMET_RADII.y, -0.95, 0.95));
      const polar = (ring / rings) * lowest;
      const point = helmetPoint(polar, around);
      if (polar > Math.PI / 2) {
        // Below the widest line the sides hang straight instead of closing under the ears
        const hang = helmetPoint(Math.PI / 2, around);
        point.x = THREE.MathUtils.lerp(point.x, hang.x, 0.75);
        point.z = THREE.MathUtils.lerp(point.z, hang.z, 0.75);
      }
      positions.push(point.x, point.y, point.z);
      if (ring === rings || segment === segments) continue;
      const a = ring * (segments + 1) + segment;
      const b = a + segments + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function tube(points, radius, segments = 16) {
  const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, 7, false);
  geometry.deleteAttribute("uv");
  return geometry;
}

// The padded rolls that run from the forehead to the nape
function helmetRoll(offset) {
  const points = [];
  for (let i = 0; i <= 10; i += 1) {
    const angle = THREE.MathUtils.lerp(-1.6, 2.1, i / 10);
    const x = offset * HELMET_RADII.x;
    const across = Math.sqrt(1 - offset * offset);
    points.push(new THREE.Vector3(
      x,
      Math.cos(angle) * HELMET_RADII.y * across,
      -Math.sin(angle) * HELMET_RADII.z * across
    ).multiplyScalar(1.015).add(HELMET_CENTER));
  }
  return tube(points, 0.019, 24);
}

function earCup(side) {
  const cup = new THREE.SphereGeometry(1, 14, 10);
  cup.deleteAttribute("uv");
  cup.scale(0.019, 0.06, 0.052);
  cup.translate(side * 0.163, 0.75, -0.215);
  return cup;
}

function browBand() {
  const points = [];
  for (let i = 0; i <= 12; i += 1) {
    const around = THREE.MathUtils.lerp(-0.95, 0.95, i / 12);
    const point = helmetPoint(Math.PI / 2, around, 1.01);
    point.y = BROW + 0.012;
    points.push(point);
  }
  return tube(points, 0.017, 20);
}

function chinStrap() {
  return tube([
    new THREE.Vector3(-0.155, 0.73, -0.19),
    new THREE.Vector3(-0.1, 0.65, -0.15),
    new THREE.Vector3(0, 0.612, -0.112),
    new THREE.Vector3(0.1, 0.65, -0.15),
    new THREE.Vector3(0.155, 0.73, -0.19)
  ], 0.008, 20);
}

let helmetParts = null;

function helmetGeometry() {
  if (helmetParts) return helmetParts;
  const shell = helmetShell();
  const toHead = (geometry) => geometry.translate(-HEAD_JOINT.x, -HEAD_JOINT.y, -HEAD_JOINT.z);
  helmetParts = {
    base: toHead(mergeGeometries([shell, earCup(-1), earCup(1), browBand(), chinStrap()])),
    rolls: toHead(mergeGeometries([-0.7, -0.36, 0, 0.36, 0.7].map(helmetRoll)))
  };
  return helmetParts;
}

function addHelmet(headBone, cloth) {
  const { base, rolls } = helmetGeometry();
  const parts = [
    [base, new THREE.MeshStandardMaterial({ color: HELMET, roughness: 0.78, side: THREE.DoubleSide })],
    [rolls, new THREE.MeshStandardMaterial({ color: cloth.shirt, roughness: 0.72 })]
  ];
  parts.forEach(([geometry, material]) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "kokpar-helmet";
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    headBone.add(mesh);
  });
}

function maskTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#fff";
  context.strokeStyle = "#fff";
  draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

const numberTextures = new Map();

function numberTexture(number) {
  if (!numberTextures.has(number)) {
    numberTextures.set(number, maskTexture(128, 128, (context) => {
      context.font = "900 112px Arial, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(String(number), 64, 70, 120);
    }));
  }
  return numberTextures.get(number);
}

let ornament = null;

// Koshkar muiz, the ram's horn: two curls growing from one stem
function ornamentTexture() {
  if (ornament) return ornament;
  ornament = maskTexture(128, 64, (context) => {
    context.lineWidth = 8;
    context.lineCap = "round";
    [-1, 1].forEach((side) => {
      context.beginPath();
      context.moveTo(64, 58);
      context.bezierCurveTo(64 + side * 4, 14, 64 + side * 48, 0, 64 + side * 48, 30);
      context.bezierCurveTo(64 + side * 48, 50, 64 + side * 22, 48, 64 + side * 26, 30);
      context.stroke();
    });
  });
  ornament.wrapS = THREE.RepeatWrapping;
  return ornament;
}

const PAINT_CLOTHES = /* glsl */ `
  float kitMask = 0.0;
  float kitRough = 0.9;
  {
    vec3 p = vKitPosition;
    float side = abs(p.x);
    vec3 cloth = vec3(0.0);
    if (p.y < -0.155) {
      kitMask = 1.0;
      cloth = kitBreeches;
      vec3 knee = vec3(side, p.y, p.z) - vec3(0.45, -0.41, 0.26);
      if (p.y < -0.56) {
        // High boots with an ornament round the top
        cloth = kitLeather * (0.86 + 0.14 * smoothstep(-1.0, -0.6, p.y));
        kitRough = 0.5;
        float turn = atan(side - 0.49, p.z - 0.17) / 6.2832 * 6.0;
        float band = (p.y + 0.655) / 0.075;
        if (band > 0.0 && band < 1.0) cloth = mix(cloth, kitGold, texture2D(kitOrnament, vec2(turn, band)).r);
        if (p.y > -0.572) cloth = kitGold * 0.8;
        if (p.y < -1.0) cloth = kitPad;
      } else if (length(knee * vec3(1.0, 0.8, 1.0)) < 0.115) {
        cloth = kitPad * (1.0 + 1.2 * step(0.092, length(knee * vec3(1.0, 0.8, 1.0))));
        kitRough = 0.6;
      }
    } else if (p.y < 0.585) {
      kitMask = 1.0;
      bool sleeve = p.y > 0.05 && (side > mix(0.178, 0.165, smoothstep(0.1, 0.5, p.y)) || p.z > -0.055);
      if (sleeve) {
        cloth = kitShirt;
        if (p.z > 0.2) { cloth = kitLeather; kitRough = 0.6; }
        else if (p.z > 0.17) cloth = kitGold * 0.8;
      } else if (p.y < -0.075) {
        // Wide belt with a brass buckle
        cloth = kitLeather * 0.8;
        kitRough = 0.5;
        if (p.z > -0.2 && side < 0.045) cloth = kitGold;
      } else {
        // Quilted vest
        vec2 quilt = abs(fract(vec2(p.x, p.y) * 13.0) - 0.5);
        cloth = kitVest * mix(0.72, 1.0, smoothstep(0.0, 0.07, 0.5 - max(quilt.x, quilt.y)));
        bool back = p.z < -0.27;
        float turn = atan(p.x, p.z + 0.25) / 6.2832 * 10.0;
        float band = (p.y + 0.06) / 0.075;
        if (band > 0.0 && band < 1.0) cloth = mix(kitVest, kitGold, texture2D(kitOrnament, vec2(turn, band)).r);
        vec2 at = back
          ? vec2(0.5 - p.x / 0.26, (p.y - 0.14) / 0.3)
          : vec2(0.5 + p.x / 0.16, (p.y - 0.24) / 0.18);
        if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
          cloth = mix(cloth, vec3(0.92), texture2D(kitNumber, at).r);
        }
        if (p.y > 0.555) cloth = kitGold * 0.8;
      }
    } else if (p.y < 0.65) {
      // Collar: everything here that is not skin
      vec3 c = diffuseColor.rgb;
      if (c.b > c.r * 0.8 || c.r > c.g * 3.5) { kitMask = 1.0; cloth = kitShirt; }
    } else if (side > 0.06) {
      // The old helmet's coloured straps beside the face
      vec3 c = diffuseColor.rgb;
      if (c.b > c.r * 1.5 || c.r > c.g * 3.5) { kitMask = 1.0; cloth = kitPad; }
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, cloth, kitMask);
  }
`;

function paintClothes(material, cloth, number) {
  const uniforms = {
    kitShirt: { value: new THREE.Color(cloth.shirt) },
    kitVest: { value: new THREE.Color(cloth.vest) },
    kitLeather: { value: new THREE.Color(LEATHER) },
    kitBreeches: { value: new THREE.Color(BREECHES) },
    kitPad: { value: new THREE.Color(PAD) },
    kitGold: { value: new THREE.Color(GOLD) },
    kitNumber: { value: numberTexture(number) },
    kitOrnament: { value: ornamentTexture() }
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKitPosition;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvKitPosition = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vKitPosition;
        uniform vec3 kitShirt, kitVest, kitLeather, kitBreeches, kitPad, kitGold;
        uniform sampler2D kitNumber, kitOrnament;`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${PAINT_CLOTHES}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, kitRough, kitMask);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - kitMask;");
  };
  material.customProgramCacheKey = () => "kokpar-rider-kit";
}

/** Dresses one cloned rider. The rig is the one found by findRiderRig. */
export function dressRider(root, rig, { team, number }) {
  const cloth = TEAM_CLOTH[team] ?? TEAM_CLOTH[TEAM.blue];
  root.traverse((node) => {
    if (node.isSkinnedMesh) paintClothes(node.material, cloth, number);
  });
  addHelmet(rig.head, cloth);
  addWhip(rig);
}
