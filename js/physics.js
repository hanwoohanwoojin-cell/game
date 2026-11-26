// 3D world geometry, camera projection, and soccer ball physics

export const GOAL = {
  WIDTH: 7.32,
  HALF_W: 3.66,
  HEIGHT: 2.44,
  DEPTH: 2.1,
  POST_RADIUS: 0.075,
};

export const BALL_RADIUS = 0.115;
export const GRAVITY = 9.81;

export class Camera3D {
  constructor() {
    this.x = 0;
    this.y = 2.0;
    this.z = 16.5;
    this.pitch = -0.065; // radians looking slightly down
    this.yaw = 0;
    this.width = 960;
    this.height = 600;
    this.focal = 780;
  }

  configure(mode, ballStartX, ballStartZ, width, height) {
    this.width = width;
    this.height = height;
    const aspect = width / Math.max(1, height);

    if (mode === 'penalty') {
      this.x = 0;
      this.y = 1.92;
      this.z = ballStartZ + 5.6;
      this.pitch = -0.052;
      this.yaw = 0;
      this.focal = aspect < 1 ? width * 1.08 : Math.min(width * 0.84, height * 1.28);
    } else {
      // Free kick: slightly higher & further back so wall + goal + ball are comfortably framed
      this.x = ballStartX * 0.78;
      this.y = 2.22;
      this.z = ballStartZ + 7.4;
      this.pitch = -0.058;
      this.yaw = -ballStartX * 0.015;
      this.focal = aspect < 1 ? width * 1.16 : Math.min(width * 0.88, height * 1.32);
    }
  }

  project(wx, wy, wz) {
    // World to camera relative coordinates (looking toward -Z)
    const dx = wx - this.x;
    const dy = wy - this.y;
    const dz = this.z - wz; // positive forward toward goal

    // Yaw rotation around Y
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const rx = dx * cosY - dz * sinY;
    const rz1 = dx * sinY + dz * cosY;

    // Pitch rotation around X
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const ry = dy * cosP - rz1 * sinP;
    const rz = dy * sinP + rz1 * cosP;

    const depth = Math.max(0.25, rz);
    const scale = this.focal / depth;
    const sx = this.width * 0.5 + rx * scale;
    const sy = this.height * 0.53 - ry * scale;

    return { sx, sy, scale, depth, visible: rz > 0.25 };
  }
}

export const SHOT_TYPES = {
  instep: {
    id: 'instep',
    name: '인스텝 슛',
    icon: '⚡',
    desc: '강하고 직선적인 슛',
    trailColor: 'rgba(248, 250, 252, ',
    accentHex: '#f8fafc',
  },
  inside_curl: {
    id: 'inside_curl',
    name: '인사이드 감아차기',
    icon: '🌀',
    desc: '공이 좌우로 휘어지는 슛',
    trailColor: 'rgba(56, 189, 248, ',
    accentHex: '#38bdf8',
  },
  knuckle: {
    id: 'knuckle',
    name: '무회전 슛',
    icon: '🌊',
    desc: '공이 흔들리면서 불규칙하게 움직이는 슛',
    trailColor: 'rgba(167, 139, 250, ',
    accentHex: '#a78bfa',
  },
  chip: {
    id: 'chip',
    name: '칩슛',
    icon: '🎈',
    desc: '공을 높이 띄워 골키퍼를 넘기는 슛',
    trailColor: 'rgba(52, 211, 153, ',
    accentHex: '#34d399',
  },
  power_drive: {
    id: 'power_drive',
    name: '강한 직선 슛',
    icon: '🔥',
    desc: '낮거나 높은 코스로 빠르게 날아가는 슛',
    trailColor: 'rgba(251, 146, 60, ',
    accentHex: '#fb923c',
  },
};

export class Ball3D {
  constructor() {
    this.reset(0, 11.0);
  }

  reset(startX, startZ) {
    this.x = startX;
    this.y = BALL_RADIUS;
    this.z = startZ;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.ax = 0; // Magnus lateral acceleration
    this.dipAy = 0; // Extra knuckle/topspin drop
    this.spinX = 0;
    this.spinY = 0;
    this.rotX = 0;
    this.rotY = 0;
    this.shotType = 'instep';
    this.flightElapsed = 0;
    this.wobbleAmpX = 0;
    this.wobbleAmpY = 0;
    this.wobbleFreq = 0;
    this.wobblePhase = 0;
    this.active = false;
    this.heldByKeeper = false;
    this.inNet = false;
    this.crossedGoalPlane = false;
    this.checkedWall = false;
    this.checkedKeeper = false;
    this.trail = [];
    this.speedKmh = 0;
  }
}

