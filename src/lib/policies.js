/**
 * GTMI Student Rules and Regulations, Edition 2026 (Revised): the parts SAMS
 * enforces or shows to applicants. Section numbers refer to that document.
 * Payments follow the Official Notice: bank deposit or transfer only, no cash.
 * Numbers live here (and in .env) so a rule change is one edit, not a hunt.
 */
const MIN_PAYMENT_PERCENT = Number(process.env.MIN_PAYMENT_PERCENT ?? 50); // 6.1
const FINAL_PAYMENT_MONTHS_BEFORE_END = 1; // 6.2
const DEFERRAL_TIERS = [ // 8.1, 8.2
  { afterWeeks: 2, feePercent: 20 },
  { afterWeeks: 3, feePercent: 30 },
];

/** Orientation is compulsory before the first course of: CTE, CCNA and ITE.
 *  (CIT and DIT students have already been through GTMI.) Override with
 *  ORIENTATION_PROGRAMMES="CTE,CCNA,ITE,VED,GRD,MMD,CYS" in .env. 1.4 */
const ORIENTATION_PROGRAMMES = String(process.env.ORIENTATION_PROGRAMMES || 'CTE,CCNA,ITE,VED,GRD,MMD,CYS')
  .split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
const orientationRequired = (programmeCode) => ORIENTATION_PROGRAMMES.includes(String(programmeCode || '').toUpperCase());

/** The uniform (and so the employed-student exemption) applies to the ICT
 *  programmes only: CTE, CIT and DIT. Cisco students are not in uniform. 5.1, 5.2 */
const UNIFORM_PROGRAMMES = String(process.env.UNIFORM_PROGRAMMES || 'CTE,CIT,DIT')
  .split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
const uniformRequired = (programmeCode) => UNIFORM_PROGRAMMES.includes(String(programmeCode || '').toUpperCase());

/** Last day to clear the full fee: one calendar month before the class ends. 6.2 */
function finalPaymentDue(endDate) {
  if (!endDate) return null;
  const d = new Date(endDate);
  d.setUTCMonth(d.getUTCMonth() - FINAL_PAYMENT_MONTHS_BEFORE_END);
  return d;
}

/** GTMI's official bank accounts (from the Official Notice). All fees are paid
 *  into one of these, by deposit or transfer. GTMI accepts no cash. */
const BANK_ACCOUNTS = [
  { bank: 'Guarantee Trust Bank (GTB)', number: '201103969110' },
  { bank: 'Trust Bank Ltd (TBL)', number: '11010724601' },
  { bank: 'Ecobank', number: '6240041410' },
  { bank: 'Access Bank', number: '0040010000551' }, // listed on GTMI's website and printed application form
];

/** Entry requirements. CTE needs Grade 9; each later programme needs the one before it:
 *  CTE -> CIT -> DIT -> ITE -> CCNA. The applicant uploads proof; the office verifies it. */
const ENTRY = {
  CTE: { requires: null, proofRequired: true, proofLabel: 'Grade 9 leaving certificate (results, testimonial or transcript)', text: 'Grade 9 leaving certificate: your results, testimonial or transcript showing you completed Grade 9.' },
  CIT: { requires: 'CTE', proofRequired: false, proofLabel: 'CTE certificate or transcript (only if you did not study CTE at GTMI)', text: 'Completion of Computing and Technology Essentials (CTE) with the pass mark of 80 in every module. If you studied CTE at GTMI, nothing needs uploading: GTMI checks its own results. Otherwise upload your CTE certificate or transcript.' },
  DIT: { requires: 'CIT', proofRequired: false, proofLabel: 'CIT certificate or transcript (only if you did not study CIT at GTMI)', text: 'Completion of CIT with the pass mark of 80 in every module. If you studied CIT at GTMI, nothing needs uploading: GTMI checks its own results. Otherwise upload your CIT certificate or transcript.' },
  ITE: { requires: 'DIT', proofRequired: false, proofLabel: 'DIT certificate or transcript (only if you did not study DIT at GTMI)', text: 'Completion of DIT with the pass mark of 80 in every module. If you studied DIT at GTMI, nothing needs uploading: GTMI checks its own results. Otherwise upload your DIT certificate or transcript.' },
  CCNA: { requires: 'ITE', proofRequired: false, proofLabel: 'ITE certificate or transcript (only if you did not study ITE at GTMI)', text: 'Completion of ITE. If you studied ITE at GTMI, nothing needs uploading: GTMI checks its own results. Otherwise upload your ITE certificate or transcript.' },
};
const entryFor = (code) => ENTRY[code] || null;

