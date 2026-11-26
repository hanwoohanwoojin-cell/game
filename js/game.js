// Main game controller: screens, player selection, drag-to-shoot, physics loop, outcomes

import { PLAYERS_BY_MODE, applyImageWithFallback } from './players.js';
import { sound } from './audio.js';
import {
  GOAL,
  BALL_RADIUS,
  GRAVITY,
  SHOT_TYPES,
  Camera3D,
  Ball3D,
  computeShotPlan,
  sampleTrajectory,
  describeShotZone,
} from './physics.js';
import { Goalkeeper } from './keeper.js';
import { StadiumRenderer, NetRipple, ParticleSystem } from './renderer.js';

// ==================== DOM REFERENCES ====================
const screens = {
  intro: document.getElementById('screen-intro'),
  start: document.getElementById('screen-start'),
  select: document.getElementById('screen-select'),
  game: document.getElementById('screen-game'),
};

const el = {
  btnEnterGame: document.getElementById('btn-enter-game'),
  btnModePenalty: document.getElementById('btn-mode-penalty'),
  btnModeFreekick: document.getElementById('btn-mode-freekick'),
  btnBackStart: document.getElementById('btn-back-start'),
  selectModePill: document.getElementById('select-mode-pill'),
  selectHeading: document.getElementById('select-heading'),
  playerGrid: document.getElementById('player-grid'),
  previewAvatar: document.getElementById('preview-avatar'),
  previewName: document.getElementById('preview-name'),
  previewTrait: document.getElementById('preview-trait'),
  btnStartMatch: document.getElementById('btn-start-match'),

  hudPlayerImg: document.getElementById('hud-player-img'),
  hudModeBadge: document.getElementById('hud-mode-badge'),
  hudPlayerName: document.getElementById('hud-player-name'),
  hudStatAcc: document.getElementById('hud-stat-acc'),
  hudStatPow: document.getElementById('hud-stat-pow'),
  hudStatCur: document.getElementById('hud-stat-cur'),

  scoreGoals: document.getElementById('score-goals'),
  scoreAttempts: document.getElementById('score-attempts'),
  scoreStreak: document.getElementById('score-streak'),

  btnToggleSound: document.getElementById('btn-toggle-sound'),
  btnHudSelect: document.getElementById('btn-hud-select'),
  btnHudHome: document.getElementById('btn-hud-home'),

  canvasStage: document.getElementById('canvas-stage'),
  canvas: document.getElementById('gameCanvas'),

  aimTelemetry: document.getElementById('aim-telemetry'),
  powerBarFill: document.getElementById('power-bar-fill'),
  powerVal: document.getElementById('power-val'),
  aimShotPill: document.getElementById('aim-shot-pill'),
  aimDirPill: document.getElementById('aim-dir-pill'),
  aimHeightPill: document.getElementById('aim-height-pill'),
  aimCurvePill: document.getElementById('aim-curve-pill'),

  shotTypeBar: document.getElementById('shot-type-bar'),
  dragHint: document.getElementById('drag-hint'),
  dragHintText: document.getElementById('drag-hint-text'),

  resultOverlay: document.getElementById('result-overlay'),
  resultCard: document.getElementById('result-card'),
  resultBadge: document.getElementById('result-badge'),
  resultTitle: document.getElementById('result-title'),
  resultDesc: document.getElementById('result-desc'),
  resSpeed: document.getElementById('res-speed'),
  resShotType: document.getElementById('res-shot-type'),
  resZone: document.getElementById('res-zone'),
  btnRetryShot: document.getElementById('btn-retry-shot'),
  btnReturnSelect: document.getElementById('btn-return-select'),
  btnReturnHome: document.getElementById('btn-return-home'),
};

const ctx = el.canvas.getContext('2d');

