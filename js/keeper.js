// Articulated Goalkeeper AI, dive physics, catch/parry animations, and rendering

import { GOAL, BALL_RADIUS } from './physics.js';

export class Goalkeeper {
  constructor() {
    this.reset();
  }

  reset() {
    this.x = 0;
    this.y = 0; // feet height off ground
    this.z = 0.35; // just in front of goal line
    this.vx = 0;
    this.vy = 0;

    this.state = 'idle'; // idle | reacting | diving | caught | parried | beaten
    this.idlePhase = 0;
    this.reactionTimer = 0;
    this.reactionDelay = 0.16;

    this.diveDir = 0; // -1 left, 0 center, +1 right
    this.diveProgress = 0; // 0..1
    this.diveTilt = 0; // radians body rotation
    this.targetX = 0;
    this.targetY = 1.1;
    this.startX = 0;
    this.diveDuration = 0.42;
    this.diveElapsed = 0;

    // World-space glove positions for real collision detection & drawing
    this.leftGlove = { x: -0.35, y: 1.05 };
    this.rightGlove = { x: 0.35, y: 1.05 };
    this.chest = { x: 0, y: 1.15 };

    this.saveImpactTimer = 0;
    this.saveImpactPos = null;
  }

  /**
   * Called when the player kicks the ball.
   * Keeper reads the shot with realistic human delay and reaction error.
   */
  reactToShot(plan, mode, player) {
    this.state = 'reacting';
    this.startX = this.x;
    this.diveElapsed = 0;

    // Higher shot speed, curve, or knuckleball wobble make keeper react slightly later
    const speedFactor = Math.min(1, Math.max(0, (plan.speedKmh - 70) / 60));
    const curveDeception = plan.shotType === 'inside_curl' ? 0.055 : plan.shotType === 'knuckle' ? 0.07 : 0;
    this.reactionDelay = 0.11 + speedFactor * 0.085 + curveDeception + Math.random() * 0.05;
    this.reactionTimer = 0;

    // Keeper tries to read the shot destination
    const isPenalty = mode === 'penalty';
    // In penalty kick, keeper sometimes guesses wrong or slightly late
    const cornerness = Math.abs(plan.targetX) / GOAL.HALF_W;
    const wrongGuessChance = isPenalty
      ? 0.24 + cornerness * 0.14 + (player.accuracy - 88) * 0.005
      : 0.14 + Math.abs(plan.ax) * 0.015;

    let readX = plan.targetX;
    let readY = plan.targetY;

    if (plan.shotType === 'chip' && isPenalty && Math.random() < 0.72) {
      // Keeper commits to a low corner dive and gets lobbed!
      readX = (Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 1.1);
      readY = 0.55 + Math.random() * 0.45;
    } else if (Math.random() < wrongGuessChance && Math.abs(plan.targetX) > 0.75) {
      // Keeper dives the wrong way!
      readX = -Math.sign(plan.targetX) * (1.5 + Math.random() * 1.4);
      readY = 0.75 + Math.random() * 1.0;
    } else {
      // Keeper reads the right general direction with realistic human estimation noise
      const knuckleNoise = plan.shotType === 'knuckle' ? 0.55 : 0;
      const noiseX = (Math.random() - 0.5) * (0.95 + speedFactor * 0.45 + knuckleNoise);
      const noiseY = (Math.random() - 0.5) * (0.55 + knuckleNoise * 0.6);
      readX = plan.targetX + noiseX;
      readY = plan.targetY + noiseY;
    }

    // Clamp to keeper's physical dive reach (~3.15m from center)
    const maxReachX = 3.05;
    this.targetX = Math.max(-maxReachX, Math.min(maxReachX, readX));
    this.targetY = Math.max(0.35, Math.min(2.25, readY));

    if (Math.abs(this.targetX - this.x) < 0.45) {
      this.diveDir = 0; // stay center / vertical jump
    } else {
      this.diveDir = Math.sign(this.targetX - this.x);
    }

    // Dive duration scales with distance to travel
    const diveDist = Math.abs(this.targetX - this.startX);
    this.diveDuration = 0.34 + (diveDist / maxReachX) * 0.22;
  }

