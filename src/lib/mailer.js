/**
 * Sends email through any SMTP service (Brevo, Gmail app password, Mailgun...).
 * Nothing is sent, and nothing breaks, until the SMTP_* settings are present.
 */
const nodemailer = require('nodemailer');

let transport;

function configured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

/** Send one email. Returns true when the mail server accepted it. */
async function sendMail({ to, subject, text }) {
  if (!configured()) return false;
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  await getTransport().sendMail({ from, to, subject, text });
  return true;
}

module.exports = { configured, sendMail };
