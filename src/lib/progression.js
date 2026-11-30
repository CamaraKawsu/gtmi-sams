const prisma = require('./prisma');
const { buildResultsByStudent } = require('./transcript');

const digits = (s) => String(s || '').replace(/\D/g, '').slice(-7);
const norm = (s) => String(s || '').trim().toLowerCase();

/** Pure: did this student's results (from buildResultsByStudent) reach the pass mark in every module? */
function assess(r) {
  const total = r.modulesTotal || 0;
  const allGraded = total > 0 && r.modulesGraded === total;
  const allPassed = allGraded && r.modulesPassed === total;
  return {
    matricNumber: r.matricNumber, student: r.student, programmeCode: r.programme.code,
    modulesTotal: total, modulesGraded: r.modulesGraded, modulesPassed: r.modulesPassed,
    published: r.final, aggregate: r.aggregate,
    complete: allGraded, meetsPassMark: allPassed,
  };
}

/**
 * Look for the applicant among GTMI's own students in the programme they must have completed
 * (for example a CIT applicant among CTE students). Matched by login email, or by full name plus
 * phone or date of birth. Returns null when nobody matches, so the office can ask for a certificate.
 */
async function findProgression(applicant, requiresCode) {
  if (!requiresCode) return null;
  try {
    const candidates = await prisma.student.findMany({
      where: {
        deletedAt: null, programme: { code: requiresCode },
        OR: [{ user: { email: applicant.email } }, { firstName: applicant.firstName, lastName: applicant.lastName }],
      },
      include: { user: { select: { email: true } }, cohort: { select: { code: true, status: true } } },
      take: 10,
    });
    const hit = candidates.find((s) => {
      if (s.user && norm(s.user.email) === norm(applicant.email)) return { by: 'email' };
      const sameName = norm(s.firstName) === norm(applicant.firstName) && norm(s.lastName) === norm(applicant.lastName);
      const samePhone = digits(s.phone) && digits(s.phone) === digits(applicant.phone);
      const sameDob = s.dateOfBirth && applicant.dateOfBirth && new Date(s.dateOfBirth).toDateString() === new Date(applicant.dateOfBirth).toDateString();
      return sameName && (samePhone || sameDob);
    });
    if (!hit) return null;
    const by = hit.user && norm(hit.user.email) === norm(applicant.email) ? 'email' : 'name and phone/date of birth';
    const results = await buildResultsByStudent({ programmeCode: requiresCode, q: hit.matricNumber });
    const r = results.find((x) => x.id === hit.id);
    if (!r) return null;
    return { ...assess(r), matchedBy: by, class: hit.cohort ? hit.cohort.code : null, classStatus: hit.cohort ? hit.cohort.status : null };
  } catch (err) {
    console.error('progression lookup failed', err.message);
    return null;
  }
}

module.exports = { assess, findProgression };
