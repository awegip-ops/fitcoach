// 브라우저 저장소. 기록·내 종목·루틴을 각각 배열로 보관한다.
const KEYS = {
  records: 'fitcoach.records.v1',
  exercises: 'fitcoach.exercises.v1',
  routines: 'fitcoach.routines.v1',
};
const REST_KEY = 'fitcoach.restSec';

function read(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    alert('저장에 실패했습니다. 브라우저 저장 공간을 확인하세요.');
  }
}

export const data = {
  records: read(KEYS.records),
  exercises: read(KEYS.exercises),
  routines: read(KEYS.routines),
};

export const save = (name) => write(KEYS[name], JSON.stringify(data[name]));

export const loadRestSec = () => {
  try {
    return Number(localStorage.getItem(REST_KEY)) || 90;
  } catch {
    return 90;
  }
};
export const saveRestSec = (sec) => write(REST_KEY, String(sec));

// 기기의 "직접 추가 기구" 칸에 마지막으로 올린 종목. 다시 연결해 밀린 세트가 들어올 때 어느 종목인지 알려준다.
const CUSTOM_SLOT_KEY = 'fitcoach.customSlot';
export const loadCustomSlot = () => {
  try {
    return localStorage.getItem(CUSTOM_SLOT_KEY);
  } catch {
    return null;
  }
};
export const saveCustomSlot = (id) => write(CUSTOM_SLOT_KEY, id);