  update(dt, ball) {
    if (this.saveImpactTimer > 0) {
      this.saveImpactTimer = Math.max(0, this.saveImpactTimer - dt);
    }

    if (this.state === 'idle') {
      this.idlePhase += dt * 4.2;
      this.x = Math.sin(this.idlePhase * 0.45) * 0.18;
      this.y = Math.abs(Math.sin(this.idlePhase)) * 0.04;
      this.diveTilt = Math.sin(this.idlePhase * 0.45) * 0.04;
      this.updateLimbs();
      return;
    }

    if (this.state === 'reacting') {
      this.reactionTimer += dt;
      // Slight crouch before spring
      this.y = -0.05 * Math.min(1, this.reactionTimer / this.reactionDelay);
      if (this.reactionTimer >= this.reactionDelay) {
        this.state = 'diving';
      }
      this.updateLimbs();
      return;
    }

    if (this.state === 'diving' || this.state === 'caught' || this.state === 'parried' || this.state === 'beaten') {
      this.diveElapsed += dt;
      const t = Math.min(1, this.diveElapsed / this.diveDuration);
      // Fast explosive spring, then ease-out
      const easeOut = 1 - Math.pow(1 - t, 2.3);
      this.diveProgress = easeOut;

      // Move body toward dive target
      const bodyOffsetX = this.diveDir * 0.55; // gloves reach further than torso center
      const bodyTargetX = this.targetX - bodyOffsetX;
      this.x = this.startX + (bodyTargetX - this.startX) * easeOut;

      // Parabolic jump arc for diving
      const peakHeight = Math.max(0.18, Math.min(1.15, (this.targetY - 0.75) * 0.72 + 0.25));
      if (t < 1) {
        this.y = Math.sin(t * Math.PI) * peakHeight;
      } else {
        // Settle onto turf after landing
        const settleT = Math.min(1, (this.diveElapsed - this.diveDuration) / 0.35);
        this.y = Math.max(0, this.y * (1 - settleT * 0.35));
      }

      // Tilt body horizontally during side dive
      if (this.diveDir !== 0) {
        const targetTilt = this.diveDir * (1.18 + (this.targetY < 0.85 ? 0.22 : -0.15));
        this.diveTilt = targetTilt * Math.min(1, easeOut * 1.15);
      } else {
        this.diveTilt = 0;
      }

      this.updateLimbs();

      // If keeper caught the ball, lock ball neatly between both gloves!
      if (this.state === 'caught' && ball && ball.heldByKeeper) {
        ball.x = (this.leftGlove.x + this.rightGlove.x) * 0.5;
        ball.y = Math.max(BALL_RADIUS, (this.leftGlove.y + this.rightGlove.y) * 0.5);
        ball.z = this.z + 0.14;
      }
    }
  }

  updateLimbs() {
    const hipY = this.y + 0.92;
    const sinT = Math.sin(this.diveTilt);
    const cosT = Math.cos(this.diveTilt);

    // Chest center in world space
    this.chest.x = this.x + sinT * 0.32;
    this.chest.y = hipY + cosT * 0.32;

    if (this.state === 'idle' || this.state === 'reacting') {
      this.leftGlove.x = this.x - 0.42;
      this.leftGlove.y = hipY + 0.18;
      this.rightGlove.x = this.x + 0.42;
      this.rightGlove.y = hipY + 0.18;
      return;
    }

    if (this.diveDir === 0) {
      // Center jump or stand save — arms up toward targetY
      const reachY = Math.min(2.38, hipY + 0.55 + Math.max(0, this.targetY - 1.2) * 0.65);
      this.leftGlove.x = this.x - 0.28;
      this.leftGlove.y = reachY;
      this.rightGlove.x = this.x + 0.28;
      this.rightGlove.y = reachY;
    } else {
      // Full-stretch side dive: both arms reach toward dive direction!
      const reachLen = 1.18;
      const gx = this.x + sinT * reachLen;
      const gy = Math.max(0.22, hipY + cosT * reachLen + (this.targetY - 1.1) * 0.28);
      this.leftGlove.x = gx - this.diveDir * 0.08;
      this.leftGlove.y = gy + 0.12;
      this.rightGlove.x = gx + this.diveDir * 0.08;
      this.rightGlove.y = gy - 0.08;
    }
  }

  /**
   * Checks real geometric intersection between the ball and keeper's gloves/torso.
   * Returns { saved: boolean, type: 'catch' | 'parry' | null }
   */
  checkSave(ball) {
    const dLeft = Math.hypot(ball.x - this.leftGlove.x, ball.y - this.leftGlove.y);
    const dRight = Math.hypot(ball.x - this.rightGlove.x, ball.y - this.rightGlove.y);
    const dChest = Math.hypot(ball.x - this.chest.x, ball.y - this.chest.y);
    const minGloveDist = Math.min(dLeft, dRight);

    const gloveReach = 0.46;
    const bodyReach = 0.42;

    if (minGloveDist <= gloveReach || dChest <= bodyReach) {
      // Decide catch vs parry based on speed & how cleanly centered on hands/chest it is
      const isCleanCenter = minGloveDist < 0.29 || dChest < 0.30;
      const isCatch = isCleanCenter && ball.speedKmh < 104;

      this.saveImpactTimer = 0.45;
      this.saveImpactPos = { x: ball.x, y: ball.y, z: this.z };

      if (isCatch) {
        this.state = 'caught';
        ball.heldByKeeper = true;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        return { saved: true, type: 'catch' };
      } else {
        this.state = 'parried';
        // Deflect the ball realistically away from goal!
        const deflectDir = this.diveDir !== 0 ? this.diveDir : (ball.x >= this.x ? 1 : -1);
        ball.vx = deflectDir * (5.2 + Math.random() * 3.8);
        ball.vy = 2.6 + Math.random() * 2.5;
        ball.vz = 4.2 + Math.random() * 3.0; // rebounds back into the pitch
        ball.ax = 0;
        ball.dipAy = 0;
        ball.spinX = deflectDir * 14;
        ball.spinY = 8;
        return { saved: true, type: 'parry' };
      }
    }

    return { saved: false, type: null };
  }

