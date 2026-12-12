import { allExercises, findExercise, setCustomExercises, typeLabel, weightText, unitOf } from './exercises.js';
import { RepCounter } from './repCounter.js';
import { simulate } from './simulator.js';
import { startingWeight, routineProgress, nextExercise } from './plan.js';
import { data, save, loadRestSec, saveRestSec, loadCustomSlot, saveCustomSlot } from './store.js';
import { $, el, button, option } from './dom.js';
import { startRest } from './restTimer.js';
import { initManage } from './manage.js';
import { turnRoutine, nextInSplit } from './split.js';
import { monthCells, summarize } from './calendar.js';
import { createDeviceLink, deviceIndexOf, prepSeconds, CUSTOM_ID, CUSTOM_SLOT } from './device.js';
import { unlockSound, playCue, cueFor } from './sound.js';

const dayOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

let count = 0;
let simTimer = null;
let holdTimer = null;
let editingId = null;
let selectedDay = dayOf(); // 기록 달력에서 고른 날짜
let shownMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let linked = false; // M5StickS3 연결 여부
let deviceState = null; // 기기가 마지막으로 알려준 { exerciseId, state }
let stopping = null; // 측정 종료를 보내고 답을 기다리는 중: 'button' | 'switch'
let shownExercise = null;
let customOnDevice = loadCustomSlot(); // 기기의 "직접 추가 기구" 칸에 올라가 있는 종목
let countdownTimer = null; // 기기가 대기하는 동안의 화면 카운트다운
const shownWeights = {}; // 종목별로 마지막에 화면에 있던 중량. 종목을 바꾼 뒤 도착한 세트에 쓴다.
const link = createDeviceLink({ onStatus: changeLinkStatus, onMessage: receiveFromDevice });

const current = () => findExercise($('exercise').value);
const activeRoutine = () => data.routines.find((r) => r.id === $('routine').value);
const todaysTurn = () => turnRoutine(data.routines, data.records, dayOf());

// 예: "40kg × 10회", "보조 30kg × 8회", "15회"
function amountText(ex, weight, reps) {
  const load = weightText(ex, weight);
  return `${load ? `${load} × ` : ''}${reps}${unitOf(ex)}`;
}

function showCount(value) {
  count = Math.max(0, value);
  $('count').value = count;
}

// 중량만 지난 기록으로 채운다. 횟수는 실제로 한 만큼 0부터 센다.
function resetSet() {
  $('weight').value = startingWeight(current(), data.records, dayOf());
  showCount(0);
}

// 오늘 이 종목을 몇 세트, 세트마다 몇 회 했는지 보여준다.
function renderSets() {
  const ex = current();
  const done = data.records.filter((r) => r.day === dayOf() && r.exerciseId === ex.id);
  $('setNo').textContent = `${done.length + 1}세트째`;
  const total = done.reduce((sum, r) => sum + r.reps, 0);
  $('setSummary').textContent = done.length
    ? `오늘 ${done.length}세트 · 총 ${total}${unitOf(ex)} (${done.map((r) => `${r.reps}${unitOf(ex)}`).join(' · ')})`
    : '';
}

// 기기가 준비·보정·측정 중인지. 세트가 끝나도 종료할 때까지 계속 측정 중이다.
const measuring = () => ['prep', 'calibrate', 'measure'].includes(deviceState?.state);

// 체험 중이거나 기기가 세는 중에는 손으로 저장하지 못하게 해 같은 세트가 두 번 남지 않게 한다.
function lockInputs() {
  const busy = Boolean(simTimer) || measuring();
  for (const id of ['save', 'plus', 'minus', 'count']) $(id).disabled = busy;
  $('sim').disabled = measuring();
  // 측정할 수 있는 종목이면 연결 전에도 버튼을 보여주고, 누르려면 무엇이 필요한지 알려준다.
  const canMeasure = measuring() || deviceIndexOf(current()) >= 0;
  $('measure').hidden = !canMeasure;
  $('measureHint').hidden = !canMeasure || linked;
  $('measure').textContent = measuring() ? '측정 종료' : '측정 시작';
  $('measure').disabled = !linked || Boolean(stopping);
  $('measure').classList.toggle('primary', linked);
  $('save').classList.toggle('primary', !(canMeasure && linked));
  showCountdown();
}