/**
 * Computes launch parameters from drag aim + player stats + chosen shotType.
 * Each shotType produces genuinely distinct speed, arc height, lateral bend, spin, and wobble.
 */
export function computeShotPlan({
  mode,
  player,
  shotType = 'instep',
  ballStartX,
  ballStartZ,
  aimX,
  aimY,
  powerRatio,
  applyAccuracySpread = false,
}) {
  const clampedPower = Math.max(0.22, Math.min(1.0, powerRatio));
  const typeInfo = SHOT_TYPES[shotType] || SHOT_TYPES.instep;

  // Player stats: accuracy (85..99), power (84..99), curve (80..99)
  const powerStatFactor = 0.82 + ((player.power - 75) / 25) * 0.34; // ~0.94 to 1.15
  const curveStatFactor = (player.curve - 70) / 30; // ~0.33 to 0.97
  const accNorm = Math.max(0, Math.min(1, (player.accuracy - 80) / 20)); // 0..1

  // 1. Speed & flight-time profile by shotType
  let speedMult = 1.0;
  if (shotType === 'instep') speedMult = 1.10;
  else if (shotType === 'inside_curl') speedMult = 0.92;
  else if (shotType === 'knuckle') speedMult = 1.03;
  else if (shotType === 'chip') speedMult = mode === 'penalty' ? 0.66 : 0.76;
  else if (shotType === 'power_drive') speedMult = 1.24;

  let baseSpeed;
  if (mode === 'penalty') {
    baseSpeed = (16.5 + clampedPower * 14.5) * powerStatFactor * speedMult;
  } else {
    baseSpeed = (16.5 + clampedPower * 11.5) * powerStatFactor * speedMult;
  }

  const distZ = ballStartZ;
  const flightTime = distZ / baseSpeed;

  // 2. Lateral curve, vertical arc/dip, spin & wobble by shotType
  let ax = 0;
  let extraGravity = 0;
  let curveLabel = '';
  let spinX = 14 + clampedPower * 12;
  let spinY = 0;
  let wobbleAmpX = 0;
  let wobbleAmpY = 0;
  let wobbleFreq = 0;
  let finalTargetX = aimX;
  let finalTargetY = aimY;

  const loftFactor = Math.max(0, Math.min(1, (aimY - 0.55) / 1.65));
  const footSign = player.foot === 'left' ? 1 : -1;

  if (shotType === 'instep') {
    // Crisp, direct, minimal curve
    ax = footSign * 0.45 * curveStatFactor;
    extraGravity = mode === 'freekick' ? 1.8 + loftFactor * 3.8 : 0.35;
    spinX = 18 + clampedPower * 14;
    spinY = footSign * 2.5;
    curveLabel = '직선 인스텝 ⚡';
  } else if (shotType === 'inside_curl') {
    // Dramatic lateral Magnus bend + topspin dip
    const curlBase = mode === 'freekick' ? 5.2 + curveStatFactor * 5.6 : 3.4 + curveStatFactor * 3.8;
    const dirSign = mode === 'penalty' && Math.abs(aimX) > 0.6 ? -Math.sign(aimX) : footSign;
    ax = dirSign * curlBase * (0.62 + clampedPower * 0.48);
    extraGravity = mode === 'freekick' ? 2.6 + loftFactor * 9.8 : 1.6 + loftFactor * 3.2;
    spinX = 12 + clampedPower * 8;
    spinY = dirSign * (24 + curveStatFactor * 16);
    curveLabel = dirSign < 0 ? '좌측 강감아차기 ↰' : '우측 강감아차기 ↱';
  } else if (shotType === 'knuckle') {
    // Near-zero ball rotation + erratic lateral/vertical flutter + late drop
    ax = footSign * 0.6;
    extraGravity = mode === 'freekick' ? 3.8 + loftFactor * 9.5 : 2.8 + loftFactor * 4.5;
    spinX = 0.6; // Virtually no rotation!
    spinY = 0.4;
    wobbleAmpX = mode === 'freekick' ? 0.52 + clampedPower * 0.32 : 0.32 + clampedPower * 0.22;
    wobbleAmpY = 0.26 + clampedPower * 0.16;
    wobbleFreq = 13.5 + Math.random() * 4.5;
    curveLabel = '무회전 불규칙 궤적 🌊';
  } else if (shotType === 'chip') {
    // High parabolic lob over keeper/wall with backspin!
    ax = 0;
    extraGravity = mode === 'freekick' ? 5.8 : 4.6;
    spinX = -(16 + clampedPower * 10); // Backspin!
    spinY = 0;
    // Ensure a true lofted chip height above keeper/wall even on moderate drag
    finalTargetY = Math.max(finalTargetY, mode === 'penalty' ? 1.55 + loftFactor * 0.65 : 1.65 + loftFactor * 0.6);
    curveLabel = '고각 칩슛 로빙 🎈';
  } else if (shotType === 'power_drive') {
    // Blazing flat laser drive (stays low/high cleanly with negative lift drag)
    ax = 0;
    extraGravity = mode === 'freekick' ? -1.4 + loftFactor * 2.2 : -1.8;
    spinX = 28 + clampedPower * 18;
    spinY = 0;
    curveLabel = '초고속 직선 레이저 🔥';
  }

  // 3. Accuracy dispersion
  if (applyAccuracySpread) {
    const powerPenalty = 0.55 + clampedPower * 0.75;
    const typeSpreadMult = shotType === 'knuckle' ? 1.35 : shotType === 'power_drive' ? 1.15 : shotType === 'inside_curl' ? 0.9 : 1.0;
    const baseSpreadX = ((1 - accNorm) * 0.72 * powerPenalty + 0.05) * typeSpreadMult;
    const baseSpreadY = ((1 - accNorm) * 0.48 * powerPenalty + 0.04) * typeSpreadMult;
    const randX = (Math.random() + Math.random() - 1) * baseSpreadX;
    const randY = (Math.random() + Math.random() - 1) * baseSpreadY;
    finalTargetX += randX;
    finalTargetY = Math.max(BALL_RADIUS, finalTargetY + randY);
  }

  const gEff = Math.max(3.5, GRAVITY + extraGravity);
  const vx = (finalTargetX - ballStartX - 0.5 * ax * flightTime * flightTime) / flightTime;
  const vy = (finalTargetY - BALL_RADIUS + 0.5 * gEff * flightTime * flightTime) / flightTime;
  const vz = -distZ / flightTime;

  const speedMs = Math.hypot(vx, vy, vz);
  const speedKmh = Math.round(speedMs * 3.6);

  return {
    shotType,
    shotTypeName: typeInfo.name,
    shotTypeIcon: typeInfo.icon,
    trailColor: typeInfo.trailColor,
    accentHex: typeInfo.accentHex,
    vx,
    vy,
    vz,
    ax,
    gEff,
    extraGravity,
    flightTime,
    targetX: finalTargetX,
    targetY: finalTargetY,
    speedKmh,
    powerRatio: clampedPower,
    curveLabel,
    spinX,
    spinY,
    wobbleAmpX,
    wobbleAmpY,
    wobbleFreq,
    wobblePhase: Math.random() * Math.PI * 2,
    spreadRadius: (1 - accNorm) * 0.55 + 0.12,
  };
}

