// Арены: степь и крытый стадион (arenaStadium.js). Точка входа: createArenaV2(scene, renderer, { venue, preset, isMobile }).
import * as THREE from "three";
import { COLORS, GOAL_RADIUS, WORLD } from "./constants.js";
import { canvasTexture, createBillboard, createCrowd, createGroundSponsor, sponsorTexture } from "./arenaKit.js";
import { SPONSORS } from "../app/sponsors.js";
import { createStadium } from "./arenaStadium.js";

const W = WORLD.width, H = WORLD.height;
export const GOAL_X = W / 2 - 18;
export const FENCE_X = W / 2 + 14;
export const SOUTH_Z = -H / 2 - 14; // riders may leave the field by 10 m, and nobody should ride behind the boards
export const NORTH_Z = H / 2 + 21;
const GOLD = "#f0c347";

// Цвета в sRGB-hex. НЕ вызывать convertSRGBToLinear — three.js делает это сам (ColorManagement).
export const LIGHT_PRESETS = {
  golden: { skyTop: "#1f6fc4", skyHorizon: "#f2dcb8", sunColor: "#ffc978", sunIntensity: 3.6, sunPos: [-150, 70, -70], hemiSky: "#ffe2b0", hemiGround: "#8c8a5a", hemiIntensity: 1.4, fogColor: "#e6cda6", fogNear: 280, fogFar: 950, exposure: 1.0, mountain: "#9a8aa0" },
  noon:   { skyTop: "#2468c8", skyHorizon: "#cfe4f4", sunColor: "#fff4dc", sunIntensity: 3.4, sunPos: [-70, 160, -50], hemiSky: "#e8f0ff", hemiGround: "#9a9a62", hemiIntensity: 1.6, fogColor: "#d6e0e4", fogNear: 280, fogFar: 950, exposure: 0.95, mountain: "#7d8aa8" },
  stadium: { skyTop: "#dfe9ff", skyHorizon: "#39455c", sunColor: "#fff3e0", sunIntensity: 2.7, sunPos: [-45, 170, -60], hemiSky: "#dbe6ff", hemiGround: "#6b5a44", hemiIntensity: 1.7, fogColor: "#101725", fogNear: 150, fogFar: 520, exposure: 1.0 },
};

let seed = 7;
const srand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const sr = (a, b) => a + srand() * (b - a);

