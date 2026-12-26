import { saveCourse, clearEvaluations, saveEvaluation } from './db.js';
import { attachEventListeners, evaluationRowHTML } from './tableOps.js';
import { calculateFinalGrade } from './gradeCalc.js';
import { confirmAction } from './confirmDialog.js';
import { readSyllabus } from './syllabus.js';
import { markSaving, markSaved, markSaveFailed, moveFocus, showUndoToast } from './utils.js';

// "Fill from syllabus": the student pastes a course outline, and the rows read
// from it take the place of the rows on the sheet. Reading comes first and
// touches nothing. The rows, on the sheet and in storage, change only once
// there are rows to put there and, if rows the student typed are in the way,
// once they have agreed to lose them. So a fill that finds nothing or is
// abandoned leaves the course as it was, and one that goes through can be
// undone while its notice is up.

// The rows of a sheet that hold an evaluation, top to bottom.
function evaluationRows(table) {
  return [...table.querySelectorAll("tr")].filter((row) => row.querySelector(".gradeInput"));
}

// A client-side id for a new row, the same kind tableOps.js stamps on a row
// when it first saves it.
function newEvalId() {
  return (globalThis.crypto?.randomUUID?.() ||
    (Date.now().toString(36) + Math.random().toString(36).slice(2)));
}

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// What a fill would take off the sheet: the rows with anything written in
// them, and how many of those hold a mark.
function typedRows(table) {
  const typed = evaluationRows(table).filter((row) =>
    [...row.querySelectorAll("input")].some((input) => input.value.trim())
  );
  return {
    rows: typed.length,
    marks: typed.filter((row) => row.querySelector(".gradeInput").value.trim()).length,
  };
}

// The question asked before typed rows are replaced: how many go, what takes
// their place, and whether any marks go with them.
function askToReplace(table, typed, found, returnFocus) {
  const name = table.querySelector(".courseCode")?.value.trim()
    || table.querySelector(".courseTopic")?.value.trim();
  const rows = `Its ${count(typed.rows, "filled-in row")} will be replaced by the ${count(found.rows.length, "row")} read from the syllabus`;

  return confirmAction({
    title: name ? `Replace the rows in ${name}?` : "Replace the rows in this course?",
    message: typed.marks > 0
      ? `${rows}, and the ${count(typed.marks, "mark")} you have entered will be removed.`
      : `${rows}. It has no marks entered yet.`,
    confirmLabel: "Replace rows",
    cancelLabel: "Keep them",
    returnFocus,
  });
}

// What the notice says once the rows are in: how many, and what their weights
// add to. Weights such as three of 33.33 never quite reach 100, so a hair
// either way counts as 100. A row can be wrong and the total still right, so it
// asks for a look at them either way. Any other total means that something is
// off, and its notice stays up for longer.
function fillNotice({ rows, total }) {
  const filled = `Filled ${count(rows.length, "row")} from the syllabus.`;
  if (Math.abs(total - 100) < 0.05) return { message: `${filled} The weights add to 100. Check each row against the outline.`, ms: 8000 };
  return {
    message: `${filled} The weights add to ${Number(total.toFixed(2))}, not 100, so check them against the outline.`,
    ms: 12000,
  };
}

// Fills in the course code or topic if it is blank. One that is already filled
// in is the student's own, and stays. Hands back what undoes this, which in
// turn leaves alone anything typed there since.
function fillBlank(input, text) {
  if (!input || !text || input.value.trim()) return () => {};
  const before = input.value;
  input.value = text;
  const filled = input.value;
  return () => { if (input.value === filled) input.value = before; };
}

