import * as THREE from "three";

// What both arenas share: canvas textures, sponsor panels and the crowd.

/**
 * The sponsors: every board, billboard and screen reads this list, and the first one gets the middle of the sand.
 * `lines` is the name, `logo` an image with a transparent background from public/images/sponsors.
 */
export const SPONSORS = [
  { lines: ["DAUKEY", "KOKPAR CLUB"], logo: "/images/sponsors/daukey.png", background: "#0a0a0a", text: "#ffffff" },
  { lines: ["KOKPAR.ONLINE"], background: "#f0c347", text: "#1a1005" },
  { lines: ["ЖАСТАР КӨКПАР", "ЛИГАСЫ 3×3"], logo: "/images/sponsors/jastar.png", background: "#0d3b2a", text: "#f0ee5f" }
];

export function canvasTexture(width, height, draw, repeat) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat, repeat);
  }
  return texture;
}

/** Logo and name side by side, as large as the panel allows. Low panels take the name in one line. */
function drawSponsor(context, sponsor, image, x, width, height) {
  const lines = width / height > 5 ? [sponsor.lines.join(" ")] : sponsor.lines;
  const logo = sponsor.logo ? height * 0.9 : 0;
  const gap = logo ? height * 0.16 : 0;
  const room = width * 0.94 - logo - gap;
  context.font = "900 100px Arial";
  const widest = Math.max(...lines.map((line) => context.measureText(line).width)) / 100;
  const size = Math.min((height * 0.82) / lines.length, room / widest);
  const left = x + (width - logo - gap - widest * size) / 2;
  if (image) context.drawImage(image, left, (height - logo) / 2, logo, logo);
  context.font = `900 ${size}px Arial`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = sponsor.text;
  lines.forEach((line, i) => {
    context.fillText(line, left + logo + gap + (widest * size) / 2, height / 2 + (i - (lines.length - 1) / 2) * size * 1.12 + size * 0.04);
  });
}

const logos = new Map();
function loadLogo(url) {
  if (!logos.has(url)) {
    logos.set(url, new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => {
        logos.delete(url); // the next match tries again, this one shows the name alone
        resolve(null);
      };
      image.src = url;
    }));
  }
  return logos.get(url);
}

/** Panels side by side: the names at once, the logos as soon as they have loaded. */
function panelTexture(sponsors, width, height, { onGround = false } = {}) {
  const step = width / sponsors.length;
  const draw = (context, images = []) => {
    context.clearRect(0, 0, width, height);
    sponsors.forEach((sponsor, i) => {
      if (!onGround) {
        context.fillStyle = sponsor.background;
        context.fillRect(Math.round(i * step), 0, Math.ceil(step), height);
      }
      drawSponsor(context, sponsor, images[i], i * step, step, height);
    });
    if (onGround) {
      // Chalk: one light colour for the logo and the name
      context.globalCompositeOperation = "source-in";
      context.fillStyle = "#fff6dd";
      context.fillRect(0, 0, width, height);
      context.globalCompositeOperation = "source-over";
    }
  };
  const texture = canvasTexture(width, height, (context) => draw(context));
  Promise.all(sponsors.map((sponsor) => sponsor.logo && loadLogo(sponsor.logo))).then((images) => {
    if (!images.some(Boolean)) return;
    draw(texture.image.getContext("2d"), images);
    texture.needsUpdate = true;
  });
  return texture;
}

/** One sponsor, 8:1 for the boards by the field, 5:2 for the billboards. */
export function sponsorTexture(sponsor, width, height) {
  return panelTexture([sponsor], width, height);
}

/** Metres of screen that show every sponsor once: panels of 8:1, or the logos would look squeezed. */
export const STRIP_LENGTH = SPONSORS.length * 23;

/** All sponsors in a row, for screens that run around the arena. */
export function sponsorStripTexture() {
  const texture = panelTexture(SPONSORS, Math.min(4096, SPONSORS.length * 1024), 128);
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

/** A sponsor laid on the ground, to be read from the TV camera. */
export function createGroundSponsor(sponsor, width, depth) {
  const map = panelTexture([sponsor], 2048, Math.round((2048 * depth) / width), { onGround: true });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0.8, roughness: 1, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.05;
  mesh.receiveShadow = true;
  return mesh;
}

/** Seen from the front only, so it never stands between the camera and the field. */
export function createBillboard(sponsor, { width = 22, glow = 0.15 } = {}) {
  const map = sponsorTexture(sponsor, 1024, 410);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width * 0.4),
    new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: "#ffffff", emissiveIntensity: glow, roughness: 0.6 })
  );
  const frame = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.8, width * 0.4 + 0.8),
    new THREE.MeshStandardMaterial({ color: "#2b1a0c", roughness: 0.8 })
  );
  frame.position.z = -0.05;
  const group = new THREE.Group();
  group.name = "billboard";
  group.add(frame, face);
  return group;
}

const CLOTHES = ["#26384a", "#7d3029", "#ded1a8", "#2e5f62", "#b9852f", "#5a3a6a", "#e9e0cc", "#176d9f", "#bb3c31", "#3f5f2a"];
const SKIN = ["#c99a6e", "#a8774f", "#e0b48a", "#8d6040"];
export const CROWD_COLORS = { clothes: CLOTHES, skin: SKIN };

/** People at the given spots ({ x, y, z, turn }). They jump the higher, the hotter the match. */
export function createCrowd(spots, { castShadow = false } = {}) {
  const time = { value: 0 };
  const energy = { value: 0 };
  const jumping = (material) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.crowdTime = time;
      shader.uniforms.crowdEnergy = energy;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float crowdTime;\nuniform float crowdEnergy;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vec2 seat = instanceMatrix[3].xz;
          float mood = fract(sin(dot(floor(seat * 3.), vec2(12.99, 78.23))) * 43758.5);
          transformed.y += max(0., sin(crowdTime * (5. + mood * 3.) + mood * 40.)) * crowdEnergy * (.25 + mood * .5);`);
    };
    return material;
  };
  const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.8, 0.4), jumping(new THREE.MeshStandardMaterial({ roughness: 0.95 })), spots.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 6, 4), jumping(new THREE.MeshStandardMaterial({ roughness: 0.9 })), spots.length);
  bodies.name = "crowd";
  heads.name = "crowdHeads";
  bodies.castShadow = castShadow;

  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  spots.forEach((spot, i) => {
    const height = 0.9 + Math.random() * 0.2;
    turn.setFromAxisAngle(up, spot.turn ?? 0);
    matrix.compose(new THREE.Vector3(spot.x, spot.y + 0.4 * height, spot.z), turn, new THREE.Vector3(1, height, 1));
    bodies.setMatrixAt(i, matrix);
    bodies.setColorAt(i, color.set(pick(CLOTHES)));
    matrix.makeTranslation(spot.x, spot.y + 0.8 * height + 0.2, spot.z);
    heads.setMatrixAt(i, matrix);
    heads.setColorAt(i, color.set(pick(SKIN)));
  });

  const group = new THREE.Group();
  group.add(bodies, heads);
  return {
    group,
    update(t, excitement) {
      time.value = t;
      // Calm play barely moves them, a goal gets everybody up
      energy.value += (Math.max(0, excitement - 0.35) * 1.5 - energy.value) * 0.05;
    }
  };
}
