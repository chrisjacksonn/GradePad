// The worked example on the landing page. It runs on the same pure grade maths
// as the app (grading.js), so the numbers shown here cannot drift from what the
// gradebook itself would say.
import { parseNumber, lostPoints, courseMark } from './grading.js';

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

function setupDemo(root) {
  const rows = [...root.querySelectorAll('[data-row]')].map((row) => ({
    mark: row.querySelector('[data-mark]'),
    weight: row.querySelector('[data-weight]'),
    lost: row.querySelector('[data-lost]'),
  }));
  const answer = root.querySelector('[data-answer]');
  const working = root.querySelector('[data-working]');
  const reset = root.querySelector('[data-reset]');
  // The same mark, repeated in the corner of the page.
  const mirrors = document.querySelectorAll('[data-demo-grade]');
  const initial = rows.map(({ mark, weight }) => [mark.value, weight.value]);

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

    const untouched = rows.every(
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
    if (event.target.matches('.demo__input')) event.target.select();
  });

  // Arrow keys nudge a figure up and down, as they would in a number field.
  root.addEventListener('keydown', (event) => {
    const input = event.target;
    if (!input.matches('.demo__input')) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1);
    const next = Math.max(0, (parseNumber(input.value) ?? 0) + step);
    input.value = plain(next);
    input.select();
    render();
  });

  reset?.addEventListener('click', () => {
    rows.forEach(({ mark, weight }, i) => {
      [mark.value, weight.value] = initial[i];
    });
    render();
    rows[0]?.mark.focus();
  });

  render();
}

const demo = document.querySelector('[data-demo]');
if (demo) setupDemo(demo);
