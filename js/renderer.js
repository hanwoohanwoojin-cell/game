// Stadium, pitch, 3D goal with dynamic net ripple, defensive wall, ball, trajectory & particles

import { GOAL, BALL_RADIUS, SHOT_TYPES } from './physics.js';

export class NetRipple {
  constructor() {
    this.active = false;
    this.hitX = 0;
    this.hitY = 1.2;
    this.time = 0;
  }

  trigger(x, y) {
    this.active = true;
    this.hitX = x;
    this.hitY = y;
    this.time = 0;
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    if (this.time > 1.8) {
      this.active = false;
    }
  }

  getDisplacement(wx, wy) {
    if (!this.active) return { dx: 0, dy: 0, dz: 0 };
    const dist = Math.hypot(wx - this.hitX, wy - this.hitY);
    const wave = Math.sin(this.time * 18 - dist * 3.4) * Math.exp(-this.time * 2.4) * Math.exp(-dist * 0.55);
    return {
      dx: (wx - this.hitX) * wave * 0.08,
      dy: (wy - this.hitY) * wave * 0.08,
      dz: -wave * 0.55,
    };
  }
}

export class ParticleSystem {
  constructor() {
    this.particles = [];
  }

  clear() {
    this.particles = [];
  }

  spawnKickTurf(x, z) {
    for (let i = 0; i < 12; i++) {
      this.particles.push({
        x,
        y: 0.06,
        z,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 1.4 + Math.random() * 2.2,
        vz: -1.5 - Math.random() * 2.5,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color: Math.random() > 0.35 ? '#4ade80' : '#dcfce7',
        size: 3 + Math.random() * 2.5,
        gravity: 9.8,
      });
    }
  }

