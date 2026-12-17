import * as THREE from "three";

const MAX_PARTICLES = 300;
const PARTICLE_LIFETIME = 1.2;
const EMIT_INTERVAL = 0.045;
const MIN_SPEED = 2.5;

export function createDustSystem(scene) {
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const alphas = new Float32Array(MAX_PARTICLES);
  const ages = new Float32Array(MAX_PARTICLES);
  const lifetimes = new Float32Array(MAX_PARTICLES);
  const velocities = new Float32Array(MAX_PARTICLES * 3);
  const sizes = new Float32Array(MAX_PARTICLES);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("alpha", new THREE.BufferAttribute(alphas, 1));
  geo.setAttribute("size", new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: `
      attribute float alpha;
      attribute float size;
      varying float vAlpha;
      void main() {
        vAlpha = alpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * (200.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.1, d) * vAlpha;
        gl_FragColor = vec4(0.82, 0.74, 0.58, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  let activeCount = 0;
  let nextSlot = 0;
  const emitTimers = new Map(); // riderId -> timer

  function emit(x, y, z, speed) {
    const idx = nextSlot % MAX_PARTICLES;
    nextSlot++;
    if (activeCount < MAX_PARTICLES) activeCount++;

    const spread = 0.6 + Math.random() * 0.4;
    positions[idx * 3 + 0] = x + (Math.random() - 0.5) * spread;
    positions[idx * 3 + 1] = y + Math.random() * 0.3;
    positions[idx * 3 + 2] = z + (Math.random() - 0.5) * spread;

    velocities[idx * 3 + 0] = (Math.random() - 0.5) * 1.2;
    velocities[idx * 3 + 1] = 0.4 + Math.random() * 0.8;
    velocities[idx * 3 + 2] = (Math.random() - 0.5) * 1.2;

    const speedFactor = Math.min(speed / 12, 1);
    sizes[idx] = 1.5 + speedFactor * 2.5 + Math.random() * 1.5;
    lifetimes[idx] = PARTICLE_LIFETIME * (0.7 + Math.random() * 0.6);
    ages[idx] = 0;
    alphas[idx] = 0.0;
  }

  function update(dt, riders) {
    // emit from riders
    for (const rider of riders) {
      const speed = Math.hypot(rider.vx ?? 0, rider.vz ?? 0);
      if (speed < MIN_SPEED) {
        emitTimers.delete(rider.id);
        continue;
      }
      const timer = (emitTimers.get(rider.id) ?? 0) - dt;
      if (timer <= 0) {
        const groundY = 0.05;
        emit(rider.x, groundY, rider.z, speed);
        emitTimers.set(rider.id, EMIT_INTERVAL * (1 - speed / 20));
      } else {
        emitTimers.set(rider.id, timer);
      }
    }

    // update particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (ages[i] >= lifetimes[i]) continue;
      ages[i] += dt;
      const t = Math.min(ages[i] / lifetimes[i], 1);

      positions[i * 3 + 0] += velocities[i * 3 + 0] * dt;
      positions[i * 3 + 1] += velocities[i * 3 + 1] * dt * (1 - t);
      positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;

      // fade in then out
      alphas[i] = t < 0.15
        ? t / 0.15 * 0.55
        : (1 - t) * 0.55;
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.alpha.needsUpdate = true;
    geo.attributes.size.needsUpdate = true;
  }

  function dispose() {
    scene.remove(points);
    geo.dispose();
    mat.dispose();
  }

  return { update, dispose };
}