  /**
   * Renders the articulated goalkeeper in 3D perspective.
   */
  draw(ctx, cam) {
    const baseProj = cam.project(this.x, 0, this.z);
    if (!baseProj.visible) return;

    const hipWorldY = Math.max(0.28, this.y + 0.92);
    const hipProj = cam.project(this.x, hipWorldY, this.z);
    const s = hipProj.scale; // pixels per meter at keeper depth

    ctx.save();

    // 1. Ground shadow under keeper
    const shadowW = s * (this.diveDir !== 0 && this.state !== 'idle' ? 0.95 : 0.48);
    const shadowH = s * 0.14;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(baseProj.sx, baseProj.sy, shadowW, shadowH, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Transform around hip joint
    ctx.translate(hipProj.sx, hipProj.sy);
    ctx.rotate(this.diveTilt);

    const isDivingSide = this.diveDir !== 0 && this.state !== 'idle' && this.state !== 'reacting';

    // --- LEGS & CLEATS ---
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawLeg = (side) => {
      const kneeBend = isDivingSide ? side * 0.12 : 0;
      const hipX = side * 0.14 * s;
      const kneeX = (side * 0.18 + kneeBend) * s;
      const kneeY = 0.42 * s;
      const footX = (side * 0.21 + (isDivingSide ? -this.diveDir * 0.12 : 0)) * s;
      const footY = 0.86 * s;

      // Shorts thigh
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.17 * s;
      ctx.beginPath();
      ctx.moveTo(hipX, 0);
      ctx.lineTo(kneeX, kneeY * 0.72);
      ctx.stroke();

      // Socks / lower leg
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 0.115 * s;
      ctx.beginPath();
      ctx.moveTo(kneeX, kneeY * 0.72);
      ctx.lineTo(footX, footY);
      ctx.stroke();

      // Cleat
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(footX + side * 0.04 * s, footY + 0.03 * s, 0.11 * s, 0.06 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    drawLeg(-1);
    drawLeg(1);

    // --- TORSO / KEEPER JERSEY (Neon Lime/Yellow Kit) ---
    const torsoH = 0.58 * s;
    const torsoW = 0.44 * s;
    const jerseyGrad = ctx.createLinearGradient(0, -torsoH, 0, 0.08 * s);
    jerseyGrad.addColorStop(0, '#bef264');
    jerseyGrad.addColorStop(0.55, '#84cc16');
    jerseyGrad.addColorStop(1, '#4d7c0f');
    ctx.fillStyle = jerseyGrad;
    ctx.beginPath();
    ctx.roundRect(-torsoW * 0.5, -torsoH, torsoW, torsoH + 0.06 * s, 0.1 * s);
    ctx.fill();

    // Jersey stripe & #1 badge
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.font = `900 ${Math.max(10, Math.round(0.24 * s))}px Outfit, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1', 0, -torsoH * 0.46);

    // Shorts waist
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-torsoW * 0.48, -0.05 * s, torsoW * 0.96, 0.2 * s, 0.06 * s);
    ctx.fill();

    // --- HEAD & HAIR ---
    const headY = -torsoH - 0.18 * s;
    const headR = 0.165 * s;
    ctx.fillStyle = '#f1c29b';
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
    ctx.fill();

    // Hair cap
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, headY - 0.03 * s, headR * 1.02, Math.PI, Math.PI * 2);
    ctx.fill();

    // --- ARMS & GLOVES (drawn in world-accurate reach) ---
    ctx.restore();

    const drawArmToGlove = (shoulderSide, gloveWorld) => {
      const sinT = Math.sin(this.diveTilt);
      const cosT = Math.cos(this.diveTilt);
      const shLocalX = shoulderSide * 0.24;
      const shLocalY = 0.52;
      const shWX = this.x + shLocalX * cosT + shLocalY * sinT;
      const shWY = hipWorldY - shLocalX * sinT + shLocalY * cosT;

      const shP = cam.project(shWX, shWY, this.z);
      const glP = cam.project(gloveWorld.x, gloveWorld.y, this.z + 0.08);

      // Sleeve / arm
      ctx.save();
      ctx.strokeStyle = '#65a30d';
      ctx.lineWidth = 0.12 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(shP.sx, shP.sy);
      ctx.lineTo(glP.sx, glP.sy);
      ctx.stroke();

      // Bright white/orange keeper glove
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = Math.max(1.5, 0.025 * s);
      ctx.beginPath();
      ctx.arc(glP.sx, glP.sy, 0.11 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    drawArmToGlove(-1, this.leftGlove);
    drawArmToGlove(1, this.rightGlove);

    // 3. Impact ring on save!
    if (this.saveImpactTimer > 0 && this.saveImpactPos) {
      const impP = cam.project(this.saveImpactPos.x, this.saveImpactPos.y, this.saveImpactPos.z);
      const prog = 1 - this.saveImpactTimer / 0.45;
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${1 - prog})`;
      ctx.lineWidth = 3.5 * (1 - prog) + 1;
      ctx.beginPath();
      ctx.arc(impP.sx, impP.sy, (0.2 + prog * 0.85) * impP.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}
