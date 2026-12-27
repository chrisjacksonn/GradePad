import { calculateFinalGrade, calculateCurrentGPA } from './gradeCalc.js';
import { setupMoveRowButton } from './dragDrop.js';
import { toggleCollapse, restoreFold, showUndoToast, markSaving, markSaved, markSaveFailed, saveSoon, saveNow } from './utils.js';
import { attachSyllabusButtonListeners } from './modal.js';
import { confirmAction } from './confirmDialog.js';
import { saveCourse, saveEvaluation, deleteCourse, restoreCourse, deleteEvaluation } from './db.js';
import { readMark, readWeight, readGoal } from './grading.js';

// Client-side stable id for a new evaluation row, stamped synchronously so
// concurrent saves for the same row upsert one record instead of duplicating.
function newEvalId() {
  return (globalThis.crypto?.randomUUID?.() ||
    (Date.now().toString(36) + Math.random().toString(36).slice(2)));
}


// The cells of one evaluation row. Every place that makes a row uses this, so
// the cells cannot drift apart. The placeholder is one of our own strings,
// never something a user typed.
export function evaluationRowHTML(placeholder = "") {
  return `
    <td><input type="text" aria-label="Evaluation name"${placeholder ? ` placeholder="${placeholder}"` : ""}></td>
    <td><input type="text" class="dueInput" aria-label="Due date" placeholder="date"></td>
    <td><input type="text" class="gradeInput" inputmode="decimal" aria-label="Mark, in percent"></td>
    <td><input type="text" class="weightInput" inputmode="decimal" aria-label="Weight, in percent"></td>
    <td><span class="lostOutput"></span></td>
    <td class="actionsColumn">
      <button class="removeRowBtn" type="button" title="Remove this row" aria-label="Remove this row"></button>
      <button class="moveRowBtn" type="button" title="Drag to reorder" aria-label="Drag to reorder this row"></button>
    </td>
  `;
}

export function addRow(event) {
  const clickedButton = event.target;
  const currentRow = clickedButton.closest("tr");
  const table = currentRow.closest("table");

  const newRow = document.createElement("tr");
  newRow.innerHTML = evaluationRowHTML();
  currentRow.insertAdjacentElement("afterend", newRow);
  attachEventListeners(table.closest(".table-wrapper"));
  calculateFinalGrade({ target: table });
}

// The timeStamp of the click that last removed a row.
let lastRowRemoval = -Infinity;

export function removeRow(event) {
  const rowToRemove = event.target.closest("tr");
  const table = rowToRemove.closest("table");

  // A double-click must not take two rows: its second click lands on the row
  // that has just moved up under the pointer. detail is the browser's count of
  // the clicks. Not every double tap is counted, so a click within a fifth of
  // a second of the last removal is dropped as well.
  if (event.detail > 1 || event.timeStamp - lastRowRemoval < 200) return;

  // Count only real evaluation rows (those with a grade input), so the
  // column-titles header row does not inflate the count and let the user
  // delete the final evaluation row. The stylesheet hides Remove on a sheet's
  // only row, so this needs no message.
  const evalRowCount = table.querySelectorAll("tr .gradeInput").length;
  if (evalRowCount <= 1) return;
  lastRowRemoval = event.timeStamp;

  // Mark the row removed so an in-flight save cannot recreate it, and persist
  // the deletion (waiting for the course if it is still being created) so the
  // row does not resurrect on reload. As with a course, storage is changed
  // straight away and Undo puts the row back: a delete held until the notice
  // ran out would leave the row in storage through a reload in those seconds.
  rowToRemove.dataset.removed = "true";
  const wrapper = table.closest(".table-wrapper");
  const evalId = rowToRemove.dataset.evalId;
  const semesterId = new URLSearchParams(window.location.search).get("semesterId");
  // Settles once the delete has been sent to storage.
  const deleteSent = (evalId && semesterId && wrapper)
    ? Promise.resolve(wrapper._coursePromise || wrapper.dataset.courseId).then((cid) => {
        const courseId = wrapper.dataset.courseId || cid;
        if (courseId) deleteEvaluation(semesterId, courseId, evalId);
      })
    : Promise.resolve();

  // A comment keeps the row's place while the notice is up. Remembering its
  // neighbours instead would go wrong once one of them was removed too, and
  // this way several removals can be undone in any order.
  const place = document.createComment("removed row");
  // A click made from the keyboard reports no clicks of the mouse. The button
  // that had focus is about to go with its row, so the keyboard moves to the
  // row that takes its place, or the one before, or "Add a row". A mouse or a
  // finger is left alone: focusing a field there would only open a phone's
  // keyboard.
  const fromKeyboard = event.detail === 0;
  const isEvalRow = (row) => row?.querySelector?.(".gradeInput");
  const neighbour = [rowToRemove.nextElementSibling, rowToRemove.previousElementSibling].find(isEvalRow);
  rowToRemove.replaceWith(place);
  calculateFinalGrade({ target: table });
  if (fromKeyboard) {
    (neighbour?.querySelector("input") || wrapper?.querySelector(".addLastRow"))?.focus();
  }

  showUndoToast("Row removed", () => {
    // The sheet itself may have gone since (its course removed, or the page
    // redrawn for another account), and then there is nowhere to put the row.
    if (!place.isConnected) return;
    place.replaceWith(rowToRemove);
    delete rowToRemove.dataset.removed;
    calculateFinalGrade({ target: table });
    restoreEvalRow(rowToRemove, wrapper, semesterId, deleteSent);
  }, {
    onCommit: () => place.remove(),
    // The Undo button goes with its notice, so focus moves into the row that
    // came back rather than being dropped on the page.
    focusAfterUndo: () => rowToRemove.querySelector("input"),
  });
}

