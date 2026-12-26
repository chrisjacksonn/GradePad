// The Settings dialog. For now it holds one setting, the GPA scale: a list of
// scales to choose from, each showing what the student's own GPA comes to on
// it, and beside the list the table of bands behind the one that is chosen.
// The markup for the dialog's frame is in grades.html; this fills it in.

import { SCALES, gpa, formatGpa, formatPoints, bandRanges } from './gpaScales.js';
import { activeScale, chooseScale, onSettingsChange } from './settings.js';
import { currentCourses, recalculateAll } from './gradeCalc.js';
import { markSaving, markSaved, markSaveFailed } from './utils.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// A real minus sign, as everywhere else a grade is written on the page.
const letterText = (letter) => (letter ? letter.replace('-', '\u2212') : '');

// One row of the list. The radio button itself is hidden by the stylesheet,
// which draws a printed square in its place and ticks it in pen.
function scaleOption(scale) {
  const option = element('label', 'scale-option');

  const input = element('input');
  input.type = 'radio';
  input.name = 'gpaScale';
  input.value = scale.id;

  const box = element('span', 'scale-option__box');
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<svg class="pen pen--check"><use href="#pen-check"/></svg>';

  const text = element('span', 'scale-option__text');
  text.append(
    element('span', 'scale-option__name', scale.name),
    element('span', 'scale-option__who', scale.usedBy),
  );

  const yours = element('span', 'scale-option__yours hand');
  yours.dataset.scale = scale.id;

  option.append(input, box, text, yours);
  return option;
}

// The bands of one scale as a small table, or a sentence for the percentage
// scale, which has none.
function bandsOf(scale) {
  const wrap = document.createDocumentFragment();
  wrap.append(element('p', 'label', scale.name));

  const ranges = bandRanges(scale);
  if (ranges.length === 0) {
    wrap.append(element(
      'p',
      'scale-bands__plain',
      'Nothing is converted. Your GPA is the average of your course marks, weighted by their units.',
    ));
    return wrap;
  }

  const lettered = ranges.some((band) => band.letter);
  const table = element('table');
  const head = table.createTHead().insertRow();
  ['Mark', ...(lettered ? ['Grade'] : []), 'Points'].forEach((title) => {
    const cell = element('th', '', title);
    cell.scope = 'col';
    head.append(cell);
  });

  const body = table.createTBody();
  ranges.forEach((band) => {
    const row = body.insertRow();
    row.insertCell().textContent = band.min === band.max ? `${band.min}` : `${band.min}-${band.max}`;
    if (lettered) row.insertCell().textContent = letterText(band.letter);
    row.insertCell().textContent = formatPoints(scale, band.points);
  });

  wrap.append(table);
  // Whether 79.5 is an 80 is the one thing a table of whole numbers cannot
  // say, and it differs from school to school, so it is spelled out.
  wrap.append(element(
    'p',
    'scale-bands__note',
    scale.rounds
      ? 'A mark is rounded to a whole percent first, so 79.5 counts as 80.'
      : 'A mark is not rounded up first, so 79.9 stays below 80.',
  ));
  if (scale.source) wrap.append(element('p', 'scale-bands__note', scale.source));
  return wrap;
}

// The list, with the scales of one country under one heading. Radio buttons
// that share a name are still a single choice across the groups.
function scaleGroups() {
  const groups = [];
  SCALES.forEach((scale) => {
    let group = groups.find((candidate) => candidate.dataset.group === scale.group);
    if (!group) {
      group = element('div', 'scale-group');
      group.dataset.group = scale.group;
      if (scale.group) {
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', scale.group);
        group.append(element('p', 'scale-group__name label', scale.group));
      }
      groups.push(group);
    }
    group.append(scaleOption(scale));
  });
  return groups;
}

export function setupSettingsDialog() {
  const button = document.getElementById('settingsButton');
  const modal = document.getElementById('settingsModal');
  if (!button || !modal) return;

  const list = modal.querySelector('.scale-list');
  const bands = modal.querySelector('.scale-bands');
  const closeButton = modal.querySelector('.close');
  const scaleName = document.getElementById('gpaScaleName');

  list.replaceChildren(...scaleGroups());

  // Brings everything that shows the setting into line with it: the header's
  // "out of" line, the ticked square, each scale's figure and the bands.
  function show() {
    const scale = activeScale();
    const courses = currentCourses();

    if (scaleName) scaleName.textContent = `out of ${scale.outOf}`;

    list.querySelectorAll('input').forEach((input) => {
      input.checked = input.value === scale.id;
    });
    list.querySelectorAll('.scale-option__yours').forEach((cell) => {
      const other = SCALES.find((candidate) => candidate.id === cell.dataset.scale);
      cell.textContent = formatGpa(other, gpa(other, courses));
    });
    bands.replaceChildren(bandsOf(scale));
  }

  // The courses are worked out again first, so the figures read back off the
  // page below are already on the new scale's footing.
  onSettingsChange(() => {
    recalculateAll();
    show();
  });
  show();

  // Choosing applies at once, like every other edit on the page, and the
  // corner stamp says whether it reached storage.
  list.addEventListener('change', async (event) => {
    if (!event.target.matches('input[name="gpaScale"]')) return;
    markSaving();
    const saved = await chooseScale(event.target.value);
    if (saved) markSaved();
    else markSaveFailed();
  });

  const open = () => {
    show();
    modal.style.display = 'flex';
    (list.querySelector('input:checked') || closeButton).focus();
  };
  const close = () => {
    modal.style.display = 'none';
    button.focus();
  };

  button.addEventListener('click', open);
  closeButton.addEventListener('click', close);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) close();
  });

  modal.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key !== 'Tab') return;

    // Keep Tab inside the dialog. A group of radio buttons is one stop: the
    // arrow keys move within it.
    const stops = [closeButton, list.querySelector('input:checked') || list.querySelector('input')];
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}
