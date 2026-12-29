import { rangePlayer } from "./rangePlayer";

// The longer courtroom turn puts source frame 396 at playback frame 404.
export const WALK_JOIN = 404;
export const WALK_OFFSET = WALK_JOIN - 396;
export const WALK_LAST = 1387 + WALK_OFFSET;

function rescueFrame(walk, wanted) {
  const clip = walk ? 'walk' : 'end';
  const opening = walk && wanted < WALK_JOIN;
  const offset = walk && !opening ? -WALK_OFFSET : 0;
  const original = Math.round((wanted + offset)/3)*3;
  const frame = original - offset;
  const updated = walk ? original >= 810 && original < 918 : frame >= 333 && frame <= 438;
  return {frame, src: opening ? '/cinematic/turnA/r' + frame/3 + '.webp?v=bridge1' : '/cinematic/' + (updated ? 'v22' : 'v21') + '/rescue/' + clip + original/3 + '.webp'};
}

// A single outstanding seek follows the latest request, even during rapid reversals.
export function filmPlayback(clip, present, fail, portrait = false) {
  const walk = clip === 'walk';
  const quality = innerWidth < 768 || navigator.connection?.saveData ? 'mobile' : 'desktop';
  const url = walk ? '/cinematic/turnA/' + (portrait ? 'portrait' : quality) + '.mp4?v=bridge1'
    : '/cinematic/v22/' + quality + '/end.mp4';
  const last = walk ? WALK_LAST : 468;
  const native = () => nativePlayer(url, walk, quality, last, present, fail);
  if (!window.VideoDecoder || !window.EncodedVideoChunk) return native();
  // Use the smaller encode on constrained links. Both tracks share frame numbers.
  const connection = navigator.connection;
  const light = connection?.saveData || ['slow-2g','2g','3g'].includes(connection?.effectiveType)
    || (connection?.downlink > 0 && connection.downlink < (portrait ? 5 : 8));
  const track = walk ? portrait ? 'tall' : 'wide' : 'end';
  const motion = '/cinematic/' + (light ? 'scrub1/' : 'scrub2/') + track + '.mp4';
  let player = rangePlayer(motion, last, present, n => rescueFrame(walk, n), target => {
    player = native();
    player.request(target);
  }, url);
  return {
    request: n => player.request(n),
    redraw: () => player.redraw(),
    dispose: () => player.dispose(),
  };
}

function nativePlayer(url, walk, quality, last, present, fail) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  let wanted = 0, shown = -1, disposed = false, redraw = false, timer, image, still;
  let errors = 0;
  // Reuse recent full-resolution frames while the native seek catches up.
  // Limit the extra surfaces to 24 MiB for the walk and 8 MiB for the ending.
  const recent = new Map();
  const budget = quality === 'mobile' ? (walk ? 24 : 8) * 1024 * 1024 : 0;
  function remember(frame) {
    const w = video.videoWidth, h = video.videoHeight;
    const limit = Math.floor(budget / (w*h*4));
    if (!limit || !w || !h || recent.has(frame)) return;
    let surface;
    if (recent.size >= limit) {
      const oldest = recent.keys().next().value;
      surface = recent.get(oldest);
      recent.delete(oldest);
    } else {
      surface = document.createElement('canvas');
      surface.width = w;
      surface.height = h;
    }
    const ctx = surface.getContext('2d', { alpha: false });
    if (!ctx || ctx.isContextLost?.()) return;
    ctx.drawImage(video, 0, 0);
    recent.set(frame, surface);
  }
  function replay() {
    let best = shown;
    for (const n of recent.keys()) {
      if (n === wanted || (n-best)*(wanted-n) > 0) best = n;
    }
    if (best === shown && !redraw) return;
    const surface = recent.get(best);
    if (!surface || surface.getContext('2d').isContextLost?.()) return;
    shown = best;
    still = null;
    redraw = false;
    present(surface, best);
  }
  function watch() {
    if (disposed || timer || wanted === shown) return;
    timer = setTimeout(() => {
      timer = null;
      if (disposed || image || shown === wanted) return;
      const {frame, src} = rescueFrame(walk, wanted);
      if (frame === shown) return;
      const next = image = new Image();
      next.decoding = 'async';
      next.onload = () => {
        image = null;
        if (disposed) return;
        errors = 0;
        if (shown < 0 || Math.abs(frame-wanted)<Math.abs(shown-wanted)) {
          still = next;
          shown = frame;
          present(next,frame);
        }
        watch();
      };
      next.onerror = () => {
        image = null;
        if (!disposed && ++errors >= 3 && video.error) fail();
        else watch();
      };
      next.src = src;
    }, shown < 0 ? 500 : 240);
  }
  function sync() {
    if (disposed || video.seeking || video.readyState < 2) return;
    const frame = Math.round(video.currentTime * 36);
    // Never present a late result travelling away from the new target.
    if ((frame === wanted && (frame !== shown || still || redraw)) ||
        (frame-shown)*(wanted-frame) > 0) {
      clearTimeout(timer);
      timer = still = null;
      shown = frame;
      redraw = false;
      present(video,frame);
      if (budget) remember(frame);
    }
    if (frame !== wanted && (shown !== wanted || still)) video.currentTime = (wanted+.1)/36;
    watch();
  }
  video.onloadeddata = video.onseeked = video.oncanplay = sync;
  // Some phones defer preload until an explicit seek or a user gesture.
  video.onloadedmetadata = () => {
    if (!disposed && video.readyState === 1 && !video.seeking) video.currentTime = (wanted+.1)/36;
  };
  video.onerror = watch;
  video.src = url;
  watch();
  return {
    request(frame) {
      wanted = Math.max(0,Math.min(last,Math.round(frame)));
      if (budget && shown !== wanted) replay();
      sync();
      watch();
    },
    redraw() {
      redraw = true;
      if (still) present(still,shown);
      else if (budget) replay();
      sync();
    },
    dispose() {
      disposed = true;
      for (const surface of recent.values()) surface.width = 0;
      recent.clear();
      clearTimeout(timer);
      if (image) image.onload = image.onerror = null;
      video.onloadedmetadata = video.onloadeddata = video.onseeked = video.oncanplay = video.onerror = null;
      video.removeAttribute('src');
      video.load();
    },
  };
}