function blotches(ctx, w, h, n, colors, rMin, rMax, aMin, aMax) {
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = sr(aMin, aMax); ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath(); ctx.ellipse(sr(0, w), sr(0, h), sr(rMin, rMax), sr(rMin, rMax) * sr(.4, 1), sr(0, 3.14), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export const MATERIALS = {
  wood: new THREE.MeshStandardMaterial({ name: "wood", color: "#6b4426", roughness: .8 }),
  woodDark: new THREE.MeshStandardMaterial({ name: "woodDark", color: "#3d2819", roughness: .85 }),
  gold: new THREE.MeshStandardMaterial({ name: "gold", color: GOLD, roughness: .35, metalness: .6 }),
  felt: new THREE.MeshStandardMaterial({ name: "felt", color: "#efe4cc", roughness: .95 }),
  stone: new THREE.MeshStandardMaterial({ name: "stone", color: "#e8dcc0", roughness: .9 }),
  standWood: new THREE.MeshStandardMaterial({ name: "standWood", color: "#8a6440", roughness: .9 }),
  red: new THREE.MeshStandardMaterial({ name: "yurtRed", color: COLORS.red, roughness: .6 }),
};
const M = MATERIALS;

/* ---------------- sky + light ---------------- */
export function createArenaSky(scene) {
  const uniforms = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, ground: { value: new THREE.Color("#8f7443") }, envPass: { value: 0 }, time: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: "varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `
      uniform vec3 top, horizon, sunDir, sunCol, ground;
      uniform float envPass, time;
      varying vec3 vP;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0., a = .5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.; a *= .5; }
        return v;
      }
      void main() {
        vec3 dir = normalize(vP), sun = normalize(sunDir);
        float h = clamp(dir.y, 0., 1.), s = max(dot(dir, sun), 0.);
        vec3 c = mix(horizon, top, pow(h, .42));
        if (h > .015) {
          vec2 uv = dir.xz / (h + .16) * 1.5 + time * .004;
          float n = fbm(uv);
          float cover = smoothstep(.46, .74, n) * smoothstep(.015, .16, h);
          float lit = clamp((n - fbm(uv + sun.xz * .22)) * 2.6 + .62, 0., 1.);
          vec3 cloud = mix(mix(top, horizon, .7) * .82, mix(vec3(1.), sunCol, .3) * 1.25, lit);
          c = mix(c, cloud, cover * .88);
        }
        c += sunCol * (pow(s, 900.) * 2.2 + pow(s, 24.) * .22 + pow(s, 5.) * .08);
        if (dir.y < 0.) c = mix(horizon, ground, envPass * smoothstep(0., -.12, dir.y));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.name = "sky"; sky.frustumCulled = false; sky.renderOrder = -1;
  scene.add(sky);
  return { sky, uniforms };
}

export function createArenaLights(scene, { isMobile = false } = {}) {
  const hemi = new THREE.HemisphereLight("#ffffff", "#ffffff", 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#ffffff", 1);
  sun.castShadow = true;
  const size = isMobile ? 2048 : 4096; sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 110, bottom: -110, near: 10, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.35;
  scene.add(sun, sun.target);
  return { hemi, sun };
}

/* ---------------- ground ---------------- */
// Fine grain in world space: hides the blur of large ground textures up close and their tiling far away
let grainTex = null;
function addGroundGrain(material, strength, bumpRepeat) {
  grainTex ??= canvasTexture(256, 256, (c, w, h) => {
    const img = c.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 128 + (srand() - .5) * 150; img.data.set([v, v, v, 255], i * 4); }
    c.putImageData(img, 0, 0);
    c.globalAlpha = .5;
    for (let i = 0; i < 260; i++) { c.fillStyle = srand() > .5 ? "#c4c4c4" : "#404040"; c.beginPath(); c.arc(sr(0, w), sr(0, h), sr(.8, 3.2), 0, 7); c.fill(); }
  }, 1);
  grainTex.colorSpace = THREE.NoColorSpace;
  if (bumpRepeat) {
    material.bumpMap = grainTex.clone(); material.bumpMap.repeat.set(...bumpRepeat); material.bumpScale = 1.6;
  }
  material.onBeforeCompile = shader => {
    shader.uniforms.grainMap = { value: grainTex };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGroundPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGroundPos;\nuniform sampler2D grainMap;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        float grain = texture2D(grainMap, vGroundPos * .16).g * .6 + texture2D(grainMap, vGroundPos.yx * .043).g * .4;
        float patches = texture2D(grainMap, vGroundPos * .0021).g;
        diffuseColor.rgb *= 1. + ((grain - .5) * 1.4 + (patches - .5) * .5) * ${strength.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => `ground-grain-${strength}`;
}

function createSteppe(scene) {
  const grassTex = canvasTexture(512, 512, (c, w, h) => {
    c.fillStyle = "#a59c58"; c.fillRect(0, 0, w, h);
    blotches(c, w, h, 900, ["#8f8a48", "#b8ad66", "#9a9a52", "#c2b070"], 3, 26, .15, .4);
    c.strokeStyle = "#7a7a3c"; c.globalAlpha = .35;
    for (let i = 0; i < 1400; i++) { const x = sr(0, w), y = sr(0, h); c.beginPath(); c.moveTo(x, y); c.lineTo(x + sr(-2, 2), y - sr(3, 7)); c.stroke(); }
  }, 60);
  const steppe = new THREE.Mesh(new THREE.CircleGeometry(900, 64), new THREE.MeshStandardMaterial({ name: "steppe", map: grassTex, roughness: 1 }));
  addGroundGrain(steppe.material, .5);
  steppe.rotation.x = -Math.PI / 2; steppe.receiveShadow = true; steppe.name = "steppe"; scene.add(steppe);
}

export function createArenaGround(scene, { isMobile = false, indoor = false } = {}) {
  seed = 7;
  if (!indoor) createSteppe(scene);

  const apronW = FENCE_X * 2 + 6, apronD = NORTH_Z - SOUTH_Z + 6;
  const apronTex = canvasTexture(1024, Math.round(1024 * apronD / apronW), (c, w, h) => {
    c.fillStyle = "#b98f58"; c.fillRect(0, 0, w, h);
    blotches(c, w, h, 1600, ["#a77d48", "#c9a068", "#9c7444"], 4, 40, .08, .22);
  });
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(apronW, apronD), new THREE.MeshStandardMaterial({ name: "apron", map: apronTex, roughness: 1 }));
  addGroundGrain(apron.material, .5, isMobile ? null : [36, 26]);
  apron.rotation.x = -Math.PI / 2; apron.position.set(0, 0.02, (SOUTH_Z + NORTH_Z) / 2); apron.receiveShadow = true; apron.name = "apron"; scene.add(apron);

  const FW = 2048, FH = Math.round(2048 * H / W), S = FW / W;
  const px = x => (x + W / 2) * S, pz = z => (z + H / 2) * S;
  const R = GOAL_RADIUS;
  const fieldTex = canvasTexture(FW, FH, (c, w, h) => {
    c.fillStyle = "#d6ab69"; c.fillRect(0, 0, w, h);
    blotches(c, w, h, 5200, ["#c99a58", "#e3bd80", "#bd8d4f", "#d9b47a"], 6, 110, .05, .16);
    for (const [x, z, r, a] of [[0, 0, 36, .28], [-GOAL_X, 0, R * 3.2, .22], [GOAL_X, 0, R * 3.2, .22], [0, -14.5, 10, .16]]) {
      const g = c.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), r * S);
      g.addColorStop(0, `rgba(140,92,44,${a})`); g.addColorStop(1, "rgba(140,92,44,0)"); c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
    c.fillStyle = "rgba(23,109,159,.07)"; c.fillRect(0, 0, w / 2, h);
    c.fillStyle = "rgba(187,60,49,.07)"; c.fillRect(w / 2, 0, w / 2, h);
    c.lineCap = "round";
    for (let i = 0; i < 90; i++) {
      c.strokeStyle = srand() > .5 ? "rgba(112,74,36,.22)" : "rgba(240,214,160,.25)";
      c.lineWidth = sr(2, 5); c.setLineDash([sr(2, 5), sr(8, 16)]);
      const x0 = sr(0, w), y0 = sr(0, h);
      c.beginPath(); c.moveTo(x0, y0); c.bezierCurveTo(x0 + sr(-500, 500), y0 + sr(-300, 300), x0 + sr(-500, 500), y0 + sr(-300, 300), x0 + sr(-700, 700), y0 + sr(-400, 400)); c.stroke();
    }
    c.setLineDash([]);
    c.save(); c.translate(px(0), pz(0)); c.strokeStyle = "rgba(122,78,34,.32)"; c.lineWidth = 0.9 * S;
    for (let k = 0; k < 4; k++) {
      c.rotate(Math.PI / 2);
      for (const sx of [-1, 1]) {
        c.beginPath(); c.moveTo(0, -1.4 * S);
        c.bezierCurveTo(sx * 1 * S, -4 * S, sx * 4.6 * S, -4.4 * S, sx * 4.4 * S, -2.2 * S);
        c.bezierCurveTo(sx * 4.2 * S, -.6 * S, sx * 2.4 * S, -.8 * S, sx * 2.6 * S, -2 * S); c.stroke();
      }
    }
    c.restore();
    c.strokeStyle = "rgba(250,238,205,.9)"; c.lineWidth = .32 * S;
    const lw = .32 * S / 2;
    c.strokeRect(lw + 6, lw + 6, w - lw * 2 - 12, h - lw * 2 - 12);
    c.beginPath(); c.moveTo(w / 2, 6); c.lineTo(w / 2, h - 6); c.stroke();
    c.beginPath(); c.arc(px(0), pz(0), 8.5 * S, 0, 7); c.stroke();
    c.fillStyle = "rgba(250,238,205,.9)"; c.beginPath(); c.arc(px(0), pz(0), .8 * S, 0, 7); c.fill();
    for (const [x, col] of [[-GOAL_X, COLORS.blue], [GOAL_X, COLORS.red]]) {
      c.setLineDash([1.2 * S, .9 * S]); c.strokeStyle = "rgba(250,238,205,.85)";
      c.beginPath(); c.arc(px(x), pz(0), (R + 3) * S, 0, 7); c.stroke(); c.setLineDash([]);
      c.strokeStyle = col; c.globalAlpha = .55; c.lineWidth = .5 * S;
      c.beginPath(); c.arc(px(x), pz(0), (R + 4) * S, 0, 7); c.stroke(); c.globalAlpha = 1; c.lineWidth = .32 * S;
    }
    c.strokeStyle = "#4fd7c8"; c.globalAlpha = .9; c.lineWidth = .24 * S;
    c.beginPath(); c.arc(px(0), pz(-14.5), 3.2 * S, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(px(-2.55), pz(-14.5)); c.lineTo(px(2.55), pz(-14.5)); c.moveTo(px(0), pz(-17.05)); c.lineTo(px(0), pz(-11.95)); c.stroke();
    c.globalAlpha = 1;
    const e = c.createLinearGradient(0, 0, 0, h);
    e.addColorStop(0, "rgba(150,104,56,.25)"); e.addColorStop(.06, "rgba(150,104,56,0)"); e.addColorStop(.94, "rgba(150,104,56,0)"); e.addColorStop(1, "rgba(150,104,56,.25)");
    c.fillStyle = e; c.fillRect(0, 0, w, h);
  });
  const field = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ name: "field", map: fieldTex, roughness: .96 }));
  addGroundGrain(field.material, .42, isMobile ? null : [30, 20]);
  field.rotation.x = -Math.PI / 2; field.position.y = 0.04; field.receiveShadow = true; field.name = "field"; scene.add(field);

  // Sponsors on the sand outside the lines, where the TV camera looks from
  for (const [i, [x, z, w]] of [[0, 56, 46], [-52, 56, 34], [52, 56, 34]].slice(0, SPONSORS.length).entries()) {
    const name = createGroundSponsor(SPONSORS[i], w, w / 7);
    name.position.x = x; name.position.z = z; scene.add(name);
  }

  return indoor ? null : createGrass(scene, { isMobile });
}

