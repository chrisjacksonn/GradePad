// The landing page sections below the hero: the goal example, the syllabus
// example and the term average. The goal and the average run on the same pure
// grade maths as the app (target.js and grading.js), so they cannot drift from
// what the gradebook itself would say.
import { parseNumber, readGoal, weightedAverage } from './grading.js';
import { courseTarget, roundUp } from './target.js';

const MINUS = '\u2212';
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

// --------------------------------------------------------------------- goal

// How goal.js writes each figure on a course sheet. A needed mark is rounded
// up, so reaching the figure on the page always reaches the goal. A final mark
// is written to two decimals, as the gradebook prints it.
const neededFigure = (value) => String(roundUp(value));
const finalMark = (value) => `${value.toFixed(2)}%`;

// What the gradebook says of a goal that is not a figure. From gradeCalc.js.
const NOT_A_GOAL = 'This is not a goal the sheet can read. Write a percentage such as 80.';

// The note beside the goal, in the words goal.js writes on a course sheet:
// keep the two the same. A part wrapped in an array is the one to read first,
// the figure or the verdict. The gradebook remarks on weights over 100 on a
// line of its own. This sheet has no such line, so the note carries it.
function goalNote(target) {
  const left = target.weights === 'over'
    ? 'the rest'
    : `the ${plain(target.remainingWeight)}% left`;
  const aside = target.weights === 'complete'
    ? ''
    : ` (weights add to ${plain(target.enteredWeight)})`;

  switch (target.state) {
    case 'noMarks':
      return ['no marks yet: average ', [`${neededFigure(target.needed)}%`]];
    case 'reachable': {
      const verb = target.piecesLeft === 1 && target.unlistedWeight === 0 ? 'need' : 'average';
      return [`${verb} `, [`${neededFigure(target.needed)}%`], ` on ${left}${aside}`];
    }
    case 'secured':
      return [['secured:'], ` at least ${finalMark(target.worst)}`];
    case 'outOfReach':
      return [['out of reach:'], ` at most ${finalMark(target.best)}`];
    case 'complete':
      return ['all marked: ', [target.met ? 'goal met' : `${plain(target.shortBy)} short`]];
    default:
      return [];
  }
}

// The sum behind the note, written out. What the goal takes of the whole
// course, less what the marks so far have brought in, is what the work left
// has to make up. For a goal that is secured or out of reach it is the sum
// behind the mark in the note: the course with 0 or 100 on everything left.
function goalWorking(target, graded) {
  const product = (a, b) => `${a}${NBSP}${TIMES}${NBSP}${b}`;
  const earned = graded.map(({ grade, weight }) => product(plain(grade), plain(weight)));
  const whole = plain(target.totalWeight);
  const left = plain(target.remainingWeight);

  // The final mark with `rest` on everything left, or as marked when null.
  const finish = (rest, mark) => {
    const terms = rest === null ? earned : [...earned, product(rest, left)];
    const top = terms.length > 1 ? `(${terms.join(` +${NBSP}`)})` : terms[0];
    return `${top} ${DIVIDE}${NBSP}${whole}${NBSP}=${NBSP}${finalMark(mark)}`;
  };

  switch (target.state) {
    case 'reachable': {
      const top = [product(plain(target.threshold), whole), ...earned].join(` ${MINUS}${NBSP}`);
      return `(${top}) ${DIVIDE}${NBSP}${left}${NBSP}=${NBSP}${neededFigure(target.needed)}%`;
    }
    case 'noMarks':
      return 'Nothing marked yet, so the mark you need is the goal itself.';
    case 'secured':
      return finish(0, target.worst);
    case 'outOfReach':
      return finish(100, target.best);
    case 'complete':
      return finish(null, target.worst);
    default:
      return 'No goal yet, so there is nothing to work out.';
  }
}

// Rewrite the note, with the part to read first picked out, and let it show
// that it was just rewritten, as write does for a figure.
function writeNote(el, parts) {
  if (el.textContent === parts.flat().join('')) return;
  el.replaceChildren(...parts.map((part) => {
    if (typeof part === 'string') return part;
    const first = document.createElement('b');
    first.textContent = part[0];
    return first;
  }));
  el.classList.remove('is-fresh');
  void el.offsetWidth; // restart the animation
  el.classList.add('is-fresh');
}

// A Mark cell is pencilled or it is not. A pencilled one says so in words as
// well, for a reader who cannot see the graphite.
function setPencilled(cell, pencilled) {
  cell.toggleAttribute('data-pencilled', pencilled);
  let words = cell.querySelector('.visually-hidden');
  if (pencilled && !words) {
    words = document.createElement('span');
    words.className = 'visually-hidden';
    words.textContent = 'Pencilled in: ';
    cell.prepend(words);
  } else if (!pencilled) {
    words?.remove();
  }
}

