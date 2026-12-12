// M5StickS3와의 블루투스(BLE) 연결. 메시지 형식은 firmware/README.md와 펌웨어를 같이 맞춘다.

export const SERVICE = '8f5b0001-3c1e-4a7a-9b6d-2f4e8c1a5d70';
export const EVENTS = '8f5b0002-3c1e-4a7a-9b6d-2f4e8c1a5d70'; // 기기 → 앱 (알림)
export const COMMANDS = '8f5b0003-3c1e-4a7a-9b6d-2f4e8c1a5d70'; // 앱 → 기기 (쓰기)

// 순서가 곧 기기에서 쓰는 종목 번호다.
export const DEVICE_EXERCISES = [
  'latpulldown', 'legextension', 'chestpress', 'squat', 'lunge', 'pullup', 'assistpullup', 'assistdip', 'platechestpress',
];

// 기기에 따로 칸이 없는 중량 종목(직접 추가한 종목, 시티드 로우)은 모두 이 한 칸을 같이 쓴다. 어느 종목인지는 앱이 기억한다.
export const CUSTOM_SLOT = DEVICE_EXERCISES.length;
export const CUSTOM_ID = 'custom';

/** 기기에서 쓰는 종목 번호. 기기가 측정하지 못하는 종목은 -1. */
export function deviceIndexOf(exercise) {
  const index = DEVICE_EXERCISES.indexOf(exercise?.id);
  if (index >= 0) return index;
  return exercise?.sensor === 'linear' ? CUSTOM_SLOT : -1;
}

const exerciseAt = (index) => DEVICE_EXERCISES[index] ?? (index === CUSTOM_SLOT ? CUSTOM_ID : undefined);

// 시작을 누른 뒤 기다리는 종목과 시간. 펌웨어의 EXERCISES(prepMs)와 맞춘다. 나머지는 바로 보정한다.
const PREP_EXERCISES = ['squat', 'lunge', 'pullup', 'assistpullup', 'assistdip'];
export const prepSeconds = (exerciseId) => (PREP_EXERCISES.includes(exerciseId) ? 5 : 0);

const STATES = { I: 'select', P: 'prep', M: 'calibrate', G: 'measure' };
const number = (text) => (/^\d+$/.test(text) ? Number(text) : null);

/** 기기가 보낸 한 줄을 해석한다. 알 수 없는 내용은 null. */
export function parseMessage(text) {
  const [type, ...rest] = text.split(',');
  if (type === 'T' && rest.length === 2) {
    const exerciseId = exerciseAt(number(rest[0]));
    const state = STATES[rest[1]];
    return exerciseId && state ? { type: 'state', exerciseId, state } : null;
  }
  if (type === 'R' && rest.length === 2) {
    const exerciseId = exerciseAt(number(rest[0]));
    const reps = number(rest[1]);
    return exerciseId && reps !== null ? { type: 'rep', exerciseId, reps } : null;
  }
  if (type === 'S' && rest.length === 4) {
    const [boot, seqText, index, repsText] = rest;
    const seq = number(seqText);
    const exerciseId = exerciseAt(number(index));
    const reps = number(repsText);
    if (!/^[0-9a-f]{4}$/.test(boot) || seq === null || !exerciseId || !reps) return null;
    return { type: 'set', key: `${boot}-${seq}`, seq, exerciseId, reps };
  }
  return null;
}

/**
 * onStatus: 'connected' | 'reconnecting' | 'lost' | 'idle'
 * onMessage: parseMessage의 결과
 */
export function createDeviceLink({ onStatus, onMessage }) {
  let device = null;
  let commands = null;
  let wanted = false; // 사용자가 끊기 전까지는 다시 연결한다
  let reconnecting = false;
  let queue = Promise.resolve(); // 블루투스 쓰기는 한 번에 하나만 보낼 수 있다

  const receive = (event) => {
    const message = parseMessage(new TextDecoder().decode(event.target.value));
    if (message) onMessage(message);
  };

  function send(text) {
    queue = queue.then(() => commands?.writeValueWithResponse(new TextEncoder().encode(text))).catch(() => {});
  }

  async function open() {
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE);
    const events = await service.getCharacteristic(EVENTS);
    const writer = await service.getCharacteristic(COMMANDS);
    events.addEventListener('characteristicvaluechanged', receive);
    await events.startNotifications();
    commands = writer;
    onStatus('connected');
  }

  async function lost() {
    commands = null;
    if (!wanted || reconnecting) return;
    reconnecting = true;
    onStatus('reconnecting');
    for (let i = 0; i < 5 && wanted && !commands; i++) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      if (wanted) await open().catch(() => {});
    }
    reconnecting = false;
    if (wanted && !commands) {
      wanted = false;
      onStatus('lost');
    }
  }

  return {
    send,
    async connect() {
      device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
      device.addEventListener('gattserverdisconnected', lost);
      await open();
      wanted = true;
    },
    disconnect() {
      wanted = false;
      commands = null;
      device?.gatt.disconnect();
      onStatus('idle');
    },
  };
}
