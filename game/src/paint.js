// Drawing only: the match state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the dusk
// sky. Around the pitch sit the stands, a low sun hangs over the far touchline, and
// the crowd dots bounce harder the more excited they are. The pitch is striped
// lengthways, the goals carry a net mesh, keepers wear gold, and the ball leaves a
// short trail when it flies. Text that holds a number is rebuilt only when the number
// changes, so a frame allocates nothing.

import { CENTRE, FIELD, FONT, GOAL, PALETTE, PITCH, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** The panel's width; its height grows with its lines: room for the title, the lines and the prompt. */
const PANEL = { width: 660, top: 132, line: 32, bottom: 74 };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createPainter(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');
  const clockLabel = cachedLabel('');
  const shotsLabel = cachedLabel('');
  const bestLabel = cachedLabel('Best: ');
  const finalLabel = cachedLabel('');
  const crowdSeed = [];
  for (let index = 0; index < 92; index += 1) {
    crowdSeed.push({
      x: 0,
      y: 0,
      hue: index % 5,
      phase: (index * 0.618) % 1,
    });
  }
  const crowdColours = ['#f87171', '#fbbf24', '#60a5fa', '#a78bfa', '#f472b6'];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  /** Client (mouse) coordinates into playfield coordinates. */
  function toWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const x = (clientX - rect.left) * ratio;
    const y = (clientY - rect.top) * ratio;
    return { x: (x - view.x) / view.scale, y: (y - view.y) / view.scale };
  }

  function drawSky() {
    const sky = context.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.45, PALETTE.skyMid);
    sky.addColorStop(0.8, PALETTE.skyLow);
    sky.addColorStop(1, PALETTE.skyTop);
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // The low sun, sinking behind the far stand.
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(1010, 84, 30, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255, 209, 102, 0.25)';
    context.beginPath();
    context.arc(1010, 84, 46, 0, Math.PI * 2);
    context.fill();
  }

  function drawStand(y, height, state, now) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(24, y, FIELD.width - 48, height);
    context.fillStyle = 'rgba(255,255,255,0.08)';
    context.fillRect(24, y, FIELD.width - 48, 3);
    const bounce = 2 + state.crowd * 7;
    for (let index = 0; index < crowdSeed.length; index += 1) {
      const dot = crowdSeed[index];
      const col = index % 46;
      const row = Math.floor(index / 46);
      const x = 44 + col * 26 + (row % 2) * 12;
      const dy = Math.sin(now / 240 + dot.phase * Math.PI * 2) * bounce * (0.5 + dot.phase);
      context.fillStyle = crowdColours[dot.hue];
      context.beginPath();
      context.arc(x, y + 11 + row * 11 + dy, 3.4, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    // Mow stripes along the length of the pitch.
    const stripes = 8;
    const stripeHeight = (PITCH.bottom - PITCH.top) / stripes;
    for (let index = 0; index < stripes; index += 1) {
      context.fillStyle = index % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.left, PITCH.top + index * stripeHeight, PITCH.right - PITCH.left, stripeHeight + 1);
    }
    // Chalk lines: boundary, halfway line, centre circle and spot, penalty boxes and arcs.
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    context.beginPath();
    context.moveTo(CENTRE.x, PITCH.top);
    context.lineTo(CENTRE.x, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc(CENTRE.x, CENTRE.y, 74, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(CENTRE.x, CENTRE.y, 4, 0, Math.PI * 2);
    context.fill();
    const boxDepth = 118;
    const boxHalf = 148;
    const arcRadius = 92;
    context.strokeRect(PITCH.left, CENTRE.y - boxHalf, boxDepth, boxHalf * 2);
    context.strokeRect(PITCH.right - boxDepth, CENTRE.y - boxHalf, boxDepth, boxHalf * 2);
    context.beginPath();
    context.arc(PITCH.left + boxDepth, CENTRE.y, arcRadius, -Math.PI / 3, Math.PI / 3);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.right - boxDepth, CENTRE.y, arcRadius, Math.PI - Math.PI / 3, Math.PI + Math.PI / 3);
    context.stroke();
    // Goals: a white frame and a net with a mesh behind each line.
    for (const side of [-1, 1]) {
      const gx = side < 0 ? PITCH.left : PITCH.right;
      const nx = side < 0 ? gx - GOAL.depth : gx;
      context.fillStyle = PALETTE.net;
      context.globalAlpha = 0.32;
      context.fillRect(nx, CENTRE.y - GOAL.halfHeight, GOAL.depth, GOAL.halfHeight * 2);
      context.globalAlpha = 1;
      context.strokeStyle = 'rgba(0,0,0,0.25)';
      context.lineWidth = 1;
      for (let i = 1; i < 5; i += 1) {
        const y = CENTRE.y - GOAL.halfHeight + (i * GOAL.halfHeight * 2) / 5;
        context.beginPath();
        context.moveTo(nx, y);
        context.lineTo(nx + GOAL.depth, y);
        context.stroke();
      }
      for (let i = 1; i < 3; i += 1) {
        const x = nx + (i * GOAL.depth) / 3;
        context.beginPath();
        context.moveTo(x, CENTRE.y - GOAL.halfHeight);
        context.lineTo(x, CENTRE.y + GOAL.halfHeight);
        context.stroke();
      }
      context.strokeStyle = PALETTE.goal;
      context.lineWidth = 4;
      context.strokeRect(nx, CENTRE.y - GOAL.halfHeight, GOAL.depth, GOAL.halfHeight * 2);
      context.beginPath();
      context.moveTo(gx, CENTRE.y - GOAL.halfHeight);
      context.lineTo(gx, CENTRE.y + GOAL.halfHeight);
      context.stroke();
    }
  }

  /** One player: shadow, shirt, facing nose, number, and the control ring. */
  function drawPlayer(state, p, now) {
    const team = TEAMS[p.team];
    const radius = p.role === 'gk' ? 15 : 14;
    const isKeeper = p.role === 'gk';
    const body = isKeeper ? PALETTE.keeper : team.colour;
    const dark = isKeeper ? PALETTE.keeperDark : team.dark;
    // Shadow.
    context.fillStyle = 'rgba(0, 0, 0, 0.28)';
    context.beginPath();
    context.ellipse(p.x + 3, p.y + 6, radius, radius * 0.55, 0, 0, Math.PI * 2);
    context.fill();
    // Shirt.
    context.fillStyle = body;
    context.beginPath();
    context.arc(p.x, p.y, radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = dark;
    context.lineWidth = 2;
    context.stroke();
    // A nose showing which way the player faces.
    context.fillStyle = dark;
    context.beginPath();
    context.arc(p.x + p.fx * (radius - 3), p.y + p.fy * (radius - 3), 3, 0, Math.PI * 2);
    context.fill();
    // Number.
    context.fillStyle = isKeeper ? '#422006' : '#ffffff';
    context.font = `bold 12px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(p.num), p.x, p.y + 0.5);
    // The white ring marks the player you control, pulsing gently.
    if (state.controlled === p) {
      const pulse = 5 + Math.sin(now / 260) * 1.5;
      context.strokeStyle = PALETTE.ring;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, radius + pulse, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = PALETTE.ring;
      context.beginPath();
      context.moveTo(p.x, p.y - radius - 16);
      context.lineTo(p.x - 6, p.y - radius - 25);
      context.lineTo(p.x + 6, p.y - radius - 25);
      context.closePath();
      context.fill();
    }
  }

  function drawPlayers(state, now) {
    const ball = state.ball;
    // The player you control is drawn last, so they are never hidden under a
    // defender standing on the same spot.
    for (const p of state.players) {
      if (p !== state.controlled) drawPlayer(state, p, now);
    }
    if (state.controlled) drawPlayer(state, state.controlled, now);
    // Ball, with its shadow and a short trail when it flies.
    const trail = ball.trail;
    for (let index = 0; index < trail.length; index += 1) {
      const spot = trail[index];
      context.fillStyle = `rgba(255,255,255,${0.05 + (index / trail.length) * 0.16})`;
      context.beginPath();
      context.arc(spot.x, spot.y, 5, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = 'rgba(0, 0, 0, 0.3)';
    context.beginPath();
    context.ellipse(ball.x + 2, ball.y + 4, 8, 4.5, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, ball.y, 7, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#1f2937';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = '#1f2937';
    context.beginPath();
    context.arc(ball.x - 1, ball.y - 1, 2, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x + 3, ball.y + 3, 1.4, 0, Math.PI * 2);
    context.fill();
  }

  function drawHud(state, best) {
    const minute = Math.floor(state.clock) + 1;
    const shownMinute = state.phase === 'over' ? 90 : Math.min(minute, 90);
    // The broadcast scoreboard pill, centred at the top.
    const pillW = 430;
    const pillX = (FIELD.width - pillW) / 2;
    context.fillStyle = 'rgba(20, 12, 40, 0.88)';
    context.beginPath();
    context.roundRect(pillX, 10, pillW, 52, 12);
    context.fill();
    context.fillStyle = TEAMS.senja.colour;
    context.beginPath();
    context.roundRect(pillX + 8, 20, 54, 32, 6);
    context.fill();
    context.fillStyle = TEAMS.biru.colour;
    context.beginPath();
    context.roundRect(pillX + pillW - 62, 20, 54, 32, 6);
    context.fill();
    context.textBaseline = 'middle';
    text(scoreLabel(`${state.score.senja} — ${state.score.biru}`), FIELD.width / 2, 37, 30, PALETTE.text, 'center');
    text('SENJA', pillX + 35, 37, 15, '#ffffff', 'center');
    text('BIRU', pillX + pillW - 35, 37, 15, '#ffffff', 'center');
    text(clockLabel(`${shownMinute}'`), FIELD.width - 26, 30, 28, PALETTE.text, 'right');
    text(shotsLabel(`Tembakan ${state.shots.senja} — ${state.shots.biru}`), 26, 30, 18, PALETTE.muted, 'left');
    if (best > 0) text(bestLabel(`${best} gol`), FIELD.width - 26, 62, 16, PALETTE.muted, 'right');
    // Stamina of the player you control, bottom left.
    const me = state.controlled;
    if (me) {
      const barW = 150;
      const barX = 26;
      const barY = FIELD.height - 34;
      text('STAMINA', barX, barY - 8, 13, PALETTE.muted, 'left');
      context.fillStyle = 'rgba(20, 12, 40, 0.8)';
      context.beginPath();
      context.roundRect(barX, barY, barW, 12, 6);
      context.fill();
      const frac = me.stamina / 100;
      context.fillStyle = frac > 0.35 ? '#4ade80' : '#f87171';
      if (frac > 0.01) {
        context.beginPath();
        context.roundRect(barX, barY, Math.max(12, barW * frac), 12, 6);
        context.fill();
      }
      text('Shift = sprint', barX + barW + 12, barY + 6, 14, PALETTE.muted, 'left');
    }
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.globalAlpha = 0.95;
    context.beginPath();
    context.roundRect(x, y, PANEL.width, height, 16);
    context.fill();
    context.globalAlpha = 1;
    context.strokeStyle = 'rgba(245, 197, 66, 0.5)';
    context.lineWidth = 2;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 76, 48, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 23, PALETTE.gold, 'center');
  }

  function drawGoalBanner(state, now) {
    if (state.phase !== 'goal') return;
    const scorer = state.lastGoal === 'senja' ? 'SENJA' : 'BIRU';
    const pop = 1 + Math.sin(now / 130) * 0.03;
    context.save();
    context.translate(FIELD.width / 2, 246);
    context.scale(pop, pop);
    context.textBaseline = 'alphabetic';
    text('GOOOL!', 0, 0, 88, PALETTE.gold, 'center');
    context.restore();
    text(`Gol ${scorer}!  ${state.score.senja} — ${state.score.biru}`, FIELD.width / 2, 306, 30, PALETTE.text, 'center');
  }

  const TITLE_LINES = [
    'Senja FC lawan Biru FC di lapangan kampung saat senja.',
    'Satu detik sama dengan satu menit: pertandingan 90 detik.',
    'Kamu mengendalikan pemain merah terdekat bola (cincin putih).',
    'Gerak: WASD / panah. Tembak: Spasi / klik. Oper: X.',
    'Sprint: Shift. Jeda: P.',
    '',
  ];
  const PAUSED_LINES = ['Pertandingan menunggu kamu.'];
  const OVER_LINES = ['', '', ''];

  /** Paint one frame: the sky, the stands, the pitch, then the HUD or a panel for the
   * screen the game is on. */
  function draw(state, screen, best, now) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.skyTop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky();
    drawStand(74, 34, state, now);
    drawStand(614, 34, state, now);
    drawPitch();
    drawPlayers(state, now);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[5] = best > 0 ? bestLabel(best) : 'Kiper berbaju kuning. Jaga staminamu — sprint boros!';
      drawPanel('GOL SENJA', TITLE_LINES, 'Tekan Spasi atau klik untuk mulai');
      return;
    }
    drawHud(state, best);
    drawGoalBanner(state, now);
    if (screen === SCREEN_PAUSED) drawPanel('Jeda', PAUSED_LINES, 'Tekan P untuk lanjut');
    else if (screen === SCREEN_OVER) {
      const won = state.score.senja > state.score.biru;
      const drawn = state.score.senja === state.score.biru;
      OVER_LINES[0] = finalLabel(`${drawn ? 'SERI!' : won ? 'MENANG!' : 'KALAH'}  ${state.score.senja} — ${state.score.biru}`);
      OVER_LINES[1] = shotsLabel(`Tembakan ${state.shots.senja} — ${state.shots.biru}`);
      OVER_LINES[2] = bestLabel(`${best} gol`);
      drawPanel('Waktu habis', OVER_LINES, 'Tekan Spasi atau klik untuk main lagi');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toWorld };
}
