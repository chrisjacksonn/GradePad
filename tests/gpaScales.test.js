import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCALES,
  DEFAULT_SCALE_ID,
  findScale,
  bandFor,
  gradePoints,
  gpa,
  formatGpa,
  formatPoints,
  gradeNote,
  bandRanges,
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
