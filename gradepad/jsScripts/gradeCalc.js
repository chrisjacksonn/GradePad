import { parseNumber, lostPoints, courseMark, weightedAverage } from './grading.js';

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

  if (mark === null) {
    finalGradeCell.innerText = "Pending";
    finalGradeCell.dataset.standing = "pending";
  } else {
    finalGradeCell.innerText = `${mark.toFixed(2)}%`;
    finalGradeCell.dataset.standing = mark >= 80 ? "good" : mark >= 50 ? "fair" : "low";
  }

  calculateCurrentGPA();
}

export function calculateCurrentGPA() {
  const tables = document.querySelectorAll(".table-wrapper table");
  const courses = [];

  tables.forEach((table) => {
    const finalGradeCell = table.querySelector(".finalGrade");
    const unitsDropdown = table.querySelector(".courseUnitsDropdown");

    if (!finalGradeCell || !unitsDropdown) return;
    // A course with nothing graded yet is left out entirely rather than
    // counted as a zero.
    if (finalGradeCell.textContent === "Pending") return;

    courses.push({
      mark: parseNumber(finalGradeCell.textContent),
      units: parseNumber(unitsDropdown.value),
    });
  });

  const average = weightedAverage(courses);

  const gpaElement = document.getElementById("navGpa");
  if (gpaElement) {
    // The header prints its own "GPA" label beside this figure. With nothing
    // graded there is no figure: it is left empty rather than shown as 0.00,
    // which read as a failing average.
    gpaElement.textContent = average === null ? "" : average.toFixed(2);
  }
}