// ==================== GAME STATE ====================
const state = {
  screen: 'intro', // intro | start | select | game
  mode: 'penalty', // penalty | freekick
  selectedPlayer: null,

  // Session score
  goals: 0,
  attempts: 0,
  streak: 0,

  // Match round state
  phase: 'ready', // ready | aiming | flying | resolved
  shotType: 'instep', // instep | inside_curl | knuckle | chip | power_drive
  ballStartX: 0,
  ballStartZ: 11.0,
  activeShotPlan: null,
  outcome: null, // { type: 'goal'|'save'|'post'|'miss', title, badge, desc }
  resolveDelayTimer: 0,
  hasShotOnce: false,

  // Free-kick defensive wall
  wall: {
    enabled: false,
    centerX: 0.9,
    z: 12.85,
    count: 4,
    spacing: 0.54,
    baseHeight: 1.62,
    jumpY: 0,
    jumping: false,
    jumpTimer: 0,
  },

  // Pointer drag state
  drag: {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    currX: 0,
    currY: 0,
    aimX: 0,
    aimY: 1.1,
    powerRatio: 0.5,
    previewPlan: null,
    previewPts: null,
  },
};

const camera = new Camera3D();
const ball = new Ball3D();
const keeper = new Goalkeeper();
const renderer = new StadiumRenderer();
const netRipple = new NetRipple();
const particles = new ParticleSystem();

let canvasCssWidth = 960;
let canvasCssHeight = 600;
let lastFrameTime = performance.now();
let elapsedTime = 0;

// ==================== SCREEN NAVIGATION ====================
function showScreen(name) {
  state.screen = name;
  Object.entries(screens).forEach(([key, node]) => {
    node.classList.toggle('active', key === name);
  });
  if (name === 'game') {
    resizeCanvas();
  }
}

function openPlayerSelect(mode) {
  state.mode = mode;
  state.selectedPlayer = null;
  const isPK = mode === 'penalty';

  el.selectModePill.textContent = isPK ? '페널티킥 모드' : '프리킥 모드';
  el.selectHeading.textContent = isPK ? '페널티킥 키커 선택' : '프리킥 키커 선택';

  el.playerGrid.innerHTML = '';
  const roster = PLAYERS_BY_MODE[mode];

  roster.forEach((player, idx) => {
    const card = document.createElement('button');
    card.className = 'player-card';
    card.type = 'button';
    card.dataset.playerId = player.id;

    card.innerHTML = `
      <div class="player-photo-box">
        <img alt="${player.name}" loading="eager" />
        <span class="player-ovr">${player.ovr}</span>
      </div>
      <div class="player-card-body">
        <div class="player-name-kr">${player.name}</div>
        <div class="player-sub">${player.country}</div>
        <span class="player-style-tag">${player.styleLabel}</span>
        <div class="stat-bars">
          <div class="stat-row">
            <span class="s-name">정확도</span>
            <div class="s-track"><div class="s-fill acc" style="width:${player.accuracy}%"></div></div>
            <span class="s-val">${player.accuracy}</span>
          </div>
          <div class="stat-row">
            <span class="s-name">파워</span>
            <div class="s-track"><div class="s-fill pow" style="width:${player.power}%"></div></div>
            <span class="s-val">${player.power}</span>
          </div>
          <div class="stat-row">
            <span class="s-name">커브</span>
            <div class="s-track"><div class="s-fill cur" style="width:${player.curve}%"></div></div>
            <span class="s-val">${player.curve}</span>
          </div>
        </div>
      </div>
    `;

    const img = card.querySelector('img');
    applyImageWithFallback(img, player);

    card.addEventListener('click', () => {
      if (state.selectedPlayer && state.selectedPlayer.id === player.id) {
        // Clicking already-selected player starts the match directly
        startMatch();
      } else {
        selectPlayer(player, card);
      }
    });

    el.playerGrid.appendChild(card);

    // Pre-select first player for smooth UX
    if (idx === 0) {
      selectPlayer(player, card);
    }
  });

  showScreen('select');
}

function selectPlayer(player, cardEl) {
  state.selectedPlayer = player;
  el.playerGrid.querySelectorAll('.player-card').forEach((c) => c.classList.remove('selected'));
  cardEl.classList.add('selected');

  applyImageWithFallback(el.previewAvatar, player);
  el.previewName.textContent = `${player.name} (${player.styleLabel})`;
  el.previewTrait.textContent = player.trait;
  el.btnStartMatch.disabled = false;
}