/**
 * Generates sample 3D points along the predicted trajectory for the aiming preview.
 */
export function sampleTrajectory(plan, ballStartX, ballStartZ, steps = 28) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = (plan.flightTime * i) / steps;
    const frac = i / steps;
    let x = ballStartX + plan.vx * t + 0.5 * plan.ax * t * t;
    let y = BALL_RADIUS + plan.vy * t - 0.5 * plan.gEff * t * t;

    // Show subtle knuckle flutter on preview so user sees the signature wobble
    if (plan.shotType === 'knuckle' && frac > 0.15) {
      const env = Math.sin(frac * Math.PI);
      x += Math.sin(t * 14.0) * plan.wobbleAmpX * 0.35 * env;
      y += Math.cos(t * 17.0) * plan.wobbleAmpY * 0.35 * env;
    }

    y = Math.max(BALL_RADIUS, y);
    const z = ballStartZ + plan.vz * t;
    pts.push({ x, y, z, t });
  }
  return pts;
}

/**
 * Classifies shot zone in Korean for telemetry & result screen.
 */
export function describeShotZone(x, y) {
  const horiz = x < -1.25 ? '좌측' : x > 1.25 ? '우측' : '중앙';
  const vert = y < 0.85 ? '하단' : y > 1.65 ? '상단' : '중단';
  return `${horiz} ${vert}`;
}
