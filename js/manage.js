// 루틴 탭: 분할 루틴 담기, 따로 쓰는 루틴, 내 종목 추가.
import { allExercises, findExercise, makeCustomExercise, setCustomExercises, typeLabel, MUSCLES } from './exercises.js';
import { data, save } from './store.js';
import { $, el, button, option } from './dom.js';
import { dayLetter, splitRoutines, toDraft, toRoutines } from './split.js';

let draft = { id: null, items: [] };
let split = toDraft(data.routines);
let activeDay = 0;
let onChange = () => {};

const nameOf = (id) => findExercise(id)?.name ?? '삭제된 종목';
const summary = (routine) => routine.items.map((i) => `${nameOf(i.exerciseId)} ${i.sets}`).join(' · ');

// selectTurn: 운동 탭에서 오늘 차례인 분할 루틴을 바로 선택한다.
function changed(selectTurn) {
  render();
  onChange(selectTurn);
}

// 담은 종목 목록. 순서 바꾸기와 빼기를 한다.
function renderItems(list, items, edited) {
  list.replaceChildren(
    ...items.map((item, i) => {
      const li = el('li');
      const up = button('↑', 'link', () => {
        [items[i - 1], items[i]] = [items[i], items[i - 1]];
        edited();
      });
      up.disabled = i === 0;
      up.setAttribute('aria-label', '위로');
      const remove = button('빼기', 'link', () => {
        items.splice(i, 1);
        edited();
      });
      li.append(el('span', `${i + 1}. ${nameOf(item.exerciseId)} · ${item.sets}세트`, 'grow'), up, remove);
      return li;
    }),
  );
}

// 같은 종목을 다시 담으면 세트 수만 바꾼다.
function addItem(items, select, setsInput, status) {
  const exerciseId = select.value;
  const sets = Number(setsInput.value);
  if (!Number.isInteger(sets) || sets < 1 || sets > 20) {
    status.textContent = '세트는 1~20 사이의 숫자로 입력하세요.';
    return false;
  }
  const same = items.find((i) => i.exerciseId === exerciseId);
  if (same) same.sets = sets;
  else items.push({ exerciseId, sets });
  status.textContent = '';
  return true;
}

function renderSplitTabs() {
  $('splitTabs').replaceChildren(
    ...split.days.slice(0, split.count).map((d, i) => {
      const label = d.label.trim();
      const chip = button(
        `${dayLetter(i)}${label ? ` · ${label}` : ''} (${d.items.length})`,
        `chip${i === activeDay ? ' now' : ''}`,
        () => {
          activeDay = i;
          renderSplit();
        },
      );
      chip.setAttribute('aria-pressed', String(i === activeDay));
      return chip;
    }),
  );
}

function renderSplit() {
  activeDay = Math.min(activeDay, split.count - 1);
  const day = split.days[activeDay];
  $('splitCount').value = split.count;
  renderSplitTabs();
  $('splitLabel').value = day.label;
  renderItems($('splitItems'), day.items, splitEdited);
  if (!day.items.length) $('splitItems').append(el('li', `${dayLetter(activeDay)}에 담은 종목이 없습니다.`, 'muted'));
}

const unsaved = () => {
  $('splitStatus').textContent = '저장을 눌러야 운동 탭에 반영됩니다.';
};

function splitEdited() {
  renderSplit();
  unsaved();
}

function saveSplit() {
  const empty = split.days.slice(0, split.count).findIndex((d) => !d.items.length);
  if (empty >= 0) {
    activeDay = empty;
    renderSplit();
    $('splitStatus').textContent = `${dayLetter(empty)}에 종목을 하나 이상 담아 주세요.`;
    return;
  }
  const routines = toRoutines(split, Date.now());
  const keep = new Set(routines.map((r) => r.id));
  const dropped = splitRoutines(data.routines).filter((r) => !keep.has(r.id));
  if (dropped.length && !confirm(`${dropped.map((r) => `'${r.name}'`).join(', ')} 루틴은 삭제됩니다. 운동 기록은 남습니다. 계속할까요?`)) return;
  data.routines = [...routines, ...data.routines.filter((r) => !r.split)];
  save('routines');
  split = toDraft(data.routines);
  renderSplit();
  $('splitStatus').textContent = '저장했습니다. 운동 탭에 오늘 차례가 선택되어 있습니다.';
  changed(true);
}

function resetDraft() {
  draft = { id: null, items: [] };
  $('routineName').value = '';
  $('routineStatus').textContent = '';
}

function renderDraft() {
  $('editorTitle').textContent = draft.id ? '루틴 고치기' : '새 루틴 (분할과 별도)';
  renderItems($('draftItems'), draft.items, renderDraft);
}

function saveRoutine() {
  const name = $('routineName').value.trim();
  if (!name || !draft.items.length) {
    $('routineStatus').textContent = '루틴 이름을 쓰고 종목을 하나 이상 추가하세요.';
    return;
  }
  const routine = { id: draft.id ?? `r-${Date.now()}`, name, items: draft.items };
  const at = data.routines.findIndex((r) => r.id === routine.id);
  if (at < 0) data.routines.push(routine);
  else data.routines[at] = routine;
  save('routines');
  resetDraft();
  $('routineStatus').textContent = `'${name}' 루틴을 저장했습니다. 운동 탭에서 선택하세요.`;
  changed();
}

