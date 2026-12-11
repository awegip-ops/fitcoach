// 휴식 타이머: 하단에 크게 표시, 끝나면 소리·진동, 휴식 중 화면 꺼짐 방지.
import { unlockSound, playCue } from './sound.js';

const $ = (id) => document.getElementById(id);

let end = 0;
let timer = null;
let lock = null;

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

function tick() {
  const left = Math.ceil((end - Date.now()) / 1000);
  const done = left <= 0;
  $('restLeft').textContent = done ? '다음 세트!' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('rest').classList.toggle('done', done);
  if (done) {
    clearInterval(timer);
    timer = null;
    playCue('rest');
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
  unlockSound();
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
