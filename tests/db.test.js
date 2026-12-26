import test from 'node:test';
import assert from 'node:assert/strict';
import nodeModule from 'node:module';

// db.js imports Firebase from a URL and the app's own firebase.js, which wants
// the real config. Node can load neither, so both are swapped for a stub that
// reports nobody signed in. db.js then runs as it does for a guest: everything
// goes to localStorage, which a Map stands in for.
const firebaseStub = `
  export const db = {};
  export const auth = {};
  export const doc = () => ({});
  export const getDoc = async () => ({ exists: () => false });
  export const setDoc = async () => {};
  export const updateDoc = async () => {};
  export const onAuthStateChanged = (auth, next) => {
    queueMicrotask(() => next(null));
    return () => {};
  };
`;

// Swapping an import needs module.registerHooks, which older Nodes lack.
const canLoad = typeof nodeModule.registerHooks === 'function';
const skip = canLoad ? false : 'needs Node 22.15 or newer to load db.js';
let db = {};

if (canLoad) {
  nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === './firebase.js' || specifier.startsWith('https://www.gstatic.com/firebasejs/')) {
        return { url: `data:text/javascript,${encodeURIComponent(firebaseStub)}`, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });

  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      removeItem: (key) => { store.delete(key); },
    },
  });

  // db.js logs every removal and restore, which would bury the test report.
  console.log = () => {};

  db = await import('../gradepad/jsScripts/db.js');
}

const SEMESTER = 'fall';

const stored = () => JSON.parse(localStorage.getItem('gradepad_data'))
  .semesters[0].courses.map((course) => course.id);

// A semester holding these courses, and the page as storage sees it: the
// courses in the order their sheets were made, less the ones removed.
function gradebook(ids) {
  localStorage.setItem('gradepad_data', JSON.stringify({
    semesters: [{ id: SEMESTER, name: 'Fall', courses: ids.map((id) => ({ id, evaluations: [] })) }],
  }));
  const sheets = [...ids];
  const removed = new Map();
  const onScreen = () => sheets.filter((id) => !removed.has(id));

  return {
    onScreen,
    async remove(id) {
      removed.set(id, await db.deleteCourse(SEMESTER, id));
    },
    async undo(id) {
      const record = removed.get(id);
      removed.delete(id);
      await db.restoreCourse(SEMESTER, record, onScreen());
    },
    // "Add a course", typed in, so it is saved: it joins the end of both.
    async add() {
      const id = await db.saveCourse({ semesterId: SEMESTER, code: 'NEW 1', topic: '', units: 0.5 });
      sheets.push(id);
      return id;
    },
  };
}