/* ---------------- grass ---------------- */
function createGrass(scene, { isMobile }) {
  seed = 11;
  const pos = [], tip = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.283 + sr(-.4, .4), r = sr(.05, .32), lean = sr(.15, .5), hh = sr(.6, 1), wd = .07;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, sx = -Math.sin(a) * wd, sz = Math.cos(a) * wd;
    pos.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x + Math.cos(a) * lean, hh, z + Math.sin(a) * lean);
    tip.push(0, 0, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(tip.flatMap(() => [0, 1, 0]), 3));
  geo.setAttribute("tip", new THREE.Float32BufferAttribute(tip, 1));
  const time = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ name: "tuft", roughness: 1, side: THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    shader.uniforms.grassTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float tip;\nuniform float grassTime;\nvarying float vTip;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vTip = tip;
        vec2 root = instanceMatrix[3].xz;
        transformed.x += tip * (sin(grassTime * 1.7 + root.x * .09 + root.y * .05) * .16 + sin(grassTime * 4.3 + root.x) * .05);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vTip;")
      // Upward normals on both faces, so blades are lit like the ground they grow from
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(.62, 1.18, vTip);");
  };
  const n = isMobile ? 1800 : 7000, grass = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
  const palette = ["#8f8a48", "#a39a55", "#7c8a46", "#b8a660"];
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    let x, z;
    do {
      if (i % 6 === 0 || srand() < .2) { cx = sr(-190, 190); cz = sr(-150, 150); }
      x = cx + sr(-3, 3); z = cz + sr(-3, 3);
    } while (Math.abs(x) < FENCE_X + 1.5 && z > SOUTH_Z - 1.5 && z < NORTH_Z + 1.5 || Math.abs(z - (NORTH_Z + 7)) < 6.5 && Math.abs(x) < 62 || Math.abs(z - (SOUTH_Z - 7)) < 6.5 && Math.abs(x) < 62);
    const s = sr(.6, 1.5);
    m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, sr(0, 6.283)), new THREE.Vector3(s, s * sr(.7, 1.1), s)); grass.setMatrixAt(i, m);
    grass.setColorAt(i, color.set(palette[Math.floor(srand() * palette.length)]).multiplyScalar(sr(.85, 1.15)));
  }
  grass.name = "tufts"; grass.receiveShadow = true; scene.add(grass);
  return t => { time.value = t; };
}

