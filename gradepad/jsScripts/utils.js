// Which courses are folded is remembered on this device, by course id. It is
// a matter of how the page is laid out here, not part of the grades, so it
// stays out of the saved gradebook and is not carried to other devices.
const FOLDED_KEY = "gradepad_folded";

function foldedIds() {
  try {
    const ids = JSON.parse(localStorage.getItem(FOLDED_KEY));
    return Array.isArray(ids) ? ids : [];
  } catch (_) {
    return [];
  }
}

// Fold a course down to its title block and current mark, or open it again.
// What a folded sheet shows is decided in the stylesheet, off table.collapsed.
export function toggleCollapse(event) {
  const tableWrapper = event.target.closest(".table-wrapper");
  const table = tableWrapper?.querySelector("table");
  if (!table) return;
  const folded = table.classList.toggle("collapsed");

  // A sheet that has not been saved yet has no id to remember it by.
  const id = tableWrapper.dataset.courseId;
  if (!id) return;
  const ids = foldedIds().filter((other) => other !== id);
  if (folded) ids.push(id);
  try {
    localStorage.setItem(FOLDED_KEY, JSON.stringify(ids));
  } catch (_) {
    // Storage is full or blocked: the fold still works, it is just forgotten.
  }
}

// Folds a sheet again if it was left folded. Called once the sheet knows
// which course it is.
export function restoreFold(tableWrapper) {
  const id = tableWrapper.dataset.courseId;
  if (!id || !foldedIds().includes(id)) return;
  tableWrapper.querySelector("table")?.classList.add("collapsed");
}

// --- Undo toast -------------------------------------------------------------

// What a notice says is put here as well, for screen readers. They only report
// changes to a live region that was already on the page, so this one is added
// as the script loads. Made along with the first notice, it would let that
// notice go unheard.
const announcer = document.createElement("div");
announcer.className = "toast-announcer visually-hidden";
announcer.setAttribute("role", "status");
announcer.setAttribute("aria-live", "polite");
document.body.appendChild(announcer);

// How the shortcut is read out. Both keys work on any machine, so this only
// picks the name its keyboard is known by.
const undoKeys = /Mac|iPhone|iPad/.test(navigator.platform) ? "Command Z" : "Control Z";

// The undo of each notice still showing, oldest first.
const undos = new Set();

// Ctrl+Z, or Cmd+Z, takes back the newest notice. Its Undo button is the last
// stop on the page and is gone in five seconds, which is rarely long enough to
// Tab to it.
document.addEventListener("keydown", (event) => {
  const undo = [...undos].pop();
  if (!undo || event.defaultPrevented || event.repeat) return;
  if (event.key?.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey)) return;
  if (event.shiftKey || event.altKey) return;
  // Typing has an undo of its own, and a dialog keeps its keys to itself.
  if (event.target.closest?.("input, textarea, [contenteditable], [aria-modal=true]")) return;
  event.preventDefault();
  undo();
});

// Puts the keyboard on another control, and says whether the control took it.
// A key held down a moment too long keeps firing, and until it is let go it
// must not press that control as well: Enter held on Undo would go on to press
// the Remove button of the course it had just brought back.
export function moveFocus(control, preventScroll = false) {
  control.focus({ preventScroll });
  if (document.activeElement !== control) return false;
  const onKey = (event) => {
    if (event.type === "keydown" && event.repeat) {
      event.preventDefault();
      return;
    }
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("keyup", onKey, true);
  };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("keyup", onKey, true);
  return true;
}

