// The Settings dialog. For now it holds one setting, the GPA scale: a list of
// scales to choose from, each showing what the student's own GPA comes to on
// it, and beside the list the table of bands behind the one that is chosen.
// Those bands can be edited. The edited copy is kept as the student's own
// scale and listed with the others as "My scale".
// The markup for the dialog's frame is in grades.html; this fills it in.

import {
  SCALES,
  CUSTOM_SCALE_ID,
  MOST_POINTS,
  findScale,
  gpa,
  formatGpa,
  formatPoints,
  bandRanges,
  bandProblems,
  editableCopy,
} from './gpaScales.js';
import {
  activeScale,
  chooseScale,
  customScale,
  saveCustomScale,
  resetCustomScale,
  onSettingsChange,
} from './settings.js';
import { currentCourses, recalculateAll } from './gradeCalc.js';
import { confirmAction } from './confirmDialog.js';
import { markSaving, markSaved, markSaveFailed } from './utils.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// A real minus sign, as everywhere else a grade is written on the page.
const letterText = (letter) => (letter ? letter.replace('-', '\u2212') : '');

// What a band is called in a sentence: its letter, or its place in the table
// on a scale that has no letters.
const bandName = (scale, row) => letterText(scale.bands[row].letter) || `row ${row + 1}`;

const sentence = (words) => words.charAt(0).toUpperCase() + words.slice(1);

// The printed square that stands in for a radio button in the list, and for
// the tick box in the editor.
function penBox() {
  const box = element('span', 'scale-option__box');
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<svg class="pen pen--check"><use href="#pen-check"/></svg>';
  return box;
}

// Something to do to the chosen scale, as one printed word, like Collapse
// and Remove on a course. `meaning` spells the word out in full, for a screen
// reader and for a pointer resting on it.
function wordButton(text, action, meaning) {
  const button = element('button', 'scale-word', text);
  button.type = 'button';
  button.dataset.action = action;
  if (meaning) {
    button.title = meaning;
    button.setAttribute('aria-label', meaning);
  }
  return button;
}

// One row of the list. The radio button itself is hidden by the stylesheet,
// which draws a printed square in its place and ticks it in pen.
function scaleOption(scale) {
  const option = element('label', 'scale-option');

  const input = element('input');
  input.type = 'radio';
  input.name = 'gpaScale';
  input.value = scale.id;

  const text = element('span', 'scale-option__text');
  text.append(
    element('span', 'scale-option__name', scale.name),
    element('span', 'scale-option__who', scale.usedBy),
  );

  const yours = element('span', 'scale-option__yours hand');
  yours.dataset.scale = scale.id;

  option.append(input, penBox(), text, yours);
  return option;
}

// The head of the bands: the scale's name and, beside it, what can be done to
// it. A published table cannot fit every school and every instructor, so any
// banded scale can be copied and changed, and the student's own can be given
// up again. The words are up here so that they are in view however short the
// window is: the bands stay put while the list scrolls, and a small window
// cuts their foot off.
function bandsHead(scale, { words = true } = {}) {
  const head = element('div', 'scale-bands__head');
  head.append(element('span', 'label', scale.name));
  if (words && scale.bands) {
    const group = element('span', 'scale-bands__words');
    group.append(wordButton('Edit', 'edit', 'Edit these cut-offs'));
    if (scale.id === CUSTOM_SCALE_ID) {
      group.append(wordButton('Reset', 'reset', 'Reset to the published cut-offs'));
    }
    head.append(group);
  }
  return head;
}

// An empty bands table under its column heads.
function bandsTable(titles) {
  const table = element('table');
  const head = table.createTHead().insertRow();
  titles.forEach((title) => {
    const cell = element('th', '', title);
    cell.scope = 'col';
    head.append(cell);
  });
  table.createTBody();
  return table;
}

