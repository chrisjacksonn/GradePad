// Reads a course outline and picks out what is graded: each piece of work, its
// weight and its due date. It follows plain rules and runs in the browser, so
// nothing is sent anywhere.
//
// Outlines come in many shapes, and pasting loses some of the shape they had: a
// table can arrive with a tab between its cells, with a space, or with every
// cell on a line of its own. So the text is read in several ways (see
// `readings`), each giving a list of items, and the best stretch of rows in any
// of them wins (see `bestRun`). The strongest sign that a reading is right is
// that its weights add up to 100, because nearly every outline's do.

// ---------------------------------------------------------------- vocabulary

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(?:mon|tues?|wed(?:nes)?|thu(?:r|rs)?|fri|sat(?:ur)?|sun)(?:days?)?';

const NUMBERS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
};
const TENS = {
  five: 5, ten: 10, fifteen: 15, twenty: 20, 'twenty-five': 25, 'twenty five': 25, thirty: 30,
  'thirty-five': 35, 'thirty five': 35, forty: 40, 'forty-five': 45, 'forty five': 45, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const COUNT = `(?:\\d{1,2}|${Object.keys(NUMBERS).join('|')})`;

// What graded work is called. "Final" counts on its own, but not in "final grade".
const HEAD = `(?:${[
  'assign?ments?', 'home-?\\s?works?', 'hw', 'quiz(?:zes)?', 'tests?', 'exams?', 'examinations?', 'mid-?\\s?terms?',
  '(?:mid|end)-?\\s?sem(?:ester)?s?(?!\\s+break)',
  'finals?(?!\\s+(?:(?:course|overall|letter)\\s+)?(?:grades?|marks?|results?|average|scores?|week|date|version|semester|year|day|standing)\\b)',
  'projects?', 'papers?', 'essays?', 'reports?', 'labs?', 'laborator(?:y|ies)', 'presentations?', 'participation',
  'attendance', 'discussions?', 'problem\\s?-?sets?', 'psets?', 'problems', 'tutorials?', 'portfolios?', 'journals?',
  'diar(?:y|ies)', 'reflections?', 'reviews?', 'responses?', 'proposals?', 'critiques?', 'case\\s+stud(?:y|ies)',
  'exercises?', 'workshops?', 'seminars?', 'performances?', 'recitals?', 'practicums?', 'practicals?', 'thes[ie]s',
  'bibliograph(?:y|ies)', 'drafts?', 'posters?', 'debates?', 'interviews?', 'worksheets?', 'activit(?:y|ies)',
  'i?clickers?', 'engagement', 'contributions?', 'professionalism', 'group\\s?work', 'forums?', 'posts?', 'blogs?',
  'videos?', 'podcasts?', 'simulations?', 'memos?', 'viva', 'course-?work', 'dissertations?', 'checkpoints?',
  'milestones?', 'deliverables?', 'notebooks?', 'sketchbooks?', 'submissions?', 'demonstrations?', 'demos?',
  'field\\s?-?work', 'field\\s?-?trips?', 'summar(?:y|ies)', 'readings?', 'preparation', 'compositions?', 'speech(?:es)?',
  'webassign', 'mymathlab', 'peerwise', 'top\\s?hat', 'modules?', 'evaluations?', 'assessments?', 'pitch(?:es)?',
  'storyboards?', 'prototypes?', 'logbooks?', 'write-?ups?', 'take[-\\s]?homes?',
].join('|')})`;
// Words that are likely names in a list, but too common to look for in a sentence.
const LIKELY = '(?:logs?|analys[ei]s|surveys?|outlines?|abstracts?|sketch(?:es)?|annotations?|check-?ins?|tickets?|plans?|maps?|scripts?|films?|studio|practice|drills?|observations?|placements?|briefs?|charters?|profiles?|programs?|models?|lessons?|teaching|skills?|homeworks?|lectures?|class|work|histor(?:y|ies)|design|essay|autobiograph(?:y|ies)|leadership|facilitation|collaboration|test)';
// Words that say which one, in front of it.
const KIND = '(?:final|mid-?term|term|take[-\\s]?home|in-?class|on-?line|open-?book|closed-?book|group|team|individual|research'
  + '|written|oral|lab|laboratory|reading|programming|coding|homework|problem|class|seminar|tutorial|short|long|major|minor'
  + '|design|critical|creative|peer|book|film|literature|annotated|reflective|reflection|case|data|field|practical|theory'
  + '|unit|chapter|module|weekly|bi-?weekly|daily|first|second|third|fourth|fifth|last|comprehensive|cumulative|clinical'
  + '|community|discussion|participation|writing|poster|project|semester|capstone|studio|listening|vocabulary|grammar|pop'
  + '|math|skills|policy|response|position|comparative|analytical|self|formal|informal|portfolio|video|digital|media'
  + '|lecture|pre-?lab|post-?lab|pre-?class|clicker|mini|review|progress|interim|music|art|source|primary|argumentative)';
// "A1", "HW 2", "Q3"
const SHORT = /^(?:HW|PS|[AELPQT])\s?#?\d{1,2}$/;
const WORK = new RegExp(`\\b${HEAD}(?![a-z])`, 'i');
const KNOWN = new RegExp(`\\b(?:${HEAD}|${LIKELY})(?![a-z])`, 'i');
const PHRASE = new RegExp(`\\b(?:${KIND}\\s+){0,4}${HEAD}(?![a-z])(?:\\s+${HEAD}(?![a-z]))*(?:\\s*#?\\s*(?:\\d{1,2}|I{1,3}|IV|VI{0,3})\\b(?!\\s*(?:%|/|:\\d|x\\b|\\u00d7|-\\s?\\w|pages?|words?|hours?|minutes?|weeks?|points?|pts|marks?)))?`, 'gi');

// A heading that says the grading is about to be listed.
const GRADING = /\b(?:grading|graded?|evaluat\w*|assessments?|marking|marks?|weight\w*|breakdown|requirements?|components?|distribution|percent\w*|course\s?work)\b/i;
// The words that stand over a table's columns.
const COLUMN_WORDS = new Set(('component components activity activities item items assessment assessments evaluation evaluations requirement '
  + 'requirements assignment assignments task tasks type types description descriptions name weight weights weighting weightage % percent '
  + 'percentage value worth mark marks point points pts due date dates deadline deadlines week weeks when outcome outcomes detail details '
  + 'element elements method methods format length location grade grades category no # total scheme coverage topic topics tool tools course '
  + 'graded final approximate tentative learning submission marking of the and or in to for by on overall max maximum possible number '
  + 'quantity qty each per comment comments note notes delivery mode time duration contribution allocation portion posted title basis').split(' '));
const isColumn = (cell) => {
  const words = cell.toLowerCase().match(/[a-z]+|[%#]/g) || [];
  return words.length > 0 && words.length <= 9 && !/\d/.test(cell) && words.every((word) => COLUMN_WORDS.has(word));
};
const TOTAL = /^\W*(?:(?:grand|sub-?|course|overall|final|semester)\s*)?totals?\b(?!\s+(?:quiz|assign|exam|of\s+\d))|^\W*sum\b|^\W*(?:final|course|overall)\s+(?:course\s+)?(?:grade|mark)\W*$/i;
const EXTRA = /\b(?:[Bb]onus|BONUS|[Ee]xtra[\s-][Cc]redit|EXTRA CREDIT|EC)\b/;
// What stands in a date's place when there is no date.
const NO_DATE = /^\W*(?:tb[acd]\b|to be (?:announced|determined|confirmed|scheduled|arranged)|n\/?a\b|see\b|refer to|(?:table|as (?:listed|shown|noted)) (?:below|above)|various|varies|-+$|as scheduled|scheduled by|(?:during |in )?(?:the )?(?:final )?exam(?:ination)?s? (?:period|week|schedule)|throughout|random)/i;

// ----------------------------------------------------------------- tidying up

// One spelling for everything that can be written several ways.
function tidy(text) {
  let s = text.normalize('NFKC')
    .replace(/\r\n?|[\u2028\u2029\f\v]/g, '\n')
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2022\u2023\u2043\u2219\u25a0-\u25ff\u2700-\u27bf\uf000-\uf0ff]/g, '\u2022')
    .replace(/(\d)\s*(?:per\s?cent|pct\.?)\b/gi, '$1%');
  const flat = (words) => words.replace(/\s+/g, ' ');
  s = s.replace(/(\d\s*%)[ \t]*[x\u00d7*][ \t]*\(([^()]{2,90})\)/gi, (_, weight, name) => `${weight} ${flat(name)}`)
    .replace(/\(([^()]{2,90})\)[ \t]*[x\u00d7*][ \t]*(\d+(?:\.\d+)?\s*%)/gi, (_, name, weight) => `${flat(name)} ${weight}`);
  const decimal = /(?<![\d.])0?\.(\d{1,3})\s*[x\u00d7*]\s*\(?(?=[a-z])/gi;
  if ((s.match(decimal) || []).length > 1) s = s.replace(decimal, (_, digits) => `${round(100 * Number(`0.${digits}`))}% `);
  const tens = Object.keys(TENS).sort((a, b) => b.length - a.length).join('|');
  s = s.replace(new RegExp(`\\b(${tens})\\s+per\\s?cent\\b`, 'gi'), (_, word) => `${TENS[word.toLowerCase()]}%`);
  // "1/3 of the final grade", "one third of your mark"
  const share = '(?=\\s+of (?:the |your |their )?(?:final |overall |course |total )*(?:grade|mark))';
  s = s.replace(new RegExp(`\\b([1-9])\\s?[/\\u2044]\\s?([2-9]|10|12)${share}`, 'gi'), (_, a, b) => `${round((100 * a) / b)}%`);
  const parts = { half: 50, third: 100 / 3, quarter: 25, fifth: 20 };
  s = s.replace(new RegExp(`\\b(?:(?:one|a)[\\s-](half|third|quarter|fifth)|(half))${share}`, 'gi'), (_, part, half) => `${round(parts[(part ?? half).toLowerCase()])}%`);
  // A column of fractions, when the outline has no percentages at all.
  if (!/%/.test(s)) s = s.replace(/(^|[\t:(=-]|\s{2,})(\s*)([1-9])[/\u2044]([2-9]|1[02])(?=\s*(?:$|[\t)]))/gm, (_, a, b, c, d) => `${a}${b}${round((100 * c) / d)}%`);
  // "Midterm /30", on several lines, is 30 points.
  const outOf = /([a-z):])\s*(?:\/|out of)\s?(\d{1,3})(?=\s*$)/gim;
  if (!/%/.test(s) && (s.match(outOf) || []).length > 1) s = s.replace(outOf, '$1 $2 points');
  return s;
}

// Cuts a line of thousands of characters into pieces, between words if it can.
function shorten(line) {
  const pieces = [];
  let rest = line;
  while (rest.length > 1500) {
    const space = rest.lastIndexOf(' ', 1500);
    const at = space > 1000 ? space : 1500;
    pieces.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  return [...pieces, rest];
}

const round = (n) => Math.round(n * 100) / 100;
const numberOf = (word) => NUMBERS[String(word).toLowerCase()] ?? Number(word);
const near = (a, b, by = 0.5) => Math.abs(a - b) <= by;
const letters = (s) => (s.match(/[a-z]/gi) || []).length;
const wordsIn = (s) => s.split(/\s+/).filter(Boolean).length;

// The cells of a line: what a tab, a wide gap or a bar keeps apart.
const cellsOf = (line) => line.split(/\s*\t\s*|\s{2,}|\s*\|\s*/).map((cell) => cell.trim()).filter(Boolean);

// ---------------------------------------------------------------------- dates

const YEAR = '(?:,?\\s*(?:20\\d\\d)\\b)?';
const DATE = new RegExp(
  `(?:\\b${DAY}\\b\\.?,?\\s*(?:the\\s+)?)?(?:`
  + `\\b(${MONTH})\\b\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?(?![\\d%]|\\s%|:\\d)(?:\\s*(?:-|to)\\s*(?:${MONTH}\\b\\.?\\s*)?\\d{1,2}(?:st|nd|rd|th)?(?![\\d%]|\\s%|:\\d|\\s*[ap]\\.?m\\b))?`
  + `|\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*(?:-|to)\\s*\\d{1,2}(?:st|nd|rd|th)?)?[ -]*(?:of\\s+)?\\b(${MONTH})\\b(?!\\.?\\s*\\d{1,2}\\b(?!:))\\.?`
  + '|\\b20\\d\\d-(\\d{1,2})-(\\d{1,2})\\b'
  + '|(?<![\\d/])(\\d{1,2})/(\\d{1,2})(/(?:20)?\\d\\d)?(?![\\d/%])'
  + `)${YEAR}`, 'gi');
const TIME = /(?:\b(?:at|@|by|before|from)\s+)?\b\d{1,2}(?::\d{2})?\s*(?:-\s*\d{1,2}(?::\d{2})?\s*)?(?:[ap]\.?\s?m\b\.?)|(?:\bat\s+)?\b\d{1,2}:\d{2}(?:\s*-\s*\d{1,2}:\d{2})?|\b(?:at )?(?:midnight|noon)\b/gi;
const PLACE_IN = /\b(?:in\s+)?(?:room|rm\.?|bldg\.?|hall)\s*#?\s*[a-z]?-?\d+\w*/gi;

const FROM_DAY = new RegExp(`^${DAY}\\b\\.?,?\\s*`, 'i');
const SEVERAL_DAYS = /[a-z]\.?\s*\d+(?:st|nd|rd|th)?\s*(?:-|to)\s*(?:[a-z]+\.?\s*)?\d{1,2}(?!\d)|^\W*\d+(?:st|nd|rd|th)?\s*(?:-|to)\s*\d/i;

// The 2 in "Exam 2 December" goes with the exam.
const NUMBERED = new RegExp(`(?<!\\bfinal\\s+)\\b${HEAD}\\s*#?\\s*$`, 'i');

// The dates in a piece of text, each as { text: 'Oct 23', start, end, vague }.
// `dayFirst` is how this outline writes 10/11, and `vague` marks a date that
// stands for several days: "Oct 5-9", "the week of Oct 5".
function datesIn(text, dayFirst = false) {
  const found = [];
  const add = (month, day, start, end) => {
    const vague = SEVERAL_DAYS.test(text.slice(start, end).replace(FROM_DAY, ''))
      || /\bweeks?\s+(?:of|beginning|starting|commencing)\s*(?:the\s+)?$/i.test(text.slice(Math.max(0, start - 30), start));
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) found.push({ text: `${MONTHS[month - 1]} ${Number(day)}`, start, end, month, vague });
  };
  const monthOf = (word) => MONTHS.findIndex((m) => word.toLowerCase().startsWith(m.toLowerCase())) + 1;
  for (const m of text.matchAll(DATE)) {
    const end = m.index + m[0].length;
    if (m[1] === 'may' || m[4] === 'may') continue;
    if (m[1]) add(monthOf(m[1]), Number(m[2]), m.index, end);
    else if (m[4]) {
      if (Number(m[3]) <= 10 && /^\d+\s/.test(m[0]) && NUMBERED.test(text.slice(Math.max(0, m.index - 30), m.index))) continue;
      add(monthOf(m[4]), Number(m[3]), m.index, end);
    }
    else if (m[5]) add(Number(m[5]), Number(m[6]), m.index, end);
    else if (m[7]) {
      // 10/23 is a date and 8/10 is a score, so it has to look like a date from
      // where it stands: a year, a weekday, a word such as "due", a cell of its
      // own, or the end of a phrase.
      const [a, b] = [Number(m[7]), Number(m[8])];
      const before = text.slice(Math.max(0, m.index - 40), m.index).replace(/\b\d{1,2}(?::\d\d)?\s*[ap]\.?m\.?,?\s*$/i, '');
      const after = text.slice(end);
      const alone = /(?:^|\t|\s{2,}|\||[:,(]\s*|\s-\s*)$/.test(before) && /^\s*(?:$|\t|\s{2,}|\||[),;.])/.test(after);
      const looks = m[9] || FROM_DAY.test(m[0]) || alone || /(?:^|[\s(])(?:M|Tu?|W|Th|R|F|MW|TR|TTh|MWF)\.?,?\s*$/.test(before) || /\b(?:due|on|by|date|before)\W*$/i.test(before);
      if (!looks || /\b(?:best|top|of|score|out of)\W*$/i.test(before)) continue;
      if (dayFirst ? b <= 12 : a > 12) add(b, a, m.index, end);
      else add(a, b, m.index, end);
    }
    // "Oct 5 and 12": the second borrows the month.
    const last = found[found.length - 1];
    if (last && last.end === end) {
      let at = end;
      for (let more; (more = /^\s*(?:,|and|&|,\s*and)\s*(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:%|:|\/|[ap]\.?m|points?|marks?|pts|hours?|weeks?|quizz?|assign|x\b)|\d)/i.exec(text.slice(at)));) {
        if (Number(more[1]) <= Number(last.text.split(' ')[1])) break;
        add(last.month, Number(more[1]), at + more[0].length - more[1].length, at + more[0].length);
        at += more[0].length;
      }
    }
  }
  return found;
}

// A calendar can start its lines with bare figures: "9/4 Introduction". On one
// line that could be anything, but five or more that keep going up are dates.
function spellOutDays(lines, dayFirst) {
  const start = new RegExp(`^(\\W*(?:(?:${DAY}|[MTWRF]|Th|Tu)\\b\\.?,?\\s*)?\\(?)(\\d{1,2})/(\\d{1,2})(?![\\d/%])(?=\\W)`, 'i');
  const found = lines.flatMap((line, i) => {
    const m = start.exec(line);
    const [month, day] = m ? (dayFirst ? [m[3], m[2]] : [m[2], m[3]]).map(Number) : [0, 0];
    return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? [{ i, month, day, lead: m[1], length: m[0].length }] : [];
  });
  const rising = found.filter((d, n) => n && d.month * 31 + d.day > found[n - 1].month * 31 + found[n - 1].day).length;
  if (found.length < 5 || rising < found.length * 0.75 || !found.some(({ day }) => day > 12)) return lines;
  const out = [...lines];
  for (const { i, month, day, lead, length } of found) out[i] = `${lead}${MONTHS[month - 1]} ${day}${lines[i].slice(length)}`;
  return out;
}

const without = (text, spans) => [...spans].reverse().reduce((s, { start, end }) => `${s.slice(0, start)} ${s.slice(end)}`, text);

// When a row says how often instead of when.
const RHYTHM = {
  Biweekly: /\b(?:bi-?weekly|fortnightly|alternat(?:e|ing) weeks|every (?:other|second|two) \w+)\b/i,
  Weekly: new RegExp(`\\b(?:weekly|(?:every|each) (?:week|class|lecture|tutorial|lab|${DAY}))\\b`, 'i'),
  Ongoing: /\b(?:on-?going|throughout|continuous(?:ly)?|all (?:term|semester|year)|daily(?!\s+(?:grades?|marks?)\b))\b/i,
};
function rhythmIn(text) {
  for (const [name, pattern] of Object.entries(RHYTHM)) if (pattern.test(text)) return name;
  const weeks = weeksIn(text);
  return weeks.length === 1 ? weeks[0] : null;
}
// "Weeks 2, 3, 8 and 9"
function weeksIn(text) {
  const list = /\bweeks?\s*#?\s*(\d{1,2}(?!\d)(?:\s*(?:,|and|&|,\s*and)\s*\d{1,2}(?!\d|\s*%))*)/i.exec(text)?.[1] ?? '';
  return (list.match(/\d+/g) || []).map((week) => `Week ${Number(week)}`);
}

// -------------------------------------------------------------------- weights

// Percentages that are about something other than what a piece of work is
// worth, told by the words right before and right after them.
const NOT_BEFORE = /\b(?:at least|(?:a )?minimum(?: \w+){0,3}|less than|no less than|below|under|above|over|more than|greater than|exceed(?:s|ing)?|fewer than|lower than|higher than|reduced(?: by)?|reduction of|deduct(?:ed|ion|ions)?(?: of)?|penalt(?:y|ies)(?: of)?|lose|lost|loses|docked|(?:scores?|grades?|marks?|average) of|(?:you|students?|who|they) (?:\w+ )?(?:scores?|get|gets|earns?|receives?|achieves?)|achieved?|obtain(?:ed|s)?|pass(?:ing)? (?:grade|mark|score)(?: of| is)?|got|scored|received|earned|earn|increased?(?: of| by)?|decreased?(?: of| by)?|curved?(?: \w+){0,2}|roughly|about|nearly|almost|another|cost|costs)\s*(?:a |an |of |be |to |approximately |up to )*\(?$/i;
const NOT_AFTER = new RegExp('^\\s*\\)?\\s*(?:'
  + '(?:/|per|a|each|every|for each|for every)\\s*(?:calendar |business |working |school |additional |late |full |24[\\s-])*(?:days?|hours?|late|absences?|missed)\\b'
  + "|(?:of|on)\\s+(?:all |the |your |these |those |any |our |past |scheduled |in-class )*(?:students?|class(?:es)?\\b|lectures?|people|time|material|content|questions|sessions|meetings|respondents|population|available|total (?:class|hours|time)|value|possible|canadians|americans|graduates|work\\b)"
  + `|of\\s+(?:the |your |this |that |each |its |an? )*(?!final (?:course |overall )?(?:grade|mark)|course|overall|total|semester|term)(?:\\w+[\\s-]){0,3}?(?:${HEAD}|component|section|portion|part|category)(?:'s)?(?:\\s+(?:grade|mark|score|value|component|portion))?\\b`
  + '|(?:or|and)\\s+(?:higher|better|above|more|over|below|less|lower|greater|up)\\b'
  + '|(?:off|(?:will be |is |are )?(?:deduct\\w*|penal\\w*|subtract\\w*|taken off|removed)|reduction|discount|similarity|late\\b|chance|sure|certain|loss|less|lower|higher|increase|decrease|pass(?:ing)?\\b|to pass|confident|attendance (?:is|required|policy)|and\\s+(?:you|fail))'
  + ')', 'i');
const PENALTY = /\b(?:late(?!r)|penalt\w*|penali[sz]\w*|deduct\w*|docked|per day|each day|every day|overdue|plagiari\w*|similarity|loses?|unexcused|absen(?:t|ce|ces)|missed|missing)\b/i;
const MUST = /\b(?:must|need(?:s|ed)? to|required to|have to|has to|in order to|order to pass|to pass|to receive|(?<!pass\/)(?<!pass or )fail(?:ed|ure|ing|s)?|eligible|if you|students who|anyone)\b/i;

// The words before a figure that belong to it: back to the last full stop,
// semicolon, bracket, bullet or cell.
function clauseBefore(text, start) {
  const s = text.slice(0, start);
  return s.slice(Math.max(...['. ', '; ', '(', ')', '\n', '\t', '\u2022', '  '].map((mark) => { const at = s.lastIndexOf(mark); return at < 0 ? 0 : at + mark.length; })));
}

const EACH_AFTER = new RegExp(`^\\s*\\)?,?\\s*(?:of (?:the |your )?(?:final |overall |course |total )*(?:grade|mark)\\s*)?(?:each|apiece|a piece|(?:per|for each|for every) (?:\\w+ )?(?:${HEAD}|item|entry|one))\\b`, 'i');
const EACH_BEFORE = new RegExp(`\\beach\\s*(?:,|:|-|=|\\()?\\s*(?:(?:one|of (?:which|them|these|the \\w+))\\s*)?(?:(?:${KIND}\\s+){0,3}${HEAD}\\s*(?:\\([^)]*\\)\\s*)?)?(?:,|:|-|=)?\\s*(?:(?:is|are|being|will be|will|carr\\w+|contribut\\w+|counts?|counting)\\s*)?(?:worth|valued? at|weigh\\w*(?: at)?|counts? (?:for|towards?)|for|at|towards?|=)?\\s*\\(?$|\\bper (?:assignment|quiz|test|lab)\\W*$`, 'i');

// The weights in a piece of text, as { value, start, end, each, times }. `each`
// says the figure is for one of several, and `times` how many when that is
// written into the figure ("10 x 2%"). `unit` is 'percent' or 'points'.
function weightsIn(text, unit = 'percent') {
  const mark = unit === 'percent' ? '\\s*%' : '[\\s-]*(?:points?|pts?|marks?)\\b\\.?';
  const figure = '\\d{1,4}(?:[.,]\\d{1,2})?';
  const pattern = new RegExp(`(?<![\\d.,/])(${figure})(?:(\\s*${unit === 'percent' ? '%?' : ''}\\s*(?:-|to)\\s*)(${figure}))?${mark}`, 'gi');
  const found = [];
  const figures = [...text.matchAll(pattern)];
  // No line that lists what is graded has this many.
  if (figures.length > 24) return [];
  for (const m of figures) {
    let start = m.index;
    const end = m.index + m[0].length;
    let value = Number(m[1].replace(',', '.'));
    if (m[3] !== undefined) {
      const low = value;
      value = Number(m[3].replace(',', '.'));
      // "10-15%" is a range, but "Quiz 1 - 10%" is Quiz 1, worth 10.
      const range = low < value && (/%|to/i.test(m[2]) || !/\s/.test(m[2])) && !new RegExp(`${HEAD}\\s*#?\\s*$`, 'i').test(text.slice(0, start));
      if (range && low >= 45) continue;
      if (!range) start = m.index + m[0].lastIndexOf(m[3]);
    }
    if (value === 0 || (unit === 'percent' && value > 100)) continue;
    const before = clauseBefore(text, start);
    const after = text.slice(end);
    if (NOT_BEFORE.test(before) || NOT_AFTER.test(after) || MUST.test(before)) continue;
    if (PENALTY.test(before) && !/\bworth\b/i.test(before)) continue;

    const item = { value, start, end, each: false, times: null };
    const times = new RegExp(`(?:^|[^\\w.])(${COUNT})\\s*(?:x|\\u00d7|@|\\*|at)\\s*\\(?$`, 'i').exec(text.slice(0, start));
    const more = new RegExp(`^\\s*(?:x|\\u00d7|\\*)\\s*(${COUNT})\\b`, 'i').exec(after);
    if (times) Object.assign(item, { times: numberOf(times[1]), each: true, start: times.index + times[0].search(/[\da-z]/i) });
    else if (more) Object.assign(item, { times: numberOf(more[1]), each: true, end: end + more[0].length });
    const each = EACH_AFTER.exec(after);
    if (each) Object.assign(item, { each: true, end: Math.max(item.end, end + each[0].length) });
    else if (EACH_BEFORE.test(before)) item.each = true;
    found.push(item);
  }
  return found;
}

// A line of the scale that turns a mark into a letter, not a piece of work.
function isScale(line) {
  if (WORK.test(line)) return false;
  const grade = /(?:^|[\s(,:=\t])[A-F][+-]?(?=$|[\s:=),.\t]|\s*-)/.test(line);
  const band = /\d{1,3}(?:\.\d+)?\s*%?\s*(?:-|to|<|>|\u2264|\u2265)\s*\d{0,3}/.test(line) || /[<>\u2264\u2265]\s*=?\s*\d/.test(line);
  const word = /\b(?:excellent|outstanding|exceptional|superior|good|satisfactory|adequate|marginal|unsatisfactory|fail(?:ure)?|poor|pass|distinction|credit|honou?rs|gpa|grade points?)\b/i.test(line);
  return (grade && /\d/.test(line)) || (band && word) || /^\W*\d{1,3}(?:\.\d+)?\s*%?\s*(?:-|to)\s*\d{1,3}(?:\.\d+)?\s*%?\W*[A-F]?[+-]?\W*$/.test(line);
}

// ---------------------------------------------------------------------- names

// Joining words, which a name neither starts nor ends with.
const LINKS = 'worth|weight(?:ed|ing)?(?: at)?|valued?(?: at)?|counts?(?: for| as| towards?)?|counting(?: for)?|contribut\\w+|makes? up|compris\\w+|accounts?(?: for)?|constitut\\w+|represent\\w*|equals?|carr(?:y|ies)|comes?|is|are|will be|be|which|that|each|total(?:s|ling|ing)?|together|combined|earned|given|awarded|allocated|assigned|done|through|due(?: dates?)?|on|by|at|for|of|the|and|or|plus|a|an|in|to|with|from|approximately|as|during|up to|this|remaining|other|your|our|their|there|also|then|its|respectively|grades?|marks?|final grade|(?:final|overall|course|total) (?:grade|mark)|course|percent(?:age)?';
const LEAD = new RegExp(`^(?:(?:${LINKS})(?![-\\w])|[\\s,;:.=&+\\u2022*/|-])+`, 'i');
const TAIL = new RegExp(`(?:(?:^|[\\s,;:])(?:${LINKS})(?!\\w)|[\\s,;:.=&+*\\u2022/|~-])+$`, 'i');
// Everything up to here only introduces what comes next.
const INTRO = /^.*\b(?:based (?:up)?on|made up of|consists? of|compris(?:ed|ing) of|composed of|determined (?:by|from|using)|calculated (?:from|using|based on|as follows)|comes? from|derived from|as follows|the following(?: \w+){0,2}|breakdown(?: is)?|divided (?:into|as follows)|includ(?:es|ing))\b\s*:?/i;
const SENTENCE = /\b(?:will|is|are|was|were|be|must|can|may|should|have|has|had|consists?|includes?|covers?|held|run|takes?|based|expected|submit|complete|there|students?|you|we|they|which|that|this|if|when|please)\b/i;

// A name that is all joining words: "Daily grades 20%, major grades 80%".
const GRADES = /^\W*((?:daily|weekly|class|class\s?work|minor|major|other|regular)\s+(?:grades?|marks?))\W*$/i;

// The name of a piece of work, from the words around its weight: without its
// remarks in brackets, dates, counts and joining words. Empty when nothing
// that could be a name is left.
function nameFrom(raw, dayFirst) {
  const grades = GRADES.exec(raw)?.[1];
  if (grades) return grades.charAt(0).toUpperCase() + grades.slice(1);
  let s = ` ${raw} `;
  for (let i = 0; i < 3; i++) s = s.replace(/\([^()]*\)|\[[^[\]]*\]/g, ' ');
  // A bracket that opens and never closes, or the other way round.
  s = s.replace(/[([][^()[\]]*$/, ' ').replace(/^[^()[\]]*[)\]]/, (m) => (letters(m) > 3 && !/^\s*(?:each|total|of)/i.test(m) ? m.slice(0, -1) : ' '));
  s = without(s, datesIn(s, dayFirst)).replace(TIME, ' ').replace(PLACE_IN, ' ').replace(/=?\s*\d+(?:\.\d+)?\s*%/g, ' ');
  s = s.replace(/\b(?:for|worth|out of|max(?:imum)?(?: of)?)?\s*\d+(?:\.\d+)?\s*(?:total\s+)?(?:points?|pts\.?|marks?)\b(?:\s*(?:each|apiece|total|possible|in total))?/gi, ' ')
    .replace(/(?:\b(?:approx\w*|about|max(?:imum)?)\.?\s*)?\b\d[\d,]*(?:\s*-\s*\d[\d,]*)?[\s-]*(?:words|pages|pp|minutes|mins|hours|hrs)\b(?:\s*(?:long|each|max(?:imum)?))?|\b\d+[\s-]*(?:page|hour|hr|minute|min|word)\s*$/gi, ' ');
  s = s.replace(/\.{2,}|_{2,}|\s-{2,}\s/g, ' ').replace(/\s+/g, ' ').trim();
  // Bullets and numbering in front.
  s = s.replace(/^[\s\u2022*>:;,.=|~#+-]+/, '').replace(/^(?:(?:\(?(?:[a-zA-Z]|[ivxIVX]{1,4}|\d{1,2})[.)]|\d+\.\d+\.?|o)\s+)+(?=\S)/, '')
    .replace(/^(?:scheme|option|method|plan)\s+\w{1,3}\s*[:.-]\s*/i, '');
  s = s.replace(INTRO, (m) => (letters(s.slice(m.length)) > 2 ? ' ' : m));
  // "Evaluation: Assignments"
  const colon = s.lastIndexOf(':', s.length - 2);
  if (colon > 0 && letters(s.slice(colon)) > 1 && (!WORK.test(s.slice(0, colon)) || /^\W*(?:evaluations?|assessments?|grad\w+)\W*$/i.test(s.slice(0, colon))) && GRADING.test(s.slice(0, colon))) s = s.slice(colon + 1);
  s = s.replace(/\b(?:is|are|will be|which is|each)?\s*(?:worth|weighted(?: at)?|counts? (?:for|towards?)|accounts? for|makes? up|contributes?)\b.*$/i, (m, at) => (at > 2 ? ' ' : m));
  s = s.replace(LEAD, '').replace(TAIL, '');
  // What follows the name and says when, where or how.
  s = s.replace(/[\s,;-]+(?:due|held|covering|during|scheduled|submitted|written (?:in|on)|to be|which|weekly|bi-?weekly|every (?:week|other|class|lecture|tutorial|\w+day)|on-?going|throughout|tb[acd]|in[- ]class|in[- ]person|(?:in |during )?(?:the )?(?:regular |scheduled |final )*exam(?:ination)? period)\b.*$/i, (m, at, all) => (at > 2 && (KNOWN.test(all.slice(0, at)) || !WORK.test(m)) ? '' : m)).replace(TAIL, '');
  // "4 assignments", "Two midterms", "best 8 of 10 quizzes"
  s = s.replace(/\s+#?\d{1,2}\s*-\s*#?\d{1,2}[a-z]?$/i, '')
    .replace(new RegExp(`[\\s,:;-]+(?:the\\s+)?(?:(?:best|top|highest|lowest)\\s+${COUNT}\\b|dropp?(?:ing|ed)?\\s).*$`, 'i'), (m, at) => (at > 2 ? '' : m))
    .replace(new RegExp(`:\\s*${COUNT}\\s+(?:\\w+\\s+){0,2}${HEAD}(?![a-z]).*$`, 'i'), (m, at) => (at > 2 ? '' : m));
  s = s.replace(new RegExp(`^(?:best|top|highest|lowest)\\s+${COUNT}\\s+(?:(?:out )?of\\s+\\S+\\s+)?`, 'i'), '').replace(new RegExp(`^${COUNT}\\s+(?:\\(\\d+\\)\\s+)?(?=(?:[\\w-]+\\s+){0,3}${HEAD}\\b)`, 'i'), '').replace(LEAD, '');
  // Past the first pause it is a description, not a name.
  if (s.length > 48 || wordsIn(s) > 6) {
    const pause = s.search(/\s*[:;,.]\s|\s-\s/);
    if (pause > 2 && (KNOWN.test(s.slice(0, pause)) || !WORK.test(s))) s = s.slice(0, pause).replace(TAIL, '');
  }
  if (SHORT.test(s)) return s;
  if (letters(s) < 2 || rhythmIn(s) === s || NO_DATE.test(s) || new RegExp(`^${DAY}$`, 'i').test(s)) return '';
  if (/^(?:weekly|bi-?weekly|on-?going|daily|every\b.*|individual|group|team|max(?:imum)?|min(?:imum)?|possible|up to|overall|bonus|extra)$/i.test(s)) return '';
  if (s === s.toUpperCase() && s.length > 5) s = s.toLowerCase().replace(/(?:^|[\s/-])[a-z]/g, (c) => c.toUpperCase()).replace(/\b(?:Ii|Iii|Iv)\b/g, (c) => c.toUpperCase());
  return /^[a-z][A-Z]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

// The name in a stretch of words beside a weight. A short stretch is taken as
// it is; in running text it is the piece of work that the sentence is about.
// `after` says the words follow the weight.
function nameBeside(words, dayFirst, after) {
  const plain = nameFrom(words, dayFirst);
  const short = plain && plain.length <= 64 && wordsIn(plain) <= 9 && !SENTENCE.test(plain);
  const at = plain ? Math.max(0, words.toLowerCase().indexOf(plain.split(' ')[0].toLowerCase())) : 0;
  if (short && (WORK.test(plain) || !WORK.test(words.replace(/\([^()]*\)/g, ' ')))) return { name: plain, at };
  const found = [...words.matchAll(PHRASE)].filter((m) => !/^(?:evaluations?|assessments?|submissions?|coursework)$/i.test(m[0]));
  if (found.length) {
    // "The midterm, on material from the assignments, is worth 25%" is about
    // the midterm. "We drop one quiz, and the final exam (40%)" is about the
    // last one, because nothing stands between it and its weight.
    const last = found[found.length - 1];
    const gap = words.slice(last.index + last[0].length);
    const touching = !after && gap.trim().length <= 24 && !SENTENCE.test(gap) && !/,/.test(words.slice(found[0].index + found[0][0].length, last.index).replace(/,\s*and\b/i, ''));
    const m = touching ? last : found[0];
    const name = nameFrom(m[0], dayFirst);
    if (name) return { name, at: m.index };
  }
  return short ? { name: plain, at } : null;
}

function singular(word) {
  if (/quizzes$/i.test(word)) return word.slice(0, -3);
  if (/theses$/i.test(word)) return `${word.slice(0, -2)}is`;
  if (/ies$/i.test(word)) return `${word.slice(0, -3)}y`;
  if (/(?:ss|sh|ch|x)es$/i.test(word)) return word.slice(0, -2);
  return /(?:[^siu]|[aeo]i)s$/i.test(word) ? word.slice(0, -1) : word;
}
const isPlural = (word) => singular(word) !== word;
const lastWord = (name) => name.replace(/\s*#?\s*\d+(?:\s*(?:-|to|through|,|and|&)\s*(?:and\s+)?#?\s*\d+)*$/i, '').split(/\s+/).pop();

// How many there are of something, from the words by its name, and the number
// the first one carries: { count, from }.
function countIn(text) {
  const s = text.replace(/\b(?:best|top|highest|lowest|worst)\s+\S+(?:\s+(?:out\s+)?of\s+\S+)?/gi, ' ');
  // "Assignments 1-4"
  let m = new RegExp(`\\b${HEAD}\\s*#?\\s*(\\d{1,2})\\s*(?:-|to|through)\\s*#?\\s*(\\d{1,2})\\b(?!\\s*(?:%|:\\d|/|pages?|words?|hours?|minutes?|points?|marks?))`, 'i').exec(s);
  if (m && Number(m[2]) > Number(m[1])) return { count: m[2] - m[1] + 1, from: Number(m[1]) };
  // "Tests 1, 2 and 3", "Exam 1, Exam 2 and Exam 3"
  m = new RegExp(`\\b${HEAD}\\s*#?\\s*(\\d{1,2}(?:\\s*(?:,|and|&|,\\s*and|/|\\+)\\s*(?:${HEAD}\\s*)?#?\\s*\\d{1,2})+)\\b(?!\\s*(?:%|:\\d))`, 'i').exec(s);
  if (m) {
    const list = m[1].match(/\d+/g).map(Number);
    if (list.every((n, i) => !i || n === list[i - 1] + 1)) return { count: list.length, from: list[0] };
  }
  // "Two in-class midterms", "four (4) assignments"
  m = new RegExp(`\\b(${COUNT})\\s+(?:\\(\\d{1,2}\\)\\s+)?(?:(?!of\\b|and\\b|or\\b|to\\b)[\\w-]*[a-z][\\w-]*,?\\s+){0,4}?(${HEAD})(?![a-z])(?!\\s+${HEAD})`, 'i').exec(s);
  if (m && numberOf(m[1]) > 1 && isPlural(m[2])) return { count: numberOf(m[1]), from: 1 };
  // "Quizzes (10)", "Labs: 8"
  m = new RegExp(`\\b(${HEAD})\\s*(?:\\(\\s*(?:x\\s*)?(${COUNT})(?:\\s*(?:x|in total|total|of them|${HEAD}))?\\s*[),;]|x\\s*(${COUNT})\\b)`, 'i').exec(s);
  if (m && isPlural(m[1]) && numberOf(m[2] ?? m[3]) > 1) return { count: numberOf(m[2] ?? m[3]), from: 1 };
  return { count: 1, from: 1 };
}

// How many there are when only another part of the outline says so: "two short
// essays, due February 20 and April 10".
function countElsewhere(name, text) {
  const words = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').join('[^a-z0-9]+').replace(/exams$/, 'exam(?:ination)?s');
  const found = new Set([...text.matchAll(new RegExp(`\\b(${COUNT})\\s+(?:[a-z-]+\\s+)?${words}\\b`, 'gi'))].map((m) => numberOf(m[1])).filter((n) => n > 1));
  return found.size === 1 ? [...found][0] : null;
}

// ------------------------------------------------------- one line or sentence

// What a whole outline adds up to: "Total 100%", "Weights: 750 points in total".
function isTotal(text, weight) {
  if (weight.value < 100 || weight.each) return false;
  if (TOTAL.test(text)) return true;
  if (!/\btotal\b/i.test(text)) return false;
  const name = nameFrom(`${text.slice(0, weight.start)} ${text.slice(weight.end)}`);
  return !KNOWN.test(name) || /\b(?:weights?|weighting|grading|grades?|breakdown|points|marks|evaluation|assessment|course|semester|term)\b/i.test(name);
}
const total = (weight, line) => ({ name: 'Total', value: weight.value, each: false, count: 1, line, dates: [], soft: null, total: true });

// An item: a name, a weight, and what the words around them say about both.
function item({ name, weight, words, dates, soft, line, weeks = [], prose = false, points = false }) {
  const counted = weight.times ? { count: weight.times, from: 1 } : countIn(words);
  let { count } = counted;
  if (weight.each && count === 1 && dates.length > 1) count = dates.length;
  // "6 quizzes, 5 points each: 15%" says how the 15 is shared out.
  const shared = !weight.each && count > 1 && /\d\s*(?:points?|pts|marks?)\s*(?:each|apiece)\b/i.test(words);
  return {
    name, line, dates, soft, weeks, count, prose, points,
    value: shared ? weight.value / count : weight.value,
    each: weight.each || shared,
    first: counted.from,
    // "4 assignments (5%)" does not say whether that is for one or for all.
    unsure: !weight.each && !shared && count > 1,
    known: KNOWN.test(name) || SHORT.test(name),
    total: false,
    extra: EXTRA.test(words.replace(/\([^()]*\d[^()]*\)/g, ' ')),
  };
}

// Figures that explain one another are one weight: "20% (10 x 2%)", "3 x 10% =
// 30%", "8% each (40% total)", "10% (5% first half + 5% second half)".
function joinFigures(weights, text) {
  const list = [...weights];
  const sumOf = (some) => some.reduce((total, w) => total + w.value, 0);
  // What a bracket right after a weight breaks it down into.
  for (let i = 0; i < list.length - 2; i++) {
    const open = /^\s*[-:]?\s*\(/.exec(text.slice(list[i].end));
    const close = open ? text.indexOf(')', list[i].end) : -1;
    const inside = list.slice(i + 1).filter((w) => w.start < close);
    if (inside.length < 2 || !near(sumOf(inside), list[i].value, 0.05)) continue;
    // "Exams 55% (midterm 20%, final 35%)" is two exams. Otherwise the parts
    // only explain the whole.
    const exams = /\b(?:exams?|examinations?|tests?|mid-?\s?terms?|evaluations?|assessments?|course-?work)\W*$/i.test(text.slice(0, list[i].start))
      && inside.every((w, n) => WORK.test(text.slice(n ? inside[n - 1].end : list[i].end, w.start)));
    if (exams) list.splice(i, 2, { ...inside[0], from: list[i].end + open[0].length });
    else list.splice(i + 1, inside.length);
  }
  // A sum at the end of its parts: "35% + 5% for a proposal = 40%".
  const last = list[list.length - 1];
  if (list.length > 2 && /=\s*$/.test(text.slice(0, last.start)) && near(sumOf(list.slice(0, -1)), last.value, 0.05)) list.pop();

  for (let i = list.length - 1; i > 0; i--) {
    const [a, b] = [list[i - 1], list[i]];
    const between = text.slice(a.end, b.start);
    if (letters(between.replace(/\b(?:each|best|of|top|worth|at|total|for|or|is|that|the|a|x|times|final|grade|mark|your|to|max(?:imum)?)\b/gi, '')) > 14) continue;
    if (/,\s*(?:and\s)?/.test(between.replace(/\([^)]*$/, ''))) continue;
    const joins = /[(=;]|\btotal\b|\bat\b|\bbest\b|\bmax(?:imum)?\b/i.test(between + text.slice(b.end, b.end + 8));
    const times = (one, whole) => { const n = whole / one; return near(n, Math.round(n), 0.01) && n > 1.5 && n <= 40 ? Math.round(n) : 0; };
    const some = /\b(?:best|top|highest|drop\w*|lowest|max(?:imum)?|up to)\b/i.test(text);
    if (b.times && near(b.value * b.times, a.value, 0.05)) list.splice(i - 1, 2, { ...b, start: a.start });
    else if (a.times && near(a.value * a.times, b.value, 0.05)) list.splice(i - 1, 2, { ...a, end: b.end });
    else if (joins && a.each && !a.times && times(a.value, b.value)) list.splice(i - 1, 2, some ? { ...b, start: a.start } : { ...a, end: b.end, times: times(a.value, b.value) });
    else if (joins && b.each && !b.times && b.value < a.value) list.splice(i - 1, 2, !some && times(b.value, a.value) ? { ...b, start: a.start, times: times(b.value, a.value) } : { ...a, end: b.end });
  }
  return list;
}

// The things one weight is said of: usually one, but "the papers and the final
// exam each count for 20%" names two.
function subjects(words, weight, dayFirst, after) {
  if (weight.each) {
    const found = [...words.matchAll(PHRASE)];
    const listed = found.length > 1 && found.every((m, i) => !i || /^\s*(?:,|and|&|,\s*and)\s*(?:(?:the|an?|your|one|two|three|four|five|six|\d+)\s+)*$/i.test(words.slice(found[i - 1].index + found[i - 1][0].length, m.index)));
    if (listed) return found.map((m, i) => ({ name: nameFrom(m[0], dayFirst), at: m.index, words: words.slice(i ? found[i - 1].index + found[i - 1][0].length : 0, m.index + m[0].length) })).filter(({ name }) => name);
  }
  const one = nameBeside(words, dayFirst, after);
  return one ? [{ ...one, words }] : [];
}

const SAID_BEFORE = /(?:\bworth|\bis|\bare|\bat|\btowards?|\bfor|[:=(-]|\.{2,})\s*$/i;
const SAID_AFTER = /^\s*(?:(?:of|towards?)\s+(?:the |your )?(?:\w+ ){0,2}(?:grade|mark)s?\s*)?(?:(?:will |is |are |be |being |comes? |earned |given |awarded |allocated |based )*(?:for|from|through)|(?:will be |is |are )?based on)\b/i;

// Reads the items in a run of text: a sentence, or a line of a list.
function readText(text, line, unit, dayFirst) {
  const weights = joinFigures(weightsIn(text, unit), text);
  const sum = unit === 'points' && !weights.length ? /^\W*(?:(?:grand|course|overall)\s+)?total\b\D{0,30}?(\d{2,4})\W*$/i.exec(text) : null;
  if (sum) return [total({ value: Number(sum[1]) }, line)];
  if (!weights.length) return [];
  if (weights.length < 3 && isScale(text)) return [];
  const between = weights.map((weight, i) => text.slice(weight.from ?? (i ? weights[i - 1].end : 0), weight.start));
  const rest = text.slice(weights[weights.length - 1].end);
  if ((weights.length === 1 && isTotal(text, weights[0])) || (TOTAL.test(text) && weights.every((w) => w.value >= 100))) return [total(weights[0], line)];

  // Does the name stand before its weight or after it? Before, unless there is
  // nothing there but an introduction and there is a name on the other side, or
  // the words say so: "20% for the midterm".
  const lead = nameBeside(between[0], dayFirst, false);
  const next = nameBeside(between[1] ?? rest, dayFirst, true);
  const names = (words) => WORK.test(words.replace(/\b(?:evaluations?|assessments?)\b/gi, ''));
  const introduces = /:\s*$/.test(between[0]) && !names(between[0]);
  const behind = weights.filter((w) => SAID_AFTER.test(text.slice(w.end))).length;
  const ahead = weights.filter((w) => !SAID_AFTER.test(text.slice(w.end)) && SAID_BEFORE.test(text.slice(0, w.start))).length;
  const weightFirst = Boolean(next) && (!lead || behind > ahead || (WORK.test(next.name) && !names(lead.name) && (introduces || SENTENCE.test(between[0]))));

  const items = weights.flatMap((weight, i) => {
    const offset = weightFirst ? weight.end : weight.from ?? (i ? weights[i - 1].end : 0);
    let named = subjects(weightFirst ? (between[i + 1] ?? rest) : between[i], weight, dayFirst, weightFirst);
    // "35% + 5% for a proposal": the odd one out has its name behind it.
    if (!named.length && !weightFirst && i === weights.length - 1 && (/^\s*(?:for|on|:|-)/.test(rest) || SAID_AFTER.test(rest))) named = subjects(rest, weight, dayFirst, true).map((it) => ({ ...it, at: it.at + weight.end - offset }));
    return named.map(({ name, at, words }) => ({ weight, words, from: offset + at, name }));
  });
  if (!items.length) return weights.length === 1 && weights[0].value === 100 && letters(text) < 12 ? [total(weights[0], line)] : [];

  const dates = datesIn(text, dayFirst);
  return items.map(({ weight, words, from, name }, i) => {
    // Its dates are the ones between its own name and the next one's.
    const start = weightFirst ? weight.start : (i ? from : 0);
    const following = items[i + 1];
    const end = following ? (weightFirst ? following.weight.start : following.from) : text.length;
    const span = text.slice(start, Math.max(end, weight.end));
    const after = weights.find((other) => other.start >= weight.end)?.start ?? text.length;
    return item({
      name, weight, line, soft: rhythmIn(span), weeks: weeksIn(span), prose: text.length > 120,
      words: weightFirst ? span : `${words} ${text.slice(weight.end, Math.min(end, after))}`,
      dates: dates.filter((d) => d.start >= start && d.start < end),
    });
  });
}

// What a table cell holds: 'weight', 'date', 'text' or 'other'.
function cellKind(cell, unit, dayFirst) {
  if (GRADES.test(cell)) return 'text';
  if (unit === 'bare' && /^\(?\+?\d{1,4}(?:\.\d+)?\)?\s*(?:points?|pts\.?|marks?)?\*?$/i.test(cell)) return 'weight';
  const weights = weightsIn(cell, unit === 'bare' ? 'percent' : unit);
  if (weights.length && letters(without(cell, weights).replace(/\b(?:each|total|of|the|final|course|overall|grade|mark|x|at|per|up|to|best|top|worth|or|for|your|in|all)\b/gi, '')) < 4) return 'weight';
  if (NO_DATE.test(cell)) return 'date';
  const dates = datesIn(cell, dayFirst);
  const left = without(cell, dates).replace(TIME, '').replace(PLACE_IN, '')
    .replace(/\b(?:due|on|by|at|in|class|before|date|the|end|of|and|start|beginning|to|see|online|lecture|tutorial|lab|week)\b/gi, '').replace(new RegExp(`\\b${DAY}\\b`, 'gi'), '');
  if (dates.length && letters(left) < 5 && !WORK.test(left)) return 'date';
  if (rhythmIn(cell) && !WORK.test(cell) && !/\b(?:work|logs?|practice|studio|check-?ins?)\b/i.test(cell) && wordsIn(cell) <= 6) return 'date';
  return letters(cell) >= 2 || SHORT.test(cell) ? 'text' : 'other';
}

// Cells that say what sort of thing a row is, not which thing.
const SORT = /^(?:individual|group|team|pairs?|formative|summative|yes|no|required|optional|mandatory|in[- ]?class|on-?line|in[- ]person|written|oral|n\/?a|part \w+|(?:c?lo|plo)s?\b.*|[A-Z]{0,3}[\d.,\s&-]+)$/i;

// Reads one line of a table. `column` says which figure to take when a line has
// several, as when a table sets two marking schemes side by side. Null when it
// is not a line with a weight in a cell of its own.
function readCells(cells, line, unit, column, dayFirst) {
  const kinds = cells.map((cell) => cellKind(cell, unit, dayFirst));
  const at = kinds.flatMap((kind, i) => (kind === 'weight' ? [i] : []));
  if (!at.length) return null;
  const figures = at.map((i) => (unit === 'bare' && !/%/.test(cells[i])
    ? { value: Number(cells[i].replace(/[^\d.]/g, '')), each: false, times: null }
    : joinFigures(weightsIn(cells[i], unit === 'bare' ? 'percent' : unit), cells[i])[0]));
  if (TOTAL.test(cells[0]) || (kinds.every((kind) => kind === 'weight') && figures[0]?.value === 100)) {
    const whole = figures[Math.min(column, figures.length - 1)];
    return whole ? [total(whole, line)] : [];
  }
  const texts = kinds.flatMap((kind, i) => (kind === 'text' ? [i] : []));
  const labels = texts.filter((i) => !SORT.test(cells[i]));
  const pick = labels.find((i) => cells[i].length <= 90 && nameFrom(cells[i], dayFirst)) ?? labels[0] ?? texts[0];
  if (pick === undefined) return null;
  const label = cells[pick];
  if (isScale(cells.join(' ')) || (PENALTY.test(label) && !WORK.test(label))) return [];
  const name = nameBeside(label, dayFirst, false)?.name;
  // Hours to put in are not marks to be had.
  if (!name || (unit === 'bare' && /^(?:private|independent|self|guided|directed)[-\s]?study\b/i.test(name))) return [];

  let weight = figures[Math.min(column, figures.length - 1)];
  // "Quizzes | 10 | 2% | 20%": ten of them, 2 each, 20 in all.
  if (column === 0) {
    const counts = cells.filter((cell) => /^\d{1,2}$/.test(cell)).map(Number).filter((n) => n > 1);
    for (let i = 0; i + 1 < figures.length; i++) {
      const times = counts.find((n) => near(figures[i].value * n, figures[i + 1].value, 0.05));
      if (times) { weight = { ...figures[i], each: true, times }; break; }
    }
    // The same table, where there is only one.
    if (unit === 'bare' && figures.length > 2 && figures[0].value === 1 && figures[1].value === figures[2].value) weight = figures[1];
  }
  if (!weight || !weight.value) return [];
  // "Forums | 8 @ 5 points | 40%"
  if (!weight.each) {
    for (const cell of cells) {
      const sum = new RegExp(`(?:^|\\W)(${COUNT})\\s*(?:x|\\u00d7|@|\\*)\\s*(\\d{1,3}(?:\\.\\d+)?)`, 'i').exec(cell);
      if (sum && numberOf(sum[1]) > 1 && near(numberOf(sum[1]) * Number(sum[2]), weight.value, 0.05)) { weight = { ...weight, value: Number(sum[2]), each: true, times: numberOf(sum[1]) }; break; }
    }
  }
  const when = cells.filter((_, i) => kinds[i] === 'date').join(' \t ');
  const row = cells.join(' \t ');
  const dates = datesIn(when, dayFirst);
  return [item({
    name, weight, line, words: `${label} ${cells[at[0]]}`, points: at.some((i) => /[a-z]/i.test(cells[i]) && !/%/.test(cells[i])),
    dates: dates.length ? dates : datesIn(row, dayFirst),
    soft: rhythmIn(when) ?? rhythmIn(label) ?? (when ? null : rhythmIn(row)), weeks: weeksIn(row),
  })];
}

// ------------------------------------------------------- ways to read the text

const BULLET = /^\s*(?:\u2022|[*o-]\s|\(?(?:\d{1,2}|[a-z]|[ivx]{1,4})[.)]\s)/i;
const ABBREVIATION = /\b(?:Dr|Mr|Ms|Mrs|Prof|vs|No|Ch|approx|incl|e\.g|i\.e|etc|St|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.$/i;

// A long line taken a sentence at a time.
function sentences(text) {
  if (text.length < 90) return [text];
  const parts = [];
  for (const part of text.split(/(?<=[a-z)\d%][.!?;])\s+(?=["'(]?(?:[A-Z\u2022]|\d{1,3}\s?%))/)) {
    if (parts.length && ABBREVIATION.test(parts[parts.length - 1])) parts[parts.length - 1] += ` ${part}`;
    else parts.push(part);
  }
  return parts;
}

// With lines that were broken by the width of a page joined up again. Those are
// long ones, or with `narrow` any that run as wide as the lines around them.
function byParagraph(lines, narrow = false) {
  const units = [];
  let open = null;
  // How wide the lines around this one are allowed to get.
  const widthAt = (at) => lines.slice(Math.max(0, at - 6), at + 6).reduce((most, line) => Math.max(most, line.trim().length), 0);
  const close = () => {
    if (!open) return;
    let said = null;
    for (const part of sentences(open.text)) {
      // "The midterm is on October 23. It is worth 30%."
      const refers = said && /^\s*(?:it|this|these|they|each|both|the (?:exam|test|paper|project|quiz|midterm|report))\b/i.test(part) && /%/.test(part) && !/%/.test(said.text) && WORK.test(said.text);
      if (refers) said.text += ` ${part}`;
      else units.push(said = { text: part, line: open.line });
    }
    open = null;
  };
  lines.forEach((raw, line) => {
    const text = raw.trim();
    if (!text) return close();
    // The rows of a table are no paragraph.
    if (cellsOf(raw).length > 2) { close(); units.push({ text, line }); return undefined; }
    const carriesOn = open && !BULLET.test(raw) && (
      /^[a-z(%&,]/.test(text) || /(?:[,&(+-]|\b(?:and|or|of|the|worth|is|on|for|a|to|by|with|in))$/i.test(open.text)
      || (!/:$/.test(open.last) && (open.last.length > 58 || (narrow && open.last.length > 40 && !/[.!?;%]$/.test(open.last) && open.last.length + text.split(' ', 1)[0].length >= widthAt(line)))));
    if (carriesOn) open.text += ` ${text.replace(/\t+/g, ' ')}`;
    else { close(); open = { text, line }; }
    open.last = text;
  });
  close();
  return units;
}

// A cell can run over several lines, and then so does its row:
//   Midterm <tab> Wednesday, October 21
//   5:30 PM - 7:00 PM
//   Room 6006 <tab> in person <tab> 25
// Gives the lines back with such rows in one piece, or null if there are none.
function joinRows(lines, unit, dayFirst) {
  const cells = lines.map(cellsOf);
  const weighed = cells.map((row) => row.some((cell) => cellKind(cell, unit, dayFirst) === 'weight'));
  const nameIn = (row) => nameFrom(row[0], dayFirst);
  const out = [...lines];
  let joined = false;
  for (let i = 0; i < lines.length; i++) {
    if (weighed[i] || !cells[i].length || cells[i].length > 8 || cells[i].every(isColumn) || cells[i][0].length > 90) continue;
    const alone = cells[i].length === 1;
    if (!nameIn(cells[i]) || (alone && !WORK.test(cells[i][0]))) continue;
    let width = cells[i].length;
    for (let to = i + 1; to <= Math.min(i + 8, lines.length - 1); to++) {
      if (!cells[to].length) continue;
      width += cells[to].length - 1;
      if (width > 8 || lines[to].length > 160 || (cells[to].length > 1 && WORK.test(nameIn(cells[to])))) break;
      if (!weighed[to]) continue;
      // A line with a name of its own is a row of its own, and what stands
      // above it was a heading.
      if (cells[to].length > 1 ? !(alone && nameIn(cells[to]) && /^[A-Z]/.test(cells[to][0])) : width > 1) {
        out[i] = lines.slice(i, to + 1).filter((line) => line.trim()).join(cells[to].length > 1 ? ' ' : '\t');
        out.fill('', i + 1, to + 1);
        joined = true;
        i = to;
      }
      break;
    }
  }
  return joined ? out : null;
}

// For a table that arrived with every cell on its own line: the lines between
// one weight and the next, put back together as rows.
function byRecord(lines, unit, dayFirst) {
  const parts = lines.map((raw, line) => ({ text: raw.trim(), line })).filter(({ text }) => text);
  const kinds = parts.map(({ text }) => (text.length > 90 ? 'prose' : cellKind(text, unit, dayFirst)));
  const weightAt = kinds.flatMap((kind, i) => (kind === 'weight' ? [i] : []));
  if (weightAt.length < 2) return [];
  // The words over the columns come several in a row. "Assignments" on its own
  // is the name of a row.
  const heading = parts.map(({ text }, i) => isColumn(text) && !TOTAL.test(text) && (!WORK.test(text) || Boolean(parts[i + 1] && isColumn(parts[i + 1].text)) || /\/|\bdate\b/i.test(text)));

  const rows = [];
  // Whether a row ends with its weight, or carries on to a date after it, is
  // the same all the way down.
  const datesAfter = weightAt.filter((i) => kinds[i + 1] === 'date').length;
  const datesBefore = weightAt.filter((i) => kinds[i - 1] === 'date' || kinds[i - 2] === 'date').length;
  let from = Math.max(0, weightAt[0] - 5);
  for (let i = from; i < weightAt[0]; i++) if (heading[i] || kinds[i] === 'prose' || kinds[i] === 'other') from = i + 1;
  for (const at of weightAt) {
    if (at < from) continue;
    let to = at + 1;
    if (datesAfter > datesBefore || (datesAfter === datesBefore && kinds[Math.max(0, weightAt[0] - 2)] !== 'date')) while (kinds[to] === 'date') to++;
    if (at - from > 5) from = at - 4;
    const cells = parts.slice(from, to).filter((_, i) => !heading[from + i] && kinds[from + i] !== 'prose').flatMap(({ text }) => cellsOf(text));
    if (cells.length > 1) rows.push({ cells, line: parts[from].line });
    from = to;
  }
  return rows;
}

// And the same with the weight ahead of the name.
function byRecordAfter(lines, unit, dayFirst) {
  const parts = lines.map((raw, line) => ({ text: raw.trim(), line })).filter(({ text }) => text);
  const at = parts.flatMap(({ text }, i) => (text.length <= 90 && cellKind(text, unit, dayFirst) === 'weight' ? [i] : []));
  if (at.length < 2) return [];
  return at.map((i, n) => ({
    cells: parts.slice(i, Math.min(at[n + 1] ?? i + 3, i + 4)).flatMap(({ text }) => cellsOf(text)), line: parts[i].line,
  })).filter(({ cells }) => cells.length > 1);
}

// "Group design project and", with "presentation 20%" on the next line. Gives
// the lines back with such names in one piece, or null if there are none.
function joinNames(lines, unit) {
  const out = [...lines];
  let joined = false;
  for (let i = 1; i < lines.length; i++) {
    const [above, here] = [lines[i - 1].trim(), lines[i].trim()];
    if (!/^[a-z]/.test(here) || /^(?:of|for|each|per|worth|will|is|are|the|to|o)\b/.test(here) || here.length > 60 || !weightsIn(here, unit).length) continue;
    if (!/^\W*[A-Z]/.test(above) || above.length > 60 || /[.:;%]$|\t/.test(above) || SENTENCE.test(above) || weightsIn(above, unit).length || !KNOWN.test(`${above} ${here}`)) continue;
    out[i - 1] = '';
    out[i] = `${lines[i - 1].trimEnd()} ${here}`;
    joined = true;
  }
  return joined ? out : null;
}

// A table can come out a column at a time: two names, then their two weights.
// Gives the lines back with such cells paired up, or null if there are none.
function pairColumns(lines, unit, dayFirst) {
  const full = lines.flatMap((raw, line) => {
    const text = raw.trim();
    if (!text) return [];
    return [{ text, line, kind: TOTAL.test(text) ? 'total' : cellsOf(raw).length > 1 ? 'row' : text.length > 90 ? 'prose' : cellKind(text, unit, dayFirst) }];
  });
  const out = [...lines];
  let paired = false;
  const run = (from, n, kind) => (from >= 0 && full.slice(from, from + n).every((it) => it.kind === kind) ? full.slice(from, from + n) : null);
  for (let i = 1; i < full.length; i++) {
    if (full[i].kind !== 'weight') continue;
    let n = 1;
    while (full[i + n]?.kind === 'weight') n++;
    const weights = full.slice(i, i + n);
    if (n >= (unit === 'bare' ? 3 : 2)) {
      // The dates can stand on either side of the names.
      const between = run(i - n, n, 'date');
      const names = run(i - (between ? 2 * n : n), n, 'text');
      const dates = between ?? run(i - 2 * n, n, 'date');
      if (names?.every(({ text }) => (!isColumn(text) || WORK.test(text)) && nameFrom(text, dayFirst)) && names.some(({ text }) => KNOWN.test(text))) {
        for (const { line } of [...weights, ...(dates ?? [])]) out[line] = '';
        names.forEach(({ text, line }, k) => { out[line] = [text, dates?.[k].text, weights[k].text].filter(Boolean).join('\t'); });
        paired = true;
      }
    }
    // "Midterm: weeks 1-7 Final: weeks 8-13 20%", with "30%" on the next line.
    const above = full[i - 1];
    const own = above.kind === 'text' || (above.kind === 'prose' && above.text.length < 200) ? weightsIn(above.text, unit) : [];
    if (own.length === 1 && own[0].end >= above.text.length - 2) {
      const names = [...above.text.slice(0, own[0].start).replace(/\([^()]*\)/g, ' ; ').matchAll(PHRASE)].map((m) => m[0]).filter((name) => /^[A-Z]/.test(name));
      if (names.length === n + 1) {
        out[above.line] = `${names[0]}\t${above.text.slice(own[0].start)}`;
        weights.forEach(({ text, line }, k) => { out[line] = `${names[k + 1]}\t${text}`; });
        paired = true;
      }
    }
    i += n - 1;
  }
  return paired ? out : null;
}

const TITLE = new RegExp(`^\\W*(?:(?:\\d{1,2}|[a-z])[.)]\\s+)?((?:[\\w'&/-]+\\s+){0,4}?${HEAD}(?![a-z])(?:\\s*#?\\s*\\d{1,2}\\b)?)\\s*(?:$|[:.(-]|(?=(?:${DAY}|${MONTH})\\b))`, 'i');
// What can stand by a weight without naming anything.
const NAMELESS = /^(?:all|(?:in )?class|assessments?|evaluations?|components?|contributions?|submissions?|length|format|type|grade|mark)$/i;
// "Weight: 15%", at the end of a description.
const LABEL = /(?:^|[.;)\]\t!?]|\s{2,})\s*(?:weight\w*|worth|value|valued at|marks?|percent\w*|(?:final )?grade)(?:\s+(?:of|in|towards?)\s+(?:the\s+|your\s+)?(?:final|course|total|overall)\s+(?:course\s+)?(?:grade|mark))?\s*(?:is|of|:|=|-)?\s*\(?$/i;

// Where each piece of work has a heading, some lines about it and then its
// weight: "Essay 1", "Length: 5 pages", "Due: October 3", "Weight: 15%".
function byTitle(lines, unit, dayFirst) {
  const items = [];
  let title = null;
  let last = null;
  let named = 0;
  lines.forEach((raw, line) => {
    const text = raw.trim();
    if (!text) return;
    const start = TITLE.exec(text);
    const name = start && /^\W*(?:\w[.)]\s+)?[A-Z]/.test(text) && !SENTENCE.test(start[1]) ? nameFrom(start[1], dayFirst) : '';
    if (name) [title, last] = [{ name, line, dates: [], happens: EVENT.test(name) }, null];
    if (title && line - title.line > 25) title = null;
    for (const part of sentences(text)) {
      const dates = datesIn(part, dayFirst);
      const about = dates.length && (DUE.test(part) || /\b(?:date|deadline)\b/i.test(part) || besides(without(part, dates)) < 3);
      if (title && dates.length && (title.happens || line === title.line || about)) title.dates.push(...dates);
      // "Due: October 11", under the weight.
      else if (!title && last && about && line - last.line <= 3 && !last.dates.length) last.dates.push(...dates);
      const weights = joinFigures(weightsIn(part, unit), part);
      const labelled = weights.length === 1 && LABEL.test(part.slice(0, weights[0].start));
      const found = title && labelled ? [] : readText(part, line, unit, dayFirst).filter((it) => !NAMELESS.test(it.name));
      if (found.length) { items.push(...found); continue; }
      if (weights.length !== 1 || weights[0].value >= 100 || !title || isScale(part) || TOTAL.test(part)) continue;
      items.push(Object.assign(item({ name: title.name, weight: weights[0], words: title.name, dates: title.dates, soft: null, line: title.line }), { block: true }));
      last = { line, dates: title.dates };
      title = null;
      named += 1;
    }
  });
  return named ? items : [];
}

// Where a narrow column has broken a name up and left it above its weight:
// "Participation in class", "discussion", "N/A 20%".
function byBlock(lines, unit, dayFirst) {
  const items = [];
  let from = 0;
  let named = 0;
  lines.forEach((raw, line) => {
    const weights = joinFigures(weightsIn(raw, unit), raw);
    if (!weights.length) return;
    const cells = cellsOf(raw);
    const row = cells.length > 1 ? readCells(cells, line, unit, 0, dayFirst) : null;
    const own = (row?.length ? row : sentences(raw).flatMap((part) => readText(part, line, unit, dayFirst))).filter((it) => !NAMELESS.test(it.name));
    const above = lines.slice(Math.max(from, line - 8), line).map((text, i) => ({ text: text.trim(), at: Math.max(from, line - 8) + i })).filter(({ text }) => text);
    from = line + 1;
    if (own.length) { items.push(...own); return; }
    if (weights.length !== 1 || weights[0].value >= 100 || isScale(raw) || TOTAL.test(raw)) return;
    // The nearest line that starts a name, with those that go on in small letters.
    let top = above.length;
    let words = '';
    let name = null;
    for (let rest = ''; !name && top > 0;) {
      const { text } = above[top -= 1];
      if (cellKind(text, unit, dayFirst) === 'date') continue;
      words = rest ? `${text} ${rest}` : text;
      rest = /^[a-z(&]/.test(text) ? words : '';
      if (!rest && (KNOWN.test(words) || GRADES.test(words))) name = nameBeside(words, dayFirst, false)?.name;
    }
    if (!name) return;
    const all = [...above.slice(top).map(({ text }) => text), raw.trim()].join(' ');
    const dates = /\btb[acd]\b/i.test(all) ? [] : datesIn(all, dayFirst).filter((d) => !d.vague);
    items.push({ ...item({ name, weight: weights[0], words, dates, soft: rhythmIn(words), line: above[top].at }), block: true });
    named += 1;
  });
  return named ? items : [];
}

// Bare numbers, which only a table's layout or its heading gives a meaning.
function readBare(text, line, column, dayFirst) {
  const cells = cellsOf(text);
  const row = cells.length > 1 ? readCells(cells, line, 'bare', column, dayFirst) : null;
  if (row) return row;
  if (/%/.test(text)) return sentences(text).flatMap((part) => readText(part, line, 'percent', dayFirst));
  const plain = text.trim();
  if (plain.length > 90 || cells.length > 1) return [];
  // "Exams 3 100 300": three of them, 100 each and 300 in all.
  const grid = /^(.*?[a-z)*])\s+(\d{1,2})\s+(\d{1,4}(?:\.\d+)?)\s+(\d{1,4}(?:\.\d+)?)$/i.exec(plain);
  if (grid && near(grid[2] * grid[3], Number(grid[4]), 0.01)) return readCells(Number(grid[2]) === 1 ? [grid[1], grid[4]] : grid.slice(1), line, 'bare', 0, dayFirst) ?? [];
  // "Midterm 30", "Midterm 30 Week 8", "Test 1 Feb 6 20"
  const dates = datesIn(plain, dayFirst);
  for (const m of plain.matchAll(/(?<![\d.,:/$#-])\d{1,3}(?:\.\d{1,2})?(?![\d:/,-]|\.\d|\w)/g)) {
    const [before, after] = [plain.slice(0, m.index).replace(/[\s(:=.-]+$/, ''), plain.slice(m.index + m[0].length).replace(/^[\s)]+/, '')];
    if (dates.some((d) => m.index >= d.start && m.index < d.end) || !(TOTAL.test(before) || KNOWN.test(before))) continue;
    if (after && cellKind(after, 'bare', dayFirst) !== 'date') continue;
    // "Assignment 1" is a name, not an assignment worth 1.
    if (Number(m[0]) < 5 && !isPlural(lastWord(before)) && new RegExp(`(?:${HEAD}|\\bpart)$`, 'i').test(before)) continue;
    if (/\b(?:week|unit|chapter|part|section|page|room|no|number|lecture|module|due)$/i.test(before)) continue;
    return readCells([before, m[0], ...(after ? [after] : [])], line, 'bare', 0, dayFirst) ?? [];
  }
  return [];
}

// Every reading of the text worth scoring, each a list of items in order.
function readings(lines, dayFirst) {
  const all = [];
  const add = (unit, bonus, items) => { if (items.length) all.push({ unit, bonus, items: items.slice(0, 400) }); };
  // These rows take up several lines each, so the lines between them mean little.
  const rowsOf = (rows, unit) => rows.flatMap(({ cells, line }) => readCells(cells, line, unit, 0, dayFirst) ?? []).map((it) => ({ ...it, block: true }));

  for (const unit of ['percent', 'points', 'bare']) {
    const mark = { percent: /%/, points: /\b(?:points?|pts?|marks?)\b/i, bare: /\d/ }[unit];
    if (!lines.some((line) => mark.test(line))) continue;
    const prior = { percent: 10, points: 0, bare: -4 }[unit];
    const whole = unit === 'bare' ? null : joinNames(lines, unit);
    const joined = joinRows(whole ?? lines, unit, dayFirst);
    const paired = pairColumns(joined ?? whole ?? lines, unit, dayFirst);
    for (const [text, extra] of [[lines, 0], [whole, 1], [joined, 1], [paired, 1]].filter(([some]) => some)) {
      const several = text.reduce((most, line) => { const cells = cellsOf(line); return cells.length < 2 || cells.length > 40 ? most : Math.max(most, cells.filter((cell) => cellKind(cell, unit, dayFirst) === 'weight').length); }, 1);
      for (let column = 0; column < Math.min(3, several); column++) {
        const rows = text.map((raw, line) => {
          if (!raw.trim()) return [];
          if (unit === 'bare') return readBare(raw, line, column, dayFirst);
          const cells = cellsOf(raw);
          const row = cells.length > 1 ? readCells(cells, line, unit, column, dayFirst) : null;
          return row ?? sentences(raw).flatMap((part) => readText(part, line, unit, dayFirst));
        });
        add(unit, prior + extra + 3 - column, rows.flat());
        // Two schemes side by side: "Midterm 25% Best midterm 30%". One of them,
        // all the way down.
        for (const side of column ? [] : [0, 1]) {
          if (rows.filter((row) => row.length === 2).length > 2) add(unit, prior + extra + 2 - side, rows.flatMap((row) => (row.length === 2 ? [row[side]] : row)));
        }
      }
    }
    if (unit !== 'bare') add(unit, prior, byTitle(lines, unit, dayFirst));
    if (unit !== 'bare') add(unit, prior - 1, byBlock(lines, unit, dayFirst));
    if (unit !== 'bare') add(unit, prior, byParagraph(lines, true).flatMap(({ text, line }) => readText(text, line, unit, dayFirst)));
    add(unit, prior + (unit === 'bare' ? -2 : 1), rowsOf(byRecord(lines, unit, dayFirst), unit));
    if (unit !== 'bare') add(unit, prior, rowsOf(byRecordAfter(lines, unit, dayFirst), unit));
  }
  return all;
}

// -------------------------------------------------------- choosing the reading

const worth = (it) => (it.each ? it.value * it.count : it.value);
const pointed = (rows) => rows.some((it) => it.points);

// What the weights are out of: 100, unless they are points.
function wholeOf(rows, unit, sum, hit, stated) {
  if (unit === 'percent' || near(sum, 100) || (unit === 'bare' && !hit && !pointed(rows) && sum <= 100)) return 100;
  return hit || (stated && stated.value > sum ? stated.value : sum);
}
const keyOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(?:the|exam|examination|test)\b/g, ' ').replace(/s\b/g, '').replace(/\s+/g, ' ').trim();

// How deep a line sits in a list, by its indent and the mark in front of it.
function depthOf(line) {
  const [, space, mark] = /^(\s*)(\S*)/.exec(line);
  const kind = [/^\(?(?:\d{1,2}|[A-Z]|[IVX]+)[.)]/, /^\(?(?!i[.)]|v[.)])[a-z][.)]|^\u2022/, /^\(?[ivx]{1,4}[.)]|^(?:o|-|\*)$/].findIndex((pattern) => pattern.test(mark)) + 1;
  return { indent: space.replace(/\t/g, '    ').length, kind };
}

// Finds the headings in a list: "Exams 50%", over "Midterm 20%" and "Final 30%".
// Each comes as { end, sure }: where its parts end, and whether the layout says
// so too. It goes from the bottom up, so a part can be a heading itself.
function headingsIn(list, lines, unit) {
  const depth = list.map((it) => depthOf(lines[it.line]));
  const headings = list.map(() => null);
  for (let i = list.length - 2; i >= 0; i--) {
    const it = list[i];
    if (it.each || it.extra) continue;
    for (const nested of [true, false]) {
      let [sum, parts, under] = [0, 0, true];
      for (let j = i + 1; j < list.length && sum < it.value && !headings[i]; j = (nested && headings[j]?.end) || j + 1) {
        if (list[j].extra) continue;
        sum += worth(list[j]);
        parts += list[j].each ? list[j].count : 1;
        under = under && (depth[j].indent - depth[i].indent >= 2 || depth[j].kind > depth[i].kind);
        if (!near(sum, it.value, 0.05)) continue;
        // Points add up to one another by chance far more often than percentages
        // do, so there a heading has to look like one.
        const looks = !/\d$/.test(it.name) && (unit === 'percent' || !it.known || isPlural(lastWord(it.name)));
        const divided = list.slice(i + 1, j + 1).some((part) => /^(?:part|phase|stage|step|component)\b/i.test(part.name));
        if (under || (parts > 1 && looks)) headings[i] = { end: (nested && headings[j]?.end) || j + 1, sure: under || divided };
      }
    }
  }
  return headings;
}

// What it costs to leave an item out of the rows, out of a run that starts at
// `from`. Nothing for a heading whose parts are listed under it, little for
// something said twice, a lot for a piece of work that stands on its own.
function costOfSkipping(list, i, from, headings) {
  const it = list[i];
  if (it.extra || headings[i]) return 0;
  for (let j = i - 1; j >= from; j--) {
    if (list[j].key === it.key && near(list[j].value, it.value, 0.01)) return 1;
    // "Assignment 1" under "Assignments"
    if (isPlural(lastWord(list[j].name)) && singular(lastWord(list[j].name)).toLowerCase() === lastWord(it.name).toLowerCase() && worth(it) < worth(list[j])) return 1;
  }
  return it.known ? 10 : 6;
}

// What stands over a second marking scheme, offered in place of the first.
const SECOND = /^\W*(?:or\b|alternat(?:ive|e)(?:ly)?\b|(?:marking |grading )?(?:scheme|option|method)\s*#?\s*(?:2|b|two|ii)\b)/im;

// The best rows in one reading, scored. An outline often says the same thing
// twice, in a table and again in the details, so the rows wanted are a stretch
// of the items and seldom all of them. From each starting point this keeps the
// cheapest way to reach every sum, and looks for the one that reaches 100.
function bestRun({ unit, bonus, items }, lines) {
  const totals = items.filter((it) => it.total);
  const list = items.filter((it) => !it.total && !(it.value === 100 && unit !== 'points' && !it.known)).map((it, at) => ({ ...it, at, key: keyOf(it.name) }));
  const headings = headingsIn(list, lines, unit);
  let best = null;

  const consider = (rows, cost, hit, last) => {
    const known = rows.filter((it) => it.known).length;
    let score = bonus - cost + 4 * Math.min(known, 10);
    rows.forEach((it, i) => {
      const gaps = [rows[i - 1], rows[i + 1]].filter(Boolean).map((other) => Math.abs(other.line - it.line));
      // A name we do not know is no surprise in the middle of a list.
      if (!it.known) score -= !it.prose && Math.min(...gaps, 99) <= 2 ? 1 : 5;
      if (i) score -= Math.min(it.block ? 2 : 99, Math.max(0, Math.min(it.line - rows[i - 1].line, 30) - 4) * 0.8);
    });
    score -= 4 * rows.filter((it) => it.name.length > 45).length;
    // Rows right above or below these that were left out.
    for (const step of [-1, 1]) {
      let { at } = rows[step < 0 ? 0 : rows.length - 1];
      for (let missed = 0; missed < 3 && list[at + step]; at += step) {
        const [here, beside] = [list[at], list[at + step]];
        if (Math.abs(beside.line - here.line) > 3 || totals.some((t) => t.line > Math.min(here.line, beside.line) && t.line < Math.max(here.line, beside.line))) break;
        if (beside.extra || !beside.known || headings[at + step] || rows.some((it) => keyOf(it.name) === keyOf(beside.name))) continue;
        score -= 4;
        missed += 1;
      }
    }
    // The same name twice, with another weight, is two marking schemes mixed up.
    const names = rows.map((it) => it.key);
    score -= 6 * names.filter((name, i) => names.indexOf(name) !== i).length;
    // A heading, and its parts as well.
    for (const it of rows) if (headings[it.at]?.sure && rows.some((part) => part.at > it.at && part.at < headings[it.at].end)) score -= 12;
    if (unit === 'bare' && known * 2 <= rows.length) score -= 40;
    // 1, 2, 3 are the numbers of a list, not what anything is worth.
    if (unit === 'bare' && rows.filter((it, i) => rows[i + 1]?.value === it.value + 1).length > 1) score -= 60;
    if (rows.length === 1) score -= rows[0].each && rows[0].count > 1 ? 25 : 80;
    if (rows.length === 2) score -= 5;
    const above = lines.slice(Math.max(0, rows[0].line - 7), rows[0].line + 1).join('\n');
    if (GRADING.test(above)) score += 7;
    if (SECOND.test(lines.slice(Math.max(0, rows[0].line - 1), rows[0].line + 1).join('\n'))) score -= 25;
    if (unit === 'bare' && !/%|percent|weight|worth|value|points?|marks?/i.test(above)) score -= 12;
    // A table of teaching hours.
    const over = lines.slice(Math.max(0, rows[0].line - 4), rows[0].line).join('\n');
    if (unit === 'bare' && /(?<!\boffice )\b(?:hours?|hrs)\b/i.test(over) && !/%|percent|weight|marks?|points?/i.test(over)) score -= 60;
    const sum = rows.reduce((total, it) => total + worth(it), 0);
    const stated = totals.find((t) => t.line >= last && t.line - last <= 6);
    if (hit) score += unit === 'percent' || near(hit, 100) ? 60 : 55;
    if (hit && stated && near(stated.value, hit)) score += 8;
    if (!hit && (unit === 'points' || pointed(rows))) score += sum >= 100 && sum % 50 === 0 ? 22 : 0;
    else if (!hit) score -= sum > 100.5 ? 45 + (sum - 100) * 0.2 : (100 - sum) * 0.35;
    if (!best || score > best.score + 0.001) best = { score, rows, sum, bare: unit === 'bare', whole: wholeOf(rows, unit, sum, hit, stated) };
  };

  for (let from = 0; from < list.length; from++) {
    const upTo = Math.min(list.length, from + 45);
    let reached = new Map([[0, { cost: 0, rows: null }]]);
    const plain = [];
    for (let i = from; i < upTo; i++) {
      const it = list[i];
      if (i > from && it.line - list[i - 1].line > 60) break;
      const skip = costOfSkipping(list, i, from, headings);
      const ways = [{ it, value: worth(it), cost: it.extra ? 8 : 0 }];
      if (it.unsure) ways.push({ it: { ...it, each: true }, value: it.value * it.count, cost: 6 });
      // "5% each" and nowhere how many: whatever number makes the sum work.
      if (it.each && it.count === 1 && isPlural(lastWord(it.name))) for (let count = 2; count <= 15; count++) ways.push({ it: { ...it, count }, value: it.value * count, cost: 7 });

      const aims = unit === 'percent' ? [100] : [...new Set([...(unit === 'bare' ? [100] : []), ...totals.filter((t) => t.line >= it.line && t.line - it.line <= 6 && t.value > 20).map((t) => t.value)])];
      const most = Math.max(100, ...totals.map((t) => t.value)) + 0.5;
      const next = new Map();
      const offer = (sum, cost, rows) => {
        const key = Math.round(sum * 100) / 100;
        const was = next.get(key);
        if (cost <= 30 && key <= most && (!was || cost < was.cost)) next.set(key, { cost, rows });
      };
      for (const [sum, { cost, rows }] of reached) {
        for (const way of ways) offer(sum + way.value, cost + way.cost, { it: way.it, before: rows });
        if (i > from) offer(sum, cost + skip, rows);
      }
      reached = next;
      for (const aim of aims) {
        for (const [sum, { cost, rows }] of reached) {
          if (!near(sum, aim) || rows?.it.line !== it.line) continue;
          const chosen = [];
          for (let at = rows; at; at = at.before) chosen.unshift(at.it);
          consider(chosen, cost, aim, it.line);
        }
      }
      if (skip > 1 && !it.extra) plain.push(it);
      if (plain.length) consider([...plain], 0, 0, it.line);
      if (!reached.size && unit !== 'points') break;
    }
  }
  return best;
}

// ----------------------------------------------------------------- the heading

const NOT_CODE = /^(?:fa|sp|su|wi|au|room|rm|bldg|building|hall|phone|ext|tel|fax|fall|winter|spring|summer|autumn|term|year|isbn|page|week|weeks|section|sec|lec|lecture|tut|sem|po|box|suite|unit|crn|covid|jan\w*|feb\w*|mar|march|apr\w*|may|june?|july?|aug\w*|sept?\w*|oct\w*|nov\w*|dec\w*|\w+day|day|chapter|ch|est|edt|pm|am|on|in|at|by|of|the|and|to|from|up|or|csa|iso|gpa|level|version|part|group|top|best|worth|max|min|utc|http|usd|cad|ed|vol|no|pp|credits?|hours?|exam|quiz|test|lab|assignment|midterm|project|total|points?|marks?|over|under|about|policy|act|bill|copyright|since|until|before|after|students?|needles|grade|score|final|essay|report|session|semester|office|spring|sum|all|only|than|least|most|minimum|maximum|approximately)$/i;
const CODE = /(?<![\w/@.-])((?:[A-Z]{2,3}\/)?[A-Z]{2,8}|[A-Z][a-z]{2,11})(\s?[-*]\s?|\s)?(\d{3,4}(?:[A-Z]\d?[A-Z]?|[A-Z]{2})?(?:\/\d{3,4}[A-Z]?)?|\d[A-Z]{1,2}\d{1,2}(?:\/\d[A-Z]{1,2}\d{1,2})?|\d{1,2}[A-Z]?)(?![\w%]|\.\d|:\d\d|\s?%)/g;
const SCHOOL = /\b(?:university|college|institute|faculty|department|school|division|campus|polytechnic|program(?:me)?)\b/i;
const NOT_TITLE = /\b(?:preliminary|tentative|course\s?(?:information|overview|details|description)|required|textbooks?|syllabus|outline|instructors?|professor|prof|office|e-?mail|phone|telephone|room|location|lectures?|class times?|schedule|section|term|semester|fall|winter|spring|summer|autumn|20\d\d|credits?|units?|prerequisites?|hours?|website|contact|ta|teaching|page|table of contents|home|menu|skip|search|copy|scheme|option|grading|evaluation|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|mon|tue|wed|thu|fri)\b/i;
// The buttons that come along when a whole page is copied.
const BUTTON = /^(?:home|dashboard|log ?(?:in|out)|sign ?(?:in|out)|calendar|inbox|history|help|account|modules|announcements|people|files|pages|discussions?|assignments?|quizzes|grades|rubrics|outcomes|settings|events|news|about(?: us)?|contacts?(?: us)?|research|support|services|students|faculty|alumni|directory|maps?|programs?|undergraduate|graduate|media gallery|courses|groups|print|share|close|next|previous|back|top|view|edit|download|profile|notifications?|messages?|library|resources|zoom|chat|canvas|blackboard|moodle|brightspace|table of contents)$/i;

// What is left of a title once the term, the section and the credits are off it.
function titleFrom(line) {
  // "Rocks and Rivers - University of the North"
  const parts = line.split(/\s+[-|]\s+/);
  const kept = parts.filter((part) => !SCHOOL.test(part));
  const text = kept.length ? kept.join(' - ') : line;
  const s = text.replace(/\([^()]*\)|\[[^[\]]*\]/g, ' ').replace(/[([][^()[\]]*$/, ' ')
    .replace(/\b(?:course\s+(?:syllabus|outline|title|name|description)|syllabus|outline)\b\s*:?/gi, ' ')
    .replace(/\b(?:(?:fall|winter|spring|summer|autumn|january|may|september)(?:\/\w+)?(?:\s+(?:term|semester|session|quarter))?,?\s*)?'?20\d\d(?:\s*[-/]\s*(?:20)?\d\d)?\b/gi, ' ')
    .replace(/\b(?:fall|winter|spring|summer|autumn)(?:\s+(?:term|semester|session|quarter)|\s*$)/gi, ' ')
    .replace(/\b(?:section|sec\.?|lec\.?|crn)\s*:?\s*[\w-]+/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:credits?|units?|credit hours?|cr\.?|hours|weeks)\b.*$|\s-\s+\d.*$/i, ' ')
    // A term such as 202409, and the marks of a footnote.
    .replace(/\b20\d{4}\b/g, ' ').replace(/\s*[\u00a9\u00ae*\u2020\u2021]+\s*\d*\s*$/, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^(?:[\s:|,.\u2022/-]|(?:for|of|to)\s)+|[\s:|,.\u2022/-]+$/gi, '');
  if (letters(s) < 3 || s.length > 110 || wordsIn(s) > 16 || SCHOOL.test(s) || /[!]|https?:|\d%|^\d+\.\s/.test(s)) return '';
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(?:^|[\s/(-])[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b(?:And|Of|The|In|To|For|A|An|On|With)\b/g, (word, at) => (at ? word.toLowerCase() : word)).replace(/\b(?:Ii|Iii|Iv)\b/g, (c) => c.toUpperCase());
}

// The title in some words, or nothing if they do not read like one.
function titleIn(words) {
  const found = titleFrom(words);
  const wrong = found.length > 90 || wordsIn(found) > 13
    // A sentence, or a piece of one.
    || !/^["'(]?(?:[A-Z\d]|[a-z][A-Z])/.test(found) || /\w{3}\.\s+[A-Z]/.test(found) || (found.match(/"/g) || []).length === 1
    || /^(?:make|please|include|note|see|important|all|we|our|you|this|these|it)\b/i.test(found)
    // Something else that stands at the top of a page.
    || NOT_TITLE.test(found) || BUTTON.test(found) || isColumn(found) || /::|\d:\d\d|\b\d{1,2}\s*[ap]\.?m\b/i.test(found);
  return wrong ? '' : found;
}

// The title on the line of the code, where it can be almost anything short:
// "MATH 128 - Calculus 2", "Calculus 2 (MATH 128)".
function titleBeside({ text, index, start, end }) {
  const after = text.slice(end)
    // What belongs to the code: its section, and a second code it goes by.
    .replace(/^-[A-Z0-9]{1,4}(?=\s)/, '').replace(/^\s*[A-Z]\d{0,2}\s*(?=:)/, '').replace(/^\s*[A-Z]{2,6}\d{1,3}[A-Z]?\s*-\s+/, '')
    .replace(/^\s*(?:[/&,]|and|or)\s*[A-Z]{2,5}[\s-]?\d{3,4}\w*/i, '')
    .replace(/^\s*[.:,|-]*\d{0,3}(?=\s|$)/, '').replace(/^\s*[.:,|-]+/, '');
  const goesOn = /^\s*(?:is|are|will|has|covers|introduces|and|or|at|in|by|for|with|from|on|students?)\b|\.\s*$/i.test(after) || (index > 12 && SENTENCE.test(after));
  const before = text.slice(0, start).replace(/^\s*(?:course|class|subject)\s*:/i, '');
  const leadsUp = /\b(?:for|of|to|in|on|and|the|with|is)\W*$|^\W*(?:course|class|calendar|welcome)\b/i.test(before);
  return (goesOn ? '' : titleIn(after)) || (leadsUp ? '' : titleIn(before));
}

// The title on a line close to the code. It can be past a line that has only
// the term on it, but not past anything else.
function titleNear(top, index) {
  if (index > 20) return '';
  for (const step of titleFrom(top[index + 1]?.text ?? '') ? [1, -1, 2] : [1, 2, -1, 3, -2]) {
    const text = top[index + step]?.text;
    // "1880 to the Present" is fine, and any other long number is not.
    if (!text || text.search(CODE) >= 0 || /[%;[\]]|\bdue\b|[.:]$|(?<!\d)(?!1\d{3}(?!\d))\d{3}/i.test(text) || datesIn(text).length) continue;
    const title = titleIn(text);
    if (title && !SENTENCE.test(title) && !GRADING.test(title) && !WORK.test(title)) return title;
  }
  return '';
}

// The course code and the title, from the top of the outline.
function readHeading(lines) {
  const top = lines.map((text, at) => ({ text: text.trim(), at })).filter(({ text }) => text).slice(0, 45);
  const seen = new Map();
  top.forEach(({ text }, index) => {
    // The term in front of it, as in "FA24-PSYC101", is not part of it.
    for (const m of text.replace(/\b(?:fa|sp|su|wi|au)(?:20)?\d\d[-_]/gi, (term) => ' '.repeat(term.length)).matchAll(CODE)) {
      if (NOT_CODE.test(m[1])) continue;
      const short = /^\d{1,2}[A-Z]?$/.test(m[3]);
      if (short && (m[1] !== m[1].toUpperCase() || index > 12)) continue;
      const before = text.slice(0, m.index);
      const rank = (/^(?:course|class)?\s*(?:code|number|no\.?)?\s*:?\s*$/i.test(before) ? 3 : 0) + (m[1] === m[1].toUpperCase() ? 3 : -1) - (short ? 3 : 0)
        - (/\b(?:room|rm|hall|building|location|office|prerequisites?|pre-?req|formerly|exclusions?|corequisites?|antirequisites?)\b/i.test(before) ? 6 : 0) - index * 0.15
        // A room, in a list of class times.
        - (letters(before) && /\d:\d\d/.test(before) ? 6 : 0);
      const code = `${m[1]} ${m[3]}`;
      const was = seen.get(code.toLowerCase());
      const place = { text, index, start: m.index, end: m.index + m[0].length };
      if (!was) seen.set(code.toLowerCase(), { code, rank, places: [place] });
      else { was.rank += 0.6; was.places.push(place); }
    }
  });
  const pick = [...seen.values()].filter(({ rank }) => rank > -2).sort((a, b) => b.rank - a.rank)[0];

  const labelled = top.map(({ text }, i) => /^(?:.{0,40}\s)?(?:course|class|subject)\s*(?:title|name)\s*:\s*(.+)$/i.exec(text)?.[1] ?? /^\s*(?:course|class|subject)\s*(?:title|name)\s*[\t-]\s*(.+)$/i.exec(text)?.[1] ?? (/^\s*(?:course|class|subject)\s*(?:title|name)\s*:?$/i.test(text) ? top[i + 1]?.text : null)).find(Boolean);
  let title = labelled ? titleFrom(labelled.replace(CODE, ' ')) : '';
  // Near the top, a title on the line of the code beats a line close to it.
  const places = pick ? pick.places : [];
  for (const place of places.filter(({ index }) => index <= 5)) title ||= titleBeside(place);
  for (const place of places) title ||= titleBeside(place) || titleNear(top, place.index);
  // A title that stops at a joining word goes on below.
  for (let more = 0; more < 2 && /\b(?:and|of|in|the|to|for|with|from|on|a|an)$|[,&]$/i.test(title); more++) {
    const at = top.findIndex(({ text }) => text.endsWith(title.slice(-24)));
    const next = at < 0 ? '' : top[at + 1]?.text ?? '';
    if (!next || next.search(CODE) >= 0 || /[%;]|:$/.test(next) || !titleFrom(`${title} ${next}`)) break;
    title = `${title} ${next}`;
  }
  return { code: pick ? pick.code : '', title };
}

// ------------------------------------------------------------------- the rows

// Words by a piece of work that say a date is not when it is due.
const NOT_DUE = /\b(?:period|posted|released?|assigned|available|opens?|out|issued|starts?|begins?|returned|review|practice|prep\w*|solutions?|no class|conflict|alternate|make-?up|deferred|drop|withdraw\w*|after|until|missed?|optional)\b/i;
// Words between the two that say the same.
const APART = /\b(?:cover\w*|material|up to|through|until|since|from|before|after|if|unless|miss\w*|notify|contact|regist\w*|week)\b/i;
const DUE = /\b(?:due|submi\w+|deadline|hand(?:ed)? in|turn(?:ed)? in|scheduled|held|takes? place)\b/i;
// "A midterm with short-answer and essay questions" names one piece of work.
const ASKED = /\b(?:essay|short[-\s]answer|exam|test|quiz|multiple[-\s]choice)\s+(?:questions?|problems?|format|style|booklets?)\b/gi;
// Work that happens on its date, rather than being due on it.
const EVENT = /\b(?:exams?|examinations?|tests?|quiz|mid-?\s?terms?|presentations?|viva|recital|debate)\b|\bfinal$/i;
const BY_A_DAY = new RegExp(`\\b(?:${DAY}|end of|from|[mtwrf]|th|tu|class|lecture|session|meeting|day|date|week|wk|due|on|by|at|the|in|to|online)\\b\\.?`, 'gi');
const besides = (words) => letters(words.replace(TIME, ' ').replace(BY_A_DAY, ' '));

// The day a line starts with, as the lines of a calendar do: { text, alone }.
// The text is null when the line stands for some days but not for one, and
// `alone` says that there is nothing else on it.
function dayOf(line, dayFirst) {
  const [first, second] = datesIn(line, dayFirst);
  const week = /^\W*(?:week|wk\.?)\s*#?\s*(\d{1,2})\b(?!\s*(?:-|to|&|and|,)\s*\d)/i.exec(line);
  const text = week ? `Week ${Number(week[1])}` : null;
  if (!first || besides(line.slice(0, first.start))) return week || /^\W*weeks?\b/i.test(line) ? { text, alone: false } : null;
  if (first.vague || (second && besides(line.slice(first.end, second.start)) < 3)) return { text, alone: false };
  return { text: first.text, alone: besides(line.slice(first.end)) < 3 };
}

// The stretches of text to look for due dates in. Each comes with the dates in
// it, a date that is all there is on the line under it, and the day of the
// calendar it stands under. `listed` says which lines are the rows themselves.
function placesIn(lines, dayFirst, listed) {
  const full = lines.map((line, at) => ({ text: line.trim(), at })).filter(({ text }) => text);
  const days = full.map(({ text }) => dayOf(text, dayFirst));
  const calendar = days.filter((day) => day?.text).length >= 4;
  const places = [];
  let day = null;
  let since = 0;
  full.forEach(({ text: line, at }, i) => {
    since = days[i] ? 0 : since + 1;
    if (days[i]) day = days[i].text;
    else if (since > 10) day = null;
    const follows = days[i + 1]?.alone && (/^\W*(?:on|by|due|at)\b/i.test(full[i + 1].text) || !days[i - 1]?.alone);
    const parts = sentences(line);
    // "The final covers the whole term. On Friday, May 6, from 2:00 to 3:50."
    const then = parts.map((text) => (/^\W*(?:on|due(?: on)?|at)\s/i.test(text) ? dayOf(text.replace(/^\W*(?:on|due(?: on)?|at)\s/i, ''), dayFirst) : null));
    parts.forEach((text, n) => places.push({
      text, dates: datesIn(text, dayFirst),
      under: then[n + 1]?.alone ? then[n + 1].text : follows && !listed(at) && n === parts.length - 1 && text.length <= 90 ? days[i + 1].text : null,
      day: calendar && !listed(at) ? day : null,
    }));
  });
  for (const { text } of byParagraph(lines)) places.push({ text, dates: datesIn(text, dayFirst), under: null, day: null });
  return places.filter(({ text, dates }) => text.length <= 400 && (dates.length || WORK.test(text)));
}

// The ways an outline may refer to a piece of work, the surest first.
function formsOf(name) {
  const words = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\bmid term\b/g, 'midterm').replace(/\bexamination\b/g, 'exam');
  const number = / (\d+)$/.exec(words)?.[1];
  const base = number ? words.slice(0, -number.length - 1) : words;
  const spelled = (form) => form.split(' ').join('[^a-z0-9]+').replace(/\bexam\b/, 'exam(?:ination)?').replace(/\bmidterm\b/, 'mid[-\\s]?term');
  if (number) {
    const parts = base.split(' ').filter((word) => WORK.test(word));
    const short = [[/\bassignment\b/, 'a'], [/\b(?:assignment|homework)\b/, 'hw'], [/\bproblem set\b/, 'ps']].filter(([word]) => word.test(base)).map(([, form]) => form);
    return [...new Set([base, ...parts, ...short])].map((form) => new RegExp(`\\b${spelled(form)}s?[\\s#:(-]*${number}(?!\\d|[.:]\\d)`, 'i'));
  }
  const end = `s?\\b(?!\\s*#?\\d{1,2}\\b(?!\\s*(?:%|${MONTH})))`;
  const forms = [new RegExp(`\\b${spelled(base)}${end}`, 'i')];
  if (/^(?:\w+ ){0,2}midterm(?: (?:exam|test))?$/.test(base)) forms.push(new RegExp(`\\bmid[-\\s]?term${end}(?![\\s-]+(?:break|recess|week|grades?|marks?|period|evaluations?|reports?|projects?|papers?|essays?|assignments?)\\b)`, 'i'));
  if (/^final(?: exam)?$/.test(base)) forms.push(/\bfinal\s+exam(?:ination)?\b/i, /\bfinal\b(?=\s*(?:$|[:,(-]|\d{1,3}\s*%|(?:is|on|due|at)\b))/i);
  return forms;
}

// A date for a row whose own line has none, from somewhere else that sets the
// same piece of work beside a date: "Midterm: Thursday, October 23". A wrong
// date is worse than none, so it is only used when nothing else disagrees.
function dueElsewhere(name, places, names) {
  if (!WORK.test(name) || isPlural(lastWord(name)) || /participation|attendance|engagement|contribution/i.test(name)) return null;
  const happens = EVENT.test(name);
  const numbered = /\d$/.test(name);
  for (const form of formsOf(name)) {
    const sure = new Set();
    const likely = new Set();
    for (const { text, dates, under, day } of places) {
      const m = form.exec(text);
      if (!m) continue;
      const end = m.index + m[0].length;
      const said = text.slice(end).split(/\t|;|\.\s|\u2022/)[0].slice(0, 60);
      if (/^[\s:(,-]*(?:(?:date|time)\b[\s:(,-]*)?(?:is\s+)?(?:tb[acd]\b|to be (?:announced|determined|confirmed|scheduled|arranged))/i.test(said)) return null;
      if (NOT_DUE.test(text.slice(Math.max(0, m.index - 24), m.index)) || NOT_DUE.test(said)) continue;
      // "Lab assignment 1" is not "Assignment 1".
      const lead = /([a-z][a-z-]*)\s+$/i.exec(text.slice(0, m.index))?.[1].toLowerCase();
      if (lead && (numbered || !happens) && new RegExp(`^(?:${KIND}|${HEAD})$`, 'i').test(lead) && !name.toLowerCase().includes(lead)) continue;

      const toDue = /^(.*?)\bdue\b/i.exec(said)?.[1];
      const isDue = toDue !== undefined && !WORK.test(toDue);
      // "Due Friday", in a calendar that goes by the week.
      const otherDay = new RegExp(`\\b${DAY}\\b`, 'i').test(said);
      if (!dates.length) {
        if (under && (m.index <= 20 || isDue)) sure.add(under);
        else if (day && !otherDay && (isDue || (happens && m.index <= 60 && !SENTENCE.test(text)))) sure.add(day);
        continue;
      }
      // Something else is named between the two, so the date may be about that.
      const apart = (gap) => WORK.test(gap.replace(ASKED, ' ')) || /%|[,;]\s*(?:and\s+)?(?:an?|the|your|one|two|three)\s/i.test(gap) || (APART.test(gap) && !DUE.test(gap))
        || names.some((other) => other !== name && gap.toLowerCase().includes(other.toLowerCase()));
      const next = dates.find((d) => d.start >= end);
      const gap = next ? text.slice(end, next.start).replace(/^\s*[(:,-]*\s*\d{1,3}(?:\.\d+)?\s*%\s*\)?/, '').replace(/\([^)]*\)/g, ' ') : '';
      const follows = next && !next.vague && !apart(gap);
      if (follows && DUE.test(gap) && gap.length <= 120) { sure.add(next.text); continue; }
      // The line of a calendar, with the date in front.
      const before = dates.filter((d) => d.end <= m.index).pop();
      if (before && !before.vague && !besides(text.slice(0, before.start))) {
        const words = text.slice(before.end, m.index);
        // "1 Feb, 8:30 am: Class assignment 1 (i): Individual assignment"
        if (/^[^.;\t]{0,70}:\s*$/.test(words) && !letters(text.slice(end)) && !NOT_DUE.test(words) && !APART.test(words)) { sure.add(before.text); continue; }
        if (words.length <= 70 && !apart(words)) {
          if ((isDue && !otherDay) || happens) { sure.add(before.text); continue; }
          if (letters(words) < 3 && !otherDay) { likely.add(before.text); continue; }
        }
      }
      if (!follows) continue;
      const direct = letters(gap.replace(/\b(?:is|are|on|by|at|the|for|will|be|of|date|in|class|written|and)\b/gi, '')) < 3;
      if (direct) sure.add(next.text);
      else if (happens && gap.length <= 60) likely.add(next.text);
    }
    const found = [...(sure.size ? sure : likely)];
    const days = found.filter((date) => !/^Week /.test(date));
    const left = days.length ? days : found;
    if (left.length) return left.length === 1 ? left[0] : null;
  }
  return null;
}

// Dates for a numbered set, from "two midterms, on February 2 and March 15" or
// from a list that numbers them, whatever it calls them.
function datesOfSet(name, count, first, places) {
  const base = name.toLowerCase().match(/[a-z]{3,}/g)?.map(singular) ?? [];
  if (!base.length) return null;
  const plural = new RegExp(`\\b${base[base.length - 1].replace(/^exam(?:ination)?$/, 'exam(?:ination)?')}(?:s|zes|es)?\\b`, 'i');
  const sets = new Map();
  for (const { text, dates } of places) {
    if (!dates.length || dates.some((d) => d.vague)) continue;
    let from = 0;
    for (const clause of text.split(';')) {
      const inside = dates.filter((d) => d.start >= from && d.start < from + clause.length);
      from += clause.length + 1;
      const said = [...clause.matchAll(PHRASE)];
      if (inside.length === count && plural.test(clause) && !NOT_DUE.test(clause) && said.length === 1 && !/\d$/.test(said[0][0])) return inside.map((d) => d.text);
    }
    const m = dates.length === 1 && !NOT_DUE.test(text) ? /^\W*([a-z][a-z\s-]{1,40}?)\s*#?\s*(\d{1,2})\b/i.exec(text) : null;
    if (!m || !(m[1].toLowerCase().match(/[a-z]{3,}/g) || []).some((word) => base.includes(singular(word)))) continue;
    const key = m[1].toLowerCase().trim();
    if (!sets.has(key)) sets.set(key, new Map());
    sets.get(key).set(Number(m[2]), dates[0].text);
  }
  for (const set of sets.values()) {
    const dates = Array.from({ length: count }, (_, n) => set.get(first + n));
    if (dates.every(Boolean)) return dates;
  }
  return null;
}

function rowsFrom({ rows: items, whole }, lines, dayFirst) {
  const [top, bottom] = [items[0].line - 2, items[items.length - 1].line + 4];
  const places = placesIn(lines, dayFirst, (line) => line >= top && line <= bottom);
  const rows = [];
  const names = items.map((it) => it.name);
  const dueOf = (name, own, soft) => own ?? (/^Week /.test(soft ?? 'Week ') ? dueElsewhere(name, places, names) : null) ?? soft ?? 'TBD';
  for (const it of items) {
    const spread = it.each && it.count > 1 && it.count <= 15;
    const weight = round((spread ? it.value : worth(it)) * (100 / whole));
    if (!spread) {
      rows.push({ name: it.name, due: dueOf(it.name, it.dates[0]?.text, it.soft), weight });
      continue;
    }
    // Four assignments worth 5% each are four rows.
    const words = it.name.replace(new RegExp(`\\s*#?\\s*\\d{1,2}(?:\\s*(?:-|to|through|,|and|&|/|\\+)\\s*(?:and\\s+)?(?:${HEAD}\\s*)?#?\\s*\\d{1,2})*$`, 'i'), '').split(' ');
    words.push(singular(words.pop()));
    const base = words.join(' ');
    const dates = it.dates.length === it.count ? it.dates.map((d) => d.text) : datesOfSet(base, it.count, it.first, places) ?? (it.weeks.length === it.count ? it.weeks : null);
    // One week is not when all of them are due.
    const soft = /^Week /.test(it.soft ?? '') ? null : it.soft;
    for (let n = 0; n < it.count; n++) {
      const name = `${base} ${it.first + n}`;
      rows.push({ name, due: dueOf(name, dates?.[n], soft), weight });
    }
  }
  // Rows that were numbered to begin with can have their dates in one sentence.
  for (let i = 0; i < rows.length; i++) {
    const m = /^(.*\D)\s+(\d{1,2})$/.exec(rows[i].name);
    let n = 0;
    while (m && rows[i + n]?.due === 'TBD' && rows[i + n].name === `${m[1]} ${Number(m[2]) + n}`) n++;
    if (n < 2) continue;
    datesOfSet(m[1], n, Number(m[2]), places)?.forEach((due, k) => { rows[i + k].due = due; });
    i += n - 1;
  }
  return rows.slice(0, 80).map((row) => ({ ...row, name: row.name.slice(0, 90) }));
}

// Reads an outline. Returns { code, title, rows, total }: rows is empty when
// nothing could be read, and total is what the weights add up to, which is
// worth telling the student when it is not 100.
export function readSyllabus(text) {
  const nothing = { code: '', title: '', rows: [], total: 0 };
  try {
    const clean = tidy(String(text ?? '').slice(0, 200000)).replace(/\n(?:[ \t]*\n){3,}/g, '\n\n\n').split('\n').flatMap(shorten).join('\n');
    if (!clean.trim()) return nothing;
    // Some places write the day first. One date such as 23/10 gives it away.
    const slashes = [...clean.matchAll(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(?:20)?\d\d)(?![\d/])/g)];
    // Failing that, an outline that writes "12 August" also means 12/8 that way.
    const spelt = [new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`, 'gi'), new RegExp(`\\b${MONTH}\\b\\.?\\s+\\d{1,2}(?!\\d)`, 'gi')].map((way) => (clean.match(way) || []).length);
    const dayFirst = !slashes.some((m) => m[2] > 12) && (slashes.some((m) => m[1] > 12 && m[2] <= 12) || (spelt[0] > 1 && spelt[0] > 2 * spelt[1]) || /\.(?:edu\.au|ac\.uk|ac\.nz)\b/i.test(clean));

    // Longer than any outline, so what is cut off is something else.
    const lines = spellOutDays(clean.split('\n').slice(0, 5000), dayFirst);

    const heading = readHeading(lines);
    let best = null;
    for (const reading of readings(lines, dayFirst)) {
      for (const it of reading.items) if (it.each && it.count === 1 && isPlural(lastWord(it.name))) it.count = countElsewhere(it.name, clean) ?? 1;
      const run = bestRun(reading, lines);
      if (run && (!best || run.score > best.score)) best = run;
    }
    const known = best ? best.rows.filter((it) => it.known).length : 0;
    if (!best || known === 0 || best.score < -25 || (best.bare && best.rows.length < 2)) return { ...nothing, ...heading };

    const rows = rowsFrom(best, lines, dayFirst);
    // Three weights of 33.33 are meant to be 100.
    const sum = round(rows.reduce((all, row) => all + row.weight, 0));
    return { ...heading, rows, total: near(sum, 100, 0.005 * rows.length + 0.001) ? 100 : sum };
  } catch (error) {
    console.error('Could not read the syllabus:', error);
    return nothing;
  }
}