// Puts what was read onto the sheet in place of its rows. Hands back `undo`,
// which puts the sheet back as it was, and `keep`, which lets the old rows go.
function writeRows(table, found) {
  const finalGradeRow = table.querySelector("#finalGradeRow");
  const undoCode = fillBlank(table.querySelector(".courseCode"), found.code);
  const undoTopic = fillBlank(table.querySelector(".courseTopic"), found.title);

  // A comment keeps the place of each old row, so that Undo can put back the
  // row itself, with its id and its mark. A save for one may still be on its
  // way. Marked like a row taken off by hand, it is not put back in storage
  // when that save lands.
  const replaced = evaluationRows(table).map((row) => {
    const place = document.createComment("replaced row");
    row.dataset.removed = "true";
    row.replaceWith(place);
    return { row, place };
  });

  const written = found.rows.map(({ name, due, weight }) => {
    const newRow = document.createElement("tr");
    newRow.innerHTML = evaluationRowHTML();
    // The id is settled now, so the save below and any edit the student makes
    // before it lands write to one record and not two.
    newRow.dataset.evalId = newEvalId();
    // What was read is attacker-influenceable (a malicious syllabus); set
    // values as properties so they can never execute as HTML.
    newRow.querySelector("td:nth-child(1) input").value = name;
    newRow.querySelector(".dueInput").value = due;
    newRow.querySelector(".weightInput").value = weight;
    finalGradeRow.before(newRow);
    return newRow;
  });

  attachEventListeners(table.closest(".table-wrapper"));
  calculateFinalGrade(table);

  return {
    // Only the rows written here go. One the student has added since is theirs.
    undo: () => {
      written.forEach((row) => {
        row.dataset.removed = "true";
        row.remove();
      });
      replaced.forEach(({ row, place }) => {
        delete row.dataset.removed;
        place.replaceWith(row);
      });
      undoCode();
      undoTopic();
      calculateFinalGrade(table);
    },
    keep: () => replaced.forEach(({ place }) => place.remove()),
  };
}

const headerOf = (table) => ({
  code: table.querySelector(".courseCode")?.value.trim() || "",
  topic: table.querySelector(".courseTopic")?.value.trim() || "",
  units: parseFloat(table.querySelector(".courseUnitsDropdown")?.value || "0.50"),
});

// The record the rows will be saved under, as { semesterId, courseId }, or
// null when the page has no semester to save to. A course is created by its
// first save, and tableOps.js does that for every save there is: it creates it
// once, and in the place its sheet has on the page.
async function courseRecord(wrapper) {
  const semesterId = new URLSearchParams(window.location.search).get("semesterId");
  if (!semesterId) return null;
  return { semesterId, courseId: await wrapper._ensureCourse?.() };
}

// Stores the rows on the sheet in place of the ones stored before, after a fill
// and again if it is undone, so they survive a reload. The dialog has closed by
// now and the student may already be typing, so all of this joins the queue of
// saves in one go, with nothing between: an edit made while it is on its way is
// saved after it, and is not wiped by the clearing of the old rows.
async function saveRows(wrapper, table, { semesterId, courseId }) {
  markSaving();
  try {
    if (!courseId) return markSaveFailed();

    // A row with no id is a blank one that was never stored, and stays that way.
    const rows = evaluationRows(table).filter((row) => row.dataset.evalId);
    const saveUnder = (id) => Promise.all(rows.filter((row) => row.isConnected).map((row, index) =>
      saveEvaluation({
        semesterId,
        courseId: id,
        evalId: row.dataset.evalId,
        name: row.querySelector("td:nth-child(1) input")?.value.trim() || "",
        due: row.querySelector(".dueInput")?.value.trim() || "",
        grade: row.querySelector(".gradeInput")?.value.trim() || "",
        weight: row.querySelector(".weightInput")?.value.trim() || "",
        index,
      })
    ));

    let [saved, , evaluations] = await Promise.all([
      saveCourse({ semesterId, courseId, ...headerOf(table) }),
      clearEvaluations(semesterId, courseId),
      saveUnder(courseId),
    ]);
    // The course can have gone from storage, removed in another tab. Saving
    // its header then starts a new record, and the rows belong under that one.
    if (saved && saved !== courseId) {
      wrapper.dataset.courseId = saved;
      evaluations = await saveUnder(saved);
    }

    if (saved && evaluations.every(Boolean)) markSaved();
    else markSaveFailed();
  } catch (error) {
    console.error('Failed to save the rows after a syllabus fill:', error);
    markSaveFailed();
  }
}