// 기기 화면의 남은 시간을 휴대폰에서도 보여준다. 대기를 벗어나면 바로 감춘다.
function showCountdown() {
  const waiting = deviceState?.state === 'prep';
  $('countdown').hidden = !waiting;
  if (!waiting) {
    clearInterval(countdownTimer);
    countdownTimer = null;
    return;
  }
  if (countdownTimer) return;
  const end = Date.now() + prepSeconds(deviceState.exerciseId) * 1000;
  const tick = () => ($('countdownNumber').textContent = Math.max(1, Math.ceil((end - Date.now()) / 1000)));
  tick();
  countdownTimer = setInterval(tick, 200);
}

function stopSim(message = '') {
  if (!simTimer) return;
  clearInterval(simTimer);
  simTimer = null;
  $('sim').textContent = '자동 카운트 체험 (모의 센서)';
  lockInputs();
  $('status').textContent = message;
  resetSet(); // 체험 횟수가 실제 기록으로 저장되지 않게 되돌린다
}

function stopHold() {
  clearInterval(holdTimer);
  holdTimer = null;
  $('hold').textContent = '시간 재기 시작';
}

function selectExercise() {
  stopSim();
  stopHold();
  const ex = current();
  if (shownExercise) shownWeights[shownExercise] = Number($('weight').value);
  shownExercise = ex.id;
  const label = { good: '자동 측정 적합', test: '자동 측정 검증 필요', manual: '수동 기록' }[ex.support];
  $('badge').textContent = label;
  $('badge').className = `badge ${ex.support}`;
  $('place').textContent = ex.place;
  $('weightRow').hidden = ex.kind !== 'machine';
  $('assistHint').hidden = !ex.assist;
  $('weight').setAttribute('aria-label', ex.assist ? '보조 중량(kg)' : '중량(kg)');
  $('unit').textContent = unitOf(ex);
  $('sim').hidden = !ex.sensor;
  $('hold').hidden = ex.kind !== 'hold';
  $('status').textContent = '';
  resetSet();
  renderSets();
  renderRoutine();
  syncDevice();
  lockInputs();
}

// 사용자가 다른 운동을 고르면 측정을 끝낸다. 새 운동은 시작 버튼을 눌러야 측정한다.
function stopIfSwitched() {
  if (!measuring() || deviceState.exerciseId === current().id) return;
  link.send('E');
  stopping = 'switch';
  deviceState = null;
}

function changeExercise() {
  stopIfSwitched();
  selectExercise();
}

// 고른 루틴에서 아직 덜 한 첫 종목을 선택 상자에 넣는다.
function pickFromRoutine() {
  const routine = activeRoutine();
  if (!routine) return;
  const progress = routineProgress(routine, data.records, dayOf());
  $('exercise').value = (progress.find((p) => !p.complete) ?? progress[0]).exerciseId;
}

function renderRoutine() {
  const routine = activeRoutine();
  const progress = routine ? routineProgress(routine, data.records, dayOf()) : [];
  const turn = todaysTurn();
  $('routineNote').hidden = !turn;
  if (turn) {
    const isTurn = turn.id === routine?.id;
    $('routineNote').textContent = !isTurn
      ? `오늘 차례: ${turn.name}`
      : progress.every((p) => p.complete)
        ? `오늘 운동 완료! 다음 운동은 ${nextInSplit(data.routines, turn.id).name}입니다.`
        : '오늘 차례인 루틴입니다.';
  }
  $('routineSteps').replaceChildren(
    ...progress.map((p) => {
      const chip = button(
        `${p.complete ? '✓ ' : ''}${findExercise(p.exerciseId)?.name} ${p.done}/${p.sets}`,
        `chip${p.complete ? ' complete' : ''}${p.exerciseId === $('exercise').value ? ' now' : ''}`,
        () => {
          $('exercise').value = p.exerciseId;
          changeExercise();
        },
      );
      return chip;
    }),
  );
}

function saveSet() {
  const ex = current();
  if (!count) {
    $('status').textContent = '횟수가 0이면 저장할 수 없습니다.';
    return;
  }
  const weight = ex.kind === 'machine' ? Number($('weight').value) : 0;
  if (!Number.isFinite(weight) || weight < 0) {
    $('status').textContent = '중량을 0 이상의 숫자로 입력하세요.';
    return;
  }
  addSet(ex, weight, count, { source: 'manual' });
}

