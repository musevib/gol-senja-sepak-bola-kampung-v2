// Headless full-match sanity check for Gol Senja. Both teams are driven by the
// match's own autopilot, so a run here proves the rules can produce goals for both
// sides without a browser or a human. Not part of game/: run it with
//   node sim.mjs [seeds]
// and it prints each match's score, then exits non-zero if any match ends 0-0 or a
// team never scores across the seeds.

import { createRandom } from './game/src/rng.js';
import { EVENT_OVER, createMatch } from './game/src/engine.js';
import { STEP } from './game/src/config.js';

const seeds = process.argv.slice(2).map((value) => Number(value)).filter((value) => Number.isInteger(value));
if (seeds.length === 0) seeds.push(1, 2, 3, 4, 5, 6);

let senjaTotal = 0;
let biruTotal = 0;
let scoreless = 0;
for (const seed of seeds) {
  const match = createMatch(createRandom(seed));
  let steps = 0;
  let events = 0;
  while (steps < 60 * 400) {
    const control = match.chooseControl('senja');
    events = match.step(STEP, control, false);
    steps += 1;
    if (events & EVENT_OVER) break;
  }
  const { senja, biru } = match.state.score;
  senjaTotal += senja;
  biruTotal += biru;
  if (senja + biru === 0) scoreless += 1;
  console.log(`seed ${seed}: Senja ${senja} — ${biru} Biru (shots ${match.state.shots.senja}—${match.state.shots.biru}, ${steps} steps, phase ${match.state.phase})`);
}
console.log(`total over ${seeds.length} matches: Senja ${senjaTotal}, Biru ${biruTotal}`);
if (senjaTotal === 0 || biruTotal === 0) {
  console.error('FAIL: one team never scored');
  process.exitCode = 1;
} else if (scoreless > 0) {
  console.error(`FAIL: ${scoreless} scoreless match(es)`);
  process.exitCode = 1;
} else {
  console.log('OK: both teams score, no scoreless matches');
}
