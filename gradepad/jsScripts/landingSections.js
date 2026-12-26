// The landing page sections below the hero: the syllabus example and the term
// average. The average runs on the same pure grade maths as the app
// (grading.js), so it cannot drift from what the gradebook itself would say.
import { parseNumber, weightedAverage } from './grading.js';

const TIMES = '\u00d7';
const DIVIDE = '\u00f7';
// A space that will not break, so a line never ends on a bare sign.
const NBSP = '\u00a0';

// The same rounding as the mark in the hero, so the two always agree.
function oneDecimal(n) {
  return (Math.round(n * 10) / 10).toFixed(1);
}

// 0.50 is written 0.5 and 1.00 is written 1, the way you would on paper.
function plain(n) {
  return String(Math.round(n * 100) / 100);
}

// Rewrite a figure, and let it show that it was just rewritten. The is-fresh
// animation is the hero's, in landing.css.
function write(el, text) {
  if (!el || el.textContent === text) return;
  el.textContent = text;
  el.classList.remove('is-fresh');
  void el.offsetWidth; // restart the animation
  el.classList.add('is-fresh');
}

// ------------------------------------------------------------ term average

// The sum behind the average, written out. It divides by the units that
// carry a mark, so a course with nothing graded is simply not in it.
function averageWorking(courses, units, average) {
  if (average === null) return 'Nothing graded yet, so there is no average to work out.';
  const terms = courses.map(
    (course) => `${oneDecimal(course.mark)}${NBSP}${TIMES}${NBSP}${plain(course.units)}`,
  );
  const top = terms.length > 1 ? `(${terms.join(' + ')})` : terms[0];
  return `${top} ${DIVIDE}${NBSP}${plain(units)}${NBSP}=${NBSP}${oneDecimal(average)}%`;
}

function setupTerm(root) {
  const rows = [...root.querySelectorAll('[data-course]')].map((row) => ({
    units: row.querySelector('[data-units]'),
    mark: row.querySelector('[data-mark]'),
    live: row.hasAttribute('data-live'),
  }));
  const liveRow = rows.find((row) => row.live);
  const averageEl = root.querySelector('[data-average]');
  const unitsEl = root.querySelector('[data-total-units]');
  const workingEl = root.querySelector('[data-term-working]');

  const render = () => {
    // Read the marks back off the page, as the app does, so what gets
    // averaged is exactly what is shown. "Pending" parses to null.
    const courses = rows.map(({ units, mark }) => ({
      mark: parseNumber(mark.textContent),
      units: parseNumber(units.textContent),
    }));
    const counted = courses.filter(({ mark, units }) => mark !== null && units !== null);
    const countedUnits = counted.reduce((sum, { units }) => sum + units, 0);
    const average = weightedAverage(courses);

    write(averageEl, average === null ? 'Pending' : `${oneDecimal(average)}%`);
    write(unitsEl, countedUnits.toFixed(2));
    if (workingEl) workingEl.textContent = averageWorking(counted, countedUnits, average);
  };

  const showLive = (mark) => {
    if (!liveRow) return;
    const graded = typeof mark === 'number' && Number.isFinite(mark);
    write(liveRow.mark, graded ? oneDecimal(mark) : 'Pending');
  };

  // One row of this table is the course in the hero. landing.js announces
  // its mark on load and after every edit; null means nothing is graded yet.
  document.addEventListener('gradepad:demo-mark', (event) => {
    showLive(event.detail?.mark);
    render();
  });

  // If the hero's script ran before this one, its opening announcement has
  // already gone by, so start from the mark it is showing on the page.
  const shown = document.querySelector('[data-demo] [data-answer]');
  if (shown) showLive(parseNumber(shown.textContent));

  render();
}

// ----------------------------------------------------------------- syllabus

// Milliseconds between one piece of the reveal and the next. The same figure
// is in the transition delays in the stylesheet.
const REVEAL_STEP = 45;

// Point at a row of the table and the words it came from light up in the
// outline, and the other way round. A nicety for a mouse, nothing more.
function linkOutlineToTable(root) {
  const linked = [...root.querySelectorAll('[data-ref]')].map((el) => ({
    el,
    refs: el.dataset.ref.split(/\s+/),
  }));

  const light = (refs, on) => {
    for (const other of linked) {
      if (other.refs.some((ref) => refs.includes(ref))) other.el.classList.toggle('is-lit', on);
    }
  };

  for (const { el, refs } of linked) {
    el.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'touch') light(refs, true);
    });
    el.addEventListener('pointerleave', () => light(refs, false));
  }
}

// As the outline scrolls into view the pen marks go on, then the table fills
// in. Played once, and only when the figure starts below the screen: a page
// opened part way down, or a reader who asked for less motion, just gets the
// finished figure.
function revealOnScroll(root) {
  const outline = root.querySelector('.outline');
  if (!outline || !('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (root.getBoundingClientRect().top < window.innerHeight) return;

  const pieces = [
    ...outline.querySelectorAll('.pen'),
    ...root.querySelectorAll('.syllabus__arrow'),
    ...root.querySelectorAll('.syllabus__result .titleblock__value'),
    ...root.querySelectorAll('.syllabus__table tbody tr'),
    ...root.querySelectorAll('.syllabus__sum'),
  ];
  pieces.forEach((piece, i) => piece.style.setProperty('--i', i));
  root.classList.add('is-armed');

  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      root.classList.add('is-revealed');
      // Once it has played, go back to the plain page so nothing stays clipped.
      window.setTimeout(() => {
        root.classList.remove('is-armed', 'is-revealed');
        pieces.forEach((piece) => piece.style.removeProperty('--i'));
      }, pieces.length * REVEAL_STEP + 700);
    },
    { threshold: 0.3 },
  );
  observer.observe(outline);
}

function setupSyllabus(root) {
  linkOutlineToTable(root);
  revealOnScroll(root);
}

const term = document.querySelector('[data-term]');
if (term) setupTerm(term);

const syllabus = document.querySelector('[data-syllabus]');
if (syllabus) setupSyllabus(syllabus);