/* ---------------- fence ---------------- */
export function createArenaFence(scene) {
  const fence = new THREE.Group(); fence.name = "fence";
  function rail(x1, z1, x2, z2) {
    const len = Math.hypot(x2 - x1, z2 - z1), ang = Math.atan2(z2 - z1, x2 - x1);
    for (const y of [.62, 1.22]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(len, .2, .22), M.wood);
      r.position.set((x1 + x2) / 2, y, (z1 + z2) / 2); r.rotation.y = -ang; r.castShadow = true; fence.add(r);
    }
    const n = Math.round(len / 4);
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = new THREE.Mesh(new THREE.CylinderGeometry(.14, .18, 1.6, 7), M.woodDark);
      p.position.set(x1 + (x2 - x1) * t, .8, z1 + (z2 - z1) * t); p.castShadow = true; fence.add(p);
    }
  }
  rail(-FENCE_X, SOUTH_Z, FENCE_X, SOUTH_Z); rail(FENCE_X, SOUTH_Z, FENCE_X, NORTH_Z); rail(FENCE_X, NORTH_Z, -FENCE_X, NORTH_Z); rail(-FENCE_X, NORTH_Z, -FENCE_X, SOUTH_Z);
  for (const [x, z] of [[-FENCE_X, SOUTH_Z], [FENCE_X, SOUTH_Z], [FENCE_X, NORTH_Z], [-FENCE_X, NORTH_Z]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.32, .38, 3.4, 8), M.woodDark); p.position.set(x, 1.7, z); p.castShadow = true; fence.add(p);
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(.55), M.gold); cap.position.set(x, 3.75, z); cap.castShadow = true; fence.add(cap);
  }
  scene.add(fence);
}

/* ---------------- ad boards ---------------- */
const BOARD_H = 2.8;
export function createAdBoards(scene) {
  const boards = new THREE.Group(); boards.name = "adBoards";
  const faces = SPONSORS.map(sponsor => {
    const map = sponsorTexture(sponsor, 1024, 128);
    return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: "#ffffff", emissiveIntensity: .14, roughness: .55 });
  });
  for (const { first, len, pos, ry } of [
    { first: 0, len: FENCE_X * 2 - 6, pos: [0, SOUTH_Z + 1.2], ry: 0 },
    { first: 2, len: H, pos: [-FENCE_X + 1.2, 0], ry: Math.PI / 2 },
    { first: 3, len: H, pos: [FENCE_X - 1.2, 0], ry: -Math.PI / 2 },
  ]) {
    const g = new THREE.Group(); g.position.set(pos[0], BOARD_H / 2 + .2, pos[1]); g.rotation.y = ry;
    const tilt = new THREE.Group(); tilt.rotation.x = -.12; g.add(tilt);
    const back = new THREE.Mesh(new THREE.BoxGeometry(len + .3, BOARD_H + .2, .14), M.woodDark); back.position.z = -.08; back.castShadow = true; tilt.add(back);
    const n = Math.round(len / (BOARD_H * 8)), w = len / n;
    for (let i = 0; i < n; i++) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w - .12, BOARD_H), faces[(first + i) % faces.length]);
      face.position.set((i + .5) * w - len / 2, 0, .001); tilt.add(face);
    }
    boards.add(g);
  }
  // Billboards behind the fence: at both ends of the far stand and along the sides
  [[-74, SOUTH_Z - 6, .32], [74, SOUTH_Z - 6, -.32], [-FENCE_X - 6, -16, Math.PI / 2], [-FENCE_X - 6, 18, Math.PI / 2], [FENCE_X + 6, -16, -Math.PI / 2], [FENCE_X + 6, 18, -Math.PI / 2]].forEach(([x, z, ry], i) => {
    const b = createBillboard(SPONSORS[(i + 1) % SPONSORS.length]); b.position.set(x, 7.6, z); b.rotation.y = ry;
    for (const px of [-8, 8]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(.22, .26, 7.6, 8), M.woodDark); post.position.set(px, -3.9, -.3); post.castShadow = true; b.add(post); }
    boards.add(b);
  });
  scene.add(boards);
}