// 분할 루틴은 위의 분할 편집기에서, 나머지는 아래 편집기에서 고친다.
function editRoutine(routine) {
  if (routine.split) {
    const at = split.days.findIndex((d) => d.id === routine.id);
    if (at >= 0) {
      split.count = Math.max(split.count, at + 1);
      activeDay = at;
    }
    renderSplit();
    $('splitCard').scrollIntoView();
    return;
  }
  draft = { id: routine.id, items: routine.items.map((i) => ({ ...i })) };
  $('routineName').value = routine.name;
  $('routineStatus').textContent = '';
  renderDraft();
  $('routineName').focus();
}

function routineItem(routine) {
  const li = el('li');
  const text = el('span', undefined, 'grow');
  text.append(el('strong', routine.name), el('span', summary(routine), 'muted block'));
  li.append(
    text,
    button('고치기', 'link', () => editRoutine(routine)),
    button('삭제', 'link', () => {
      if (!confirm(`'${routine.name}' 루틴을 삭제할까요? 운동 기록은 남습니다.`)) return;
      data.routines = data.routines.filter((r) => r.id !== routine.id);
      save('routines');
      if (draft.id === routine.id) resetDraft();
      if (routine.split) {
        split = toDraft(data.routines);
        renderSplit();
        $('splitStatus').textContent = '';
      }
      changed();
    }),
  );
  return li;
}

function addExercise() {
  const name = $('newName').value.trim();
  if (!name) {
    $('exerciseStatus').textContent = '종목 이름을 입력하세요.';
    return;
  }
  if (allExercises().some((e) => e.name === name)) {
    $('exerciseStatus').textContent = '같은 이름의 종목이 이미 있습니다.';
    return;
  }
  data.exercises.push(makeCustomExercise(`c-${Date.now()}`, name, $('newMuscle').value, $('newKind').value));
  setCustomExercises(data.exercises);
  save('exercises');
  $('newName').value = '';
  $('exerciseStatus').textContent = `'${name}' 종목을 추가했습니다.`;
  changed();
}

function customItem(exercise) {
  const li = el('li');
  li.append(
    el('span', `${exercise.name} · ${exercise.muscle} · ${typeLabel(exercise)}`, 'grow'),
    button('삭제', 'link', () => {
      if (data.records.some((r) => r.exerciseId === exercise.id)) {
        $('exerciseStatus').textContent = '기록이 있는 종목은 삭제할 수 없습니다.';
        return;
      }
      if (!confirm(`'${exercise.name}' 종목을 삭제할까요?`)) return;
      const without = (items) => items.filter((i) => i.exerciseId !== exercise.id);
      data.exercises = data.exercises.filter((e) => e.id !== exercise.id);
      setCustomExercises(data.exercises);
      for (const routine of data.routines) routine.items = without(routine.items);
      data.routines = data.routines.filter((r) => r.items.length);
      draft.items = without(draft.items);
      for (const day of split.days) day.items = without(day.items);
      save('exercises');
      save('routines');
      renderSplit();
      $('exerciseStatus').textContent = '';
      changed();
    }),
  );
  return li;
}

// 종목 선택 목록은 부위 순서로 보여준다.
function fillExerciseSelect(select) {
  const selected = select.value;
  const sorted = allExercises().sort((a, b) => MUSCLES.indexOf(a.muscle) - MUSCLES.indexOf(b.muscle));
  select.replaceChildren(...sorted.map((e) => option(e.id, `${e.muscle} · ${e.name}`)));
  if (findExercise(selected)) select.value = selected;
}

function render() {
  fillExerciseSelect($('splitExercise'));
  fillExerciseSelect($('draftExercise'));
  $('routineList').replaceChildren(
    ...(data.routines.length ? data.routines.map(routineItem) : [el('li', '아직 루틴이 없습니다.', 'muted')]),
  );
  $('customList').replaceChildren(...data.exercises.map(customItem));
  renderDraft();
}

export function initManage(listener) {
  onChange = listener;
  $('newMuscle').replaceChildren(...MUSCLES.map((m) => option(m, m)));
  $('splitCount').onchange = () => {
    split.count = Number($('splitCount').value);
    splitEdited();
  };
  // 한글 입력이 끊기지 않도록 입력 중에는 탭 이름만 다시 그린다.
  $('splitLabel').oninput = () => {
    split.days[activeDay].label = $('splitLabel').value;
    renderSplitTabs();
    unsaved();
  };
  $('splitAdd').onclick = () => {
    if (addItem(split.days[activeDay].items, $('splitExercise'), $('splitSets'), $('splitStatus'))) splitEdited();
  };
  $('splitSave').onclick = saveSplit;
  $('draftAdd').onclick = () => {
    if (addItem(draft.items, $('draftExercise'), $('draftSets'), $('routineStatus'))) renderDraft();
  };
  $('routineSave').onclick = saveRoutine;
  $('routineCancel').onclick = () => {
    resetDraft();
    renderDraft();
  };
  $('exerciseAdd').onclick = addExercise;
  render();
  renderSplit();
}
