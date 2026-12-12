// 횟수/세트 카운터. 화면과 무관한 순수 로직이라 나중에 기기 펌웨어(C++)로 그대로 옮길 수 있다.
// 입력: { t: 초, a: [x,y,z] 단위 g, g: [x,y,z] 단위 deg/s }
// tilt   : 시작 자세 대비 기기가 기운 각도로 센다. 주머니 속 방향과 무관.
// linear : 중력 방향의 속도(올라감 → 내려감)로 센다.
// either : linear와 같지만 처음 움직인 방향으로 갔다가 돌아오면 1회. 중량판 방향이 기구·동작마다 다를 때 쓴다.
//          올라타는 움직임을 빼려고, 세트를 시작하기 전에 3초 멈추면 'primed'(준비 완료)를 알리고
//          그때까지 센 1회는 버린다. 준비 완료 뒤에는 버리지 않는다.
// down   : linear의 반대로, 내려갔다 올라오면 1회. 올라가는 움직임으로는 시작하지 않는다.
// lever  : 회전하는 지렛대 팔용. 각도가 왕복한 폭을 보고 센다. 기구마다 회전각이 달라도 된다.
//          움직인 폭의 60% 이상 되돌아오면 1회이고, 세트의 보통 폭의 60%에 못 미치는 동작은 뺀다.