/* ---------------- stands ---------------- */
function kzFlagTexture() {
  return canvasTexture(256, 128, (c, w, h) => {
    c.fillStyle = "#00a9c7"; c.fillRect(0, 0, w, h); c.fillStyle = "#f2c84b";
    c.beginPath(); c.arc(w * .55, h * .42, h * .16, 0, 7); c.fill();
    c.strokeStyle = "#f2c84b"; c.lineWidth = 3;
    for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; c.beginPath(); c.moveTo(w * .55 + Math.cos(a) * h * .2, h * .42 + Math.sin(a) * h * .2); c.lineTo(w * .55 + Math.cos(a) * h * .28, h * .42 + Math.sin(a) * h * .28); c.stroke(); }
    c.fillRect(w * .1, h * .1, 6, h * .8);
  });
}
export function createStands(scene, { isMobile = false } = {}) {
  seed = 7;
  const awningTex = canvasTexture(512, 64, (c, w, h) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? "#efe4cc" : "#b8442f"; c.fillRect(i * 32, 0, 32, h); } });
  awningTex.wrapS = THREE.RepeatWrapping; awningTex.repeat.set(5, 1);
  const kzFlag = kzFlagTexture();
  const crowds = [];
  const per = isMobile ? 90 : 132;
  for (const [zEdge, dir] of [[NORTH_Z + 3, 1], [SOUTH_Z - 3, -1]]) {
    const g = new THREE.Group(); g.name = dir > 0 ? "standNorth" : "standSouth";
    const L = 116, rows = 7, step = 1.15, rise = .62;
    for (let r = 0; r < rows; r++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(L, rise * (r + 1), step), M.standWood);
      s.position.set(0, rise * (r + 1) / 2, zEdge + dir * (r * step + step / 2)); s.castShadow = s.receiveShadow = true; g.add(s);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(L, rise * rows + 2.6, .4), M.standWood);
    back.position.set(0, (rise * rows + 2.6) / 2, zEdge + dir * (rows * step + .2)); back.castShadow = true; g.add(back);
    const spots = [];
    for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) {
      if (srand() < .1) continue;
      spots.push({ x: -L / 2 + 1 + i * (L - 2) / per + sr(-.15, .15), y: rise * (r + 1), z: zEdge + dir * (r * step + step * .55) });
    }
    const crowd = createCrowd(spots, { castShadow: true });
    g.add(crowd.group); crowds.push(crowd);
    const depth = rows * step + 1.4, topY = rise * rows + 5.2;
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(L + 4, depth + 1.5), new THREE.MeshStandardMaterial({ name: "awning", map: awningTex, roughness: .9, side: THREE.DoubleSide }));
    roof.rotation.x = -Math.PI / 2 + dir * -.14; roof.position.set(0, topY - .5, zEdge + dir * depth / 2); roof.castShadow = true; g.add(roof);
    const valance = new THREE.Mesh(new THREE.PlaneGeometry(L + 4, .9), new THREE.MeshStandardMaterial({ map: awningTex, roughness: .9, side: THREE.DoubleSide }));
    valance.position.set(0, topY - 1.65, zEdge - dir * .7); g.add(valance);
    for (let i = 0; i <= 8; i++) {
      const x = -L / 2 - 1 + i * (L + 2) / 8;
      for (const zz of [zEdge - dir * .6, zEdge + dir * (rows * step + .5)]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(.16, .18, topY, 8), M.woodDark); p.position.set(x, topY / 2, zz); p.castShadow = true; g.add(p);
      }
      if (i % 2 === 0) {
        const fp = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, 3.4, 6), M.woodDark); fp.position.set(x, topY + 1.2, zEdge + dir * (rows * step + .5)); g.add(fp);
        const f = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1, 8, 1), new THREE.MeshStandardMaterial({ map: kzFlag, roughness: .6, side: THREE.DoubleSide }));
        f.position.set(x + 1.1, topY + 2.3, zEdge + dir * (rows * step + .5)); f.userData.wave = true; g.add(f);
      }
    }
    scene.add(g);
  }
  return (t, excitement) => crowds.forEach(crowd => crowd.update(t, excitement));
}