function permutations(items) {
  if (items.length < 2) return [items];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

test('two removals undone in the order they were made come back in place', { skip }, async () => {
  // The regression this exists for: b and c were each removed from index 1,
  // so putting b back and then c at index 1 stored a, c, b, d.
  const page = gradebook(['a', 'b', 'c', 'd']);
  await page.remove('b');
  await page.remove('c');
  await page.undo('b');
  assert.deepEqual(stored(), ['a', 'b', 'd']);
  await page.undo('c');
  assert.deepEqual(stored(), ['a', 'b', 'c', 'd']);
});

test('removing and undoing in any order gives back the original order', { skip }, async () => {
  const ids = ['a', 'b', 'c', 'd'];
  for (const removals of permutations(ids)) {
    for (const undos of permutations(ids)) {
      const page = gradebook(ids);
      for (const id of removals) await page.remove(id);
      assert.deepEqual(stored(), []);
      for (const id of undos) {
        await page.undo(id);
        assert.deepEqual(stored(), page.onScreen(), `removed ${removals}, undoing ${undos}`);
      }
      assert.deepEqual(stored(), ids, `removed ${removals}, undid ${undos}`);
    }
  }
});

test('undoing only some removals keeps the rest out', { skip }, async () => {
  const page = gradebook(['a', 'b', 'c', 'd']);
  await page.remove('b');
  await page.remove('c');
  await page.undo('c');
  assert.deepEqual(stored(), ['a', 'c', 'd']);
});

test('the first and the last course go back to the ends', { skip }, async () => {
  const page = gradebook(['a', 'b', 'c', 'd']);
  await page.remove('a');
  await page.remove('d');
  await page.undo('d');
  assert.deepEqual(stored(), ['b', 'c', 'd']);
  await page.undo('a');
  assert.deepEqual(stored(), ['a', 'b', 'c', 'd']);
});

test('a restored course goes back in front of one added since', { skip }, async () => {
  const page = gradebook(['a', 'b', 'c', 'd']);
  await page.remove('b');
  await page.remove('d');
  const added = await page.add();
  await page.undo('d');
  assert.deepEqual(stored(), ['a', 'c', 'd', added]);
  await page.undo('b');
  assert.deepEqual(stored(), ['a', 'b', 'c', 'd', added]);
});

test('a neighbour that is on screen but not yet back in storage is skipped', { skip }, async () => {
  // With a slow connection two Undos can reach storage in either order, and
  // each already sees the other course on screen.
  gradebook(['a', 'b', 'c', 'd']);
  const b = await db.deleteCourse(SEMESTER, 'b');
  const c = await db.deleteCourse(SEMESTER, 'c');
  await db.restoreCourse(SEMESTER, c, ['a', 'b', 'c', 'd']);
  assert.deepEqual(stored(), ['a', 'c', 'd']);
  await db.restoreCourse(SEMESTER, b, ['a', 'b', 'c', 'd']);
  assert.deepEqual(stored(), ['a', 'b', 'c', 'd']);
});

test('a course saved after the screen was read stays behind the restored one', { skip }, async () => {
  // A sheet being saved for the first time has no id on screen yet, but its
  // course can reach storage before the restore does.
  gradebook(['a', 'b']);
  const b = await db.deleteCourse(SEMESTER, 'b');
  const late = await db.saveCourse({ semesterId: SEMESTER, code: 'NEW 1', topic: '', units: 0.5 });
  await db.restoreCourse(SEMESTER, b, ['a', 'b']);
  assert.deepEqual(stored(), ['a', 'b', late]);
});

test('a course that is not on screen goes back to the index it was removed from', { skip }, async () => {
  gradebook(['a', 'b', 'c']);
  const b = await db.deleteCourse(SEMESTER, 'b');
  assert.equal(b.index, 1);
  await db.restoreCourse(SEMESTER, b, ['a', 'c']);
  assert.deepEqual(stored(), ['a', 'b', 'c']);

  const c = await db.deleteCourse(SEMESTER, 'c');
  await db.restoreCourse(SEMESTER, c);
  assert.deepEqual(stored(), ['a', 'b', 'c'], 'and the same with no order given');
});

test('a restored course keeps its evaluations and is never added twice', { skip }, async () => {
  gradebook(['a', 'b']);
  await db.saveEvaluation({ semesterId: SEMESTER, courseId: 'b', name: 'Midterm', grade: '80', weight: '30', index: 0 });
  const b = await db.deleteCourse(SEMESTER, 'b');
  await db.restoreCourse(SEMESTER, b, ['a', 'b']);
  await db.restoreCourse(SEMESTER, b, ['a', 'b']);
  assert.deepEqual(stored(), ['a', 'b']);
  const course = (await db.loadCourses(SEMESTER)).find((c) => c.id === 'b');
  assert.equal(course.evaluations[0].name, 'Midterm');
});

test('a new course is stored where it stands on the page', { skip }, async () => {
  gradebook(['A', 'B', 'D']);
  // A blank sheet between B and D, typed in only now.
  const middle = await db.saveCourse({ semesterId: SEMESTER, code: 'C', topic: '', units: 0.5, after: ['A', 'B'], before: ['D'] });
  assert.deepEqual(stored(), ['A', 'B', middle, 'D']);

  // A blank sheet that stands first on the page.
  const first = await db.saveCourse({ semesterId: SEMESTER, code: 'Z', topic: '', units: 0.5, after: [], before: ['A', 'B', middle, 'D'] });
  assert.deepEqual(stored(), [first, 'A', 'B', middle, 'D']);

  // The sheet before it is not in storage yet, so the one after it is the guide.
  const second = await db.saveCourse({ semesterId: SEMESTER, code: 'Y', topic: '', units: 0.5, after: ['not-stored-yet'], before: ['A'] });
  assert.deepEqual(stored(), [first, second, 'A', 'B', middle, 'D']);
});

test('a new course goes last when storage knows neither neighbour', { skip }, async () => {
  gradebook(['A', 'B']);
  const plain = await db.saveCourse({ semesterId: SEMESTER, code: 'C', topic: '', units: 0.5 });
  assert.deepEqual(stored(), ['A', 'B', plain], 'no place given: it goes last, as before');

  // The page could not be given the saved courses, so it shows none of them:
  // they keep their places and the course typed now follows them.
  const blind = await db.saveCourse({ semesterId: SEMESTER, code: 'D', topic: '', units: 0.5, after: [], before: [] });
  assert.deepEqual(stored(), ['A', 'B', plain, blind]);

  // Both neighbours on the page are still being saved themselves.
  const early = await db.saveCourse({ semesterId: SEMESTER, code: 'E', topic: '', units: 0.5, after: ['not-stored-yet'], before: ['nor-this'] });
  assert.deepEqual(stored(), ['A', 'B', plain, blind, early]);
});
