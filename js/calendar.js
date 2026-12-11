// 기록 달력의 계산. 화면과 무관하다. month는 0(1월)~11이고 날짜는 'YYYY-MM-DD' 문자열이다.

const pad = (n) => String(n).padStart(2, '0');

/** 일요일부터 시작하는 한 달 칸. 1일 앞의 빈칸은 null이다. */
export function monthCells(year, month) {
  const blanks = new Date(year, month, 1).getDay();
  const length = new Date(year, month + 1, 0).getDate();
  return [
    ...Array(blanks).fill(null),
    ...Array.from({ length }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`),
  ];
}

/**
 * 하루 기록의 합계. 시간 종목의 값은 횟수에 더하지 않고 초로 따로 센다.
 * isHold(exerciseId)는 시간 종목인지 알려준다.
 * isAssist(exerciseId)인 보조 중량은 든 무게가 아니므로 볼륨에 넣지 않는다.
 */
export function summarize(records, isHold, isAssist = () => false) {
  const total = { sets: 0, reps: 0, seconds: 0, volume: 0 };
  const byExercise = new Map();
  for (const r of records) {
    const hold = isHold(r.exerciseId);
    let item = byExercise.get(r.exerciseId);
    if (!item) byExercise.set(r.exerciseId, (item = { exerciseId: r.exerciseId, sets: 0, amount: 0 }));
    item.sets += 1;
    item.amount += r.reps;
    total.sets += 1;
    if (hold) total.seconds += r.reps;
    else total.reps += r.reps;
    if (!isAssist(r.exerciseId)) total.volume += r.weight * r.reps;
  }
  return { ...total, byExercise: [...byExercise.values()] };
}
