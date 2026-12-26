import { saveCourse, clearEvaluations, saveEvaluation } from './db.js';
import { attachEventListeners, evaluationRowHTML } from './tableOps.js';
import { calculateFinalGrade } from './gradeCalc.js';
import { confirmAction } from './confirmDialog.js';
import { markSaving, markSaved, markSaveFailed } from './utils.js';

// "Fill from syllabus": the student pastes a course outline, and the rows read
// from it take the place of the rows on the sheet. Reading comes first and
// touches nothing. The rows, on the sheet and in storage, change only once
// there are rows to put there and, if rows the student typed are in the way,
// once they have agreed to lose them. So a parse that fails, finds nothing or
// is abandoned leaves the course as it was.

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

const textOf = (value) => (value == null ? "" : String(value).trim());

// A row that has no name, or only repeats the course code or its title, is
// not an evaluation.
function evaluationsOnly({ code, title, rows }) {
  const headings = [code, title].filter(Boolean).map((heading) => heading.toLowerCase());
  return { code, title, rows: rows.filter(({ name }) => name && !headings.includes(name.toLowerCase())) };
}

// What the AI parser made of the text. Its reply is whatever a model wrote,
// so nothing in it is trusted to have the right shape.
async function readWithAI(text) {
  const parsed = await window.parseSyllabusWithAI(text);
  const list = Array.isArray(parsed) ? parsed : parsed?.assignments;
  const rows = (Array.isArray(list) ? list : [])
    // skip lines with no useful fields
    .filter((item) => textOf(item?.weight) || textOf(item?.dueDate || item?.due))
    .map((item) => ({
      name: textOf(item?.name),
      due: textOf(item?.dueDate || item?.due) || "TBD",
      weight: item?.weight ?? 0,
    }));
  return evaluationsOnly({ code: textOf(parsed?.courseCode), title: textOf(parsed?.courseTitle), rows });
}

// The simple local parser: a line that is a name, then a tab or a gap of two
// spaces or more, then a number.
function readLocally(text) {
  const lines = text.trim().split("\n");
  const rows = [];

  let code = "";
  let title = "";
  const saveLocalCopyIndex = lines.findIndex((line) => line.includes("Save a Local Copy"));
  if (saveLocalCopyIndex !== -1) {
    code = textOf(lines[saveLocalCopyIndex + 1]);
    title = textOf(lines[saveLocalCopyIndex + 3]);
  }

  for (const line of lines) {
    const parts = line.trim().split(/\s{2,}|\t+/);
    if (parts.length >= 2) {
      const weight = parseFloat(parts[1]);
      if (!isNaN(weight)) rows.push({ name: parts[0], due: "", weight });
    }
  }
  return evaluationsOnly({ code, title, rows });
}

// Tries the AI parser, then the local one, and resolves to the first that read
// at least one row, or to null when neither did. It never throws.
async function readSyllabus(text) {
  if (window.parseSyllabusWithAI) {
    try {
      const found = await readWithAI(text);
      if (found.rows.length > 0) return found;
    } catch (error) {
      console.log('AI parsing failed, falling back to local parsing:', error.message);
    }
  }
  const found = readLocally(text);
  return found.rows.length > 0 ? found : null;
}

// What a parse would take off the sheet: the rows with anything written in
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
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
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

// Puts what was read onto the sheet in place of its rows.
function writeRows(table, found) {
  const finalGradeRow = table.querySelector("#finalGradeRow");

  // A course code or topic that is already filled in is the student's own,
  // and stays. The syllabus only fills in a blank one.
  const codeInput = table.querySelector(".courseCode");
  const topicInput = table.querySelector(".courseTopic");
  if (codeInput && found.code && !codeInput.value.trim()) codeInput.value = found.code;
  if (topicInput && found.title && !topicInput.value.trim()) topicInput.value = found.title;

  // A save for one of the old rows may still be on its way. Marked like a row
  // taken off by hand, it is not put back in storage when that save lands.
  evaluationRows(table).forEach((row) => {
    row.dataset.removed = "true";
    row.remove();
  });

  found.rows.forEach(({ name, due, weight }) => {
    const newRow = document.createElement("tr");
    newRow.innerHTML = evaluationRowHTML();
    // The id is settled now, so the save below and any edit the student makes
    // before it lands write to one record and not two.
    newRow.dataset.evalId = newEvalId();
    // Parser output is attacker-influenceable (a malicious syllabus); set
    // values as properties so they can never execute as HTML.
    newRow.querySelector("td:nth-child(1) input").value = name;
    newRow.querySelector(".dueInput").value = due;
    newRow.querySelector(".weightInput").value = weight;
    finalGradeRow.before(newRow);
  });

  attachEventListeners(table.closest(".table-wrapper"));
  calculateFinalGrade(table);
}