/* ---------------- scoreboard (drop-in replacement for createStadiumScoreboardMesh) ---------------- */
export function createScoreboardV2(scene, hung = null) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 384;
  const ctx = c.getContext("2d");
  const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
  let lastKey = "";
  function update({ blue = 0, red = 0, timer = "00:00", status = "" } = {}) {
    const key = `${blue}|${red}|${timer}|${status}`; if (key === lastKey) return; lastKey = key;
    const w = c.width, h = c.height;
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#2a1a08"); g.addColorStop(1, "#140c03"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 10; ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.textAlign = "center"; ctx.fillStyle = "#f7ecd0"; ctx.font = "700 44px Oswald, Arial"; ctx.fillText("КӨКПАР", w / 2, 82);
    ctx.font = "700 132px Oswald, Arial"; ctx.fillStyle = "#6fc0f0"; ctx.fillText(String(blue), w * .23, 262); ctx.fillStyle = "#ff8b7c"; ctx.fillText(String(red), w * .77, 262);
    ctx.fillStyle = GOLD; ctx.font = "700 64px Oswald, Arial"; ctx.fillText(timer, w / 2, 210);
    ctx.fillStyle = "rgba(242,226,184,.7)"; ctx.font = "600 26px Manrope, Arial"; ctx.fillText(status ? status.toUpperCase() : "kokpar.online", w / 2, 300);
    texture.needsUpdate = true;
  }
  update({});
  const group = new THREE.Group(); group.name = "scoreboard";
  const fr = new THREE.Mesh(new THREE.BoxGeometry(27, 10, .6), M.woodDark); group.add(fr);
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(25.2, 8.4), new THREE.MeshBasicMaterial({ map: texture })); sc.position.z = .31; group.add(sc);
  // On the far side, where the TV camera looks. In the stadium it hangs, in the steppe it stands
  if (!hung) for (const x of [-9.5, 9.5]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.6, 13, .6), M.woodDark); l.position.set(x, -11, 0); group.add(l); }
  if (hung) group.position.set(hung.x, hung.y, hung.z); else group.position.set(0, 17.5, SOUTH_Z - 16);
  scene.add(group);
  return { group, update };
}

/* ---------------- yurts + mountains ---------------- */
export function createYurts(scene) {
  for (const [x, z, s, ry] of [[-108, -18, 1.1, 1.4], [-112, 4, 1, 1.7], [-104, 22, .9, 1.2], [104, -30, 1, -1.6], [110, -8, 1.15, -1.4], [-60, -86, 1, 0], [-46, -92, .85, .3], [70, -88, 1.05, -.2]]) {
    const g = new THREE.Group(); g.name = "yurt";
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 2.4, 32), M.felt); wall.position.y = 1.2; wall.castShadow = wall.receiveShadow = true; g.add(wall);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(3.43, 3.43, .35, 32, 1, true), M.red); band.position.y = 2.1; g.add(band);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 2.2, 32), M.felt); roof.position.y = 3.5; roof.castShadow = true; g.add(roof);
    const sh = new THREE.Mesh(new THREE.TorusGeometry(.7, .14, 8, 24), M.woodDark); sh.rotation.x = Math.PI / 2; sh.position.y = 4.35; g.add(sh);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.8), M.red); door.position.set(0, .9, 3.41); g.add(door);
    g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(s); scene.add(g);
  }
}
// One continuous ring of ridges with a snow line, instead of separate cones
function createRidge(material) {
  const lattice = Array.from({ length: 64 * 64 }, srand);
  const at = (x, y) => lattice[(y & 63) * 64 + (x & 63)];
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  const height = (x, z) => {
    let v = 0, amp = .55, f = .011;
    for (let o = 0; o < 4; o++) { const r = 1 - Math.abs(noise(x * f + 31 + o * 7, z * f + 57) * 2 - 1); v += r * r * amp; amp *= .48; f *= 2.1; }
    return v;
  };
  const segs = 260, rings = 20, r0 = 345, r1 = 610, pos = [], col = [], idx = [];
  const rock = new THREE.Color(), foot = new THREE.Color(1.15, 1.2, .5), snow = new THREE.Color(2.5, 3.1, 2.5);
  for (let j = 0; j <= rings; j++) for (let i = 0; i < segs; i++) {
    const a = i / segs * Math.PI * 2, t = j / rings, r = r0 + (r1 - r0) * t + sr(-4, 4), x = Math.cos(a) * r, z = Math.sin(a) * r;
    const rise = THREE.MathUtils.smoothstep(t, 0, .55), y = -4 + rise * (16 + 128 * Math.pow(height(x, z), 1.35));
    pos.push(x, y, z);
    rock.setScalar(.72 + noise(x * .05, z * .05) * .5);
    rock.lerp(foot, 1 - THREE.MathUtils.smoothstep(y, 6, 34));
    rock.lerp(snow, THREE.MathUtils.smoothstep(y + (noise(x * .06 + 9, z * .06) - .5) * 26, 84, 96));
    col.push(rock.r, rock.g, rock.b);
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) {
    const a = j * segs + i, b = j * segs + (i + 1) % segs; idx.push(a, b, a + segs, b, b + segs, a + segs);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const ridge = new THREE.Mesh(geo, material); ridge.name = "mountain"; return ridge;
}
export function createMountains(scene) {
  const mtn = new THREE.MeshStandardMaterial({ name: "mountain", color: "#9a8aa0", roughness: 1, flatShading: true, vertexColors: true });
  const hills = new THREE.MeshStandardMaterial({ name: "hills", color: "#a29c5e", roughness: 1 });
  addGroundGrain(hills, .5);
  seed = 42;
  scene.add(createRidge(mtn));
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + sr(-.1, .1), r = sr(250, 320), h = sr(5, 11);
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 5, 0, 6.283, 0, Math.PI / 2), hills); m.scale.set(sr(70, 110), h, sr(35, 55));
    m.position.set(Math.cos(a) * r, -1, Math.sin(a) * r); m.rotation.y = -a; m.receiveShadow = true; scene.add(m);
  }
  return mtn;
}

