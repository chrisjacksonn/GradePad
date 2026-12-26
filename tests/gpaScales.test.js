import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCALES,
  DEFAULT_SCALE_ID,
  CUSTOM_SCALE_ID,
  MOST_POINTS,
  findScale,
  bandFor,
  gradePoints,
  gpa,
  formatGpa,
  formatPoints,
  gradeNote,
  bandRanges,
  bandProblems,
  editableCopy,
  customScaleFrom,
} from '../gradepad/jsScripts/gpaScales.js';

const banded = SCALES.filter((scale) => scale.bands);

test('every scale can be listed and chosen', () => {
  const ids = SCALES.map((scale) => scale.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const scale of SCALES) {
    assert.ok(scale.name, `${scale.id} has a name`);
    assert.ok(scale.usedBy, `${scale.id} says who uses it`);
    assert.match(scale.outOf, /^\d+(\.\d+)?$/, `${scale.id} says what it is out of`);
    assert.equal(typeof scale.decimals, 'number');
  }
  assert.ok(SCALES.some((scale) => scale.id === DEFAULT_SCALE_ID));
});

test('every set of bands covers 0 to 100 from the top down', () => {
  assert.ok(banded.length > 0);
  for (const scale of banded) {
    const floors = scale.bands.map((band) => band.min);
    const points = scale.bands.map((band) => band.points);
    assert.equal(floors.at(-1), 0, `${scale.id} ends at 0`);
    assert.ok(floors[0] <= 100, `${scale.id} top band is reachable`);
    for (let i = 1; i < floors.length; i++) {
      assert.ok(floors[i] < floors[i - 1], `${scale.id} floors fall at row ${i}`);
      assert.ok(points[i] <= points[i - 1], `${scale.id} points never rise at row ${i}`);
    }
    assert.equal(points[0], Number(scale.outOf), `${scale.id} tops out at ${scale.outOf}`);
    assert.equal(points.at(-1), 0, `${scale.id} fails at 0`);
    assert.equal(typeof scale.rounds, 'boolean', `${scale.id} says whether marks are rounded`);
    assert.ok(scale.source, `${scale.id} names where its bands came from`);
  }
});

test('findScale falls back to the default for an id it does not know', () => {
  assert.equal(findScale('uoft-4').id, 'uoft-4');
  assert.equal(findScale('retired-scale').id, DEFAULT_SCALE_ID);
  assert.equal(findScale(undefined).id, DEFAULT_SCALE_ID);
});

test('on the percentage scale a mark is its own grade', () => {
  const percent = findScale('percent');
  assert.equal(bandFor(percent, 84.87), null);
  assert.equal(gradePoints(percent, 84.87), 84.87);
  assert.equal(gradeNote(percent, 84.87), '');
  assert.deepEqual(bandRanges(percent), []);
  assert.equal(
    formatGpa(percent, gpa(percent, [{ mark: 80, units: 0.5 }, { mark: 90, units: 1 }])),
    '86.67',
  );
});

test('schools that report whole percentages round the mark before banding', () => {
  const omsas = findScale('omsas-4');
  assert.equal(gradePoints(omsas, 89.5), 4.0, '89.5 is reported as 90');
  assert.equal(gradePoints(omsas, 89.49), 3.9);
  assert.equal(gradePoints(omsas, 84.5), 3.9);
  assert.equal(gradePoints(omsas, 84.4), 3.7);

  // Toronto Metropolitan's own example: "a 49.5% is rounded to 50%".
  const tmu = findScale('tmu-4.33');
  assert.equal(gradePoints(tmu, 49.5), 0.67);
  assert.equal(gradePoints(tmu, 49.4), 0);

  assert.equal(gradePoints(findScale('ottawa-10'), 79.5), 8);
});

test('schools that print bands to a decimal, or leave cut-offs to instructors, do not round', () => {
  const queens = findScale('queens-4.3');
  assert.equal(gradePoints(queens, 79.9), 3.3, "Queen's prints B+ as 77 to 79.9");
  assert.equal(gradePoints(queens, 80), 3.7);

  const us = findScale('us-4');
  assert.equal(gradePoints(us, 89.5), 3.3, '89.5 is still a B+');
  assert.equal(gradePoints(us, 90), 3.7);
  assert.equal(gradePoints(us, 59.99), 0);
  assert.equal(gradePoints(us, 60), 0.7);
});

