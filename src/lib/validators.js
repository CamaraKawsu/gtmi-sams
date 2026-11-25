const { z } = require('zod');

/**
 * A date-of-birth field that must be a real past date within a sane human
 * age range (5 to 100 years old). Without this, `z.string().datetime()`
 * alone accepts any valid date string at all — including a birth date in
 * the future, or one 200 years in the past — and it would be silently
 * written to the database. Shared between students.js (direct enrolment)
 * and public.js (the online application form), so both reject the same
 * bad input the same way.
 */
const dateOfBirthSchema = z.string().datetime().optional().refine((val) => {
  if (!val) return true;
  const dob = new Date(val);
  const now = new Date();
  const ageMs = now - dob;
  const ageYears = ageMs / (1000 * 60 * 60 * 24 * 365.25);
  return ageYears >= 5 && ageYears <= 100;
}, { message: 'Date of birth must be a real past date corresponding to an age between 5 and 100.' });

module.exports = { dateOfBirthSchema };
