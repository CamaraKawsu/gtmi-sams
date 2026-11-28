/** Wording and contact helpers for notices to a class (orientation, class start). */

const KINDS = ['ORIENTATION', 'CLASS_START', 'GENERAL'];

function fmtWhen(date, time) {
  if (!date) return '';
  const d = new Date(date);
  const day = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return time ? `${day} at ${time}` : day;
}

/** The default message for each kind; the office can edit it before sending. */
function defaultMessage(kind, { classCode, programmeName, date, time, venue }) {
  const when = fmtWhen(date, time);
  const where = venue ? ` at ${venue}` : '';
  if (kind === 'ORIENTATION') {
    return {
      subject: `GTMI orientation for ${classCode}`,
      body: `Dear student,\n\nYour compulsory orientation for ${programmeName} (${classCode}) will be on ${when || 'a date to be confirmed'}${where}. Attendance is compulsory before the class can start. Please come on time.\n\nGTMI`,
    };
  }
  if (kind === 'CLASS_START') {
    return {
      subject: `GTMI classes start: ${classCode}`,
      body: `Dear student,\n\nYour class ${classCode} (${programmeName}) starts on ${when || 'a date to be confirmed'}${where}. Please come on time and bring your writing materials.\n\nGTMI`,
    };
  }
  return { subject: `GTMI notice for ${classCode}`, body: 'Dear student,\n\n\n\nGTMI' };
}

/** Digits only, with the Gambia code (220) added to 7-digit local numbers. Null if unusable. */
function phoneDigits(phone) {
  if (!phone) return null;
  let d = String(phone).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 7) d = `220${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

function whatsappLink(phone, text) {
  const d = phoneDigits(phone);
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : null;
}

module.exports = { KINDS, defaultMessage, phoneDigits, whatsappLink, fmtWhen };