// Shows a transient toast with an Undo button. onUndo runs if the user takes
// it back within `ms`, with the button or with Ctrl+Z; otherwise onCommit runs
// (the real, irreversible action).
//
// The Undo button goes when the notice does, so focus is never left on it.
// After an undo it moves to the control focusAfterUndo returns. That is asked
// for the moment onUndo returns, without waiting on anything onUndo awaits, so
// onUndo should put its thing back on the page before it saves.
//
// Hands back a function that takes the notice down early, as if its time had
// run out. It does nothing once the notice has gone.
export function showUndoToast(message, onUndo, { onCommit, ms = 5000, focusAfterUndo } = {}) {
  let container = document.getElementById("toastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "toastContainer";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = "toast";
  const msg = document.createElement("span");
  msg.textContent = message;
  const btn = document.createElement("button");
  btn.className = "toast-undo";
  btn.textContent = "Undo";
  toast.append(msg, btn);
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("show"));

  // Read out without taking focus. A newer notice takes this one's place, so
  // each is heard once. A message in full sentences brings its own full stop.
  const spoken = document.createTextNode(`${message.replace(/\.$/, "")}. Press ${undoKeys} to undo.`);
  announcer.replaceChildren(spoken);

  let done = false;
  const dismiss = () => {
    undos.delete(undo);
    spoken.remove();
    toast.classList.remove("show");
    setTimeout(() => {
      // Left on Undo, focus would drop to the top of the page when the button
      // goes. It steps back instead, to the nearest control that will take it.
      if (toast.contains(document.activeElement)) {
        const stops = [...document.querySelectorAll("a[href], button, input, select, textarea")];
        stops.slice(0, stops.indexOf(btn)).reverse().some((stop) => moveFocus(stop));
      }
      toast.remove();
    }, 250);
  };
  const commit = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (onCommit) onCommit();
    dismiss();
  };
  const timer = setTimeout(commit, ms);
  const undo = (click) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (onUndo) onUndo();
    // The page scrolls to show the keyboard where it has landed. After a
    // click of the mouse it stays put, as it always has.
    const target = focusAfterUndo?.();
    if (target) moveFocus(target, click?.detail > 0);
    dismiss();
  };
  btn.addEventListener("click", undo);
  undos.add(undo);
  return commit;
}

// --- Save status indicator --------------------------------------------------
// Every save ends in exactly one of markSaved() or markSaveFailed(). A failure
// anywhere in a batch makes the whole batch report failure, because the point
// of the indicator is to tell the user whether their work is safe.
let saveStatusEl = null;
let saveHideTimer = null;
let savingCount = 0;
let pendingFailure = null;
let pendingSaved = false;

function ensureSaveStatusEl() {
  if (!saveStatusEl) {
    saveStatusEl = document.createElement("div");
    saveStatusEl.className = "save-status";
    saveStatusEl.setAttribute("role", "status");
    saveStatusEl.setAttribute("aria-live", "polite");
    document.body.appendChild(saveStatusEl);
  }
  return saveStatusEl;
}

export function markSaving() {
  savingCount++;
  const el = ensureSaveStatusEl();
  clearTimeout(saveHideTimer);
  el.textContent = "Saving…";
  el.classList.remove("saved", "failed");
  el.classList.add("show");
}

export function markSaved() {
  finishSave(null);
}

// Report a save that did not reach storage. The message stays on screen far
// longer than a success, since it is asking the user to do something. Hands
// back false, so a save that ends in `return markSaveFailed()` tells saveNow()
// to keep the edit and try it again.
export function markSaveFailed(message) {
  // The connection is only to blame when there is none: a guest's grades are
  // kept in the browser, where a failed save has nothing to do with it. The
  // words promise nothing either. An edit made in a field is kept and tried
  // again (see saveNow), but not every save comes from one.
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  finishSave(message || (offline ? "Not saved - you are offline" : "Not saved - try again"));
  return false;
}

