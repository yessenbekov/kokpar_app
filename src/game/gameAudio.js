// Match audio via Web Audio API: real recordings, with a synthesized sound standing in while one is missing.
// Event sounds are triggered from feedback.js; hoofbeats, horses and crowd are driven by the game loop.
import { decodeSample, decodeSamples, playSample } from "./soundSamples.js";

// Hits per gait cycle, as fractions of the cycle.
const WALK_BEATS = [0, 0.25, 0.5, 0.75];
const GALLOP_BEATS = [0, 0.17, 0.34]; // three quick beats, then the airborne pause
const GALLOP_FROM_RATIO = 0.55;
const HOOF_MIN_RATIO = 0.1;
const CROWD_GAIN = 0.06; // of the synthesized murmur
const HOOF_SOUNDS = 6;
const HEARING_RANGE = 26; // metres
const OTHER_HORSES = 3; // how many of the nearest are heard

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
  decodeSamples(ctx);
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

function play(name, options) {
  return playSample(ctx, masterGain, name, options);
}

const around = (value, spread) => value * (1 + (Math.random() * 2 - 1) * spread);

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
const hoofPhases = new Map(); // rider -> where its horse is in the gait cycle

function hoofHit(ratio, accent, loudness, pan) {
  const sample = `hoof${1 + Math.floor(Math.random() * HOOF_SOUNDS)}`;
  if (play(sample, { gain: (0.24 + ratio * 0.42) * accent * loudness, rate: around(0.98, 0.09), pan })) return;
  if (loudness < 1) return; // the synthesized hoofbeat is only for the player's own horse

  const gain = (0.1 + ratio * 0.2) * accent;
  const pitch = 82 + Math.random() * 22;
  playTone({ type: "sine", from: pitch, to: 34, duration: 0.09, gain });
  playNoise({ filter: "lowpass", frequency: 420 + ratio * 380, duration: 0.05, gain: gain * 0.5 });
}

function stepHooves(rider, dt, speedRatio, loudness, pan) {
  if (speedRatio < HOOF_MIN_RATIO) {
    hoofPhases.delete(rider);
    return;
  }

  const gallop = speedRatio >= GALLOP_FROM_RATIO;
  const beats = gallop ? GALLOP_BEATS : WALK_BEATS;
  const cyclesPerSecond = gallop ? 1.5 + speedRatio * 0.8 : 0.8 + speedRatio * 1.4;
  // A horse coming into earshot starts anywhere in its cycle, or they would all step together
  const previous = hoofPhases.get(rider) ?? (loudness < 1 ? Math.random() : 0);
  const next = previous + dt * cyclesPerSecond;

  if (canPlay()) {
    beats.forEach((beat, index) => {
      const hit = (beat >= previous && beat < next) || beat + 1 < next;
      if (hit) hoofHit(speedRatio, index === beats.length - 1 ? 1 : 0.78, loudness, pan);
    });
  }
  hoofPhases.set(rider, next % 1);
}

const speedRatioOf = (rider) => Math.min(1, Math.hypot(rider.vx, rider.vz) / Math.max(rider.maxSpeed, 1));

/** `player` is null for a spectator or after the match; `right` is the camera's right side on the ground. */
export function updateHoofbeats(dt, riders, player, listener, right) {
  if (player) stepHooves(player, dt, speedRatioOf(player), 1, 0);

  const others = riders
    .filter((rider) => rider !== player)
    .map((rider) => ({ rider, distance: Math.hypot(rider.x - listener.x, rider.z - listener.z) }))
    .sort((a, b) => a.distance - b.distance);
  others.forEach(({ rider, distance }, index) => {
    if (index >= OTHER_HORSES || distance > HEARING_RANGE) {
      hoofPhases.delete(rider);
      return;
    }
    const side = ((rider.x - listener.x) * right.x + (rider.z - listener.z) * right.z) / Math.max(distance, 4);
    stepHooves(rider, dt, speedRatioOf(rider), 0.6 * (1 - distance / HEARING_RANGE) ** 1.4, side * 0.7);
  });
}

// --- A horse snorts now and then, rarely one neighs in the distance ---
let nextHorseVoice = 9;

export function updateHorseVoices(dt) {
  nextHorseVoice -= dt;
  if (nextHorseVoice > 0) return;
  nextHorseVoice = 14 + Math.random() * 16;
  if (!canPlay()) return;
  if (Math.random() < 0.25) play("whinny", { gain: 0.16, rate: around(1, 0.06), pan: Math.random() - 0.5 });
  else play(Math.random() < 0.5 ? "snort1" : "snort2", { gain: 0.3, rate: around(1, 0.07) });
}

// --- Crowd ambience ---
const LOOP_MARGIN = 0.2; // each loop file repeats this much at both ends, to hide the codec's padding
// The steppe has a small crowd in the open, so there it is mostly wind
const AMBIENCE = {
  stadium: { crowd: 0.34 },
  steppe: { crowd: 0.13, wind: 0.32 }
};
let ambience = null; // { crowdGain, scale, sources }
let crowdIntensity = 0;

function startLoop(name, output) {
  const audio = ctx; // the match may be over before the file is decoded
  return decodeSample(audio, name).then((buffer) => {
    if (!buffer || audio !== ctx) return null;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = LOOP_MARGIN;
    source.loopEnd = buffer.duration - LOOP_MARGIN;
    source.connect(output);
    source.start(0, LOOP_MARGIN);
    return source;
  });
}