test('the same mark is worth what each school says it is', () => {
  assert.equal(gradePoints(findScale('uoft-4'), 87), 4.0, 'Toronto gives A and A+ the same 4.0');
  assert.equal(gradePoints(findScale('omsas-4'), 87), 3.9, 'OMSAS gives 85 to 89 a 3.9');
  assert.equal(gradePoints(findScale('queens-4.3'), 92), 4.3);
  assert.equal(gradePoints(findScale('tmu-4.33'), 92), 4.33);
  assert.equal(gradePoints(findScale('mcgill-4'), 85), 4.0, 'McGill has no A+');
  assert.equal(gradePoints(findScale('mcgill-4'), 52), 1.0);
  assert.equal(gradePoints(findScale('ontario-12'), 77), 9);
  assert.equal(gradePoints(findScale('ottawa-10'), 45), 1, 'an E at Ottawa still earns a point');
  assert.equal(gradePoints(findScale('york-9'), 89), 8);
  assert.equal(gradePoints(findScale('york-9'), 90), 9);
  assert.equal(gradePoints(findScale('us-4-letters'), 89), 3);
  assert.equal(gradePoints(findScale('us-4.3'), 97), 4.0, 'an A+ starts at 98 on this table');
  assert.equal(gradePoints(findScale('us-4.33'), 98), 4.33);
  assert.equal(gradePoints(findScale('au-7'), 84), 6, 'a distinction, one short of a high distinction');
  assert.equal(gradePoints(findScale('au-7'), 50), 4);
  assert.equal(gradePoints(findScale('in-10'), 55), 6);
  assert.equal(gradePoints(findScale('in-10'), 39), 0);
  assert.equal(gradePoints(findScale('ng-5'), 45), 2);
});

test('marks outside 0 to 100 take the nearest band', () => {
  const scale = findScale('uoft-4');
  assert.equal(gradePoints(scale, 104), 4.0, 'bonus marks');
  assert.equal(gradePoints(scale, -3), 0);
  assert.equal(gradePoints(scale, null), null);
});

test('gpa converts each course first, then weights by units', () => {
  const us = findScale('us-4');
  // Converting the 90 average instead would give 3.7.
  assert.equal(formatGpa(us, gpa(us, [{ mark: 95, units: 0.5 }, { mark: 85, units: 0.5 }])), '3.50');

  const omsas = findScale('omsas-4');
  assert.equal(
    formatGpa(omsas, gpa(omsas, [{ mark: 92, units: 0.5 }, { mark: 71, units: 1 }])),
    '3.13',
    '(4.0 x 0.5 + 2.7 x 1) / 1.5',
  );

  const twelve = findScale('ontario-12');
  assert.equal(formatGpa(twelve, gpa(twelve, [{ mark: 88, units: 1 }, { mark: 74, units: 1 }])), '9.50');
});

test('gpa leaves out a course with no mark, and is empty with none', () => {
  const scale = findScale('uoft-4');
  assert.equal(gpa(scale, []), null);
  assert.equal(gpa(scale, [{ mark: null, units: 0.5 }]), null);
  assert.equal(formatGpa(scale, null), '');
  assert.equal(
    formatGpa(scale, gpa(scale, [{ mark: null, units: 0.5 }, { mark: 81, units: 0.5 }])),
    '3.70',
  );
});

test('gradeNote writes the letter and the points the way the scale quotes them', () => {
  assert.equal(gradeNote(findScale('uoft-4'), 82), 'A\u2212 3.7', 'a real minus sign');
  assert.equal(gradeNote(findScale('uoft-4'), 95), 'A+ 4.0');
  assert.equal(gradeNote(findScale('uoft-4'), 30), 'F 0.0');
  assert.equal(gradeNote(findScale('omsas-4'), 86), '3.9', 'OMSAS prints no letters');
  assert.equal(gradeNote(findScale('tmu-4.33'), 78), 'B+ 3.33');
  assert.equal(gradeNote(findScale('tmu-4.33'), 74), 'B 3.00');
  assert.equal(gradeNote(findScale('ontario-12'), 91), 'A+ 12');
  assert.equal(gradeNote(findScale('york-9'), 85), 'A 8');
  assert.equal(gradeNote(findScale('au-7'), 91), 'HD 7');
  assert.equal(gradeNote(findScale('uoft-4'), null), '');
});