// Put a row that Undo brought back into storage again, under the id it had.
// A row that was never saved has no id, and nothing was deleted for it.
async function restoreEvalRow(row, wrapper, semesterId, deleteSent) {
  const evalId = row.dataset.evalId;
  if (!evalId || !semesterId || !wrapper) return;

  // Storage takes its operations in the order they are sent, so this save only
  // has to be sent after the delete to land after it. Waiting for the delete
  // to land would leave a gap in which the course could be removed and brought
  // back with the row on its sheet but missing from storage. The one real wait
  // is for a course that is still being created, or being put back itself. If
  // it could not be, the row was never stored either. A row that has left its
  // sheet again by then (removed once more, say) stays deleted.
  await deleteSent;
  const courseId = await (wrapper._coursePromise || wrapper.dataset.courseId);
  if (!courseId || !wrapper.contains(row)) return;

  // Saved the way saveEvalRow saves any row: what its fields hold now, with
  // the whole on-screen order, so it takes its old position in storage too.
  const evalRows = [...wrapper.querySelectorAll("tr")].filter((r) => r.querySelector(".gradeInput"));
  markSaving();
  try {
    const savedId = await saveEvaluation({
      semesterId,
      courseId,
      evalId,
      name: row.querySelector("td:nth-child(1) input")?.value.trim(),
      due: row.querySelector(".dueInput")?.value.trim(),
      grade: row.querySelector(".gradeInput")?.value.trim(),
      weight: row.querySelector(".weightInput")?.value.trim(),
      index: evalRows.indexOf(row),
      orderedIds: evalRows.map((r) => r.dataset.evalId).filter(Boolean),
    });
    if (!savedId) return markSaveFailed();
    markSaved();
  } catch (error) {
    console.error('❌ Failed to restore evaluation row:', error);
    markSaveFailed();
  }
}