/** Who pays the application (admission) fee: new students to these programmes, and anyone who studied
 *  the previous programme at another school. CIT and DIT students continuing from GTMI do not pay it. */
const ADMISSION_FEE_PROGRAMMES = ['CTE', 'ITE', 'CCNA', 'GRD', 'CYS', 'VED', 'MMD', 'FSW', 'CHM'];
const admissionFeeRequired = (code, priorStudy) => ADMISSION_FEE_PROGRAMMES.includes(code) || priorStudy === 'ELSEWHERE';

/** Application fee: D200, non-refundable, paid first when the application is started (see admissionFeeRequired). */
const APPLICATION_FEE = 200;
const CONTACT = {
  phone: ['+220 439 6789', '+220 439 5776', '+220 439 0661', '+220 439 5312'],
  landline: '+220 439 6789', // calls only, no WhatsApp
  whatsapp: '2204395776',
  email: 'info@gtmi.edu.gm', website: 'www.gtmi.gm', address: 'Kanifing Institutional Area, Kanifing North, The Gambia',
  campuses: [
    { name: 'GTMI Kanifing (main campus)', address: 'Kanifing Institutional Area, Kanifing North, The Gambia', phone: '+220 439 0661' },
    { name: 'GTMI Basse', address: 'Gambia College Annex, Basse, Mansajang Kunda, URR, The Gambia', phone: '+220 566 9335' },
  ],
  // Set GTMI's real office hours here (or with OFFICE_HOURS in Render). Shown only when filled in.
  officeHours: process.env.OFFICE_HOURS || 'Monday to Thursday 8:00 AM to 4:00 PM · Friday 8:00 AM to 12:30 PM · Saturday and Sunday closed',
};

/** The two signature lines on an official transcript. GTMI prints the post titles only, no names. */
const SIGNATORIES = {
  left: { name: 'Course Coordinator', title: 'GTMI' },
  right: { name: 'Registrar', title: 'GTMI' },
};

/** What the public page shows. Wording follows the official regulations. */
const PUBLIC_RULES = {
  beforeYouPay: [
    { essential: true, title: 'Pay at least 50% to secure your place', ref: '6.1',
      text: 'At least 50% of the tuition fee must be paid before classes begin. Pay by bank deposit, transfer or online banking into one of GTMI\'s official accounts, then upload your bank slip or a screenshot of the payment receipt and enter its reference on your application. Your place is confirmed once GTMI staff have checked the slip and an administrator accepts your application. The slip may be in anyone\'s name: a parent, sponsor or relative can pay on your behalf. A student who has not paid the 50% may not attend.' },
    { essential: true, title: 'Never pay cash', ref: 'Official Notice',
      text: 'GTMI does not accept cash. Do not give cash to any GTMI staff member or any individual. GTMI is not liable for cash payments made to individuals, or for payments made into accounts that are not on this page. Check the account details carefully before you pay.' },
    { essential: true, title: 'Uniform', ref: '5.1, 5.3', appliesTo: ['CTE', 'CIT', 'DIT'],
      text: 'Every student wears the official GTMI uniform, neatly. A student who is not in the correct dress may be refused entry to class.' },
    { essential: true, title: 'Employed? Bring proof', ref: '5.2', appliesTo: ['CTE', 'CIT', 'DIT'],
      text: 'Students formally employed in a Government, Parastatal or recognised formal institution do not wear the uniform. They must hand in an official letter of employment and attend in appropriate formal or professional attire. Without the letter, the uniform applies.' },
    { title: 'Settle the full fee on time', ref: '6.2, 6.3',
      text: 'The balance must be paid in full at least one calendar month before the course ends. A student who has not done so cannot sit the final examinations.' },
  ],
  beforeOrientation: [
    { essential: true, title: 'Orientation is compulsory', ref: '1.4', appliesTo: ['CTE', 'CCNA', 'ITE'], text: 'You must attend the orientation session before your course starts. A student who misses it may not begin the course. (Required for CTE, CCNA and ITE.)' },
    { essential: true, title: 'Attendance: at least 85%', ref: '1.1, 1.3', text: 'Attendance is taken at the start of every session. Falling below 85% without documented, acceptable justification can lead to withdrawal from the course.' },
    { essential: true, title: 'Be on time', ref: '1.2', text: 'You will not be allowed into class more than 30 minutes after it starts.' },
    { title: 'Assessments', ref: '2.1, 2.3', text: 'Hand work in on time. Missing a test without valid, verifiable justification (for example a certified medical condition) means you lose the marks for it, with no resit.' },
    { title: 'Honesty', ref: '3', text: 'Cheating, plagiarism, falsifying records and impersonation are serious misconduct and can lead to cancelled results, suspension or permanent withdrawal.' },
    { title: 'Computer laboratories', ref: '11', text: 'No food or drink in the labs. Do not tamper with or remove equipment. Theft or damage means suspension or expulsion, and you pay for the item.' },
    { title: 'Phones and substances', ref: '4.5, 4.6', text: 'Use phones and laptops in class only for the session. No cigarettes, alcohol or other intoxicating substances on GTMI premises.' },
    { title: 'Respect', ref: '4', text: 'Treat everyone with dignity. Harassment, bullying and discrimination are serious offences; report them to the Head of Administration.' },
  ],
  communicatedAtOrientation: 'The rest, including your timetable, instructors, lab procedures and contacts, will be explained at the orientation session.',
};