function startMatch() {
  if (!state.selectedPlayer) return;
  const p = state.selectedPlayer;

  // Populate Match HUD
  applyImageWithFallback(el.hudPlayerImg, p);
  el.hudPlayerName.textContent = p.name;
  el.hudModeBadge.textContent = state.mode === 'penalty' ? '페널티킥' : '프리킥';
  el.hudStatAcc.textContent = p.accuracy;
  el.hudStatPow.textContent = p.power;
  el.hudStatCur.textContent = p.curve;

  state.goals = 0;
  state.attempts = 0;
  state.streak = 0;
  state.hasShotOnce = false;
  updateScoreboard();

  showScreen('game');
  setupNewShot();
  sound.playWhistle();
}

function updateScoreboard() {
  el.scoreGoals.textContent = state.goals;
  el.scoreAttempts.textContent = state.attempts;
  el.scoreStreak.textContent = state.streak;
}

// ==================== ROUND SETUP ====================
function setupNewShot() {
  state.phase = 'ready';
  state.outcome = null;
  state.activeShotPlan = null;
  state.resolveDelayTimer = 0;
  state.drag.active = false;
  state.drag.previewPlan = null;
  state.drag.previewPts = null;

  el.resultOverlay.classList.add('hidden');
  el.aimTelemetry.classList.add('hidden');
  el.shotTypeBar.classList.remove('hidden');
  el.dragHint.classList.toggle('hidden', state.hasShotOnce);
  el.dragHintText.textContent =
    state.mode === 'penalty'
      ? '공을 누른 상태로 골대 좌·중·우 및 원하는 높이로 드래그해서 슛하세요!'
      : '공을 누른 상태로 드래그하세요! 드래그 거리와 방향에 따라 높이와 커브가 달라집니다.';

  if (state.mode === 'penalty') {
    state.ballStartX = 0;
    state.ballStartZ = 11.0;
    state.wall.enabled = false;
  } else {
    // Free kick spot: slight varied angle (-2.1m, 0m, +2.1m) for authentic feel
    const spots = [-2.1, 0, 2.1];
    state.ballStartX = spots[Math.floor(Math.random() * spots.length)];
    state.ballStartZ = 22.0;
    state.wall.enabled = true;
    state.wall.z = 11.8 + Math.random() * 2.2; // 11.8m ~ 14.0m random depth
    // Guarantee a noticeably different random wall horizontal position each shot
    const prevWallX = state.wall.centerX;
    let nextWallX = prevWallX;
    for (let tries = 0; tries < 10; tries++) {
      const candidate = -2.3 + Math.random() * 4.6; // -2.3m ~ +2.3m across goal
      if (Math.abs(candidate - prevWallX) >= 0.85) {
        nextWallX = candidate;
        break;
      }
    }
    state.wall.centerX = nextWallX;
    state.wall.jumpY = 0;
    state.wall.jumping = false;
    state.wall.jumpTimer = 0;
  }

  ball.reset(state.ballStartX, state.ballStartZ);
  keeper.reset();
  particles.clear();
  netRipple.active = false;

  camera.configure(state.mode, state.ballStartX, state.ballStartZ, canvasCssWidth, canvasCssHeight);
}

// ==================== CANVAS RESIZE ====================
function resizeCanvas() {
  const rect = el.canvasStage.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvasCssWidth = rect.width;
  canvasCssHeight = rect.height;
  el.canvas.width = Math.round(rect.width * dpr);
  el.canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.configure(state.mode, state.ballStartX, state.ballStartZ, canvasCssWidth, canvasCssHeight);
}

window.addEventListener('resize', resizeCanvas);

// ==================== DRAG & TOUCH CONTROLS ====================
function getCanvasPoint(e) {
  const rect = el.canvas.getBoundingClientRect();
  return {
    x: e.clientX - rect.left,
    y: e.clientY - rect.top,
  };
}

