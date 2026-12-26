import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSyllabus } from '../gradepad/jsScripts/syllabus.js';

// The reader catches its own errors, logs them and returns nothing, which would
// pass for a right answer wherever nothing is expected. So a logged error is
// thrown again here, and fails the test.
console.error = (message, error) => { throw error ?? new Error(message); };

const round = (n) => Math.round(n * 100) / 100;
const row = (name, due, weight) => ({ name, due, weight });

const wordsOf = (name) => name.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const holds = (long, short) => ` ${long.join(' ')} `.includes(` ${short.join(' ')} `);

// Whether the reader's name is a fair one for the same piece of work. Case and
// punctuation do not count, and one name may have a few words more than the other,
// as "Midterm test" has next to "Midterm". A number may not go missing, since it is
// all that tells "Assignment 1" from "Assignment 2".
function sameWork(name, wanted) {
  const got = wordsOf(name);
  const want = wordsOf(wanted);
  if (!got.length || Math.abs(got.length - want.length) > 4) return false;
  return holds(got, want)
    || (holds(want, got) && want.every((word) => !/\d/.test(word) || got.includes(word)));
}

// Reads an outline and compares all of it with what was expected at once, so that a
// failure shows everything that is wrong. A row with a fair name is put under the
// expected one first. Weights, due dates and the order of the rows have to be exact.
function assertReads(text, { code, rows }) {
  const got = readSyllabus(text);
  const named = got.rows.map((it, i) => (
    rows[i] && sameWork(it.name, rows[i].name) ? { ...it, name: rows[i].name } : it
  ));
  assert.deepEqual({ code: got.code, rows: named }, { code, rows });
  // Three thirds of 33.33 are 100 and not 99.99, so rounding may be made up for.
  const sum = got.rows.reduce((all, it) => all + it.weight, 0);
  assert.ok(Math.abs(got.total - sum) <= 0.005 * got.rows.length + 0.001, `the weights add up to ${round(sum)}, not ${got.total}`);
  return got;
}

// Invented outlines, each with what should be read from it.
const outlines = JSON.parse(readFileSync(new URL('./fixtures/syllabus-cases.json', import.meta.url), 'utf8'));

// The file has "TBD" for work that is dated only by its week. The reader gives the
// week, as in "Week 6", and does so on purpose, so that is what is expected here.
const byWeek = outlines.find((outline) => outline.name === 'a week number is not a date');
['Week 3', 'Week 6', 'Week 9'].forEach((week, i) => { byWeek.expected.rows[i].due = week; });

for (const { name, text, expected } of outlines) {
  test(`readSyllabus: ${name}`, () => {
    assertReads(text, expected);
  });
}

test('readSyllabus gives the table the home page shows for its example', () => {
  const { title, total } = assertReads(`CS 240: Data Structures

Course outline, Fall term

Lectures. Tuesdays and Thursdays, 10:00 to 11:20, Room 1102. Tutorials run on Fridays and are optional.

Textbook. None is required. Course notes are posted every week.

Assessment. There are four programming assignments, each worth 5% of the final grade, due at 11:59 pm on Sep 26, Oct 17, Nov 7 and Nov 28. Short in-class quizzes run throughout the term and together count for 10%. The midterm is on Oct 30 and is worth 25%. The final exam, worth 45%, will be scheduled by the Registrar during the December examination period.

Late work. Assignments lose 10% per day late, for up to three days. After that they are not accepted without documentation.

Academic integrity. You may discuss ideas with classmates, but the code you hand in must be your own.`, {
    code: 'CS 240',
    rows: [
      row('Assignment 1', 'Sep 26', 5),
      row('Assignment 2', 'Oct 17', 5),
      row('Assignment 3', 'Nov 7', 5),
      row('Assignment 4', 'Nov 28', 5),
      row('Quizzes', 'Ongoing', 10),
      row('Midterm', 'Oct 30', 25),
      row('Final exam', 'TBD', 45),
    ],
  });
  assert.equal(title, 'Data Structures');
  assert.equal(total, 100);
});

// The shape of a University of Waterloo outline, with the course, the people and
// the wording made up. The midterm's date cell runs over three lines.
const PONDS = `LIMN 214: Lakes, Ponds and Puddles
Fall 2025
Published Aug 29, 2025

Class Schedule
Course\tDays\tTime\tRoom\tInstructor
LIMN 214 001 [LEC]\tSep 3 - Dec 1
Mondays, Wednesdays\t10:30AM - 11:20AM\tBRK 1040\tO. Thistlemarsh
LIMN 214 101 [LAB]\tSep 5 - Nov 28
Fridays\t1:30PM - 4:20PM\tBRK 2215\tT. Eskergard
LIMN 214 201 [TST]\tOct 23
Thursday\t7:00PM - 8:50PM\tBRK 1040, BRK 1042\tO. Thistlemarsh

Table of Contents
Teaching Team
Course Description
Learning Outcomes
Student Assessment
Late Work
Getting Help

Teaching Team
Orla Thistlemarsh gives the lectures. Office hours are Mondays, 1:00PM - 2:00PM, in BRK 3118.
Tobin Eskergard runs the lab and keeps the spare boots.

Course Description
Still water is never quite still. We spend the term at the edge of three small lakes, asking what lives in them, what feeds them and why one of them turns green every August. About 60% of the lab time is spent outdoors.

Learning Outcomes
By the end of the term you should be able to
Take a water sample without falling in
Tell a healthy pond from a tired one
Explain a lake's year, from one thaw to the next

Student Assessment
Component\tDate or Due Date\tLocation / Submission Method\tWeight (%)
Field Notebook\tEvery Friday\tDrop box outside BRK 2215\t15
Reading Quizzes\tWeekly\tCourse site\t20% total, best 8/10
Midterm Exam\tOctober 23
7:00PM - 8:50PM
BRK 1040, BRK 1042\tIn person\t25
Pond Survey Report\tNovember 20\tCourse site\t10
Final Exam\tScheduled by the Registrar\tIn person\t30
Shoreline Clean-up\tNovember 1\tSign up at the boathouse\t(Bonus up to) +5

Late Work
Reports lose 10% per day, weekends included, and are not accepted after five days.

Getting Help
The lab is open for questions on weekdays from 9:00AM to 4:00PM.`;

