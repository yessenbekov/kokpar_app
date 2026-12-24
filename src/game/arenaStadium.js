import * as THREE from "three";
import {
  canvasTexture, createBillboard, createCrowd, CROWD_COLORS, sponsorStripTexture, STRIP_LENGTH
} from "./arenaKit.js";
import { SPONSORS } from "../app/sponsors.js";

// The covered stadium: one bowl swept around the field. Every surface faces inwards, so a camera
// behind the stands or above the roof looks straight through them at the match.

const WALL_TOP = 3.1;
const ROW_DEPTH = 1.3;
const ROW_RISE = 0.8;
const ROWS = 8;
const LOWER_DEPTH = ROWS * ROW_DEPTH;
const LOWER_TOP = WALL_TOP + ROWS * ROW_RISE;
const SCREEN_TOP = LOWER_TOP + 2.7;
const UPPER_DEPTH = 12;
const UPPER_TOP = SCREEN_TOP + 9;
const ROOF_EDGE = 34;
const ROOF_TOP = 44;
const CORNER = 10;
const CORNER_STEPS = 9;

/** The outline of the bowl, `offset` metres outside its inner wall. */
function outline({ halfX, halfZ, centerZ }, offset) {
  const x = halfX + offset;
  const z = halfZ + offset;
  const radius = Math.max(CORNER + offset, 2);
  const points = [];
  for (const [sx, sz, start] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= CORNER_STEPS; i += 1) {
      const angle = (start + i / CORNER_STEPS) * (Math.PI / 2);
      points.push({
        x: sx * (x - radius) + Math.cos(angle) * radius,
        z: centerZ + sz * (z - radius) + Math.sin(angle) * radius,
        inX: -Math.cos(angle),
        inZ: -Math.sin(angle)
      });
    }
  }
  points.push({ ...points[0] });
  return points;
}

