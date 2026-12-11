// 화면과 무관한 계산: 다음 세트의 시작 중량, 루틴 진행 상황.

export const DEFAULT_WEIGHT = 20;

/** 다음 세트의 시작 중량. 오늘 쓴 중량이 먼저고, 없으면 지난번 같은 순서의 세트를 따른다. */
export function startingWeight(exercise, records, today) {
  if (exercise.kind !== 'machine') return 0;
  const mine = records.filter((r) => r.exerciseId === exercise.id);
  const todays = mine.filter((r) => r.day === today);
  const past = mine.filter((r) => r.day < today);
  const lastDay = past.reduce((d, r) => (r.day > d ? r.day : d), '');
  const last = past.filter((r) => r.day === lastDay);
  const ref = last[todays.length] ?? last.at(-1);
  return todays.at(-1)?.weight ?? ref?.weight ?? exercise.startWeight ?? DEFAULT_WEIGHT;
}

export function routineProgress(routine, records, today) {
  return routine.items.map((item) => {
    const done = records.filter((r) => r.day === today && r.exerciseId === item.exerciseId).length;
    return { ...item, done, complete: done >= item.sets };
  });
}

/** 현재 종목 다음의 미완료 종목. 끝까지 가면 처음부터 다시 찾고, 모두 끝났으면 null. */
export function nextExercise(progress, currentId) {
  const at = progress.findIndex((p) => p.exerciseId === currentId);
  const ordered = [...progress.slice(at + 1), ...progress.slice(0, at + 1)];
  return ordered.find((p) => !p.complete)?.exerciseId ?? null;
}