// 손으로 저장한 세트와 기기가 보낸 세트가 함께 쓴다.
function addSet(ex, weight, reps, extra) {
  stopHold();
  const routine = activeRoutine();
  const item = routine?.items.find((i) => i.exerciseId === ex.id);
  let id = Date.now();
  while (data.records.some((r) => r.id === id)) id += 1; // 밀린 세트가 한꺼번에 올 수 있다
  const record = { id, day: dayOf(), exerciseId: ex.id, weight, reps, ...extra };
  if (item) record.routineId = routine.id; // 분할 루틴의 다음 차례를 정하는 데 쓴다
  data.records.push(record);
  save('records');
  startRest(Number($('restSec').value));

  let message = `저장: ${ex.name} ${amountText(ex, weight, reps)}`;
  if (item) {
    const progress = routineProgress(routine, data.records, dayOf());
    if (progress.find((p) => p.exerciseId === ex.id).complete) {
      const next = nextExercise(progress, ex.id);
      if (measuring()) {
        // 측정 중에는 종목을 넘기지 않는다. 종료는 사용자가 누를 때만 한다.
        message += ' · 목표 세트를 채웠습니다';
      } else if (next && current().id === ex.id) {
        $('exercise').value = next;
        message += ` → 다음 종목: ${findExercise(next).name}`;
      } else if (!next) {
        message += ' · 오늘 루틴을 모두 마쳤습니다!';
      }
    }
  }
  selectExercise();
  render();
  $('status').textContent = message;
}

function toggleSim() {
  if (simTimer) {
    stopSim();
    return;
  }
  stopHold();
  const counter = new RepCounter(current().sensor);
  const samples = simulate(current().sensor, { reps: 10 });
  let i = 0;
  showCount(0);
  $('sim').textContent = '체험 중지';
  $('status').textContent = '시작 자세 보정 중...';
  simTimer = setInterval(() => {
    // 3배속 재생
    for (let n = 0; n < 15 && i < samples.length; n++, i++) {
      for (const event of counter.push(samples[i])) {
        if (event.type === 'ready') $('status').textContent = '모의 운동 중 (3배속)';
        if (event.type === 'rep') showCount(event.reps);
        if (event.type === 'setEnd') {
          stopSim(`세트 종료 감지: ${event.reps}회. 체험 결과는 저장하지 않습니다.`);
          return;
        }
      }
    }
    if (i >= samples.length) stopSim('체험이 끝났습니다.');
  }, 100);
  lockInputs();
}

const DEVICE_TEXT = {
  select: '측정 시작을 누르세요',
  prep: '준비 중: 부착하거나 주머니에 넣으세요',
  calibrate: '시작 자세로 멈추세요',
  measure: '측정 중 · 8초 멈추면 1세트',
};

function showDeviceStatus(text) {
  $('deviceStatus').textContent = text;
}

// 직접 추가한 종목은 기기의 한 칸을 같이 쓰므로, 지금 어느 종목인지 기억해 둔다.
function rememberCustom(index) {
  if (index !== CUSTOM_SLOT || customOnDevice === current().id) return;
  customOnDevice = current().id;
  saveCustomSlot(customOnDevice);
}

// 기기가 말하는 종목을 앱의 종목 번호로 바꾼다. 알 수 없으면 null.
function resolveExercise(id) {
  if (id !== CUSTOM_ID) return id;
  if (findExercise(customOnDevice)) return customOnDevice;
  return deviceIndexOf(current()) === CUSTOM_SLOT ? current().id : null;
}

// 앱에서 고른 종목을 기기에도 알려준다. 기기가 측정 중이면 기기가 무시한다.
function syncDevice() {
  if (!linked) return;
  const index = deviceIndexOf(current());
  if (index < 0) {
    showDeviceStatus('연결됨 · 이 종목은 수동 기록입니다');
    return;
  }
  showDeviceStatus(`연결됨 · ${DEVICE_TEXT[deviceState?.state] ?? '확인 중'}`);
  rememberCustom(index);
  if (deviceState?.exerciseId !== current().id) link.send(`X,${index}`);
}

// 기기에서 측정을 시작하면 앱 화면도 그 종목으로 맞춘다.
function followDevice(exerciseId) {
  if (current().id === exerciseId) return;
  $('exercise').value = exerciseId;
  selectExercise();
}

