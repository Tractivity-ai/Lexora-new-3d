// Read independent keyframe groups from the original AVC file, without transcoding.
export function rangePlayer(url, last, present, rescue, fallback) {
  const blocks = new Map(), pending = new Map(), frames = new Map();
  const abort = new AbortController();
  const limit = (navigator.deviceMemory <= 4 ? 10 : 20) * 1024 * 1024;
  let index, decoder, decoding = false, disposed = false, bytes = 0;
  let target = 0, direction = 1, shown = -1, moved = false, watchdog;
  let timer, pendingImage, preview = false;
  // Keep a single still in flight when a swipe outruns the network.
  function rescueSeek() {
    timer = null;
    if (disposed || pendingImage || shown === target || !moved) return;
    const {frame, src} = rescue(target);
    if (frame === shown) return;
    const image = pendingImage = new Image();
    image.decoding = 'async';
    image.fetchPriority = 'high';
    image.onload = () => {
      pendingImage = null;
      if (disposed) return;
      if (shown < 0 || (frame-shown)*(target-shown)>0 && Math.abs(target-frame)<Math.abs(target-shown)) {
        preview = true;
        shown = frame;
        present(image,frame);
      }
      if (shown !== target && !timer) timer = setTimeout(rescueSeek, 40);
    };
    image.onerror = () => { pendingImage = null; };
    image.src = src;
  }
  const blockOf = group => Math.floor(group / 2);
  function close() {
    disposed = true;
    abort.abort();
    clearTimeout(watchdog);
    clearTimeout(timer);
    if (pendingImage) pendingImage.onload = pendingImage.onerror = null;
    for (const ctrl of pending.values()) ctrl.abort();
    if (decoder && decoder.state !== 'closed') decoder.close();
    for (const f of frames.values()) f.close();
    frames.clear();
    blocks.clear();
  }
  function fail() {
    if (disposed) return;
    close();
    fallback(target);
  }
  function watch() {
    if (shown !== target && !timer && !pendingImage && moved) timer = setTimeout(rescueSeek, 110);
    if (!watchdog && (shown !== target || preview)) watchdog = setTimeout(fail, 6000);
  }
  function paint(force = false) {
    let best = shown;
    if (frames.has(target)) best = target;
    else if (shown >= 0) {
      for (const n of frames.keys()) {
        if ((n-best)*(target-n) > 0) best = n;
      }
    }
    if ((force || best !== shown || (preview && best === target)) && frames.has(best)) {
      preview = false;
      clearTimeout(timer);
      timer = null;
      shown = best;
      present(frames.get(best), best);
      clearTimeout(watchdog);
      watchdog = null;
    }
    watch();
  }
  function groupAt(n) {
    let lo = 0, hi = index.keys.length;
    while (lo+1 < hi) {
      const mid = (lo+hi) >> 1;
      if (index.keys[mid] <= n) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  // Keep encoded ranges out of the decoded frame budget. Cache Storage can
  // refuse writes (private browsing, quota), so playback never waits on a write.
  const cache = (async () => {
    try { return await window.caches.open('lexora-cinematic-v1'); }
    catch { return null; }
  })();
  async function readRange(start, end, ctrl) {
    const store = await cache;
    const key = new URL(url, location.href);
    key.searchParams.set('range', [index.size, start, end].join('-'));
    if (store) {
      const hit = await store.match(key.href).catch(() => null);
      if (hit) {
        const data = await hit.arrayBuffer().catch(() => null);
        if (data?.byteLength === end-start) return data;
      }
    }
    const response = await fetch(url, {
      headers: { Range: 'bytes='+start+'-'+(end-1) },
      signal: ctrl.signal,
    });
    if (response.status !== 206 || response.headers.get('content-range') !== 'bytes '+start+'-'+(end-1)+'/'+index.size) {
      ctrl.abort();
      throw Error('Unsupported media range');
    }
    const data = await response.arrayBuffer();
    if (data.byteLength !== end-start) throw Error('Incomplete range');
    if (store && !ctrl.signal.aborted) store.put(key.href, new Response(data)).catch(() => {});
    return data;
  }
  function fetchBlock(id) {
    if (id < 0 || id*2 >= index.keys.length || pending.has(id)) return;
    if (blocks.has(id)) {
      const data = blocks.get(id);
      blocks.delete(id);
      blocks.set(id, data);
      return;
    }
    if (pending.size >= 2) return;
    const ctrl = new AbortController();
    pending.set(id, ctrl);
    const start = index.offsets[index.keys[id*2]];
    const end = index.offsets[index.keys[id*2+2] ?? last+1];
    readRange(start, end, ctrl).then(buffer => {
      if (disposed || pending.get(id) !== ctrl) return;
      pending.delete(id);
      blocks.set(id, { start, buffer });
      bytes += buffer.byteLength;
      while (bytes > limit && blocks.size > 2) {
        const key = blocks.keys().next().value;
        bytes -= blocks.get(key).buffer.byteLength;
        blocks.delete(key);
      }
      pump();
    }).catch(() => { if (pending.get(id) === ctrl) fail(); });
  }
  async function pump() {
    if (!index || disposed) return;
    const g = groupAt(target), id = blockOf(g);
    for (const [key, ctrl] of pending) {
      const needsSlot = key !== id && !blocks.has(id) && !pending.has(id) && pending.size >= 2;
      if (Math.abs(key-id) > 1 || needsSlot) {
        pending.delete(key);
        ctrl.abort();
      }
    }
    fetchBlock(id);
    if (blocks.has(id) && (moved || !navigator.connection?.saveData)) {
      fetchBlock(id+direction);
    }
    if (decoding) return;
    for (const [n, frame] of frames) {
      if (Math.abs(groupAt(n)-g) > 1) {
        frame.close();
        frames.delete(n);
      }
    }
    const group = [g,g+direction].find(k => k>=0 && k<index.keys.length &&
      blocks.has(blockOf(k)) && !frames.has(index.keys[k]));
    if (group === undefined) return;
    const {buffer,start} = blocks.get(blockOf(group));
    decoding = true;
    try {
      for (let n=index.keys[group]; n<(index.keys[group+1] ?? last+1); n++) {
        const data = new Uint8Array(buffer,index.offsets[n]-start,index.offsets[n+1]-index.offsets[n]);
        decoder.decode(new EncodedVideoChunk({ type: n===index.keys[group]?'key':'delta', timestamp: Math.round(n*1e6/36), data }));
      }
      await decoder.flush();
      if (disposed) return;
      decoding = false;
      if (!frames.has(index.keys[group])) return fail();
      paint();
      pump();
    } catch { fail(); }
  }
  async function init() {
    try {
      const response = await fetch(url.replace('.mp4', '.index.json'), {signal:abort.signal});
      const info = await response.json();
      if (disposed) return;
      if (info.offsets.length !== last+2) return fail();
      const description = Uint8Array.from(atob(info.config), c => c.charCodeAt(0));
      const codec = 'avc1.' + Array.from(description.slice(1,4), b => b.toString(16).padStart(2,'0')).join('');
      decoder = new VideoDecoder({error:fail,output(frame) {
        if (disposed) return frame.close();
        const n = Math.round(frame.timestamp*36/1e6);
        frames.get(n)?.close();
        frames.set(n,frame);
      }});
      decoder.configure({codec,description,optimizeForLatency:true});
      index = info;
      pump();
    } catch { fail(); }
  }
  init();
  return {
    request(n) {
      if (disposed) return;
      const next = Math.max(0,Math.min(last,Math.round(n)));
      if (next !== target) {
        clearTimeout(watchdog);
        watchdog = null;
        direction = Math.sign(next-target);
        target = next;
        moved = true;
        pump();
      }
      paint();
    },
    redraw() { paint(true); },
    dispose:close,
  };
}