/**
 * Rules and Regulations sections 12 and 13, as GTMI applies them:
 *  - 66 to 79: resit examination, D500.
 *  - 0 to 65 (whole marks): repeat. CIT and DIT repeat the module (D1,000);
 *    CTE, VED, GRD, MMD and CYS repeat the whole course by readmission and pay the full course fee again.
 * Cisco programmes (ITE, CCNA) are marked inside Cisco's own system, so they are not flagged here.
 */
const RESIT_FEE = 500;
const REPEAT_MODULE_FEE = 1000;
const REPEAT_WHOLE_COURSE = ['CTE', 'VED', 'GRD', 'MMD', 'CYS']; // repeat the whole course by readmission
const NO_REMEDIAL = ['ITE', 'CCNA'];
const REMEDIAL = [
  { from: 66, to: 79, decision: 'Resit eligible', action: 'Resit examination', fee: RESIT_FEE },
  { from: 0, to: 65, decision: 'Repeat required', action: 'Re-register and repeat', fee: REPEAT_MODULE_FEE },
];
const MISSION = 'GTMI is committed to provide relevant, high quality, affordable and cost-effective education and training to The Gambia and the sub-region for an efficient and effective human resource base critical to meaningful development.';
const VISION = 'To be a Centre of Excellence, in the provision of quality education and training in Engineering, Technology and Business Studies.';
/**
 * What a failed module leads to. Returns null when the module is passed (80+) or the programme is not marked at GTMI.
 * { kind: 'RESIT'|'REPEAT_MODULE'|'REPEAT_COURSE', label, fee, action }
 * @param {number} score module total (rounded to a whole mark)
 * @param {string} programmeCode e.g. 'CTE'
 * @param {number} [courseFee] the programme's full fee, used when the whole course must be repeated
 */
function remedialFor(score, programmeCode, courseFee) {
  const n = Math.round(Number(score));
  if (!Number.isFinite(n) || n >= 80) return null;
  const code = String(programmeCode || '').toUpperCase();
  if (NO_REMEDIAL.includes(code)) return null;
  if (n >= 66) return { kind: 'RESIT', label: 'RESIT', fee: RESIT_FEE, action: 'Sit a resit examination' };
  if (REPEAT_WHOLE_COURSE.includes(code)) {
    return { kind: 'REPEAT_COURSE', label: 'REPEAT COURSE', fee: Number(courseFee) > 0 ? Number(courseFee) : 3500, action: 'Repeat the whole course by readmission and pay the full course fee again' };
  }
  return { kind: 'REPEAT_MODULE', label: 'REPEAT', fee: REPEAT_MODULE_FEE, action: 'Re-register and repeat this module' };
}

module.exports = {
  REMEDIAL, RESIT_FEE, REPEAT_MODULE_FEE, MISSION, VISION, remedialFor,
  BANK_ACCOUNTS, APPLICATION_FEE, ENTRY, entryFor, admissionFeeRequired, CONTACT, SIGNATORIES, MIN_PAYMENT_PERCENT, FINAL_PAYMENT_MONTHS_BEFORE_END, DEFERRAL_TIERS, ORIENTATION_PROGRAMMES,
  orientationRequired, uniformRequired, UNIFORM_PROGRAMMES, finalPaymentDue, PUBLIC_RULES,
};
