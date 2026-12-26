// Shared header behaviour for the content pages (index, about, features,
// support). Each page used to carry its own copy of this script, so any change
// to the sign-in flow had to be made four times and the copies had already
// started to drift.
//
// This script only sets state: classes, attributes and text. How the header
// looks in each state is decided in the stylesheet, so nothing here writes an
// inline style.
import { signInWithGoogle, onAuthChange, signOutUser } from './firebase.js';

const GOOGLE_SVG = `
    <svg class="account__g" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12 c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C33.64,6.053,29.084,4,24,4C12.955,4,4,12.955,4,24 s8.955,20,20,20s20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"/>
        <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,16.108,18.961,13,24,13c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657 C33.64,6.053,29.084,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"/>
        <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.191-5.238C29.211,35.091,26.715,36,24,36 c-5.202,0-9.619-3.317-11.283-7.946l-6.49,5.005C9.51,39.556,16.227,44,24,44z"/>
        <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.793,2.237-2.231,4.166-4.094,5.571 c0.001-0.001,0.002-0.001,0.003-0.002l6.191,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z"/>
    </svg>`;

// A link with role="button" has to answer Space as well as Enter, and links
// ignore Space on their own.
function letSpaceActivate(el) {
  if (!el?.matches('a[role="button"]')) return;
  el.addEventListener('keydown', (e) => {
    if (e.key !== ' ') return;
    e.preventDefault();
    el.click();
  });
}

export function setupSiteHeader() {
  const btn = document.getElementById('googleSignInButton');
  // Only the landing page has this one.
  const getStarted = document.getElementById('getStartedButton');
  let signedIn = false;
  let isSigningIn = false;
  let menu = null;

  const setBusy = (busy) => {
    if (!btn) return;
    btn.classList.toggle('is-busy', busy);
    if (busy) btn.setAttribute('aria-disabled', 'true');
    else btn.removeAttribute('aria-disabled');
  };

  const doSignIn = async () => {
    if (isSigningIn) return;
    isSigningIn = true;
    setBusy(true);
    try {
      await signInWithGoogle();
      // Stay on the current page after signing in.
    } catch (err) {
      // Closing the Google popup is a change of mind, not a failure.
      const cancelled =
        err?.code === 'auth/cancelled-popup-request' || err?.code === 'auth/popup-closed-by-user';
      if (!cancelled) {
        console.error('Sign-in failed:', err);
        alert('Sign-in failed. Please try again.');
      }
    } finally {
      isSigningIn = false;
      setBusy(false);
    }
  };

  // Lightweight confirm: the account button opens a small menu, and the button
  // in it signs out. The menu sits beside the account button rather than inside
  // it, since a button nested in a link is invalid and its clicks would bubble
  // into the account button's own handler.
  const ensureMenu = () => {
    if (menu || !btn) return menu;
    menu = document.createElement('div');
    menu.id = 'gpSignOutConfirm';
    menu.className = 'account-menu';
    menu.hidden = true;
    const signOut = document.createElement('button');
    signOut.type = 'button';
    signOut.className = 'account-menu__signout';
    signOut.textContent = 'Sign out';
    signOut.addEventListener('click', doSignOut);
    menu.appendChild(signOut);
    btn.after(menu);
    return menu;
  };

  const openMenu = () => {
    if (!ensureMenu()) return;
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  };

  // Hiding the menu while focus is inside it would drop a keyboard user at the
  // top of the page, so focus goes back to the account button first.
  const closeMenu = (returnFocus = false) => {
    if (!menu || menu.hidden) return;
    const focusWasInside = menu.contains(document.activeElement);
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (returnFocus || focusWasInside) btn.focus();
  };

  const doSignOut = async () => {
    try {
      await signOutUser();
    } catch (err) {
      console.error('Sign-out failed:', err);
    } finally {
      // The auth listener closes the menu once the sign-out lands. Closing it
      // here as well keeps a failed sign-out from leaving it open.
      closeMenu();
    }
  };

  const renderSignedOut = () => {
    if (!btn) return;
    btn.innerHTML = `${GOOGLE_SVG}<span class="account__label">Sign in</span>`;
    btn.setAttribute('aria-label', 'Sign in with Google');
    btn.removeAttribute('aria-haspopup');
    btn.removeAttribute('aria-expanded');
    btn.removeAttribute('aria-controls');
  };

  const renderSignedIn = (user) => {
    if (!btn) return;
    const label = document.createElement('span');
    label.className = 'account__label';
    // textContent, so a display name is never read as markup.
    label.textContent = user.displayName || 'Account';
    const caret = document.createElement('span');
    caret.className = 'account__caret';
    caret.setAttribute('aria-hidden', 'true');
    btn.replaceChildren(label, caret);
    ensureMenu();
    // The visible name is the accessible name now.
    btn.removeAttribute('aria-label');
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', menu.id);
  };

  // One handler for both states, so nothing has to be swapped when the auth
  // state changes.
  btn?.addEventListener('click', (e) => {
    e.preventDefault();
    if (!signedIn) {
      doSignIn();
    } else if (!menu || menu.hidden) {
      openMenu();
    } else {
      closeMenu();
    }
  });
  letSpaceActivate(btn);

  getStarted?.addEventListener('click', (e) => {
    // The stylesheet hides this button once signed in. If it is reached anyway
    // there is nothing to sign in to, so the link is left to do its own thing.
    if (signedIn) return;
    e.preventDefault();
    doSignIn();
  });
  letSpaceActivate(getStarted);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu && !menu.hidden) closeMenu(true);
  });

  document.addEventListener('click', (e) => {
    if (!menu || menu.hidden) return;
    if (btn.contains(e.target) || menu.contains(e.target)) return;
    closeMenu();
  });

  onAuthChange((user) => {
    signedIn = !!user;
    // The stylesheet reads this to show or hide the signed-out-only parts.
    document.documentElement.dataset.auth = signedIn ? 'in' : 'out';
    closeMenu();
    if (user) renderSignedIn(user);
    else renderSignedOut();
  });
}
