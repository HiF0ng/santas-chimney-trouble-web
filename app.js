const $ = id => document.getElementById(id);
let player, api, ready = false, started = false, paused = false, muted = false;
let active = !document.hidden, running = false;
try { muted = localStorage.getItem('santa-chimney-muted') === 'true'; } catch {}

function canPlay() {
  return ready && started && active && !document.hidden && !paused && !$('help-dialog').open && !$('restart-dialog').open;
}
function syncPlayback() {
  const play = canPlay();
  if (ready && play !== running) {
    if (play) {
      api.resume();
      api.callExternalInterface('hostPause', false);
    } else {
      api.callExternalInterface('hostPause', true);
      api.suspend();
    }
    running = play;
  }
  for (const id of ['scroll-up','scroll-down']) $(id).disabled = !play;
  $('pause').setAttribute('aria-pressed', String(paused));
  $('pause').setAttribute('aria-label', paused ? 'Chơi tiếp' : 'Tạm dừng');
  $('pause').title = paused ? 'Chơi tiếp (P)' : 'Tạm dừng (P)';
  if (started && ready) {
    $('cover').hidden = play || $('help-dialog').open || $('restart-dialog').open;
    $('cover-title').textContent = 'Đã tạm dừng';
    $('status').textContent = 'Lượt chơi và thời gian chờ vẫn được giữ.';
    $('enter').textContent = 'Chơi tiếp';
  }
}
function soundLabel() {
  const label = muted ? 'Bật âm thanh' : 'Tắt âm thanh';
  $('sound').setAttribute('aria-label', label);
  $('sound').setAttribute('aria-pressed', String(muted));
  $('sound').title = label;
  if (ready) api.volume = muted ? 0 : 1;
}
$('pause').addEventListener('click', () => { paused = !paused; syncPlayback(); });
$('sound').addEventListener('click', () => {
  muted = !muted;
  try { localStorage.setItem('santa-chimney-muted', String(muted)); } catch {}
  soundLabel();
});
for (const id of ['help','restart']) {
  const dialog = $(id + '-dialog');
  $(id).addEventListener('click', () => { dialog.showModal(); syncPlayback(); });
  dialog.addEventListener('close', syncPlayback);
}
$('confirm-restart').addEventListener('click', () => location.reload());
for (const [id, direction] of [['scroll-up',1],['scroll-down',-1]]) {
  // ponytail: one tap scrolls one row; add press-and-hold only if long levels need it.
  $(id).addEventListener('click', () => { if (canPlay()) api.callExternalInterface('hostScroll', direction); });
}
$('fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
      try { await screen.orientation.lock('landscape'); } catch {}
    } else {
      $('help-dialog').showModal();
      syncPlayback();
    }
  } catch { /* Safari standalone mode remains available through Share. */ }
});
// The engine starts on the first tap. In iPhone WebKit the first Ruffle player on a page stays
// black (frame 1 never runs) when its AudioContext starts suspended, while a player created once
// audio is running works. The tap therefore opens a keep-alive AudioContext before the engine
// loads, and a watchdog rebuilds the player once if the game still has not started.
let loadFailed = false, audioWarmup = null;
$('enter').addEventListener('click', () => {
  if (loadFailed) { location.reload(); return; }
  started = true; paused = false;
  $('pause').disabled = false; $('restart').disabled = false;
  if (!player) {
    $('enter').hidden = true;
    $('status').textContent = 'Đang tải game…';
    try { audioWarmup ??= new (window.AudioContext || window.webkitAudioContext)(); } catch {}
    loadGame();
    return;
  }
  syncPlayback();
  player.focus({preventScroll:true});
});
document.addEventListener('keydown', event => {
  if (!started || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('button,dialog')) return;
  if (event.code === 'KeyP' && !$('help-dialog').open && !$('restart-dialog').open) {
    event.preventDefault(); paused = !paused; syncPlayback();
  }
});
function setActive(value) { active = Boolean(value); syncPlayback(); }
window.nativeGame = Object.freeze({setActive, get renderer() { return RENDERERS[rendererIndex]; }});
document.addEventListener('visibilitychange', () => setActive(!document.hidden));
window.addEventListener('pagehide', () => setActive(false));
window.addEventListener('pageshow', () => setActive(!document.hidden));
window.addEventListener('blur', () => setActive(false));
window.addEventListener('focus', () => setActive(!document.hidden));

