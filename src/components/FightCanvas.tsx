import { Film, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../lib/sound';
import type { CombatEvent, Fighter, SafetyReport } from '../types';

interface FightCanvasProps {
  fighterA: Fighter;
  fighterB: Fighter;
  safetyA: SafetyReport | null;
  safetyB: SafetyReport | null;
  dominanceA: number;
  timeLeft: number;
  battleActive: boolean;
  winnerSide: 'A' | 'B' | null;
  kingStreakA: number;
  combatEvent: CombatEvent | null;
}

type WeaponArchetype = 'blade' | 'gunner' | 'titan';
type FighterAction = 'idle' | 'punch' | 'kick' | 'slash' | 'shoot' | 'super' | 'uppercut' | 'hit' | 'ko';

interface Pose {
  torsoLean: number; // radians (+ leans forward toward opponent)
  hipYOffset: number;
  headTilt: number;
  frontShoulder: number;
  frontElbow: number;
  backShoulder: number;
  backElbow: number;
  frontHip: number;
  frontKnee: number;
  backHip: number;
  backKnee: number;
  weaponAngle: number;
}

interface FighterRigState {
  x: number;
  targetX: number;
  hp: number;
  trailHp: number;
  action: FighterAction;
  actionTimer: number;
  actionDuration: number;
  hitFlash: number;
  hitColor: string;
  muzzleFlash: number;
  koProgress: number;
  pose: Pose;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  decay: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  sub?: string;
  color: string;
  scale: number;
  alpha: number;
}

interface TracerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetSide: 'A' | 'B';
  color: string;
  damage: number;
  amountText: string;
  showText: boolean;
  hit: boolean;
}

