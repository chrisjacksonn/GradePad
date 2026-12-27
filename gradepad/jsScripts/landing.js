// The worked example on the landing page. It runs on the same pure grade maths
// as the app (grading.js and target.js), so the numbers shown here cannot drift
// from what the gradebook itself would say.
import { parseNumber, lostPoints, courseMark, readGoal } from './grading.js';
import { courseTarget, roundUp } from './target.js';

const MINUS = '\u2212';
const TIMES = '\u00d7';
const DIVIDE = '\u00f7';
// A space that will not break, so a line never ends on a bare sign.
const NBSP = '\u00a0';

// One decimal place is plenty for a figure written in pen.
function oneDecimal(n) {
  return (Math.round(n * 10) / 10).toFixed(1);
}

// 91 stays "91" and 87.5 stays "87.5", the way you would write them down.
function plain(n) {
  return String(Math.round(n * 100) / 100);
}

// Points lost against full marks, signed the way a marker writes it.
function formatLost(points) {
  const rounded = Math.round(points * 10) / 10;
  if (rounded === 0) return '0';
  return `${rounded > 0 ? '+' : MINUS}${Math.abs(rounded).toFixed(1)}`;
}

// The sum behind the current mark, written out. It divides by the weight
// graded so far, which is the whole point: work not yet done is left out.
function workingLine(entries, mark) {
  if (mark === null) return 'Nothing graded yet, so there is no mark to work out.';
  const terms = entries.map(
    ({ grade, weight }) => `${plain(grade)}${NBSP}${TIMES}${NBSP}${plain(weight)}`,
  );
  const graded = entries.reduce((sum, { weight }) => sum + weight, 0);
  const top = terms.length > 1 ? `(${terms.join(' + ')})` : terms[0];
  return `${top} ${DIVIDE}${NBSP}${plain(graded)}${NBSP}=${NBSP}${oneDecimal(mark)}%`;
}

// Rewrite a figure, and let it show that it was just rewritten.
function write(el, text) {
  if (!el || el.textContent === text) return;
  el.textContent = text;
  el.classList.remove('is-fresh');
  void el.offsetWidth; // restart the animation
  el.classList.add('is-fresh');
}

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

function setupDemo(root) {
  const rows = [...root.querySelectorAll('[data-row]')].map((row) => ({
    mark: row.querySelector('[data-mark]'),
    weight: row.querySelector('[data-weight]'),
    lost: row.querySelector('[data-lost]'),
  }));
  const answer = root.querySelector('[data-answer]');
  const working = root.querySelector('[data-working]');
  const reset = root.querySelector('[data-reset]');
  const goal = root.querySelector('[data-goal-input]');
  const note = root.querySelector('[data-goal-note]');
  // The same mark, repeated in the corner of the page.
  const mirrors = document.querySelectorAll('[data-demo-grade]');
  const initial = rows.map(({ mark, weight }) => [mark.value, weight.value]);
  const initialGoal = goal.value;

  // What the goal takes on the work still to come: the note beside it, and the
  // figure pencilled into each empty mark that carries a weight. That is the
  // blank's placeholder, so a real mark takes its place as soon as it is typed.
  const renderGoal = () => {
    const reading = readGoal(goal.value);
    const target = courseTarget(
      rows.map(({ mark, weight }) => ({
        grade: parseNumber(mark.value),
        weight: parseNumber(weight.value),
      })),
      reading.value,
    );
    for (const { mark, weight } of rows) {
      const counts = target.needed !== null && parseNumber(weight.value) > 0;
      mark.placeholder = counts ? neededFigure(target.needed) : '';
    }
    if (reading.problem) goal.setAttribute('aria-invalid', 'true');
    else goal.removeAttribute('aria-invalid');
    writeNote(note, reading.problem ? [NOT_A_GOAL] : goalNote(target));
  };

  const render = () => {
    const entries = [];
    for (const { mark, weight, lost } of rows) {
      const grade = parseNumber(mark.value);
      const share = parseNumber(weight.value);
      const points = lostPoints(grade, share);
      write(lost, points === null ? '' : formatLost(points));
      if (points !== null) entries.push({ grade, weight: share });
    }

    const current = courseMark(entries);
    const shown = current === null ? 'Pending' : `${oneDecimal(current)}%`;
    write(answer, shown);
    mirrors.forEach((el) => write(el, shown));
    if (working) working.textContent = workingLine(entries, current);
    renderGoal();

    const untouched = goal.value === initialGoal && rows.every(
      ({ mark, weight }, i) => mark.value === initial[i][0] && weight.value === initial[i][1],
    );
    if (reset) reset.hidden = untouched;
    if (!untouched) root.classList.add('is-touched');

    // The term table further down the page carries this course as one row.
    document.dispatchEvent(new CustomEvent('gradepad:demo-mark', { detail: { mark: current } }));
  };

  root.addEventListener('input', render);

  // Typing into a blank should replace what is there, not add to it.
  root.addEventListener('focusin', (event) => {
    if (event.target.matches('.demo__input, .goal__blank')) event.target.select();
  });

  // The note is read out while the goal is being written. An edit of a mark
  // moves it too, but that already reads out the current mark, and one is enough.
  goal.addEventListener('focus', () => note.setAttribute('aria-live', 'polite'));
  goal.addEventListener('blur', () => note.setAttribute('aria-live', 'off'));

  // Arrow keys nudge a figure up and down, as they would in a number field.
  root.addEventListener('keydown', (event) => {
    const input = event.target;
    if (!input.matches('.demo__input, .goal__blank')) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1);
    const now = input === goal ? readGoal(input.value).value : parseNumber(input.value);
    const next = Math.max(0, (now ?? 0) + step);
    input.value = plain(next);
    input.select();
    render();
  });

  reset?.addEventListener('click', () => {
    rows.forEach(({ mark, weight }, i) => {
      [mark.value, weight.value] = initial[i];
    });
    goal.value = initialGoal;
    render();
    rows[0]?.mark.focus();
  });

  render();
}

const demo = document.querySelector('[data-demo]');
if (demo) setupDemo(demo);
