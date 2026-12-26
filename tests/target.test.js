import test from 'node:test';
import assert from 'node:assert/strict';
import { courseTarget, roundUp } from '../gradepad/jsScripts/target.js';
import { courseMark } from '../gradepad/jsScripts/grading.js';

const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, message ?? `expected ${expected}, got ${actual}`);

// A course part way through the term: 45% graded at 79.11, an assignment and
// the final still to come.
const stat231 = () => [
  { grade: 88, weight: 5 },
  { grade: 92, weight: 5 },
  { grade: 81, weight: 10 },
  { grade: 74, weight: 25 },
  { grade: null, weight: 5 },
  { grade: null, weight: 50 },
];

test('no goal means no answer, but the course is still measured', () => {
  const t = courseTarget(stat231());
  assert.equal(t.state, 'none');
  assert.equal(t.goal, null);
  assert.equal(t.threshold, null);
  assert.equal(t.needed, null);
  assert.equal(t.met, null);
  assert.equal(t.remainingWeight, 55);
  close(t.current, courseMark(stat231()));
  assert.equal(courseTarget(stat231(), null).state, 'none');
  assert.equal(courseTarget(stat231(), NaN).state, 'none', 'a goal that is not a number is no goal');
});

test('one final left: the textbook formula', () => {
  // (goal - current x (1 - w)) / w, with current 80 and a final worth 40%.
  const t = courseTarget([{ grade: 80, weight: 60 }, { grade: null, weight: 40 }], 85);
  assert.equal(t.state, 'reachable');
  close(t.needed, (85 - 80 * 0.6) / 0.4);
  assert.equal(t.remainingWeight, 40);
  assert.equal(t.piecesLeft, 1);
  close(t.worst, 48, 'a zero on the final leaves 48');
  close(t.best, 88, 'full marks on the final gives 88');
  assert.equal(t.weights, 'complete');
});

test('several pieces left: one average across all of them', () => {
  const t = courseTarget(stat231(), 80);
  assert.equal(t.state, 'reachable');
  assert.equal(t.piecesLeft, 2);
  assert.equal(t.gradedWeight, 45);
  assert.equal(t.listedWeight, 55);
  assert.equal(t.enteredWeight, 100);
  assert.equal(t.unlistedWeight, 0);
  assert.equal(t.remainingWeight, 55);
  assert.equal(t.totalWeight, 100);
  close(t.needed, (80 * 100 - 3560) / 55);
  assert.equal(roundUp(t.needed), 80.8, 'written down as 80.8, not 80.7');
  close(t.worst, 35.6);
  close(t.best, 90.6);
});

test('getting the needed mark on everything left lands on the goal', () => {
  const entries = stat231();
  const { needed } = courseTarget(entries, 85);
  const finished = entries.map((e) => (e.grade === null ? { ...e, grade: needed } : e));
  close(courseMark(finished), 85);
  const rounded = entries.map((e) => (e.grade === null ? { ...e, grade: roundUp(needed) } : e));
  assert.ok(courseMark(rounded) >= 85, 'the figure as written reaches the goal too');
});

test('weights that stop short of 100: the part not typed in is still to come', () => {
  // 45% graded, a 25% project listed, and the 30% final not entered yet.
  const t = courseTarget(
    [{ grade: 88, weight: 20 }, { grade: 72, weight: 25 }, { grade: null, weight: 25 }],
    80,
  );
  assert.equal(t.weights, 'incomplete');
  assert.equal(t.gradedWeight, 45);
  assert.equal(t.listedWeight, 25);
  assert.equal(t.enteredWeight, 70, 'what the rows on the sheet add to');
  assert.equal(t.unlistedWeight, 30);
  assert.equal(t.remainingWeight, 55);
  assert.equal(t.totalWeight, 100);
  assert.equal(t.piecesLeft, 1);
  close(t.needed, (8000 - (88 * 20 + 72 * 25)) / 55);
});

test('only graded rows typed in: all of the rest is unlisted', () => {
  const t = courseTarget([{ grade: 70, weight: 30 }, { grade: 90, weight: 30 }], 75);
  assert.equal(t.state, 'reachable');
  assert.equal(t.weights, 'incomplete');
  assert.equal(t.piecesLeft, 0);
  assert.equal(t.listedWeight, 0);
  assert.equal(t.unlistedWeight, 40);
  assert.equal(t.remainingWeight, 40);
  close(t.needed, (7500 - 4800) / 40);
});

