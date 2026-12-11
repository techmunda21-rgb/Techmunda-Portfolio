// Spam checks shared by the public forms (contact and job applications).
//
// Forms carry two hidden fields filled by the page, never by a person:
//  - a "honeypot" input hidden from people; bots that fill every field fill it
//  - form_started: when the page showed the form (ms since epoch)
// A person cannot fill a form in under MIN_FILL_MS. Pages cached from before
// form_started existed simply omit it, and are then only checked by the
// other rules rather than rejected.

const MIN_FILL_MS = 3000;
const MAX_LINKS = 3;
const LINK_RE = /(https?:\/\/|www\.)\S+/gi;

function filledHoneypot(value) {
  return typeof value === "string" ? value.trim() !== "" : value != null && value !== "";
}

function tooFast(formStarted, now = Date.now()) {
  if (formStarted == null || formStarted === "") return false;
  const started = Number(formStarted);
  if (!Number.isFinite(started)) return true;
  const elapsed = now - started;
  // Negative means a clock far ahead or a forged value; allow small skew.
  return elapsed < MIN_FILL_MS && elapsed > -60 * 60 * 1000;
}

function countLinks(text) {
  return (String(text || "").match(LINK_RE) || []).length;
}

/**
 * Returns a short reason when the submission is surely automated, else null.
 * Callers answer bots with a normal success so they do not learn to adapt,
 * but they neither save nor email the submission.
 */
function botReason({ honeypot, formStarted }, now = Date.now()) {
  if (filledHoneypot(honeypot)) return "honeypot";
  if (tooFast(formStarted, now)) return "too_fast";
  return null;
}

/**
 * Link-stuffed text is usually spam but can be a real person, so callers show
 * this message instead of dropping the submission silently.
 */
function linkError(texts = []) {
  const links = texts.reduce((n, t) => n + countLinks(t), 0);
  if (links > MAX_LINKS) {
    return `Please include at most ${MAX_LINKS} links. You can send more by email after we reply.`;
  }
  return null;
}

module.exports = { botReason, linkError, countLinks, MIN_FILL_MS, MAX_LINKS };
