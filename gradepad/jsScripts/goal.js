// The goal on a course sheet: the mark the student wants to finish with, and
// what that takes on the work still to come. The figures come from target.js;
// this writes them onto the sheet. gradeCalc.js runs it at the end of every
// recalculation, so the note and the pencilled marks follow each edit, each
// row added or removed, a syllabus fill and a change of scale.

import { readMark, readWeight, readGoal } from './grading.js';
import { courseTarget, roundUp } from './target.js';
import { activeScale } from './settings.js';

const PENCIL_TITLE = 'Pencilled in: what you need here to finish with your goal';

// How each figure is written. A needed mark is rounded up, so reaching the
// figure on the page always reaches the goal. A final mark is written as the
// boxed mark prints it. A weight drops its trailing zeros.
const neededFigure = (value) => String(roundUp(value));
const finalMark = (value) => `${value.toFixed(2)}%`;
const weightFigure = (value) => String(Number(value.toFixed(2)));

// The note beside the goal, as a list of parts. A part wrapped in an array is
// the one to read first, the figure or the verdict: it is set in ink, and the
// words round it in the softer ink.
function noteParts(target) {
  const left = target.weights === 'over'
    ? 'the rest'
    : `the ${weightFigure(target.remainingWeight)}% left`;
  // Weights over 100 have their own line under the goal, written by
  // gradeCalc.js, so only weights that fall short are remarked on here.
  const aside = target.weights === 'incomplete'
    ? ` (weights add to ${weightFigure(target.enteredWeight)})`
    : '';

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
      return ['all marked: ', [target.met ? 'goal met' : `${weightFigure(target.shortBy)} short`]];
    default:
      return [];
  }
}

// The same case in full sentences. The short note leans on the pencilled
// figures to be understood, so this is what a screen reader is given, and what
// shows when the pointer rests on the note.
function noteInFull(target) {
  const left = `the ${weightFigure(target.remainingWeight)}% still to come`;

  switch (target.state) {
    case 'noMarks':
      return `Nothing is marked yet. Average ${neededFigure(target.needed)}% across the course to finish with your goal.`;
    case 'reachable': {
      const verb = target.piecesLeft === 1 && target.unlistedWeight === 0 ? 'Get' : 'Average';
      const lead = `${verb} ${neededFigure(target.needed)}% on ${left} to finish with your goal.`;
      if (target.weights === 'incomplete') {
        return `${lead} The weights on this sheet add to ${weightFigure(target.enteredWeight)}, so the other ${weightFigure(target.unlistedWeight)}% is counted as still to come.`;
      }
      if (target.weights === 'over') {
        return `${lead} The weights on this sheet add to ${weightFigure(target.enteredWeight)}, so each is read as a share of that total.`;
      }
      return lead;
    }
    case 'secured':
      return `Even 0 on ${left} finishes at ${finalMark(target.worst)}. Check whether the course makes you pass the final.`;
    case 'outOfReach':
      return `Even 100 on ${left} finishes at ${finalMark(target.best)}.`;
    case 'complete':
      return target.met
        ? 'Every piece of work is marked and the goal is met.'
        : `Every piece of work is marked. The course finished ${weightFigure(target.shortBy)} short of the goal.`;
    default:
      return '';
  }
}

// Works out one sheet's goal and writes it down. `sheet` is the course's table
// or the wrapper round it.
export function updateGoal(sheet) {
  const goal = sheet.querySelector('.goal');
  const input = sheet.querySelector('.goalInput');
  const note = sheet.querySelector('.goal__note');
  if (!goal || !input || !note) return;

  // Every row counts here, not only the ones with a mark: a row with a weight
  // and no mark is the work still to come. Each figure is read as gradeCalc.js
  // reads it, so the note can never be worked out from a different mark or
  // weight than the Lost column and the boxed mark are. A mark the sheet
  // cannot use counts as not yet marked, and a weight it cannot use as none.
  const rows = [...sheet.querySelectorAll('tr')].filter(
    (row) => row.querySelector('.gradeInput') && row.querySelector('.weightInput'),
  );
  const marks = rows.map((row) => readMark(row.querySelector('.gradeInput').value));
  const entries = rows.map((row, index) => ({
    grade: marks[index].value,
    weight: readWeight(row.querySelector('.weightInput').value).value,
  }));

  // Where the school rounds a mark before judging it, half a mark under the
  // goal is enough, the same rule the letter beside the box follows. A goal
  // that is not a figure is no goal.
  const target = courseTarget(entries, readGoal(input.value).value, {
    rounds: Boolean(activeScale().rounds),
  });
  goal.dataset.state = target.state;

  note.replaceChildren(...noteParts(target).map((part) => {
    if (typeof part === 'string') return part;
    const first = document.createElement('b');
    first.textContent = part[0];
    return first;
  }));
  const inFull = noteInFull(target);
  if (inFull) {
    note.title = inFull;
    note.setAttribute('aria-label', inFull);
  } else {
    note.removeAttribute('title');
    note.removeAttribute('aria-label');
  }

  // Pencil the needed mark into the empty Mark cell of each piece of work
  // still to come. It is the cell's placeholder, so the real mark replaces it
  // the moment one is typed, and every other pencilled figure then moves.
  // Only an empty cell is pencilled: one holding something the sheet cannot
  // use keeps the title that says what is wrong with it.
  const pencil = target.needed === null ? null : neededFigure(target.needed);
  rows.forEach((row, index) => {
    const mark = row.querySelector('.gradeInput');
    const { weight } = entries[index];
    const empty = marks[index].value === null && marks[index].problem === null;
    if (pencil !== null && empty && weight !== null && weight > 0) {
      mark.placeholder = pencil;
      mark.title = PENCIL_TITLE;
      mark.dataset.pencilled = 'true';
    } else if (mark.dataset.pencilled) {
      mark.removeAttribute('placeholder');
      if (mark.title === PENCIL_TITLE) mark.removeAttribute('title');
      delete mark.dataset.pencilled;
    }
  });
}