// `saved` is false for a turn on the stamp that stored nothing and did not
// fail either: an edit that was only waiting for its save to be made.
function finishSave(failure, saved = !failure) {
  savingCount = Math.max(0, savingCount - 1);
  if (failure) pendingFailure = failure;
  if (saved) pendingSaved = true;
  if (savingCount > 0) return; // still other saves in flight

  const el = ensureSaveStatusEl();
  clearTimeout(saveHideTimer);
  const anythingSaved = pendingSaved;
  pendingSaved = false;

  if (pendingFailure) {
    el.textContent = pendingFailure;
    el.classList.remove("saved");
    el.classList.add("show", "failed");
    pendingFailure = null;
    saveHideTimer = setTimeout(() => el.classList.remove("show"), 8000);
    return;
  }

  // Nothing reached storage and nothing failed (a new row typed in and emptied
  // again, say), so the stamp comes down without claiming anything. Its words
  // go once it has faded, so that nothing is left reading "Saving…".
  if (!anythingSaved) {
    el.classList.remove("show");
    saveHideTimer = setTimeout(() => { el.textContent = ""; }, 250);
    return;
  }

  el.textContent = "Saved ✓";
  el.classList.remove("failed");
  el.classList.add("show", "saved");
  saveHideTimer = setTimeout(() => el.classList.remove("show"), 1500);
}

// --- Saving as you type -------------------------------------------------------
// An edit used to be saved only when its field was left, so a reload or a
// closed tab took the last thing typed with it. Now it is saved a moment after
// the typing stops, and at once when the field is left, when Enter is pressed
// and when the page is hidden.
//
// From its first keystroke until its save has finished, an edit holds the
// stamp at "Saving…". That is what stops the stamp reading "Saved" while a
// value on screen is not in storage yet.
const SAVE_DELAY = 400; // ms without a keystroke before an edit is saved
const waiting = new Map(); // what was edited -> { save, timer, holding }

// Saves `key` a moment after the last call for it. `key` is the element the
// edit belongs to (an evaluation row, a course sheet, the semester name) and
// `save(key)` stores it, reporting on the stamp as any save does.
export function saveSoon(key, save) {
  const entry = waiting.get(key);
  clearTimeout(entry?.timer);
  if (!entry?.holding) markSaving();
  waiting.set(key, { save, holding: true, timer: setTimeout(() => saveNow(key), SAVE_DELAY) });
}

// Saves `key` now if it has an edit waiting. It does nothing otherwise, so
// leaving a field that the pause has already saved does not write it twice.
export async function saveNow(key) {
  const entry = waiting.get(key);
  if (!entry) return;
  waiting.delete(key);
  clearTimeout(entry.timer);
  if (!entry.holding) markSaving();

  let landed;
  try {
    // A row or sheet that has left the page has nothing to save, and saving
    // it would put back something the student can no longer see.
    if (key.isConnected) landed = await entry.save(key);
  } catch (error) {
    // A save reports its own failures. This is for one that broke before it
    // could, so that it still ends in the failure notice.
    console.error("❌ Failed to save:", error);
    markSaving();
    landed = markSaveFailed();
  }
  // A save that did not land is kept, without its hold on the stamp, so that
  // leaving the field again, Enter or hiding the page gives it another go.
  if (landed === false && !waiting.has(key)) waiting.set(key, { save: entry.save, holding: false });
  finishSave(null, false);
}

// Starts the save of every edit still waiting for one.
function saveAllNow() {
  [...waiting.keys()].forEach((key) => saveNow(key));
}

// Whether everything on the page is stored. Edits still waiting are started,
// and they and any save already on its way get `ms` to land: false means that
// one failed, or is still going. Signing out asks this first, because a save
// that has not reached the account by then never will.
export async function everythingSaved(ms = 4000) {
  saveAllNow();
  const giveUp = Date.now() + ms;
  while (savingCount > 0 && Date.now() < giveUp) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return savingCount === 0 && waiting.size === 0;
}

// Hiding the page is the last thing a browser is sure to tell it about,
// whether the tab is being closed, reloaded or put behind another, so every
// edit still waiting is started then. A guest's save is finished before the
// page goes. An account's has to reach the network, and is lost if the page is
// closed before it gets there.
if (typeof document !== "undefined") {
  window.addEventListener("pagehide", saveAllNow);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveAllNow();
  });
  // An edit that failed while the connection was away is tried again as soon
  // as the browser says it is back, without waiting for the student to touch
  // the field. Edits still being typed keep their own timers.
  window.addEventListener("online", () => {
    [...waiting].forEach(([key, entry]) => { if (!entry.holding) saveNow(key); });
  });
}