export function attachEventListeners(wrapper) {
  const table = wrapper.querySelector("table");
  if (!table) return;

  // A saved course is wired here once it has been given its id, which is the
  // first moment it can be told whether it was left folded.
  restoreFold(wrapper);

  // Every attachment below is guarded per element, so this can be called again
  // after rows are added (or on re-render) and it wires only the new elements
  // instead of stacking duplicate listeners that fire calculations and saves
  // multiple times.
  // Mark, weight and goal are plain text fields, read by grading.js. As number
  // fields they threw away whatever they did not accept and kept the rest,
  // which made 17/20 into 1720 and 85,5 into 855, and they stepped their value
  // on an arrow key or a turn of the wheel. The sheet is worked out again as
  // each is typed, the goal like a mark.
  table.querySelectorAll('.gradeInput, .weightInput, .goalInput').forEach((input) => {
    if (input.dataset.calcWired === "true") return;
    input.dataset.calcWired = "true";
    input.addEventListener('input', calculateFinalGrade);
  });

  // How each kind of figure is read.
  const readerFor = (field) => {
    if (field.classList?.contains("gradeInput")) return readMark;
    if (field.classList?.contains("weightInput")) return readWeight;
    if (field.classList?.contains("goalInput")) return readGoal;
    return null;
  };

  // When a figure's field is left it is written out as the percentage it was
  // read as, so 17/20 becomes 85. That is also what is saved, so the sheet and
  // storage show the same thing. A figure the sheet cannot use stays as it was
  // typed, to be corrected, and one that was only passed through is not
  // touched. The sheet is then worked out once more, which is when a figure
  // that is still wrong gets its red mark.
  if (wrapper.dataset.figuresTidied !== "true") {
    wrapper.dataset.figuresTidied = "true";
    const typedIn = new WeakSet();
    wrapper.addEventListener("input", (e) => {
      if (readerFor(e.target)) typedIn.add(e.target);
    });
    wrapper.addEventListener("focusout", (e) => {
      const read = readerFor(e.target);
      if (!read) return;
      if (typedIn.delete(e.target)) e.target.value = read(e.target.value).text;
      calculateFinalGrade(e);
    });
  }

  // Add change listener to units dropdown to immediately recalculate GPA when units change
  table.querySelectorAll('.courseUnitsDropdown').forEach((dropdown) => {
    dropdown.removeEventListener("change", calculateCurrentGPA); // avoid duplicates
    dropdown.addEventListener("change", calculateCurrentGPA);
  });

  table.querySelectorAll(".removeRowBtn").forEach((btn) => {
    if (btn.dataset.wired === "true") return;
    btn.dataset.wired = "true";
    btn.addEventListener("click", removeRow);
  });

  // setupMoveRowButton is idempotent per button.
  table.querySelectorAll(".moveRowBtn").forEach((btn) =>
    setupMoveRowButton(btn)
  );

  const semesterId = new URLSearchParams(window.location.search).get("semesterId");

  // Wire up persistence once per wrapper. The listeners are delegated, so they
  // cover every current and future evaluation row (added rows are saved
  // without re-attaching), and the course record is created lazily on the first
  // edit so a table filled with only grades is never silently lost.
  if (semesterId && wrapper.dataset.saveWiringAttached !== "true") {
    wrapper.dataset.saveWiringAttached = "true";

    const codeInput = wrapper.querySelector(".courseCode");
    const topicInput = wrapper.querySelector(".courseTopic");
    const unitsDropdown = wrapper.querySelector(".courseUnitsDropdown");
    const goalInput = wrapper.querySelector(".goalInput");
    // An empty blank is "no goal", and so is one that is not a figure: null
    // clears whatever was stored.
    const goalValue = () => (goalInput ? readGoal(goalInput.value).value : undefined);

    // Create the course exactly once, even under rapid concurrent blurs, so two
    // quick edits cannot each create a duplicate course. A promise that is
    // already there is a course on its way to storage, being created or being
    // put back by an Undo, and is waited for.
    const ensureCourse = () => {
      if (wrapper.dataset.courseId && !wrapper._coursePromise) return Promise.resolve(wrapper.dataset.courseId);
      if (!wrapper._coursePromise) {
        const code = codeInput?.value.trim() || "";
        const topic = topicInput?.value.trim() || "";
        const units = parseFloat(unitsDropdown?.value || "0.50");
        // Storage is told which saved courses stand before and after this
        // sheet, so the course is stored where it stands on the page and not
        // at the end.
        const sheets = [...document.querySelectorAll(".table-wrapper")];
        const here = sheets.indexOf(wrapper);
        const saved = (list) => list.map((sheet) => sheet.dataset.courseId).filter(Boolean);
        const after = saved(sheets.slice(0, here));
        const before = saved(sheets.slice(here + 1));
        wrapper._coursePromise = Promise.resolve(saveCourse({ semesterId, code, topic, units, goal: goalValue(), after, before }))
          .then((newId) => {
            if (newId) wrapper.dataset.courseId = newId;
            wrapper._coursePromise = null;
            return newId || null;
          })
          .catch(() => { wrapper._coursePromise = null; return null; });
      }
      return wrapper._coursePromise;
    };
    // A syllabus fill saves under the same course: see modal.js.
    wrapper._ensureCourse = ensureCourse;

    // Persist course-header edits. Creates the course if needed; no longer
    // requires a 2+ character code before anything is saved.
    const saveCourseHeader = async () => {
      const code = codeInput?.value.trim() || "";
      const topic = topicInput?.value.trim() || "";
      const units = parseFloat(unitsDropdown?.value || "0.50");
      markSaving();
      try {
        const courseId = await ensureCourse();
        // Both of these return null when the write did not land, so report the
        // failure instead of finishing with a green "Saved ✓" either way.
        if (!courseId) return markSaveFailed();
        const saved = await saveCourse({ semesterId, code, topic, units, goal: goalValue(), courseId });
        if (!saved) return markSaveFailed();
        markSaved();
      } catch (error) {
        console.error('❌ Failed to save course header:', error);
        markSaveFailed();
      }
    };

    // Persist one evaluation row, creating the course on first edit.
    const saveEvalRow = async (row) => {
      if (row.dataset.removed === "true") return;
      const name = row.querySelector("td:nth-child(1) input")?.value.trim();
      const due = row.querySelector(".dueInput")?.value.trim();
      // A figure is saved as its field shows it once it is left: the
      // percentage it was read as, or what was typed if it cannot be used. A
      // field that is not being typed in is brought into step here, so the
      // sheet never shows a figure written differently from the one saved.
      const figure = (input, read) => {
        if (!input) return "";
        const { text } = read(input.value);
        if (input !== document.activeElement && input.value !== text) input.value = text;
        return text;
      };
      const grade = figure(row.querySelector(".gradeInput"), readMark);
      const weight = figure(row.querySelector(".weightInput"), readWeight);
      const isEmpty = !name && !due && !grade && !weight;

      // Skip only a brand-new empty row. A row that was already saved and then
      // cleared must persist the blank values, otherwise the old values come
      // back on reload.
      if (isEmpty && !row.dataset.evalId) return;

      // Stamp a stable id synchronously (before any await) so two quick
      // blur-saves on the same new row upsert one record instead of each
      // inserting a duplicate.
      if (!row.dataset.evalId) row.dataset.evalId = newEvalId();
      const evalId = row.dataset.evalId;

      markSaving();
      try {
        const courseId = await ensureCourse();
        if (!courseId) return markSaveFailed();

        // If the row was removed while its course was still being created,
        // delete it rather than resurrecting it.
        if (row.dataset.removed === "true") {
          deleteEvaluation(semesterId, courseId, evalId);
          return markSaved();
        }

        const evalRows = [...wrapper.querySelectorAll("tr")].filter(r =>
          r.querySelector('.dueInput') || r.querySelector('.gradeInput') || r.querySelector('.weightInput')
        );
        const index = evalRows.indexOf(row);
        // Send the whole on-screen order alongside the row. Saving only this
        // row's index would leave a row inserted between two existing rows
        // sharing an index with its neighbour, which reshuffles it on reload.
        const orderedIds = evalRows.map((r) => r.dataset.evalId).filter(Boolean);
        const savedId = await saveEvaluation({ semesterId, courseId, evalId, name, due, grade, weight, index, orderedIds });
        if (!savedId) return markSaveFailed();
        row.dataset.evalId = savedId;
        markSaved();
      } catch (error) {
        console.error('❌ Failed to save evaluation row:', error);
        markSaveFailed();
      }
    };

    // What an edit to `field` saves, and with which function: the course for
    // its code, topic, units and goal, or the evaluation row the field is in.
    // Empty for anything else on the sheet, such as the syllabus box.
    const saveFor = (field) => {
      if ([codeInput, topicInput, unitsDropdown, goalInput].includes(field)) return [wrapper, saveCourseHeader];
      if (!field.matches?.("input")) return [];
      const row = field.closest("tr");
      if (!row) return [];
      const rowHasEvalInput = row.querySelector('.dueInput') || row.querySelector('.gradeInput') || row.querySelector('.weightInput');
      const isEvalInput = field.classList.contains("dueInput") ||
        field.classList.contains("gradeInput") ||
        field.classList.contains("weightInput") ||
        (rowHasEvalInput && field.closest("td")?.cellIndex === 0);
      return isEvalInput ? [row, saveEvalRow] : [];
    };

    // An edit is saved a moment after the typing stops, so the last mark typed
    // survives a reload or a closed tab, and at once when its field is left or
    // Enter is pressed in it. saveNow does nothing unless an edit is waiting,
    // so leaving a field that has already been saved does not write it again.
    wrapper.addEventListener("input", (e) => {
      const [key, save] = saveFor(e.target);
      if (key) saveSoon(key, save);
    });
    const saveAtOnce = (e) => saveNow(saveFor(e.target)[0]);
    wrapper.addEventListener("focusout", saveAtOnce);
    wrapper.addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveAtOnce(e);
    });
    // Picking a unit is a finished edit, and focus stays on the select, so
    // there may never be a leaving to wait for: it saves at once as well.
    if (unitsDropdown) {
      unitsDropdown.addEventListener("change", () => {
        saveSoon(wrapper, saveCourseHeader);
        saveNow(wrapper);
      });
    }
  }

  // One "Add a row" for the sheet: it goes after the last evaluation, and the
  // cursor follows it there. A sheet with no evaluations left still takes one:
  // it goes under the column heads, where the first row belongs.
  const addLast = wrapper.querySelector(".addLastRow");
  if (addLast && addLast.dataset.wired !== "true") {
    addLast.dataset.wired = "true";
    addLast.addEventListener("click", () => {
      const rows = [...table.querySelectorAll("tr")].filter((row) => row.querySelector(".gradeInput"));
      const last = rows[rows.length - 1] || table.querySelector(".columnTitles");
      if (!last) return;
      addRow({ target: last });
      last.nextElementSibling?.querySelector("input")?.focus();
    });
  }

  const collapseBtn = wrapper.querySelector(".fullScreen");
  if (collapseBtn && collapseBtn.dataset.wired !== "true") {
    collapseBtn.dataset.wired = "true";
    collapseBtn.addEventListener("click", toggleCollapse);
  }

  attachSyllabusButtonListeners(wrapper);
}


