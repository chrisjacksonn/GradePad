// Grading scales, and the maths that turns course percentages into a GPA on
// one of them. Like grading.js this is free of the DOM and of storage, so it
// can be tested directly.
//
// A scale is a list of bands read from the top down. Each band names the
// lowest whole percentage that earns it, the grade points it is worth and,
// where the school uses letters, the letter. The percentage scale has no
// bands: there a mark is its own grade.
//
// The published tables cannot fit everyone: in the US each instructor sets the
// cut-offs, and some schools publish letters and points with no percentages at
// all. So a student can keep one scale of their own, a copy of a published one
// with its cut-offs changed. The end of this file checks such a copy and
// builds it into a scale like any other.

import { weightedAverage } from './grading.js';

export const DEFAULT_SCALE_ID = 'percent';

// The id the student's own scale goes by, in the list and in storage.
export const CUSTOM_SCALE_ID = 'custom';

// The same thirteen letters and the same percentage floors serve most Canadian
// schools, and one ladder serves most American ones: the scales below differ
// mainly in the points each letter is worth.
const LETTERS = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F'];
const ONTARIO = [90, 85, 80, 77, 73, 70, 67, 63, 60, 57, 53, 50, 0];
const US_LADDER = [97, 93, 90, 87, 83, 80, 77, 73, 70, 67, 63, 60, 0];
const US_LADDER_98 = [98, 93, 90, 87, 83, 80, 77, 73, 70, 67, 63, 60, 0];
const TENTHS = [4.0, 3.7, 3.3, 3.0, 2.7, 2.3, 2.0, 1.7, 1.3, 1.0, 0.7, 0];
const THIRDS = [4.0, 3.67, 3.33, 3.0, 2.67, 2.33, 2.0, 1.67, 1.33, 1.0, 0.67, 0];

function bands(floors, points, letters) {
  return floors.map((min, i) => ({
    min,
    points: points[i],
    ...(letters ? { letter: letters[i] } : {}),
  }));
}

