/**
 * Wording printed on the official 2026 GTMI transcripts (CTE, CIT, DIT):
 * award number and level, duration in weeks, contact hours, and the one-line
 * "competencies covered" under each module. Presentation only.
 */
const PROGRAMME_META = {
  CTE: { awardNo: 'CTE 101', level: 'Certificate (Foundational)', short: 'Computing Essentials', weeks: 12, hours: 72,
    hoursNote: 'Contact hours: 3 sessions/week x 2 hrs x 12 weeks = 72 in total.' },
  CIT: { awardNo: 'CIT 202', level: 'Certificate (Intermediate)', short: 'Certificate in IT', weeks: 12, hours: 144,
    hoursNote: 'Contact hours: 2 hrs per module/week x 12 weeks = 24 per module (144 total).' },
  DIT: { awardNo: 'DIT 303', level: 'Diploma (Advanced)', short: 'Diploma in IT', weeks: 24, hours: 240,
    hoursNote: 'Contact hours: 2 hrs per module/week x 24 weeks = 48 per module (240 total).' },
};

// First match wins. Keys are lower-case fragments of the module title.
const COMPETENCIES = [
  ['advanced spreadsheet', 'Dynamic formulas, Power Query, PivotTables and macros'],
  ['advanced database', 'Advanced design, SQL queries, forms, reports and macros'],
  ['advanced word processing', 'Mail merge, forms, large documents, templates and macros'],
  ['computer systems and networks (advanced)', 'Hardware, operating systems, networks, security and IT support'],
  ['computer systems and networks (intermediate)', 'Hardware, storage, security, networks and troubleshooting'],
  ['computer basics', 'Hardware, software, security and digital awareness'],
  ['operating system fundamentals', 'Windows 10/11, file management, settings and troubleshooting'],
  ['word processing fundamentals', 'Text editing, formatting and document layout'],
  ['spreadsheet fundamentals', 'Data entry, formulas, functions and formatting'],
  ['presentation fundamentals', 'Slides, content, media and presentation delivery'],
  ['database fundamentals', 'Database concepts, objects and practical skills'],
  ['digital workplace', 'Email, online collaboration, ethics, AI awareness and cyber hygiene'],
  ['word processing application', 'Styles, layout, tables, templates and collaboration'],
  ['spreadsheet applications', 'Formulas, charts, workbook management and reporting'],
  ['database application', 'Tables, relationships, queries, forms and reports'],
  ['word processing –', 'Styles, layout, tables, templates and collaboration'],
  ['spreadsheets –', 'Formulas, charts, workbook management and reporting'],
  ['database –', 'Tables, relationships, queries, forms and reports'],
  ['powerpoint presentations', 'Visual storytelling, animations and Office integration'],
  ['customer care', 'Communication, CRM, ethics and difficult customers'],
  ['presentation application', 'Visual storytelling, animations and Office integration'],
  ['web development', 'HTML5, CSS, JavaScript, Git and a capstone project'],
];

const competenciesFor = (title) => {
  const t = String(title || '').toLowerCase();
  return (COMPETENCIES.find(([k]) => t.includes(k)) || [])[1] || '';
};

const titleCase = (s) => String(s || '').toLowerCase().replace(/^./, (c) => c.toUpperCase());

/** Cisco course records use GTMI/CR/<year>/<CODE>-G<group>-<seq>. Transcripts use GTMI/TR/... */
/** GTMI/TR/2026/DIT-G1-001: year, programme, group (class number within the year), student sequence. */
function transcriptNumber({ year, programmeCode, cohortCode, seq, kind = 'TR' }) {
  const group = Number((String(cohortCode || '').split('-').pop() || '').replace(/\D/g, '')) || 1;
  return `GTMI/${kind}/${year}/${programmeCode}-G${group}-${String(seq).padStart(3, '0')}`;
}

module.exports = { PROGRAMME_META, competenciesFor, titleCase, transcriptNumber };