function updateDragAim(currX, currY) {
  const d = state.drag;
  d.currX = currX;
  d.currY = currY;

  const dx = currX - d.startX;
  const dy = currY - d.startY;
  // Support natural forward drag toward the goal (dy < 0)
  const dragUp = Math.max(0, -dy);
  const dragDist = Math.hypot(dx, dragUp);

  // Reference dimensions from projected goal on screen
  const leftPostP = camera.project(-GOAL.HALF_W, 0, 0);
  const rightPostP = camera.project(GOAL.HALF_W, 0, 0);
  const goalScreenW = Math.max(140, rightPostP.sx - leftPostP.sx);

  const refDragY = Math.max(115, Math.min(250, canvasCssHeight * 0.35));

  // Horizontal aim across goal (-5.2m .. +5.2m)
  const aimX = Math.max(-5.2, Math.min(5.2, (dx / (goalScreenW * 0.54)) * GOAL.HALF_W));

  // Vertical aim: smoothly covers low (0.2m), mid (1.2m), top corner (2.3m), and over bar (3.5m)
  const heightRatio = dragUp / refDragY;
  const aimY = Math.max(0.2, Math.min(3.55, 0.2 + heightRatio * 2.45));

  // Shot power scales with drag distance
  const powerRatio = Math.max(0.28, Math.min(1.0, dragDist / (refDragY * 1.08)));

  d.aimX = aimX;
  d.aimY = aimY;
  d.powerRatio = powerRatio;

  const previewPlan = computeShotPlan({
    mode: state.mode,
    player: state.selectedPlayer,
    shotType: state.shotType,
    ballStartX: state.ballStartX,
    ballStartZ: state.ballStartZ,
    aimX,
    aimY,
    powerRatio,
    applyAccuracySpread: false,
  });

  d.previewPlan = previewPlan;
  d.previewPts = sampleTrajectory(previewPlan, state.ballStartX, state.ballStartZ, 28);

  // Update live telemetry HUD
  const pct = Math.round(powerRatio * 100);
  el.powerBarFill.style.width = `${pct}%`;
  el.powerVal.textContent = `${pct}%`;

  const shotInfo = SHOT_TYPES[state.shotType] || SHOT_TYPES.instep;
  el.aimShotPill.textContent = `${shotInfo.icon} ${shotInfo.name}`;

  const dirText = aimX < -1.25 ? '← 왼쪽' : aimX > 1.25 ? '오른쪽 →' : '● 중앙';
  const heightText = aimY < 0.85 ? '낮은 슛' : aimY > 1.65 ? '높은 슛' : '중간 높이';
  el.aimDirPill.textContent = dirText;
  el.aimHeightPill.textContent = heightText;

  if (previewPlan.curveLabel) {
    el.aimCurvePill.textContent = previewPlan.curveLabel;
    el.aimCurvePill.classList.remove('hidden');
  } else {
    el.aimCurvePill.classList.add('hidden');
  }
}

el.canvas.addEventListener('pointerdown', (e) => {
  if (state.screen !== 'game' || state.phase !== 'ready') return;
  const pt = getCanvasPoint(e);
  const ballP = camera.project(ball.x, ball.y, ball.z);

  // Allow grabbing on/near the ball (generous touch radius for mobile ergonomics)
  const distToBall = Math.hypot(pt.x - ballP.sx, pt.y - ballP.sy);
  const grabRadius = Math.max(105, ballP.scale * 0.9);
  if (distToBall > grabRadius && pt.y < canvasCssHeight * 0.52) {
    return;
  }

  sound.ensureContext();
  el.canvas.setPointerCapture(e.pointerId);
  el.canvas.classList.add('dragging');

  state.phase = 'aiming';
  state.drag.active = true;
  state.drag.pointerId = e.pointerId;
  state.drag.startX = pt.x;
  state.drag.startY = pt.y;

  el.dragHint.classList.add('hidden');
  el.aimTelemetry.classList.remove('hidden');
  updateDragAim(pt.x, pt.y);
});

el.canvas.addEventListener('pointermove', (e) => {
  if (!state.drag.active || e.pointerId !== state.drag.pointerId) return;
  const pt = getCanvasPoint(e);
  updateDragAim(pt.x, pt.y);
});