// The bands of one scale as a small table, or a sentence for the percentage
// scale, which has none.
function bandsOf(scale) {
  const wrap = document.createDocumentFragment();
  wrap.append(bandsHead(scale));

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
  const table = bandsTable(['Mark', ...(lettered ? ['Grade'] : []), 'Points']);
  const body = table.tBodies[0];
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

// A figure in the editor: one band's start or its points, written in by hand
// like a mark on a course sheet.
function figureInput(field, value, label) {
  const input = element('input', 'hand');
  input.type = 'number';
  input.dataset.field = field;
  input.value = value;
  input.setAttribute('aria-label', sentence(label));
  input.min = field === 'min' ? '1' : '0';
  input.max = field === 'min' ? '100' : String(MOST_POINTS);
  // The step is only what the arrow keys move by. A start is a whole percent,
  // and most points are quoted in tenths.
  input.step = field === 'min' ? '1' : '0.1';
  input.inputMode = field === 'min' ? 'numeric' : 'decimal';
  return input;
}

// The same table with its figures open: where each band starts, what it is
// worth, and whether a mark is rounded before it is placed. The letters and
// the number of bands stay as published, and the bottom band always starts at
// 0, so no mark can fall through. `replaced` is the scale saving would
// overwrite, when that is not the one being edited.
function editorOf(scale, replaced) {
  const form = element('form', 'scale-edit');
  form.setAttribute('aria-label', `Edit the cut-offs of ${scale.name}`);
  // The checking is done here, in the page's own words, not by the browser.
  form.noValidate = true;
  form.append(bandsHead(scale, { words: false }));

  const lettered = scale.bands.some((band) => band.letter);
  const table = bandsTable(['Starts at', ...(lettered ? ['Grade'] : []), 'Points']);
  const body = table.tBodies[0];
  scale.bands.forEach((band, index) => {
    const name = bandName(scale, index);
    const row = body.insertRow();
    const start = row.insertCell();
    if (index === scale.bands.length - 1) start.textContent = '0';
    else start.append(figureInput('min', band.min, `${name} starts at`));
    if (lettered) row.insertCell().textContent = letterText(band.letter);
    row.insertCell().append(figureInput('points', formatPoints(scale, band.points), `${name} points`));
  });
  form.append(table);

  const rounds = element('label', 'scale-edit__rounds');
  const tick = element('input');
  tick.type = 'checkbox';
  tick.checked = scale.rounds;
  rounds.append(
    tick,
    penBox(),
    element('span', '', 'Round a mark to a whole percent first, so 79.5 counts as 80'),
  );
  form.append(rounds);

  if (replaced) {
    form.append(element(
      'p',
      'scale-bands__note',
      `Saving replaces the scale you made from ${findScale(replaced.base).name}.`,
    ));
  }

  const actions = element('p', 'scale-edit__actions');
  const save = element('button', 'btn btn--ink', 'Save as my scale');
  save.type = 'submit';
  actions.append(save, wordButton('Cancel', 'cancel'));
  form.append(actions);
  return form;
}

// One thing wrong with the figures in the editor, in plain words. `row` is the
// band whose figure is to be put right and `figure` is what its box holds.
// Where two bands disagree, `against` is the other one and `theirs` is what
// its box holds: it sits below `row` when the upper of the two is the one to
// change, which turns the sentence round.
function problemInWords(scale, { row, field, problem, against }, figure, theirs) {
  const name = bandName(scale, row);
  const other = against === undefined ? '' : bandName(scale, against);
  const upper = against > row;
  let words = '';

  if (field === 'min') {
    if (problem === 'missing') words = `${name} needs a start: a whole number from 1 to 100.`;
    if (problem === 'outside') words = `${name} must start somewhere from 1 to 100.`;
    if (problem === 'order') {
      words = `${name} must start ${upper ? 'above' : 'below'} ${other}, which starts at ${theirs}.`;
    }
    if (problem === 'fraction') {
      words = `${name} must start at a whole percent, not ${figure}.`;
      // The usual reason for a half is an instructor who rounds marks up, and
      // whole starts with rounding switched on say exactly that.
      const whole = Math.ceil(Number(figure));
      if (Number(figure) % 1 === 0.5 && whole <= 100) {
        words += ` To count ${figure} as ${whole}, start it at ${whole} and tick the box that rounds marks.`;
      }
    }
  } else {
    if (problem === 'missing') words = `${name} needs its points: a number from 0 to ${MOST_POINTS}.`;
    if (problem === 'outside') words = `${name} must be worth somewhere from 0 to ${MOST_POINTS} points.`;
    if (problem === 'rises') {
      words = `${name} cannot be worth ${upper ? 'less' : 'more'} than ${other}, which is worth ${theirs}.`;
    }
    if (problem === 'nothing') words = `${name} is the top grade, so it must be worth more than 0.`;
  }
  return sentence(words);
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

  // While the bands are open in the editor: the scale they were copied from,
  // and whether a save has been refused yet. Null while they are only shown.
  let editing = null;

  list.replaceChildren(...scaleGroups());

  // The student's own scale is listed only once there is one, under
  // Percentage, in the group that belongs to no country. Its row is changed
  // in place: rebuilding it would drop the keyboard's focus from its button.
  function listOwnScale(own) {
    const listed = list.querySelector(`input[value="${CUSTOM_SCALE_ID}"]`)?.closest('.scale-option');
    if (!own) {
      listed?.remove();
    } else if (listed) {
      listed.querySelector('.scale-option__who').textContent = own.usedBy;
    } else {
      (list.querySelector('.scale-group[data-group=""]') ?? list).append(scaleOption(own));
    }
  }

  // Brings everything that shows the setting into line with it: the header's
  // "out of" line, the ticked square, each scale's figure and the bands. It
  // puts the editor away too, since the scale under it may have changed.
  function show() {
    const scale = activeScale();
    const courses = currentCourses();
    const own = customScale();
    editing = null;

    if (scaleName) scaleName.textContent = `out of ${scale.outOf}`;

    listOwnScale(own);
    list.querySelectorAll('input').forEach((input) => {
      input.checked = input.value === scale.id;
    });
    list.querySelectorAll('.scale-option__yours').forEach((cell) => {
      const other = cell.dataset.scale === CUSTOM_SCALE_ID
        ? own
        : SCALES.find((candidate) => candidate.id === cell.dataset.scale);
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

  const focusEditButton = () => bands.querySelector('[data-action="edit"]')?.focus();

  // Opens the chosen scale's figures for editing. Nothing outside the editor
  // changes until they are saved.
  function startEditing() {
    const scale = activeScale();
    if (!scale.bands) return;
    const own = customScale();
    editing = { scale, refused: false };
    bands.replaceChildren(editorOf(scale, own && own !== scale ? own : null));

    // The editor does not stay put the way the bands do (see the stylesheet).
    // If the list was scrolled down, it is brought back up until the editor
    // stands where the bands stood.
    const body = modal.querySelector('.settings-body');
    const above = bands.getBoundingClientRect().top - body.getBoundingClientRect().top
      - parseFloat(getComputedStyle(body).paddingTop);
    if (above < 0) body.scrollTop += above;

    const first = bands.querySelector('input');
    first.focus();
    first.select();
  }

  // Puts the editor away and leaves every figure as it was.
  function stopEditing() {
    show();
    focusEditButton();
  }

  // The editor's rows, one to a band. The note about a figure that cannot
  // stand is a row of the same table, and is not one of them.
  const bandRows = (form) => [...form.querySelectorAll('tbody tr')]
    .filter((row) => !row.classList.contains('scale-edit__problem'));

  // What is in the editor now, in the shape a scale is saved in. An empty box
  // is null, which bandProblems reports as missing.
  function readDraft(form) {
    const figure = (input) => (Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null);
    return {
      ...editableCopy(editing.scale),
      rounds: form.querySelector('input[type="checkbox"]').checked,
      bands: bandRows(form).map((row) => {
        const start = row.querySelector('input[data-field="min"]');
        return {
          // The bottom band has no box for its start: it is always 0.
          min: start ? figure(start) : 0,
          points: figure(row.querySelector('input[data-field="points"]')),
        };
      }),
    };
  }

  // Where two bands disagree, bandProblems reports the lower one. The figure
  // to point at is the one the student has changed, so when only the upper of
  // the two is new, the finding is turned round to be about that one.
  function pointAt(finding, draft) {
    const { row, field, problem } = finding;
    if (problem !== 'order' && problem !== 'rises') return finding;
    const changed = (at) => draft.bands[at][field] !== editing.scale.bands[at][field];
    return changed(row - 1) && !changed(row)
      ? { ...finding, row: row - 1, against: row }
      : { ...finding, against: row - 1 };
  }

  // Underlines every figure that cannot stand, and writes what is wrong with
  // the first of them under its row, where it is read beside the figure on a
  // phone as well. Returns that figure's box, or null when all is well.
  function markProblems(form, draft) {
    const problems = bandProblems(draft.bands).map((finding) => pointAt(finding, draft));
    const rows = bandRows(form);
    const boxOf = (row, field) => rows[row].querySelector(`input[data-field="${field}"]`);

    form.querySelectorAll('[aria-invalid]').forEach((input) => {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    });
    problems.forEach(({ row, field }) => boxOf(row, field).setAttribute('aria-invalid', 'true'));

    const written = form.querySelector('.scale-edit__problem');
    if (problems.length === 0) {
      written?.remove();
      return null;
    }

    const first = problems[0];
    const box = boxOf(first.row, first.field);
    const words = problemInWords(
      editing.scale,
      first,
      box.value,
      first.against === undefined ? '' : boxOf(first.against, first.field).value,
    );
    // A note that already says this is left alone, so a screen reader is not
    // told the same thing again on every keystroke.
    if (written?.previousElementSibling !== rows[first.row] || written.textContent !== words) {
      written?.remove();
      const said = element('p', 'hand', words);
      said.id = 'scaleProblem';
      said.setAttribute('role', 'alert');
      const note = element('tr', 'scale-edit__problem');
      const cell = note.insertCell();
      cell.colSpan = rows[first.row].cells.length;
      cell.append(said);
      rows[first.row].after(note);
    }
    box.setAttribute('aria-describedby', 'scaleProblem');
    return box;
  }

  // Keeps the edited figures as the student's own scale and chooses it, or
  // says what is wrong with them and changes nothing.
  async function saveEdits() {
    const form = bands.querySelector('.scale-edit');
    if (!editing || !form) return;
    const draft = readDraft(form);
    const wrong = markProblems(form, draft);
    if (wrong) {
      // From here the figures are checked as they are typed, so the note goes
      // the moment the last of them is put right.
      editing.refused = true;
      wrong.focus();
      wrong.select();
      form.querySelector('.scale-edit__problem').scrollIntoView({ block: 'nearest' });
      return;
    }

    // Nothing was changed, so there is nothing to keep: a copy that matches
    // the published scale would only be a second name for it.
    if (JSON.stringify(draft) === JSON.stringify(editableCopy(editing.scale))) {
      stopEditing();
      return;
    }

    markSaving();
    // The page is redrawn before the write is waited for, so focus can go to
    // the new bands at once.
    const saving = saveCustomScale(draft);
    focusEditButton();
    if (await saving) markSaved();
    else markSaveFailed();
  }

  // Asks first, since the figures a student typed in cannot be got back.
  async function resetToPublished(resetButton) {
    const own = customScale();
    if (!own) return;
    const confirmed = await confirmAction({
      title: 'Reset to the published cut-offs?',
      message: `Your own cut-offs will be thrown away, and your GPA goes back to ${findScale(own.base).name}.`,
      confirmLabel: 'Reset',
      cancelLabel: 'Keep them',
      returnFocus: resetButton,
    });
    if (!confirmed) return;

    markSaving();
    const saving = resetCustomScale();
    focusEditButton();
    if (await saving) markSaved();
    else markSaveFailed();
  }

  bands.addEventListener('click', (event) => {
    const word = event.target.closest('[data-action]');
    if (!word) return;
    if (word.dataset.action === 'edit') startEditing();
    else if (word.dataset.action === 'cancel') stopEditing();
    else if (word.dataset.action === 'reset') resetToPublished(word);
  });
  // Enter in any figure saves, the same as the button.
  bands.addEventListener('submit', (event) => {
    event.preventDefault();
    saveEdits();
  });
  bands.addEventListener('input', () => {
    if (!editing?.refused) return;
    const form = bands.querySelector('.scale-edit');
    markProblems(form, readDraft(form));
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
      // Escape backs out one step: out of the editor first, then out of the
      // dialog.
      if (editing) stopEditing();
      else close();
      return;
    }
    if (event.key !== 'Tab') return;

    // Keep Tab inside the dialog. A group of radio buttons is one stop: the
    // arrow keys move within it. After the list come whatever controls the
    // bands hold just now.
    const stops = [
      closeButton,
      list.querySelector('input:checked') || list.querySelector('input'),
      ...bands.querySelectorAll('input, button'),
    ];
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