interface SlashArc {
  cx: number;
  cy: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  facing: 1 | -1;
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

interface BeamEffect {
  fromX: number;
  toX: number;
  y: number;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
  thickness: number;
}

interface Callout {
  text: string;
  sub: string;
  color: string;
  life: number;
  maxLife: number;
}

const LOGICAL_W = 760;
const LOGICAL_H = 312;
const GROUND_Y = 266;
const HOME_AX = 228;
const HOME_BX = LOGICAL_W - 228;

// Poses defined in fighter-local space where +X is forward (facing right); mirrored for Corner B
const POSES: Record<FighterAction, Pose> = {
  idle: {
    torsoLean: 0.14,
    hipYOffset: 0,
    headTilt: 0.04,
    frontShoulder: -0.55,
    frontElbow: -1.15,
    backShoulder: 0.45,
    backElbow: -1.25,
    frontHip: -0.32,
    frontKnee: 0.46,
    backHip: 0.42,
    backKnee: 0.28,
    weaponAngle: -0.45,
  },
  punch: {
    torsoLean: 0.34,
    hipYOffset: 4,
    headTilt: 0.08,
    frontShoulder: -1.52, // snapped straight forward!
    frontElbow: -0.06,
    backShoulder: 0.72,
    backElbow: -1.4,
    frontHip: -0.48,
    frontKnee: 0.56,
    backHip: 0.58,
    backKnee: 0.18,
    weaponAngle: -0.2,
  },
  kick: {
    torsoLean: -0.34, // leans back for high roundhouse kick
    hipYOffset: -6,
    headTilt: 0.18,
    frontShoulder: 0.42,
    frontElbow: -1.1,
    backShoulder: -0.4,
    backElbow: -0.9,
    frontHip: -1.68, // high flying leg extension!
    frontKnee: 0.08,
    backHip: 0.18,
    backKnee: 0.22,
    weaponAngle: 0.4,
  },
  slash: {
    torsoLean: 0.42,
    hipYOffset: 5,
    headTilt: 0.12,
    frontShoulder: -1.25, // sweeping katana follow-through
    frontElbow: -0.18,
    backShoulder: -0.95,
    backElbow: -0.45,
    frontHip: -0.56,
    frontKnee: 0.62,
    backHip: 0.68,
    backKnee: 0.16,
    weaponAngle: 0.35,
  },
  shoot: {
    torsoLean: 0.16,
    hipYOffset: 5,
    headTilt: 0.04,
    frontShoulder: -1.52, // weapon locked dead-level at opponent
    frontElbow: -0.05,
    backShoulder: -1.18,
    backElbow: -0.55,
    frontHip: -0.4,
    frontKnee: 0.52,
    backHip: 0.48,
    backKnee: 0.3,
    weaponAngle: 0,
  },
  super: {
    torsoLean: 0.24,
    hipYOffset: -12, // levitating power surge
    headTilt: -0.08,
    frontShoulder: -1.48,
    frontElbow: -0.08,
    backShoulder: -1.35,
    backElbow: -0.15,
    frontHip: -0.25,
    frontKnee: 0.55,
    backHip: 0.35,
    backKnee: 0.45,
    weaponAngle: 0,
  },
  uppercut: {
    torsoLean: -0.1,
    hipYOffset: -22, // dragon uppercut jump!
    headTilt: -0.22,
    frontShoulder: -2.45, // skyward punch!
    frontElbow: -0.25,
    backShoulder: 0.85,
    backElbow: -1.2,
    frontHip: -0.7,
    frontKnee: 1.05,
    backHip: 0.32,
    backKnee: 0.2,
    weaponAngle: -1.1,
  },
  hit: {
    torsoLean: -0.36,
    hipYOffset: 3,
    headTilt: -0.42,
    frontShoulder: -0.2,
    frontElbow: -0.55,
    backShoulder: 0.85,
    backElbow: -0.45,
    frontHip: -0.18,
    frontKnee: 0.32,
    backHip: 0.46,
    backKnee: 0.45,
    weaponAngle: 0.6,
  },
  ko: {
    torsoLean: -1.48,
    hipYOffset: 44,
    headTilt: -0.3,
    frontShoulder: 0.35,
    frontElbow: -0.2,
    backShoulder: 1.2,
    backElbow: -0.25,
    frontHip: 0.15,
    frontKnee: 0.22,
    backHip: 0.45,
    backKnee: 0.3,
    weaponAngle: 1.1,
  },
};

function clonePose(p: Pose): Pose {
  return { ...p };
}

function lerpPose(cur: Pose, target: Pose, speed: number) {
  (Object.keys(cur) as Array<keyof Pose>).forEach((k) => {
    cur[k] += (target[k] - cur[k]) * speed;
  });
}

function pickArchetypes(fA: Fighter, fB: Fighter, sA: SafetyReport | null, sB: SafetyReport | null): [WeaponArchetype, WeaponArchetype] {
  const choose = (f: Fighter, s: SafetyReport | null, fallback: WeaponArchetype): WeaponArchetype => {
    if ((s?.score ?? 65) >= 82 && f.stats.def >= f.stats.atk && f.stats.def >= f.stats.spd) return 'titan';
    if (f.stats.spd > f.stats.atk + 3) return 'gunner';
    if (f.stats.atk >= f.stats.spd) return 'blade';
    return fallback;
  };
  const a = choose(fA, sA, 'blade');
  let b = choose(fB, sB, 'gunner');
  // Guarantee visual contrast (Blade vs Gunner / Titan) when both match identically
  if (a === b) {
    b = a === 'blade' ? 'gunner' : 'blade';
  }
  return [a, b];
}

function drawLimbCapsule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  fill: string,
  stroke?: string,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
  ctx.arc(x2, y2, r2, Math.atan2(ny, nx), Math.atan2(-ny, -nx));
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
  ctx.arc(x1, y1, r1, Math.atan2(-ny, -nx), Math.atan2(ny, nx));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawCyberFighter(
  ctx: CanvasRenderingContext2D,
  rig: FighterRigState,
  facing: 1 | -1,
  accent: string,
  archetype: WeaponArchetype,
  symbol: string,
  img: HTMLImageElement | null,
  safety: SafetyReport | null,
  now: number,
) {
  const p = rig.pose;
  const bob = rig.action === 'idle' ? Math.sin(now * 0.006 + (facing === 1 ? 0 : 1.7)) * 3.2 : 0;

  ctx.save();
  ctx.translate(rig.x, GROUND_Y);

  // Ground contact shadow
  ctx.fillStyle = rig.action === 'ko' ? 'rgba(248,113,113,0.16)' : `${accent}24`;
  ctx.beginPath();
  ctx.ellipse(rig.action === 'ko' ? -facing * 26 : 0, 2, rig.action === 'ko' ? 54 : 34, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mirror horizontally for right-side fighter so local +X always faces the opponent
  ctx.scale(facing, 1);

  // If knocked out, rotate the entire collapsed warrior onto the arena mat smoothly
  const hipX = 0;
  const hipY = -52 + p.hipYOffset + bob;

  // Compute skeleton joints in local coordinates
  const torsoLen = 38;
  const shoulderX = hipX + Math.sin(p.torsoLean) * torsoLen;
  const shoulderY = hipY - Math.cos(p.torsoLean) * torsoLen;

  const neckX = shoulderX + Math.sin(p.torsoLean * 0.8) * 9;
  const neckY = shoulderY - Math.cos(p.torsoLean * 0.8) * 9;
  const headX = neckX + Math.sin(p.headTilt) * 6;
  const headY = neckY - 12;

  const thighLen = 28;
  const shinLen = 27;
  const upperArmLen = 23;
  const foreArmLen = 22;

  // Legs (angles measured downward from +Y)
  const backKneeX = hipX - 5 + Math.sin(p.backHip) * thighLen;
  const backKneeY = hipY + Math.cos(p.backHip) * thighLen;
  const backFootX = backKneeX + Math.sin(p.backHip - p.backKnee) * shinLen;
  const backFootY = Math.min(0, backKneeY + Math.cos(p.backHip - p.backKnee) * shinLen);

  const frontKneeX = hipX + 5 + Math.sin(-p.frontHip) * thighLen;
  const frontKneeY = hipY + Math.cos(-p.frontHip) * thighLen;
  const frontFootX = frontKneeX + Math.sin(-p.frontHip - p.frontKnee) * shinLen;
  const frontFootY = Math.min(0, frontKneeY + Math.cos(-p.frontHip - p.frontKnee) * shinLen);

  // Arms (angles measured from downward +Y; negative swings forward/up toward opponent!)
  const backElbowX = shoulderX - 6 + Math.sin(-p.backShoulder) * upperArmLen;
  const backElbowY = shoulderY + Math.cos(-p.backShoulder) * upperArmLen;
  const backHandX = backElbowX + Math.sin(-p.backShoulder - p.backElbow) * foreArmLen;
  const backHandY = backElbowY + Math.cos(-p.backShoulder - p.backElbow) * foreArmLen;

  const frontElbowX = shoulderX + 6 + Math.sin(-p.frontShoulder) * upperArmLen;
  const frontElbowY = shoulderY + Math.cos(-p.frontShoulder) * upperArmLen;
  const frontHandX = frontElbowX + Math.sin(-p.frontShoulder - p.frontElbow) * foreArmLen;
  const frontHandY = frontElbowY + Math.cos(-p.frontShoulder - p.frontElbow) * foreArmLen;

  const armorDark = '#151923';
  const armorMid = '#222836';
  const armorBack = '#10131b';
  const rim = rig.hitFlash > 0.15 ? rig.hitColor : accent;

  // Rug-Guard Energy Aura (behind/around fighter)
  const shieldSafe = (safety?.score ?? 70) >= 70;
  const shieldVuln = safety !== null && safety.score < 50;
  if (rig.action !== 'ko' && shieldSafe) {
    ctx.save();
    ctx.strokeStyle = `${accent}66`;
    ctx.lineWidth = 1.6;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(shoulderX + 26, shoulderY + 12, 42, -0.85, 0.85);
    ctx.stroke();
    ctx.restore();
  } else if (rig.action !== 'ko' && shieldVuln) {
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = `rgba(248, 113, 113, ${0.4 + Math.sin(now * 0.018) * 0.25})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(shoulderX, shoulderY + 16, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 1. Flowing Cyber Energy Scarf trailing behind neck
  ctx.save();
  const wave1 = Math.sin(now * 0.011 + facing) * 8;
  const wave2 = Math.cos(now * 0.014) * 11;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.shadowColor = accent;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(neckX - 3, neckY + 2);
  ctx.quadraticCurveTo(neckX - 24, neckY + 4 + wave1, neckX - 46, neckY + 14 + wave2);
  ctx.stroke();
  ctx.restore();

  // 2. Back Arm & Back Leg (slightly darker depth)
  drawLimbCapsule(ctx, shoulderX - 5, shoulderY + 2, backElbowX, backElbowY, 6.2, 5.2, armorBack, 'rgba(255,255,255,0.08)');
  drawLimbCapsule(ctx, backElbowX, backElbowY, backHandX, backHandY, 5.2, 4.8, armorBack, `${rim}55`);
  drawLimbCapsule(ctx, hipX - 4, hipY, backKneeX, backKneeY, 7.8, 6.2, armorBack, 'rgba(255,255,255,0.08)');
  drawLimbCapsule(ctx, backKneeX, backKneeY, backFootX, backFootY, 6.2, 5.2, armorBack, `${rim}44`);
  // Back combat boot
  ctx.fillStyle = '#0e1118';
  ctx.beginPath();
  ctx.roundRect(backFootX - 5, backFootY - 6, 15, 7, 3);
  ctx.fill();

  // 3. Sculpted Armored Torso (broad chest -> tapered athletic waist)
  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(p.torsoLean);
  ctx.beginPath();
  ctx.moveTo(-12, -torsoLen - 2);
  ctx.lineTo(13, -torsoLen - 2);
  ctx.lineTo(9, 4);
  ctx.lineTo(-9, 4);
  ctx.closePath();
  const chestGrad = ctx.createLinearGradient(-12, -torsoLen, 14, 0);
  chestGrad.addColorStop(0, '#2a3142');
  chestGrad.addColorStop(1, armorDark);
  ctx.fillStyle = chestGrad;
  ctx.fill();
  ctx.strokeStyle = `${rim}88`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Glowing Chest Core Emblem
  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(3, -torsoLen + 14, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Belt accent
  ctx.fillStyle = accent;
  ctx.fillRect(-9, -4, 18, 3);
  ctx.restore();

  // 4. Front Leg (athletic armored thigh + shin greave + neon boot edge)
  drawLimbCapsule(ctx, hipX + 4, hipY, frontKneeX, frontKneeY, 8.2, 6.6, armorMid, 'rgba(255,255,255,0.14)');
  drawLimbCapsule(ctx, frontKneeX, frontKneeY, frontFootX, frontFootY, 6.6, 5.4, armorMid, `${rim}88`);
  // Glowing kick arc boot highlight
  ctx.save();
  ctx.fillStyle = rig.action === 'kick' ? accent : '#1a1f2c';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  if (rig.action === 'kick') {
    ctx.shadowColor = accent;
    ctx.shadowBlur = 16;
  }
  ctx.beginPath();
  ctx.roundRect(frontFootX - 5, frontFootY - 6, 17, 7.5, 3.5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 5. Cyber-Helmet Head + Glowing Visor
  ctx.save();
  ctx.translate(headX, headY);
  ctx.rotate(p.headTilt);

  // Helmet silhouette
  const headGrad = ctx.createLinearGradient(-11, -13, 12, 12);
  headGrad.addColorStop(0, '#31394d');
  headGrad.addColorStop(1, '#12151e');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `${rim}aa`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Angular glowing combat visor slit (facing +X)
  ctx.fillStyle = rig.action === 'ko' ? '#f87171' : accent;
  ctx.shadowColor = rig.action === 'ko' ? '#f87171' : accent;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(1, -4.5);
  ctx.lineTo(12.2, -2.5);
  ctx.lineTo(11.4, 2.2);
  ctx.lineTo(1, 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 6. Front Arm + Shoulder Pauldron + Equipped Weapon (Katana / Plasma Gun / Riot Shield + Gauntlet)
  drawLimbCapsule(ctx, shoulderX + 4, shoulderY + 2, frontElbowX, frontElbowY, 6.8, 5.6, armorMid, 'rgba(255,255,255,0.16)');
  // Shoulder pauldron
  ctx.fillStyle = '#2d3548';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(shoulderX + 4, shoulderY + 2, 8.2, Math.PI * 0.95, Math.PI * 2.15);
  ctx.fill();
  ctx.stroke();

  drawLimbCapsule(ctx, frontElbowX, frontElbowY, frontHandX, frontHandY, 5.6, 5.2, armorMid, `${rim}99`);

  // Glowing Combat Fist / Gauntlet
  ctx.save();
  const fistR = archetype === 'titan' ? 7.8 : 5.8;
  ctx.fillStyle = rig.action === 'punch' || rig.action === 'uppercut' ? '#fef08a' : accent;
  ctx.shadowColor = rig.action === 'uppercut' ? '#fbbf24' : accent;
  ctx.shadowBlur = rig.action === 'punch' || rig.action === 'uppercut' ? 18 : 8;
  ctx.beginPath();
  ctx.arc(frontHandX, frontHandY, fistR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Render Equipped Weapon in Hand!
  const armDir = Math.atan2(frontHandY - frontElbowY, frontHandX - frontElbowX);
  ctx.save();
  ctx.translate(frontHandX, frontHandY);
  ctx.rotate(armDir + p.weaponAngle);

  if (archetype === 'blade') {
    // Sleek Curved Cyber-Katana!
    ctx.fillStyle = '#1f2430';
    ctx.fillRect(-10, -2.2, 12, 4.4); // hilt
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(1, -5.5, 3, 11); // tsuba guard

    ctx.shadowColor = accent;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(4, -2.2);
    ctx.quadraticCurveTo(32, -5.5, 58, -1.5);
    ctx.lineTo(52, 2.2);
    ctx.quadraticCurveTo(28, -0.4, 4, 2.2);
    ctx.closePath();
    const bladeGrad = ctx.createLinearGradient(4, 0, 58, 0);
    bladeGrad.addColorStop(0, '#e2e8f0');
    bladeGrad.addColorStop(0.55, accent);
    bladeGrad.addColorStop(1, '#ffffff');
    ctx.fillStyle = bladeGrad;
    ctx.fill();
  } else if (archetype === 'gunner') {
    // Cyber Plasma Carbine / Blaster Pistol!
    ctx.fillStyle = '#1b202c';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-4, -5.5, 28, 9, 2.5);
    ctx.fill();
    ctx.stroke();

    // Glowing plasma barrel strip
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10;
    ctx.fillRect(4, -3, 19, 3);

    // Grip
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#11151e';
    ctx.fillRect(-2, 3, 7, 9);

    // Blazing muzzle flash when firing!
    if (rig.muzzleFlash > 0.08) {
      ctx.save();
      ctx.globalAlpha = rig.muzzleFlash;
      ctx.fillStyle = '#fef08a';
      ctx.shadowColor = accent;
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.moveTo(24, -1);
      ctx.lineTo(44, -9);
      ctx.lineTo(36, -1);
      ctx.lineTo(48, 0);
      ctx.lineTo(36, 2);
      ctx.lineTo(43, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else {
    // Titan Hex Riot Shield on forearm
    ctx.shadowColor = accent;
    ctx.shadowBlur = 14;
    ctx.fillStyle = `${accent}26`;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(8, -22);
    ctx.lineTo(17, -14);
    ctx.lineTo(17, 14);
    ctx.lineTo(8, 22);
    ctx.lineTo(2, 14);
    ctx.lineTo(2, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Hit Flash overlay pulse on torso/head
  if (rig.hitFlash > 0.05) {
    ctx.save();
    ctx.globalAlpha = rig.hitFlash * 0.55;
    ctx.fillStyle = rig.hitColor;
    ctx.beginPath();
    ctx.arc(shoulderX, shoulderY + 12, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // undo facing mirror

  // 7. Holographic Floating Token Crest right above the warrior's head (un-mirrored so text/logo reads cleanly!)
  const badgeX = rig.x;
  const badgeY = GROUND_Y + headY - 30;
  ctx.save();
  ctx.fillStyle = '#0d1017';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.8;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  if (img && img.complete && img.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 12, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, badgeX - 12, badgeY - 12, 24, 24);
    ctx.restore();
  } else {
    ctx.fillStyle = '#f5f6f7';
    ctx.font = '700 9px "Geist Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol.slice(0, 4), badgeX, badgeY + 0.5);
  }
  ctx.restore();
}

export function FightCanvas({
  fighterA,
  fighterB,
  safetyA,
  safetyB,
  dominanceA,
  timeLeft,
  battleActive,
  winnerSide,
  kingStreakA,
  combatEvent,
}: FightCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recNotice, setRecNotice] = useState<string | null>(null);

  const propsRef = useRef({
    fighterA,
    fighterB,
    safetyA,
    safetyB,
    dominanceA,
    timeLeft,
    battleActive,
    winnerSide,
    kingStreakA,
  });
  propsRef.current = {
    fighterA,
    fighterB,
    safetyA,
    safetyB,
    dominanceA,
    timeLeft,
    battleActive,
    winnerSide,
    kingStreakA,
  };

  // Safe CORS token logo cache (never taints canvas for 5s CLIP recording!)
  const imgARef = useRef<HTMLImageElement | null>(null);
  const imgBRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    imgARef.current = null;
    if (!fighterA.imageUrl) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgARef.current = img;
    };
    img.onerror = () => {
      imgARef.current = null;
    };
    img.src = fighterA.imageUrl;
  }, [fighterA.imageUrl]);

  useEffect(() => {
    imgBRef.current = null;
    if (!fighterB.imageUrl) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgBRef.current = img;
    };
    img.onerror = () => {
      imgBRef.current = null;
    };
    img.src = fighterB.imageUrl;
  }, [fighterB.imageUrl]);

  const worldRef = useRef({
    A: {
      x: HOME_AX,
      targetX: HOME_AX,
      hp: 50,
      trailHp: 50,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 0,
      hitFlash: 0,
      hitColor: '#ffffff',
      muzzleFlash: 0,
      koProgress: 0,
      pose: clonePose(POSES.idle),
    } as FighterRigState,
    B: {
      x: HOME_BX,
      targetX: HOME_BX,
      hp: 50,
      trailHp: 50,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 0,
      hitFlash: 0,
      hitColor: '#ffffff',
      muzzleFlash: 0,
      koProgress: 0,
      pose: clonePose(POSES.idle),
    } as FighterRigState,
    particles: [] as Particle[],
    texts: [] as FloatingText[],
    bullets: [] as TracerBullet[],
    arcs: [] as SlashArc[],
    beams: [] as BeamEffect[],
    callout: null as Callout | null,
    shake: 0,
    koFlash: 0,
    lastActionAt: 0,
    lastSeq: -1,
    moveCounter: 0,
  });

  // Reset rigs on fighter change or new live round
  useEffect(() => {
    const w = worldRef.current;
    w.A.action = 'idle';
    w.A.actionTimer = 0;
    w.A.targetX = HOME_AX;
    w.A.koProgress = 0;
    w.B.action = 'idle';
    w.B.actionTimer = 0;
    w.B.targetX = HOME_BX;
    w.B.koProgress = 0;
    w.bullets = [];
    w.arcs = [];
    w.beams = [];
    w.callout = null;
  }, [fighterA.id, fighterB.id, battleActive]);

  const spawnSparks = (x: number, y: number, color: string, count: number, speed = 5.5) => {
    const w = worldRef.current;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 0.9) * speed;
      w.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.4,
        radius: 1.4 + Math.random() * 2.5,
        color,
        alpha: 1,
        decay: 0.024 + Math.random() * 0.025,
      });
    }
  };

  // Trigger Martial Arts / Weapon Move
  const executeCombatMove = (
    attackerSide: 'A' | 'B',
    move: 'punch' | 'kick' | 'slash' | 'shoot' | 'super' | 'uppercut' | 'sell',
    damage: number,
    amountText: string,
    combo = 1,
    label?: string,
    playSfx = false,
  ) => {
    const w = worldRef.current;
    const defenderSide: 'A' | 'B' = attackerSide === 'A' ? 'B' : 'A';
    const atk = w[attackerSide];
    const def = w[defenderSide];
    if (atk.action === 'ko' || def.action === 'ko') return;

    const dir: 1 | -1 = attackerSide === 'A' ? 1 : -1;
    const accent = attackerSide === 'A' ? '#4ade80' : '#38bdf8';

    if (move === 'sell') {
      atk.action = 'hit';
      atk.actionTimer = 22;
      atk.actionDuration = 22;
      atk.targetX = (attackerSide === 'A' ? HOME_AX : HOME_BX) - dir * 24;
      atk.hitFlash = 0.85;
      atk.hitColor = '#f87171';
      spawnSparks(atk.x, GROUND_Y - 76, '#f87171', 12, 4.5);
      w.texts.push({
        x: atk.x,
        y: GROUND_Y - 122,
        vy: -0.95,
        text: `-${damage} HP`,
        sub: `SELL ${amountText}`,
        color: '#f87171',
        scale: 0.94,
        alpha: 1,
      });
      return;
    }

    if (move === 'shoot') {
      // Tactical plasma gun burst!
      atk.action = 'shoot';
      atk.actionTimer = 24;
      atk.actionDuration = 24;
      atk.targetX = (attackerSide === 'A' ? HOME_AX : HOME_BX) - dir * 8;
      atk.muzzleFlash = 1;
      if (playSfx) soundEngine.playGunshot();

      // Fire 3 rapid glowing tracer bullets across the ring
      [0, 1, 2].forEach((idx) => {
        w.bullets.push({
          x: atk.x + dir * (44 - idx * 24),
          y: GROUND_Y - 82 + (idx - 1) * 6,
          vx: dir * 17,
          vy: (idx - 1) * 0.25,
          targetX: def.x - dir * 10,
          targetSide: defenderSide,
          color: accent,
          damage,
          amountText,
          showText: idx === 1,
          hit: false,
        });
      });
      return;
    }

    if (move === 'super') {
      // Whale Crit Plasma Cannon / Blade Super Beam!
      atk.action = 'super';
      atk.actionTimer = 34;
      atk.actionDuration = 34;
      atk.targetX = (attackerSide === 'A' ? HOME_AX : HOME_BX) + dir * 26;
      def.action = 'hit';
      def.actionTimer = 28;
      def.actionDuration = 28;
      def.targetX = (defenderSide === 'A' ? HOME_AX : HOME_BX) + dir * 36;
      def.hitFlash = 1;
      def.hitColor = '#ffffff';
      w.shake = 13;

      w.beams.push({
        fromX: atk.x + dir * 36,
        toX: def.x,
        y: GROUND_Y - 82,
        color: accent,
        coreColor: '#ffffff',
        life: 30,
        maxLife: 30,
        thickness: 22,
      });
      spawnSparks(def.x, GROUND_Y - 82, accent, 30, 7.5);
      w.texts.push({
        x: def.x,
        y: GROUND_Y - 126,
        vy: -1.1,
        text: `-${damage} HP CRIT`,
        sub: `BUY ${amountText}`,
        color: accent,
        scale: 1.2,
        alpha: 1,
      });
      w.callout = {
        text: '⚡ WHALE CRIT!',
        sub: label || `${amountText} SUPER BEAM`,
        color: accent,
        life: 90,
        maxLife: 90,
      };
      return;
    }

    if (move === 'uppercut') {
      // Gold Jupiter Swap Player Strike: Teleport Uppercut + Gold Hyper Beam!
      atk.x = def.x - dir * 68;
      atk.targetX = def.x - dir * 56;
      atk.action = 'uppercut';
      atk.actionTimer = 36;
      atk.actionDuration = 36;
      def.action = 'hit';
      def.actionTimer = 32;
      def.actionDuration = 32;
      def.targetX = (defenderSide === 'A' ? HOME_AX : HOME_BX) + dir * 48;
      def.hitFlash = 1;
      def.hitColor = '#fef08a';
      w.shake = 15;

      w.beams.push({
        fromX: atk.x + dir * 20,
        toX: def.x + dir * 18,
        y: GROUND_Y - 94,
        color: '#fbbf24',
        coreColor: '#fef9c3',
        life: 34,
        maxLife: 34,
        thickness: 26,
      });
      w.arcs.push({
        cx: def.x - dir * 16,
        cy: GROUND_Y - 86,
        radius: 56,
        startAngle: -1.5,
        endAngle: 0.7,
        facing: dir,
        color: '#fbbf24',
        life: 1,
        maxLife: 1,
        width: 7,
      });
      spawnSparks(def.x, GROUND_Y - 88, '#fbbf24', 36, 8.5);
      w.texts.push({
        x: def.x,
        y: GROUND_Y - 134,
        vy: -1.15,
        text: `-${damage} HP`,
        sub: `⚡ ${amountText} STRIKE`,
        color: '#fbbf24',
        scale: 1.28,
        alpha: 1,
      });
      w.callout = {
        text: '⚡ PLAYER STRIKE!',
        sub: label || `${amountText} JUPITER FINISHER`,
        color: '#fbbf24',
        life: 110,
        maxLife: 110,
      };
      return;
    }

    // Melee Dash Attacks: Punch, High Kick, or Katana Slash!
    const strikeX = def.x - dir * (move === 'slash' ? 76 : 64);
    atk.targetX = strikeX;
    atk.action = move;
    atk.actionTimer = move === 'slash' ? 24 : 20;
    atk.actionDuration = atk.actionTimer;

    // Immediate crisp impact on defender
    def.action = 'hit';
    def.actionTimer = 18;
    def.actionDuration = 18;
    def.targetX = (defenderSide === 'A' ? HOME_AX : HOME_BX) + dir * 22;
    def.hitFlash = 0.9;
    def.hitColor = '#ffffff';
    w.shake = Math.max(w.shake, move === 'slash' ? 7 : 5);

    if (playSfx) {
      if (move === 'slash') soundEngine.playSlash(attackerSide, combo);
      else soundEngine.playPunchKick(move === 'kick');
    }

    const impactY = move === 'kick' ? GROUND_Y - 96 : GROUND_Y - 82;
    if (move === 'slash' || move === 'kick') {
      w.arcs.push({
        cx: def.x - dir * 18,
        cy: impactY,
        radius: move === 'slash' ? 54 : 42,
        startAngle: move === 'slash' ? -1.35 : -0.9,
        endAngle: move === 'slash' ? 0.95 : 0.75,
        facing: dir,
        color: accent,
        life: 1,
        maxLife: 1,
        width: move === 'slash' ? 6 : 4.5,
      });
    }
    spawnSparks(def.x - dir * 12, impactY, accent, move === 'slash' ? 18 : 13, 5.8);

    if (amountText !== 'FLOW') {
      const tag = move === 'punch' ? 'JAB' : move === 'kick' ? 'KICK' : 'SLASH';
      w.texts.push({
        x: def.x,
        y: GROUND_Y - 124,
        vy: -0.95,
        text: combo > 1 ? `-${damage} HP · ×${combo}` : `-${damage} HP`,
        sub: `${tag} · ${amountText}`,
        color: accent,
        scale: combo > 1 ? 1.08 : 0.95,
        alpha: 1,
      });
    }
  };

  // Trigger Mortal Kombat K.O. Finisher when winnerSide locks in!
  useEffect(() => {
    if (!winnerSide) return;
    const w = worldRef.current;
    const loserSide: 'A' | 'B' = winnerSide === 'A' ? 'B' : 'A';
    const winner = w[winnerSide];
    const loser = w[loserSide];
    if (loser.action === 'ko') return;

    const dir: 1 | -1 = winnerSide === 'A' ? 1 : -1;
    const winSym = winnerSide === 'A' ? fighterA.symbol : fighterB.symbol;
    const winPct = winnerSide === 'A' ? Math.round(dominanceA) : 100 - Math.round(dominanceA);
    const accent = winnerSide === 'A' ? '#4ade80' : '#38bdf8';

    // Dash-through final slash / uppercut knocking the opponent flat!
    winner.targetX = loser.x - dir * 68;
    winner.action = 'slash';
    winner.actionTimer = 38;
    winner.actionDuration = 38;

    loser.action = 'ko';
    loser.actionTimer = 9999;
    loser.targetX = (loserSide === 'A' ? HOME_AX : HOME_BX) + dir * 56;
    loser.hitFlash = 1;
    loser.hitColor = '#ffffff';

    w.shake = 18;
    w.koFlash = 0.85;
    w.arcs.push({
      cx: loser.x,
      cy: GROUND_Y - 82,
      radius: 74,
      startAngle: -1.6,
      endAngle: 1.1,
      facing: dir,
      color: '#fef08a',
      life: 1,
      maxLife: 1,
      width: 8,
    });
    spawnSparks(loser.x, GROUND_Y - 76, '#fef08a', 36, 8.8);
    spawnSparks(loser.x, GROUND_Y - 76, '#f87171', 24, 6.2);

    w.callout = {
      text: 'K.O. — FINISHED!',
      sub: `$${winSym} WINS ${winPct}–${100 - winPct}`,
      color: accent,
      life: 240,
      maxLife: 240,
    };
  }, [winnerSide, fighterA.symbol, fighterB.symbol, dominanceA]);

  // Process incoming live CoinGecko DEX trades & Jupiter Player Strikes
  useEffect(() => {
    if (!combatEvent) return;
    const w = worldRef.current;
    if (combatEvent.seq === w.lastSeq) return;
    w.lastSeq = combatEvent.seq;
    w.lastActionAt = performance.now();

    const [archA, archB] = pickArchetypes(fighterA, fighterB, safetyA, safetyB);
    const arch = combatEvent.side === 'A' ? archA : archB;

    if (combatEvent.kind === 'player_strike') {
      executeCombatMove(combatEvent.side, 'uppercut', combatEvent.damage, combatEvent.amountText, 1, combatEvent.label);
      return;
    }
    if (combatEvent.kind === 'whale_buy') {
      executeCombatMove(combatEvent.side, 'super', combatEvent.damage, combatEvent.amountText, combatEvent.combo, combatEvent.label);
      return;
    }
    if (combatEvent.kind === 'sell' || combatEvent.kind === 'whale_sell') {
      executeCombatMove(combatEvent.side, 'sell', combatEvent.damage, combatEvent.amountText);
      return;
    }

    // Rotate cleanly between martial arts & weapon strikes so every buy looks dynamic!
    w.moveCounter += 1;
    const cycle = w.moveCounter % 3;
    let move: 'punch' | 'kick' | 'slash' | 'shoot' = 'punch';
    if (cycle === 0) move = arch === 'gunner' ? 'shoot' : 'slash';
    else if (cycle === 1) move = 'kick';
    else move = 'punch';

    executeCombatMove(combatEvent.side, move, combatEvent.damage, combatEvent.amountText, combatEvent.combo || 1, undefined, true);
  }, [combatEvent, fighterA, fighterB, safetyA, safetyB]);

  // Main 60fps Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = LOGICAL_W * dpr;
    canvas.height = LOGICAL_H * dpr;

    let rafId = 0;

    const render = (now: number) => {
      const {
        fighterA: fA,
        fighterB: fB,
        safetyA: sA,
        safetyB: sB,
        dominanceA: domA,
        timeLeft: tLeft,
        battleActive: active,
        winnerSide: winSide,
        kingStreakA: streakA,
      } = propsRef.current;
      const w = worldRef.current;
      const [archA, archB] = pickArchetypes(fA, fB, sA, sB);

      // Keep active Kombat exchange lively between 6s CoinGecko polls with martial-arts skirmishes
      if (active && !winSide && now - w.lastActionAt > 1950) {
        w.lastActionAt = now;
        const side: 'A' | 'B' = Math.random() * 100 < domA ? 'A' : 'B';
        const arch = side === 'A' ? archA : archB;
        w.moveCounter += 1;
        const pick = w.moveCounter % 4;
        const move: 'punch' | 'kick' | 'slash' | 'shoot' =
          pick === 0 ? (arch === 'gunner' ? 'shoot' : 'slash') : pick === 1 ? 'kick' : pick === 2 ? 'punch' : arch === 'gunner' ? 'shoot' : 'slash';
        executeCombatMove(side, move, 6, 'FLOW', 1, undefined, false);
      }

      // Smooth HP interpolation
      const targetHpA = winSide === 'B' ? 0 : Math.max(8, Math.min(100, domA));
      const targetHpB = winSide === 'A' ? 0 : Math.max(8, Math.min(100, 100 - domA));
      w.A.hp += (targetHpA - w.A.hp) * 0.08;
      w.B.hp += (targetHpB - w.B.hp) * 0.08;
      w.A.trailHp += (w.A.hp - w.A.trailHp) * 0.025;
      w.B.trailHp += (w.B.hp - w.B.trailHp) * 0.025;

      // Update fighter action timers, movement & smooth joint pose interpolation
      (['A', 'B'] as const).forEach((side) => {
        const rig = w[side];
        const homeX = side === 'A' ? HOME_AX : HOME_BX;
        if (rig.action !== 'ko') {
          if (rig.actionTimer > 0) {
            rig.actionTimer -= 1;
            if (rig.actionTimer <= 0) {
              rig.action = 'idle';
              rig.targetX = homeX;
            }
          } else {
            // Subtle boxing footwork sway while guarding
            rig.targetX = homeX + Math.sin(now * 0.003 + (side === 'A' ? 0 : 2.1)) * 10;
          }
        } else {
          rig.koProgress = Math.min(1, rig.koProgress + 0.045);
        }

        rig.x += (rig.targetX - rig.x) * (rig.action === 'idle' ? 0.12 : 0.24);
        rig.hitFlash *= 0.84;
        rig.muzzleFlash *= 0.72;
        lerpPose(rig.pose, POSES[rig.action], rig.action === 'idle' ? 0.16 : 0.34);
      });

      w.shake *= 0.86;
      w.koFlash *= 0.9;

      // Transform & camera shake
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sx = w.shake > 0.3 ? (Math.random() - 0.5) * w.shake : 0;
      const sy = w.shake > 0.3 ? (Math.random() - 0.5) * w.shake : 0;
      ctx.translate(sx, sy);

      // 1. Obsidian Cyber-Dojo Arena Background
      const bg = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      bg.addColorStop(0, '#090b11');
      bg.addColorStop(0.7, '#06070b');
      bg.addColorStop(1, '#0d1018');
      ctx.fillStyle = bg;
      ctx.fillRect(-20, -20, LOGICAL_W + 40, LOGICAL_H + 40);

      // Emerald & Cyan ambient fighter spotlights
      const spotA = ctx.createRadialGradient(w.A.x, GROUND_Y - 70, 12, w.A.x, GROUND_Y - 70, 220);
      spotA.addColorStop(0, 'rgba(74, 222, 128, 0.15)');
      spotA.addColorStop(1, 'rgba(74, 222, 128, 0)');
      ctx.fillStyle = spotA;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      const spotB = ctx.createRadialGradient(w.B.x, GROUND_Y - 70, 12, w.B.x, GROUND_Y - 70, 220);
      spotB.addColorStop(0, 'rgba(56, 189, 248, 0.15)');
      spotB.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = spotB;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Perspective neon combat mat floor
      const horizonY = 234;
      ctx.strokeStyle = 'rgba(255,255,255,0.065)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 3; i++) {
        const y = horizonY + i * 24;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(LOGICAL_W, y);
        ctx.stroke();
      }
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(LOGICAL_W / 2 + i * 48, horizonY);
        ctx.lineTo(LOGICAL_W / 2 + i * 116, LOGICAL_H);
        ctx.stroke();
      }

      // Faint VS arena watermark
      ctx.fillStyle = 'rgba(255,255,255,0.032)';
      ctx.font = '800 76px "Geist", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('VS', LOGICAL_W / 2, 166);

      // 2. Top Mortal Kombat HP HUD
      const barW = 286;
      const barH = 14;
      const barY = 28;
      const barAX = 26;
      const barBX = LOGICAL_W - 26 - barW;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#f5f6f7';
      ctx.font = '700 13px "Geist Mono", monospace';
      ctx.fillText(streakA > 0 ? `$${fA.symbol}  👑 ×${streakA}` : `$${fA.symbol}`, barAX, 21);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#4ade80';
      ctx.font = '700 11px "Geist Mono", monospace';
      ctx.fillText(`${Math.round(w.A.hp)} HP`, barAX + barW, 21);

      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.roundRect(barAX, barY, barW, barH, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.roundRect(barAX, barY, Math.max(0, (w.A.trailHp / 100) * barW), barH, 7);
      ctx.fill();
      const gradA = ctx.createLinearGradient(barAX, 0, barAX + barW, 0);
      gradA.addColorStop(0, '#22c55e');
      gradA.addColorStop(1, '#7ef04e');
      ctx.fillStyle = gradA;
      ctx.beginPath();
      ctx.roundRect(barAX, barY, Math.max(0, (w.A.hp / 100) * barW), barH, 7);
      ctx.fill();

      ctx.textAlign = 'right';
      ctx.fillStyle = '#f5f6f7';
      ctx.font = '700 13px "Geist Mono", monospace';
      ctx.fillText(`$${fB.symbol}`, barBX + barW, 21);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 11px "Geist Mono", monospace';
      ctx.fillText(`${Math.round(w.B.hp)} HP`, barBX, 21);

      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.roundRect(barBX, barY, barW, barH, 7);
      ctx.fill();
      const trailBW = Math.max(0, (w.B.trailHp / 100) * barW);
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.roundRect(barBX + barW - trailBW, barY, trailBW, barH, 7);
      ctx.fill();
      const hpBW = Math.max(0, (w.B.hp / 100) * barW);
      const gradB = ctx.createLinearGradient(barBX, 0, barBX + barW, 0);
      gradB.addColorStop(0, '#38bdf8');
      gradB.addColorStop(1, '#0284c7');
      ctx.fillStyle = gradB;
      ctx.beginPath();
      ctx.roundRect(barBX + barW - hpBW, barY, hpBW, barH, 7);
      ctx.fill();

      // Center Timer Badge
      ctx.save();
      ctx.fillStyle = '#11141c';
      ctx.strokeStyle = winSide ? '#fbbf24' : active ? 'rgba(126,240,78,0.55)' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(LOGICAL_W / 2 - 38, 14, 76, 34, 11);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = winSide ? '#fbbf24' : '#f5f6f7';
      ctx.font = '700 15px "Geist Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const mm = String(Math.floor(tLeft / 60)).padStart(2, '0');
      const ss = String(tLeft % 60).padStart(2, '0');
      ctx.fillText(winSide ? 'K.O.' : `${mm}:${ss}`, LOGICAL_W / 2, 32);
      ctx.restore();

      // 3. Super / Hyper Beams
      w.beams = w.beams.filter((b) => b.life > 0);
      for (const b of w.beams) {
        const alpha = b.life / b.maxLife;
        const h = b.thickness * (0.45 + alpha * 0.65);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = h;
        ctx.lineCap = 'round';
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 26;
        ctx.beginPath();
        ctx.moveTo(b.fromX, b.y);
        ctx.lineTo(b.toX, b.y);
        ctx.stroke();

        ctx.strokeStyle = b.coreColor;
        ctx.lineWidth = h * 0.38;
        ctx.beginPath();
        ctx.moveTo(b.fromX, b.y);
        ctx.lineTo(b.toX, b.y);
        ctx.stroke();
        ctx.restore();
        b.life -= 1;
      }

      // 4. Articulated Cyber-Kombat Humanoid Fighters!
      drawCyberFighter(ctx, w.A, 1, '#4ade80', archA, fA.symbol, imgARef.current, sA, now);
      drawCyberFighter(ctx, w.B, -1, '#38bdf8', archB, fB.symbol, imgBRef.current, sB, now);

      // Subtle weapon + shield class tags on arena mat
      const tagText = (arch: WeaponArchetype, s: SafetyReport | null) => {
        const cls = arch === 'blade' ? 'KATANA' : arch === 'gunner' ? 'GUNNER' : 'TITAN';
        if (s && s.score < 50) return `${cls} · ⚠ VULN`;
        return s ? `${cls} · SHD ${s.score}` : cls;
      };
      ctx.font = '600 9.5px "Geist Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = sA && sA.score < 50 ? '#f87171' : 'rgba(74, 222, 128, 0.72)';
      ctx.fillText(tagText(archA, sA), HOME_AX, 286);
      ctx.fillStyle = sB && sB.score < 50 ? '#f87171' : 'rgba(56, 189, 248, 0.72)';
      ctx.fillText(tagText(archB, sB), HOME_BX, 286);

      // 5. Plasma Gunshot Tracer Rounds
      w.bullets = w.bullets.filter((b) => !b.hit);
      for (const b of w.bullets) {
        b.x += b.vx;
        b.y += b.vy;
        ctx.save();
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(b.x - b.vx * 1.15, b.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const reached = b.vx > 0 ? b.x >= b.targetX : b.x <= b.targetX;
        if (reached) {
          b.hit = true;
          const target = w[b.targetSide];
          if (target.action !== 'ko') {
            target.action = 'hit';
            target.actionTimer = 14;
            target.actionDuration = 14;
            target.hitFlash = 0.85;
            target.hitColor = '#ffffff';
            target.targetX += Math.sign(b.vx) * 14;
          }
          w.shake = Math.max(w.shake, 4);
          spawnSparks(b.x, b.y, b.color, 10, 5.2);
          if (b.showText && b.amountText !== 'FLOW') {
            w.texts.push({
              x: b.x,
              y: GROUND_Y - 122,
              vy: -0.95,
              text: `-${b.damage} HP`,
              sub: `SHOT · ${b.amountText}`,
              color: b.color,
              scale: 0.96,
              alpha: 1,
            });
          }
        }
      }

      // 6. Katana & Roundhouse Kick Energy Crescent Arcs
      w.arcs = w.arcs.filter((a) => a.life > 0.04);
      for (const a of w.arcs) {
        ctx.save();
        ctx.translate(a.cx, a.cy);
        ctx.scale(a.facing, 1);
        ctx.globalAlpha = a.life;
        ctx.strokeStyle = a.color;
        ctx.lineWidth = a.width * a.life;
        ctx.lineCap = 'round';
        ctx.shadowColor = a.color;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(0, 0, a.radius, a.startAngle, a.endAngle);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.2, a.width * 0.38 * a.life);
        ctx.beginPath();
        ctx.arc(0, 0, a.radius, a.startAngle + 0.12, a.endAngle - 0.12);
        ctx.stroke();
        ctx.restore();
        a.life *= 0.83;
      }

      // 7. Combat Sparks
      w.particles = w.particles.filter((pt) => pt.alpha > 0.03);
      for (const pt of w.particles) {
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.16;
        pt.alpha -= pt.decay;
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.alpha);
        ctx.fillStyle = pt.color;
        ctx.shadowColor = pt.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 8. Floating Arcade Combat Text
      w.texts = w.texts.filter((ft) => ft.alpha > 0.03);
      for (const ft of w.texts) {
        ft.y += ft.vy;
        ft.alpha -= 0.016;
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.alpha);
        ctx.textAlign = 'center';
        ctx.fillStyle = ft.color;
        ctx.font = `800 ${Math.round(14 * ft.scale)}px "Geist Mono", monospace`;
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 6;
        ctx.fillText(ft.text, ft.x, ft.y);
        if (ft.sub) {
          ctx.fillStyle = 'rgba(245,246,247,0.85)';
          ctx.font = '600 9.5px "Geist Mono", monospace';
          ctx.fillText(ft.sub, ft.x, ft.y + 13);
        }
        ctx.restore();
      }

      // 9. Arcade Center Callout
      if (w.callout && w.callout.life > 0) {
        const c = w.callout;
        const fade = Math.min(1, c.life / 22);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.fillStyle = 'rgba(7, 8, 11, 0.88)';
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = c.color;
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.roundRect(LOGICAL_W / 2 - 148, 62, 296, 52, 15);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = c.color;
        ctx.font = '800 18px "Geist Mono", monospace';
        ctx.fillText(c.text, LOGICAL_W / 2, 81);

        ctx.fillStyle = '#f5f6f7';
        ctx.font = '600 11px "Geist Mono", monospace';
        ctx.fillText(c.sub, LOGICAL_W / 2, 100);
        ctx.restore();
        c.life -= 1;
      }

      if (w.koFlash > 0.02) {
        ctx.fillStyle = `rgba(255, 255, 255, ${w.koFlash * 0.45})`;
        ctx.fillRect(-20, -20, LOGICAL_W + 40, LOGICAL_H + 40);
      }

      // Brand signature
      ctx.fillStyle = 'rgba(245,246,247,0.28)';
      ctx.font = '600 9.5px "Geist Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('tokens.feras.fun · LIVE SOLANA KOMBAT', 18, LOGICAL_H - 10);

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // 1-Click 5-second Fight Highlight Clip Recorder
  const handleRecordClip = () => {
    const canvas = canvasRef.current;
    if (!canvas || recording) return;
    setRecNotice(null);

    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setRecNotice('Video clip recording is not supported in this browser — use PNG Card.');
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: Blob[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        setRecording(false);
        setRecSeconds(0);
        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `feras-kombat-${fighterA.symbol.toLowerCase()}-vs-${fighterB.symbol.toLowerCase()}.webm`;
        link.href = url;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      };

      setRecording(true);
      setRecSeconds(5);
      recorder.start();

      const tickInterval = window.setInterval(() => {
        setRecSeconds((s) => (s > 1 ? s - 1 : 0));
      }, 1000);

      window.setTimeout(() => {
        window.clearInterval(tickInterval);
        if (recorder.state !== 'inactive') recorder.stop();
      }, 5000);
    } catch {
      setRecording(false);
      setRecNotice('Could not capture fight clip — try Chrome or download the PNG Card.');
    }
  };

  return (
    <div className="fight-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="fight-canvas"
        aria-label={`Live Cyber-Kombat token duel: ${fighterA.symbol} vs ${fighterB.symbol}`}
      />
      <div className="canvas-overlay-bar">
        <button
          type="button"
          className={`rec-pill mono${recording ? ' recording' : ''}`}
          onClick={handleRecordClip}
          disabled={recording}
          title="Record a 5-second fight clip directly from the arena canvas for X"
        >
          {recording ? <Video size={12} /> : <Film size={12} />}
          {recording ? `REC ${recSeconds}s…` : 'CLIP 5s'}
        </button>
      </div>
      {recNotice ? <p className="rec-notice">{recNotice}</p> : null}
    </div>
  );
}