function startMurmur(output) {
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  noise.loop = true;
  // Two bandpass bands make white noise read as a distant murmur
  for (const [frequency, q] of [[320, 0.8], [680, 1.2]]) {
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = frequency;
    band.Q.value = q;
    noise.connect(band);
    band.connect(output);
  }
  noise.start();
  return noise;
}

export async function startCrowd(venue, intensity = 0.4) {
  if (!getCtx() || ambience) return;
  const levels = AMBIENCE[venue] ?? AMBIENCE.stadium;
  const crowdGain = ctx.createGain();
  crowdGain.gain.value = 0;
  crowdGain.connect(masterGain);
  const current = { crowdGain, scale: levels.crowd, sources: [] };
  ambience = current;
  crowdIntensity = intensity;

  const keep = (source) => {
    if (!source) return;
    if (ambience === current) current.sources.push(source);
    else { try { source.stop(); } catch { /* its context is closed */ } }
  };

  if (levels.wind) {
    const windGain = ctx.createGain();
    windGain.gain.value = levels.wind;
    windGain.connect(masterGain);
    startLoop("wind", windGain).then(keep);
  }

  const crowd = await startLoop("crowd", crowdGain);
  if (ambience !== current) { keep(crowd); return; }
  if (!crowd) current.scale = CROWD_GAIN;
  keep(crowd ?? startMurmur(crowdGain));
  crowdGain.gain.setTargetAtTime(crowdIntensity * current.scale, ctx.currentTime, 1.5);
}

export function setCrowdIntensity(intensity) {
  if (!ambience || Math.abs(intensity - crowdIntensity) < 0.04) return;
  crowdIntensity = intensity;
  ambience.crowdGain.gain.setTargetAtTime(intensity * ambience.scale, ctx.currentTime, 0.5);
}

function stopCrowd() {
  for (const source of ambience?.sources ?? []) {
    try { source.stop(); } catch { /* already stopped */ }
  }
  ambience = null;
  crowdIntensity = 0;
}

// --- One-shot events. Each returns false when its recording is not there, so that a synthesized one can play ---
const oneOf = (...names) => names[Math.floor(Math.random() * names.length)];

export function playWhistle(gain = 0.32) {
  return canPlay() && play("whistle", { gain });
}

export function playStrap(gain = 0.4) {
  return canPlay() && play(oneOf("strap1", "strap2"), { gain, rate: around(0.85, 0.08) });
}

export function playHit(strong) {
  return canPlay() && play(strong ? "hit1" : oneOf("hit1", "hit2"), { gain: strong ? 0.85 : 0.42, rate: around(strong ? 0.9 : 1.05, 0.07) });
}

export function playWhoosh(gain = 0.4, rate = 1) {
  return canPlay() && play("whoosh", { gain, rate: around(rate, 0.05) });
}

export function playWhip() {
  return canPlay() && play("whip", { gain: 0.26, rate: around(1.05, 0.08) });
}

/** The serke landing on the sand */
export function playDrop() {
  return canPlay() && play("drop", { gain: 0.55, rate: around(0.95, 0.06) });
}

let lastOoh = -Infinity;

/** The stands when a throw misses */
export function playMiss() {
  if (!canPlay() || !ambience || ctx.currentTime - lastOoh < 4) return;
  lastOoh = ctx.currentTime;
  play("ooh", { gain: ambience.scale * 1.5 });
}

export function playGrabSound() {
  if (!canPlay()) return;
  if (play(oneOf("strap1", "strap2"), { gain: 0.45, rate: around(0.82, 0.06) })) {
    play("hit2", { gain: 0.4, rate: 1.1, at: 0.04 });
    return;
  }
  [440, 554, 659, 880].forEach((freq, i) => {
    playTone({ type: "triangle", from: freq, to: freq * 1.5, at: i * 0.06, duration: 0.3, gain: 0.12 });
  });
}

export function playGoalSound(kazan) {
  if (!canPlay()) return;
  const roar = play("goal", { gain: (ambience?.scale ?? AMBIENCE.stadium.crowd) * 1.9, at: 0.12 });
  play(kazan ? "kazan" : "drop", { gain: 0.8 });
  if (roar) {
    play("whistle", { gain: 0.28, at: 0.45 });
    return;
  }
  [523, 659, 784, 1047].forEach((freq, i) => {
    playTone({ type: "sine", from: freq, to: freq, at: i * 0.12, duration: 0.55, gain: 0.2 });
  });
  playNoise({ filter: "bandpass", frequency: 760, duration: 2.6, gain: 0.16, attack: 0.35 });
}

export function playTackleSound() {
  if (!canPlay() || playHit(true)) return;
  playTone({ type: "triangle", from: 125, to: 40, duration: 0.24, gain: 0.4 });
  playNoise({ filter: "lowpass", frequency: 900, duration: 0.12, gain: 0.22 });
}

export function destroyAudio() {
  stopCrowd();
  ctx?.close().catch(() => {});
  ctx = null;
  masterGain = null;
  noiseBuffer = null;
  hoofPhases.clear();
  nextHorseVoice = 9;
  lastOoh = -Infinity;
  paused = false;
}
