import { mobileFrames } from './mobileFrames';

// Segments start on closed GOPs. The final shot uses its original keyframe positions.
const starts = {
  walk: Array.from({length: 26}, (_, i) => i * 54),
  end: [0],
};

export function filmPlayback(clip, present, fail, portrait = false) {
  const offsets = starts[clip];
  const quality = innerWidth < 768 || navigator.connection?.saveData ? 'mobile' : 'desktop';
  const blobs = new Map(), pending = new Map(), players = new Map();
  let wanted = 0, active = 0, direction = 1, disposed = false, shown = -1;
  const valid = i => i >= 0 && i < offsets.length;

  let cache = clip === 'walk' && quality === 'mobile' && typeof VideoDecoder === 'function'
    ? mobileFrames(() => drawCached(), () => {
        cache = null;
        for (const [i, buffer] of blobs) blobs.set(i, new Blob([buffer], {type: 'video/mp4'}));
        prepare();
      }) : null;

  function drawCached(redraw = false) {
    const frame = cache?.get(wanted, direction);
    if (!frame || disposed) return false;
    if (redraw || shown !== wanted || usingGuide) {
      usingGuide = false;
      painted(frame, wanted);
    }
    return true;
  }

  // Keep a continuous seekable copy in memory so a slow segment never blanks the canvas.
  const guide = document.createElement('video');
  const controller = new AbortController();
  const failed = new Set();
  let usingGuide = false, guideLoaded = false;
  guide.muted = true;
  guide.playsInline = true;
  guide.preload = 'auto';
  function backup(redraw = false) {
    if (disposed || guide.seeking || guide.readyState < 2) return;
    if (cache && blobs.has(active) && !rescue) return;
    const hd = players.get(active);
    // A local seek briefly lowers readyState. Stay in HD during that decode.
    if (!rescue && hd && (hd.seeking || hd.readyState >= 2)) return;
    const frame = Math.round(guide.currentTime * 36);
    if ((frame === wanted && (shown !== frame || redraw)) || (frame-shown)*(wanted-frame)>0) {
      usingGuide = true;
      painted(guide, frame);
    }
    if (frame !== wanted) guide.currentTime = (wanted+.15)/36;
  }
  guide.onloadeddata = guide.onseeked = guide.oncanplay = () => backup();
  function noGuide() {
    if (disposed) return;
    watch();
  }
  guide.onerror = noGuide;
  const buffer = clip === 'end' ? 'close' : quality === 'desktop' ? 'guide720' : 'fallback';
  function loadGuide() {
    if (disposed) return;
    fetch('/cinematic/v22/' + buffer + '.mp4',
      {signal: controller.signal, priority: 'low'})
      .then(r => { if (!r.ok) throw Error(r.status); return r.blob(); })
      .then(blob => { if (!disposed) guide.src = URL.createObjectURL(blob); })
      .catch(noGuide)
      .finally(() => { if (!disposed) { guideLoaded = true; prepare(); } });
  }

  // Some phones never decode a video in low power mode. Use individual
  // frames from the same master only if the playhead stops responding.
  let timer, rescue = false, image, lastStill, failedImages = 0;
  function painted(source, frame) {
    lastStill = null;
    clearTimeout(timer);
    timer = undefined;
    rescue = false;
    shown = frame;
    present(source, frame);
    watch();
  }
  function watch() {
    if (disposed || timer || shown === wanted) return;
    timer = setTimeout(() => {
      timer = undefined;
      rescue = true;
      backup();
      still();
    }, shown < 0 ? 450 : 240);
  }
  function still() {
    if (!rescue || disposed || image || shown === wanted) return;
    const frame = Math.round(wanted / 3) * 3;
    if (frame === shown) return;
    image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      const loaded = image;
      image = null;
      if (disposed || !rescue) return;
      failedImages = 0;
      if (shown < 0 || Math.abs(frame-wanted) < Math.abs(shown-wanted)) {
        usingGuide = true;
        shown = frame;
        lastStill = loaded;
        present(loaded, frame);
      }
      if (frame !== Math.round(wanted / 3) * 3) still();
    };
    image.onerror = () => {
      image = null;
      if (disposed || !rescue) return;
      if (++failedImages >= 3) fail();
      else watch();
    };
    const updated = clip === 'walk' ? frame >= 810 && frame < 918 : frame >= 333 && frame <= 438;
    image.src = '/cinematic/' + (updated ? 'v22' : 'v21') + '/rescue/' + clip + (frame/3) + '.webp';
  }

  function release(i) {
    const video = players.get(i);
    video.onloadeddata = video.onseeked = video.oncanplay = video.onerror = null;
    const url = video.src;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
    players.delete(i);
  }

  function seek(i, redraw = false) {
    const video = players.get(i);
    if (!video || disposed || video.seeking || video.readyState < 2) return;
    const frame = offsets[i] + Math.round(video.currentTime * 36);
    // Prime the first or last frame of either neighbour without painting it.
    const goal = i === active ? wanted : i < active ? offsets[i+1]-1 : offsets[i];
    if (i === active && (redraw || frame !== shown || usingGuide) &&
        (shown < 0 || frame === goal || (frame-shown)*(goal-frame) > 0)) {
      usingGuide = false;
      painted(video, frame);
    }
    if (goal !== frame) video.currentTime = (goal-offsets[i]+.15) / 36;
  }

  function prime(i) {
    if (cache || !valid(i) || failed.has(i) || !blobs.has(i) || players.has(i) || Math.abs(active-i)>1) return;
    const movie = document.createElement('video');
    players.set(i, movie);
    movie.muted = true;
    movie.playsInline = true;
    movie.preload = 'auto';
    movie.onloadeddata = movie.onseeked = movie.oncanplay = () => seek(i);
    movie.onerror = () => { if (!disposed) { failed.add(i); release(i); backup(); watch(); } };
    movie.src = URL.createObjectURL(blobs.get(i));
  }

  async function load(i) {
    if (!valid(i) || failed.has(i) || pending.has(i) || blobs.has(i)) return;
    const abort = new AbortController();
    pending.set(i, abort);
    const url = clip === 'end'
      ? '/cinematic/v22/' + quality + '/end.mp4'
      : '/cinematic/' + (i === 15 || i === 16 ? 'v22' : 'v21') + '/' + (portrait ? 'portrait' : quality) + '/walk' + String(i).padStart(2,'0') + '.mp4';
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const response = await fetch(url, {signal: abort.signal, priority: i === active ? 'high' : 'low'});
          if (!response.ok) throw Error(response.status);
          const bytes = cache ? await response.arrayBuffer() : await response.blob();
          const blob = cache || bytes instanceof Blob ? bytes : new Blob([bytes], {type: 'video/mp4'});
          if (disposed) return;
          blobs.set(i, blob);
          if (cache) cache.add(i, blob);
          else prime(i);
          return;
        } catch {
          if (disposed) return;
          if (attempt === 2) { failed.add(i); watch(); return; }
        }
      }
    } finally {
      pending.delete(i);
      if (!disposed) prepare();
    }
  }

  function prepare() {
    for (const i of players.keys()) if (Math.abs(active-i)>1) release(i);
    // Retain compressed segments for reverse scrolling, with only three active decoders.
    for (const step of [0,1,-1,2,3,4,5,6]) {
      const i = active + step * direction;
      if (!valid(i)) continue;
      if (pending.size < 3 && (i === active || (guideLoaded && !failed.has(active)) || (blobs.has(active) && step === 1))) load(i);
      prime(i);
      if (i !== active) seek(i);
    }
  }

  prepare();
  const guideTimer = setTimeout(loadGuide, clip === 'walk' ? 550 : 0);
  return {
    request(frame) {
      const next = Math.round(frame);
      const index = clip === 'walk' ? Math.floor(next / 54) : 0;
      const sign = Math.sign(next-wanted) || direction;
      wanted = next;
      if (index !== active || direction !== sign) {
        active = index;
        direction = sign;
        prepare();
      }
      if (drawCached()) return;
      seek(active);
      backup();
      if (rescue) still(); else watch();
    },
    redraw() {
      if (drawCached(true)) return;
      if (lastStill) present(lastStill, shown);
      seek(active, true);
      backup(true);
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      clearTimeout(guideTimer);
      if (image) image.onload = image.onerror = null;
      cache?.close();
      controller.abort();
      guide.onloadeddata = guide.onseeked = guide.oncanplay = guide.onerror = null;
      if (guide.src) URL.revokeObjectURL(guide.src);
      guide.removeAttribute('src');
      guide.load();
      for (const abort of pending.values()) abort.abort();
      for (const i of players.keys()) release(i);
      blobs.clear();
    },
  };
}
