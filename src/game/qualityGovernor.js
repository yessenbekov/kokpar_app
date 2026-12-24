const SAMPLE_FRAMES = 90;
const SLOW_FRAME_MS = 25; // below ~40 fps
const STALL_MS = 250; // tab switch or asset upload, not a rendering cost
const MIN_GAIN = 0.9;

/**
 * Steps rendering quality down while frames are slow.
 * If a step does not make frames faster, the limit is elsewhere (battery saver, 30 Hz cap, CPU):
 * the step is undone and the governor stops.
 */
export function createQualityGovernor(levels, apply) {
  let level = 0;
  let settled = levels.length < 2;
  let frames = 0;
  let elapsed = 0;
  let averageBeforeStep = null;

  function setLevel(next) {
    level = next;
    apply(levels[level]);
  }

  return {
    sample(frameMs) {
      if (settled || frameMs <= 0 || frameMs > STALL_MS) return;
      frames += 1;
      elapsed += frameMs;
      if (frames < SAMPLE_FRAMES) return;

      const average = elapsed / frames;
      frames = 0;
      elapsed = 0;

      if (averageBeforeStep !== null && average > averageBeforeStep * MIN_GAIN) {
        setLevel(level - 1);
        settled = true;
        return;
      }
      averageBeforeStep = null;

      if (average <= SLOW_FRAME_MS) return;
      if (level === levels.length - 1) {
        settled = true;
        return;
      }
      averageBeforeStep = average;
      setLevel(level + 1);
    }
  };
}
