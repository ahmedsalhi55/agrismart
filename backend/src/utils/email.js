import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

function smtpCredentialsPresent() {
  return Boolean(
    String(process.env.SMTP_HOST || '').trim() &&
      String(process.env.SMTP_USER || '').trim() &&
      String(process.env.SMTP_PASS || '').trim()
  );
}

export async function sendResetEmail(to, code) {
  if (!smtpCredentialsPresent()) {
    if (isProduction) {
      throw new Error('SMTP is not configured');
    }
    console.warn(
      `[email:dev] SMTP_HOST / SMTP_USER / SMTP_PASS missing — not sending mail. Reset code for ${to}: ${code}`
    );
    return;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });

  const from = process.env.SMTP_FROM || 'AgriSmart <no-reply@agrismart.tn>';
  await transporter.sendMail({
    from,
    to,
    subject: 'AgriSmart - Code de réinitialisation',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;">
        <h2 style="color:#3C8D5B;">AgriSmart</h2>
        <p>Votre code de réinitialisation de mot de passe :</p>
        <p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#1B2A20;text-align:center;padding:16px 0;">${code}</p>
        <p style="color:#5E6C61;font-size:14px;">Ce code expire dans 15 minutes.</p>
        <p style="color:#5E6C61;font-size:14px;">Si vous n'avez pas demandé cette réinitialisation, ignorez cet email.</p>
      </div>
    `,
  });
}
