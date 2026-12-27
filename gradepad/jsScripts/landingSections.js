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

// How many steps are on the go at once as the reveal moves along.
const REVEAL_OVERLAP = 1.6;

// Milliseconds the reveal trails the scroll by, so that the notches of a mouse
// wheel run together. Short enough that a trackpad does not feel it.
const REVEAL_TRAIL = 70;

const clamp01 = (n) => Math.min(1, Math.max(0, n));

// How far through its reveal a box is, 0 to 1, from where it sits on the
// screen: it starts as its top passes `start`, in pixels down, and is done once
// it is about centred, or its top is near the top of the screen if it is a
// tall one.
function revealProgress(box, start) {
  const screen = document.documentElement.clientHeight;
  const to = Math.max(screen * 0.55 - box.height / 2, screen * 0.12);
  const from = Math.max(start, to + 100);

  // A page already that far down with nothing scrolled has it finished.
  const topAtRest = box.top + window.scrollY;
  if (topAtRest <= to) return 1;
  return clamp01((Math.min(from, topAtRest) - box.top) / (Math.min(from, topAtRest) - to));
}

// The scroll marks up the outline, and each thing goes into the table as it is
// marked: stop and it stops, scroll back up and it is undone. Read past, it
// stays finished. A reader who asked for less motion just gets the finished
// figure.
function revealOnScroll(root) {
  const outline = root.querySelector('.outline');
  const result = root.querySelector('.syllabus__result');
  if (!outline || !result) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const marks = [...outline.querySelectorAll('.pen')];
  const [course, topic] = result.querySelectorAll('.titleblock__value');
  const rows = [...result.querySelectorAll('tbody tr')].map((row) => {
    const [name, due, weight] = row.children;
    return { ref: row.dataset.ref, name, due, weight };
  });
  const arrow = result.querySelector('.syllabus__arrow');
  const sum = result.querySelector('.syllabus__sum');

  // What a pen mark puts in the table. data-ref on the words it marks says
  // which rows they are about, and data-fills which cells they fill.
  const filledBy = (mark) => {
    const { ref, fills } = mark.parentElement.dataset;
    if (!fills) return [];
    if (fills === 'course') return [course];
    if (fills === 'topic') return [topic];
    return rows
      .filter((row) => ref.split(' ').includes(row.ref))
      .flatMap((row) => fills.split(' ').map((cell) => row[cell]));
  };

  // Each step is the pieces that come in together. Side by side, a mark and
  // what it fills are one step, with the arrow across once the title is done.
  const together = marks.map((mark) => [mark, ...filledBy(mark)]);
  together.splice(2, 0, [arrow]);
  together.push([sum]);

  // Stacked, as on a phone, the table is still off the screen while the marks
  // go on, so each has its own run, and the table fills in by rows.
  const marksAlone = marks.map((mark) => [mark]);
  const tableAlone = [
    [arrow],
    [course],
    [topic],
    ...rows.map(({ name, due, weight }) => [name, due, weight]),
    [sum],
  ];

  const draw = (steps, progress) => {
    const along = progress * (steps.length - 1 + REVEAL_OVERLAP);
    steps.forEach((pieces, i) => {
      const there = clamp01((along - i) / REVEAL_OVERLAP).toFixed(3);
      pieces.forEach((piece) => piece.style.setProperty('--p', there));
    });
  };

  // Side by side it starts a little later, with a good 290 pixels showing, so
  // that what a mark fills is up on the screen by the time it is marked.
  let stacked = false;
  const wanted = () => {
    const screen = document.documentElement.clientHeight;
    const paper = outline.getBoundingClientRect();
    const sheet = result.getBoundingClientRect();
    stacked = sheet.top >= paper.bottom;
    if (stacked) return [paper, sheet].map((box) => revealProgress(box, screen * 0.85));
    const start = Math.min(screen * 0.72, screen - 290);
    const whole = revealProgress(root.getBoundingClientRect(), start);
    return [whole, whole];
  };

  let shown = wanted();
  const render = () => {
    if (stacked) {
      draw(marksAlone, shown[0]);
      draw(tableAlone, shown[1]);
    } else {
      draw(together, shown[0]);
    }
  };
  render();
  root.classList.add('is-armed');

  let last = null; // when the last frame was, while it is catching up
  const step = (now) => {
    const target = wanted();
    const pull = 1 - Math.exp(-Math.max(0, now - last) / REVEAL_TRAIL);
    shown = shown.map((value, i) => {
      const gap = target[i] - value;
      return Math.abs(gap) < 0.001 ? target[i] : value + gap * pull;
    });
    render();

    const there = shown.every((value, i) => value === target[i]);
    last = there ? null : now;
    if (!there) window.requestAnimationFrame(step);
  };
  const follow = () => {
    if (last !== null) return;
    last = performance.now();
    window.requestAnimationFrame(step);
  };
  window.addEventListener('scroll', follow, { passive: true });
  window.addEventListener('resize', follow);
  window.addEventListener('load', follow);
}

function setupSyllabus(root) {
  linkOutlineToTable(root);
  revealOnScroll(root);
}

const term = document.querySelector('[data-term]');
if (term) setupTerm(term);

const syllabus = document.querySelector('[data-syllabus]');
if (syllabus) setupSyllabus(syllabus);
