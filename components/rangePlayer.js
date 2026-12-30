// Read independent keyframe groups from the motion track during scroll.
export function rangePlayer(url, last, present, rescue, fallback, detailUrl) {
  const blocks = new Map(), pending = new Map(), frames = new Map();
  const abort = new AbortController();
  const limit = (navigator.deviceMemory <= 4 ? 14 : 24) * 1024 * 1024;
  let index, decoder, decoding = false, disposed = false, bytes = 0;
  let target = 0, direction = 1, shown = -1, moved = false, watchdog;
  let timer, imageDeadline, pendingImage, preview = false;
  let detailIndex, detailFrame, detailTimer, detailRequest;
  let lighter, loadingLight, lightUntil = 0, lastMiss = -Infinity, configured;
  const portrait = url.endsWith('/scrub2/tall.mp4');
  const failed = new Set();
  const ending = url.endsWith('/end.mp4');
  let stalls = 0, retryTimer;
  let slowLink = false, lastMove = 0, stride = 0;
  // Repeated misses on uncached ranges indicate the network can't keep up.
  // Keep buffered HD frames for reversals and try HD again after recovery.
  async function noteMiss(measured = false) {
    if (!index || !url.includes('/scrub2/') || (!measured && blocks.has(blockOf(groupAt(target))))) return;
    const now = performance.now();
    const repeated = now - lastMiss < 2000;
    lastMiss = now;
    if (!measured && !repeated && now >= lightUntil) return;
    lightUntil = now + (slowLink ? 30000 : 8000);
    if (lighter || loadingLight) return;
    loadingLight = true;
    try {
      const source = url.replace('/scrub2/', portrait ? '/compact1/' : '/scrub1/');
      const response = await fetch(source.replace('.mp4', '.index.json'), {signal:abort.signal});
      const info = await response.json();
      if (disposed || info.offsets.length !== last+2 || info.keys.length !== index.keys.length ||
          info.keys.some((key,i) => key !== index.keys[i])) return;
      lighter = {source,info};
    } catch {
      // The original stream remains available if the optional index fails.
    } finally {
      loadingLight = false;
      if (!disposed) pump();
    }
  }
  function decoderConfig(info) {
    const description = Uint8Array.from(atob(info.config), c => c.charCodeAt(0));
    const codec = 'avc1.' + Array.from(description.slice(1,4), b => b.toString(16).padStart(2,'0')).join('');
    return {codec,description,optimizeForLatency:true};
  }
  function cancelDetail() {
    clearTimeout(detailTimer);
    detailTimer = null;
    detailRequest?.abort();
    detailFrame?.close();
    detailFrame = null;
  }
  // Decode only the keyframe through the exact resting frame on the master.
  async function refine(n) {
    const ctrl = detailRequest = new AbortController();
    let hd;
    try {
      if (!detailIndex) {
        const response = await fetch(detailUrl.replace('.mp4','.index.json'), {signal:ctrl.signal});
        detailIndex = await response.json();
      }
      const info = detailIndex;
      if (ctrl.signal.aborted || info.offsets.length !== last+2) return;
      const first = info.keys[groupAt(n, info)];
      const start = info.offsets[first];
      const buffer = await readRange(start, info.offsets[n+1], ctrl, detailUrl, info);
      if (ctrl.signal.aborted) return;
      hd = new VideoDecoder({error:() => {}, output(frame) {
        if (ctrl.signal.aborted || target !== n || frame.timestamp !== n) return frame.close();
        detailFrame = frame;
        present(frame,n);
      }});
      hd.configure(decoderConfig(info));
      for (let i=first; i<=n; i++) {
        const data = new Uint8Array(buffer,info.offsets[i]-start,info.offsets[i+1]-info.offsets[i]);
        hd.decode(new EncodedVideoChunk({type:i===first?'key':'delta',timestamp:i,data}));
      }
      await hd.flush();
    } catch {
      // A failed or cancelled refinement leaves the motion frame intact.
    } finally {
      if (hd && hd.state !== 'closed') hd.close();
    }
  }
  function dropStill() {
    clearTimeout(imageDeadline);
    if (!pendingImage) return;
    pendingImage.onload = pendingImage.onerror = null;
    pendingImage.removeAttribute('src');
    pendingImage = null;
  }
  function resetWatchdog() {
    stalls = 0;
    clearTimeout(watchdog);
    watchdog = null;
  }
  // Keep a single still in flight when a swipe outruns the network.
  function rescueSeek() {
    timer = null;
    if (disposed || pendingImage || shown === target || !moved) return;
    noteMiss();
    const {frame, src} = rescue(target);
    if (frame === shown) return;
    const image = pendingImage = new Image();
    image.decoding = 'async';
    image.fetchPriority = 'high';
    // A stalled still must not block every subsequent seek.
    imageDeadline = setTimeout(() => {
      dropStill();
      watch();
    }, slowLink ? 2400 : 1600);
    image.onload = () => {
      clearTimeout(imageDeadline);
      pendingImage = null;
      if (disposed) return;
      if (shown < 0 || (frame-shown)*(target-shown)>0 && Math.abs(target-frame)<Math.abs(target-shown)) {
        preview = true;
        shown = frame;
        present(image,frame);
      }
      if (shown !== target && !timer) timer = setTimeout(rescueSeek, 40);
    };
    image.onerror = () => { dropStill(); watch(); };
    image.src = src;
  }
  const blockOf = group => Math.floor(group / 2);
  function close() {
    disposed = true;
    cancelDetail();
    abort.abort();
    clearTimeout(watchdog);
    clearTimeout(retryTimer);
    clearTimeout(timer);
    dropStill();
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
    if (disposed) return;
    if (shown === target && !preview) {
      resetWatchdog();
      dropStill();
      return;
    }
    if (shown !== target && !timer && !pendingImage && moved) timer = setTimeout(rescueSeek, slowLink ? 180 : 110);
    // Time actual video progress, even if new scroll events keep arriving.
    if (!watchdog) watchdog = setTimeout(() => {
      watchdog = null;
      if (disposed || shown === target) return;
      // Keep the last frame visible while a stalled range retries.
      if (++stalls >= 2) return fail();
      for (const ctrl of pending.values()) ctrl.abort();
      pending.clear();
      noteMiss(true);
      pump();
      watch();
    }, 6000);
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
      present(detailFrame || frames.get(best), best);
      resetWatchdog();
    }
    if (shown === target && !preview && !detailFrame && !detailTimer && (moved || !ending)) {
      const resting = target;
      detailTimer = setTimeout(() => refine(resting), slowLink ? 450 : 220);
    }
    watch();
  }
  function groupAt(n, info = index) {
    let lo = 0, hi = info.keys.length;
    while (lo+1 < hi) {
      const mid = (lo+hi) >> 1;
      if (info.keys[mid] <= n) lo = mid;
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
  async function readRange(start, end, ctrl, source = url, info = index) {
    const store = await cache;
    const key = new URL(source, location.href);
    key.searchParams.set('range', [info.size, start, end].join('-'));
    if (store) {
      const hit = await store.match(key.href).catch(() => null);
      if (hit) {
        const data = await hit.arrayBuffer().catch(() => null);
        if (data?.byteLength === end-start) return data;
      }
    }
    const response = await fetch(source, {
      headers: { Range: 'bytes='+start+'-'+(end-1) },
      signal: ctrl.signal,
    });
    if (response.status !== 206 || response.headers.get('content-range') !== 'bytes '+start+'-'+(end-1)+'/'+info.size) {
      ctrl.abort();
      throw Error('Unsupported media range');
    }
    const received = performance.now();
    const data = await response.arrayBuffer();
    // Measure the first uncontended response body, excluding server latency.
    if (portrait && source === url && start === index.offsets[0] && !ctrl.signal.aborted) {
      const elapsed = performance.now() - received;
      slowLink = elapsed > 0 && data.byteLength * 8 / elapsed < 6200;
      if (slowLink) noteMiss(true);
    }
    if (data.byteLength !== end-start) throw Error('Incomplete range');
    if (store && !ctrl.signal.aborted) store.put(key.href, new Response(data)).catch(() => {});
    return data;
  }
  function fetchBlock(id) {
    if (id < 0 || id*2 >= index.keys.length || pending.has(id) || failed.has(id)) return;
    if (blocks.has(id)) {
      const data = blocks.get(id);
      blocks.delete(id);
      blocks.set(id, data);
      return;
    }
    if (pending.size >= 3) return;
    const ctrl = new AbortController();
    pending.set(id, ctrl);
    const {source,info} = lighter && performance.now() < lightUntil ? lighter : {source:url,info:index};
    const start = info.offsets[info.keys[id*2]];
    const end = info.offsets[info.keys[id*2+2] ?? last+1];
    readRange(start, end, ctrl, source, info).then(buffer => {
      if (disposed || pending.get(id) !== ctrl) return;
      pending.delete(id);
      blocks.set(id, { start, buffer, info });
      bytes += buffer.byteLength;
      while (bytes > limit && blocks.size > 2) {
        const key = blocks.keys().next().value;
        bytes -= blocks.get(key).buffer.byteLength;
        blocks.delete(key);
      }
      pump();
    }).catch(() => {
      if (disposed || pending.get(id) !== ctrl) return;
      pending.delete(id);
      if (ctrl.signal.aborted) return fail();
      // Transient network errors should not abandon all decoded frames.
      failed.add(id);
      if (!retryTimer) retryTimer = setTimeout(() => {
        retryTimer = null;
        failed.clear();
        if (target !== shown) pump();
      }, 650);
      watch();
    });
  }
  async function pump() {
    if (!index || disposed) return;
    const g = groupAt(target), id = blockOf(g);
    // Buffer encoded bytes only. Don't grow the pool of decoded frames.
    const ahead = navigator.connection?.saveData ? 2 : moved ? (slowLink ? 18 : 10) : (slowLink ? 4 : 2);
    // Leave a lane open for a miss. Finish the other ranges even if the
    // user moves past them. They are useful on the next reversal.
    const missing = !blocks.has(id);
    fetchBlock(id);
    const canPrime = !ending && !missing && !navigator.connection?.saveData;
    if ((!loadingLight || !slowLink) && (moved || canPrime)) {
      for (let offset=1; offset<=ahead; offset++) {
        if (offset > 2 && (!blocks.has(id) || !blocks.has(id+direction))) break;
        if (pending.size >= 2) break;
        fetchBlock(id+offset*direction);
      }
    }
    if (decoding) return;
    // When a swipe outruns the link, show the closest complete group
    // between the displayed frame and the target while its range arrives.
    let focus = g;
    if (missing && shown >= 0 && shown !== target) {
      const step = Math.sign(target-shown);
      for (let k=g-step; k>=0 && k<index.keys.length && (index.keys[k]-shown)*step > 0; k-=step) {
        if (blocks.has(blockOf(k))) { focus = k; break; }
      }
    }
    // Bound decoded memory to three groups. Keep the longer history compressed.
    const fast = portrait && stride >= 3;
    const keepBehind = !fast && portrait && navigator.deviceMemory > 4;
    const base = focus === g ? direction : Math.sign(target-shown);
    for (const [n, frame] of frames) {
      const distance = (groupAt(n)-focus)*base;
      if (distance < (keepBehind ? -1 : 0) || distance > (fast ? 2 : 1)) {
        frame.close();
        frames.delete(n);
      }
    }
    const queue = [focus];
    if (focus === g && moved) {
      queue.push(g+direction);
      if (fast) queue.push(g+2*direction);
    }
    const groups = queue.filter(k => k>=0 && k<index.keys.length &&
      blocks.has(blockOf(k)) && !frames.has(index.keys[k]));
    if (!groups.length) return;
    const group = groups[0];
    const {info} = blocks.get(blockOf(group));
    decoding = true;
    try {
      // Switch only between independently decodable groups after flush.
      if (configured !== info) {
        const config = decoderConfig(info);
        // Hardware surfaces can run out before the second group completes.
        if (url.includes('/scrub2/')) {
          config.hardwareAcceleration = 'prefer-software';
        }
        decoder.configure(config);
        configured = info;
      }
      // Submit adjacent keyframe groups together to avoid repeated flush waits.
      for (const k of groups) {
        const block = blocks.get(blockOf(k));
        if (block.info !== info || (!portrait && k !== group)) break;
        for (let n=index.keys[k]; n<(index.keys[k+1] ?? last+1); n++) {
          const data = new Uint8Array(block.buffer,info.offsets[n]-block.start,info.offsets[n+1]-info.offsets[n]);
          decoder.decode(new EncodedVideoChunk({type:n===index.keys[k]?'key':'delta',timestamp:Math.round(n*1e6/36),data}));
        }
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
      decoder = new VideoDecoder({error:fail,output(frame) {
        if (disposed) return frame.close();
        const n = Math.round(frame.timestamp*36/1e6);
        frames.get(n)?.close();
        frames.set(n,frame);
        // Present the requested frame without waiting for the rest of its group.
        if (n === target) paint();
      }});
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
        cancelDetail();
        const now = performance.now();
        const delta = Math.abs(next-target);
        stride = now-lastMove > 100 ? 0 : .65*stride + .35*Math.min(10,delta);
        lastMove = now;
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
