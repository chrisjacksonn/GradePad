import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNumber,
  readFigure,
  readMark,
  readWeight,
  readGoal,
  lostPoints,
  courseMark,
  weightedAverage,
} from '../gradepad/jsScripts/grading.js';

test('parseNumber reads marks and rejects junk', () => {
  assert.equal(parseNumber('84.32'), 84.32);
  assert.equal(parseNumber('84.32%'), 84.32, 'the mark cell renders a percent sign');
  assert.equal(parseNumber('0'), 0);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('   '), null);
  assert.equal(parseNumber('abc'), null);
  assert.equal(parseNumber(undefined), null);
  assert.equal(parseNumber(Infinity), null);
});

test('readFigure reads a plain percentage', () => {
  assert.equal(readFigure('85'), 85);
  assert.equal(readFigure('85.5'), 85.5);
  assert.equal(readFigure('0'), 0);
  assert.equal(readFigure('104'), 104, 'bonus marks are a figure like any other');
  assert.equal(readFigure('.5'), 0.5);
  assert.equal(readFigure('5.'), 5, 'a figure half typed, on its way to 5.5');
  assert.equal(readFigure(85.5), 85.5, 'a number is read as it would be written');
});

test('readFigure takes a comma as the decimal mark', () => {
  assert.equal(readFigure('85,5'), 85.5, 'a number field made this 855');
  assert.equal(readFigure('85,25'), 85.25);
  assert.equal(readFigure('0,25'), 0.25);
  assert.equal(readFigure('0,125'), 0.13, 'nothing is counted in thousands from a leading zero');
  assert.equal(readFigure(',5'), 0.5);
});

test('readFigure refuses a comma that could be setting off thousands', () => {
  for (const text of ['1,234', '12,345', '85,125', '-1,234', '1,234/2,000', '17/1,000']) {
    assert.ok(Number.isNaN(readFigure(text)), `expected "${text}" to be unreadable`);
  }
  assert.equal(readFigure('1.234'), 1.23, 'a point is always the decimal mark');
});

test('readFigure turns a fraction into its percentage', () => {
  assert.equal(readFigure('17/20'), 85, 'a number field made this 1720');
  assert.equal(readFigure('85.5 / 100'), 85.5, 'a number field made this 85.51');
  assert.equal(readFigure('17 /20'), 85);
  assert.equal(readFigure('8,5/10'), 85);
  assert.equal(readFigure('0/20'), 0);
  assert.equal(readFigure('23/20'), 115, 'a bonus question can take a mark over the total');
});

test('readFigure allows spaces and a percent sign', () => {
  assert.equal(readFigure('  85  '), 85);
  assert.equal(readFigure('85%'), 85);
  assert.equal(readFigure('85.5 %'), 85.5);
  assert.equal(readFigure(' 17 / 20 '), 85);
});

test('readFigure keeps two decimals, as the sheet shows and saves', () => {
  assert.equal(readFigure('2/3'), 66.67);
  assert.equal(readFigure('1/3'), 33.33);
  assert.equal(readFigure('85.555'), 85.56);
  assert.equal(readFigure('99.999'), 100);
});

test('readFigure reads a sign, so a range can refuse it by name', () => {
  assert.equal(readFigure('-5'), -5);
  assert.equal(readFigure('\u22125'), -5, 'a real minus sign, as pasted from a page');
  assert.equal(readFigure('+5'), 5);
  assert.ok(Object.is(readFigure('-0'), 0), 'never a negative zero');
});

test('readFigure gives null for an empty field', () => {
  assert.equal(readFigure(''), null);
  assert.equal(readFigure('   '), null);
  assert.equal(readFigure(null), null);
  assert.equal(readFigure(undefined), null);
});

test('readFigure never guesses at text that is not a figure', () => {
  const unreadable = [
    'abc', 'A+', '1e', '1e3', '-', '%', '/', '17/', '/20', '17/20/3', '17/0',
    '17/20%', '85%%', '1,234.5', '1.234,5', '1 000', '12 34', '85 percent',
    '17\\20', '0x10', 'Infinity', 'NaN',
  ];
  for (const text of unreadable) {
    assert.ok(Number.isNaN(readFigure(text)), `expected "${text}" to be unreadable`);
  }
  assert.ok(Number.isNaN(readFigure('9'.repeat(400))), 'too large to be a number at all');
});

test('readMark takes a mark from 0 to 150', () => {
  assert.deepEqual(readMark('17/20'), { value: 85, problem: null, text: '85' });
  assert.deepEqual(readMark('85,5'), { value: 85.5, problem: null, text: '85.5' });
  assert.deepEqual(readMark('0'), { value: 0, problem: null, text: '0' });
  assert.deepEqual(readMark('150'), { value: 150, problem: null, text: '150' });
  assert.deepEqual(readMark('110'), { value: 110, problem: null, text: '110' });
});