function finishDrag(e) {
  if (!state.drag.active || e.pointerId !== state.drag.pointerId) return;
  const pt = getCanvasPoint(e);
  updateDragAim(pt.x, pt.y);

  const dx = pt.x - state.drag.startX;
  const dy = pt.y - state.drag.startY;
  const dragUp = Math.max(0, -dy);
  const dragDist = Math.hypot(dx, dragUp);

  state.drag.active = false;
  state.drag.pointerId = null;
  el.canvas.classList.remove('dragging');
  el.aimTelemetry.classList.add('hidden');

  // Cancel if it was just an accidental tap without dragging toward goal
  if (dragDist < 20 || dragUp < 8) {
    state.phase = 'ready';
    state.drag.previewPlan = null;
    state.drag.previewPts = null;
    if (!state.hasShotOnce) el.dragHint.classList.remove('hidden');
    return;
  }

  executeShot();
}

el.canvas.addEventListener('pointerup', finishDrag);
el.canvas.addEventListener('pointercancel', finishDrag);

// ==================== SHOT EXECUTION ====================
function executeShot() {
  state.hasShotOnce = true;
  state.phase = 'flying';
  state.attempts += 1;
  updateScoreboard();

  const plan = computeShotPlan({
    mode: state.mode,
    player: state.selectedPlayer,
    shotType: state.shotType,
    ballStartX: state.ballStartX,
    ballStartZ: state.ballStartZ,
    aimX: state.drag.aimX,
    aimY: state.drag.aimY,
    powerRatio: state.drag.powerRatio,
    applyAccuracySpread: true,
  });

  state.activeShotPlan = plan;
  state.drag.previewPlan = null;
  state.drag.previewPts = null;
  el.shotTypeBar.classList.add('hidden');

  ball.active = true;
  ball.shotType = plan.shotType;
  ball.flightElapsed = 0;
  ball.vx = plan.vx;
  ball.vy = plan.vy;
  ball.vz = plan.vz;
  ball.ax = plan.ax;
  ball.dipAy = plan.extraGravity;
  ball.speedKmh = plan.speedKmh;
  ball.spinY = plan.spinY;
  ball.spinX = plan.spinX;
  ball.wobbleAmpX = plan.wobbleAmpX;
  ball.wobbleAmpY = plan.wobbleAmpY;
  ball.wobbleFreq = plan.wobbleFreq;
  ball.wobblePhase = plan.wobblePhase;
  ball.trail = [{ x: ball.x, y: ball.y, z: ball.z }];

  sound.playKick(plan.powerRatio);
  particles.spawnKickTurf(ball.x, ball.z);

  // Trigger goalkeeper reaction
  keeper.reactToShot(plan, state.mode, state.selectedPlayer);

  // Trigger defensive wall jump in free kick
  if (state.wall.enabled) {
    state.wall.jumping = true;
    state.wall.jumpTimer = 0;
  }
}

// ==================== OUTCOME RESOLUTION ====================
function recordOutcome(type, badge, title, desc) {
  if (state.outcome) return;
  state.outcome = { type, badge, title, desc };
  state.resolveDelayTimer = 0.85; // Let user enjoy the animation before showing overlay

  if (type === 'goal') {
    state.goals += 1;
    state.streak += 1;
    sound.playGoal();
    particles.spawnGoalConfetti(ball.x, ball.y, ball.z);
  } else {
    state.streak = 0;
    if (type === 'post') sound.playPostClang();
    else if (type === 'miss') sound.playMiss();
  }
  updateScoreboard();
}

function showResultOverlay() {
  const o = state.outcome;
  if (!o) return;
  const plan = state.activeShotPlan;

  el.resultCard.className = `result-card outcome-${o.type}`;
  el.resultBadge.textContent = o.badge;
  el.resultTitle.textContent = o.title;
  el.resultDesc.textContent = o.desc;
  el.resSpeed.textContent = `${plan ? plan.speedKmh : 0} km/h`;
  el.resShotType.textContent = plan ? `${plan.shotTypeIcon} ${plan.shotTypeName}` : '-';
  el.resZone.textContent = plan ? describeShotZone(plan.targetX, plan.targetY) : '-';

  el.resultOverlay.classList.remove('hidden');
}