const norm = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => { const n = norm(v) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

export const DEFAULTS = {
  calibSec: 1.0,     // 시작 자세로 멈춰 있는 시간
  setEndSec: 8,      // 이 시간 동안 새 횟수가 없으면 세트 종료
  minRepSec: 0.8,    // 이보다 빠른 동작은 흔들림으로 간주
  maxRepSec: 12,
  primeSec: 3,       // either: 이만큼 멈추면 준비 완료
  tiltHigh: 50,      // deg
  tiltLow: 20,
  leverMin: 10,      // deg, 이보다 작은 움직임은 흔들림으로 본다
  leverRatio: 0.6,
  velThreshold: 0.06, // m/s (느리거나 짧은 기구 동작도 잡도록 낮췄다)
  quietAcc: 0.05,    // m/s^2, 이보다 작은 가속도가 이어지면 정지로 본다
  leakSec: 8,        // 속도 누적 오차를 지우는 시간 상수
};

export class RepCounter {
  constructor(mode, options = {}) {
    if (!['tilt', 'linear', 'down', 'either', 'lever'].includes(mode)) throw new Error(`unknown mode: ${mode}`);
    this.mode = mode;
    this.cfg = { ...DEFAULTS, ...options };
    this.reset();
  }

  reset() {
    this.reps = 0;
    this.calib = [];
    this.up = null;      // 추정한 "위쪽" 방향
    this.base = null;    // 시작 자세
    this.lastT = null;
    this.acc = 0;        // 필터를 거친 상하 가속도 m/s^2
    this.vel = 0;
    this.absAcc = 0;     // 가속도 크기의 최근 평균
    this.g0 = 1;         // 멈춰 있을 때 센서가 읽는 중력 크기 (g)
    this.quietLimit = this.cfg.quietAcc; // 이보다 작은 가속도가 이어지면 정지로 본다
    this.velLimit = this.cfg.velThreshold; // 이 속도를 넘으면 움직임으로 본다
    this.dir = { either: 0, lever: 0, down: -1 }[this.mode] ?? 1; // 1회를 시작하는 방향 (1 위, -1 아래, 0 아직 모름)
    this.quietSince = null;
    this.primed = false; // either: 준비 완료를 알렸는지
    this.moved = true;   // either: 준비를 알릴 만한 움직임이 있었는지 (처음에는 바로 알린다)
    this.phase = 'idle';
    this.phaseStart = 0;
    this.lastRepT = null;
    // lever
    this.axis = null;    // 처음 돌기 시작한 회전축. 각도의 +, - 를 정한다.
    this.anchor = 0;     // 첫 횟수 전의 출발 각도
    this.low = 0;
    this.peak = 0;
    this.swings = [];    // 이번 세트에서 왕복한 폭들
  }

  /** 샘플 하나를 넣고 발생한 이벤트 배열을 돌려준다. */
  push({ t, a, g }) {
    const events = [];

    if (!this.base) {
      if (this.calib.length && norm(g) > 30) this.calib = []; // 움직이면 보정 다시
      this.calib.push({ t, a });
      if (t - this.calib[0].t >= this.cfg.calibSec) {
        const sum = this.calib.reduce((s, c) => [s[0] + c.a[0], s[1] + c.a[1], s[2] + c.a[2]], [0, 0, 0]);
        this.base = unit(sum);
        this.up = this.base;
        this.lastT = t;
        this.#measureRest();
        events.push({ type: 'ready' });
      }
      return events;
    }

    const dt = Math.min(Math.max(t - this.lastT, 0), 0.1);
    this.lastT = t;
    this.#updateUp(a, g, dt);

    if (this.mode === 'tilt') this.#tilt(t, events);
    else if (this.mode === 'lever') this.#lever(t, g, events);
    else this.#linear(t, a, g, dt, events);

    if (this.mode === 'either') this.#prime(t, events);

    // 앉아 쉬는 것처럼 한 동작이 너무 오래 이어져도 세트는 끝난 것으로 본다.
    const stalled = this.phase !== 'idle' && t - this.phaseStart > this.cfg.maxRepSec;
    if (this.reps > 0 && (this.phase === 'idle' || stalled) && t - this.lastRepT >= this.cfg.setEndSec) {
      events.push({ type: 'setEnd', reps: this.reps });
      this.reps = 0;
      if (this.mode === 'either') {
        this.primed = false;
        this.moved = false; // 다시 올라타는 움직임이 있기 전에는 알리지 않는다
      }
      if (this.mode === 'lever') {
        this.swings = [];
        this.dir = 0;
        this.phase = 'idle';
      }
    }
    return events;
  }

  // 멈춰 있는 동안의 값으로 이 기기의 기준을 잡는다. 센서마다 가만히 있어도 1g에서 조금 벗어나고 잡음 크기가 달라서,
  // 중력 크기를 기준으로 삼고, 잡음이 작으면 정지 판정을 더 민감하게 한다 (느리고 작은 동작도 잡으려고).
  #measureRest() {
    const n = this.calib.length;
    const mean = this.calib.reduce((s, c) => [s[0] + c.a[0], s[1] + c.a[1], s[2] + c.a[2]], [0, 0, 0]).map((v) => v / n);
    this.g0 = norm(mean);
    let acc = 0;
    let sum = 0;
    for (let i = 1; i < n; i++) {
      const dt = Math.min(Math.max(this.calib[i].t - this.calib[i - 1].t, 0), 0.1);
      acc += ((dot(this.calib[i].a, this.base) - this.g0) * 9.81 - acc) * Math.min(dt / 0.08, 1);
      sum += Math.abs(acc);
    }
    const noise = n > 1 ? sum / (n - 1) : 0;
    this.quietLimit = Math.min(Math.max(this.cfg.quietAcc, 7 * noise), 0.25);
    this.velLimit = Math.min(Math.max(this.cfg.velThreshold, 5 * noise), 0.2);
  }

  #prime(t, events) {
    if (this.primed) return;
    if (this.reps >= 2) {
      this.primed = true; // 기다리지 않고 바로 시작한 경우. 센 횟수를 지킨다.
      return;
    }
    if (!this.moved || this.quietSince === null || t - this.quietSince < this.cfg.primeSec) return;
    this.reps = 0; // 여기까지의 1회는 올라타서 자세를 잡은 움직임이다
    this.dir = 0;
    this.phase = 'idle';
    this.primed = true;
    events.push({ type: 'primed' });
  }

  // 자이로로 방향을 따라가고, 가속도가 1g에 가까울 때만 조금씩 보정한다.
  #updateUp(a, g, dt) {
    const w = g.map((d) => (d * Math.PI) / 180);
    const d = cross(w, this.up);
    let up = unit([this.up[0] - d[0] * dt, this.up[1] - d[1] * dt, this.up[2] - d[2] * dt]);
    if (Math.abs(norm(a) - 1) < 0.15) {
      const m = unit(a);
      const k = Math.min(dt * 0.5, 1);
      up = unit([up[0] + (m[0] - up[0]) * k, up[1] + (m[1] - up[1]) * k, up[2] + (m[2] - up[2]) * k]);
    }
    this.up = up;
  }

  #tilt(t, events) {
    const angle = (Math.acos(Math.max(-1, Math.min(1, dot(this.up, this.base)))) * 180) / Math.PI;
    if (this.phase === 'idle' && angle > this.cfg.tiltHigh) {
      this.phase = 'moved';
      this.phaseStart = this.leftBaseT ?? t;
    } else if (this.phase === 'moved' && angle < this.cfg.tiltLow) {
      this.#finishRep(t, events);
    }
    if (this.phase === 'idle') {
      if (angle < this.cfg.tiltLow) this.leftBaseT = null;
      else this.leftBaseT ??= t;
    }
  }

  #lever(t, g, events) {
    const min = this.cfg.leverMin;
    const rot = cross(this.base, this.up);
    const angle = (Math.acos(Math.max(-1, Math.min(1, dot(this.up, this.base)))) * 180) / Math.PI;
    if (!this.axis && angle >= min / 2) this.axis = unit(rot);
    const x = this.axis && dot(rot, this.axis) < 0 ? -angle : angle;

    // 첫 횟수 전에 멈춰 있으면 그 위치가 새 출발점이다. 팔을 올려 두거나 자세를 잡는 움직임이 빠진다.
    if (norm(g) < 5) this.quietSince ??= t;
    else this.quietSince = null;
    const quiet = this.quietSince === null ? 0 : t - this.quietSince;
    if (!this.swings.length && (quiet > 3 || (this.phase === 'idle' && quiet > 0.5))) {
      this.phase = 'idle';
      this.dir = 0;
      this.anchor = x;
      this.leftBaseT = null;
    }

    if (this.phase === 'idle') {
      const dir = this.dir || Math.sign(x - this.anchor) || 1;
      const v = x * dir;
      const low = Math.min(this.dir ? this.low : this.anchor * dir, v);
      if (this.dir) this.low = low;
      if (v - low < 3) this.leftBaseT = null;
      else this.leftBaseT ??= t;
      if (v - low >= min) {
        this.phase = 'moved';
        this.phaseStart = this.leftBaseT ?? t;
        this.dir = dir;
        this.low = low;
        this.peak = v;
      }
      return;
    }

    const v = x * this.dir;
    this.peak = Math.max(this.peak, v);
    const swing = this.peak - this.low;
    const returned = this.peak - v >= Math.max(min, this.cfg.leverRatio * swing);
    if (!returned && t - this.phaseStart <= this.cfg.maxRepSec) return;
    if (returned) this.#addSwing(swing, t, events);
    this.phase = 'idle';
    this.low = v;
    this.leftBaseT = null;
  }

  // 세트에서 보통 움직인 폭(중앙값)에 크게 못 미치는 것은 횟수에서 뺀다.
  #addSwing(swing, t, events) {
    const duration = t - this.phaseStart;
    if (duration < this.cfg.minRepSec || duration > this.cfg.maxRepSec) return;
    this.swings.push(swing);
    const sorted = [...this.swings].sort((p, q) => p - q);
    const n = sorted.length;
    const need = (this.cfg.leverRatio * (sorted[(n - 1) >> 1] + sorted[n >> 1])) / 2;
    const reps = this.swings.filter((s) => s >= need).length;
    if (swing >= need) this.lastRepT = t;
    if (reps > this.reps) events.push({ type: 'rep', reps, duration });
    this.reps = reps;
  }

  #linear(t, a, g, dt, events) {
    const raw = (dot(a, this.up) - this.g0) * 9.81;
    this.acc += (raw - this.acc) * Math.min(dt / 0.08, 1);
    this.vel = (this.vel + this.acc * dt) * (1 - dt / this.cfg.leakSec); // 누적 오차를 서서히 제거

    // 정지 상태가 이어지면 속도를 0으로 되돌린다. 센서 잡음에 흔들리지 않게 가속도 크기는 0.25초 평균으로 본다.
    this.absAcc += (Math.abs(this.acc) - this.absAcc) * Math.min(dt / 0.25, 1);
    if (this.absAcc < this.quietLimit && norm(g) < 10) {
      this.quietSince ??= t;
      if (t - this.quietSince > 0.5) this.vel = 0;
      if (t - this.quietSince > 3) this.phase = 'idle'; // 남은 오차로 시작된 가짜 동작 취소
    } else {
      this.quietSince = null;
      this.moved = true;
    }

    const th = this.velLimit;
    // 첫 횟수가 세어지기 전까지는 방향을 정해 두지 않는다. 한 번 세면 세트가 끝날 때까지 유지한다.
    if (this.mode === 'either' && this.phase === 'idle' && this.reps === 0) {
      this.dir = Math.abs(this.vel) > th ? Math.sign(this.vel) : 0;
    }
    const v = this.vel * this.dir; // 시작 방향이 +가 되게 맞춘 속도
    if (this.phase === 'idle' && v > th) {
      this.phase = 'rising';
      this.phaseStart = t;
    } else if (this.phase === 'rising' && v < -th) {
      this.phase = 'falling';
    } else if (this.phase === 'falling' && v > -th / 4) {
      this.#finishRep(t, events);
    } else if (this.phase !== 'idle' && t - this.phaseStart > this.cfg.maxRepSec) {
      this.phase = 'idle';
    }
  }

  #finishRep(t, events) {
    const duration = t - this.phaseStart;
    this.phase = 'idle';
    this.leftBaseT = null;
    if (duration < this.cfg.minRepSec || duration > this.cfg.maxRepSec) return;
    this.reps += 1;
    this.lastRepT = t;
    events.push({ type: 'rep', reps: this.reps, duration });
  }
}
