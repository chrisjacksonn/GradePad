// A question to answer before something is thrown away, or before signing out.
// The dialog is the same loose sheet as the syllabus one, cut down to a slip:
// what is about to go, and the two answers. It is built here and taken away again once it is answered,
// so no page needs markup for it.

let serial = 0;

// Answers the open dialog with "no". Kept so that a second question puts the
// first one away instead of stacking on top of it.
let dismissOpen = null;

// What goes in is always text, never HTML: a title can carry something the
// student typed, such as a course name.
function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// A key held down a moment too long keeps firing. Until it is let go it must
// not answer the question it has just asked, nor press whatever focus moves to
// once the question is answered.
function ignoreHeldKey() {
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
}

// Resolves to true if the student goes ahead, and to false if they back out
// with the quiet button, Escape or a click on the pad around the sheet.
//
// Focus goes back to returnFocus when the dialog closes, whatever the answer.
// Pass the control that opened it: not every browser focuses a button when it
// is clicked, so the focused element cannot be trusted to be that control.
export function confirmAction({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  returnFocus = null,
}) {
  dismissOpen?.();
  const opener = returnFocus || document.activeElement;

  return new Promise((resolve) => {
    const id = `confirm-${++serial}`;

    const modal = element("div", "confirmModal modal");
    const sheet = element("div", "modal-content sheet");
    sheet.setAttribute("role", "alertdialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-labelledby", `${id}-title`);
    sheet.setAttribute("aria-describedby", `${id}-message`);

    const head = element("div", "modal-head");
    const heading = element("h2", "confirm-title", title);
    heading.id = `${id}-title`;
    head.append(heading);

    const body = element("p", "confirm-message", message);
    body.id = `${id}-message`;

    const footer = element("div", "modal-footer");
    const cancelButton = element("button", "confirm-cancel btn", cancelLabel);
    const acceptButton = element("button", "confirm-accept btn btn--ink", confirmLabel);
    cancelButton.type = "button";
    acceptButton.type = "button";
    footer.append(cancelButton, acceptButton);

    sheet.append(head, body, footer);
    modal.append(sheet);

    const close = (answer) => {
      dismissOpen = null;
      document.removeEventListener("keydown", onKeydown, true);
      document.removeEventListener("focusin", onFocusIn);
      modal.remove();
      ignoreHeldKey();
      opener?.focus?.();
      resolve(answer);
    };

    // The keys are listened for on the whole page, so Escape still answers
    // after a click on the sheet has taken focus off the buttons.
    const onKeydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(false);
      } else if (event.key === "Tab") {
        // Tab goes round the two buttons and never out to the page behind.
        event.preventDefault();
        (document.activeElement === cancelButton ? acceptButton : cancelButton).focus();
      }
    };

    // Focus can also arrive without a key the page gets to see, for instance
    // tabbing back in from the address bar. Bring it to the safe answer.
    const onFocusIn = (event) => {
      if (!sheet.contains(event.target)) cancelButton.focus();
    };

    // The second click of a double-click on whatever opened the dialog lands
    // on the dialog, wherever it happens to be. That is not an answer.
    const answerWith = (answer) => (event) => {
      if (event.detail < 2) close(answer);
    };
    const backOut = answerWith(false);
    cancelButton.addEventListener("click", backOut);
    acceptButton.addEventListener("click", answerWith(true));
    modal.addEventListener("click", (event) => {
      if (event.target === modal) backOut(event);
    });
    document.addEventListener("keydown", onKeydown, true);
    document.addEventListener("focusin", onFocusIn);
    dismissOpen = () => close(false);

    // .modal is hidden until it is given a display, which is how modal.js
    // shows the syllabus dialog too. The keyboard starts on the safe answer,
    // so a stray Enter keeps whatever was about to go.
    document.body.append(modal);
    modal.style.display = "flex";
    cancelButton.focus();
    ignoreHeldKey();
  });
}

// Asked before signing out, on every page that offers it. What a student would
// worry about is their grades, so it says where those will be.
export function confirmSignOut(returnFocus) {
  return confirmAction({
    title: "Sign out?",
    message: "Your grades stay saved in your account. Sign in again to get back to them.",
    confirmLabel: "Sign out",
    cancelLabel: "Stay signed in",
    returnFocus,
  });
}
