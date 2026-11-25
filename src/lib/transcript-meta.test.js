const test = require('node:test');
const assert = require('node:assert');
const { competenciesFor, transcriptNumber, PROGRAMME_META } = require('./transcript-meta');

test('every module of the seeded programmes has its official competencies line', () => {
  const titles = ['Computer Systems and Networks (Advanced)', 'Advanced Spreadsheet Applications — Microsoft Excel', 'Advanced Database Applications — Microsoft Access',
    'Advanced Word Processing Applications — Microsoft Word', 'Web Development with HTML, CSS, and JavaScript', 'Computer Basics & Digital Foundations',
    'Operating System Fundamentals (Microsoft Windows)', 'Word Processing Fundamentals — Microsoft Word', 'Spreadsheet Fundamentals — Microsoft Excel',
    'Presentation Fundamentals — Microsoft PowerPoint', 'Database Fundamentals — Microsoft Access', 'Digital Workplace & Employability Skills',
    'Computer Systems and Networks (Intermediate)', 'Word Processing Application — Microsoft Word (Intermediate)', 'Database Application — Microsoft Access (Intermediate)',
    'Customer Care (Beginner to Intermediate)', 'Spreadsheet Applications — Microsoft Excel (Intermediate)', 'Presentation Application — Microsoft PowerPoint (Intermediate to Advanced)'];
  for (const t of titles) assert.ok(competenciesFor(t), t);
  assert.match(competenciesFor('Advanced Word Processing Applications — Microsoft Word'), /Mail merge/);
  assert.equal(competenciesFor('Something else'), '');
});

test('transcript number follows the official format', () => {
  assert.equal(transcriptNumber({ year: 2026, programmeCode: 'DIT', cohortCode: 'DIT-2026-01', seq: 1 }), 'GTMI/TR/2026/DIT-G1-001');
  assert.equal(transcriptNumber({ year: 2026, programmeCode: 'CIT', cohortCode: 'CIT-2026-05', seq: '1' }), 'GTMI/TR/2026/CIT-G5-001');
  assert.equal(PROGRAMME_META.DIT.hours, 240);
});
