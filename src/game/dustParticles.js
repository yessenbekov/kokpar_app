import * as THREE from "three";

const PARTICLE_LIFETIME = 1.1;
const EMIT_INTERVAL_SLOW = 0.12;
const EMIT_INTERVAL_FAST = 0.045;
const MIN_SPEED = 3;
const FULL_SPEED = 19;
const MAX_ALPHA = 0.34;
const HOOF_OFFSET = 1.5; // dust rises behind the horse, not under the saddle

/** Trailing dust. World-sized soft sprites, so they look the same at any resolution or pixel ratio. */
export function createDustSystem(scene, { maxParticles = 300 } = {}) {
  const positions = new Float32Array(maxParticles * 3);
  const velocities = new Float32Array(maxParticles * 3);
  const alphas = new Float32Array(maxParticles);
  const sizes = new Float32Array(maxParticles);
  const startSizes = new Float32Array(maxParticles);
  const strengths = new Float32Array(maxParticles);
  const ages = new Float32Array(maxParticles);
  const lifetimes = new Float32Array(maxParticles);

  const geometry = new THREE.BufferGeometry();
  for (const [name, array, itemSize] of [["position", positions, 3], ["alpha", alphas, 1], ["size", sizes, 1]]) {
    const attribute = new THREE.BufferAttribute(array, itemSize);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
  }

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color("#d9b184") },
      uViewportHeight: { value: 1 }
    },
    vertexShader: `
      attribute float alpha;
      attribute float size;
      uniform float uViewportHeight;
      varying float vAlpha;
      void main() {
        vAlpha = alpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * projectionMatrix[1][1] * uViewportHeight * 0.5 / -mv.z;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vAlpha;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false
  });

  const points = new THREE.Points(geometry, material);
  points.name = "hoofDust";
  points.frustumCulled = false;
  scene.add(points);

  let nextSlot = 0;
  const emitTimers = new WeakMap(); // rider object -> seconds until next puff

  function emit(rider, speed) {
    const i = nextSlot;
    nextSlot = (nextSlot + 1) % maxParticles;

    const dirX = rider.vx / speed;
    const dirZ = rider.vz / speed;
    const power = Math.min(speed / FULL_SPEED, 1);

    positions[i * 3] = rider.x - dirX * HOOF_OFFSET + (Math.random() - 0.5) * 1.1;
    positions[i * 3 + 1] = 0.2 + Math.random() * 0.25;
    positions[i * 3 + 2] = rider.z - dirZ * HOOF_OFFSET + (Math.random() - 0.5) * 1.1;
    velocities[i * 3] = rider.vx * 0.12 + (Math.random() - 0.5) * 1.3;
    velocities[i * 3 + 1] = 0.5 + Math.random() * 0.9;
    velocities[i * 3 + 2] = rider.vz * 0.12 + (Math.random() - 0.5) * 1.3;
    startSizes[i] = 0.7 + power * 0.6 + Math.random() * 0.4;
    strengths[i] = MAX_ALPHA * (0.35 + power * 0.65);
    lifetimes[i] = PARTICLE_LIFETIME * (0.7 + Math.random() * 0.6);
    ages[i] = 0;
  }

  function update(dt, riders) {
    for (const rider of riders) {
      const speed = Math.hypot(rider.vx, rider.vz);
      if (speed < MIN_SPEED) continue;

      const timer = (emitTimers.get(rider) ?? 0) - dt;
      if (timer > 0) {
        emitTimers.set(rider, timer);
        continue;
      }
      const power = Math.min(speed / FULL_SPEED, 1);
      emit(rider, speed);
      emitTimers.set(rider, EMIT_INTERVAL_SLOW + (EMIT_INTERVAL_FAST - EMIT_INTERVAL_SLOW) * power);
    }

    for (let i = 0; i < maxParticles; i += 1) {
      if (ages[i] >= lifetimes[i]) continue;
      ages[i] += dt;
      const t = Math.min(ages[i] / lifetimes[i], 1);

      positions[i * 3] += velocities[i * 3] * dt * (1 - t);
      positions[i * 3 + 1] += velocities[i * 3 + 1] * dt * (1 - t);
      positions[i * 3 + 2] += velocities[i * 3 + 2] * dt * (1 - t);
      sizes[i] = startSizes[i] * (1 + t * 1.7);
      alphas[i] = strengths[i] * (t < 0.12 ? t / 0.12 : (1 - t) / 0.88);
    }

    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.alpha.needsUpdate = true;
    geometry.attributes.size.needsUpdate = true;
  }

  return {
    update,
    setViewportHeight(pixels) {
      material.uniforms.uViewportHeight.value = pixels;
    },
    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
    }
  };
}