test('weights that add to more than 100 are read as shares of their total', () => {
  const t = courseTarget([{ grade: 80, weight: 60 }, { grade: null, weight: 60 }], 85);
  assert.equal(t.weights, 'over');
  assert.equal(t.enteredWeight, 120);
  assert.equal(t.totalWeight, 120);
  assert.equal(t.unlistedWeight, 0);
  assert.equal(t.remainingWeight, 60);
  close(t.needed, 90, 'half the course at 80 needs 90 on the other half');
  close(t.best, 90);
  close(t.worst, 40);
});

test('weights a rounding error away from 100 count as the whole course', () => {
  const thirds = courseTarget(
    [{ grade: 80, weight: 33.3 }, { grade: 70, weight: 33.3 }, { grade: null, weight: 33.3 }],
    80,
  );
  assert.equal(thirds.weights, 'complete');
  assert.equal(thirds.totalWeight, 99.9);
  assert.equal(thirds.unlistedWeight, 0, 'no phantom 0.1% of work is invented');
  assert.equal(thirds.remainingWeight, 33.3);
  close(thirds.needed, 90);

  const sevenths = courseTarget(Array(7).fill({ grade: 75, weight: 14.3 }), 70);
  assert.equal(sevenths.weights, 'complete');
  assert.equal(sevenths.state, 'complete');
});

test('goal already secured: even a zero on the rest gets there', () => {
  const t = courseTarget([{ grade: 92, weight: 80 }, { grade: null, weight: 20 }], 70);
  assert.equal(t.state, 'secured');
  assert.equal(t.needed, null);
  close(t.worst, 73.6);
  close(t.best, 93.6);
  assert.equal(t.met, null, 'met is only answered once nothing is left');
});

test('goal out of reach: even full marks on the rest falls short', () => {
  const t = courseTarget([{ grade: 62, weight: 70 }, { grade: null, weight: 30 }], 80);
  assert.equal(t.state, 'outOfReach');
  assert.equal(t.needed, null);
  close(t.best, 73.4);
  close(t.worst, 43.4);
});

test('the edges of reach belong to the kinder side', () => {
  // Needing exactly 100 is still reachable, and needing exactly 0 is secured.
  const full = courseTarget([{ grade: 70, weight: 50 }, { grade: null, weight: 50 }], 85);
  assert.equal(full.state, 'reachable');
  assert.equal(full.needed, 100);

  const zero = courseTarget([{ grade: 80, weight: 50 }, { grade: null, weight: 50 }], 40);
  assert.equal(zero.state, 'secured');
});

test('awkward decimals do not tip a goal that 100 just reaches out of reach', () => {
  // Best case is 66.6 x 0.333 + 66.7 = 88.8778: reachable only with 100.
  const entries = [{ grade: 66.6, weight: 33.3 }, { grade: null, weight: 66.7 }];
  const t = courseTarget(entries, 88.88);
  assert.equal(t.state, 'reachable', 'the printed best mark is 88.88');
  assert.ok(t.needed <= 100);
  assert.equal(roundUp(t.needed), 100);
  assert.equal(courseTarget(entries, 88.89).state, 'outOfReach');
});

test('nothing left to earn: the goal was met or it was missed', () => {
  const done = [{ grade: 80, weight: 50 }, { grade: 90, weight: 50 }];
  const met = courseTarget(done, 85);
  assert.equal(met.state, 'complete');
  assert.equal(met.met, true);
  assert.equal(met.shortBy, 0);
  assert.equal(met.remainingWeight, 0);
  assert.equal(met.piecesLeft, 0);
  assert.equal(met.needed, null);
  close(met.worst, 85);
  close(met.best, 85, 'with nothing left the best and the worst are the mark itself');

  const missed = courseTarget(done, 88.6);
  assert.equal(missed.state, 'complete');
  assert.equal(missed.met, false);
  assert.equal(missed.shortBy, 3.6);
});