/* ---------------- dust ---------------- */
export function createDust(scene, { isMobile = false } = {}) {
  const n = isMobile ? 300 : 700, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = Math.random() * 160 - 80; pos[i * 3 + 1] = .2 + Math.random() * 6.8; pos[i * 3 + 2] = Math.random() * 115 - 55; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dot = canvasTexture(64, 64, (c, w) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,240,210,1)"); g.addColorStop(1, "rgba(255,240,210,0)"); c.fillStyle = g; c.fillRect(0, 0, w, w); });
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: .55, map: dot, transparent: true, opacity: .45, depthWrite: false, color: "#f4d9a8" }));
  pts.name = "dust"; scene.add(pts);
  return (dt, t) => {
    for (let i = 0; i < n; i++) { pos[i * 3] += dt * (1.2 + Math.sin(i) * .4); pos[i * 3 + 1] += Math.sin(t + i) * dt * .15; if (pos[i * 3] > 80) pos[i * 3] = -80; }
    geo.attributes.position.needsUpdate = true;
  };
}

/* ---------------- goals (replace createGroundGoalMesh / createKazanGoalMesh) ---------------- */
// Позиция и радиус — из игры (GOAL_RADIUS). Возвращают Group с центром в (0,0,0). sign: -1 синие (слева), +1 красные — флаги смотрят от центра поля.
export function createRingGoalMeshV2(color, sign = 1) {
  const g = new THREE.Group(); g.name = "ringGoal"; const R = GOAL_RADIUS;
  const team = new THREE.MeshStandardMaterial({ color, roughness: .6 });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R - .3, 64), new THREE.MeshStandardMaterial({ color: "#ead7a8", roughness: 1 })); disc.rotation.x = -Math.PI / 2; disc.position.y = .06; disc.receiveShadow = true; g.add(disc);
  const inner = new THREE.Mesh(new THREE.RingGeometry(R - 1.2, R - .9, 64), new THREE.MeshStandardMaterial({ color, roughness: .8, transparent: true, opacity: .45 })); inner.rotation.x = -Math.PI / 2; inner.position.y = .07; g.add(inner);
  const kerb = new THREE.Mesh(new THREE.TorusGeometry(R, .28, 10, 96), team); kerb.rotation.x = Math.PI / 2; kerb.position.y = .2; kerb.castShadow = true; g.add(kerb);
  const rope = new THREE.Mesh(new THREE.TorusGeometry(R, .06, 6, 96), M.felt); rope.rotation.x = Math.PI / 2; rope.position.y = .85; g.add(rope);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, p = new THREE.Mesh(new THREE.CylinderGeometry(.09, .11, 1, 6), i % 4 ? M.woodDark : M.gold);
    p.position.set(Math.cos(a) * R, .5, Math.sin(a) * R); p.castShadow = true; g.add(p);
  }
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.1, .12, 6, 8), M.woodDark); pole.position.set(0, 3, s * (R + .6)); pole.castShadow = true; g.add(pole);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2, 8, 1), new THREE.MeshStandardMaterial({ color, roughness: .6, side: THREE.DoubleSide }));
    fl.position.set(sign * 1.2, 5.3, s * (R + .6)); fl.castShadow = true; fl.userData.wave = true; g.add(fl);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(.28), M.gold); tip.position.set(0, 6.15, s * (R + .6)); g.add(tip);
  }
  return g;
}
export function createKazanGoalMeshV2(color, sign = 1) {
  const g = new THREE.Group(); g.name = "kazanGoal"; const k = GOAL_RADIUS / 8;
  const team = new THREE.MeshStandardMaterial({ color, roughness: .6 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.4 * k, 7 * k, 1.1, 48), M.stone); base.position.y = .55; base.castShadow = base.receiveShadow = true; g.add(base);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(6.45 * k, 6.45 * k, .35, 48, 1, true), team); band.position.y = .75; g.add(band);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.3 * k, .9 * k, 16, 64), team); ring.rotation.x = Math.PI / 2; ring.position.y = 1.1 + .9 * k * .2; ring.castShadow = true; g.add(ring);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(5.3 * k, .16, 8, 64), M.gold); trim.rotation.x = Math.PI / 2; trim.position.y = 1.1 + .9 * k + .05; g.add(trim);
  const pit = new THREE.Mesh(new THREE.CircleGeometry(4.5 * k, 48), new THREE.MeshStandardMaterial({ color: "#5a3c20", roughness: 1 })); pit.rotation.x = -Math.PI / 2; pit.position.y = 1.12; g.add(pit);
  for (const s of [-1, 1]) {
    const z = s * 7.6 * k;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.1, .12, 7, 8), M.woodDark); pole.position.set(0, 3.5, z); pole.castShadow = true; g.add(pole);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3, 8, 1), new THREE.MeshStandardMaterial({ color, roughness: .6, side: THREE.DoubleSide }));
    fl.position.set(sign * 1.3, 6.2, z); fl.castShadow = true; fl.userData.wave = true; g.add(fl);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(.3), M.gold); tip.position.set(0, 7.15, z); g.add(tip);
  }
  return g;
}

