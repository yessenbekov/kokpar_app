// Turns the bare horse GLB into a finished horse: coat shading, mane, tail and team tack.
// The mesh ships without hair or saddle, but its rig has animated mane and tail bones, so the extra
// geometry is skinned to the same skeleton and moves with the gait clips.
import * as THREE from "three";
import { COLORS, TEAM } from "./constants.js";
import { coatPresetById } from "./horseTypes.js";

const LEATHER = "#3b2213";
const GOLD = "#e2b23c";
const SADDLE_Z = 0.3; // where the rider sits, in model units
const MANE_CHAINS = [
  ["Hair_Mane_A_01_025", "Hair_RigMane01_02_026", "Hair_RigMane01_03_027", "Hair_RigMane01_04_028", "Hair_RigMane01_05_029"],
  ["Hair_Mane_A_02_034", "Hair_RigMane02_02_035", "Hair_RigMane02_03_036", "Hair_RigMane02_04_037", "Hair_RigMane02_05_038"],
  ["Hair_Mane_A_03_041", "Hair_RigMane03_02_042", "Hair_RigMane03_03_043", "Hair_RigMane03_04_044", "Hair_RigMane03_05_045"],
  ["Hair_Mane_A_04_050", "Hair_RigMane04_02_051", "Hair_RigMane04_03_052", "Hair_RigMane04_04_053", "Hair_RigMane04_05_054"],
  ["Hair_Mane_A_05_057", "Hair_RigMane05_02_058", "Hair_RigMane05_03_059", "Hair_RigMane05_04_060", "Hair_RigMane05_05_061"]
];
const TAIL_CHAIN = [
  "Hair_A_Tail_Bones_02", "Hair_RigTail1_03", "Hair_RigTail2_04", "Hair_RigTail3_05",
  "Hair_RigTail4_06", "Hair_RigTail5_07"
];
const TAIL_RADII = [0.035, 0.06, 0.078, 0.078, 0.06, 0.012];

