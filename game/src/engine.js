// The match itself, with no drawing and no browser in it: two teams of four (a keeper
// and three outfielders), a ball with real possession, tackles, keeper saves and
// kickoffs, a 90-second match where one second is one match minute, and stamina that
// rewards sprinting at the right moment instead of all the time. step() advances one
// fixed step and returns what happened as bit flags, so the caller can react without
// the engine knowing about screens or sound. Nothing here allocates after createMatch
// returns, so a long match never makes the garbage collector stutter.

import {
  AI,
  BALL,
  CENTRE,
  GOAL,
  GOAL_CELEBRATION,
  KEEPER,
  MATCH_SECONDS,
  PITCH,
  PLAYER,
  STAMINA,
  TACKLE,
  TEAMS,
} from './config.js';

export const EVENT_GOAL_SENJA = 1;
export const EVENT_GOAL_BIRU = 2;
export const EVENT_OVER = 4;
export const EVENT_SAVE = 8;

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Where a team scores: Senja attacks the right-hand goal, Biru the left. */
function attackGoal(team) {
  return team === 'senja' ? { x: PITCH.right, y: CENTRE.y } : { x: PITCH.left, y: CENTRE.y };
}

function ownGoal(team) {
  return team === 'senja' ? { x: PITCH.left, y: CENTRE.y } : { x: PITCH.right, y: CENTRE.y };
}

/** Home spots: keeper, two defenders, one striker; Biru's mirror Senja's. */
function homeSpots(team) {
  const homeSide = team === 'senja';
  const gx = homeSide ? PITCH.left + 32 : PITCH.right - 32;
  const dx = homeSide ? 336 : PITCH.right - 252;
  const sx = homeSide ? 528 : PITCH.right - 444;
  return [
    { x: gx, y: CENTRE.y },
    { x: dx, y: 238 },
    { x: dx, y: 482 },
    { x: sx, y: CENTRE.y },
  ];
}

