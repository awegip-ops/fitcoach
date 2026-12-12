// 기기가 오기 전까지 쓰는 모의 센서 데이터. 실제 센서 데이터를 대신하는 것은 아니다.
// down: 직선운동을 아래로 먼저 움직인다.
export function simulate(mode, { reps = 10, period = 3, pause = 0.5, noise = 0.02, restSec = 10, hz = 50, seed = 1, down = mode === 'down', sweep = mode === 'lever' ? 40 : 80, stroke = 0.5, gravity = 1 } = {}) {
  let s = seed;
  const rand = () => { s = (s * 16807) % 2147483647; return (s / 2147483647) * 2 - 1; };
  const samples = [];
  const lead = 1.5;
  const half = period / 2;
  const cycle = period + pause * 2;
  const end = lead + reps * cycle + restSec;

  for (let i = 0; i <= end * hz; i++) {
    const t = i / hz;
    const m = t - lead;
    let pos = 0, vel = 0, acc = 0; // 0~1 로 정규화한 움직임
    if (m >= 0 && m < reps * cycle) {
      const c = m % cycle;
      const phase = (x, sign, from) => {
        const k = Math.PI / half;
        pos = from + (sign * (1 - Math.cos(k * x))) / 2;
        vel = (sign * k * Math.sin(k * x)) / 2;
        acc = (sign * k * k * Math.cos(k * x)) / 2;
      };
      if (c < half) phase(c, 1, 0);
      else if (c < half + pause) pos = 1;
      else if (c < period + pause) phase(c - half - pause, -1, 1);
    }

    let a, g;
    if (mode === 'tilt' || mode === 'lever') {
      const th = (pos * sweep * Math.PI) / 180;    // 허벅지나 지렛대 팔의 회전
      a = [0, Math.cos(th), Math.sin(th)];
      g = [-vel * sweep, 0, 0];
    } else {
      a = [0, (1 + ((down ? -acc : acc) * stroke) / 9.81) * gravity, 0]; // stroke(m) 왕복, gravity는 센서가 읽는 중력 배율
      g = [0, 0, 0];
    }
    samples.push({ t, a: a.map((v) => v + rand() * noise), g: g.map((v) => v + rand() * noise * 50) });
  }
  return samples;
}
