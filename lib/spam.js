// Spam checks shared by the public forms (contact and job applications).
//
// Forms carry two hidden values set by the page, never by a person:
//  - a "honeypot" input hidden from people; bots that fill every field fill it
//  - form_elapsed: how long the form was open, in ms, measured by the page on
//    the visitor's own clock (so a wrong clock on their device does not matter)
// A person cannot fill a form in under MIN_FILL_MS. Pages cached from before
// form_elapsed existed simply omit it, and are then only checked by the
// other rules rather than rejected.

const MIN_FILL_MS = 3000;
const MAX_LINKS = 3;
const LINK_RE = /(https?:\/\/|www\.)\S+/gi;

function filledHoneypot(value) {
  return typeof value === "string" ? value.trim() !== "" : value != null && value !== "";
}

function tooFast(formElapsed) {
  if (formElapsed == null || formElapsed === "") return false;
  const elapsed = Number(formElapsed);
  if (!Number.isFinite(elapsed)) return true;
  return elapsed < MIN_FILL_MS;
}

function countLinks(text) {
  return (String(text || "").match(LINK_RE) || []).length;
}

/**
 * Returns a short reason when the submission is surely automated, else null.
 * Callers answer bots with a normal success so they do not learn to adapt,
 * but they neither save nor email the submission.
 */
function botReason({ honeypot, formElapsed }) {
  if (filledHoneypot(honeypot)) return "honeypot";
  if (tooFast(formElapsed)) return "too_fast";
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