test('no marks yet: the needed mark is the goal itself', () => {
  const listed = courseTarget([{ grade: null, weight: 40 }, { grade: null, weight: 60 }], 80);
  assert.equal(listed.state, 'noMarks');
  assert.equal(listed.current, null);
  assert.equal(listed.needed, 80);
  assert.equal(listed.remainingWeight, 100);
  assert.equal(listed.piecesLeft, 2);
  assert.equal(listed.worst, 0);
  assert.equal(listed.best, 100);

  const blank = courseTarget([], 80);
  assert.equal(blank.state, 'noMarks');
  assert.equal(blank.needed, 80);
  assert.equal(blank.remainingWeight, 100);
  assert.equal(blank.unlistedWeight, 100);

  const partlyListed = courseTarget([{ grade: null, weight: 30 }], 75);
  assert.equal(partlyListed.state, 'noMarks');
  assert.equal(partlyListed.needed, 75);
  assert.equal(partlyListed.weights, 'incomplete');
});

test('a school that rounds the final mark needs half a mark less', () => {
  const entries = [{ grade: 80, weight: 60 }, { grade: null, weight: 40 }];
  const exact = courseTarget(entries, 85);
  const rounding = courseTarget(entries, 85, { rounds: true });
  assert.equal(exact.threshold, 85);
  assert.equal(rounding.threshold, 84.5);
  assert.equal(rounding.goal, 85, 'the goal is reported as it was given');
  close(rounding.needed, (84.5 - 48) / 0.4);
  assert.ok(rounding.needed < exact.needed);
});

test('rounding decides a finished course the way the school would', () => {
  const at = (grade) => [{ grade, weight: 100 }];
  assert.equal(courseTarget(at(79.5), 80, { rounds: true }).met, true, '79.5 is an 80');
  assert.equal(courseTarget(at(79.49), 80, { rounds: true }).met, false);
  assert.equal(courseTarget(at(79.5), 80).met, false, 'without rounding 79.5 is not 80');
  assert.equal(courseTarget(at(79.5), 80).shortBy, 0.5);
});

test('a goal is judged on the mark as printed', () => {
  // 79.996 is boxed as 80.00%, so the goal of 80 reads as met beside it.
  assert.equal(courseTarget([{ grade: 79.996, weight: 100 }], 80).met, true);
  assert.equal(courseTarget([{ grade: 79.99, weight: 100 }], 80).met, false);
});

test('rows that say nothing are left out', () => {
  const t = courseTarget(
    [
      { grade: 80, weight: 50 },
      { grade: 95, weight: null }, // a mark with no weight
      { grade: 0, weight: 0 }, // a zero weight cannot move a mark
      { grade: null, weight: null }, // a blank row
      { grade: null, weight: 0 },
      { grade: null, weight: 50 },
    ],
    85,
  );
  assert.equal(t.gradedWeight, 50);
  assert.equal(t.listedWeight, 50);
  assert.equal(t.piecesLeft, 1);
  close(t.needed, 90);
});

test('bonus marks over 100 count towards the goal', () => {
  const t = courseTarget([{ grade: 110, weight: 50 }, { grade: null, weight: 50 }], 90);
  close(t.needed, 70);
  close(t.worst, 55);
});

test('a zero is a mark, not work still to come', () => {
  const t = courseTarget([{ grade: 0, weight: 20 }, { grade: null, weight: 80 }], 60);
  assert.equal(t.gradedWeight, 20);
  assert.equal(t.piecesLeft, 1);
  close(t.needed, 75);
});

test('roundUp never rounds a needed mark down', () => {
  assert.equal(roundUp(80.72), 80.8);
  assert.equal(roundUp(80.701), 80.8);
  assert.equal(roundUp(80.7), 80.7, 'a figure already at one decimal stays put');
  assert.equal(roundUp(0.1 + 0.2), 0.3, 'floating point dust is not a reason to round up');
  assert.equal(roundUp(89), 89);
  assert.equal(roundUp(99.96), 100);
  assert.equal(roundUp(79.501, 0), 80);
  assert.equal(roundUp(80.721, 2), 80.73);
  assert.ok(Object.is(roundUp(0), 0), 'zero is not written as -0');
});