function receiveSet(message) {
  link.send(`A,${message.seq}`); // 받았다고 알려야 기기가 다시 보내지 않는다
  if (data.records.some((r) => r.deviceKey === message.key)) return;
  const ex = findExercise(message.exerciseId);
  if (!ex) return; // 어느 종목인지 알 수 없는 세트는 저장하지 않는다
  if (measuring()) playCue('set'); // 다시 연결했을 때 밀려 들어온 세트에는 소리를 내지 않는다
  const typed = current().id === ex.id ? Number($('weight').value) : shownWeights[ex.id];
  const weight = ex.kind !== 'machine' ? 0 : typed >= 0 ? typed : startingWeight(ex, data.records, dayOf());
  addSet(ex, weight, message.reps, { source: 'sensor', deviceKey: message.key });
}

function receiveFromDevice(raw) {
  const message = { ...raw, exerciseId: resolveExercise(raw.exerciseId) };
  if (!message.exerciseId) return;
  if (message.type === 'set') {
    receiveSet(message);
    return;
  }
  const state = message.type === 'rep' ? 'measure' : message.state;
  const stopped = stopping;
  if (stopping) {
    if (state !== 'select') return; // 종료를 보내기 전에 온 알림
    stopping = null;
  }
  const cue = cueFor(message, deviceState?.state);
  if (cue) playCue(cue);
  deviceState = { exerciseId: message.exerciseId, state };
  if (measuring()) {
    stopSim();
    stopHold();
    followDevice(message.exerciseId);
  }
  if (message.type === 'rep') showCount(message.reps);
  lockInputs();
  if (current().id === message.exerciseId) showDeviceStatus(`연결됨 · ${DEVICE_TEXT[state]}`);
  if (stopped === 'button') finishMeasure();
}

function toggleMeasure() {
  unlockSound();
  if (measuring()) {
    link.send('E');
    stopping = 'button';
  } else {
    stopSim();
    stopHold();
    showCount(0);
    const index = deviceIndexOf(current());
    rememberCustom(index);
    link.send(`G,${index}`);
    const state = prepSeconds(current().id) ? 'prep' : 'calibrate';
    deviceState = { exerciseId: current().id, state };
    $('status').textContent = '';
    showDeviceStatus(`연결됨 · ${DEVICE_TEXT[state]}`);
  }
  lockInputs();
}

// 종료 버튼을 눌러 끝난 뒤. 루틴의 목표 세트를 채웠으면 다음 종목을 골라 둔다.
function finishMeasure() {
  const routine = activeRoutine();
  const progress = routine ? routineProgress(routine, data.records, dayOf()) : [];
  let message = '측정을 종료했습니다.';
  if (progress.find((p) => p.exerciseId === current().id)?.complete) {
    const next = nextExercise(progress, current().id);
    if (next) {
      $('exercise').value = next;
      selectExercise();
      message += ` 다음 종목: ${findExercise(next).name}`;
    } else {
      message += ' 오늘 루틴을 모두 마쳤습니다!';
    }
  } else {
    showCount(0);
  }
  $('status').textContent = message;
}

function changeLinkStatus(status) {
  linked = status === 'connected';
  deviceState = null;
  stopping = null;
  lockInputs();
  $('deviceConnect').textContent = linked || status === 'reconnecting' ? '연결 끊기' : 'M5StickS3 연결';
  $('deviceConnect').dataset.connected = String(linked || status === 'reconnecting');
  showDeviceStatus(
    { connected: '연결됨', reconnecting: '연결이 끊겨 다시 연결하는 중...', lost: '연결이 끊겼습니다', idle: '기기 연결 안 됨' }[status],
  );
  if (linked) {
    syncDevice();
    link.send('Q'); // 현재 상태와 아직 못 받은 세트를 요청한다
  }
}

async function toggleDevice() {
  if ($('deviceConnect').dataset.connected === 'true') {
    link.disconnect();
    return;
  }
  unlockSound(); // 기기 버튼으로 시작해도 소리가 나도록 연결할 때 준비한다
  $('deviceConnect').disabled = true;
  showDeviceStatus('기기를 찾는 중...');
  try {
    await link.connect();
  } catch (error) {
    showDeviceStatus(error.name === 'NotFoundError' ? '기기를 선택하지 않았습니다' : '연결하지 못했습니다');
  }
  $('deviceConnect').disabled = false;
}

function toggleHold() {
  if (holdTimer) {
    stopHold();
    return;
  }
  const start = Date.now();
  showCount(0);
  $('hold').textContent = '정지';
  holdTimer = setInterval(() => showCount(Math.floor((Date.now() - start) / 1000)), 200);
}