test('formatPoints keeps one scale to one number of decimals', () => {
  assert.equal(formatPoints(findScale('us-4-letters'), 3), '3.0');
  assert.equal(formatPoints(findScale('queens-4.3'), 4), '4.0');
  assert.equal(formatPoints(findScale('us-4.33'), 3.67), '3.67');
  assert.equal(formatPoints(findScale('ottawa-10'), 10), '10');
});

test('bandRanges gives each band both of its ends', () => {
  const ranges = bandRanges(findScale('uoft-4'));
  assert.deepEqual(
    ranges.slice(0, 3).map(({ min, max }) => [min, max]),
    [[90, 100], [85, 89], [80, 84]],
  );
  assert.deepEqual([ranges.at(-1).min, ranges.at(-1).max], [0, 49]);
  for (const scale of banded) {
    const all = bandRanges(scale);
    assert.equal(all[0].max, 100);
    for (let i = 1; i < all.length; i++) {
      assert.equal(all[i].max, all[i - 1].min - 1, `${scale.id} leaves no gap above row ${i}`);
    }
  }
});

// ---------------------------------------------------------------------------
// The student's own scale: a copy of a published one with its cut-offs changed
// ---------------------------------------------------------------------------

// The saved form of a published scale with some of its bands changed.
// `changes` maps a letter to the new figures for its band.
function edited(id, changes = {}, rounds) {
  const scale = findScale(id);
  const copy = editableCopy(scale);
  scale.bands.forEach((band, row) => Object.assign(copy.bands[row], changes[band.letter]));
  if (rounds !== undefined) copy.rounds = rounds;
  return copy;
}

const problemsOf = (changes) => bandProblems(edited('us-4', changes).bands);

test('an untouched copy of a banded scale places every mark as the scale does', () => {
  const before = JSON.stringify(SCALES);
  for (const scale of banded) {
    const own = customScaleFrom(editableCopy(scale));
    assert.ok(own, `${scale.id} can be copied`);
    assert.equal(own.id, CUSTOM_SCALE_ID);
    assert.equal(own.base, scale.id, 'it remembers where it started');
    assert.equal(own.name, 'My scale');
    assert.ok(own.usedBy.includes(scale.name), `the list says it started from ${scale.name}`);
    assert.ok(own.source.includes(scale.name));
    assert.equal(own.outOf, scale.outOf, `${scale.id} is still out of ${scale.outOf}`);
    assert.equal(own.decimals, scale.decimals);
    assert.equal(own.rounds, scale.rounds);
    assert.deepEqual(own.bands, scale.bands);
    assert.deepEqual(bandRanges(own), bandRanges(scale));
    for (const mark of [104, 100, 97, 89.5, 89.49, 79.5, 69.9, 50, 49.5, 12, 0, -3]) {
      assert.equal(gradeNote(own, mark), gradeNote(scale, mark), `${scale.id} at ${mark}`);
    }
    assert.deepEqual(editableCopy(own), editableCopy(scale), 'and it saves as what it was built from');
  }
  assert.equal(JSON.stringify(SCALES), before, 'copying changes no published scale');
});

test('the percentage scale has nothing to edit', () => {
  assert.equal(editableCopy(findScale('percent')), null);
  assert.equal(customScaleFrom({ base: 'percent', rounds: false, bands: [] }), null);
});

test('a moved cut-off and a changed points value are what marks are then placed on', () => {
  const us = findScale('us-4');
  const own = customScaleFrom(edited('us-4', { A: { min: 94 }, B: { points: 3.1 } }));

  assert.equal(gradeNote(us, 93.4), 'A 4.0');
  assert.equal(gradeNote(own, 93.4), 'A\u2212 3.7', 'an A now starts at 94');
  assert.equal(gradeNote(own, 94), 'A 4.0');
  assert.equal(gradeNote(own, 86), 'B 3.1');
  assert.equal(gradeNote(own, 79.5), 'C+ 2.3', 'the bands that were left alone are as published');

  const courses = [{ mark: 93.4, units: 0.5 }, { mark: 79.5, units: 1 }, { mark: 86, units: 0.5 }];
  assert.equal(formatGpa(us, gpa(us, courses)), '2.90', '(4.0 x 0.5 + 2.3 x 1 + 3.0 x 0.5) / 2');
  assert.equal(formatGpa(own, gpa(own, courses)), '2.85', '(3.7 x 0.5 + 2.3 x 1 + 3.1 x 0.5) / 2');

  const ranges = bandRanges(own).map(({ min, max }) => [min, max]);
  assert.deepEqual(ranges.slice(0, 3), [[97, 100], [94, 96], [90, 93]], 'the band below takes up the slack');
  assert.equal(findScale('us-4').bands[1].min, 93, 'the published scale keeps its own cut-off');
});