// ==================== PHYSICS UPDATE ====================
function updatePhysics(dt) {
  netRipple.update(dt);
  particles.update(dt);

  // Defensive wall jump animation
  if (state.wall.enabled && state.wall.jumping) {
    state.wall.jumpTimer += dt;
    const jt = state.wall.jumpTimer / 0.62;
    if (jt < 1) {
      state.wall.jumpY = Math.sin(jt * Math.PI) * 0.26;
    } else {
      state.wall.jumpY = 0;
      state.wall.jumping = false;
    }
  }

  keeper.update(dt, ball);

  if (state.phase === 'flying' || state.phase === 'resolved') {
    if (ball.active && !ball.heldByKeeper) {
      const prevZ = ball.z;
      ball.flightElapsed += dt;

      // Integrate ball motion
      ball.vx += ball.ax * dt;
      ball.vy -= (GRAVITY + ball.dipAy) * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;

      // Knuckleball aerodynamic flutter (irregular mid-air oscillation)
      if (ball.shotType === 'knuckle' && !ball.inNet && !ball.checkedWall && !ball.crossedGoalPlane) {
        const t = ball.flightElapsed;
        const flutterX =
          Math.sin(t * ball.wobbleFreq + ball.wobblePhase) * 2.6 +
          Math.cos(t * (ball.wobbleFreq * 1.47)) * 1.5;
        const flutterY = Math.sin(t * (ball.wobbleFreq * 1.23) + ball.wobblePhase) * 1.4;
        ball.x += flutterX * ball.wobbleAmpX * dt * 2.2;
        ball.y += flutterY * ball.wobbleAmpY * dt * 2.2;
      }

      // Rotate soccer ball pattern
      ball.rotX += ball.spinX * dt;
      ball.rotY += ball.spinY * dt;

      // Record motion trail
      ball.trail.push({ x: ball.x, y: ball.y, z: ball.z });
      if (ball.trail.length > 18) ball.trail.shift();

      // Ground bounce
      if (ball.y < BALL_RADIUS) {
        ball.y = BALL_RADIUS;
        if (Math.abs(ball.vy) > 1.0) {
          ball.vy = -ball.vy * 0.56;
          ball.vx *= 0.85;
          ball.vz *= 0.85;
          ball.ax = 0;
          ball.dipAy = 0;
        } else {
          ball.vy = 0;
          ball.vx *= 0.94;
          ball.vz *= 0.94;
        }
      }

      // 1. Free-kick defensive wall collision
      if (
        state.wall.enabled &&
        !ball.checkedWall &&
        prevZ > state.wall.z &&
        ball.z <= state.wall.z
      ) {
        ball.checkedWall = true;
        const halfWallW = ((state.wall.count - 1) * state.wall.spacing) / 2 + 0.3;
        const wallTop = state.wall.baseHeight + state.wall.jumpY + BALL_RADIUS;
        if (Math.abs(ball.x - state.wall.centerX) <= halfWallW && ball.y <= wallTop) {
          // Blocked by defensive wall!
          ball.vz = Math.abs(ball.vz) * 0.35;
          ball.vx = (ball.x - state.wall.centerX) * 2.4 + (Math.random() - 0.5) * 2.0;
          ball.vy = 2.4;
          ball.ax = 0;
          ball.dipAy = 0;
          sound.playSave(false);
          recordOutcome(
            'miss',
            '🧱 WALL BLOCK',
            '빗나감!',
            '수비벽에 막혔습니다. 조금 더 높게 또는 옆으로 감아 차보세요!'
          );
        }
      }

      // 2. Goalkeeper save check (at keeper plane z = 0.35m)
      if (!ball.checkedKeeper && !state.outcome && prevZ > keeper.z && ball.z <= keeper.z) {
        ball.checkedKeeper = true;
        const saveRes = keeper.checkSave(ball);
        if (saveRes.saved) {
          sound.playSave(saveRes.type === 'catch');
          const desc =
            saveRes.type === 'catch'
              ? '골키퍼가 완벽한 타이밍으로 공을 품에 안았습니다!'
              : '골키퍼가 몸을 날려 손끝으로 공을 쳐냈습니다!';
          recordOutcome('save', '🧤 SUPER SAVE!', '선방!', desc);
        }
      }

      // 3. Goal plane crossing (z <= 0)
      if (!ball.crossedGoalPlane && !state.outcome && prevZ > 0 && ball.z <= 0) {
        ball.crossedGoalPlane = true;

        const hw = GOAL.HALF_W;
        const gh = GOAL.HEIGHT;
        const postHitBand = GOAL.POST_RADIUS + BALL_RADIUS; // ~0.19m

        const hitLeftPost = Math.abs(ball.x - -hw) <= postHitBand && ball.y <= gh + postHitBand;
        const hitRightPost = Math.abs(ball.x - hw) <= postHitBand && ball.y <= gh + postHitBand;
        const hitCrossbar = Math.abs(ball.y - gh) <= postHitBand && Math.abs(ball.x) <= hw + postHitBand;

        if (hitLeftPost || hitRightPost || hitCrossbar) {
          // Metallic goalpost / crossbar clang & realistic rebound!
          ball.z = 0.08;
          ball.vz = Math.abs(ball.vz) * 0.48;
          if (hitLeftPost) ball.vx = Math.abs(ball.vx) * 0.55 + 3.2;
          else if (hitRightPost) ball.vx = -Math.abs(ball.vx) * 0.55 - 3.2;
          if (hitCrossbar) ball.vy = Math.abs(ball.vy) * 0.45 + 2.8;
          ball.ax = 0;
          ball.dipAy = 0;
          particles.spawnPostSparks(ball.x, ball.y, 0);

          const partName = hitCrossbar ? '크로스바' : hitLeftPost ? '왼쪽 골대' : '오른쪽 골대';
          recordOutcome(
            'post',
            '💥 WOODWORK!',
            '골대 맞음!',
            `아쉽습니다! 공이 ${partName}를 강타하고 튕겨 나왔습니다!`
          );
        } else if (Math.abs(ball.x) < hw - 0.05 && ball.y < gh - 0.05) {
          // GOAL!
          ball.inNet = true;
          ball.ax = 0;
          ball.dipAy = 0;
          if (keeper.state === 'diving' || keeper.state === 'reacting') {
            keeper.state = 'beaten';
          }
          recordOutcome(
            'goal',
            '⚽ GOAL!',
            '골!',
            `${state.selectedPlayer.name}의 환상적인 슛이 골망을 흔들었습니다!`
          );
        } else {
          // MISS (wide or over the bar)
          const missReason =
            ball.y >= gh
              ? '슛이 크로스바 위로 높게 벗어났습니다.'
              : ball.x < 0
              ? '슛이 왼쪽 골대 바깥으로 빗나갔습니다.'
              : '슛이 오른쪽 골대 바깥으로 빗나갔습니다.';
          recordOutcome('miss', '❌ OFF TARGET', '빗나감!', missReason);
        }
      }

      // 4. Inside net containment & dynamic ripple
      if (ball.inNet) {
        if (ball.z <= -GOAL.DEPTH + BALL_RADIUS) {
          ball.z = -GOAL.DEPTH + BALL_RADIUS;
          if (Math.abs(ball.vz) > 0.6) {
            netRipple.trigger(ball.x, ball.y);
          }
          ball.vz = Math.abs(ball.vz) * 0.14;
          ball.vx *= 0.35;
          ball.vy *= 0.35;
        }
        if (Math.abs(ball.x) > GOAL.HALF_W - BALL_RADIUS) {
          ball.x = Math.sign(ball.x) * (GOAL.HALF_W - BALL_RADIUS);
          netRipple.trigger(ball.x, ball.y);
          ball.vx *= -0.25;
        }
        if (ball.y > GOAL.HEIGHT - BALL_RADIUS) {
          ball.y = GOAL.HEIGHT - BALL_RADIUS;
          ball.vy *= -0.25;
        }
      }

      // Stop far-missed ball cleanly behind ad boards
      if (!ball.inNet && ball.z < -8.0) {
        ball.active = false;
      }
    }

    // Show result overlay after short celebration/animation beat
    if (state.outcome && state.phase === 'flying') {
      state.resolveDelayTimer -= dt;
      if (state.resolveDelayTimer <= 0) {
        state.phase = 'resolved';
        showResultOverlay();
      }
    }
  }
}

