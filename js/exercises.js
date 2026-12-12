// 종목 목록
// kind: machine(중량 사용) | body(맨몸) | hold(버티기)
// sensor: tilt(기울기 각도) | linear(상하 직선운동) | down(내려갔다 올라오는 직선운동) | either(직선운동, 먼저 움직인 방향 기준) | lever(회전하는 팔의 각도) | null(수동 기록)
// support: good(자동 측정 적합) | test(실측 검증 필요) | manual(수동 기록)
const DUMBBELL = '중량은 덤벨 한 개 기준으로 기록';

// 수동으로 기록하는 중량 종목. startWeight는 첫 기록 때 미리 채우는 값이다.
function weighted(id, name, muscle, repMin, repMax, startWeight, place = '수동 기록 (자동 측정 미지원)') {
  return { id, name, muscle, kind: 'machine', sensor: null, support: 'manual', repMin, repMax, startWeight, place };
}

// 보조 중량 종목(assist): 중량이 클수록 몸을 많이 받쳐 줘서 쉬워진다.
// 중량판은 몸과 반대로 움직인다. 풀업은 중량판이 내려갔다 올라오면 1회(down),
// 딥스는 처음 움직인 방향 기준(either)으로 센다.
function assisted(id, name, muscle, startWeight, sensor, tip) {
  return {
    id, name, muscle, kind: 'machine', sensor, support: 'test', repMin: 5, repMax: 12, startWeight, assist: true,
    place: `선택핀으로 함께 움직이는 중량판 묶음에 고정 (${tip})`,
  };
}

export const EXERCISES = [
  { id: 'latpulldown', name: '랫풀다운', muscle: '등', kind: 'machine', sensor: 'linear', support: 'test', repMin: 8, repMax: 12,
    place: '선택핀으로 함께 움직이는 중량판 묶음에 고정' },
  { id: 'legextension', name: '레그 익스텐션', muscle: '하체', kind: 'machine', sensor: 'linear', support: 'test', repMin: 10, repMax: 15,
    place: '선택핀으로 함께 움직이는 중량판 묶음에 고정' },
  { id: 'chestpress', name: '체스트 프레스', muscle: '가슴', kind: 'machine', sensor: 'linear', support: 'test', repMin: 8, repMax: 12,
    place: '선택핀으로 함께 움직이는 중량판 묶음에 고정' },
  { id: 'platechestpress', name: '원판 체스트 프레스', muscle: '가슴', kind: 'machine', sensor: 'lever', support: 'test', repMin: 8, repMax: 12,
    place: '원판과 함께 회전하는 팔에 자석 고정 · 중량은 양쪽 원판 합계로 기록' },
  { id: 'squat', name: '맨몸 스쿼트', muscle: '하체', kind: 'body', sensor: 'tilt', support: 'good', repMin: 12, repMax: 20,
    place: '바지 앞주머니 (흔들리지 않게 딱 맞는 주머니)' },
  { id: 'lunge', name: '런지', muscle: '하체', kind: 'body', sensor: 'tilt', support: 'test', repMin: 10, repMax: 15,
    place: '앞으로 내딛는 쪽 앞주머니 (한쪽씩 측정)' },
  { id: 'pushup', name: '푸시업', muscle: '가슴', kind: 'body', sensor: null, support: 'manual', repMin: 8, repMax: 20,
    place: '주머니 속 허벅지는 각도 변화가 거의 없어 수동 기록' },
  { id: 'situp', name: '윗몸일으키기', muscle: '복근', kind: 'body', sensor: null, support: 'manual', repMin: 10, repMax: 20,
    place: '주머니 속 허벅지는 거의 움직이지 않아 수동 기록' },
  { id: 'pullup', name: '풀업', muscle: '등', kind: 'body', sensor: 'linear', support: 'test', repMin: 5, repMax: 12,
    place: '앞주머니 (몸이 흔들리면 오차가 커질 수 있음)' },
  { id: 'plank', name: '플랭크', muscle: '복근', kind: 'hold', sensor: null, support: 'manual', repMin: 30, repMax: 60,
    place: '시간으로 기록' },
  weighted('benchpress', '벤치프레스', '가슴', 8, 12, 20, '중량은 바 무게를 포함해 기록'),
  withMeasure(weighted('seatedrow', '시티드 로우', '등', 8, 12, 25)),
  weighted('shoulderpress', '덤벨 숄더프레스', '어깨', 8, 12, 6, DUMBBELL),
  weighted('lateralraise', '사이드 레터럴 레이즈', '어깨', 12, 15, 4, DUMBBELL),
  weighted('dumbbellcurl', '덤벨 컬', '팔', 10, 15, 6, DUMBBELL),
  weighted('pushdown', '트라이셉스 푸시다운', '팔', 10, 15, 15),
  weighted('legpress', '레그 프레스', '하체', 10, 15, 40),
  weighted('legcurl', '레그 컬', '하체', 10, 15, 20),
  weighted('romaniandeadlift', '루마니안 데드리프트', '하체', 8, 12, 20, '중량은 바 무게를 포함해 기록'),
  assisted('assistpullup', '어시스트 풀업', '등', 30, 'down', '몸이 올라갈 때 중량판이 내려가는 기구 기준'),
  assisted('assistdip', '어시스트 딥스', '가슴', 30, 'either', '시작 자세에서 3초 멈추면 준비 소리, 그 뒤 시작'),
];

export const MUSCLES = ['가슴', '등', '어깨', '팔', '하체', '복근'];

let custom = [];

export function setCustomExercises(list) {
  custom = list.map(withMeasure);
}

/**
 * 직접 추가한 중량 종목(보조 제외)과 시티드 로우는 기구의 중량판에 자석으로 붙여 위아래 직선운동으로 잰다.
 * 이전에 추가한 종목도 불러올 때 같은 방식으로 맞춘다. 맨몸·시간·보조 종목은 수동 기록이다.
 */
export function withMeasure(exercise) {
  return exercise.kind === 'machine' && !exercise.assist
    ? { ...exercise, sensor: 'linear', support: 'test', place: '중량판에 자석 고정' }
    : exercise;
}

/** 사용자가 직접 추가한 종목. */
export function makeCustomExercise(id, name, muscle, type) {
  const assist = type === 'assist';
  const kind = assist ? 'machine' : type;
  const [repMin, repMax] = kind === 'hold' ? [30, 60] : [8, 12];
  return withMeasure({
    id, name, muscle, kind, sensor: null, support: 'manual', repMin, repMax, place: '직접 추가한 종목',
    ...(assist && { assist }),
  });
}

export const allExercises = () => [...EXERCISES, ...custom];
export const findExercise = (id) => allExercises().find((e) => e.id === id);
export const kindLabel = (kind) => ({ machine: '중량', body: '맨몸', hold: '시간' })[kind];
export const typeLabel = (exercise) => (exercise.assist ? '보조' : kindLabel(exercise.kind));
// 보조 중량은 0kg(보조 없음)도 의미가 있어 항상 보여준다.
export const weightText = (exercise, weight) =>
  exercise?.assist ? `보조 ${weight}kg` : weight ? `${weight}kg` : '';
export const unitOf =(exercise) => (exercise?.kind === 'hold' ? '초' : '회');