/* ---------------- flags ---------------- */
function createFlagWaver(scene) {
  let flags = [];
  const collect = () => { flags = []; scene.traverse(o => { if (o.userData.wave) { if (!o.userData.base) o.userData.base = o.geometry.attributes.position.array.slice(); flags.push(o); } }); };
  collect();
  return { collect, update: t => {
    for (const f of flags) {
      const a = f.geometry.attributes.position, b = f.userData.base;
      for (let i = 0; i < a.count; i++) { const x = b[i * 3]; a.array[i * 3 + 2] = Math.sin(t * 4 + x * 2.2) * .12 * (x + 1.3); }
      a.needsUpdate = true;
    }
  } };
}

/* ---------------- entry point ---------------- */
export function createArenaV2(scene, renderer, { venue = "stadium", preset = "golden", isMobile = false } = {}) {
  const indoor = venue === "stadium";
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  scene.background = null;
  const { sky, uniforms } = createArenaSky(scene);
  const { hemi, sun } = createArenaLights(scene, { isMobile });
  const updateGrass = createArenaGround(scene, { isMobile, indoor });
  let stadium = null, updateStands = null, mountainMat = null;
  if (indoor) {
    stadium = createStadium(scene, { fenceX: FENCE_X, southZ: SOUTH_Z, northZ: NORTH_Z, isMobile });
  } else {
    createArenaFence(scene);
    createAdBoards(scene);
    updateStands = createStands(scene, { isMobile });
    createYurts(scene);
    mountainMat = createMountains(scene);
  }
  const scoreboard = createScoreboardV2(scene, stadium?.scoreboard);
  const updateDust = createDust(scene, { isMobile });
  const waver = createFlagWaver(scene);

  function setPreset(name) {
    const p = LIGHT_PRESETS[name] ?? LIGHT_PRESETS.golden;
    uniforms.top.value.set(p.skyTop); uniforms.horizon.value.set(p.skyHorizon); uniforms.sunCol.value.set(p.sunColor); uniforms.sunDir.value.set(...p.sunPos).normalize();
    sun.color.set(p.sunColor); sun.intensity = p.sunIntensity; sun.position.set(...p.sunPos); sun.target.position.set(0, 0, 0);
    hemi.color.set(p.hemiSky); hemi.groundColor.set(p.hemiGround); hemi.intensity = p.hemiIntensity;
    scene.fog = new THREE.Fog(p.fogColor, p.fogNear, p.fogFar);
    renderer.toneMappingExposure = p.exposure; mountainMat?.color.set(p.mountain);
    if (!isMobile) bakeSkyLight(p);
    if (indoor) { sky.visible = false; scene.background = new THREE.Color("#0a0e16"); } // the sky only lent its light
  }

  // Light and reflections from the actual sky instead of a flat fill; mobile keeps the cheaper hemisphere light
  let skyLight = null;
  function bakeSkyLight(p) {
    const envScene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
    const parent = sky.parent;
    uniforms.envPass.value = 1; envScene.add(sky);
    skyLight?.dispose();
    skyLight = pmrem.fromScene(envScene, .03, 1, 2000);
    parent.add(sky); uniforms.envPass.value = 0; pmrem.dispose();
    scene.environment = skyLight.texture; scene.environmentIntensity = .7;
    hemi.intensity = p.hemiIntensity * .5;
  }
  setPreset(indoor ? "stadium" : preset);
  let excitement = .4;

  return {
    scoreboard, sun, setPreset,
    refreshFlags: waver.collect, // вызвать после добавления ворот в сцену
    minCameraHeight: stadium?.minCameraHeight,
    setExcitement(value) { excitement = value; },
    update(dt, t) {
      updateDust(dt, t); waver.update(t); uniforms.time.value = t;
      updateGrass?.(t); updateStands?.(t, excitement); stadium?.update(t, excitement);
    },
    dispose() { skyLight?.dispose(); },
  };
}
