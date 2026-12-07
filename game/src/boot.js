// Boot and the one loop: input is read every frame, the match advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the painter paints what is
// there. The game moves between four screens: title, play, paused and game over. You
// control the red outfielder nearest the ball (the white ring); control switches
// automatically when the ball moves on.
//
// ?seed=N fixes the random pattern. ?shot=start|play|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. ?debug=fast runs the match six times faster, only for testing: the
// shipped game plays a normal 90-second match by default.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './rng.js';
import {
  EVENT_GOAL_BIRU,
  EVENT_GOAL_SENJA,
  EVENT_OVER,
  EVENT_SAVE,
  createMatch,
} from './engine.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createKeys } from './keys.js';
import { createPainter, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './paint.js';
import { stageScene } from './scenes.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const fast = params.get('debug') === 'fast';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const match = createMatch(createRandom(seed));
const painter = createPainter(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best tally then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageScene(name, match);
  let painted = 0;
  function paint() {
    painter.draw(match.state, scene.screen, scene.best, performance.now());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const keys = createKeys(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    match.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Bermain. Senja melawan Biru, 90 menit.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (match.state.score.senja > best) {
      best = match.state.score.senja;
      saveBest(best);
    }
    const result =
      match.state.score.senja > match.state.score.biru
        ? 'Menang'
        : match.state.score.senja === match.state.score.biru
          ? 'Seri'
          : 'Kalah';
    announce(`${result}. Senja ${match.state.score.senja}, Biru ${match.state.score.biru}. Terbaik ${best} gol.`);
  }

  /** Take this frame's presses, run the screen changes they ask for, and return the flags
   * the next match step should still see (a press that started the game is spent). */
  function handleActions() {
    const actions = keys.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      return 0;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Jeda.');
      return 0;
    }
    if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Bermain.');
      return 0;
    }
    return actions;
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      match.step(STEP, null, true);
      return;
    }
    const vector = keys.vector();
    const aim = keys.takeAim();
    const control = { mx: vector.x, my: vector.y, sprint: vector.sprint, shoot: false, pass: false };
    if (actions & ACTION_SHOOT) {
      control.shoot = true;
      if (aim) {
        const worldAim = painter.toWorld(aim.x, aim.y);
        control.aimX = worldAim.x;
        control.aimY = worldAim.y;
      }
    }
    if (actions & ACTION_PASS) control.pass = true;
    const events = match.step(STEP, control, false);
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_GOAL_SENJA) announce(`Gol Senja! Senja ${match.state.score.senja}, Biru ${match.state.score.biru}.`);
    else if (events & EVENT_GOAL_BIRU) announce(`Gol Biru! Senja ${match.state.score.senja}, Biru ${match.state.score.biru}.`);
    else if (events & EVENT_SAVE) announce('Penyelamatan kiper!');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    // ?debug=fast feeds the loop six times as much time, so a full match finishes in ~15 seconds.
    accumulator += Math.min((now - last) / 1000, MAX_FRAME) * (fast ? 6 : 1);
    last = now;
    const actions = handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      let first = true;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(first ? actions : 0);
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    painter.draw(match.state, screen, best, now);
  }

  // Leaving the tab pauses a running game rather than letting the match run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Jeda.');
    }
  });

  announce('Gol Senja. Tekan Spasi atau klik untuk mulai.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