for (const [gap, text] of [['tabs', PONDS], ['four spaces', PONDS.replaceAll('\t', '    ')]]) {
  test(`readSyllabus reads a Waterloo style page with ${gap} between the cells`, () => {
    const { total } = assertReads(text, {
      code: 'LIMN 214',
      rows: [
        row('Field Notebook', 'Weekly', 15),
        row('Reading Quizzes', 'Weekly', 20),
        row('Midterm Exam', 'Oct 23', 25),
        row('Pond Survey Report', 'Nov 20', 10),
        row('Final Exam', 'TBD', 30),
      ],
    });
    assert.equal(total, 100, 'the bonus row is left out');
  });
}

test('readSyllabus turns marks out of some other total into percentages', () => {
  const marks = `Assessment
Assignments: 14 marks
Class test: 18 marks
Lab practical: 25 marks
Final exam: 29 marks`;
  for (const text of [marks, `${marks}\nTotal: 86 marks`]) {
    const { total } = assertReads(text, {
      code: '',
      rows: [
        row('Assignments', 'TBD', 16.28),
        row('Class test', 'TBD', 20.93),
        row('Lab practical', 'TBD', 29.07),
        row('Final exam', 'TBD', 33.72),
      ],
    });
    assert.equal(total, 100);
  }
});

test('readSyllabus leaves weights that add to 85 as they are', () => {
  const { total } = assertReads(`Grading
Homework: 20%
Midterm: 25%, October 22
Final exam: 40%`, {
    code: '',
    rows: [
      row('Homework', 'TBD', 20),
      row('Midterm', 'Oct 22', 25),
      row('Final exam', 'TBD', 40),
    ],
  });
  assert.equal(total, 85, 'not stretched to 100');
});

const nothing = {
  'an empty string': '',
  null: null,
  undefined: undefined,
  'a paragraph of prose': `We meet twice a week, and most of what matters happens in the room. Bring a pencil, bring a question, and give the person next to you time to finish theirs. The first of our two walks leaves from the north gate at 9:30 on September 12, whatever the weather. About 40% of the path is gravel, so wear shoes you trust.`,
  'a letter grade scale': `A+ 90-100%
A 85-89%
A- 80-84%
B+ 77-79%
B 73-76%
B- 70-72%
C 60-69%
D 50-59%
F 0-49%`,
  'a late penalty': `Late assignments lose 10% per day, for up to five days. After that an assignment is worth nothing.`,
};

for (const [what, input] of Object.entries(nothing)) {
  test(`readSyllabus finds nothing to read in ${what}`, () => {
    const { rows, total } = readSyllabus(input);
    assert.deepEqual(rows, []);
    assert.equal(total, 0);
  });
}

const SENTENCES = [
  'The lake is low in September and high again by April.',
  'Bring boots, a pencil and something warm to drink.',
  'About 60% of the shore is gravel, and the rest belongs to the geese.',
  'We meet at 9:30 by the north gate and walk until somebody asks to stop.',
  'In 1987 the pump house, now Room 12, was turned into a very small museum, and the key has been missing since.',
  'Nobody agrees on how deep the water is, though there is a rope for finding out.',
  'A heron stood there on October 14 and was still there two days later.',
];

// Paragraphs of prose, about this many characters in all.
function prose(length) {
  let text = '';
  for (let i = 0; text.length < length; i += 1) {
    text += SENTENCES[i % SENTENCES.length] + (i % 5 === 4 ? '\n\n' : ' ');
  }
  return text;
}

test('readSyllabus reads a table in the middle of a very long paste within 2 seconds', () => {
  const text = `${prose(100000)}

Grading
Component\tWeight\tDue date
Problem sets\t20%\tWeekly
Midterm\t30%\tOctober 21
Final exam\t50%\tTBA
Total\t100%

${prose(100000)}`;
  const start = performance.now();
  assertReads(text, {
    code: '',
    rows: [
      row('Problem sets', 'Weekly', 20),
      row('Midterm', 'Oct 21', 30),
      row('Final exam', 'TBD', 50),
    ],
  });
  const taken = performance.now() - start;
  assert.ok(taken < 2000, `took ${Math.round(taken)} ms`);
});