test('the rounding choice decides which side of a cut-off 79.5 falls', () => {
  const exact = customScaleFrom(edited('us-4', {}, false));
  const rounded = customScaleFrom(edited('us-4', {}, true));
  assert.equal(rounded.rounds, true);
  assert.equal(gradeNote(exact, 79.5), 'C+ 2.3');
  assert.equal(gradeNote(rounded, 79.5), 'B\u2212 2.7', '79.5 counts as 80');
  assert.equal(gradeNote(rounded, 79.49), 'C+ 2.3');

  const strict = customScaleFrom(edited('uoft-4', {}, false));
  assert.equal(gradeNote(findScale('uoft-4'), 79.5), 'A\u2212 3.7');
  assert.equal(gradeNote(strict, 79.5), 'B+ 3.3', 'and rounding can be switched off as well as on');
});

test('the letters and the number of bands stay as published', () => {
  const saved = edited('uoft-4', { A: { min: 86 } });
  saved.bands[0].letter = 'Z';
  const own = customScaleFrom(saved);
  assert.deepEqual(
    own.bands.map((band) => band.letter),
    findScale('uoft-4').bands.map((band) => band.letter),
    'a letter that turns up in what was saved is not believed',
  );

  const plain = customScaleFrom(edited('omsas-4'));
  assert.ok(plain.bands.every((band) => !('letter' in band)), 'OMSAS prints no letters, so its copy has none');
  assert.equal(gradeNote(plain, 86), '3.9');

  const short = edited('us-4');
  short.bands.splice(3, 1);
  assert.equal(customScaleFrom(short), null, 'a band cannot be dropped');
  const long = edited('us-4');
  long.bands.splice(3, 0, { min: 88, points: 3.5 });
  assert.equal(customScaleFrom(long), null, 'or added');
});

test('what a GPA is out of follows the top band of an edited scale', () => {
  const outOf = (id, changes) => customScaleFrom(edited(id, changes)).outOf;
  assert.equal(outOf('us-4', {}), '4.0');
  assert.equal(outOf('us-4', { 'A+': { points: 4.3 } }), '4.3');
  assert.equal(outOf('us-4', { 'A+': { points: 4.33 } }), '4.33');
  assert.equal(outOf('us-4', { 'A+': { points: 5 } }), '5.0', 'written the way the published scale writes 4.0');
  assert.equal(outOf('ontario-12', { 'A+': { points: 11 } }), '11', 'and a scale quoted in whole numbers stays whole');
  assert.equal(outOf('ontario-12', { 'A+': { points: 12.5 } }), '12.5');

  const own = customScaleFrom(edited('us-4', { 'A+': { points: 4.3 } }));
  assert.equal(gradeNote(own, 98), 'A+ 4.3');
  assert.equal(gradeNote(own, 95), 'A 4.0');
  assert.equal(formatGpa(own, gpa(own, [{ mark: 98, units: 1 }])), '4.30');
});

test('edited points are kept to hundredths, and written to as many places as they need', () => {
  const own = customScaleFrom(edited('us-4', { 'B+': { points: 3.3333333 }, B: { points: 3.05 } }));
  assert.equal(own.bands[3].points, 3.33);
  assert.equal(gradeNote(own, 88), 'B+ 3.33');
  assert.equal(gradeNote(own, 95), 'A 4.00', 'one scale keeps to one number of decimals');
  assert.equal(gradeNote(own, 84), 'B 3.05');
  assert.equal(editableCopy(own).bands[3].points, 3.33, 'and saved that way');
});

