// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh match for a fixed number of steps, steered by the match's own
// autopilot for Senja's controlled player (Biru is always AI), so the frame is what a
// real match looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { EVENT_GOAL_BIRU, EVENT_GOAL_SENJA, EVENT_OVER } from './engine.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './paint.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const END_LIMIT_SECONDS = 600;

/**
 * Set `match` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it and the best goals tally to show.
 */
export function stageScene(name, match) {
  match.reset();
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      match.step(STEP, null, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    const control = match.chooseControl('senja');
    const events = match.step(STEP, control, false);
    if (events & EVENT_OVER) break;
    if (name === 'end') continue;
    // The play scene stops at the first goal after 20 seconds, so the frame shows a
    // live scoreline rather than a fresh kickoff.
    if (index > 20 / STEP && events & (EVENT_GOAL_SENJA | EVENT_GOAL_BIRU)) break;
  }
  const over = match.state.phase === 'over';
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: match.state.score.senja };
}
