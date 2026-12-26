// Segments start on closed GOPs. The final shot uses its original keyframe positions.
const starts = {
  walk: Array.from({length: 26}, (_, i) => i * 54),
  end: [0],
};

export function filmPlayback(clip, present, fail) {
  const offsets = starts[clip];
  const quality = innerWidth < 768 || navigator.connection?.saveData ? 'mobile' : 'desktop';
  const blobs = new Map(), pending = new Map(), players = new Map();
  let wanted = 0, active = 0, direction = 1, disposed = false, shown = -1;
  const valid = i => i >= 0 && i < offsets.length;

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
    if (i === active && (redraw || frame !== shown) &&
        (shown < 0 || frame === goal || (frame-shown)*(goal-frame) > 0)) {
      shown = frame;
      present(video, frame);
    }
    if (goal !== frame) video.currentTime = (goal-offsets[i]+.15) / 36;
  }

  function prime(i) {
    if (!valid(i) || !blobs.has(i) || players.has(i) || Math.abs(active-i)>1) return;
    const movie = document.createElement('video');
    players.set(i, movie);
    movie.muted = true;
    movie.playsInline = true;
    movie.preload = 'auto';
    movie.onloadeddata = movie.onseeked = movie.oncanplay = () => seek(i);
    movie.onerror = () => { if (!disposed) fail(); };
    movie.src = URL.createObjectURL(blobs.get(i));
  }

  async function load(i) {
    if (!valid(i) || pending.has(i) || blobs.has(i)) return;
    const abort = new AbortController();
    pending.set(i, abort);
    const url = clip === 'end'
      ? '/cinematic/v19-polish/' + quality + '/end.mp4'
      : '/cinematic/v21/' + quality + '/walk' + String(i).padStart(2,'0') + '.mp4';
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const response = await fetch(url, {signal: abort.signal, priority: i === active ? 'high' : 'low'});
          if (!response.ok) throw Error(response.status);
          const blob = await response.blob();
          if (disposed) return;
          blobs.set(i, blob);
          prime(i);
          return;
        } catch {
          if (disposed) return;
          if (attempt === 2) { if (active === i) fail(); return; }
        }
      }
    } finally {
      pending.delete(i);
    }
  }

  function prepare() {
    for (const i of players.keys()) if (Math.abs(active-i)>1) release(i);
    // Retain compressed segments for reverse scrolling, with only three active decoders.
    for (const step of [0,1,-1,2,3,4,5,6]) {
      const i = active + step * direction;
      if (!valid(i)) continue;
      load(i);
      prime(i);
      if (i !== active) seek(i);
    }
  }

  prepare();
  return {
    request(frame) {
      const next = Math.round(frame);
      const index = offsets.findLastIndex(start => start <= next);
      const sign = Math.sign(next-wanted) || direction;
      wanted = next;
      if (index !== active || direction !== sign) {
        active = index;
        direction = sign;
        prepare();
      }
      seek(active);
    },
    redraw() { seek(active, true); },
    dispose() {
      disposed = true;
      for (const abort of pending.values()) abort.abort();
      for (const i of players.keys()) release(i);
      blobs.clear();
    },
  };
}