const describe = (r) => {
  const ex = findExercise(r.exerciseId);
  return `${ex?.name ?? '삭제된 종목'} · ${amountText(ex, r.weight, r.reps)}`;
};

function numberInput(value, label, step) {
  const input = el('input');
  input.type = 'number';
  input.min = '0';
  input.step = step;
  input.value = value;
  input.setAttribute('aria-label', label);
  return input;
}

function editItem(r) {
  const ex = findExercise(r.exerciseId);
  const li = el('li', undefined, 'edit');
  const weight = numberInput(r.weight, ex?.assist ? '보조 중량(kg)' : '중량(kg)', 'any');
  const reps = numberInput(r.reps, unitOf(ex), '1');
  li.append(el('span', ex?.name ?? '삭제된 종목', 'grow'));
  if (ex?.assist) li.append(el('span', '보조'));
  if (ex?.kind === 'machine') li.append(weight, el('span', 'kg'));
  li.append(
    reps,
    el('span', unitOf(ex)),
    button('저장', 'link', () => {
      const w = Number(weight.value);
      const n = Number(reps.value);
      if (!Number.isFinite(w) || w < 0 || !Number.isInteger(n) || n < 1) {
        alert('중량은 0 이상, 횟수는 1 이상의 정수로 입력하세요.');
        return;
      }
      Object.assign(r, { weight: w, reps: n });
      save('records');
      editingId = null;
      selectExercise();
      render();
    }),
    button('취소', 'link', () => {
      editingId = null;
      render();
    }),
  );
  return li;
}

// scope: 같은 기록이 오늘 목록과 기록 탭에 함께 있으므로 수정 중인 위치를 구분한다.
function recordItem(r, scope) {
  const key = `${scope}:${r.id}`;
  if (editingId === key) return editItem(r);
  const li = el('li');
  li.append(
    el('span', describe(r), 'grow'),
    button('수정', 'link', () => {
      editingId = key;
      render();
    }),
    button('삭제', 'link', () => {
      if (!confirm(`${describe(r)} 기록을 삭제할까요?`)) return;
      data.records = data.records.filter((x) => x.id !== r.id);
      save('records');
      selectExercise();
      render();
    }),
  );
  return li;
}

function render() {
  const today = dayOf();
  const todays = data.records.filter((r) => r.day === today);
  $('todayList').replaceChildren(
    ...(todays.length ? todays.map((r) => recordItem(r, 'today')) : [el('li', '아직 기록이 없습니다.', 'muted')]),
  );

  renderCalendar();
  renderDay();
}

const dateOf = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const dayLabel = (day) => dateOf(day).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });

function showDay(day) {
  selectedDay = day;
  const date = dateOf(day);
  shownMonth = new Date(date.getFullYear(), date.getMonth(), 1);
}

// 운동한 날짜를 색으로 표시한다. 날짜를 누르면 아래에 그날 합계가 나온다.
function renderCalendar() {
  const year = shownMonth.getFullYear();
  const month = shownMonth.getMonth();
  const worked = new Set(data.records.map((r) => r.day));
  const today = dayOf();
  $('monthTitle').textContent = `${year}년 ${month + 1}월`;
  $('calendar').replaceChildren(
    ...[...'일월화수목금토'].map((name) => el('span', name, 'weekday')),
    ...monthCells(year, month).map((day) => {
      if (!day) return el('span');
      const classes = [worked.has(day) && 'worked', day === today && 'today', day === selectedDay && 'selected'];
      const cell = button(String(Number(day.slice(-2))), classes.filter(Boolean).join(' '), () => {
        selectedDay = day;
        editingId = null;
        render();
      });
      cell.setAttribute('aria-label', `${dayLabel(day)}${worked.has(day) ? ', 운동함' : ''}`);
      cell.setAttribute('aria-pressed', String(day === selectedDay));
      return cell;
    }),
  );
}