// iPhone/iPad WebKit (Safari and WKWebView): Ruffle's default wgpu-webgl renderer panics on
// the first frame; the canvas renderer is the one verified in the iOS Simulator. Elsewhere use
// WebGL and, if the engine traps, rebuild the player once with the canvas renderer.
const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent ?? '') ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const RENDERERS = appleMobile ? ['canvas'] : ['webgl', 'canvas'];
let rendererIndex = 0;
function rebuildPlayer() {
  ready = false; running = false;
  player?.remove();
  player = null;
  loadGame();
}
window.addEventListener('error', event => {
  if (!(event.error instanceof WebAssembly.RuntimeError) || rendererIndex >= RENDERERS.length - 1) return;
  console.warn(`Ruffle ${RENDERERS[rendererIndex]} renderer failed; retrying with ${RENDERERS[rendererIndex + 1]}.`);
  rendererIndex++;
  rebuildPlayer();
});

// Frame 2 of the game registers hostScroll; until then the stage is blank.
let rebuilds = 0;
function watchStart() {
  setTimeout(() => {
    if (!player || typeof player.hostScroll === 'function' || rebuilds >= 1) return;
    if (!running) { watchStart(); return; }
    console.warn('Game did not start; rebuilding the Ruffle player.');
    rebuilds++;
    rebuildPlayer();
  }, 8000);
}

async function warmAudio() {
  if (!audioWarmup || audioWarmup.state === 'running') return;
  await Promise.race([audioWarmup.resume().catch(() => {}), new Promise(done => setTimeout(done, 2000))]);
}

async function loadGame() {
  try {
    await warmAudio();
    player = window.RufflePlayer.newest().createPlayer();
    player.setAttribute('aria-label', 'Rắc rối đêm Noel: chạm ô trống để đặt ống');
    player.setAttribute('tabindex', '0');
    $('player').append(player);
    api = player.ruffle();
    await api.load({url:'game.swf', autoplay:'off', splashScreen:false,
      unmuteOverlay:'hidden', letterbox:'on', scale:'showAll', forceScale:true,
      allowScriptAccess:true, openUrlMode:'deny', allowNetworking:'all',
      contextMenu:'off', backgroundExecutionMode:'none', logLevel:'error',
      maxExecutionDuration:3, quality:'high', scrollingBehavior:'never',
      preferredRenderer:RENDERERS[rendererIndex]});
    ready = true;
    soundLabel();
    $('sound').disabled = false;
    $('status').textContent = 'Nối đường ống. Đón một đêm Giáng sinh.';
    $('enter').hidden = false;
    syncPlayback();
    if (running) player.focus({preventScroll:true});
    watchStart();
  } catch (error) {
    console.error('Game load failed:', error);
    loadFailed = true;
    $('status').textContent = 'Không tải được game. Kiểm tra kết nối rồi thử lại.';
    $('enter').textContent = 'Thử lại';
    $('enter').hidden = false;
  }
}
$('status').textContent = 'Nối đường ống. Đón một đêm Giáng sinh.';
$('enter').hidden = false;
if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    $('offline-status').textContent = hadController ? 'Đã cập nhật — tải lại sau lượt chơi' : 'Sẵn sàng offline';
    hadController = true;
  });
  navigator.serviceWorker.register('sw.js').then(async () => {
    await navigator.serviceWorker.ready;
    $('offline-status').textContent = 'Sẵn sàng offline';
  }).catch(() => { $('offline-status').textContent = 'Chơi trực tuyến'; });
}


