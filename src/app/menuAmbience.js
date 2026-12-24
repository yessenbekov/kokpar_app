import { decodeSample, fetchSample, playSample } from "../game/soundSamples.js";
import { getCtx } from "./uiSound.js";

// The quiet steppe behind the menu: wind, and now and then a horse far away.
const WIND_GAIN = 0.26;
const LOOP_MARGIN = 0.2; // the file repeats this much at both ends
const FADE = 0.5; // seconds, time constant
const GESTURES = ["pointerup", "touchend", "keydown"];

let volume = 0; // 0 while it is switched off
let output = null;
let wind = null;
let starting = false;
let woken = false; // the player has touched the page already
let horseTimer = 0;
let stopTimer = 0;

function nextHorse() {
  clearTimeout(horseTimer);
  horseTimer = setTimeout(() => {
    const ctx = getCtx();
    if (volume > 0 && ctx.state === "running") {
      const pan = Math.random() * 1.2 - 0.6;
      const rate = 0.94 + Math.random() * 0.1;
      if (Math.random() < 0.35) playSample(ctx, output, "whinny", { gain: 0.09, rate, pan });
      else playSample(ctx, output, Math.random() < 0.5 ? "snort1" : "snort2", { gain: 0.14, rate, pan });
    }
    nextHorse();
  }, 15000 + Math.random() * 20000);
}

function fadeTo(value) {
  const { currentTime } = getCtx();
  output.gain.cancelScheduledValues(currentTime);
  output.gain.setTargetAtTime(value, currentTime, FADE);
}

/** Browsers allow sound only after a touch or a key, so this runs from one. */
async function wake() {
  const ctx = getCtx();
  woken = true;
  if (!ctx || volume <= 0 || document.hidden) return;
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  if (wind || starting) return;

  starting = true;
  const names = ["wind", "snort1", "snort2", "whinny"];
  names.forEach(fetchSample);
  const [buffer] = await Promise.all(names.map((name) => decodeSample(ctx, name)));
  starting = false;
  if (!buffer || wind || volume <= 0) return;

  if (!output) {
    output = ctx.createGain();
    output.gain.value = 0;
    output.connect(ctx.destination);
  }
  const level = ctx.createGain();
  level.gain.value = WIND_GAIN;
  level.connect(output);
  wind = ctx.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  wind.loopStart = LOOP_MARGIN;
  wind.loopEnd = buffer.duration - LOOP_MARGIN;
  wind.connect(level);
  wind.start(0, LOOP_MARGIN);
  fadeTo(volume);
  nextHorse();
}

function onVisibility() {
  const ctx = getCtx();
  if (!ctx || !wind) return;
  if (document.hidden) ctx.suspend().catch(() => {});
  else ctx.resume().catch(() => {});
}

/** `percent` is the volume from the settings, 0 fades it out. */
export function setMenuAmbience(percent) {
  const next = Math.max(0, Math.min(100, percent)) / 100;
  if (next === volume) return;
  const wasOff = volume <= 0;
  volume = next;
  clearTimeout(stopTimer);

  if (volume > 0) {
    if (wasOff) {
      GESTURES.forEach((type) => window.addEventListener(type, wake, { passive: true }));
      document.addEventListener("visibilitychange", onVisibility);
    }
    if (wind) {
      fadeTo(volume);
      nextHorse();
    } else if (woken || navigator.userActivation?.hasBeenActive) {
      wake();
    }
    return;
  }

  GESTURES.forEach((type) => window.removeEventListener(type, wake));
  document.removeEventListener("visibilitychange", onVisibility);
  clearTimeout(horseTimer);
  if (!wind) return;
  fadeTo(0);
  stopTimer = setTimeout(() => {
    wind.stop();
    wind = null;
  }, FADE * 6000);
}