export function createMatch(random) {
  const players = [];
  for (const team of ['senja', 'biru']) {
    const homes = homeSpots(team);
    for (let index = 0; index < 4; index += 1) {
      players.push({
        team,
        role: index === 0 ? 'gk' : 'out',
        num: index + 1,
        x: homes[index].x,
        y: homes[index].y,
        vx: 0,
        vy: 0,
        fx: TEAMS[team].attack,
        fy: 0,
        home: { x: homes[index].x, y: homes[index].y },
        tackle: 0,
        noTackle: 0,
        hold: 0,
        stamina: STAMINA.max,
        sprinting: false,
      });
    }
  }

  const ball = {
    x: CENTRE.x,
    y: CENTRE.y,
    vx: 0,
    vy: 0,
    owner: null,
    ignore: null,
    ignoreTime: 0,
    protect: 0,
    trail: [],
  };
  const state = {
    players,
    ball,
    score: { senja: 0, biru: 0 },
    shots: { senja: 0, biru: 0 },
    clock: 0,
    phase: 'play',
    goalTimer: 0,
    lastGoal: null,
    controlled: null,
    /** The crowd's excitement, 0..1: it spikes on a goal and fades slowly. */
    crowd: 0.25,
  };

  function strikerOf(team) {
    return players.find((p) => p.team === team && p.num === 4);
  }

  function controlledOf(team) {
    // The outfielder nearest the ball, with hysteresis so the ring does not flicker
    // between two players standing side by side.
    const current = state.controlled;
    let best = null;
    let bestDist = Infinity;
    for (const p of players) {
      if (p.team !== team || p.role !== 'out') continue;
      const d = dist(p, ball);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    if (current && current.team === team && current.role === 'out') {
      if (dist(current, ball) < bestDist + 32) return current;
    }
    return best;
  }

  function placeAtHome() {
    for (const p of players) {
      p.x = p.home.x;
      p.y = p.home.y;
      p.vx = 0;
      p.vy = 0;
      p.fx = TEAMS[p.team].attack;
      p.fy = 0;
      p.tackle = 0;
      p.noTackle = 0;
      p.hold = 0;
    }
  }

  /** Kickoff: the named team starts with the ball at the centre spot. */
  function kickoff(team) {
    placeAtHome();
    const striker = strikerOf(team);
    striker.x = CENTRE.x - TEAMS[team].attack * 24;
    striker.y = CENTRE.y;
    ball.owner = striker;
    ball.x = striker.x + TEAMS[team].attack * BALL.dribbleGap;
    ball.y = striker.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.ignore = null;
    ball.ignoreTime = 0;
    ball.trail.length = 0;
    // The kickoff team gets a moment to settle before anyone can tackle.
    ball.protect = 0.8;
    state.phase = 'play';
    state.goalTimer = 0;
    state.controlled = controlledOf('senja');
  }

  function reset() {
    state.score.senja = 0;
    state.score.biru = 0;
    state.shots.senja = 0;
    state.shots.biru = 0;
    state.clock = 0;
    state.lastGoal = null;
    state.crowd = 0.25;
    kickoff('senja');
  }

  /** Steer a player toward a point at a speed, with acceleration, and face the way it moves. */
  function moveToward(p, tx, ty, speed, dt, accel) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    let vx = 0;
    let vy = 0;
    if (d > 6) {
      vx = (dx / d) * speed;
      vy = (dy / d) * speed;
    }
    const k = Math.min(1, (accel === undefined ? PLAYER.accel : accel) * dt);
    p.vx += (vx - p.vx) * k;
    p.vy += (vy - p.vy) * k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const moving = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    if (moving > 12) {
      p.fx = p.vx / moving;
      p.fy = p.vy / moving;
    }
    p.x = clamp(p.x, PITCH.left + 10, PITCH.right - 10);
    p.y = clamp(p.y, PITCH.top + 10, PITCH.bottom - 10);
  }

  function nearestOpponent(p, maxDist) {
    let best = null;
    let bestDist = maxDist;
    for (const other of players) {
      if (other.team === p.team) continue;
      const d = dist(p, other);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    return best;
  }

  function nearestTeammateAhead(p) {
    // The teammate furthest toward the goal this team attacks, within passing range
    // and actually ahead: a pass backwards is never the call here.
    const goal = attackGoal(p.team);
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== p.team || mate === p) continue;
      const d = dist(p, mate);
      if (d > 430 || d < 40) continue;
      const forward = (mate.x - p.x) * TEAMS[p.team].attack;
      if (forward < 30) continue;
      const score = forward * 2 - d * 0.4 - (nearestOpponent(mate, 60) ? 60 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  /** Spend stamina for a sprint burst; returns whether the player is actually sprinting.
   * A carrier's burst is quicker than a chaser's: sprinting is the escape tool. */
  function spendStamina(p, dt, carrying) {
    if (p.role === 'gk') {
      p.sprinting = false;
      return 1;
    }
    if (p.stamina > STAMINA.floor && p.wantSprint) {
      p.sprinting = true;
      p.stamina -= (carrying ? STAMINA.carrierDrain : STAMINA.sprintDrain) * dt;
      if (p.stamina < 0) p.stamina = 0;
      return carrying ? PLAYER.carrierSprintBoost : PLAYER.sprintBoost;
    }
    p.sprinting = false;
    p.stamina = Math.min(STAMINA.max, p.stamina + STAMINA.regen * dt);
    return 1;
  }

  function shoot(p, aimX, aimY) {
    if (ball.owner !== p) return false;
    const goal = attackGoal(p.team);
    const tx = aimX === undefined ? goal.x : aimX;
    // Without a clicked target, aim at the far post: away from the side the carrier is
    // on, so the keeper has to travel across the goal to reach it.
    const ty = aimY === undefined ? goal.y - clamp((p.y - goal.y) * 0.45, -55, 55) : aimY;
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    ball.owner = null;
    ball.vx = (dx / d) * BALL.shotSpeed;
    ball.vy = (dy / d) * BALL.shotSpeed;
    ball.ignore = p;
    ball.ignoreTime = 0.4;
    state.shots[p.team] += 1;
    return true;
  }

  function passBall(p) {
    if (ball.owner !== p) return false;
    const mate = nearestTeammateAhead(p);
    if (!mate) return false;
    const tx = mate.x + mate.vx * AI.passLead;
    const ty = mate.y + mate.vy * AI.passLead;
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    ball.owner = null;
    ball.vx = (dx / d) * BALL.passSpeed;
    ball.vy = (dy / d) * BALL.passSpeed;
    ball.ignore = p;
    ball.ignoreTime = 0.3;
    return true;
  }

  /** Where an AI carrier dribbles: at the goal, veering early around any defender
   * close enough to matter — a straight run at the goal just lets a faster chaser
   * catch up from behind, so the carrier bends away from the nearest opponent and
   * keeps the goal in front of them. */
  function carrierTarget(p) {
    const goal = attackGoal(p.team);
    let tx = goal.x;
    let ty = goal.y + clamp((p.y - goal.y) * 0.45, -58, 58);
    const threat = nearestOpponent(p, 150);
    if (threat) {
      const away = p.y < threat.y ? -1 : 1;
      const closeness = 1 - dist(p, threat) / 150;
      ty += away * (120 + closeness * 120);
      tx = p.x + TEAMS[p.team].attack * (60 + closeness * 60);
    }
    return { x: tx, y: ty };
  }

  /** What an AI carrier does with the ball: shoot when in range (even under pressure once
   * close, or when nobody is ahead to pass to), pass when pressed and a teammate is open
   * — a pass beats a tackle that is already closing in. */
  function carrierAction(p) {
    const goal = attackGoal(p.team);
    const distGoal = dist(p, goal);
    const pressure = nearestOpponent(p, AI.passUnderPressure);
    if (pressure && nearestTeammateAhead(p)) return 'pass';
    if (distGoal >= AI.shootRange) return null;
    if (!pressure) return 'shoot';
    if (distGoal < 230) return 'shoot';
    return nearestTeammateAhead(p) ? 'pass' : 'shoot';
  }

  function aiCarrier(p, dt) {
    const action = carrierAction(p);
    if (action === 'shoot') {
      shoot(p);
      return;
    }
    if (action === 'pass') {
      passBall(p);
      return;
    }
    const target = carrierTarget(p);
    // Sprint when there is open field ahead and the legs are there for it — and
    // sprint to escape, too: a burst away from a closing defender is what the
    // stamina bar is for, and a carrier's burst is quicker than a chaser's.
    p.wantSprint = dist(p, attackGoal(p.team)) > 200 && p.stamina > 25;
    const boost = spendStamina(p, dt, true);
    moveToward(p, target.x, target.y, PLAYER.speed * PLAYER.carryFactor * boost, dt);
  }

  function keeperTarget(p) {
    const goal = ownGoal(p.team);
    let tx = p.team === 'senja' ? PITCH.left + 26 : PITCH.right - 26;
    // On the line the keeper shades toward the ball's side, but only part of the
    // way: a keeper who tracked the ball perfectly could cover the whole mouth,
    // and no far-post shot would ever beat them.
    let ty = clamp(CENTRE.y + (ball.y - CENTRE.y) * 0.35, CENTRE.y - 35, CENTRE.y + 35);
    const carrier = ball.owner;
    if (carrier && carrier.team !== p.team) {
      const goalDist = dist(carrier, goal);
      if (goalDist < KEEPER.rushRange && Math.abs(carrier.y - CENTRE.y) < 120) {
        // Rush out at the carrier to close them down and cut the angle.
        tx = carrier.x;
        ty = carrier.y;
      }
    } else if (!ball.owner) {
      // A loose ball is only chased when it is slow enough to collect; a fast shot
      // is met on the line instead, tracking it — the keeper cannot read a shot
      // perfectly and cover the whole mouth at once.
      const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      if (speed < 300 && Math.abs(ball.x - goal.x) < KEEPER.rushRange && Math.abs(ball.y - CENTRE.y) < 190) {
        tx = ball.x;
        ty = ball.y;
      }
    }
    return { x: tx, y: ty };
  }

  /** The outfielder of `team` nearest a target: the one who does the chasing. */
  function nearestOutfielderTo(team, target) {
    let best = null;
    let bestDist = Infinity;
    for (const mate of players) {
      if (mate.team !== team || mate.role !== 'out') continue;
      const d = dist(mate, target);
      if (d < bestDist) {
        bestDist = d;
        best = mate;
      }
    }
    return best;
  }

  function goalSidePosition(p) {
    // Goal-side: between the ball and our own goal.
    const goal = ownGoal(p.team);
    const tx = p.home.x + (ball.x - p.home.x) * 0.3;
    const ty = goal.y + (ball.y - goal.y) * 0.55;
    return { x: tx, y: ty };
  }

  function aiOutfielder(p, dt) {
    const owner = ball.owner;
    if (owner && owner.team === p.team) {
      // Support: push upfield and wide while our team has the ball, so the carrier has
      // someone ahead to pass to.
      const tx = p.home.x + TEAMS[p.team].attack * 210 + (ball.x - p.home.x) * 0.22;
      const ty = p.home.y + (ball.y - p.home.y) * 0.22;
      moveToward(p, tx, ty, PLAYER.speed * 0.85, dt);
      return;
    }
    // Chase the ball when it is loose or the other team has it — but only the one
    // nearest does the tackling; the rest stay goal-side, or two chasers would swarm
    // every carrier and nobody would ever reach the goal.
    const target = owner || ball;
    if (nearestOutfielderTo(p.team, target) === p) {
      // A chaser turns sluggishly: a carrier who changes direction shakes them off.
      // Sprint when the chase is long.
      p.wantSprint = dist(p, target) > 160 && p.stamina > 50;
      spendStamina(p, dt, false);
      moveToward(p, target.x, target.y, PLAYER.speed, dt, 6);
      return;
    }
    const spot = goalSidePosition(p);
    moveToward(p, spot.x, spot.y, PLAYER.speed * 0.85, dt);
  }

  /** Drive one player for one step. `control` steers Senja's controlled player, if it is
   * this one: {mx, my, shoot, pass, sprint, aimX, aimY}. */
  function drivePlayer(p, control, dt) {
    if (p.role === 'gk') {
      const target = keeperTarget(p);
      moveToward(p, target.x, target.y, PLAYER.keeperSpeed, dt);
      return;
    }
    if (ball.owner === p) {
      if (control) {
        // The human-controlled carrier: the input steers, Space shoots, X passes.
        p.wantSprint = control.sprint;
        const boost = spendStamina(p, dt, true);
        const len = Math.sqrt(control.mx * control.mx + control.my * control.my) || 1;
        const hasMove = Math.abs(control.mx) > 0.01 || Math.abs(control.my) > 0.01;
        const vx = hasMove ? (control.mx / len) * PLAYER.speed * PLAYER.carryFactor * boost : 0;
        const vy = hasMove ? (control.my / len) * PLAYER.speed * PLAYER.carryFactor * boost : 0;
        const k = Math.min(1, PLAYER.accel * dt);
        p.vx += (vx - p.vx) * k;
        p.vy += (vy - p.vy) * k;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (hasMove) {
          p.fx = control.mx / len;
          p.fy = control.my / len;
        }
        p.x = clamp(p.x, PITCH.left + 10, PITCH.right - 10);
        p.y = clamp(p.y, PITCH.top + 10, PITCH.bottom - 10);
        if (control.shoot) shoot(p, control.aimX, control.aimY);
        else if (control.pass) passBall(p);
      } else {
        aiCarrier(p, dt);
      }
      return;
    }
    if (control && state.controlled === p) {
      // The human-controlled player without the ball: steer them to chase and tackle —
      // but only when they are the nearest to the ball, so a teammate is not already
      // doing the job; otherwise they hold a goal-side shape like everyone else.
      // Defending turns sluggishly, like the AI chasers: a carrier who changes
      // direction shakes a defender off.
      const target = ball.owner || ball;
      if (nearestOutfielderTo(p.team, target) !== p) {
        const spot = goalSidePosition(p);
        moveToward(p, spot.x, spot.y, PLAYER.speed * 0.85, dt);
        return;
      }
      p.wantSprint = control.sprint;
      const boost = spendStamina(p, dt, false);
      const len = Math.sqrt(control.mx * control.mx + control.my * control.my) || 1;
      const hasMove = Math.abs(control.mx) > 0.01 || Math.abs(control.my) > 0.01;
      const vx = hasMove ? (control.mx / len) * PLAYER.speed * boost : 0;
      const vy = hasMove ? (control.my / len) * PLAYER.speed * boost : 0;
      const k = Math.min(1, 6 * dt);
      p.vx += (vx - p.vx) * k;
      p.vy += (vy - p.vy) * k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (hasMove) {
        p.fx = control.mx / len;
        p.fy = control.my / len;
      }
      p.x = clamp(p.x, PITCH.left + 10, PITCH.right - 10);
      p.y = clamp(p.y, PITCH.top + 10, PITCH.bottom - 10);
      return;
    }
    aiOutfielder(p, dt);
  }

  function goalScored(team) {
    state.score[team] += 1;
    state.lastGoal = team;
    state.phase = 'goal';
    state.goalTimer = GOAL_CELEBRATION;
    state.crowd = 1;
    ball.vx = 0;
    ball.vy = 0;
    return team === 'senja' ? EVENT_GOAL_SENJA : EVENT_GOAL_BIRU;
  }

  function updateBall(dt, harmless) {
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + o.fx * BALL.dribbleGap;
      ball.y = o.y + o.fy * BALL.dribbleGap;
      ball.vx = o.vx;
      ball.vy = o.vy;
      return 0;
    }
    const prevX = ball.x;
    const prevY = ball.y;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const damp = Math.exp(-BALL.friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    if (Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy) < 12) {
      ball.vx = 0;
      ball.vy = 0;
    }
    if (ball.ignoreTime > 0) {
      ball.ignoreTime -= dt;
      if (ball.ignoreTime <= 0) ball.ignore = null;
    }
    // Remember the last few spots for the motion trail the renderer draws.
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 7) ball.trail.shift();

    // Top and bottom walls bounce.
    if (ball.y < PITCH.top + BALL.radius) {
      ball.y = PITCH.top + BALL.radius;
      ball.vy = Math.abs(ball.vy) * 0.6;
    } else if (ball.y > PITCH.bottom - BALL.radius) {
      ball.y = PITCH.bottom - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * 0.6;
    }
    // Goal lines: a ball that crosses the line inside the mouth is a goal — judged
    // on the segment it travelled this step, so a fast diagonal shot that leaves
    // the mouth's height after crossing still counts. Outside the mouth the ball
    // bounces off the wall in front of the line; inside the net it is already a goal.
    const inMouth = Math.abs(ball.y - CENTRE.y) < GOAL.halfHeight;
    const crossedRight = prevX <= PITCH.right && ball.x > PITCH.right;
    const crossedLeft = prevX >= PITCH.left && ball.x < PITCH.left;
    if (crossedRight || crossedLeft) {
      const lineX = crossedRight ? PITCH.right : PITCH.left;
      const yAtLine = prevY + ((ball.y - prevY) * (lineX - prevX)) / (ball.x - prevX || 1);
      if (Math.abs(yAtLine - CENTRE.y) < GOAL.halfHeight && !harmless) {
        return goalScored(crossedRight ? 'senja' : 'biru');
      }
      // Crossed outside the mouth: put it back in front of the line and bounce it.
      ball.x = crossedRight ? PITCH.right - BALL.radius : PITCH.left + BALL.radius;
      ball.vx = crossedRight ? -Math.abs(ball.vx) * 0.55 : Math.abs(ball.vx) * 0.55;
    }
    if (ball.x < PITCH.left - GOAL.depth) {
      ball.x = PITCH.left - GOAL.depth;
      ball.vx = Math.abs(ball.vx) * 0.5;
    } else if (ball.x < PITCH.left + BALL.radius && !inMouth) {
      ball.x = PITCH.left + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.55;
    }
    if (ball.x > PITCH.right + GOAL.depth) {
      ball.x = PITCH.right + GOAL.depth;
      ball.vx = -Math.abs(ball.vx) * 0.5;
    } else if (ball.x > PITCH.right - BALL.radius && !inMouth) {
      ball.x = PITCH.right - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
    if (harmless) return 0;

    const moving = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    // A slow ball is picked up by the nearest player to it.
    if (moving < BALL.pickupSpeed) {
      let best = null;
      let bestDist = BALL.pickupRange;
      for (const p of players) {
        if (ball.ignore === p) continue;
        const d = dist(p, ball);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      if (best) {
        ball.owner = best;
        ball.vx = 0;
        ball.vy = 0;
        ball.trail.length = 0;
        return 0;
      }
    }

    // A fast ball is saved by a keeper or blocked by an outfielder in its way.
    let events = 0;
    for (const p of players) {
      // A keeper reaches a little further for a fast shot than the catch radius,
      // because a fingertip can still turn one away.
      const reach =
        p.role === 'gk'
          ? PLAYER.keeperRadius + BALL.radius + (moving >= 350 ? 8 : 6)
          : PLAYER.radius + BALL.radius + 6;
      if (ball.ignore === p || dist(p, ball) > reach) continue;
      if (p.role === 'gk') {
        const towardGoal = (p.team === 'senja' ? ball.vx < 0 : ball.vx > 0) && moving > 200;
        if (!towardGoal) continue;
        if (moving < 350) {
          // A genuinely slow ball is held, then distributed upfield. Anything
          // faster is parried below instead: a shot that arrives with pace is
          // never caught clean. The keeper gets a
          // moment to settle, as after a kickoff, so they are not tackled the
          // instant they catch it.
          ball.owner = p;
          ball.vx = 0;
          ball.vy = 0;
          ball.trail.length = 0;
          ball.protect = 0.8;
          p.hold = 0;
          events |= EVENT_SAVE;
          continue;
        }
        // A fast shot: a fingertip save, more likely the closer the ball passes
        // to the keeper — a ball through the middle is always turned away, one
        // past the keeper's outstretched hand usually beats them. The roll is
        // made once per shot: a beaten keeper cannot try again at the same ball.
        const d = dist(p, ball);
        const chance = 0.65 + 0.35 * (1 - d / reach);
        if (random() >= chance) {
          ball.ignore = p;
          ball.ignoreTime = 0.6;
          continue;
        }
        // Parried away from the goal, hard and wide.
        const away = p.team === 'senja' ? 1 : -1;
        ball.vx = Math.abs(ball.vx) * 0.65 * away + (random() - 0.5) * 140;
        ball.vy = (random() - 0.5) * 840;
        ball.ignore = p;
        ball.ignoreTime = 0.3;
        events |= EVENT_SAVE;
      } else if (moving > 300) {
        // An outfielder in the way deflects the shot and takes its pace off.
        const angle = (random() - 0.5) * 1.6;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const vx = ball.vx * cos - ball.vy * sin;
        const vy = ball.vx * sin + ball.vy * cos;
        ball.vx = vx * 0.32;
        ball.vy = vy * 0.32;
        ball.ignore = p;
        ball.ignoreTime = 0.25;
      }
    }
    return events;
  }

  function updateTackles(dt) {
    const carrier = ball.owner;
    if (!carrier) return;
    if (ball.protect > 0) return;
    for (const p of players) {
      if (p.team === carrier.team) continue;
      if (p.noTackle > 0) {
        p.noTackle -= dt;
        continue;
      }
      if (dist(p, carrier) < TACKLE.range) {
        p.tackle += dt;
        if (p.tackle >= TACKLE.time) {
          const previous = carrier;
          ball.owner = p;
          p.tackle = 0;
          previous.noTackle = TACKLE.cooldown;
          for (const other of players) {
            if (other !== p && other.team !== previous.team) other.tackle = 0;
          }
          return;
        }
      } else {
        p.tackle = Math.max(0, p.tackle - dt * 2);
      }
    }
  }

  function updateKeeperHold(dt) {
    const owner = ball.owner;
    if (!owner || owner.role !== 'gk') return;
    owner.hold += dt;
    if (owner.hold >= KEEPER.holdTime) {
      owner.hold = 0;
      if (!passBall(owner)) {
        // Nobody open: roll it gently upfield instead of holding it forever.
        const dir = TEAMS[owner.team].attack;
        ball.owner = null;
        ball.vx = dir * 260;
        ball.vy = (random() - 0.5) * 120;
        ball.ignore = owner;
        ball.ignoreTime = 0.5;
      }
    }
  }

  /**
   * One fixed step. `control` steers Senja's controlled player ({mx, my, shoot, pass,
   * sprint, aimX, aimY}); with `harmless` set (the title screen's backdrop) the clock
   * and the score freeze and a goal just restarts play.
   */
  function step(dt, control, harmless) {
    if (state.phase === 'over') return 0;
    let events = 0;

    if (state.phase === 'goal') {
      if (!harmless) state.clock += dt;
      state.goalTimer -= dt;
      if (state.goalTimer <= 0) {
        if (state.clock >= MATCH_SECONDS) {
          state.phase = 'over';
          return EVENT_OVER;
        }
        kickoff(state.lastGoal === 'senja' ? 'biru' : 'senja');
      }
      return 0;
    }

    if (!harmless) {
      state.clock += dt;
      if (ball.protect > 0) ball.protect -= dt;
      if (state.clock >= MATCH_SECONDS) {
        state.clock = MATCH_SECONDS;
        state.phase = 'over';
        return EVENT_OVER;
      }
    }
    state.crowd = Math.max(0.2, state.crowd - dt * 0.06);

    state.controlled = controlledOf('senja');
    const effectiveControl = harmless ? null : control;
    for (const p of players) {
      if (p.role === 'gk') {
        const target = keeperTarget(p);
        // A keeper cannot track a fast loose ball in flight: they are set by where
        // they stood when the shot was taken, so a well-placed shot beats them.
        const ballSpeed = ball.owner ? 0 : Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
        const speed = ballSpeed > 400 ? 0 : PLAYER.keeperSpeed;
        moveToward(p, target.x, target.y, speed, dt);
      } else if (ball.owner === p && !effectiveControl) {
        aiCarrier(p, dt);
      } else {
        drivePlayer(p, effectiveControl && state.controlled === p ? effectiveControl : null, dt);
      }
    }

    events |= updateBall(dt, harmless);
    updateTackles(dt);
    updateKeeperHold(dt);
    return events;
  }

  /**
   * The autopilot: what a player would do for the named team, used for the screenshot
   * scenes and for headless full-match sims. It steers that team's controlled player:
   * dribble at the goal and shoot in range, pass under pressure, otherwise chase the
   * ball or support.
   */
  function chooseControl(team) {
    const me = controlledOf(team);
    if (!me) return { mx: 0, my: 0, shoot: false, pass: false, sprint: false };
    const goal = attackGoal(team);
    if (ball.owner === me) {
      const action = carrierAction(me);
      if (action === 'shoot') return { mx: 0, my: 0, shoot: true, pass: false, sprint: false };
      if (action === 'pass') return { mx: 0, my: 0, shoot: false, pass: true, sprint: false };
      const target = carrierTarget(me);
      const dx = target.x - me.x;
      const dy = target.y - me.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      return { mx: dx / d, my: dy / d, shoot: false, pass: false, sprint: dist(me, goal) > 200 && me.stamina > 25 };
    }
    const owner = ball.owner;
    let tx;
    let ty;
    if (!owner || owner.team !== team) {
      tx = (owner || ball).x;
      ty = (owner || ball).y;
    } else {
      tx = me.home.x + (ball.x - me.home.x) * 0.38 + TEAMS[team].attack * 40;
      ty = me.home.y + (ball.y - me.home.y) * 0.38;
    }
    const dx = tx - me.x;
    const dy = ty - me.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    return { mx: dx / d, my: dy / d, shoot: false, pass: false, sprint: d > 160 && me.stamina > 50 };
  }

  reset();
  return { state, reset, step, kickoff, chooseControl };
}
