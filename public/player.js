'use strict';
// Video sources for the assessment player. Every source exposes the same small
// interface so the checkpoint logic doesn't care where the video comes from:
//   ready (Promise), play(), pause(), seek(t), time(), setRate(r), destroy(), onEnded
// Supported: YouTube links, direct video files (.mp4/.webm), and built-in slides.

function youTubeId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : null;
}

let ytApi;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return ytApi ||= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytApi = null; reject(new Error('Could not load YouTube. Check your connection.')); };
    document.head.appendChild(s);
  });
}

function youTubeSource(container, id) {
  const host = document.createElement('div');
  container.appendChild(host);
  const src = { onEnded: null, player: null };
  src.ready = loadYouTubeApi().then(YT => new Promise((resolve, reject) => {
    src.player = new YT.Player(host, {
      videoId: id, width: '100%', height: '100%',
      playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, fs: 0, iv_load_policy: 3 },
      events: {
        onReady: () => resolve(),
        onError: () => reject(new Error('This YouTube video cannot be played here. Check it is public or unlisted and allows embedding.')),
        onStateChange: ev => { if (ev.data === YT.PlayerState.ENDED) src.onEnded?.(); }
      }
    });
  }));
  Object.assign(src, {
    play: () => src.player?.playVideo(),
    pause: () => src.player?.pauseVideo(),
    seek: t => src.player?.seekTo(t, true),
    time: () => src.player?.getCurrentTime?.() || 0,
    duration: () => src.player?.getDuration?.() || 0,
    setRate: r => src.player?.setPlaybackRate(r),
    destroy: () => { try { src.player?.destroy(); } catch { /* already gone */ } }
  });
  return src;
}

function fileSource(container, url) {
  const v = document.createElement('video');
  v.src = url; v.playsInline = true; v.preload = 'metadata';
  container.appendChild(v);
  const src = { onEnded: null, video: v };
  src.ready = new Promise((resolve, reject) => {
    v.addEventListener('loadedmetadata', resolve, { once: true });
    v.addEventListener('error', () => reject(new Error('This video file could not be loaded. Check the link opens the video directly.')), { once: true });
  });
  v.addEventListener('ended', () => src.onEnded?.());
  Object.assign(src, {
    play: () => v.play().catch(() => {}), pause: () => v.pause(),
    seek: t => { v.currentTime = t; }, time: () => v.currentTime, duration: () => v.duration || 0,
    setRate: r => { v.playbackRate = r; }, destroy: () => { v.pause(); v.removeAttribute('src'); v.load(); }
  });
  return src;
}

// No video: a clock that drives the slide show.
function slideSource(durationSec) {
  let t = 0, rate = 1, timer = null, last = 0;
  const src = { onEnded: null, ready: Promise.resolve() };
  const stop = () => { clearInterval(timer); timer = null; };
  Object.assign(src, {
    play() {
      if (timer) return;
      last = performance.now();
      timer = setInterval(() => {
        const now = performance.now();
        t = Math.min(durationSec, t + ((now - last) / 1000) * rate); last = now;
        if (t >= durationSec) { stop(); src.onEnded?.(); }
      }, 100);
    },
    pause: stop, seek: x => { t = x; }, time: () => t, duration: () => durationSec,
    setRate: r => { rate = r; }, destroy: stop
  });
  return src;
}

function createVideoSource(container, module) {
  const url = module.videoUrl;
  if (!url) return slideSource(module.durationSec);
  const yt = youTubeId(url);
  return yt ? youTubeSource(container, yt) : fileSource(container, url);
}

// Used by the course editor to fill in a video's length automatically.
async function detectVideoDuration(url) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;height:180px';
  document.body.appendChild(box);
  const src = youTubeId(url) ? youTubeSource(box, youTubeId(url)) : fileSource(box, url);
  try {
    await src.ready;
    for (let i = 0; i < 20 && !(src.duration() > 0); i++) await new Promise(r => setTimeout(r, 150));
    const d = src.duration();
    if (!(d > 0) || !Number.isFinite(d)) throw new Error('Could not read the video length. Enter it by hand.');
    return Math.round(d);
  } finally { src.destroy(); box.remove(); }
}
