// Fold a course down to its title block and current mark, or open it again.
// What a folded sheet shows is decided in the stylesheet, off table.collapsed.
export function toggleCollapse(event) {
  const tableWrapper = event.target.closest(".table-wrapper");
  const table = tableWrapper?.querySelector("table");
  if (!table) return;
  table.classList.toggle("collapsed");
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
function moveFocus(control, preventScroll = false) {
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
  // each is heard once.
  const spoken = document.createTextNode(`${message}. Press ${undoKeys} to undo.`);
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
  const timer = setTimeout(() => {
    if (done) return;
    done = true;
    if (onCommit) onCommit();
    dismiss();
  }, ms);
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
}

// --- Save status indicator --------------------------------------------------
// Every save ends in exactly one of markSaved() or markSaveFailed(). A failure
// anywhere in a batch makes the whole batch report failure, because the point
// of the indicator is to tell the user whether their work is safe.
let saveStatusEl = null;
let saveHideTimer = null;
let savingCount = 0;
let pendingFailure = null;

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
// longer than a success, since it is asking the user to do something.
export function markSaveFailed(message) {
  finishSave(message || "Not saved - check your connection");
}

function finishSave(failure) {
  savingCount = Math.max(0, savingCount - 1);
  if (failure) pendingFailure = failure;
  if (savingCount > 0) return; // still other saves in flight

  const el = ensureSaveStatusEl();
  clearTimeout(saveHideTimer);

  if (pendingFailure) {
    el.textContent = pendingFailure;
    el.classList.remove("saved");
    el.classList.add("show", "failed");
    pendingFailure = null;
    saveHideTimer = setTimeout(() => el.classList.remove("show"), 8000);
    return;
  }

  el.textContent = "Saved ✓";
  el.classList.remove("failed");
  el.classList.add("show", "saved");
  saveHideTimer = setTimeout(() => el.classList.remove("show"), 1500);
}