// ==================== RENDER LOOP ====================
function renderFrame() {
  if (state.screen !== 'game') return;

  ctx.clearRect(0, 0, canvasCssWidth, canvasCssHeight);

  // 1. Stadium sky, stands, floodlights, pitch
  renderer.drawBackgroundAndPitch(ctx, camera, canvasCssWidth, canvasCssHeight, state.mode, elapsedTime);

  // 2. Back & side goal nets
  renderer.drawGoalNet(ctx, camera, netRipple);

  // 3. Depth-sorted entities: ball (if inside net) -> goal frame -> keeper -> wall -> ball (if in front)
  const ballBehindGoal = ball.z <= 0;
  const ballBehindKeeper = ball.z <= keeper.z;
  const ballBehindWall = state.wall.enabled && ball.z <= state.wall.z;

  if (ballBehindGoal) {
    renderer.drawBall(ctx, camera, ball, false, elapsedTime);
  }

  renderer.drawGoalFrame(ctx, camera);

  if (!ballBehindGoal && ballBehindKeeper) {
    renderer.drawBall(ctx, camera, ball, false, elapsedTime);
  }

  keeper.draw(ctx, camera);

  if (!ballBehindKeeper && ballBehindWall) {
    renderer.drawBall(ctx, camera, ball, false, elapsedTime);
  }

  if (state.wall.enabled) {
    renderer.drawDefensiveWall(ctx, camera, state.wall);
  }

  // Aim preview when dragging
  if (state.phase === 'aiming' && state.drag.previewPts && state.drag.previewPlan) {
    const ballScreen = camera.project(ball.x, ball.y, ball.z);
    renderer.drawAimPreview(
      ctx,
      camera,
      state.drag.previewPts,
      state.drag.previewPlan,
      { x: ballScreen.sx, y: ballScreen.sy },
      { x: state.drag.currX, y: state.drag.currY },
      state.wall
    );
  }

  if (!ballBehindGoal && !ballBehindKeeper && !ballBehindWall) {
    renderer.drawBall(ctx, camera, ball, state.phase === 'ready', elapsedTime);
  }

  // 4. Particles (sparks, turf, confetti)
  particles.draw(ctx, camera);
}