// The second click of a double-click on a button that opens or closes the dialog
// lands on whatever is under the pointer by then: the pad round the sheet, which
// closes it again, or "Add a course" behind it on a phone. It was not meant for
// that, so it is dropped. The next click made on its own ends this.
function ignoreDoubleClick() {
  const onClick = (event) => {
    if (event.detail < 2) {
      document.removeEventListener("click", onClick, true);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  document.addEventListener("click", onClick, true);
}

export function attachSyllabusButtonListeners(tableElement) {
  if (tableElement.dataset.syllabusWired === "true") return;

  const syllabusModal = tableElement.querySelector(".syllabusModal");
  const syllabusButton = tableElement.querySelector(".syllabusButton");
  const closeModal = tableElement.querySelector(".syllabusModal .close");
  const parseSyllabusButton = tableElement.querySelector(".parseSyllabusButton");
  const syllabusTextbox = tableElement.querySelector(".syllabusTextbox");

  if (!syllabusButton || !syllabusModal || !closeModal || !parseSyllabusButton || !syllabusTextbox) return;

  // Only mark as wired once the elements exist, so an early call before the
  // modal is rendered does not permanently block wiring.
  tableElement.dataset.syllabusWired = "true";

  // Where the dialog says, in words, that a fill came to nothing. It is made
  // here so the sheet's markup, which exists in two places, stays as it is.
  const message = document.createElement("p");
  message.className = "syllabusMessage";
  message.setAttribute("role", "alert");
  message.hidden = true;
  syllabusTextbox.after(message);
  const say = (text) => {
    message.textContent = text;
    message.hidden = !text;
  };
  // What it said was about the text as it stood.
  syllabusTextbox.addEventListener("input", () => say(""));

  // Which fill the dialog is waiting on. Closing the dialog moves this on, so a
  // fill that was abandoned while it waited knows not to go ahead.
  let currentFill = 0;
  // True while the question about replacing rows is up. That dialog has the
  // keyboard until it is answered.
  let asking = false;
  // Takes down the notice of the last fill, if it is still up.
  let closeNotice = null;

  // Reading is instant, but a fill can still have a question to put and a
  // course record to wait for. The button is off until it is settled, so a
  // second press cannot fill the sheet twice. The cursor waits in the text,
  // ready for another try: a button that is disabled while it has focus drops
  // the keyboard onto the page behind.
  const setBusy = (busy) => {
    syllabusTextbox.readOnly = busy;
    if (busy) moveFocus(syllabusTextbox);
    parseSyllabusButton.disabled = busy;
  };

  // The keys are listened for on the whole page while the dialog is open, so
  // they still reach it after a click on the sheet has taken focus off its
  // controls.
  const onKeydown = (event) => {
    // The sheet can be redrawn from under an open dialog, by a sign-in for
    // one. There is then nothing left to keep the keyboard for.
    if (!syllabusModal.isConnected) return releaseKeyboard();
    if (asking) return;

    if (event.key === "Escape") {
      // A key still held from answering the question is not a second answer.
      if (event.repeat) return;
      event.preventDefault();
      closeDialog();
    } else if (event.key === "Tab") {
      // Tab goes round the dialog's own controls and never out to the page
      // behind it. From anywhere else it comes back to them.
      const stops = [closeModal, syllabusTextbox, parseSyllabusButton].filter((stop) => !stop.disabled);
      const from = event.shiftKey ? stops[0] : stops[stops.length - 1];
      const to = event.shiftKey ? stops[stops.length - 1] : stops[0];
      if (document.activeElement === from || !stops.includes(document.activeElement)) {
        event.preventDefault();
        to.focus();
      }
    }
  };

  // Focus can also arrive behind the dialog without a key the page gets to
  // see, for instance tabbing back in from the address bar. Bring it back.
  const onFocusIn = (event) => {
    if (!syllabusModal.isConnected) return releaseKeyboard();
    if (!asking && !syllabusModal.contains(event.target)) syllabusTextbox.focus();
  };

  const releaseKeyboard = () => {
    document.removeEventListener("keydown", onKeydown, true);
    document.removeEventListener("focusin", onFocusIn);
  };

  // Opening puts the cursor in the box you are about to paste into, and
  // closing hands focus back to the button, so the keyboard is never left
  // behind the dialog.
  const openDialog = () => {
    syllabusModal.style.display = "flex";
    ignoreDoubleClick();
    moveFocus(syllabusTextbox);
    document.addEventListener("keydown", onKeydown, true);
    document.addEventListener("focusin", onFocusIn);
  };
  // Every way out of the dialog comes through here, and each one abandons a
  // fill that is still waiting to go ahead.
  const closeDialog = () => {
    currentFill++;
    setBusy(false);
    say("");
    syllabusModal.style.display = "none";
    releaseKeyboard();
    ignoreDoubleClick();
    moveFocus(syllabusButton);
  };

  syllabusButton.addEventListener("click", openDialog);
  closeModal.addEventListener("click", closeDialog);
  syllabusModal.addEventListener("click", (event) => {
    if (event.target === syllabusModal) closeDialog();
  });

  parseSyllabusButton.addEventListener("click", async () => {
    const table = tableElement.querySelector("table");
    if (!table?.querySelector("#finalGradeRow")) return;

    const syllabusText = syllabusTextbox.value;
    if (!syllabusText.trim()) {
      say("There is nothing to read yet. Paste the course syllabus into the box first.");
      syllabusTextbox.focus();
      return;
    }

    const thisFill = ++currentFill;
    // True once the dialog has been closed under this fill, or the sheet has
    // been redrawn. Either way the fill was abandoned and changes nothing.
    const abandoned = () => thisFill !== currentFill || !tableElement.isConnected;
    setBusy(true);

    const found = readSyllabus(syllabusText);
    if (found.rows.length === 0) {
      setBusy(false);
      say("Nothing could be read from that text, so this course has been left as it was. Try pasting just the part that lists each evaluation and its weight.");
      return;
    }

    // Nothing can be typed behind the open dialog, so what the question counts
    // now is what the answer applies to.
    const typed = typedRows(table);
    if (typed.rows > 0) {
      asking = true;
      const confirmed = await askToReplace(table, typed, found, syllabusTextbox);
      asking = false;
      if (abandoned()) return;
      // Backing out keeps the sheet and storage as they were, and leaves the
      // dialog open with the text still in it.
      if (!confirmed) return setBusy(false);
    }

    // The course has its record before the dialog lets go of the page. Removing
    // the course straight afterwards then finds a record to remove, where one
    // still being created would have been stored behind its back.
    const record = await courseRecord(tableElement);
    if (abandoned()) return;

    const { undo, keep } = writeRows(table, found);
    closeDialog();
    if (record) saveRows(tableElement, table, record);

    // A notice still up from an earlier fill speaks of rows that have just been
    // replaced, so it goes, and its Undo with it.
    closeNotice?.();
    const { message: notice, ms } = fillNotice(found);
    closeNotice = showUndoToast(notice, async () => {
      // The sheet itself may have gone since (its course removed, or the page
      // redrawn for another account), and then there is nowhere to put the rows.
      if (!tableElement.isConnected) return;
      undo();
      // With no course record, nothing of the fill was stored either.
      if (!record || !tableElement.dataset.courseId) return;
      const current = await courseRecord(tableElement);
      if (tableElement.isConnected) saveRows(tableElement, table, current);
    }, { ms, onCommit: keep, focusAfterUndo: () => syllabusButton });
  });
}