test('bandProblems finds nothing wrong with any published scale', () => {
  for (const scale of banded) assert.deepEqual(bandProblems(scale.bands), [], scale.id);
  assert.deepEqual(problemsOf({}), []);
  assert.deepEqual(problemsOf({ A: { min: 96 }, 'A-': { min: 95 }, 'D-': { min: 1 } }), [], 'bands may sit side by side');
  assert.deepEqual(problemsOf({ 'A+': { min: 100 } }), [], 'a top band can ask for full marks');
  assert.deepEqual(problemsOf({ B: { points: 3.3 } }), [], 'two bands may be worth the same');
});

test('bandProblems says which start cannot stand, and why', () => {
  const start = (row, problem) => [{ row, field: 'min', problem }];

  for (const nothing of [null, undefined, NaN, Infinity, '93', '']) {
    assert.deepEqual(problemsOf({ A: { min: nothing } }), start(1, 'missing'), `${nothing} is not a start`);
  }
  assert.deepEqual(problemsOf({ A: { min: 93.5 } }), start(1, 'fraction'));
  assert.deepEqual(problemsOf({ 'A+': { min: 101 } }), start(0, 'outside'));
  assert.deepEqual(problemsOf({ 'D-': { min: 0 } }), start(11, 'outside'), 'only the bottom band starts at 0');
  assert.deepEqual(problemsOf({ 'D-': { min: -5 } }), start(11, 'outside'));
  assert.deepEqual(problemsOf({ F: { min: 5 } }), start(12, 'outside'), 'and the bottom band must, or marks under it fall through');

  assert.deepEqual(problemsOf({ A: { min: 97 } }), start(1, 'order'), 'two bands cannot start at the same mark');
  assert.deepEqual(problemsOf({ A: { min: 99 } }), start(1, 'order'));
  assert.deepEqual(problemsOf({ A: { min: 89 } }), start(2, 'order'), 'reported against the lower of the two');
  assert.deepEqual(problemsOf({ 'A+': { min: 92 } }), start(1, 'order'));
});

test('bandProblems says which points cannot stand, and why', () => {
  const points = (row, problem) => [{ row, field: 'points', problem }];

  for (const nothing of [null, undefined, NaN, '3.0']) {
    assert.deepEqual(problemsOf({ B: { points: nothing } }), points(4, 'missing'), `${nothing} is not a number of points`);
  }
  assert.deepEqual(problemsOf({ F: { points: -1 } }), points(12, 'outside'), 'points are never negative');
  assert.deepEqual(problemsOf({ 'A+': { points: MOST_POINTS + 0.5 } }), points(0, 'outside'));
  assert.deepEqual(problemsOf({ 'A+': { points: MOST_POINTS } }), []);
  assert.deepEqual(problemsOf({ B: { points: 3.4 } }), points(4, 'rises'), 'a B worth more than a B+');
  assert.deepEqual(problemsOf({ 'B+': { points: 2.5 } }), points(4, 'rises'), 'reported against the lower of the two');
  assert.deepEqual(problemsOf({ F: { points: 0.7 } }), [], 'the bottom band may be worth as much as the one above');

  const worth = (figure) => Object.fromEntries(findScale('us-4').bands.map((band) => [band.letter, { points: figure }]));
  assert.deepEqual(problemsOf(worth(0)), points(0, 'nothing'), 'a scale where every grade is worth 0');
  assert.deepEqual(problemsOf(worth(0.004)), points(0, 'nothing'), 'or is worth 0 once it is kept to hundredths');
  assert.equal(customScaleFrom({ ...edited('us-4', worth(0.004)) }), null);
  assert.deepEqual(problemsOf(worth(0.005)), [], 'the smallest top grade there can be');
  assert.equal(customScaleFrom(edited('us-4', worth(0.005))).outOf, '0.01');
});

