import { parseNumber, readMark, readWeight, readGoal, lostPoints, courseMark } from './grading.js';
import { gpa, formatGpa, gradeNote } from './gpaScales.js';
import { activeScale } from './settings.js';
import { updateGoal } from './goal.js';
import { courseTarget } from './target.js';

// Why a figure is not being counted, in plain words. It shows when the pointer
// rests on the field, and is read out as the field's description.
const REASONS = {
  mark: {
    unreadable: 'This is not a mark the sheet can read. Write a percentage such as 85 or 85.5, or a fraction such as 17/20. The row is left out of the current mark until it is corrected.',
    outOfRange: 'A mark runs from 0 to 150. This row is left out of the current mark until it is corrected.',
  },
  weight: {
    unreadable: 'This is not a weight the sheet can read. Write a percentage such as 25. The row is left out of the current mark until it is corrected.',
    outOfRange: 'A weight runs from 0 to 100. This row is left out of the current mark until it is corrected.',
  },
  goal: {
    unreadable: 'This is not a goal the sheet can read. Write a percentage such as 80.',
  },
};

// One hidden line per reason, shared by every field it applies to, for the
// field to name as its description.
function reasonId(kind, problem) {
  const id = `figureReason-${kind}-${problem}`;
  if (!document.getElementById(id)) {
    const line = document.createElement('p');
    line.id = id;
    line.hidden = true;
    line.textContent = REASONS[kind][problem];
    document.body.append(line);
  }
  return id;
}

// Marks a figure the sheet cannot use, or takes the mark off once it can. The
// red pen itself is the stylesheet's, drawn off aria-invalid.
function flagFigure(input, kind, problem) {
  if (!problem) {
    if (input.getAttribute('aria-invalid') !== 'true') return;
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    input.removeAttribute('title');
    return;
  }
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', reasonId(kind, problem));
  input.title = REASONS[kind][problem];
}

// A line under the goal when the weights on a sheet add to more than 100,
// saying what they do add to. The sheet's markup has no place for it, so it is
// put in when it is first needed and taken out when it no longer is.
function noteWeights(table, target) {
  let note = table.querySelector('.weightsNote');
  if (target.weights !== 'over') {
    note?.remove();
    return;
  }
  if (!note) {
    const cell = table.querySelector('.finalLabel');
    if (!cell) return;
    note = document.createElement('p');
    note.className = 'weightsNote hand';
    cell.append(note);
  }
  const total = String(Number(target.enteredWeight.toFixed(2)));
  const figure = document.createElement('b');
  figure.textContent = total;
  note.replaceChildren('weights add to ', figure);
  note.title = `The weights on this sheet add to ${total}, which is more than 100. Each is read as a share of that total.`;
}

export function calculateFinalGrade(event) {
  const table = event?.target?.closest?.("table") || event;
  if (!table) return;

  // A figure still being typed is not marked wrong: "17/" is on its way to
  // 17/20. It is left out of the mark all the same, and it is marked once its
  // field is left, when tableOps.js runs this again.
  const beingTyped = event?.type === "input" ? event.target : null;
  const flag = (input, kind, problem) => {
    if (problem && input === beingTyped) return;
    flagFigure(input, kind, problem);
  };

  const rows = table.querySelectorAll("tr:not(:first-child, #finalGradeRow)");
  const entries = [];
  const everyRow = [];

  rows.forEach((row) => {
    const gradeInput = row.querySelector(".gradeInput");
    const weightInput = row.querySelector(".weightInput");
    const lostOutput = row.querySelector(".lostOutput");

    if (!gradeInput || !weightInput || !lostOutput) return;

    // Read as the student wrote them: a fraction, a comma or a percent sign
    // gives the percentage that was meant. A figure with a problem has no
    // value, so its row drops out of everything below just as an empty one
    // does.
    const mark = readMark(gradeInput.value);
    const weighting = readWeight(weightInput.value);
    flag(gradeInput, 'mark', mark.problem);
    flag(weightInput, 'weight', weighting.problem);

    const grade = mark.value;
    const weight = weighting.value;
    everyRow.push({ grade, weight });
    const lost = lostPoints(grade, weight);

    // The stylesheet decides how each state looks, from data-sign here and
    // data-standing on the mark below. An unscorable row is left empty and the
    // stylesheet rules in a dash.
    if (lost === null) {
      lostOutput.innerText = "";
      lostOutput.dataset.sign = "none";
      return;
    }

    entries.push({ grade, weight });
    // Written the way a marker would: a real minus sign, and no percent sign
    // after every figure in a column that is all percentage points.
    const sign = lost > 0 ? "+" : lost < 0 ? "\u2212" : "";
    lostOutput.innerText = `${sign}${Math.abs(lost).toFixed(2)}`;
    lostOutput.dataset.sign = lost > 0 ? "gain" : lost < 0 ? "loss" : "even";
  });

  const finalGradeCell = table.querySelector(".finalGrade");
  if (!finalGradeCell) return;

  const mark = courseMark(entries);
  // What the student's own scale makes of the mark, written beside the box.
  // It is worked out from the figure as printed, so the note and the GPA in
  // the header can never disagree about which side of a band a mark fell.
  const note = table.querySelector(".finalPoints");

  if (mark === null) {
    finalGradeCell.innerText = "Pending";
    finalGradeCell.dataset.standing = "pending";
    if (note) note.textContent = "";
  } else {
    const printed = mark.toFixed(2);
    finalGradeCell.innerText = `${printed}%`;
    finalGradeCell.dataset.standing = mark >= 80 ? "good" : mark >= 50 ? "fair" : "low";
    if (note) note.textContent = gradeNote(activeScale(), Number(printed));
  }

  // Weights over 100 are read as shares of their own total. That is worth
  // saying on the sheet, since it usually means one of them is mistyped.
  noteWeights(table, courseTarget(everyRow));

  // What the goal takes depends on every mark and weight above, and on the
  // scale, so it is worked out again here, where each of those changes ends up.
  updateGoal(table);
  const goalInput = table.querySelector(".goalInput");
  if (goalInput) flag(goalInput, 'goal', readGoal(goalInput.value).problem);

  calculateCurrentGPA();
}

// Every course on the page that has a mark, as { mark, units }. A course with
// nothing graded yet is left out entirely rather than counted as a zero.
export function currentCourses() {
  const courses = [];

  document.querySelectorAll(".table-wrapper table").forEach((table) => {
    const finalGradeCell = table.querySelector(".finalGrade");
    const unitsDropdown = table.querySelector(".courseUnitsDropdown");

    if (!finalGradeCell || !unitsDropdown) return;
    if (finalGradeCell.textContent === "Pending") return;

    courses.push({
      mark: parseNumber(finalGradeCell.textContent),
      units: parseNumber(unitsDropdown.value),
    });
  });

  return courses;
}

export function calculateCurrentGPA() {
  const gpaElement = document.getElementById("navGpa");
  if (!gpaElement) return;

  // The header prints its own "GPA" label beside this figure. With nothing
  // graded there is no figure: it is left empty rather than shown as 0.00,
  // which read as a failing average.
  const scale = activeScale();
  gpaElement.textContent = formatGpa(scale, gpa(scale, currentCourses()));
}

// Works every course out again from what is on the page. Run when the scale
// changes, since each course's note and the GPA both depend on it.
export function recalculateAll() {
  document.querySelectorAll(".table-wrapper table").forEach((table) => calculateFinalGrade(table));
  calculateCurrentGPA();
}