export function attachAllEventListeners() {
  document.querySelectorAll(".table-wrapper").forEach((wrapper) => {
    attachEventListeners(wrapper);
  });
}

// Course sheets are numbered as they are made. A new sheet only ever joins the
// end of the row and none is moved afterwards, so the numbers run in page
// order, and they still say where a sheet belongs once it has been removed.
let sheetsMade = 0;

export function createNewTable(evaluations = []) {
  // Create a new table wrapper
  const lastTable = document.querySelector(".table-wrapper:last-of-type");
  const newTable = document.createElement("div");
  newTable.classList.add("table-wrapper");

  // The course sheet: a title block, the column heads and the answer row.
  // grades.html carries one copy of this for the first paint, so keep the two
  // in step. Scripts find their way by these class names, by #finalGradeRow,
  // and by the first cell of a row being the evaluation name.
  newTable.innerHTML = `
      <table>
        <tr>
          <td colspan="6" class="courseHeader">
            <div class="courseContainer">
              <div class="titleBox">
                <label class="titleCell titleCell--code">
                  <span class="label">Course</span>
                  <input type="text" placeholder="e.g. MATH 211" class="courseCode">
                </label>
                <label class="titleCell titleCell--topic">
                  <span class="label">Topic</span>
                  <input type="text" placeholder="e.g. Calculus 3" class="courseTopic">
                </label>
                <label class="titleCell titleCell--units">
                  <span class="label">Units</span>
                  <select class="courseUnitsDropdown">
                    <option value="0.25">0.25</option>
                    <option value="0.50" selected>0.50</option>
                    <option value="0.75">0.75</option>
                    <option value="1.00">1.00</option>
                    <option value="1.50">1.50</option>
                    <option value="2.00">2.00</option>
                    <option value="3.00">3.00</option>
                    <option value="4.00">4.00</option>
                    <option value="5.00">5.00</option>
                  </select>
                </label>
                <div class="titleCell titleCell--tools">
                  <button class="fullScreen" type="button"><span class="when-open">Collapse</span><span class="when-folded">Expand</span></button>
                  <button class="deleteButton" type="button" aria-label="Remove this course">Remove</button>
                </div>
              </div>
            </div>
          </td>
        </tr>
        <tr class="columnTitles">
          <th>Evaluation</th>
          <th class="collapse-hide">Due</th>
          <th>Mark</th>
          <th class="collapse-hide">Weight</th>
          <th class="collapse-hide">Lost</th>
          <th class="collapse-hide">Actions</th>
        </tr>
        <tr id="finalGradeRow">
          <td colspan="2" class="finalLabel">
            <span class="finalLabel__name">Current mark</span>
            <span class="goal" data-state="none">
              <label class="goal__field">
                <span class="label">Goal</span>
                <input class="goalInput hand" type="text" inputmode="decimal" aria-label="Goal: the mark you want to finish this course with, in percent">
              </label>
              <output class="goal__note"></output>
            </span>
          </td>
          <td colspan="4" class="finalCell">
            <span class="finalPoints hand"></span>
            <span class="answer"><span class="finalGrade hand">Pending</span><svg class="pen pen--ink pen--box" aria-hidden="true"><use href="#pen-box"/></svg></span>
          </td>
        </tr>
      </table>
      <div class="sheetFoot">
        <button class="addLastRow" type="button">Add a row</button>
        <button class="syllabusButton" type="button">Fill from syllabus</button>
      </div>
      <div class="syllabusModal modal" role="dialog" aria-modal="true" aria-label="Fill this course from its syllabus">
        <div class="modal-content sheet">
          <div class="modal-head">
            <p class="label">From the syllabus</p>
            <button class="close" type="button">Close</button>
          </div>
          <textarea class="syllabusTextbox" placeholder="Paste the course syllabus here..."></textarea>
          <div class="modal-footer">
            <p class="syllabusNote">Paste the whole outline, or just the part that lists what is graded. It is read here in your browser and sent nowhere. Check the rows against the outline before you rely on them. Filling replaces the rows already in this course.</p>
            <button class="parseSyllabusButton btn btn--ink" type="button">Parse Syllabus</button>
          </div>
        </div>
      </div>
    `;

  if (lastTable) {
    lastTable.insertAdjacentElement("afterend", newTable);
  } else {
    const container = document.querySelector(".table-container");
    const firstRow = container?.querySelector(".table-row");
    if (container && firstRow) {
      const addBtn = firstRow.querySelector('#addTable');
      if (addBtn) {
        // Put the very first table to the left of the + Course button
        firstRow.insertBefore(newTable, addBtn);
      } else {
        // Additional tables go below the first row
        container.insertBefore(newTable, firstRow.nextSibling);
      }
    } else if (container) {
      container.appendChild(newTable);
    }
  }

  const table = newTable.querySelector("table");
  const finalRow = table.querySelector("#finalGradeRow");

  if (evaluations.length > 0) {
    evaluations.forEach((evalData, index) => {
      const { id = "", name = "", due = "", grade = "", weight = "" } = evalData;
      const row = document.createElement("tr");
      // Remember the stable evaluation id so edits/deletes/reorders target the
      // correct stored record rather than a positional index.
      if (id) row.dataset.evalId = id;
      row.innerHTML = evaluationRowHTML(`Evaluation ${index + 1}`);
      // Set saved values as properties, never interpolated into HTML, so a
      // stored value like `"><img onerror=...>` cannot execute on load.
      row.querySelector("td:nth-child(1) input").value = name;
      row.querySelector(".dueInput").value = due;
      row.querySelector(".gradeInput").value = grade;
      row.querySelector(".weightInput").value = weight;
      finalRow.before(row);
    });
    // Pad with blank rows up to minimum of 3
    const minRows = 3;
    const toAdd = Math.max(0, minRows - evaluations.length);
    for (let i = 0; i < toAdd; i++) {
      const row = document.createElement("tr");
      row.innerHTML = evaluationRowHTML(`Evaluation ${evaluations.length + i + 1}`);
      finalRow.before(row);
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const row = document.createElement("tr");
      row.innerHTML = evaluationRowHTML(`Evaluation ${i + 1}`);
      finalRow.before(row);
    }
  }

  // ✅ Delete button
  const deleteBtn = newTable.querySelector(".deleteButton");
  if (deleteBtn) {
    newTable._sheetNumber = ++sheetsMade;
    deleteBtn.addEventListener("click", async () => {
      // Ask first, and say what would go: the course by name if it has one,
      // and how many of its evaluations have something written in them.
      const name = newTable.querySelector(".courseCode")?.value.trim()
        || newTable.querySelector(".courseTopic")?.value.trim();
      const filled = [...newTable.querySelectorAll("tr")].filter((row) =>
        row.querySelector(".gradeInput") &&
        [...row.querySelectorAll("input")].some((input) => input.value.trim())
      ).length;

      const confirmed = await confirmAction({
        title: name ? `Remove ${name}?` : "Remove this course?",
        message: filled
          ? `Its ${filled} evaluation${filled === 1 ? "" : "s"} will be removed too.`
          : "It has no evaluations filled in yet.",
        confirmLabel: "Remove course",
        cancelLabel: "Keep it",
        returnFocus: deleteBtn,
      });
      // Nothing has been touched yet, so backing out leaves the page and
      // storage exactly as they were. The same goes if a sign-in or sign-out
      // redrew the page while the question was up, and this sheet is no longer
      // on it.
      if (!confirmed || !newTable.isConnected) return;

      const semesterId = new URLSearchParams(window.location.search).get("semesterId");
      const courseId = newTable.dataset.courseId;
      const parent = newTable.parentNode;
      // The Remove button that had focus goes with its sheet, so focus moves
      // to the same button on the next course, or on the one before, or to
      // "Add a course" when this was the only one.
      const beside = [newTable.nextElementSibling, newTable.previousElementSibling]
        .find((sheet) => sheet?.classList.contains("table-wrapper"));
      const focusNext = beside?.querySelector(".deleteButton") || document.getElementById("addTable");

      // Delete from storage straight away and let Undo put it back. Deferring
      // the delete until the toast timed out meant a reload during those few
      // seconds left the course gone from the screen but still in storage, so
      // it reappeared on the next load. The one real wait is for a course that
      // an Undo is still putting back, which would land after this delete.
      const removal = (semesterId && courseId)
        ? Promise.resolve(newTable._coursePromise).then(() => deleteCourse(semesterId, courseId))
        : Promise.resolve(null);

      newTable.remove();
      calculateCurrentGPA();
      focusNext?.focus();
      showUndoToast("Course removed", () => {
        // Back in front of the first sheet made after this one, or in front of
        // "Add a course" when there is none. The sheet that stood next to it
        // is no guide: it may have been removed as well, and this one then
        // came back after the button, at the very end of the row.
        const next = [...parent.children].find((el) =>
          el.id === "addTable" || el._sheetNumber > newTable._sheetNumber);
        parent.insertBefore(newTable, next || null);
        calculateCurrentGPA();
        if (!courseId) return;
        // Until the course is back in storage, a save for its sheet would find
        // nothing to update there and start a second course. So this is left
        // where a save looks for a course that is on its way.
        const back = removal.then(async (removed) => {
          if (removed) {
            // Storage is given the order now on screen, so the course takes the
            // same place there. The index it was removed from stops being right
            // as soon as another course goes or comes back in the meantime.
            const orderedIds = [...document.querySelectorAll(".table-wrapper")]
              .map((sheet) => sheet.dataset.courseId)
              .filter(Boolean);
            await restoreCourse(semesterId, removed, orderedIds);
          }
          if (newTable._coursePromise === back) newTable._coursePromise = null;
          return courseId;
        });
        newTable._coursePromise = back;
      }, {
        // The sheet is back, so focus goes back to the button it was on.
        focusAfterUndo: () => deleteBtn,
      });
    });
  }

  attachEventListeners(newTable);

  // Recalculate lost/current mark/GPA after rendering saved values
  try {
    calculateFinalGrade(table);
  } catch (_) {}

  return newTable;
}


