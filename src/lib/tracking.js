/**
 * What an applicant sees when they track their application: where they are,
 * what happens next and, above all, WHY they are waiting. Pure function so the
 * wording is tested without a database.
 */
const { orientationRequired } = require('./policies');

const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const money = (n, c = 'GMD') => `${Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 })} ${c}`;

/** Short reference an applicant keeps: first 8 characters of the application id. */
const referenceOf = (id) => String(id).replace(/-/g, '').slice(0, 8).toUpperCase();

function buildTracking({ applicant, programme, student, cohort, admitted, minimum }) {
  const needsOrientation = orientationRequired(programme.code);
  const status = applicant.status;
  const accepted = status === 'ACCEPTED';
  const cstatus = accepted ? cohort?.status : null;
  const started = cstatus === 'ACTIVE' || cstatus === 'COMPLETED';
  const oriDone = Boolean(student?.orientationAt);

  const state = (done, current) => (done ? 'done' : current ? 'current' : 'todo');
  const stages = [
    { key: 'received', label: 'Application received', state: 'done' },
    { key: 'confirmed', label: 'Payment verified, place confirmed', state: state(accepted, status === 'PENDING') },
    { key: 'forming', label: 'Class forming', state: state(started, accepted && cstatus === 'FORMING') },
    ...(needsOrientation ? [{ key: 'orientation', label: 'Orientation', state: state(oriDone || started, accepted && !oriDone && !started) }] : []),
    { key: 'started', label: 'Classes begin', state: state(started, false) },
  ];

  let headline; let detail;
  const group = cohort ? { code: cohort.code, admitted, needed: cohort.minStudents, status: cohort.status, startDate: cohort.startDate, endDate: cohort.endDate } : null;

  if (status === 'REJECTED') {
    headline = 'Your application was not accepted';
    detail = 'Please contact the admissions office (info@gtmi.edu.gm) to find out why and what you can do next.';
  } else if (status === 'PENDING') {
    headline = 'We have your application';
    if (applicant.paymentRef) {
      detail = `You told us you paid${applicant.paymentAmount ? ` ${money(applicant.paymentAmount)}` : ''} (reference ${applicant.paymentRef}). GTMI is checking it against its bank record. Once it is verified your place is confirmed and you will see your class here.`;
    } else {
      detail = `Your place is confirmed after you pay at least ${minimum ? money(minimum.amount, minimum.currency) : '50% of the fee'} into an official GTMI bank account and GTMI verifies it. Send your bank slip to info@gtmi.edu.gm and quote your reference.`;
    }
  } else if (!cohort) {
    headline = 'Your place is confirmed';
    detail = 'GTMI is placing you in a class and will update this page.';
  } else if (cstatus === 'FORMING') {
    const left = Math.max(0, cohort.minStudents - admitted);
    headline = 'Your place is confirmed. Your class is forming';
    detail = left > 0
      ? `A class starts once about ${cohort.minStudents} students are admitted. Right now ${admitted} of ${cohort.minStudents} are in, so ${left} more are needed. That is the only thing the start date waits for, and this number updates automatically.`
      : `The class has reached ${cohort.minStudents} students. GTMI is now arranging the start${needsOrientation ? ' and the compulsory orientation' : ''}.`;
    if (needsOrientation) detail += oriDone ? ' You have attended orientation.' : ' Orientation is compulsory before the course starts, and GTMI will confirm the date.';
  } else if (cstatus === 'ACTIVE') {
    headline = 'Your class is running';
    detail = `Classes began on ${fmtDate(cohort.startDate)}${cohort.endDate ? ` and the official end date is ${fmtDate(cohort.endDate)}` : ''}. Sign in to the student portal with the details GTMI gave you.`;
  } else {
    headline = 'Your class has finished';
    detail = 'Sign in to the student portal to see your results.';
  }
  return { headline, detail, stages, class: group, reference: referenceOf(applicant.id), programme: programme.name, firstName: applicant.firstName };
}

module.exports = { buildTracking, referenceOf };
