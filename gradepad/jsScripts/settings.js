// The student's settings: what is chosen now, reading it from storage and
// writing it back. The dialog that edits them is in settingsDialog.js; this
// file has no markup in it, so the grade maths can ask it for the scale.
//
// Two things are saved: `gpaScale`, the id of the chosen scale, and
// `customScale`, the student's own scale if they have made one, as
// { base, rounds, bands }. There is one such scale per student. It stays saved
// while a published scale is chosen, so it can be chosen again.

import { loadSettings, saveSettings } from './db.js';
import {
  CUSTOM_SCALE_ID,
  DEFAULT_SCALE_ID,
  customScaleFrom,
  editableCopy,
  findScale,
} from './gpaScales.js';

let settings = { gpaScale: DEFAULT_SCALE_ID };
// The student's own scale, built once from what is saved. Null when there is
// none, or when what is saved does not make a scale.
let custom = null;
const listeners = new Set();

export function customScale() {
  return custom;
}

export function activeScale() {
  if (settings.gpaScale !== CUSTOM_SCALE_ID) return findScale(settings.gpaScale);
  // The student's own scale is the chosen one. If what was saved of it cannot
  // be read, the published scale it started from is the nearest thing to it,
  // and findScale settles on the default when even that is unknown.
  return custom ?? findScale(settings.customScale?.base);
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
  custom = customScaleFrom(settings.customScale);
  announce();
}

// The page changes at once and the write follows, so choosing a scale never
// waits on the network. Resolves to false if the choice did not reach storage.
export async function chooseScale(id) {
  const scale = id === CUSTOM_SCALE_ID && custom ? custom : findScale(id);
  settings = { ...settings, gpaScale: scale.id };
  announce();
  const saved = await saveSettings({ gpaScale: scale.id });
  return saved !== null;
}

// Keeps an edited copy of a scale as the student's own and chooses it, in one
// write, so storage never holds the choice without the scale. `draft` is
// { base, rounds, bands } as editableCopy gives it. A draft that does not make
// a scale is refused here as well as in the dialog, and nothing changes.
// Resolves to false if it was refused or did not reach storage.
export async function saveCustomScale(draft) {
  const scale = customScaleFrom(draft);
  if (!scale) return false;
  // Saved from the scale that was built, not from the draft, so only what was
  // checked is kept.
  const kept = editableCopy(scale);
  custom = scale;
  settings = { ...settings, gpaScale: scale.id, customScale: kept };
  announce();
  const saved = await saveSettings({ gpaScale: scale.id, customScale: kept });
  return saved !== null;
}

// Throws the student's own scale away and goes back to the published scale it
// started from. It is saved as null because saving merges into what is there,
// so leaving it out would keep it. Resolves to false if that did not reach
// storage.
export async function resetCustomScale() {
  if (!custom) return true;
  const published = findScale(custom.base);
  custom = null;
  settings = { ...settings, gpaScale: published.id, customScale: null };
  announce();
  const saved = await saveSettings({ gpaScale: published.id, customScale: null });
  return saved !== null;
}
