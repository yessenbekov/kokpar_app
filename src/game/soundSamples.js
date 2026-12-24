// Real recordings for the match and the menu (sources and licences: public/sounds/match/CREDITS.md).
// Until one has loaded, or if it never does, playSample returns false and the caller plays its synthesized sound.

const NAMES = [
  "hoof1", "hoof2", "hoof3", "hoof4", "hoof5", "hoof6", "snort1", "snort2", "whinny", "whistle", "hit1", "hit2",
  "drop", "kazan", "strap1", "strap2", "whip", "whoosh", "goal", "ooh", "crowd", "wind"
];

const files = new Map(); // name -> promise of the file's bytes, kept between matches
const buffers = new Map(); // name -> decoded sound

export function fetchSample(name) {
  if (files.has(name)) return;
  files.set(name, fetch(`./sounds/match/${name}.mp3`)
    .then((response) => {
      if (!response.ok) throw new Error(`${response.status}`);
      return response.arrayBuffer();
    })
    .catch(() => { files.delete(name); return null; })); // tried again in the next match
}

/** Starts the downloads; needs no audio permission, so it can run while the match is loading. */
export function fetchSamples(venue) {
  for (const name of NAMES) {
    if (name !== "wind" || venue === "steppe") fetchSample(name);
  }
}

export async function decodeSample(ctx, name) {
  if (buffers.has(name)) return buffers.get(name);
  const bytes = await files.get(name);
  if (!bytes) return null;
  try {
    // Decoding empties the array it is given, so the original stays for a retry
    const buffer = await ctx.decodeAudioData(bytes.slice(0));
    buffers.set(name, buffer);
    files.set(name, Promise.resolve(null));
    return buffer;
  } catch {
    return null;
  }
}

export function decodeSamples(ctx) {
  for (const name of files.keys()) decodeSample(ctx, name);
}

export function playSample(ctx, output, name, { gain = 1, rate = 1, pan = 0, at = 0 } = {}) {
  const buffer = buffers.get(name);
  if (!buffer) return false;
  const source = ctx.createBufferSource();
  const level = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  level.gain.value = gain;
  source.connect(level);
  if (pan && ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    level.connect(panner);
    panner.connect(output);
  } else {
    level.connect(output);
  }
  source.start(ctx.currentTime + at);
  return true;
}