function gameLoop(now) {
  const dt = Math.min(0.033, Math.max(0.001, (now - lastFrameTime) / 1000));
  lastFrameTime = now;
  elapsedTime += dt;

  if (state.screen === 'game') {
    updatePhysics(dt);
    renderFrame();
  }

  requestAnimationFrame(gameLoop);
}

// ==================== UI EVENT LISTENERS ====================
function enterFromIntro() {
  if (state.screen !== 'intro') return;
  sound.ensureContext();
  sound.playWhistle();
  showScreen('start');
}

el.btnEnterGame.addEventListener('click', enterFromIntro);
window.addEventListener('keydown', (e) => {
  if (state.screen === 'intro' && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    enterFromIntro();
  }
});

el.btnModePenalty.addEventListener('click', () => openPlayerSelect('penalty'));
el.btnModeFreekick.addEventListener('click', () => openPlayerSelect('freekick'));
el.btnBackStart.addEventListener('click', () => showScreen('start'));
el.btnStartMatch.addEventListener('click', startMatch);

el.btnRetryShot.addEventListener('click', () => {
  setupNewShot();
});

el.btnReturnSelect.addEventListener('click', () => {
  el.resultOverlay.classList.add('hidden');
  openPlayerSelect(state.mode);
});

el.btnReturnHome.addEventListener('click', () => {
  el.resultOverlay.classList.add('hidden');
  showScreen('start');
});

el.btnHudSelect.addEventListener('click', () => {
  openPlayerSelect(state.mode);
});

el.btnHudHome.addEventListener('click', () => {
  showScreen('start');
});

el.btnToggleSound.addEventListener('click', () => {
  const muted = sound.toggleMute();
  el.btnToggleSound.textContent = muted ? '🔇' : '🔊';
});

el.shotTypeBar.querySelectorAll('.shot-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    if (state.phase !== 'ready') return;
    state.shotType = chip.dataset.shot;
    el.shotTypeBar.querySelectorAll('.shot-chip').forEach((c) => {
      c.classList.toggle('active', c === chip);
    });
  });
});

// Start animation loop
requestAnimationFrame(gameLoop);
