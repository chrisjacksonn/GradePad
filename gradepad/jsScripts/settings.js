// The student's settings: what is chosen now, reading it from storage and
// writing it back. The dialog that edits them is in settingsDialog.js; this
// file has no markup in it, so the grade maths can ask it for the scale.

import { loadSettings, saveSettings } from './db.js';
import { DEFAULT_SCALE_ID, findScale } from './gpaScales.js';

let settings = { gpaScale: DEFAULT_SCALE_ID };
const listeners = new Set();

export function activeScale() {
  return findScale(settings.gpaScale);
}

// Calls fn whenever a setting changes, whether the student chose it or it was
// just read from storage.
export function onSettingsChange(fn) {
  listeners.add(fn);
}

function announce() {
  listeners.forEach((fn) => fn());
}

// Reads the saved settings of whoever is using the page now. Run again on
// every sign-in and sign-out, since a guest and an account each keep their own.
export async function refreshSettings() {
  const saved = await loadSettings();
  settings = { gpaScale: DEFAULT_SCALE_ID, ...saved };
  announce();
}

// The page changes at once and the write follows, so choosing a scale never
// waits on the network. Resolves to false if the choice did not reach storage.
export async function chooseScale(id) {
  const scale = findScale(id);
  settings = { ...settings, gpaScale: scale.id };
  announce();
  const saved = await saveSettings({ gpaScale: scale.id });
  return saved !== null;
}