// Every scale a student can choose. Each was read from the school's or the
// service's own published table; `source` says which. `rounds` is true where a
// course mark is rounded to a whole percentage before it is placed in a band
// (79.5 counts as 80), which is how schools that report whole percentages work.
// Where the school prints its bands to a decimal, or leaves the cut-offs to
// each instructor, the mark is placed as it stands (89.5 is still a B+).
//
// To add one, list its bands from the top down. The last floor must be 0.
export const SCALES = [
  {
    id: 'percent',
    group: '',
    name: 'Percentage',
    usedBy: 'No conversion. Waterloo, Western, Guelph, UBC',
    outOf: '100',
    decimals: 2,
  },
  {
    id: 'omsas-4',
    group: 'Canada',
    name: '4.0, OMSAS',
    usedBy: 'Ontario conversion for Waterloo, Western, Guelph',
    outOf: '4.0',
    decimals: 2,
    rounds: true,
    bands: bands(ONTARIO, [4.0, 3.9, ...TENTHS.slice(1)]),
    source: 'OMSAS undergraduate grading system conversion table, scale 3.',
  },
  {
    id: 'uoft-4',
    group: 'Canada',
    name: '4.0, U of T',
    usedBy: 'University of Toronto',
    outOf: '4.0',
    decimals: 2,
    rounds: true,
    bands: bands(ONTARIO, [4.0, ...TENTHS], LETTERS),
    source: 'University of Toronto academic calendar.',
  },
  {
    id: 'mcgill-4',
    group: 'Canada',
    name: '4.0, McGill',
    usedBy: 'McGill University',
    outOf: '4.0',
    decimals: 2,
    rounds: true,
    bands: bands(
      [85, 80, 75, 70, 65, 60, 55, 50, 0],
      [4.0, 3.7, 3.3, 3.0, 2.7, 2.3, 2.0, 1.0, 0],
      ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D', 'F'],
    ),
    source: 'McGill University transcript key.',
  },
  {
    id: 'queens-4.3',
    group: 'Canada',
    name: "4.3, Queen's",
    usedBy: "Queen's University",
    outOf: '4.3',
    decimals: 2,
    rounds: false,
    bands: bands(ONTARIO, [4.3, ...TENTHS], LETTERS),
    source: "Queen's University official GPA scale.",
  },
  {
    id: 'tmu-4.33',
    group: 'Canada',
    name: '4.33, TMU',
    usedBy: 'Toronto Metropolitan University',
    outOf: '4.33',
    decimals: 2,
    rounds: true,
    bands: bands(ONTARIO, [4.33, ...THIRDS], LETTERS),
    source: 'Toronto Metropolitan University calendar, Policy 170(a).',
  },
  {
    id: 'ontario-12',
    group: 'Canada',
    name: '12-point',
    usedBy: 'McMaster, Carleton, Wilfrid Laurier',
    outOf: '12',
    decimals: 2,
    rounds: true,
    bands: bands(ONTARIO, [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], LETTERS),
    source: 'McMaster, Carleton and Laurier publish the same table.',
  },
  {
    id: 'ottawa-10',
    group: 'Canada',
    name: '10-point, uOttawa',
    usedBy: 'University of Ottawa',
    outOf: '10',
    decimals: 2,
    rounds: true,
    bands: bands(
      [90, 85, 80, 75, 70, 65, 60, 55, 50, 40, 0],
      [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
      ['A+', 'A', 'A-', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'E', 'F'],
    ),
    source: 'University of Ottawa academic regulation A-3.',
  },
  {
    id: 'york-9',
    group: 'Canada',
    name: '9-point, York',
    usedBy: 'York University',
    outOf: '9',
    decimals: 2,
    rounds: true,
    bands: bands(
      [90, 80, 75, 70, 65, 60, 55, 50, 40, 0],
      [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
      ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'E', 'F'],
    ),
    source: 'York University calendar. York treats the percentages as a guideline.',
  },
  {
    id: 'us-4',
    group: 'United States',
    name: '4.0, plus and minus',
    usedBy: 'Most US colleges. A+ and A are both 4.0',
    outOf: '4.0',
    decimals: 2,
    rounds: false,
    bands: bands(US_LADDER, [4.0, ...TENTHS], LETTERS),
    source: 'The usual cut-offs. In the US each instructor can set their own.',
  },
  {
    id: 'us-4-letters',
    group: 'United States',
    name: '4.0, letters only',
    usedBy: 'A, B, C, D and F, with no plus or minus',
    outOf: '4.0',
    decimals: 2,
    rounds: false,
    bands: bands([90, 80, 70, 60, 0], [4, 3, 2, 1, 0], ['A', 'B', 'C', 'D', 'F']),
    source: 'The ten-point scale used by Florida, North Carolina and South Carolina schools.',
  },
  {
    id: 'us-4.3',
    group: 'United States',
    name: '4.3',
    usedBy: 'An A+ counts extra. Stanford, Cornell',
    outOf: '4.3',
    decimals: 2,
    rounds: false,
    bands: bands(US_LADDER_98, [4.3, ...TENTHS], LETTERS),
    source: 'Points from Stanford and Cornell. Cut-offs are the usual ones and vary by instructor.',
  },
  {
    id: 'us-4.33',
    group: 'United States',
    name: '4.33',
    usedBy: 'Law school applications (LSAC), Columbia',
    outOf: '4.33',
    decimals: 2,
    rounds: false,
    bands: bands(US_LADDER_98, [4.33, ...THIRDS], LETTERS),
    source: 'LSAC grade conversion table.',
  },
  {
    id: 'au-7',
    group: 'Elsewhere',
    name: '7-point, Australia',
    usedBy: 'UTS, Sydney, UNSW, QUT. A high distinction starts at 85',
    outOf: '7',
    decimals: 2,
    rounds: true,
    bands: bands([85, 75, 65, 50, 0], [7, 6, 5, 4, 0], ['HD', 'D', 'C', 'P', 'F']),
    source: 'University of Technology Sydney grading schema. Some universities start each band five marks lower.',
  },
  {
    id: 'in-10',
    group: 'Elsewhere',
    name: '10-point CGPA, India',
    usedBy: 'The UGC letters and points, with VTU cut-offs',
    outOf: '10',
    decimals: 2,
    rounds: true,
    bands: bands(
      [90, 80, 70, 60, 55, 50, 40, 0],
      [10, 9, 8, 7, 6, 5, 4, 0],
      ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F'],
    ),
    source: 'Visvesvaraya Technological University regulations, 2022. Cut-offs differ between universities.',
  },
  {
    id: 'ng-5',
    group: 'Elsewhere',
    name: '5-point CGPA, Nigeria',
    usedBy: 'Nigerian universities',
    outOf: '5',
    decimals: 2,
    rounds: true,
    bands: bands([70, 60, 50, 45, 40, 0], [5, 4, 3, 2, 1, 0], ['A', 'B', 'C', 'D', 'E', 'F']),
    source: 'National Universities Commission minimum academic standards, 2023.',
  },
];

// The scale with this id, or the default one when the id is unknown: a saved
// setting can outlive the scale it named.
export function findScale(id) {
  return SCALES.find((scale) => scale.id === id)
    ?? SCALES.find((scale) => scale.id === DEFAULT_SCALE_ID);
}

// The band a mark falls in, or null on a scale without bands or for no mark.
// A mark below every floor (a negative one) takes the bottom band.
export function bandFor(scale, percent) {
  if (!scale.bands || percent === null) return null;
  const mark = scale.rounds ? Math.round(percent) : percent;
  return scale.bands.find((band) => mark >= band.min)
    ?? scale.bands[scale.bands.length - 1];
}

// One course's grade points. On the percentage scale that is the mark itself.
export function gradePoints(scale, percent) {
  if (percent === null) return null;
  const band = bandFor(scale, percent);
  return band ? band.points : percent;
}

// The GPA over a list of { mark, units } courses. Each course is converted on
// its own and then weighted by its units, the way a registrar does it.
// Converting the overall average instead gives a different, wrong figure.
// Null when no course carries a mark.
export function gpa(scale, courses) {
  return weightedAverage(
    courses.map(({ mark, units }) => ({ mark: gradePoints(scale, mark), units })),
  );
}

export function formatGpa(scale, value) {
  return value === null ? '' : value.toFixed(scale.decimals);
}

// How many decimals a figure is written with: 3.7 has one, 3.67 two, 12 none.
function decimalPlaces(number) {
  const text = String(number);
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
}

// How many decimals the scale's own grade points are quoted to: 3.7 needs one,
// 3.67 two, and a 12-point scale none.
function pointPlaces(scale) {
  const places = Math.max(...scale.bands.map((band) => decimalPlaces(band.points)));
  // A scale quoted "out of 4.0" writes its whole numbers that way too.
  return Math.max(places, scale.outOf.includes('.') ? 1 : 0);
}

export function formatPoints(scale, points) {
  return points.toFixed(pointPlaces(scale));
}

// What a marker would write beside a course's percentage: its letter and its
// grade points. Empty on the percentage scale, where there is nothing to add.
export function gradeNote(scale, percent) {
  const band = bandFor(scale, percent);
  if (!band) return '';
  const points = formatPoints(scale, band.points);
  // A real minus sign, as in the Lost column.
  return band.letter ? `${band.letter.replace('-', '\u2212')} ${points}` : points;
}

// The bands with both ends of each range filled in, for showing as a table.
export function bandRanges(scale) {
  if (!scale.bands) return [];
  return scale.bands.map((band, i) => ({
    ...band,
    max: i === 0 ? 100 : scale.bands[i - 1].min - 1,
  }));
}

// ---------------------------------------------------------------------------
// The student's own scale
// ---------------------------------------------------------------------------

// The most a band can be worth. No published scale goes past 12 at the top:
// 100 leaves room for any real one, and keeps a slip of the finger from being
// saved as a GPA of a million.
export const MOST_POINTS = 100;

// Grade points are published to hundredths at the finest (3.67), so an edited
// one is kept to hundredths too.
const hundredths = (number) => Math.round(number * 100) / 100;

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

// What is wrong with one band's start, taken on its own, or null. A band
// starts at a whole percentage from 1 to 100: bandRanges, and the table drawn
// from it, count on whole numbers. The bottom band is the exception. It
// starts at 0, so that no mark falls through.
function startProblem(band, bottom) {
  if (!isNumber(band.min)) return 'missing';
  if (!Number.isInteger(band.min)) return 'fraction';
  if (bottom ? band.min !== 0 : band.min < 1 || band.min > 100) return 'outside';
  return null;
}

// The same for what the band is worth: a number from 0 to MOST_POINTS.
function pointsProblem(band) {
  if (!isNumber(band.points)) return 'missing';
  if (band.points < 0 || band.points > MOST_POINTS) return 'outside';
  return null;
}

// What is wrong with a list of { min, points } bands a student has edited, as
// { row, field, problem } from the top down. Empty when the bands make a
// scale. The screen decides the words; this decides what cannot stand.
//
// field is 'min' or 'points', and problem is one of:
//   'missing'   there is no number there
//   'fraction'  a start that is not a whole percentage
//   'outside'   a start or points beyond what startProblem and pointsProblem
//               allow
//   'order'     a start that is not below the start of the band above it
//   'rises'     points above those of the band above it
//   'nothing'   a top band worth no points once they are kept to hundredths,
//               which makes every GPA 0
//
// Two bands are compared only where both figures can stand on their own, so
// one bad figure is reported once and not again against its neighbour.
export function bandProblems(bands) {
  const problems = [];
  bands.forEach((band, row) => {
    const add = (field, problem) => problems.push({ row, field, problem });
    const above = bands[row - 1];

    const start = startProblem(band, row === bands.length - 1);
    if (start) add('min', start);
    else if (above && !startProblem(above, false) && band.min >= above.min) add('min', 'order');

    const worth = pointsProblem(band);
    if (worth) add('points', worth);
    else if (above && !pointsProblem(above) && band.points > above.points) add('points', 'rises');
    else if (row === 0 && hundredths(band.points) === 0) add('points', 'nothing');
  });
  return problems;
}

// The part of a banded scale a student can change, in the shape it is saved
// in: the published scale it started from, whether marks are rounded, and each
// band's start and points. Null for the percentage scale, which has no bands.
export function editableCopy(scale) {
  if (!scale.bands) return null;
  return {
    base: scale.base ?? scale.id,
    rounds: scale.rounds,
    bands: scale.bands.map(({ min, points }) => ({ min, points })),
  };
}

// The student's own scale, built from what editableCopy gives or what was read
// back from storage. It has the shape of a published scale, so everything that
// works on one works on it. Letters are never saved: each band keeps the
// letter of the published band in its place, which is why the number of bands
// has to match.
//
// Null when `saved` does not make a scale: it is missing or damaged, it names
// a scale that no longer exists, or its numbers fail bandProblems. The caller
// then falls back to a published scale.
export function customScaleFrom(saved) {
  if (!saved || typeof saved !== 'object') return null;
  const base = SCALES.find((scale) => scale.id === saved.base);
  if (!base || !base.bands) return null;
  if (typeof saved.rounds !== 'boolean') return null;
  if (!Array.isArray(saved.bands) || saved.bands.length !== base.bands.length) return null;
  if (saved.bands.some((band) => !band || typeof band !== 'object')) return null;

  const edited = saved.bands.map((band, row) => ({
    min: band.min,
    points: isNumber(band.points) ? hundredths(band.points) : band.points,
    ...(base.bands[row].letter ? { letter: base.bands[row].letter } : {}),
  }));
  if (bandProblems(edited).length > 0) return null;

  // What the GPA is out of follows the top band, written the way the
  // published scale writes it: 4 on a scale quoted "out of 4.0" is 4.0.
  const top = edited[0].points;
  const places = Math.max(decimalPlaces(top), base.outOf.includes('.') ? 1 : 0);

  return {
    id: CUSTOM_SCALE_ID,
    group: '',
    name: 'My scale',
    usedBy: `Your own cut-offs. Started from ${base.name}`,
    outOf: top.toFixed(places),
    decimals: base.decimals,
    rounds: saved.rounds,
    bands: edited,
    source: `Your own cut-offs. Started from ${base.name}.`,
    base: base.id,
  };
}
