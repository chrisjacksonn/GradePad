// "What do I need to finish with X?" worked out for one course. Like grading.js
// this is pure maths, free of the DOM and of storage, so it can be tested
// directly. The screen decides the words; this decides the figures and which
// case applies.

import { courseMark } from './grading.js';

// Weights are typed to two decimals at most, so a sum is tidied back to two.
// It keeps three weights of 33.3 from adding to 99.89999999999999.
const cents = (n) => Math.round(n * 100) / 100;

// A mark as the page prints it, to two decimals. Every comparison with the goal
// is made on this figure, so the note can never disagree with the boxed mark
// beside it about whether a goal was reached.
const printed = (mark) => Number(mark.toFixed(2));

// How far the weights entered may sit from 100 and still count as the whole
// course. Thirds typed as 33.3 add to 99.9 and sevenths typed as 14.3 to 100.1:
// that is rounding, not a missing evaluation.
const SLACK = 0.5;

// Everything the screen needs to answer "what do I need to finish with `goal`?"
//
// entries: one { grade, weight } per row, as parseNumber gives them. A row with
//   a mark and a weight is graded. A row with a weight and no mark is work
//   still to come. Any other row (no weight, or a zero weight) says nothing.
// goal: the mark to finish the course with, in percent, or null for no goal.
// rounds: true where the school rounds the final mark to a whole percentage
//   before judging it (79.5 counts as 80). Half a mark under the goal is then
//   enough. Pass the active scale's `rounds` for a goal picked from its bands.
//
// What counts as remaining: everything out of 100 that has no mark yet. If the
// rows entered add to less than 100, the part not typed in is taken as still to
// come (weights 'incomplete'). If they add to more than 100, the weights are
// read as shares of their own total (weights 'over'), the way courseMark
// already reads them.
//
// state is one of:
//   'none'        no goal given
//   'noMarks'     nothing graded yet, so the needed mark is the goal itself
//   'reachable'   `needed` on the remaining weight gets there
//   'secured'     even 0 on everything left finishes at or above the goal
//   'outOfReach'  even 100 on everything left finishes below it
//   'complete'    nothing left to earn; `met` says how it ended
export function courseTarget(entries, goal = null, { rounds = false } = {}) {
  let earned = 0; // sum of mark x weight over the graded rows
  let graded = 0;
  let listed = 0;
  let piecesLeft = 0;

  for (const { grade, weight } of entries) {
    if (weight === null || !(weight > 0)) continue;
    if (grade === null) {
      listed += weight;
      piecesLeft += 1;
    } else {
      earned += grade * weight;
      graded += weight;
    }
  }

  const gradedWeight = cents(graded);
  const listedWeight = cents(listed);
  const enteredWeight = cents(graded + listed);

  let weights = 'complete';
  if (enteredWeight < 100 - SLACK) weights = 'incomplete';
  else if (enteredWeight > 100 + SLACK) weights = 'over';

  // The whole the final mark is out of: 100 while part of the course is still
  // to be typed in, otherwise whatever the weights entered add to.
  const totalWeight = weights === 'incomplete' ? 100 : enteredWeight;
  const unlistedWeight = cents(totalWeight - enteredWeight);
  const remainingWeight = cents(totalWeight - gradedWeight);

  // The final mark if everything left averaged `mark`.
  const finishWith = (mark) => (earned + mark * remainingWeight) / totalWeight;
  const worst = finishWith(0);
  const best = finishWith(100);

  const hasGoal = goal !== null && Number.isFinite(goal);
  const threshold = hasGoal ? (rounds ? goal - 0.5 : goal) : null;

  let state = 'none';
  if (hasGoal) {
    if (remainingWeight <= 0) state = 'complete';
    else if (printed(worst) >= threshold) state = 'secured';
    else if (printed(best) < threshold) state = 'outOfReach';
    else if (gradedWeight === 0) state = 'noMarks';
    else state = 'reachable';
  }

  // The average needed across everything left. It is held inside 0 to 100
  // because the case was decided on printed marks: a goal that 100 reaches only
  // once the mark is printed still reads as "needs 100", not 100.003.
  const open = state === 'reachable' || state === 'noMarks';
  const needed = open
    ? Math.min(100, Math.max(0, (threshold * totalWeight - earned) / remainingWeight))
    : null;

  const met = state === 'complete' ? printed(worst) >= threshold : null;
  const shortBy = state === 'complete'
    ? (met ? 0 : cents(threshold - printed(worst)))
    : null;

  return {
    state,
    goal: hasGoal ? goal : null,
    threshold,
    current: courseMark(entries),
    gradedWeight,
    listedWeight,
    enteredWeight,
    unlistedWeight,
    remainingWeight,
    totalWeight,
    weights,
    piecesLeft,
    needed,
    worst,
    best,
    met,
    shortBy,
  };
}

// A needed mark as it should be written down: rounded up, never to the
// nearest, so the figure on the page always reaches the goal. 80.72 is written
// 80.8, and a whole number stays whole.
export function roundUp(value, places = 1) {
  const factor = 10 ** places;
  // The small allowance stops a figure that should be 80.7, but is held as
  // 80.70000000000002, from being written as 80.8.
  const up = Math.ceil(value * factor - 1e-9) / factor;
  return up === 0 ? 0 : up; // never a negative zero, which prints as "-0.0"
}
