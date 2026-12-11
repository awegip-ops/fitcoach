// 분할 루틴: 사용자가 담은 날짜별 구성을 루틴으로 바꾸고, 오늘 차례를 계산한다. 화면과 무관하다.

export const MAX_DAYS = 5;
export const dayLetter = (i) => 'ABCDE'[i];

export const splitRoutines = (routines) => routines.filter((r) => r.split).sort((a, b) => a.split.order - b.split.order);

/** 저장된 분할 루틴을 편집용 초안으로 바꾼다. 없으면 3분할 빈 틀. */
export function toDraft(routines) {
  const days = splitRoutines(routines)
    .slice(0, MAX_DAYS)
    .map((r) => ({
      id: r.id,
      label: r.split.label ?? r.name.split(' · ').slice(1).join(' · '),
      items: r.items.map((i) => ({ ...i })),
    }));
  const count = days.length || 3;
  while (days.length < MAX_DAYS) days.push({ id: null, label: '', items: [] });
  return { count, days };
}

/** 초안의 앞 count일을 루틴으로 만든다. 기존 id를 유지해 차례가 이어지게 한다. */
export function toRoutines({ count, days }, stamp) {
  return days.slice(0, count).map((d, order) => {
    const label = d.label.trim();
    const head = count === 1 ? '무분할' : `${count}분할 ${dayLetter(order)}`;
    return {
      id: d.id ?? `r-${stamp}-${order}`,
      name: label ? `${head} · ${label}` : head,
      items: d.items.map((i) => ({ ...i })),
      split: { n: count, order, label },
    };
  });
}

/** id 다음 순서의 분할 루틴. 마지막 다음은 처음이다. */
export function nextInSplit(routines, id) {
  const split = splitRoutines(routines);
  const at = split.findIndex((r) => r.id === id);
  return at < 0 ? null : split[(at + 1) % split.length];
}

/**
 * 오늘 차례인 분할 루틴. 요일이 아니라 마지막으로 한 루틴의 다음 순서다.
 * 오늘 이미 시작했다면 그 루틴을 그대로 돌려준다.
 */
export function turnRoutine(routines, records, today) {
  const split = splitRoutines(routines);
  if (!split.length) return null;
  const ids = new Set(split.map((r) => r.id));
  let last = null;
  for (const r of records) {
    if (!ids.has(r.routineId)) continue;
    if (!last || r.day > last.day || (r.day === last.day && r.id > last.id)) last = r;
  }
  if (!last) return split[0];
  if (last.day === today) return split.find((r) => r.id === last.routineId);
  return nextInSplit(routines, last.routineId);
}
