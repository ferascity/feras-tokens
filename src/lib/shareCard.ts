import type { Fighter, RefereeVerdict, SafetyReport } from '../types';
import { formatCompactUsd, formatPct, formatPrice } from './api';

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function downloadBattleCardPng(params: {
  fighterA: Fighter;
  fighterB: Fighter;
  safetyA: SafetyReport | null;
  safetyB: SafetyReport | null;
  dominanceA: number;
  winnerSide: 'A' | 'B' | null;
  userPick: 'A' | 'B' | null;
  verdict: RefereeVerdict | null;
}): Promise<void> {
  const { fighterA, fighterB, safetyA, safetyB, dominanceA, winnerSide, userPick, verdict } = params;
  const W = 1200;
  const H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Obsidian base
  ctx.fillStyle = '#050506';
  ctx.fillRect(0, 0, W, H);

  // Ambient emerald & cyan fighter corner glows
  const gA = ctx.createRadialGradient(210, 120, 20, 210, 120, 420);
  gA.addColorStop(0, 'rgba(74, 222, 128, 0.22)');
  gA.addColorStop(1, 'rgba(74, 222, 128, 0)');
  ctx.fillStyle = gA;
  ctx.fillRect(0, 0, W, H);

  const gB = ctx.createRadialGradient(990, 120, 20, 990, 120, 420);
  gB.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  gB.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = gB;
  ctx.fillRect(0, 0, W, H);

  // Subtle horizontal grid
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let y = 84; y < H; y += 84) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Top Header
  try {
    const logoImg = new Image();
    logoImg.crossOrigin = 'anonymous';
    await new Promise<void>((resolve) => {
      logoImg.onload = () => resolve();
      logoImg.onerror = () => resolve();
      logoImg.src = '/logo.png';
    });
    if (logoImg.complete && logoImg.naturalWidth > 0) {
      ctx.save();
      roundedRect(ctx, 56, 42, 38, 38, 10);
      ctx.clip();
      ctx.drawImage(logoImg, 56, 42, 38, 38);
      ctx.restore();
    }
  } catch {
    // Ignore logo load failures
  }

  ctx.fillStyle = '#f5f6f7';
  ctx.font = '600 22px Geist, system-ui, sans-serif';
  ctx.fillText('Feras Tokens', 106, 68);

  // Right status pill
  const pillText = winnerSide
    ? `WINNER: $${winnerSide === 'A' ? fighterA.symbol : fighterB.symbol}`
    : 'LIVE LONG-TAIL DUEL · SOLANA';
  ctx.font = '600 12px "Geist Mono", monospace';
  const pw = ctx.measureText(pillText).width + 32;
  roundedRect(ctx, W - 56 - pw, 46, pw, 30, 15);
  ctx.fillStyle = 'rgba(126, 240, 78, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(126, 240, 78, 0.48)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#7ef04e';
  ctx.fillText(pillText, W - 56 - pw + 16, 65);

  // Fighter Cards
  const drawFighterBox = (
    fighter: Fighter,
    safety: SafetyReport | null,
    x: number,
    accent: string,
    sideLabel: string,
    isWinner: boolean,
    isPicked: boolean,
  ) => {
    const y = 108;
    const w = 508;
    const h = 304;
    roundedRect(ctx, x, y, w, h, 24);
    ctx.fillStyle = 'rgba(13, 14, 18, 0.92)';
    ctx.fill();
    ctx.strokeStyle = isWinner ? accent : 'rgba(255,255,255,0.11)';
    ctx.lineWidth = isWinner ? 2 : 1;
    ctx.stroke();

    // Corner label + Pick/Winner pill
    ctx.fillStyle = accent;
    ctx.font = '600 11px "Geist Mono", monospace';
    ctx.fillText(sideLabel, x + 26, y + 36);

    if (isWinner || isPicked) {
      const tag = isWinner ? 'VICTORY' : 'MY PICK';
      ctx.font = '700 11px "Geist Mono", monospace';
      const tw = ctx.measureText(tag).width + 20;
      roundedRect(ctx, x + w - 26 - tw, y + 20, tw, 24, 12);
      ctx.fillStyle = isWinner ? accent : 'rgba(255,255,255,0.1)';
      ctx.fill();
      ctx.fillStyle = isWinner ? '#050506' : '#f5f6f7';
      ctx.fillText(tag, x + w - 26 - tw + 10, y + 36);
    }

    // Symbol & Name
    ctx.fillStyle = '#f5f6f7';
    ctx.font = '700 40px Geist, system-ui, sans-serif';
    ctx.fillText(`$${fighter.symbol}`, x + 26, y + 86);

    ctx.fillStyle = 'rgba(245,246,247,0.52)';
    ctx.font = '400 15px Geist, system-ui, sans-serif';
    ctx.fillText(`${fighter.name.slice(0, 28)} · ${fighter.dex}`, x + 26, y + 114);

    // Dashed divider
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.moveTo(x + 26, y + 134);
    ctx.lineTo(x + w - 26, y + 134);
    ctx.stroke();
    ctx.restore();

    // Price & 1h %
    ctx.fillStyle = 'rgba(245,246,247,0.45)';
    ctx.font = '600 11px "Geist Mono", monospace';
    ctx.fillText('PRICE', x + 26, y + 160);
    ctx.fillText('1H CHANGE', x + 204, y + 160);
    ctx.fillText('LIQUIDITY', x + 356, y + 160);

    ctx.fillStyle = '#f5f6f7';
    ctx.font = '600 21px "Geist Mono", monospace';
    ctx.fillText(formatPrice(fighter.priceUsd), x + 26, y + 188);
    ctx.fillStyle = fighter.change1h >= 0 ? '#4ade80' : '#f87171';
    ctx.fillText(formatPct(fighter.change1h), x + 204, y + 188);
    ctx.fillStyle = '#f5f6f7';
    ctx.fillText(formatCompactUsd(fighter.reserveUsd), x + 356, y + 188);

    // RPG Stat Pills (ATK / DEF / SPD / SHIELD)
    const statItems = [
      { k: 'ATK', v: String(fighter.stats.atk) },
      { k: 'DEF', v: String(fighter.stats.def) },
      { k: 'SPD', v: String(fighter.stats.spd) },
      { k: 'SHIELD', v: safety ? `${safety.score}` : '—' },
    ];
    const sw = (w - 52 - 30) / 4;
    statItems.forEach((st, idx) => {
      const sx = x + 26 + idx * (sw + 10);
      const sy = y + 216;
      roundedRect(ctx, sx, sy, sw, 64, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(245,246,247,0.45)';
      ctx.font = '600 10px "Geist Mono", monospace';
      ctx.fillText(st.k, sx + 12, sy + 23);
      ctx.fillStyle = st.k === 'SHIELD' && safety?.grade === 'HIGH_RISK' ? '#f87171' : '#f5f6f7';
      ctx.font = '700 20px "Geist Mono", monospace';
      ctx.fillText(st.v, sx + 12, sy + 50);
    });
  };

  drawFighterBox(fighterA, safetyA, 56, '#4ade80', 'CORNER A · EMERALD', winnerSide === 'A', userPick === 'A');
  drawFighterBox(fighterB, safetyB, 636, '#38bdf8', 'CORNER B · CYAN', winnerSide === 'B', userPick === 'B');

  // Center VS badge
  ctx.beginPath();
  ctx.arc(W / 2, 260, 28, 0, Math.PI * 2);
  ctx.fillStyle = '#090a0d';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#f5f6f7';
  ctx.font = '700 15px "Geist Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('VS', W / 2, 265);
  ctx.textAlign = 'left';

  // Tactile Tug-of-War Power Capsule
  const barX = 56;
  const barY = 434;
  const barW = W - 112;
  const barH = 48;
  roundedRect(ctx, barX, barY, barW, barH, 24);
  ctx.fillStyle = '#0e1014';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const pctA = Math.max(18, Math.min(82, Math.round(dominanceA)));
  const fillW = Math.round((barW * pctA) / 100);
  roundedRect(ctx, barX, barY, fillW, barH, 24);
  const barGrad = ctx.createLinearGradient(barX, barY, barX + fillW, barY);
  barGrad.addColorStop(0, 'rgba(74, 222, 128, 0.34)');
  barGrad.addColorStop(1, 'rgba(74, 222, 128, 0.14)');
  ctx.fillStyle = barGrad;
  ctx.fill();

  ctx.fillStyle = '#f5f6f7';
  ctx.font = '700 14px "Geist Mono", monospace';
  ctx.fillText(`$${fighterA.symbol} ${pctA}%`, barX + 20, barY + 29);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(`${100 - pctA}% $${fighterB.symbol}`, barX + barW - 20, barY + 29);
  ctx.textAlign = 'left';

  // AI Verdict line
  if (verdict?.headline) {
    ctx.fillStyle = 'rgba(245,246,247,0.72)';
    ctx.font = '500 15px Geist, system-ui, sans-serif';
    ctx.fillText(`AI Referee: ${verdict.headline.slice(0, 96)}`, 56, 522);
  }

  // Bottom footer
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(56, 550);
  ctx.lineTo(W - 56, 550);
  ctx.stroke();

  ctx.fillStyle = '#7ef04e';
  ctx.font = '700 18px "Geist Mono", monospace';
  ctx.fillText('tokens.feras.fun', 56, 588);

  ctx.fillStyle = 'rgba(245,246,247,0.48)';
  ctx.font = '500 14px "Geist Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('Powered by CoinGecko Onchain API · Jupiter Swap V2 · Solana', W - 56, 588);
  ctx.textAlign = 'left';

  const link = document.createElement('a');
  link.download = `feras-battle-${fighterA.symbol.toLowerCase()}-vs-${fighterB.symbol.toLowerCase()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
