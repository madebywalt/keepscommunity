import { logError, sha256 } from "./util.js";
import { INVITE_DAYS } from "./places.js";
// Email through Resend (the service Keeps Tally and Keeps Watch use). MAIL_MODE: "live" sends; "demo" sends nothing and the
// private demo copy shows the code on screen; anything else sends nothing. A missing key never throws into the sign-in path.
export const mailLive = (env) => env.MAIL_MODE === "live" && !!env.RESEND_API_KEY;
// A copy for tests (TEST_COPY) sends only to the few addresses whose SHA-256 is in MAIL_ONLY, and marks each email. No list there: no email.
const mayMail = async (env, to) => !env.TEST_COPY || String(env.MAIL_ONLY || "").split(",").includes(await sha256(String(to).trim().toLowerCase()));
export async function sendMail(env, { to, subject, text }) {
  if (!mailLive(env) || !(await mayMail(env, to))) return { sent: false };
  subject = String(subject).replace(/\s+/g, " "); // a house name can hold a line break
  if (env.TEST_COPY) subject = `[TEST] ${subject}`;
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }) });
  if (!r.ok) logError("mail refused", { status: r.status });
  return { sent: r.ok };
}
// The words of the invite, in one place: Settings shows them as they are sent.
export const inviteMail = (house, sender, url) => ({ subject: `You're invited to ${house} on Keeps Community`, text: `${sender || "Someone"} invited you to ${house} on Keeps Community.\n\nTo join, sign in with this email address: ${url}\n\nThis invite works for ${INVITE_DAYS} days.\n\nDidn't expect this? You can ignore this email.` });