/** Sweeps a profile of [offset, height] points around the bowl. Texture: u in metres, v from 0 to 1. */
function sweep(size, profile) {
  const lines = profile.map(([offset]) => outline(size, offset));
  const along = [0];
  for (let i = 1; i < lines[0].length; i += 1) {
    along.push(along[i - 1] + Math.hypot(lines[0][i].x - lines[0][i - 1].x, lines[0][i].z - lines[0][i - 1].z));
  }
  const position = [];
  const uv = [];
  for (let j = 0; j < profile.length - 1; j += 1) {
    for (let i = 0; i < along.length - 1; i += 1) {
      const corner = (row, column) => {
        const point = lines[row][column];
        position.push(point.x, profile[row][1], point.z);
        uv.push(along[column], row / (profile.length - 1));
      };
      corner(j, i); corner(j, i + 1); corner(j + 1, i + 1);
      corner(j, i); corner(j + 1, i + 1); corner(j + 1, i);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return { geometry, length: along[along.length - 1] };
}

function paintedCrowdTexture() {
  const rows = 9;
  const texture = canvasTexture(1024, 512, (context, width, height) => {
    context.fillStyle = "#1d2a40";
    context.fillRect(0, 0, width, height);
    const row = height / rows;
    for (let r = 0; r < rows; r += 1) {
      const floor = (r + 1) * row;
      context.fillStyle = "#2c3f5e";
      context.fillRect(0, floor - row * 0.16, width, row * 0.16);
      for (let x = 14; x < width; x += 30) {
        if (Math.random() < 0.12) continue;
        const px = x + (Math.random() - 0.5) * 8;
        context.fillStyle = CROWD_COLORS.clothes[Math.floor(Math.random() * CROWD_COLORS.clothes.length)];
        context.fillRect(px - 9, floor - row * 0.62, 18, row * 0.5);
        context.fillStyle = CROWD_COLORS.skin[Math.floor(Math.random() * CROWD_COLORS.skin.length)];
        context.beginPath();
        context.arc(px, floor - row * 0.74, 6.5, 0, 7);
        context.fill();
      }
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

function roofTexture() {
  const texture = canvasTexture(512, 512, (context, width, height) => {
    context.fillStyle = "#141b28";
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "#3a475c";
    context.lineWidth = 9;
    for (let y = 0; y <= height; y += 128) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke();
    }
    context.beginPath(); context.moveTo(0, 0); context.lineTo(width / 2, height); context.lineTo(width, 0); context.stroke();
    context.fillStyle = "#ffffff";
    context.fillRect(width * 0.2, height * 0.8, width * 0.6, 26);
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createStadium(scene, { fenceX, southZ, northZ, isMobile = false }) {
  const size = { halfX: fenceX + 3, halfZ: (northZ - southZ) / 2 + 3, centerZ: (northZ + southZ) / 2 };
  const stadium = new THREE.Group();
  stadium.name = "stadium";
  const add = (profile, material, metresPerRepeat = 1) => {
    const { geometry, length } = sweep(size, profile);
    // A whole number of repeats, or the picture breaks where the ring closes
    const repeats = Math.max(1, Math.round(length / metresPerRepeat));
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, (uv.getX(i) / length) * repeats);
    const mesh = new THREE.Mesh(geometry, material);
    stadium.add(mesh);
    return mesh;
  };

  const base = new THREE.Mesh(new THREE.CircleGeometry(260, 48), new THREE.MeshBasicMaterial({ color: "#0a0e16" }));
  base.rotation.x = -Math.PI / 2;
  base.position.y = -0.05;
  stadium.add(base);

  // Two rings of screens: by the field and between the tiers
  const fieldStrip = sponsorStripTexture();
  const tierStrip = fieldStrip.clone();
  add([[0, 0], [0, WALL_TOP]], new THREE.MeshBasicMaterial({ map: fieldStrip, color: "#d8d8d8" }), STRIP_LENGTH);
  add([[LOWER_DEPTH, LOWER_TOP], [LOWER_DEPTH, SCREEN_TOP]], new THREE.MeshBasicMaterial({ map: tierStrip, color: "#d8d8d8" }), STRIP_LENGTH);

  const steps = [[0, WALL_TOP]];
  for (let r = 0; r < ROWS; r += 1) {
    steps.push([(r + 1) * ROW_DEPTH, WALL_TOP + r * ROW_RISE], [(r + 1) * ROW_DEPTH, WALL_TOP + (r + 1) * ROW_RISE]);
  }
  add(steps, new THREE.MeshStandardMaterial({ color: "#2f4a72", roughness: 0.9 }));
  add([[LOWER_DEPTH, SCREEN_TOP], [LOWER_DEPTH + UPPER_DEPTH, UPPER_TOP]], new THREE.MeshStandardMaterial({ map: paintedCrowdTexture(), roughness: 1 }), 24);
  add([[LOWER_DEPTH + UPPER_DEPTH, UPPER_TOP], [LOWER_DEPTH + UPPER_DEPTH, ROOF_EDGE]], new THREE.MeshStandardMaterial({ color: "#1c273a", roughness: 1 }));

  const roofMap = roofTexture();
  const roofMaterial = new THREE.MeshBasicMaterial({ map: roofMap });
  add([[LOWER_DEPTH + UPPER_DEPTH, ROOF_EDGE], [-18, ROOF_TOP]], roofMaterial, 18);
  const inner = outline(size, -18);
  const cap = [];
  const capUv = [];
  for (let i = 0; i < inner.length - 1; i += 1) {
    for (const point of [inner[i], inner[i + 1], { x: 0, z: size.centerZ }]) {
      cap.push(point.x, ROOF_TOP, point.z);
      capUv.push(point.x / 18, point.z / 18);
    }
  }
  const capGeometry = new THREE.BufferGeometry();
  capGeometry.setAttribute("position", new THREE.Float32BufferAttribute(cap, 3));
  capGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(capUv, 2));
  stadium.add(new THREE.Mesh(capGeometry, roofMaterial));

  // People in the lower tier are real, the upper one is painted
  const spots = [];
  const spacing = isMobile ? 1.9 : 1.05;
  for (let r = 0; r < ROWS; r += 1) {
    const line = outline(size, (r + 0.55) * ROW_DEPTH);
    let next = Math.random();
    let walked = 0;
    for (let i = 1; i < line.length; i += 1) {
      const from = line[i - 1];
      const to = line[i];
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      while (next < walked + length) {
        const share = (next - walked) / length;
        if (Math.random() > 0.1) {
          spots.push({
            x: from.x + (to.x - from.x) * share,
            y: WALL_TOP + r * ROW_RISE,
            z: from.z + (to.z - from.z) * share,
            turn: Math.atan2(from.inX, from.inZ)
          });
        }
        next += spacing * (0.9 + Math.random() * 0.2);
      }
      walked += length;
    }
  }
  const crowd = createCrowd(spots);
  stadium.add(crowd.group);

  // Billboards hang in front of the upper tier, beside the scoreboard and on both sides
  const hang = LOWER_DEPTH - 0.4;
  const y = SCREEN_TOP + 5.2;
  [
    [-34, southZ - 3 - hang, 0], [34, southZ - 3 - hang, 0],
    [-(fenceX + 3 + hang), size.centerZ - 14, Math.PI / 2], [-(fenceX + 3 + hang), size.centerZ + 16, Math.PI / 2],
    [fenceX + 3 + hang, size.centerZ - 14, -Math.PI / 2], [fenceX + 3 + hang, size.centerZ + 16, -Math.PI / 2]
  ].forEach(([x, z, turn], i) => {
    const billboard = createBillboard(SPONSORS[i % SPONSORS.length], { width: 24, glow: 0.7 });
    billboard.position.set(x, y, z);
    billboard.rotation.y = turn;
    stadium.add(billboard);
  });

  scene.add(stadium);

  return {
    scoreboard: { x: 0, y: SCREEN_TOP + 5, z: southZ - 3 - hang },
    /** Keeps a low camera above the stands when a rider hugs the wall. */
    minCameraHeight(x, z) {
      const out = Math.max(Math.abs(x) - size.halfX, Math.abs(z - size.centerZ) - size.halfZ);
      if (out <= 0) return 0;
      if (out < LOWER_DEPTH) return WALL_TOP + (out / ROW_DEPTH) * ROW_RISE + 3.5;
      return SCREEN_TOP + ((out - LOWER_DEPTH) / UPPER_DEPTH) * (UPPER_TOP - SCREEN_TOP) + 3.5;
    },
    update(time, excitement) {
      fieldStrip.offset.x = (time / STRIP_LENGTH) % 1;
      tierStrip.offset.x = (-time / STRIP_LENGTH) % 1;
      crowd.update(time, excitement);
    }
  };
}
