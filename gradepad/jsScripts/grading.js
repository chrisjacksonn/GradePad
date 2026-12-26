// Pure grade maths, deliberately free of the DOM and of storage so it can be
// tested directly. gradeCalc.js keeps the element reading and writing.

// parseFloat that reports "not a number" as null instead of NaN, so callers can
// use a plain null check. Tolerates the trailing % the mark cell displays.
export function parseNumber(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

// Reads a figure the way a student writes one down, as a percentage. It may
// use a point or a comma for the decimal mark ("85.5", "85,5"), may end in a
// percent sign ("85%"), and may be a fraction of the marks available ("17/20"
// is 85). Spaces around any part of it are ignored.
//
// Returns the number to two decimals, which is as fine as the sheet shows and
// saves. An empty field is null. Anything else is NaN: text that is not a
// figure is never guessed at, the way a number field guessed "17/20" to be
// 1720 and "85,5" to be 855.
//
// There are no thousands separators and no exponents. A mark never needs
// either, and reading "1,234.5" or "1e3" as a mark would be a guess. So would
// "1,234": written like that a comma could be the decimal mark or could be
// setting off the thousands, and the two readings are a thousand times apart.
const NUMBER = '(?:\\d+[.,]?\\d*|[.,]\\d+)';
const FIGURE = new RegExp(`^([+-]?${NUMBER})\\s*(?:%|/\\s*(${NUMBER}))?$`);
const THOUSANDS = /^[+-]?[1-9]\d{0,2},\d{3}$/;
const toNumber = (written) => (THOUSANDS.test(written) ? NaN : Number(written.replace(',', '.')));

export function readFigure(text) {
  // A minus sign pasted from a page is often the real one, not a hyphen.
  const written = String(text ?? '').replace(/\u2212/g, '-').trim();
  if (written === '') return null;

  const parts = FIGURE.exec(written);
  if (!parts) return NaN;

  let value = toNumber(parts[1]);
  if (parts[2] !== undefined) {
    const outOf = toNumber(parts[2]);
    if (outOf === 0) return NaN;
    value = (value / outOf) * 100;
  }
  if (!Number.isFinite(value)) return NaN;

  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded; // never a negative zero
}

// A figure as one field of a sheet takes it. `value` is the number to work
// with, or null when there is none to use: the field is empty, or it has a
// `problem`. That is 'unreadable' for text that is not a figure and
// 'outOfRange' for a figure the field cannot hold. `text` is what the field
// should show once it is left, and what is saved: the percentage itself when
// the figure is usable, and otherwise what was typed, left as it is for the
// student to correct.
function reading(text, allowed) {
  const value = readFigure(text);
  if (value === null) return { value: null, problem: null, text: '' };

  const typed = String(text).trim();
  if (Number.isNaN(value)) return { value: null, problem: 'unreadable', text: typed };
  if (!allowed(value)) return { value: null, problem: 'outOfRange', text: typed };
  return { value, problem: null, text: String(value) };
}

// A mark runs from 0 to 150. Bonus marks over 100 are real, and 1000 is a typo.
export function readMark(text) {
  return reading(text, (mark) => mark >= 0 && mark <= 150);
}

// A weight is a share of the course, from 0 to 100. A weight of 0 is allowed:
// a practice quiz that counts for nothing is real, and a syllabus fill writes 0
// for an item it found no weight for. Such a row is simply not counted.
export function readWeight(text) {
  return reading(text, (weight) => weight >= 0 && weight <= 100);
}

// A goal is a mark to finish with, and is held to nothing beyond being a
// figure: a goal over 100 is answered on the sheet as out of reach.
export function readGoal(text) {
  return reading(text, () => true);
}

// Percentage points lost (negative) or gained (positive) on one evaluation,
// measured against full marks. Null when the row is not scorable: a row with no
// mark, no weight, or zero weight contributes nothing.
export function lostPoints(grade, weight) {
  if (grade === null || weight === null || !(weight > 0)) return null;
  return ((grade - 100) / 100) * weight;
}

// A course's mark as a percentage of the weight entered so far, so a
// half-finished course reads as the average of what has been graded rather than
// being dragged down by work not yet done. Null when nothing is scorable.
export function courseMark(entries) {
  let weightedScore = 0;
  let totalWeight = 0;

  for (const { grade, weight } of entries) {
    if (grade === null || weight === null || !(weight > 0)) continue;
    weightedScore += grade * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) return null;
  return weightedScore / totalWeight;
}

// Units-weighted average across courses. Null when no course carries a mark.
export function weightedAverage(courses) {
  let weightedSum = 0;
  let totalUnits = 0;

  for (const { mark, units } of courses) {
    if (mark === null || units === null) continue;
    weightedSum += mark * units;
    totalUnits += units;
  }

  if (totalUnits <= 0) return null;
  return weightedSum / totalUnits;
}
