// 휴대폰에서 내는 알림음. 이어폰을 끼고 있으면 이어폰으로 들린다.
// 음 높이와 길이는 펌웨어(기기 단독으로 쓸 때의 소리)와 맞춘다. [주파수 Hz, 길이 초, 시작 초]
const CUES = {
  ready: [[1000, 0.4, 0]], // 시작 자세 확인, 이제 운동
  rep: [[2200, 0.08, 0]],
  go: [[1800, 0.15, 0], [2700, 0.3, 0.17]], // 어시스트 딥스 준비 완료
  set: [[1500, 0.15, 0], [1500, 0.15, 0.22]],
  rest: [[880, 0.15, 0], [880, 0.15, 0.25], [880, 0.15, 0.5]], // 휴식 끝
};

let audio = null;

// 브라우저는 버튼을 누른 순간에 준비해 둔 소리만 나중에 재생해 준다.
export function unlockSound() {
  try {
    audio ??= new AudioContext();
    audio.resume();
  } catch {
    audio = null;
  }
}

export function playCue(name) {
  if (!audio || !CUES[name]) return;
  audio.resume(); // 전화 등으로 멈췄을 수 있다
  for (const [frequency, length, delay] of CUES[name]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = frequency;
    gain.gain.value = 0.3;
    osc.connect(gain).connect(audio.destination);
    osc.start(audio.currentTime + delay);
    osc.stop(audio.currentTime + delay + length);
  }
}

/** 기기가 보낸 알림에 맞는 소리. before는 알림을 받기 전의 기기 상태. 세트 끝 소리는 따로 낸다. */
export function cueFor(message, before) {
  // 횟수 0은 어시스트 딥스에서 준비가 끝났을 때만 온다.
  if (message.type === 'rep') return message.reps === 0 ? 'go' : 'rep';
  if (message.type === 'state' && message.state === 'measure' && before === 'calibrate') return 'ready';
  return null;
}
