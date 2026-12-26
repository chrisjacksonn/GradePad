import { parseNumber, lostPoints, courseMark } from './grading.js';
import { gpa, formatGpa, gradeNote } from './gpaScales.js';
import { activeScale } from './settings.js';
import { updateGoal } from './goal.js';

export function calculateFinalGrade(event) {
  const table = event?.target?.closest?.("table") || event;
  if (!table) return;

  const rows = table.querySelectorAll("tr:not(:first-child, #finalGradeRow)");
  const entries = [];

  rows.forEach((row) => {
    const gradeInput = row.querySelector(".gradeInput");
    const weightInput = row.querySelector(".weightInput");
    const lostOutput = row.querySelector(".lostOutput");

    if (!gradeInput || !weightInput || !lostOutput) return;

    const grade = parseNumber(gradeInput.value);
    const weight = parseNumber(weightInput.value);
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

  // What the goal takes depends on every mark and weight above, and on the
  // scale, so it is worked out again here, where each of those changes ends up.
  updateGoal(table);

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