// Unlike THREE's smoothstep, accepts from > to for a falling edge
function smooth(from, to, value) {
  const t = THREE.MathUtils.clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Collects vertices given in rest-pose space and stores them so that skinning returns them there. */
class SkinnedBuilder {
  constructor(skeleton) {
    this.indexByName = new Map(skeleton.bones.map((bone, i) => [bone.name, i]));
    this.restMatrices = skeleton.bones.map((bone, i) => bone.matrixWorld.clone().multiply(skeleton.boneInverses[i]));
    this.positions = [];
    this.colors = [];
    this.skinIndices = [];
    this.skinWeights = [];
    this.indices = [];
  }

  bone(name) {
    return this.indexByName.get(name) ?? 0;
  }

  /** influences: [[boneIndex, weight], ...] with weights summing to 1 */
  vertex(position, color, influences) {
    const skin = new THREE.Matrix4().multiplyScalar(0);
    influences.forEach(([index, weight]) => {
      const rest = this.restMatrices[index].elements;
      for (let i = 0; i < 16; i += 1) skin.elements[i] += rest[i] * weight;
    });
    const local = position.clone().applyMatrix4(skin.invert());
    this.positions.push(local.x, local.y, local.z);
    this.colors.push(color.r, color.g, color.b);
    for (let i = 0; i < 4; i += 1) {
      this.skinIndices.push(influences[i]?.[0] ?? 0);
      this.skinWeights.push(influences[i]?.[1] ?? 0);
    }
    return this.positions.length / 3 - 1;
  }

  /** rows: arrays of vertex indices, all the same length */
  sheet(rows, closed = false) {
    for (let r = 0; r < rows.length - 1; r += 1) {
      const count = rows[r].length;
      for (let i = 0; i < (closed ? count : count - 1); i += 1) {
        const j = (i + 1) % count;
        this.indices.push(rows[r][i], rows[r + 1][i], rows[r][j], rows[r][j], rows[r + 1][i], rows[r + 1][j]);
      }
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.skinIndices, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.skinWeights, 4));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** Rest-pose copy of the body: used for raycasting tack onto it and for painting the coat. */
function bakeRestBody(body) {
  const source = body.geometry;
  const count = source.attributes.position.count;
  const positions = new Float32Array(count * 3);
  const vertex = new THREE.Vector3();
  for (let i = 0; i < count; i += 1) {
    vertex.fromBufferAttribute(source.attributes.position, i);
    body.applyBoneTransform(i, vertex);
    vertex.applyMatrix4(body.matrixWorld);
    vertex.toArray(positions, i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  if (source.index) geometry.setIndex(source.index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
}

/** Per-vertex masks for the coat shader: x = dark points, y = hoof, z = pale underside, w = blaze. */
function paintCoatMasks(body, rest) {
  const position = rest.geometry.attributes.position;
  const normal = rest.geometry.attributes.normal;
  const masks = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const muzzle = smooth(0.22, 0.07, Math.hypot(x, y - 1.5, z - 1.74));
    const eye = smooth(0.034, 0.02, Math.hypot(Math.abs(x) - 0.085, y - 1.735, z - 1.535));
    const ears = smooth(1.9, 2.0, y);
    masks[i * 4] = Math.max(smooth(0.78, 0.38, y), muzzle * 0.85, eye, ears * 0.8);
    masks[i * 4 + 1] = smooth(0.1, 0.075, y);
    masks[i * 4 + 2] = smooth(-0.2, -0.85, normal.getY(i)) * smooth(0.7, 0.9, y) * smooth(1.35, 1.15, y);
    masks[i * 4 + 3] = smooth(0.036, 0.018, Math.abs(x)) * smooth(1.42, 1.5, z) * smooth(1.52, 1.6, y) * smooth(0.1, 0.35, normal.getY(i));
  }
  body.geometry.setAttribute("coatMask", new THREE.BufferAttribute(masks, 4));
  body.geometry.setAttribute("coatPosition", rest.geometry.attributes.position);
}

function buildHair(skeleton) {
  const builder = new SkinnedBuilder(skeleton);
  const restOf = (name) => new THREE.Vector3().setFromMatrixPosition(skeleton.bones[builder.bone(name)].matrixWorld);
  const shade = (seed) => new THREE.Color().setScalar(0.85 + (Math.sin(seed * 12.9898) * 43758.5453 % 1 + 1) % 1 * 0.3);

  // Mane: a sheet draped from the crest, columns interpolated between neighbouring bone chains
  const steps = 4;
  const columns = (MANE_CHAINS.length - 1) * steps;
  const chains = MANE_CHAINS.map((chain) => chain.map(restOf));
  const rows = [];
  for (let row = -1; row < MANE_CHAINS[0].length; row += 1) {
    const vertices = [];
    for (let column = 0; column <= columns; column += 1) {
      const a = Math.min(Math.floor(column / steps), MANE_CHAINS.length - 2);
      const t = column / steps - a;
      const level = Math.max(row, 0);
      const point = chains[a][level].clone().lerp(chains[a + 1][level], t);
      if (row === -1) point.add(new THREE.Vector3(-0.055, -0.07, 0)); // short fall on the off side
      if (row === 0) point.y += 0.035;
      if (row > 0) point.x += 0.012 * (column % 2 ? 1 : -1) + 0.015;
      if (row === MANE_CHAINS[0].length - 1) point.y += column % 2 ? 0.09 : -0.02; // ragged ends
      vertices.push(builder.vertex(point, shade(column + 1), [
        [builder.bone(MANE_CHAINS[a][level]), 1 - t],
        [builder.bone(MANE_CHAINS[a + 1][level]), t]
      ]));
    }
    rows.push(vertices);
  }
  builder.sheet(rows);

  // Tail: a tapered tube along the tail bones
  const sides = 12;
  // The first ring sits inside the rump and follows the pelvis, so the raised tail never detaches
  const tailRings = [
    { bone: "Pelvis_01", center: new THREE.Vector3(0, 1.26, -0.34), radius: 0.05 },
    ...TAIL_CHAIN.map((name, level) => ({ bone: name, center: restOf(name), radius: TAIL_RADII[level] }))
  ];
  // Extra rings between the bones, weighted to both, keep the tail curved instead of folding at each joint
  const tailSteps = 4;
  const rings = [];
  for (let step = 0; step <= (tailRings.length - 1) * tailSteps; step += 1) {
    const a = Math.min(Math.floor(step / tailSteps), tailRings.length - 2);
    const t = step / tailSteps - a;
    const [upper, lower] = [tailRings[a], tailRings[a + 1]];
    const center = upper.center.clone().lerp(lower.center, t);
    const baseRadius = THREE.MathUtils.lerp(upper.radius, lower.radius, t);
    const ring = [];
    for (let i = 0; i < sides; i += 1) {
      const angle = (i / sides) * Math.PI * 2;
      const radius = baseRadius * (i % 2 ? 0.86 : 1.06);
      const point = center.clone().add(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius * 0.8));
      ring.push(builder.vertex(point, shade(i + 40), [
        [builder.bone(upper.bone), 1 - t],
        [builder.bone(lower.bone), t]
      ]));
    }
    rings.push(ring);
  }
  builder.sheet(rings, true);
  return builder.build();
}

function buildTack(skeleton, body, rest, teamColor) {
  const builder = new SkinnedBuilder(skeleton);
  const raycaster = new THREE.Raycaster();
  const cloth = new THREE.Color(teamColor);
  const clothDark = cloth.clone().multiplyScalar(0.6);
  const gold = new THREE.Color(GOLD);
  const leather = new THREE.Color(LEATHER);
  const { skinIndex, skinWeight } = body.geometry.attributes;

  // Casts from outside towards the axis point; returns the surface point and the skinning there
  function project(axis, direction, lift, reach = 1.2) {
    raycaster.set(axis.clone().addScaledVector(direction, reach), direction.clone().negate());
    const hit = raycaster.intersectObject(rest)[0];
    if (!hit) return null;
    const influences = [];
    for (let i = 0; i < 4; i += 1) {
      const weight = skinWeight.getComponent(hit.face.a, i);
      if (weight > 0) influences.push([skinIndex.getComponent(hit.face.a, i), weight]);
    }
    const total = influences.reduce((sum, [, weight]) => sum + weight, 0) || 1;
    return {
      point: hit.point.clone().addScaledVector(direction, lift),
      influences: influences.map(([index, weight]) => [index, weight / total])
    };
  }

  function drape({ zFrom, zTo, rows, arc, segments, axisY, lift, colorAt }) {
    const sheetRows = [];
    for (let r = 0; r <= rows; r += 1) {
      const z = THREE.MathUtils.lerp(zFrom, zTo, r / rows);
      const row = [];
      for (let i = 0; i <= segments; i += 1) {
        const u = (i / segments) * 2 - 1;
        const direction = new THREE.Vector3(Math.sin(u * arc), Math.cos(u * arc), 0);
        const hit = project(new THREE.Vector3(0, axisY, z), direction, typeof lift === "function" ? lift(r / rows, u) : lift);
        if (!hit) return;
        row.push(builder.vertex(hit.point, colorAt(r / rows, Math.abs(u)), hit.influences));
      }
      sheetRows.push(row);
    }
    builder.sheet(sheetRows);
  }

  // Saddle cloth with a gold border and a zigzag band
  drape({
    zFrom: SADDLE_Z - 0.3, zTo: SADDLE_Z + 0.27, rows: 14, segments: 32, arc: 1.75, axisY: 1.2, lift: 0.016,
    colorAt: (v, u) => {
      const edge = Math.min(v, 1 - v);
      if (u > 0.94 || edge < 0.06) return gold;
      return u > 0.72 && u < 0.78 ? gold : u > 0.65 ? clothDark : cloth;
    }
  });
  // Saddle: raised at pommel and cantle
  drape({
    zFrom: SADDLE_Z - 0.17, zTo: SADDLE_Z + 0.17, rows: 8, segments: 14, arc: 0.95, axisY: 1.2,
    lift: (v, u) => 0.035 + 0.075 * Math.pow(Math.abs(v * 2 - 1), 3) * (1 - Math.abs(u)),
    colorAt: () => leather
  });
  // Girth and bridle straps
  drape({ zFrom: SADDLE_Z + 0.08, zTo: SADDLE_Z + 0.13, rows: 1, segments: 36, arc: Math.PI, axisY: 1.15, lift: 0.02, colorAt: () => leather });

  function strap(center, axis, width) {
    const up = new THREE.Vector3(1, 0, 0);
    const side = new THREE.Vector3().crossVectors(axis, up).normalize();
    const rows = [];
    for (const offset of [-width / 2, width / 2]) {
      const row = [];
      for (let i = 0; i < 18; i += 1) {
        const angle = (i / 18) * Math.PI * 2;
        const direction = up.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
        const hit = project(center.clone().addScaledVector(axis, offset), direction, 0.009, 0.24); // short reach, or the jaw side lands on the neck
        if (!hit) return;
        row.push(builder.vertex(hit.point, i % 9 === 0 ? gold : leather, hit.influences));
      }
      rows.push(row);
    }
    builder.sheet(rows, true);
  }
  const faceAxis = new THREE.Vector3(0, -0.62, 0.78).normalize();
  strap(new THREE.Vector3(0, 1.6, 1.62), faceAxis, 0.028);
  strap(new THREE.Vector3(0, 1.76, 1.45), faceAxis, 0.03);

  // Reins from the bit to the rider's hands
  const jaw = builder.bone("JawUpper_0107");
  const withers = builder.bone("Spine2_022");
  for (const side of [-1, 1]) {
    const from = new THREE.Vector3(side * 0.075, 1.56, 1.66);
    const to = new THREE.Vector3(side * 0.148, 1.74, 0.53);
    const rows = [];
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      const point = from.clone().lerp(to, t);
      point.x += side * Math.sin(t * Math.PI) * 0.1;
      point.y -= Math.sin(t * Math.PI) * 0.14;
      const influences = [[jaw, 1 - t], [withers, t]];
      rows.push([
        builder.vertex(point, leather, influences),
        builder.vertex(point.clone().add(new THREE.Vector3(0, 0.02, 0)), leather, influences)
      ]);
    }
    builder.sheet(rows);
  }
  return builder.build();
}

/** Runs once per loaded horse model. Returns null if the rig is not the one this was made for. */
export function prepareHorseDetails(scene) {
  let body = null;
  scene.traverse((node) => { if (node.isSkinnedMesh && !body) body = node; });
  if (!body) return null;
  const boneNames = new Set(body.skeleton.bones.map((bone) => bone.name));
  if (![...MANE_CHAINS.flat(), ...TAIL_CHAIN].every((name) => boneNames.has(name))) return null;

  scene.updateMatrixWorld(true);
  const rest = bakeRestBody(body);
  paintCoatMasks(body, rest);
  const details = {
    hair: buildHair(body.skeleton),
    tack: {
      [TEAM.blue]: buildTack(body.skeleton, body, rest, COLORS.blue),
      [TEAM.red]: buildTack(body.skeleton, body, rest, COLORS.red)
    }
  };
  rest.material.dispose();
  return details;
}

function createCoatMaterial(coat) {
  const material = new THREE.MeshStandardMaterial({ color: coat.coat, roughness: 0.58 });
  const uniforms = {
    uDark: { value: new THREE.Color(coat.dark) },
    uPale: { value: new THREE.Color(coat.muzzle) },
    uMarking: { value: new THREE.Color(coat.marking) },
    uDapple: { value: coat.id === "gray" ? 0.34 : 0.14 },
    uBlaze: { value: coat.id === "black" || coat.id === "gray" ? 0 : 1 }
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 coatMask;\nattribute vec3 coatPosition;\nvarying vec4 vCoatMask;\nvarying vec3 vCoatPosition;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCoatMask = coatMask;\nvCoatPosition = coatPosition;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform vec3 uDark, uPale, uMarking;
        uniform float uDapple, uBlaze;
        varying vec4 vCoatMask;
        varying vec3 vCoatPosition;
        float coatHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float coatNoise(vec3 x) {
          vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(
            mix(mix(coatHash(i), coatHash(i + vec3(1,0,0)), f.x), mix(coatHash(i + vec3(0,1,0)), coatHash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(coatHash(i + vec3(0,0,1)), coatHash(i + vec3(1,0,1)), f.x), mix(coatHash(i + vec3(0,1,1)), coatHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float dapple = coatNoise(vCoatPosition * 15.) * .65 + coatNoise(vCoatPosition * vec3(60., 24., 24.)) * .35;
        diffuseColor.rgb *= 1. + (dapple - .5) * 2. * uDapple;
        diffuseColor.rgb = mix(diffuseColor.rgb, uPale, vCoatMask.z * .4);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDark, vCoatMask.x * .82);
        diffuseColor.rgb = mix(diffuseColor.rgb, uMarking, vCoatMask.w * uBlaze);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035, .026, .02), vCoatMask.y);`)
      // Short glossy hair catches light at grazing angles; this keeps dark horses readable
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.);
        totalEmissiveRadiance += (diffuseColor.rgb * .9 + vec3(.05, .043, .035)) * rim;`);
  };
  material.customProgramCacheKey = () => "horse-coat";
  return material;
}

/** Applies coat, hair and, when a team is given, tack to one cloned horse. */
export function applyHorseDetails(horse, details, { coatId, team = null }) {
  const coat = coatPresetById(coatId);
  let body = null;
  horse.traverse((node) => { if (node.isSkinnedMesh && !body) body = node; });
  if (!body) return;

  // Repainting an existing horse (stable preview) replaces the previous parts
  const previous = horse.children.filter((child) => child.name === "horse_hair" || child.name === "horse_tack");
  previous.forEach((mesh) => {
    horse.remove(mesh);
    mesh.material.dispose();
  });

  body.material = createCoatMaterial(coat);
  const parts = [
    [details.hair, new THREE.MeshStandardMaterial({ color: coat.id === "palomino" ? coat.marking : coat.dark, vertexColors: true, roughness: 0.62, side: THREE.DoubleSide })],
  ];
  if (team) parts.push([details.tack[team], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide })]);
  for (const [geometry, material] of parts) {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = geometry === details.hair ? "horse_hair" : "horse_tack";
    mesh.bind(body.skeleton, body.bindMatrix);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // bounds of the skinned pose are not tracked
    horse.add(mesh);
  }
}
