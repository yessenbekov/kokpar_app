import { TEAM } from "./constants.js";
import {
  playDrop, playGoalSound, playGrabSound, playHit, playMiss, playStrap, playTackleSound, playWhip, playWhistle, playWhoosh, unlockAudio
} from "./gameAudio.js";

const BASE_GAIN = 0.34;

export function createMatchFeedback(initialEnabled = true, initialVolume = 1, vibrationEnabled = true) {
  let volume = initialVolume;
  let enabled = initialEnabled;
  let context = null;
  let masterGain = null;

  function prime() {
    if (!enabled) return;
    unlockAudio();
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return;

    if (!context) {
      context = new AudioContextClass();
      masterGain = context.createGain();
      masterGain.gain.value = BASE_GAIN * volume;
      masterGain.connect(context.destination);
    }

    if (context.state === "suspended") {
      context.resume().catch(() => {});
    }
  }

  function tone({ frequency, endFrequency = frequency, duration = 0.12, gain = 0.16, type = "sine", delay = 0 }) {
    if (!enabled || !context || !masterGain || context.state !== "running") return;

    const startAt = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(24, endFrequency), startAt + duration);
    envelope.gain.setValueAtTime(0.001, startAt);
    envelope.gain.exponentialRampToValueAtTime(gain, startAt + Math.min(0.025, duration * 0.22));
    envelope.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
    oscillator.connect(envelope);
    envelope.connect(masterGain);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.03);
  }

  function vibrate(pattern) {
    if (enabled && vibrationEnabled && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  }

  return {
    prime,
    setEnabled(nextEnabled) {
      enabled = nextEnabled;

      if (enabled) {
        prime();
        if (masterGain && context) masterGain.gain.setTargetAtTime(BASE_GAIN * volume, context.currentTime, 0.02);
      } else {
        if (masterGain && context) masterGain.gain.setTargetAtTime(0.001, context.currentTime, 0.02);
        if (typeof navigator.vibrate === "function") navigator.vibrate(0);
      }
    },
    setVibration(nextEnabled) {
      vibrationEnabled = nextEnabled;
    },
    setVolume(nextVolume) {
      volume = nextVolume;
      if (enabled && masterGain && context) masterGain.gain.setTargetAtTime(BASE_GAIN * volume, context.currentTime, 0.02);
    },
    whistle() {
      if (!playWhistle()) {
        tone({ frequency: 860, endFrequency: 1180, duration: 0.1, gain: 0.16, type: "sine" });
        tone({ frequency: 1060, endFrequency: 1340, duration: 0.2, gain: 0.18, type: "sine", delay: 0.11 });
      }
      vibrate(16);
    },
    pickup(team, strong = false, byPlayer = false) {
      if (byPlayer) {
        if (enabled) playGrabSound();
      } else if (!playStrap(strong ? 0.38 : 0.28)) {
        const base = team === TEAM.blue ? 430 : 370;
        tone({ frequency: base, endFrequency: base * 1.32, duration: 0.11, gain: 0.14, type: "triangle" });
        if (strong) tone({ frequency: base * 1.18, endFrequency: base * 1.6, duration: 0.13, gain: 0.12, type: "triangle", delay: 0.08 });
      }
      vibrate(strong ? [18, 28, 24] : 16);
    },
    contest() {
      if (!playStrap(0.5)) {
        tone({ frequency: 185, endFrequency: 145, duration: 0.14, gain: 0.16, type: "sawtooth" });
      }
      vibrate([18, 24, 18]);
    },
    impact(strong = false) {
      if (strong) {
        if (enabled) playTackleSound();
      } else if (!playHit(false)) {
        tone({ frequency: 148, endFrequency: 64, duration: 0.11, gain: 0.12, type: "triangle" });
      }
      vibrate(strong ? [28, 32, 34] : 18);
    },
    bodyCheck() {
      if (!playWhoosh(0.3, 0.8)) {
        tone({ frequency: 118, endFrequency: 82, duration: 0.12, gain: 0.12, type: "triangle" });
        tone({ frequency: 196, endFrequency: 128, duration: 0.16, gain: 0.09, type: "sawtooth", delay: 0.04 });
      }
      vibrate(14);
    },
    throw() {
      if (!playWhoosh(0.45, 0.9)) {
        tone({ frequency: 310, endFrequency: 620, duration: 0.16, gain: 0.11, type: "triangle" });
      }
      vibrate(12);
    },
    pass() {
      if (!playWhoosh(0.3, 1.15)) {
        tone({ frequency: 560, endFrequency: 340, duration: 0.14, gain: 0.12, type: "triangle" });
        tone({ frequency: 400, endFrequency: 240, duration: 0.10, gain: 0.07, type: "triangle", delay: 0.10 });
      }
      vibrate(8);
    },
    passCatch() {
      if (!playStrap(0.35)) {
        tone({ frequency: 520, endFrequency: 800, duration: 0.13, gain: 0.14, type: "triangle" });
        tone({ frequency: 700, endFrequency: 960, duration: 0.11, gain: 0.10, type: "triangle", delay: 0.10 });
      }
      vibrate([10, 10, 14]);
    },
    countdown(n) {
      const freq = n === 1 ? 880 : n === 2 ? 660 : 500;
      const dur = n === 1 ? 0.22 : 0.16;
      const gain = n === 1 ? 0.20 : 0.15;
      tone({ frequency: freq, endFrequency: freq * 0.94, duration: dur, gain, type: "sine" });
      vibrate(n === 1 ? [22, 16, 22] : 16);
    },
    outOfBounds() {
      if (!playWhistle(0.26)) {
        tone({ frequency: 290, endFrequency: 180, duration: 0.16, gain: 0.15, type: "square" });
        tone({ frequency: 240, endFrequency: 145, duration: 0.19, gain: 0.13, type: "square", delay: 0.18 });
      }
      vibrate([20, 45, 20]);
    },
    whip: playWhip,
    serkeLanded: playDrop,
    miss: playMiss,
    goal(kazan) {
      if (enabled) playGoalSound(kazan);
      vibrate([36, 34, 66]);
    },
    destroy() {
      if (typeof navigator.vibrate === "function") navigator.vibrate(0);
      context?.close().catch(() => {});
      context = null;
      masterGain = null;
    }
  };
}
