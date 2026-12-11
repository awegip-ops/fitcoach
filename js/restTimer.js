// 휴식 타이머: 하단에 크게 표시, 끝나면 소리·진동, 휴식 중 화면 꺼짐 방지.
const $ = (id) => document.getElementById(id);

let end = 0;
let timer = null;
let lock = null;
let audio = null;

async function keepAwake() {
  if (lock && !lock.released) return;
  try {
    lock = await navigator.wakeLock?.request('screen');
    if (!timer) release(); // 요청이 처리되기 전에 휴식이 끝난 경우
  } catch {
    lock = null; // 지원하지 않거나 거절되면 그냥 진행
  }
}

function release() {
  lock?.release().catch(() => {});
  lock = null;
}

function beep() {
  if (!audio) return;
  for (const delay of [0, 0.25, 0.5]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.25;
    osc.connect(gain).connect(audio.destination);
    osc.start(audio.currentTime + delay);
    osc.stop(audio.currentTime + delay + 0.15);
  }
}

function tick() {
  const left = Math.ceil((end - Date.now()) / 1000);
  const done = left <= 0;
  $('restLeft').textContent = done ? '다음 세트!' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('rest').classList.toggle('done', done);
  if (done) {
    clearInterval(timer);
    timer = null;
    beep();
    navigator.vibrate?.([300, 150, 300]);
    release();
  }
}

function run() {
  clearInterval(timer);
  timer = setInterval(tick, 250);
  tick();
  if (timer) keepAwake();
}

export function startRest(sec) {
  // 소리는 버튼을 누른 순간에 준비해야 나중에 재생할 수 있다.
  try {
    audio ??= new AudioContext();
    audio.resume();
  } catch {
    audio = null;
  }
  end = Date.now() + sec * 1000;
  $('rest').hidden = false;
  document.body.classList.add('resting');
  run();
}

export function stopRest() {
  clearInterval(timer);
  timer = null;
  release();
  $('rest').hidden = true;
  document.body.classList.remove('resting');
}

$('restAdd').onclick = () => {
  end = Math.max(end, Date.now()) + 30000;
  run();
};
$('restSkip').onclick = stopRest;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && timer) keepAwake();
});