test('bandProblems lists everything wrong from the top down, each thing once', () => {
  assert.deepEqual(
    problemsOf({ A: { min: null } }),
    [{ row: 1, field: 'min', problem: 'missing' }],
    'the band under an empty box is not blamed for it',
  );
  assert.deepEqual(
    problemsOf({ A: { min: 89.5 } }),
    [{ row: 1, field: 'min', problem: 'fraction' }],
    'nor the band under a start that is not whole, though 90 is not below 89.5',
  );
  assert.deepEqual(
    problemsOf({ D: { points: -2 } }),
    [{ row: 10, field: 'points', problem: 'outside' }],
    'nor the band under negative points, though 0.7 is more than -2',
  );
  assert.deepEqual(
    problemsOf({ 'A+': { points: null }, A: { min: 90.5 }, 'A-': { points: 4.1 }, C: { min: 80 }, D: { points: -2 } }),
    [
      { row: 0, field: 'points', problem: 'missing' },
      { row: 1, field: 'min', problem: 'fraction' },
      { row: 2, field: 'points', problem: 'rises' },
      { row: 7, field: 'min', problem: 'order' },
      { row: 10, field: 'points', problem: 'outside' },
    ],
  );
});

test('customScaleFrom refuses anything that does not make a scale', () => {
  const good = () => edited('us-4', { A: { min: 94 } });
  assert.ok(customScaleFrom(good()));

  const damaged = {
    'nothing saved': undefined,
    'a null left by a reset': null,
    'a string': 'us-4',
    'a number': 4,
    'a list': [],
    'an empty object': {},
    'a scale that no longer exists': { ...good(), base: 'retired-scale' },
    'no base': { ...good(), base: undefined },
    'no rounding choice': { base: 'us-4', bands: good().bands },
    'a rounding choice that is not yes or no': { ...good(), rounds: 'yes' },
    'no bands': { base: 'us-4', rounds: false },
    'bands that are not a list': { ...good(), bands: 'A,B,C' },
    'half the bands': { ...good(), bands: good().bands.slice(0, 6) },
    'a band that is missing': { ...good(), bands: good().bands.map((band, row) => (row === 4 ? null : band)) },
    'a band that is not an object': { ...good(), bands: good().bands.map((band, row) => (row === 4 ? 83 : band)) },
    'a start saved as text': edited('us-4', { A: { min: '94' } }),
    'a start with no number': edited('us-4', { A: { min: null } }),
    'a start that is not whole': edited('us-4', { A: { min: 93.5 } }),
    'starts out of order': edited('us-4', { A: { min: 85 } }),
    'a start over 100': edited('us-4', { 'A+': { min: 120 } }),
    'a bottom band above 0': edited('us-4', { F: { min: 10 } }),
    'points with no number': edited('us-4', { B: { points: null } }),
    'negative points': edited('us-4', { F: { points: -1 } }),
    'points that rise': edited('us-4', { C: { points: 3.9 } }),
    'points beyond reason': edited('us-4', { 'A+': { points: 4e6 } }),
  };
  for (const [what, saved] of Object.entries(damaged)) {
    assert.equal(customScaleFrom(saved), null, what);
  }
});

test('an edited scale still covers 0 to 100 from the top down, like a published one', () => {
  const own = customScaleFrom(edited(
    'us-4',
    { 'A+': { min: 100, points: 4.3 }, A: { min: 94 }, 'D-': { min: 1 }, B: { points: 3.25 } },
    true,
  ));
  const floors = own.bands.map((band) => band.min);
  const points = own.bands.map((band) => band.points);
  assert.equal(floors.at(-1), 0);
  for (let i = 1; i < floors.length; i++) {
    assert.ok(floors[i] < floors[i - 1]);
    assert.ok(points[i] <= points[i - 1]);
  }
  assert.equal(points[0], Number(own.outOf));
  assert.match(own.outOf, /^\d+(\.\d+)?$/);

  const ranges = bandRanges(own);
  assert.equal(ranges[0].max, 100);
  for (let i = 1; i < ranges.length; i++) assert.equal(ranges[i].max, ranges[i - 1].min - 1);
  assert.deepEqual([ranges[0].min, ranges[0].max], [100, 100], 'a band one mark wide');
  assert.deepEqual([ranges.at(-1).min, ranges.at(-1).max], [0, 0]);

  // Every whole mark lands in exactly the band whose range holds it.
  for (let mark = 0; mark <= 100; mark++) {
    const band = bandFor(own, mark);
    const range = ranges.find((candidate) => candidate.min === band.min);
    assert.ok(mark >= range.min && mark <= range.max, `${mark} is inside ${range.min}-${range.max}`);
  }
  assert.equal(gradePoints(own, 0.4), 0, 'rounded down to 0, the bottom band');
  assert.equal(gradePoints(own, 0.5), 0.7, 'rounded up to 1');
});
