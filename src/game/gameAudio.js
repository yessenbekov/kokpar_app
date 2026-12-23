// Procedural game audio via Web Audio API — no external files needed.
// Event sounds are triggered from feedback.js; hoofbeats and crowd are driven by the game loop.

// Hits per gait cycle, as fractions of the cycle.
const WALK_BEATS = [0, 0.25, 0.5, 0.75];
const GALLOP_BEATS = [0, 0.17, 0.34]; // three quick beats, then the airborne pause
const GALLOP_FROM_RATIO = 0.55;
const HOOF_MIN_RATIO = 0.1;
const CROWD_GAIN = 0.06;

let ctx = null;
let masterGain = null;
let noiseBuffer = null;
let volume = 1;
let muted = false;
let paused = false;

function getCtx() {
  if (ctx) return ctx;
  const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContextClass) return null;

  ctx = new AudioContextClass();
  masterGain = ctx.createGain();
  masterGain.gain.value = muted ? 0 : volume;
  masterGain.connect(ctx.destination);
  return ctx;
}

function getNoiseBuffer(c) {
  if (noiseBuffer) return noiseBuffer;
  noiseBuffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

// One-shots are skipped while the context is suspended, otherwise they pile up and fire together on resume.
function canPlay() {
  return Boolean(ctx) && ctx.state === "running" && !muted && !paused;
}

function applyMasterGain() {
  if (masterGain) masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
}

/** Browsers only start audio after a user gesture — call this from input handlers. */
export function unlockAudio() {
  const c = getCtx();
  if (c && c.state === "suspended" && !paused) c.resume().catch(() => {});
}

export function setMasterVolume(v) {
  volume = Math.max(0, Math.min(1, v));
  applyMasterGain();
}

export function setAudioMuted(nextMuted) {
  muted = nextMuted;
  applyMasterGain();
}

export function setAudioPaused(nextPaused) {
  paused = nextPaused;
  if (!ctx) return;
  if (paused) ctx.suspend().catch(() => {});
  else ctx.resume().catch(() => {});
}

function playTone({ type, from, to, at = 0, duration, gain }) {
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const envelope = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + duration);
  envelope.gain.setValueAtTime(gain, start);
  envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(envelope);
  envelope.connect(masterGain);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

function playNoise({ filter, frequency, duration, gain, attack = 0.002, q = 0.8 }) {
  const start = ctx.currentTime;
  const source = ctx.createBufferSource();
  const biquad = ctx.createBiquadFilter();
  const envelope = ctx.createGain();
  source.buffer = getNoiseBuffer(ctx);
  source.loop = true;
  biquad.type = filter;
  biquad.frequency.value = frequency;
  biquad.Q.value = q;
  envelope.gain.setValueAtTime(0.001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + attack);
  envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
  source.connect(biquad);
  biquad.connect(envelope);
  envelope.connect(masterGain);
  source.start(start, Math.random());
  source.stop(start + duration + 0.03);
}

// --- Hoofbeats: stepped by the game loop, so they follow speed, slow motion and pause ---
let hoofPhase = 0;

function hoofHit(ratio, accent) {
  const gain = (0.1 + ratio * 0.2) * accent;
  const pitch = 82 + Math.random() * 22;
  playTone({ type: "sine", from: pitch, to: 34, duration: 0.09, gain });
  playNoise({ filter: "lowpass", frequency: 420 + ratio * 380, duration: 0.05, gain: gain * 0.5 });
}

export function updateHoofbeats(dt, speedRatio) {
  if (speedRatio < HOOF_MIN_RATIO) {
    hoofPhase = 0;
    return;
  }

  const gallop = speedRatio >= GALLOP_FROM_RATIO;
  const beats = gallop ? GALLOP_BEATS : WALK_BEATS;
  const cyclesPerSecond = gallop ? 1.5 + speedRatio * 0.8 : 0.8 + speedRatio * 1.4;
  const previous = hoofPhase;
  const next = previous + dt * cyclesPerSecond;

  if (canPlay()) {
    beats.forEach((beat, index) => {
      const hit = (beat >= previous && beat < next) || beat + 1 < next;
      if (hit) hoofHit(speedRatio, index === beats.length - 1 ? 1 : 0.78);
    });
  }
  hoofPhase = next % 1;
}

// --- Crowd ambience ---
let crowdNode = null;
let crowdGain = null;
let crowdIntensity = 0;

export function startCrowd(intensity = 0.4) {
  const c = getCtx();
  if (!c || crowdNode) return;

  crowdGain = c.createGain();
  crowdGain.gain.value = 0;
  crowdGain.connect(masterGain);

  crowdNode = c.createBufferSource();
  crowdNode.buffer = getNoiseBuffer(c);
  crowdNode.loop = true;

  // Two bandpass bands make white noise read as a distant murmur
  for (const [frequency, q] of [[320, 0.8], [680, 1.2]]) {
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = frequency;
    band.Q.value = q;
    crowdNode.connect(band);
    band.connect(crowdGain);
  }

  crowdNode.start();
  crowdIntensity = intensity;
  crowdGain.gain.setTargetAtTime(intensity * CROWD_GAIN, c.currentTime, 1.5);
}

export function setCrowdIntensity(intensity) {
  if (!crowdGain || Math.abs(intensity - crowdIntensity) < 0.04) return;
  crowdIntensity = intensity;
  crowdGain.gain.setTargetAtTime(intensity * CROWD_GAIN, ctx.currentTime, 0.5);
}

function stopCrowd() {
  try { crowdNode?.stop(); } catch { /* already stopped */ }
  crowdNode = null;
  crowdGain = null;
  crowdIntensity = 0;
}

// --- One-shot events ---
export function playGrabSound() {
  if (!canPlay()) return;
  [440, 554, 659, 880].forEach((freq, i) => {
    playTone({ type: "triangle", from: freq, to: freq * 1.5, at: i * 0.06, duration: 0.3, gain: 0.12 });
  });
}

export function playGoalSound() {
  if (!canPlay()) return;
  [523, 659, 784, 1047].forEach((freq, i) => {
    playTone({ type: "sine", from: freq, to: freq, at: i * 0.12, duration: 0.55, gain: 0.2 });
  });
  playNoise({ filter: "bandpass", frequency: 760, duration: 2.6, gain: 0.16, attack: 0.35 });
}

export function playTackleSound() {
  if (!canPlay()) return;
  playTone({ type: "triangle", from: 125, to: 40, duration: 0.24, gain: 0.4 });
  playNoise({ filter: "lowpass", frequency: 900, duration: 0.12, gain: 0.22 });
}

export function destroyAudio() {
  stopCrowd();
  ctx?.close().catch(() => {});
  ctx = null;
  masterGain = null;
  noiseBuffer = null;
  hoofPhase = 0;
  paused = false;
}
