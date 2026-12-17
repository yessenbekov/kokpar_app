// Procedural game audio via Web Audio API — no external files needed

let ctx = null;

function getCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

function resume() {
  const c = getCtx();
  if (c.state === "suspended") c.resume();
}

// master volume node
let masterGain = null;
function getMaster() {
  const c = getCtx();
  if (!masterGain) {
    masterGain = c.createGain();
    masterGain.gain.value = 1.0;
    masterGain.connect(c.destination);
  }
  return masterGain;
}

export function setMasterVolume(v) {
  getMaster().gain.value = Math.max(0, Math.min(1, v));
}

// --- Hoofbeat ---
let hoofInterval = null;
let hoofGain = null;

export function startHoofbeats(speedRatio) {
  resume();
  const c = getCtx();
  if (!hoofGain) {
    hoofGain = c.createGain();
    hoofGain.gain.value = 0;
    hoofGain.connect(getMaster());
  }
  hoofGain.gain.setTargetAtTime(Math.min(speedRatio * 0.35, 0.35), c.currentTime, 0.3);

  if (hoofInterval) return;
  const BPM_BASE = 120;
  function beatLoop() {
    if (!hoofGain) return;
    const bpm = BPM_BASE + speedRatio * 160;
    const interval = (60 / bpm) * 1000;
    singleHoof();
    hoofInterval = setTimeout(beatLoop, interval);
  }
  beatLoop();
}

export function updateHoofbeats(speedRatio) {
  if (!hoofGain) return;
  const c = getCtx();
  hoofGain.gain.setTargetAtTime(Math.min(speedRatio * 0.35, 0.35), c.currentTime, 0.15);
}

export function stopHoofbeats() {
  if (hoofInterval) { clearTimeout(hoofInterval); hoofInterval = null; }
  if (hoofGain) {
    hoofGain.gain.setTargetAtTime(0, getCtx().currentTime, 0.4);
  }
}

function singleHoof() {
  try {
    const c = getCtx();
    const dur = 0.08;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(80 + Math.random() * 20, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(30, c.currentTime + dur);
    g.gain.setValueAtTime(0.8, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    osc.connect(g);
    g.connect(hoofGain ?? getMaster());
    osc.start(c.currentTime);
    osc.stop(c.currentTime + dur);
  } catch {}
}

// --- Serke pickup sound ---
export function playGrabSound() {
  resume();
  try {
    const c = getCtx();
    const freqs = [440, 554, 659, 880];
    freqs.forEach((freq, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      const t = c.currentTime + i * 0.06;
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.5, t + 0.15);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(g);
      g.connect(getMaster());
      osc.start(t);
      osc.stop(t + 0.35);
    });
  } catch {}
}

// --- Goal scored ---
export function playGoalSound() {
  resume();
  try {
    const c = getCtx();
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      const t = c.currentTime + i * 0.12;
      osc.type = "sine";
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(g);
      g.connect(getMaster());
      osc.start(t);
      osc.stop(t + 0.6);
    });
  } catch {}
}

// --- Crowd ambience ---
let crowdNode = null;
let crowdGain = null;

export function startCrowd(intensity = 0.5) {
  resume();
  const c = getCtx();
  if (crowdNode) return;

  crowdGain = c.createGain();
  crowdGain.gain.value = 0;
  crowdGain.connect(getMaster());

  // white noise source
  const bufSize = c.sampleRate * 2;
  const buf = c.createBuffer(1, bufSize, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

  crowdNode = c.createBufferSource();
  crowdNode.buffer = buf;
  crowdNode.loop = true;

  // bandpass to sound like crowd murmur
  const bp1 = c.createBiquadFilter();
  bp1.type = "bandpass";
  bp1.frequency.value = 320;
  bp1.Q.value = 0.8;

  const bp2 = c.createBiquadFilter();
  bp2.type = "bandpass";
  bp2.frequency.value = 680;
  bp2.Q.value = 1.2;

  crowdNode.connect(bp1);
  crowdNode.connect(bp2);
  bp1.connect(crowdGain);
  bp2.connect(crowdGain);
  crowdNode.start();

  crowdGain.gain.setTargetAtTime(intensity * 0.06, c.currentTime, 1.5);
}

export function setCrowdIntensity(intensity) {
  if (!crowdGain) return;
  crowdGain.gain.setTargetAtTime(intensity * 0.06, getCtx().currentTime, 0.5);
}

export function stopCrowd() {
  if (crowdNode) { try { crowdNode.stop(); } catch {} crowdNode = null; }
  crowdGain = null;
}

// --- Tackle impact ---
export function playTackleSound() {
  resume();
  try {
    const c = getCtx();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(120, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, c.currentTime + 0.2);
    g.gain.setValueAtTime(0.4, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25);
    osc.connect(g);
    g.connect(getMaster());
    osc.start();
    osc.stop(c.currentTime + 0.3);
  } catch {}
}

export function destroyAudio() {
  stopHoofbeats();
  stopCrowd();
  if (ctx) { try { ctx.close(); } catch {} ctx = null; }
  masterGain = null;
  hoofGain = null;
}
