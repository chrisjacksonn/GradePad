<div align="center">

<img src="docs/logo.svg" alt="" width="88" height="88">

# GradePad

**Know where you stand in every course, before the final.**

Paste a syllabus, get a grade table. GradePad works out your weighted mark as you<br>
type, keeps a running average across courses, and saves as you go.

[Quick start](#quick-start) · [How it works](#how-it-works) · [Architecture](#architecture) · [Development](#development)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![npm dependencies: 0](https://img.shields.io/badge/npm%20dependencies-0-brightgreen)
![Auth and data: Firebase](https://img.shields.io/badge/auth%20%26%20data-Firebase-ffca28)
![Deploys: Netlify](https://img.shields.io/badge/deploys-Netlify-00c7b7)

</div>

---

Given the marks you have so far and the weights from your syllabus, GradePad answers
the two questions that matter: what is my mark in this course right now, and what is
that doing to my average. Guest work is stored in the browser and syncs to Firestore
once you sign in.

## Quick start

```bash
git clone https://github.com/chrisjacksonn/GradePad-Improved.git
cd GradePad-Improved
npm install
cp gradepad/jsScripts/firebase-config.example.js gradepad/jsScripts/firebase-config.js
npm run dev
```

The app opens at `http://localhost:3003`. The placeholder config is enough to use it
as a guest, filling a course from a syllabus included; add a real
[Firebase web config](https://firebase.google.com/docs/web/setup) for Google sign-in
and cloud sync.

## How it works

**Marks weight by what you have done so far.** A course graded on one 30% midterm
reads as your midterm score, not as 30% of a grade you have not earned yet. Each row
also shows what that assignment cost you against a perfect mark.

**The average follows course units.** A 1.00-unit course moves it twice as far as a
0.50-unit one.

**Your GPA, on your school's scale.** Settings holds the published bands for
percentage, 4.0, 4.3, 4.33, 12-point, 10-point and 9-point schools in Canada and the
US, and for the Australian, Indian and Nigerian scales. Each course is converted on
its own and then weighted by units, the way a registrar does it, and the letter and
grade points are written beside each course mark. Where an instructor sets their own
cut-offs, any scale can be edited and kept as "My scale".

**What you need on the final.** Type the mark you want to finish a course with in its
Goal blank. GradePad writes what that takes on the work still to come, pencils the
figure into each empty mark, and says so plainly when the goal is already secured or
out of reach.

**Syllabi become tables.** Plain rules pick the course code, graded work, dates and
weights out of a pasted outline. They run in the browser, so the text is sent nowhere.
What they find is written to inputs as values, never as markup, and a notice says
whether the weights add to 100.

**Nothing is quietly lost.** A field saves a moment after you stop typing, not only
when you leave it. Removing a course asks first, and removing a row or a course can be
undone. So can filling one from a syllabus, and a syllabus that cannot be read leaves
the course as it was. Guest grades move into your account the first time you sign in,
and a failed write says so instead of showing a green tick anyway.

**Marks are read the way they are written.** `17/20` is 85 and `85,5` is 85.5. A mark
that cannot be right is ringed in red and left out until it is corrected.

## Architecture

Static pages, ES modules, no framework. Vite bundles the three HTML entry points.

Every page shares one look, an engineering computation pad, set out in
`styles/pad.css`: the colours, type, spacing and the ruled-table and pen-mark pieces.
`landing.css` (the home page), `support.css` (the Support page) and `styles.css`
(the gradebook) hold only what their own pages add.

| Module | Responsibility |
| --- | --- |
| `jsScripts/db.js` | Storage. Firestore for signed-in users, `localStorage` for guests, behind one serialized read-modify-write queue |
| `jsScripts/grading.js` | Weighted marks, lost points, unit-weighted average. Pure, no DOM |
| `jsScripts/gpaScales.js` | The grading scales and the conversion from a mark to grade points. Pure, no DOM |
| `jsScripts/target.js` | What a goal takes on the work still to come, and which case applies. Pure, no DOM |
| `jsScripts/ordering.js` | Evaluation ordering and renumbering. Pure, no DOM |
| `jsScripts/gradeCalc.js` | Reads the table into `grading.js` and writes the result back |
| `jsScripts/goal.js` | Writes a course's goal onto its sheet: the note, and the pencilled marks |
| `jsScripts/tableOps.js` | Builds course tables and wires them to storage |
| `jsScripts/syllabus.js` | Reads a pasted outline into a course code, topic and rows, by plain rules. Pure, no DOM |
| `jsScripts/modal.js` | The syllabus dialog. Puts what was read on the sheet, and takes it back on Undo |
| `jsScripts/settings.js` | The student's settings: the chosen GPA scale, read from and written to storage |
| `jsScripts/settingsDialog.js` | The Settings dialog: the list of scales and the bands of the chosen one |
| `jsScripts/confirmDialog.js` | The question asked before something is thrown away, or before signing out |
| `jsScripts/dragDrop.js` | Row reordering, pointer events so it works on touch |
| `jsScripts/siteHeader.js` | Sign-in header shared by the content pages |
| `jsScripts/landing.js` | The live example table on the home page, goal included, run on `grading.js` and `target.js` |
| `jsScripts/landingSections.js` | The home page sections under it: the syllabus reveal and the term average |
| `jsScripts/utils.js` | Folding, undo notices, the save stamp and saving as you type |

Writes run through a single promise chain and rewrite the whole document, so
concurrent edits in a tab cannot overwrite each other, and evaluations carry stable
ids, so reordering or deleting a row never rewrites a different one.

## Data model

One document per user, at `users/{uid}` in Firestore or under `gradepad_data` in
`localStorage`.

```json
{
  "semesters": [{
    "id": "m8x2k1", "name": "Fall 2026",
    "courses": [{
      "id": "c4n9p2", "code": "SYDE 101", "topic": "Statics", "units": 0.5,
      "evaluations": [
        { "id": "e7q3", "name": "Midterm", "due": "Mar 15",
          "grade": "82", "weight": "30", "index": 0 }
      ]
    }]
  }]
}
```

`index` is display order only. Identity is always `id`.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 3003 |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the built output |
| `npm test` | Unit tests, Node's built-in runner, no test dependencies |

Tests cover `grading.js`, `gpaScales.js`, `target.js`, `ordering.js`, `syllabus.js` and
the course order kept by `db.js` (those need Node 22.15 or newer). Anything touching the
page still needs checking in a browser.

Firestore access is restricted to each user's own document. Those rules live in
[`firestore.rules`](firestore.rules) so they are reviewable next to the code, and ship
with `firebase deploy --only firestore:rules`. Editing them in the console instead
leaves that file stale.

Netlify builds from `master`, writing `firebase-config.js` from `FIREBASE_API_KEY`.

## License

[MIT](LICENSE) © Chris Jackson