function renderDay() {
  const sets = data.records.filter((r) => r.day === selectedDay);
  const title = el('h2', dayLabel(selectedDay));
  if (!sets.length) {
    $('dayDetail').replaceChildren(title, el('p', '이 날은 운동 기록이 없습니다.', 'muted'));
    return;
  }
  const sum = summarize(sets, (id) => findExercise(id)?.kind === 'hold', (id) => findExercise(id)?.assist);
  const extra = [
    sum.seconds && `버티기 ${sum.seconds}초`,
    sum.volume && `중량 볼륨 ${sum.volume.toLocaleString()}kg`,
  ].filter(Boolean);

  const totals = el('ul');
  totals.append(
    ...sum.byExercise.map((item) => {
      const ex = findExercise(item.exerciseId);
      const li = el('li');
      li.append(el('span', ex?.name ?? '삭제된 종목', 'grow'), el('span', `${item.sets}세트 · ${item.amount}${unitOf(ex)}`));
      return li;
    }),
  );
  const list = el('ul');
  list.append(...sets.map((r) => recordItem(r, 'log')));

  $('dayDetail').replaceChildren(
    title,
    el('p', `총 ${sum.reps}회 · ${sum.sets}세트`, 'total'),
    ...(extra.length ? [el('p', extra.join(' · '), 'muted')] : []),
    el('h3', '종목별 합계'),
    totals,
    el('h3', '세트별 기록'),
    list,
  );
}

function changeMonth(delta) {
  shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + delta, 1);
  renderCalendar();
}

// 종목·루틴이 바뀌면 운동 탭의 목록을 다시 만든다. selectTurn이면 오늘 차례를 선택한다.
function refreshChoices(selectTurn) {
  const exercise = $('exercise').value;
  // 측정 중에는 고른 운동을 바꾸지 않는다.
  const turnId = selectTurn && !measuring() ? todaysTurn()?.id : undefined;
  const routine = turnId ?? $('routine').value;
  $('exercise').replaceChildren(...allExercises().map((e) => option(e.id, `${typeLabel(e)} · ${e.name}`)));
  if (findExercise(exercise)) $('exercise').value = exercise;
  $('routine').replaceChildren(option('', '루틴 없이 자유 운동'), ...data.routines.map((r) => option(r.id, r.name)));
  if (data.routines.some((r) => r.id === routine)) $('routine').value = routine;
  $('routineRow').hidden = !data.routines.length;
  if (turnId) pickFromRoutine();
  selectExercise();
  render();
}

function exportData() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = el('a');
  a.href = url;
  a.download = `workout-${dayOf()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function changeWeight(delta) {
  const now = Number($('weight').value) || 0;
  $('weight').value = Math.max(0, Math.round((now + delta) * 100) / 100);
}

setCustomExercises(data.exercises);
$('restSec').value = loadRestSec();
if (!$('restSec').value) $('restSec').value = 90;
$('restSec').onchange = () => saveRestSec($('restSec').value);
$('exercise').onchange = changeExercise;
$('routine').onchange = () => {
  pickFromRoutine();
  changeExercise();
};
$('measure').onclick = toggleMeasure;
// 센서로 세지 않는 종목은 숫자를 눌러 바로 입력할 수 있다.
$('count').onfocus = () => $('count').select();
$('count').oninput = () => {
  stopHold();
  count = Math.max(0, Math.floor(Number($('count').value)) || 0);
};
$('count').onblur = () => showCount(count);
$('plus').onclick = () => { stopHold(); showCount(count + 1); };
$('minus').onclick = () => { stopHold(); showCount(count - 1); };
$('weightUp').onclick = () => changeWeight(2.5);
$('weightDown').onclick = () => changeWeight(-2.5);
$('save').onclick = saveSet;
$('sim').onclick = toggleSim;
$('hold').onclick = toggleHold;
$('export').onclick = exportData;
$('deviceConnect').onclick = toggleDevice;
if (!navigator.bluetooth) {
  $('deviceConnect').disabled = true;
  showDeviceStatus('이 브라우저에서는 기기 연결을 쓸 수 없습니다');
}
$('prevMonth').onclick = () => changeMonth(-1);
$('nextMonth').onclick = () => changeMonth(1);
for (const tab of document.querySelectorAll('nav button')) {
  tab.onclick = () => {
    for (const other of document.querySelectorAll('nav button')) other.classList.toggle('active', other === tab);
    for (const view of document.querySelectorAll('main > div')) view.hidden = view.id !== tab.dataset.view;
  };
}
initManage(refreshChoices);
refreshChoices(true);
// 설치한 앱은 며칠씩 켜져 있을 수 있어, 날짜가 바뀌면 오늘 차례를 다시 고른다.
let shownDay = dayOf();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || shownDay === dayOf()) return;
  shownDay = dayOf();
  showDay(shownDay);
  refreshChoices(true);
});
navigator.serviceWorker?.register('sw.js').catch(() => {});