  spawnPostSparks(x, y, z) {
    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.5;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + 1.5,
        vz: 1.5 + Math.random() * 3.5,
        life: 0.4 + Math.random() * 0.3,
        maxLife: 0.7,
        color: Math.random() > 0.4 ? '#fde047' : '#fb923c',
        size: 3 + Math.random() * 3,
        gravity: 11,
      });
    }
  }

  spawnGoalConfetti(x, y, z) {
    const colors = ['#22d38a', '#fbbf24', '#38bdf8', '#f43f5e', '#ffffff'];
    for (let i = 0; i < 42; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 3.5,
        y: y + Math.random() * 1.4,
        z: z + (Math.random() - 0.5) * 1.2,
        vx: (Math.random() - 0.5) * 5.0,
        vy: 2.2 + Math.random() * 4.5,
        vz: (Math.random() - 0.5) * 3.0,
        life: 1.1 + Math.random() * 0.8,
        maxLife: 1.9,
        color: colors[i % colors.length],
        size: 4 + Math.random() * 3.5,
        gravity: 5.2,
      });
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.02, p.y + p.vy * dt);
      p.z += p.vz * dt;
    }
  }

  draw(ctx, cam) {
    for (const p of this.particles) {
      const proj = cam.project(p.x, p.y, p.z);
      if (!proj.visible) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(proj.sx, proj.sy, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

export class StadiumRenderer {
  constructor() {
    // Pre-generate static crowd dots for consistent 60fps performance
    this.crowd = [];
    const palette = ['#f8fafc', '#ef4444', '#38bdf8', '#facc15', '#22d38a', '#94a3b8', '#fb923c'];
    for (let i = 0; i < 240; i++) {
      this.crowd.push({
        u: Math.random(), // 0..1 across width
        v: Math.random(), // 0..1 down stands
        color: palette[Math.floor(Math.random() * palette.length)],
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  drawBackgroundAndPitch(ctx, cam, width, height, mode, time) {
    // Horizon line (approximate ground plane at z = -10)
    const horizonP = cam.project(0, 0, -14);
    const horizonY = Math.max(height * 0.22, Math.min(height * 0.56, horizonP.sy));

    // 1. Night stadium sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, '#040a16');
    skyGrad.addColorStop(0.55, '#0c1f3d');
    skyGrad.addColorStop(1, '#143359');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY + 4);

    // 2. Floodlight towers & beams
    const drawFloodlight = (fx) => {
      const fy = horizonY * 0.28;
      const beam = ctx.createRadialGradient(fx, fy, 6, fx, fy, width * 0.38);
      beam.addColorStop(0, 'rgba(224, 242, 254, 0.55)');
      beam.addColorStop(0.25, 'rgba(125, 211, 252, 0.14)');
      beam.addColorStop(1, 'rgba(125, 211, 252, 0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, width, horizonY + 60);

      // Light bank housing
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(fx - 20, fy - 7, 40, 14);
    };
    drawFloodlight(width * 0.16);
    drawFloodlight(width * 0.84);

    // 3. Stadium tiered stands + animated crowd
    const standTop = horizonY * 0.56;
    const standGrad = ctx.createLinearGradient(0, standTop, 0, horizonY);
    standGrad.addColorStop(0, '#0a1324');
    standGrad.addColorStop(1, '#17263f');
    ctx.fillStyle = standGrad;
    ctx.fillRect(0, standTop, width, horizonY - standTop + 2);

    // Tier horizontal lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let r = 1; r <= 5; r++) {
      const ry = standTop + ((horizonY - standTop) * r) / 6;
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(width, ry);
      ctx.stroke();
    }

    // Animated crowd dots
    for (const c of this.crowd) {
      const cx = c.u * width;
      const bounce = Math.sin(time * 3.2 + c.phase) * 1.1;
      const cy = standTop + 6 + c.v * (horizonY - standTop - 16) + bounce;
      ctx.fillStyle = c.color;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(cx, cy, 3, 3);
    }
    ctx.globalAlpha = 1;

    // 4. Illuminated Perimeter Ad Boards
    const adHeight = Math.max(10, (horizonY - standTop) * 0.17);
    const adY = horizonY - adHeight;
    const adGrad = ctx.createLinearGradient(0, adY, width, adY);
    adGrad.addColorStop(0, '#0f172a');
    adGrad.addColorStop(0.25, '#065f46');
    adGrad.addColorStop(0.5, '#0369a1');
    adGrad.addColorStop(0.75, '#065f46');
    adGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = adGrad;
    ctx.fillRect(0, adY, width, adHeight);

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `800 ${Math.max(8, Math.round(adHeight * 0.6))}px Outfit, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LEGENDS KICK   •   STADIUM NIGHT CUP   •   PRO STRIKER SERIES', width * 0.5, adY + adHeight * 0.52);

    // 5. Lush Grass Pitch with perspective mowed stripes
    const pitchGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    pitchGrad.addColorStop(0, '#14532d');
    pitchGrad.addColorStop(0.35, '#15803d');
    pitchGrad.addColorStop(1, '#166534');
    ctx.fillStyle = pitchGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // Perspective mowed grass bands
    const maxZ = mode === 'penalty' ? 20 : 32;
    for (let z = -2; z < maxZ; z += 3.0) {
      const idx = Math.floor((z + 2) / 3.0);
      if (idx % 2 === 0) continue;
      const p1 = cam.project(-28, 0, z);
      const p2 = cam.project(28, 0, z);
      const p3 = cam.project(28, 0, z + 3.0);
      const p4 = cam.project(-28, 0, z + 3.0);
      ctx.fillStyle = 'rgba(74, 222, 128, 0.085)';
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(p3.sx, p3.sy);
      ctx.lineTo(p4.sx, p4.sy);
      ctx.closePath();
      ctx.fill();
    }

    // 6. Pitch white lines (goal line, 6-yard box, 18-yard penalty box, penalty arc, spot)
    const drawLine3D = (x1, z1, x2, z2, lineW = 2.4) => {
      const a = cam.project(x1, 0.01, z1);
      const b = cam.project(x2, 0.01, z2);
      if (!a.visible && !b.visible) return;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    };

    // Goal line
    drawLine3D(-22, 0, 22, 0, 2.8);
    // 6-yard box (5.5m deep, 18.32m wide -> +-9.16m)
    drawLine3D(-9.16, 0, -9.16, 5.5, 2.0);
    drawLine3D(9.16, 0, 9.16, 5.5, 2.0);
    drawLine3D(-9.16, 5.5, 9.16, 5.5, 2.0);

    // 18-yard penalty area (16.5m deep, 40.32m wide -> +-20.16m)
    drawLine3D(-20.16, 0, -20.16, 16.5, 2.2);
    drawLine3D(20.16, 0, 20.16, 16.5, 2.2);
    drawLine3D(-20.16, 16.5, 20.16, 16.5, 2.2);

    // Penalty spot (11m)
    const spot = cam.project(0, 0.01, 11.0);
    if (spot.visible) {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      ctx.ellipse(spot.sx, spot.sy, Math.max(4, spot.scale * 0.14), Math.max(2, spot.scale * 0.055), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Penalty arc (radius 9.15m from penalty spot outside 16.5m box)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    let started = false;
    for (let deg = -52; deg <= 52; deg += 4) {
      const rad = (deg * Math.PI) / 180;
      const ax = Math.sin(rad) * 9.15;
      const az = 11.0 + Math.cos(rad) * 9.15;
      if (az < 16.5) continue;
      const p = cam.project(ax, 0.01, az);
      if (!p.visible) continue;
      if (!started) {
        ctx.moveTo(p.sx, p.sy);
        started = true;
      } else {
        ctx.lineTo(p.sx, p.sy);
      }
    }
    ctx.stroke();
  }

  /**
   * Draws the 3D goal net (back, top, left side, right side) with dynamic ripple displacement.
   */
  drawGoalNet(ctx, cam, netRipple) {
    const hw = GOAL.HALF_W;
    const h = GOAL.HEIGHT;
    const d = -GOAL.DEPTH;

    ctx.save();
    // Subtle dark interior backdrop inside goal
    const bl = cam.project(-hw, 0, d);
    const br = cam.project(hw, 0, d);
    const tr = cam.project(hw, h, d);
    const tl = cam.project(-hw, h, d);
    ctx.fillStyle = 'rgba(2, 6, 14, 0.32)';
    ctx.beginPath();
    ctx.moveTo(bl.sx, bl.sy);
    ctx.lineTo(br.sx, br.sy);
    ctx.lineTo(tr.sx, tr.sy);
    ctx.lineTo(tl.sx, tl.sy);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(241, 245, 249, 0.42)';
    ctx.lineWidth = 1.1;

    // Back net mesh (vertical & horizontal strands with ripple)
    const cols = 18;
    const rows = 8;

    for (let i = 0; i <= cols; i++) {
      const wx = -hw + (GOAL.WIDTH * i) / cols;
      ctx.beginPath();
      for (let j = 0; j <= rows; j++) {
        const wy = (h * j) / rows;
        const disp = netRipple.getDisplacement(wx, wy);
        const p = cam.project(wx + disp.dx, wy + disp.dy, d + disp.dz);
        if (j === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
    }

    for (let j = 0; j <= rows; j++) {
      const wy = (h * j) / rows;
      ctx.beginPath();
      for (let i = 0; i <= cols; i++) {
        const wx = -hw + (GOAL.WIDTH * i) / cols;
        const disp = netRipple.getDisplacement(wx, wy);
        const p = cam.project(wx + disp.dx, wy + disp.dy, d + disp.dz);
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
    }

    // Side nets (left and right)
    const sideSteps = 5;
    [-hw, hw].forEach((sxWorld) => {
      for (let s = 1; s < sideSteps; s++) {
        const zPos = (d * s) / sideSteps;
        const a = cam.project(sxWorld, 0, zPos);
        const b = cam.project(sxWorld, h, zPos);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
      for (let r = 1; r < rows; r++) {
        const wy = (h * r) / rows;
        const a = cam.project(sxWorld, wy, 0);
        const b = cam.project(sxWorld, wy, d);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
    });

    // Top net
    for (let i = 1; i < cols; i += 2) {
      const wx = -hw + (GOAL.WIDTH * i) / cols;
      const a = cam.project(wx, h, 0);
      const b = cam.project(wx, h, d);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }

    // Back stanchion bars
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
    ctx.lineWidth = 2.5;
    [
      [[-hw, 0, d], [-hw, h, d]],
      [[hw, 0, d], [hw, h, d]],
      [[-hw, h, d], [hw, h, d]],
      [[-hw, 0, 0], [-hw, 0, d]],
      [[hw, 0, 0], [hw, 0, d]],
      [[-hw, h, 0], [-hw, h, d]],
      [[hw, h, 0], [hw, h, d]],
    ].forEach(([pA, pB]) => {
      const a = cam.project(...pA);
      const b = cam.project(...pB);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    });

    ctx.restore();
  }

  /**
   * Draws the thick white 3D goalposts and crossbar.
   */
  drawGoalFrame(ctx, cam) {
    const hw = GOAL.HALF_W;
    const h = GOAL.HEIGHT;

    const lb = cam.project(-hw, 0, 0);
    const lt = cam.project(-hw, h, 0);
    const rt = cam.project(hw, h, 0);
    const rb = cam.project(hw, 0, 0);

    const postW = Math.max(5, lb.scale * GOAL.POST_RADIUS * 2.15);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle dark outline for depth contrast
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = postW + 3;
    ctx.beginPath();
    ctx.moveTo(lb.sx, lb.sy);
    ctx.lineTo(lt.sx, lt.sy);
    ctx.lineTo(rt.sx, rt.sy);
    ctx.lineTo(rb.sx, rb.sy);
    ctx.stroke();

    // Bright white aluminum posts
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = postW;
    ctx.beginPath();
    ctx.moveTo(lb.sx, lb.sy);
    ctx.lineTo(lt.sx, lt.sy);
    ctx.lineTo(rt.sx, rt.sy);
    ctx.lineTo(rb.sx, rb.sy);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Draws the 4-player defensive wall for Free Kick mode.
   */
  drawDefensiveWall(ctx, cam, wall) {
    if (!wall || !wall.enabled) return;

    const { centerX, z, count, spacing, jumpY } = wall;
    const startX = centerX - ((count - 1) * spacing) / 2;

    for (let i = 0; i < count; i++) {
      const px = startX + i * spacing;
      const baseP = cam.project(px, 0, z);
      const hipP = cam.project(px, 0.92 + jumpY, z);
      if (!hipP.visible) continue;
      const s = hipP.scale;

      ctx.save();
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(baseP.sx, baseP.sy, 0.28 * s, 0.09 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(hipP.sx, hipP.sy);

      // Legs
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.13 * s;
      ctx.lineCap = 'round';
      [-0.1, 0.1].forEach((lx) => {
        ctx.beginPath();
        ctx.moveTo(lx * s, 0);
        ctx.lineTo(lx * s, 0.86 * s);
        ctx.stroke();
      });

      // Red opposing jersey
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.roundRect(-0.22 * s, -0.58 * s, 0.44 * s, 0.62 * s, 0.08 * s);
      ctx.fill();

      // Arms protecting chest
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 0.11 * s;
      ctx.beginPath();
      ctx.moveTo(-0.21 * s, -0.45 * s);
      ctx.lineTo(-0.04 * s, -0.1 * s);
      ctx.moveTo(0.21 * s, -0.45 * s);
      ctx.lineTo(0.04 * s, -0.1 * s);
      ctx.stroke();

      // Head
      ctx.fillStyle = '#e6b89c';
      ctx.beginPath();
      ctx.arc(0, -0.74 * s, 0.155 * s, 0, Math.PI * 2);
      ctx.fill();

      // Hair
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, -0.77 * s, 0.16 * s, Math.PI, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  /**
   * Draws live aiming trajectory preview + goal-plane target reticle while dragging.
   */
  drawAimPreview(ctx, cam, previewPts, plan, ballStartScreen, pointerScreen, wall = null) {
    if (!previewPts || previewPts.length < 2) return;

    ctx.save();

    // 1. Subtle drag vector arrow from ball to finger/mouse
    if (ballStartScreen && pointerScreen) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(ballStartScreen.x, ballStartScreen.y);
      ctx.lineTo(pointerScreen.x, pointerScreen.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Check if trajectory would hit the defensive wall
    let hitsWall = false;
    if (wall && wall.enabled) {
      const halfWallW = ((wall.count - 1) * wall.spacing) / 2 + 0.3;
      const wallClearY = wall.baseHeight + 0.24 + BALL_RADIUS;
      for (let i = 1; i < previewPts.length; i++) {
        const prev = previewPts[i - 1];
        const curr = previewPts[i];
        if (prev.z > wall.z && curr.z <= wall.z) {
          const frac = (prev.z - wall.z) / Math.max(0.001, prev.z - curr.z);
          const wx = prev.x + (curr.x - prev.x) * frac;
          const wy = prev.y + (curr.y - prev.y) * frac;
          if (Math.abs(wx - wall.centerX) <= halfWallW && wy <= wallClearY) {
            hitsWall = true;
          }
          break;
        }
      }
    }

    // 2. Dotted 3D trajectory arc
    for (let i = 1; i < previewPts.length; i++) {
      const pt = previewPts[i];
      const p = cam.project(pt.x, pt.y, pt.z);
      if (!p.visible) continue;
      const frac = i / previewPts.length;
      const r = Math.max(2.2, (1 - frac * 0.45) * 6.2);

      // Tint red past the wall if trajectory is too low to clear the wall
      if (hitsWall && wall && pt.z <= wall.z) {
        ctx.fillStyle = `rgba(244, 63, 94, ${0.82 - frac * 0.3})`;
      } else {
        const hue = 152 - plan.powerRatio * 125;
        ctx.fillStyle = `hsla(${hue}, 92%, 60%, ${0.88 - frac * 0.35})`;
      }
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Target reticle on goal plane (z = 0)
    const endPt = previewPts[previewPts.length - 1];
    const tp = cam.project(endPt.x, endPt.y, 0);
    if (tp.visible) {
      const inGoal = Math.abs(endPt.x) < GOAL.HALF_W && endPt.y < GOAL.HEIGHT;
      const reticleColor = inGoal ? '#22d38a' : '#f43f5e';
      const spreadPx = Math.max(14, plan.spreadRadius * tp.scale);

      // Outer accuracy cone ring
      ctx.strokeStyle = reticleColor;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(tp.sx, tp.sy, spreadPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner crosshair
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(tp.sx, tp.sy, 9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(tp.sx - 14, tp.sy);
      ctx.lineTo(tp.sx - 5, tp.sy);
      ctx.moveTo(tp.sx + 5, tp.sy);
      ctx.lineTo(tp.sx + 14, tp.sy);
      ctx.moveTo(tp.sx, tp.sy - 14);
      ctx.lineTo(tp.sx, tp.sy - 5);
      ctx.moveTo(tp.sx, tp.sy + 5);
      ctx.lineTo(tp.sx, tp.sy + 14);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Draws the soccer ball with realistic ground shadow, shot-type motion trail, and spinning panels.
   */
  drawBall(ctx, cam, ball, isReadyToDrag, time) {
    const shotInfo = SHOT_TYPES[ball.shotType] || SHOT_TYPES.instep;

    // 1. Motion trail when flying (color & width tailored to shotType)
    if (ball.trail.length > 1) {
      ctx.save();
      for (let i = 1; i < ball.trail.length; i++) {
        const prev = cam.project(ball.trail[i - 1].x, ball.trail[i - 1].y, ball.trail[i - 1].z);
        const curr = cam.project(ball.trail[i].x, ball.trail[i].y, ball.trail[i].z);
        if (!prev.visible || !curr.visible) continue;
        const frac = i / ball.trail.length;
        const alpha = frac * (ball.shotType === 'power_drive' ? 0.72 : 0.52);
        const widthMult = ball.shotType === 'power_drive' ? 1.65 : ball.shotType === 'chip' ? 1.05 : 1.35;
        ctx.strokeStyle = `${shotInfo.trailColor}${alpha})`;
        ctx.lineWidth = Math.max(2, curr.scale * BALL_RADIUS * widthMult * frac);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.sx, prev.sy);
        ctx.lineTo(curr.sx, curr.sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Ground shadow
    const shadowP = cam.project(ball.x, 0.01, ball.z);
    if (shadowP.visible) {
      const heightFade = Math.max(0.25, 1 - ball.y * 0.22);
      const sr = Math.max(4, shadowP.scale * BALL_RADIUS * 1.25 * heightFade);
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${0.42 * heightFade})`;
      ctx.beginPath();
      ctx.ellipse(shadowP.sx, shadowP.sy, sr, sr * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Ball body
    const p = cam.project(ball.x, ball.y, ball.z);
    if (!p.visible) return;
    const r = Math.max(5.5, p.scale * BALL_RADIUS * 1.38);

    ctx.save();

    // Pulsing interactive halo when ready for drag
    if (isReadyToDrag) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
      ctx.strokeStyle = `rgba(34, 211, 138, ${0.35 + pulse * 0.45})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r + 7 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Clip to sphere
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
    ctx.clip();

    // Base sphere shading
    const grad = ctx.createRadialGradient(p.sx - r * 0.3, p.sy - r * 0.32, r * 0.1, p.sx, p.sy, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.7, '#e2e8f0');
    grad.addColorStop(1, '#64748b');
    ctx.fillStyle = grad;
    ctx.fillRect(p.sx - r, p.sy - r, r * 2, r * 2);

    // Classic rotating pentagon panels driven by ball.rotX / ball.rotY
    ctx.fillStyle = '#0f172a';
    const panelOffsets = [
      { a: 0, b: 0 },
      { a: 1.15, b: 0.35 },
      { a: -1.15, b: 0.35 },
      { a: 0.65, b: -1.0 },
      { a: -0.65, b: -1.0 },
      { a: 0, b: 1.25 },
    ];
    for (const po of panelOffsets) {
      const px = p.sx + Math.sin(ball.rotY + po.a) * r * 0.72;
      const py = p.sy + Math.sin(ball.rotX + po.b) * r * 0.72;
      const pr = r * 0.27;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const ang = (k * Math.PI * 2) / 5 - Math.PI / 2 + ball.rotY * 0.4;
        const vx = px + Math.cos(ang) * pr;
        const vy = py + Math.sin(ang) * pr;
        if (k === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Gloss highlight
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath();
    ctx.ellipse(p.sx - r * 0.28, p.sy - r * 0.3, r * 0.32, r * 0.18, -0.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