test('readMark leaves out a mark it cannot use, and keeps what was typed', () => {
  assert.deepEqual(readMark('1000'), { value: null, problem: 'outOfRange', text: '1000' });
  assert.deepEqual(readMark('150.01'), { value: null, problem: 'outOfRange', text: '150.01' });
  assert.deepEqual(readMark('-5'), { value: null, problem: 'outOfRange', text: '-5' });
  assert.deepEqual(
    readMark(' 17/2 '),
    { value: null, problem: 'outOfRange', text: '17/2' },
    'a slip in a fraction stays as typed, so it can be seen and mended',
  );
  assert.deepEqual(readMark('abc'), { value: null, problem: 'unreadable', text: 'abc' });
  assert.deepEqual(readMark('1e3'), { value: null, problem: 'unreadable', text: '1e3' });
});

test('readMark has no problem with an empty field', () => {
  assert.deepEqual(readMark(''), { value: null, problem: null, text: '' });
  assert.deepEqual(readMark('   '), { value: null, problem: null, text: '' });
});

test('readWeight takes a weight from 0 to 100', () => {
  assert.deepEqual(readWeight('0'), { value: 0, problem: null, text: '0' }, 'a row that counts for nothing');
  assert.deepEqual(readWeight('25'), { value: 25, problem: null, text: '25' });
  assert.deepEqual(readWeight('12,5'), { value: 12.5, problem: null, text: '12.5' });
  assert.deepEqual(readWeight('20%'), { value: 20, problem: null, text: '20' });
  assert.deepEqual(readWeight('100'), { value: 100, problem: null, text: '100' });
  assert.deepEqual(readWeight('1/4'), { value: 25, problem: null, text: '25' });
  assert.deepEqual(readWeight(''), { value: null, problem: null, text: '' });
});

test('readWeight leaves out a weight it cannot use', () => {
  assert.deepEqual(readWeight('-10'), { value: null, problem: 'outOfRange', text: '-10' });
  assert.deepEqual(readWeight('150'), { value: null, problem: 'outOfRange', text: '150' });
  assert.deepEqual(readWeight('100.01'), { value: null, problem: 'outOfRange', text: '100.01' });
  assert.deepEqual(readWeight('heavy'), { value: null, problem: 'unreadable', text: 'heavy' });
});

test('readGoal reads a goal like a mark, without a range', () => {
  assert.deepEqual(readGoal('80'), { value: 80, problem: null, text: '80' });
  assert.deepEqual(readGoal('79,5'), { value: 79.5, problem: null, text: '79.5' });
  assert.deepEqual(readGoal('16/20'), { value: 80, problem: null, text: '80' });
  assert.deepEqual(readGoal('120'), { value: 120, problem: null, text: '120' });
  assert.deepEqual(readGoal(''), { value: null, problem: null, text: '' });
  assert.deepEqual(readGoal('an A'), { value: null, problem: 'unreadable', text: 'an A' });
});

test('a row with an unusable figure scores nothing', () => {
  const row = (mark, weight) => lostPoints(readMark(mark).value, readWeight(weight).value);
  assert.equal(row('17/20', '10'), -1.5);
  assert.equal(row('1000', '10'), null);
  assert.equal(row('abc', '10'), null);
  assert.equal(row('80', '150'), null);
  assert.equal(row('80', '0'), null);
});

test('lostPoints measures the gap from full marks against the weight', () => {
  assert.equal(lostPoints(80, 10), -2);
  assert.equal(lostPoints(100, 20), 0);
  assert.equal(lostPoints(110, 10), 1, 'bonus marks read as a gain');
});

test('lostPoints treats an unscorable row as nothing', () => {
  assert.equal(lostPoints(null, 10), null);
  assert.equal(lostPoints(80, null), null);
  assert.equal(lostPoints(80, 0), null, 'a zero-weight row cannot move a mark');
});

test('courseMark averages over the weight entered so far', () => {
  assert.equal(courseMark([{ grade: 80, weight: 50 }]), 80);
  assert.equal(
    courseMark([{ grade: 80, weight: 50 }, { grade: 90, weight: 50 }]),
    85,
  );
  assert.equal(
    courseMark([{ grade: 90, weight: 30 }]),
    90,
    'a course only 30% graded reads 90, not 27',
  );
});

test('courseMark ignores rows that are not scorable', () => {
  assert.equal(courseMark([]), null);
  assert.equal(courseMark([{ grade: null, weight: 50 }]), null);
  assert.equal(courseMark([{ grade: 80, weight: null }]), null);
  assert.equal(
    courseMark([{ grade: 80, weight: 50 }, { grade: 0, weight: 0 }]),
    80,
    'a zero-weight row must not drag the mark down',
  );
});

test('courseMark keeps a zero grade in the average', () => {
  assert.equal(courseMark([{ grade: 0, weight: 50 }, { grade: 100, weight: 50 }]), 50);
});

test('weightedAverage weights each course by its units', () => {
  assert.equal(
    weightedAverage([{ mark: 90, units: 0.5 }, { mark: 80, units: 0.5 }]),
    85,
  );
  const mixed = weightedAverage([{ mark: 90, units: 0.5 }, { mark: 80, units: 1 }]);
  assert.ok(Math.abs(mixed - 83.3333) < 0.001, `expected ~83.33, got ${mixed}`);
});

test('weightedAverage reports nothing when no course carries a mark', () => {
  assert.equal(weightedAverage([]), null);
  assert.equal(weightedAverage([{ mark: null, units: 0.5 }]), null);
  assert.equal(weightedAverage([{ mark: 90, units: null }]), null);
});