const headerOf = (table) => ({
  code: table.querySelector(".courseCode")?.value.trim() || "",
  topic: table.querySelector(".courseTopic")?.value.trim() || "",
  units: parseFloat(table.querySelector(".courseUnitsDropdown")?.value || "0.50"),
});

// The record the rows will be saved under, as { semesterId, courseId }, or
// null when the page has no semester to save to. A course is created by its
// first save and must be created once: if an edit made just before is still
// creating it, that is waited for, and if nothing has, it is created here with
// the promise left where tableOps.js looks for one, so a later edit waits for
// this in turn.
async function courseRecord(wrapper, table) {
  const semesterId = new URLSearchParams(window.location.search).get("semesterId");
  if (!semesterId) return null;

  if (!wrapper.dataset.courseId && !wrapper._coursePromise) {
    wrapper._coursePromise = saveCourse({ semesterId, ...headerOf(table) })
      .then((newId) => {
        if (newId) wrapper.dataset.courseId = newId;
        wrapper._coursePromise = null;
        return newId || null;
      })
      .catch(() => { wrapper._coursePromise = null; return null; });
  }
  return { semesterId, courseId: wrapper.dataset.courseId || await wrapper._coursePromise };
}

// Stores the rows just written in place of the ones stored before, so they
// survive a reload. The dialog has closed by now and the student may already
// be typing, so all of this joins the queue of saves in one go, with nothing
// between: an edit made while it is on its way is saved after it, and is not
// wiped by the clearing of the old rows.
async function saveRows(wrapper, table, { semesterId, courseId }) {
  markSaving();
  try {
    if (!courseId) return markSaveFailed();

    const rows = evaluationRows(table);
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
    console.error('Failed to save the rows read from the syllabus:', error);
    markSaveFailed();
  }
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

  // Where the dialog says, in words, that a parse came to nothing. It is made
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

  // Which parse the dialog is waiting on. Closing the dialog moves this on, so
  // the reply to a parse that was abandoned is known for one when it lands.
  let currentParse = 0;
  // True while the question about replacing rows is up. That dialog has the
  // keyboard until it is answered.
  let asking = false;

  const setBusy = (busy) => {
    // The text cannot be changed while it is being read, and the cursor waits
    // in it: a button that is disabled while it has focus drops the keyboard
    // onto the page behind.
    syllabusTextbox.readOnly = busy;
    if (busy) syllabusTextbox.focus();
    parseSyllabusButton.disabled = busy;
    parseSyllabusButton.textContent = busy ? 'Parsing...' : 'Parse Syllabus';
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
    syllabusTextbox.focus();
    document.addEventListener("keydown", onKeydown, true);
    document.addEventListener("focusin", onFocusIn);
  };
  // Every way out of the dialog comes through here, and each one abandons a
  // parse that is still under way: whatever it sends back is dropped.
  const closeDialog = () => {
    currentParse++;
    setBusy(false);
    say("");
    syllabusModal.style.display = "none";
    releaseKeyboard();
    syllabusButton.focus();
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

    const thisParse = ++currentParse;
    // True once the dialog has been closed under this parse, or the sheet has
    // been redrawn. Either way the parse was abandoned and changes nothing.
    const abandoned = () => thisParse !== currentParse || !tableElement.isConnected;
    say("");
    setBusy(true);
    const found = await readSyllabus(syllabusText);
    if (abandoned()) return;

    if (!found) {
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
    const record = await courseRecord(tableElement, table);
    if (abandoned()) return;

    writeRows(table, found);
    closeDialog();
    if (record) saveRows(tableElement, table, record);
  });
}
