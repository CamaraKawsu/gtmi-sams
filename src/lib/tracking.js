/**
 * What an applicant sees when they track their application: where they are,
 * what happens next and, above all, WHY they are waiting. Pure function so the
 * wording is tested without a database.
 */
const { orientationRequired, admissionFeeRequired } = require('./policies');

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
  const stage = applicant.stage || 'SUBMITTED';
  const feeApplies = admissionFeeRequired(programme.code, applicant.priorStudy);
  const submitted = stage === 'SUBMITTED' || accepted;
  const elsewhere = applicant.priorStudy === 'ELSEWHERE';
  const stages = [
    { key: 'received', label: 'Application opened', state: 'done' },
    ...(feeApplies ? [{ key: 'fee', label: 'Application fee verified', state: state(stage !== 'FEE_PENDING', stage === 'FEE_PENDING') }] : []),
    { key: 'details', label: 'Details, documents and tuition slip sent', state: state(submitted, stage === 'CODE_ISSUED') },
    ...(elsewhere ? [{ key: 'interview', label: 'Admissions Interview', state: state(accepted, submitted && !accepted) }] : []),
    { key: 'confirmed', label: 'Payment verified, place confirmed', state: state(accepted, submitted && status === 'PENDING') },
    { key: 'forming', label: 'Class forming', state: state(started, accepted && cstatus === 'FORMING') },
    ...(needsOrientation ? [{ key: 'orientation', label: 'Orientation', state: state(oriDone || started, accepted && !oriDone && !started) }] : []),
    { key: 'started', label: 'Classes begin', state: state(started, false) },
  ];

  let headline; let detail;
  const group = cohort ? { code: cohort.code, admitted, needed: cohort.minStudents, status: cohort.status, startDate: cohort.startDate, endDate: cohort.endDate } : null;

  if (status === 'REJECTED') {
    headline = 'Your application was not accepted';
    detail = 'Please contact the admissions office (info@gtmi.edu.gm) to find out why and what you can do next.';
  } else if (status === 'PENDING' && applicant.stage === 'FEE_PENDING') {
    headline = 'GTMI is checking your application fee';
    detail = applicant.feeRef
      ? `You gave the bank reference ${applicant.feeRef}. GTMI is checking it against its bank record. When it is verified you will receive your application code by email and WhatsApp, and you can then continue your application.`
      : 'GTMI is checking your application fee slip against its bank record. When it is verified you will receive your application code by email and WhatsApp, and you can then continue your application. If you have not uploaded the slip yet, send it to info@gtmi.edu.gm quoting your reference.';
  } else if (status === 'PENDING' && applicant.stage === 'CODE_ISSUED') {
    headline = 'Your application code is ready';
    detail = `Your application code is ${applicant.accessCode}. Enter it under "Continue my application" on this page, with your email, to add your details, upload your documents and your tuition payment slip.`;
  } else if (status === 'PENDING' && applicant.interviewAt) {
    headline = 'You are invited to an Admissions Interview';
    detail = `Please come to ${applicant.interviewVenue || 'the GTMI campus'} on ${new Date(applicant.interviewAt).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} at ${new Date(applicant.interviewAt).toISOString().slice(11, 16)} to meet the Head of Academic Affairs. Bring your original transcript and certificate.`;
  } else if (status === 'PENDING' && elsewhere) {
    headline = 'We have your application. Your Admissions Interview is next';
    detail = 'Because you studied the previous programme elsewhere, GTMI will invite you to an Admissions Interview with the Head of Academic Affairs. You will receive the date by email and WhatsApp and see it here. Bring your original academic documents.';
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
  return { interview: applicant.interviewAt ? { at: applicant.interviewAt, venue: applicant.interviewVenue } : null, headline, detail, stages, class: group, reference: referenceOf(applicant.id), programme: programme.name, firstName: applicant.firstName };
}

module.exports = { buildTracking, referenceOf };
