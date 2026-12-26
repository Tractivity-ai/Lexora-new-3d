// Coalesce scroll input while the decoder is busy. Only present completed seeks.
export function filmPlayback(clip, present, fail) {
  const movie = document.createElement('video');
  movie.muted = true;
  movie.playsInline = true;
  movie.preload = 'auto';
  const quality = innerWidth < 768 || navigator.connection?.saveData ? 'mobile' : 'desktop';
  let wanted = 0, shown = -1, disposed = false;
  function seek() {
    if (disposed || movie.seeking || movie.readyState < 2 || shown === wanted) return;
    const frame = Math.round(movie.currentTime * 36);
    if (frame !== shown) {
      shown = frame;
      present(movie, frame);
    }
    if (wanted !== shown) movie.currentTime = (wanted + .15) / 36;
  }
  movie.onloadeddata = movie.onseeked = movie.oncanplay = seek;
  movie.onerror = fail;
  movie.src = '/cinematic/v19-polish/' + quality + '/' + clip + '.mp4';
  return {
    request(frame) { wanted = Math.round(frame); seek(); },
    redraw() { if (shown >= 0 && !movie.seeking && movie.readyState >= 2) present(movie, shown); },
    dispose() {
      disposed = true;
      movie.onloadeddata = movie.onseeked = movie.oncanplay = movie.onerror = null;
      movie.removeAttribute('src');
      movie.load();
    },
  };
}
