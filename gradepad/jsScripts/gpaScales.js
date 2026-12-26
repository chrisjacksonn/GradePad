// Grading scales, and the maths that turns course percentages into a GPA on
// one of them. Like grading.js this is free of the DOM and of storage, so it
// can be tested directly.
//
// A scale is a list of bands read from the top down. Each band names the
// lowest whole percentage that earns it, the grade points it is worth and,
// where the school uses letters, the letter. The percentage scale has no
// bands: there a mark is its own grade.

import { weightedAverage } from './grading.js';

export const DEFAULT_SCALE_ID = 'percent';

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

// How many decimals the scale's own grade points are quoted to: 3.7 needs one,
// 3.67 two, and a 12-point scale none.
function pointPlaces(scale) {
  let places = 0;
  for (const { points } of scale.bands) {
    const text = String(points);
    const dot = text.indexOf('.');
    if (dot !== -1) places = Math.max(places, text.length - dot - 1);
  }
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