function setupGoal(root) {
  const input = root.querySelector('[data-goal-input]');
  const note = root.querySelector('[data-goal-note]');
  const workingEl = root.querySelector('[data-goal-working]');
  const pick = (row) => ({
    mark: row.querySelector('[data-mark]'),
    weight: row.querySelector('[data-weight]'),
  });
  const rows = [...root.querySelectorAll('[data-goal-row]')].map(pick);
  // This sheet is the course in the hero, row for row.
  const hero = [...document.querySelectorAll('[data-demo] [data-row]')].map(pick);
  if (!input || !note || hero.length !== rows.length) return;

  const render = () => {
    // The hero's blanks are read the way the hero reads them, so both sheets
    // are worked out from the same marks and weights.
    const entries = hero.map(({ mark, weight }) => ({
      grade: parseNumber(mark.value),
      weight: parseNumber(weight.value),
    }));
    // The goal is read the way the gradebook reads one. A goal that is not a
    // figure is no goal.
    const reading = readGoal(input.value);
    const target = courseTarget(entries, reading.value);
    const pencil = target.needed === null ? null : neededFigure(target.needed);

    rows.forEach(({ mark, weight }, i) => {
      const { grade, weight: share } = entries[i];
      const typed = hero[i].mark.value.trim();
      // As on a course sheet, only an empty mark that carries a weight is
      // pencilled. Anything else shows what the hero's blank holds.
      const pencilled = pencil !== null && typed === '' && share !== null && share > 0;
      write(mark, pencilled ? pencil : grade === null ? typed : plain(grade));
      setPencilled(mark.parentElement, pencilled);
      write(weight, share === null ? hero[i].weight.value.trim() : plain(share));
    });

    if (reading.problem) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    writeNote(note, reading.problem ? [NOT_A_GOAL] : goalNote(target));

    const graded = entries.filter(
      ({ grade, weight }) => grade !== null && weight !== null && weight > 0,
    );
    if (workingEl) workingEl.textContent = goalWorking(target, graded);
  };

  input.addEventListener('input', render);

  // The note is read out while the goal is being written. An edit in the hero
  // moves it too, but the hero announces its own mark and that is enough.
  // Typing into the blank should replace what is there, not add to it.
  input.addEventListener('focus', () => {
    note.setAttribute('aria-live', 'polite');
    input.select();
  });
  input.addEventListener('blur', () => note.setAttribute('aria-live', 'off'));

  // Arrow keys nudge the goal up and down, as they do a figure in the hero.
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1);
    input.value = plain(Math.max(0, (readGoal(input.value).value ?? 0) + step));
    input.select();
    render();
  });

  // landing.js announces the hero's mark on load and after every edit of a
  // mark or a weight there. Its opening announcement has already gone by.
  document.addEventListener('gradepad:demo-mark', render);
  render();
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

// As the outline scrolls into view the pen marks go on, then the table fills
// in, and as it scrolls away they go again in reverse, every time. A reader who
// asked for less motion just gets the finished figure.
function revealOnScroll(root) {
  const outline = root.querySelector('.outline');
  if (!outline) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const pieces = [
    ...outline.querySelectorAll('.pen'),
    ...root.querySelectorAll('.syllabus__arrow'),
    ...root.querySelectorAll('.syllabus__result .titleblock__value'),
    ...root.querySelectorAll('.syllabus__table tbody tr'),
    ...root.querySelectorAll('.syllabus__sum'),
  ];
  pieces.forEach((piece, i) => {
    piece.style.setProperty('--i', i);
    piece.style.setProperty('--back', pieces.length - 1 - i);
  });

  // It goes on once a good part of the outline is up from the foot of the
  // screen, and off again a little lower down, so resting at the line does not
  // set it flickering. Read past, it stays until the whole figure has left the
  // top, since the table is still being read by then.
  const shouldShow = (shown) => {
    const paper = outline.getBoundingClientRect();
    const figure = root.getBoundingClientRect();
    const line = window.innerHeight - paper.height * (shown ? 0.15 : 0.35);
    return paper.top < line && figure.bottom > (shown ? 0 : window.innerHeight * 0.15);
  };

  let shown = shouldShow(false);
  root.classList.add('is-armed');
  root.classList.toggle('is-revealed', shown);

  let queued = false;
  const update = () => {
    queued = false;
    const next = shouldShow(shown);
    if (next === shown) return;
    shown = next;
    // Only from here on do the pieces move: the first state is just there.
    root.classList.add('is-moving');
    root.classList.toggle('is-revealed', shown);
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(update);
  };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
}

function setupSyllabus(root) {
  linkOutlineToTable(root);
  revealOnScroll(root);
}

const goal = document.querySelector('[data-goal]');
if (goal) setupGoal(goal);

const term = document.querySelector('[data-term]');
if (term) setupTerm(term);

const syllabus = document.querySelector('[data-syllabus]');
if (syllabus) setupSyllabus(syllabus);
