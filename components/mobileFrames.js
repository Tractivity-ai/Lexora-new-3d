// The mobile walk consists of silent, contiguous AVC samples, in display order.
// Reject unexpected layouts and leave them to the native video player.
function readSegment(buffer, start) {
  const bytes = new Uint8Array(buffer);
  const data = new DataView(buffer);
  const u32 = at => data.getUint32(at);
  const type = at => String.fromCharCode(...bytes.subarray(at+4, at+8));
  function box(name, from = 0, to = bytes.length) {
    for (let i = from; i + 8 <= to;) {
      const size = u32(i);
      if (size < 8 || i + size > to) break;
      if (type(i) === name) return [i+8, i+size];
      i += size;
    }
    throw Error('Missing ' + name);
  }
  let range = [0, bytes.length];
  for (const name of ['moov','trak','mdia','minf','stbl']) range = box(name, ...range);
  const [sizes] = box('stsz', ...range);
  const [sync] = box('stss', ...range);
  const [desc, limit] = box('stsd', ...range);
  const [avc, end] = box('avc1', desc+8, limit);
  const config = bytes.subarray(...box('avcC', avc+78, end));
  const [first, last] = box('mdat');
  const count = u32(sizes+8);
  if (u32(sizes+4) || count !== (start === 1350 ? 38 : 54) || u32(sync+4) !== Math.ceil(count/9)) throw Error('Unexpected sample table');
  const positions = [first];
  for (let i = 0; i < count; i++) {
    if (i%9 === 0 && u32(sync+8+4*(i/9)) !== i+1) throw Error('Unexpected keyframe');
    positions.push(positions[i] + u32(sizes+12+4*i));
  }
  if (positions[count] !== last) throw Error('Non-contiguous media');
  return { config, count, sample: i => bytes.subarray(positions[i], positions[i+1]) };
}

export function mobileFrames(onReady, fallback) {
  const segments = new Map(), frames = new Map();
  let decoder, busy = false, closed = false, first = 0, ahead = 9;
  let alarm, decoding = -1;
  function close() {
    closed = true;
    clearTimeout(alarm);
    if (decoder && decoder.state !== 'closed') decoder.close();
    for (const frame of frames.values()) frame.close();
    frames.clear();
    segments.clear();
  }
  function stop() {
    if (closed) return;
    close();
    fallback();
  }
  const keep = i => i === first || i === ahead;
  async function pump() {
    if (closed || busy) return;
    const group = frames.has(first) ? ahead : first;
    const index = Math.floor(group / 54);
    if (group < 0 || group >= 1388 || frames.has(group) || !segments.has(index)) return;
    busy = true;
    decoding = group;
    alarm = setTimeout(stop, 500);
    try {
      const { config, count, sample } = segments.get(index);
      if (!decoder) {
        decoder = new VideoDecoder({
          error: stop,
          output(frame) {
            const n = Math.round(frame.timestamp * 36 / 1e6);
            if (closed || n - n%9 !== decoding) return frame.close();
            frames.get(n)?.close();
            frames.set(n, frame);
          },
        });
        const codec = 'avc1.' + Array.from(config.subarray(1,4), b => b.toString(16).padStart(2,'0')).join('');
        decoder.configure({ codec, description: config, optimizeForLatency: true });
      }
      for (let n = group; n < Math.min(group+9, index*54+count); n++) {
        decoder.decode(new EncodedVideoChunk({ type: n === group ? 'key' : 'delta',
          timestamp: Math.round(n*1e6/36), data: sample(n%54) }));
      }
      await decoder.flush();
      if (closed) return;
      clearTimeout(alarm);
      busy = false;
      decoding = -1;
      if (!keep(group)) {
        for (let key = group; key < group+9; key++) {
          frames.get(key)?.close();
          frames.delete(key);
        }
      }
      if (keep(group) && !frames.has(group)) return stop();
      onReady();
      pump();
    } catch { stop(); }
  }
  return {
    add(index, buffer) {
      try { segments.set(index, readSegment(buffer, index*54)); pump(); }
      catch { stop(); }
    },
    get(n, sign) {
      const group = n - n%9;
      if (group !== first || group + sign*9 !== ahead) {
        first = group;
        ahead = group + sign*9;
        for (const [key, frame] of frames) {
          if (key - key%9 !== decoding && !keep(key - key%9)) { frame.close(); frames.delete(key); }
        }
      }
      pump();
      return frames.get(n);
    },
    close,
  };
}
