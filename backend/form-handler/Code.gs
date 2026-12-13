/**
 * Contact form backend (Google Apps Script, bound to the journal spreadsheet).
 * Every request is written to the sheet first; mails are sent afterwards and only while the daily quota allows.
 */

const SHEET_NAME = "Anfragen";
const HEADERS = ["Zeit", "Status", "Name", "E-Mail", "Telefon", "Interesse", "Nachricht", "Sprache", "Mail-Info"];
const MAILS_PER_REQUEST = 2; // notification to the centre + copy to the visitor
const QUOTA_RESERVE = 10; // never use the last mails of the day, so the centre can still write by hand
const MAX_COPIES_PER_ADDRESS_PER_DAY = 3;
const LIMITS = { name: 100, email: 200, phone: 50, interest: 200, message: 3000 };

const TEXTS = {
  de: {
    subject: "Ihre Anfrage beim Zentrum für Wellness & Massage",
    hello: (name) => `Guten Tag ${name},`,
    intro: "vielen Dank für Ihre Anfrage – sie ist bei uns angekommen. Wir melden uns so schnell wie möglich bei Ihnen.",
    copy: "Eine Kopie Ihrer Angaben:",
    labels: { name: "Name", email: "E-Mail", phone: "Telefon", interest: "Interesse", message: "Nachricht" },
    outro: "Diese E-Mail wurde automatisch versendet. Bei Rückfragen antworten Sie einfach auf diese Nachricht.",
    signature: "Ihr Zentrum für Wellness & Massage, Nürnberg",
  },
  ru: {
    subject: "Ваша заявка в Zentrum für Wellness & Massage",
    hello: (name) => `Здравствуйте, ${name}!`,
    intro: "спасибо за вашу заявку – она получена. Мы свяжемся с вами как можно скорее.",
    copy: "Копия ваших данных:",
    labels: { name: "Имя", email: "E-mail", phone: "Телефон", interest: "Интерес", message: "Сообщение" },
    outro: "Это письмо отправлено автоматически. Если есть вопросы, просто ответьте на него.",
    signature: "Zentrum für Wellness & Massage, Нюрнберг",
  },
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const req = clean(JSON.parse(e.postData.contents));
    const sheet = getSheet();
    const row = [new Date(), "", req.name, req.email, req.phone, req.interest, req.message, req.lang, ""];

    if (req.website) return reply(logAndStop(sheet, row, "Spam (Falle)"));
    const invalid = validate(req);
    if (invalid) return reply(logAndStop(sheet, row, "Abgelehnt: " + invalid));

    sheet.appendRow(row);
    const rowIndex = sheet.getLastRow();
    const status = sendMails(req, sheet, rowIndex);
    sheet.getRange(rowIndex, 2).setValue(status.label);
    sheet.getRange(rowIndex, 9).setValue(status.info);
    if (status.warn) sheet.getRange(rowIndex, 1, 1, HEADERS.length).setBackground("#f8d7da");
    return reply({ ok: true, copy: status.copySent });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function clean(raw) {
  const text = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);
  return {
    name: text(raw.name, LIMITS.name),
    email: text(raw.email, LIMITS.email),
    phone: text(raw.phone, LIMITS.phone),
    interest: text(raw.interest, LIMITS.interest),
    message: text(raw.message, LIMITS.message),
    lang: raw.lang === "ru" ? "ru" : "de",
    website: text(raw.website, 100),
  };
}

function validate(req) {
  if (!req.name) return "Name fehlt";
  if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(req.email)) return "E-Mail ungültig";
  return "";
}

function logAndStop(sheet, row, status) {
  row[1] = status;
  sheet.appendRow(row);
  return { ok: !status.startsWith("Abgelehnt"), copy: false };
}

function sendMails(req, sheet, rowIndex) {
  const quota = MailApp.getRemainingDailyQuota();
  if (quota < MAILS_PER_REQUEST + QUOTA_RESERVE) {
    return { label: "Limit erreicht – keine Mail gesendet", info: "Nur im Journal. Verbleibendes Mail-Kontingent: " + quota, warn: true, copySent: false };
  }

  const owner = Session.getEffectiveUser().getEmail();
  const t = TEXTS[req.lang];
  const details = [
    [t.labels.name, req.name], [t.labels.email, req.email], [t.labels.phone, req.phone],
    [t.labels.interest, req.interest], [t.labels.message, req.message],
  ].filter((p) => p[1]);

  try {
    MailApp.sendEmail({
      to: owner,
      replyTo: req.email,
      subject: "Neue Anfrage: " + (req.interest || "Kontaktformular") + " – " + req.name,
      body: details.map((p) => p[0] + ": " + p[1]).join("\n") + "\n\n(Zeile " + rowIndex + " im Journal „" + SHEET_NAME + "“)",
    });
  } catch (err) {
    return { label: "Fehler: Benachrichtigung nicht gesendet", info: String(err), warn: true, copySent: false };
  }

  if (copiesToday(sheet, req.email) >= MAX_COPIES_PER_ADDRESS_PER_DAY) {
    return { label: "Gespeichert, Benachrichtigung gesendet (keine Kopie: Limit je Adresse)", info: "", warn: false, copySent: false };
  }

  try {
    MailApp.sendEmail({
      to: req.email,
      subject: t.subject,
      htmlBody: confirmationHtml(t, req, details),
      body: t.hello(req.name) + "\n\n" + t.intro + "\n\n" + t.copy + "\n" + details.map((p) => p[0] + ": " + p[1]).join("\n") + "\n\n" + t.outro + "\n" + t.signature,
      name: "Zentrum für Wellness & Massage",
      replyTo: owner,
    });
  } catch (err) {
    return { label: "Gespeichert, Benachrichtigung gesendet, Kopie fehlgeschlagen", info: String(err), warn: true, copySent: false };
  }
  return { label: "Gespeichert, Benachrichtigung und Kopie gesendet", info: "", warn: false, copySent: true };
}

function copiesToday(sheet, email) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const rows = sheet.getDataRange().getValues().slice(1);
  return rows.filter((r) => r[0] >= start && String(r[3]).toLowerCase() === email.toLowerCase() && String(r[1]).indexOf("Kopie gesendet") !== -1).length;
}

function confirmationHtml(t, req, details) {
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rows = details.map((p) => "<tr><td style=\"padding:2px 12px 2px 0;color:#6b5a4a\">" + esc(p[0]) + "</td><td>" + esc(p[1]).replace(/\n/g, "<br>") + "</td></tr>").join("");
  return "<div style=\"font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#3d3126\">" +
    "<p>" + esc(t.hello(req.name)) + "</p><p>" + esc(t.intro) + "</p><p>" + esc(t.copy) + "</p>" +
    "<table style=\"border-collapse:collapse\">" + rows + "</table>" +
    "<p style=\"color:#6b5a4a;font-size:13px\">" + esc(t.outro) + "</p><p>" + esc(t.signature) + "</p></div>";
}

function getSheet() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = book.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function reply(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

/** Optional: run once on a daily time trigger. Mails the centre when requests only made it into the journal. */
function dailyDigest() {
  const start = new Date(); start.setDate(start.getDate() - 1); start.setHours(0, 0, 0, 0);
  const rows = getSheet().getDataRange().getValues().slice(1).filter((r) => r[0] >= start && /Limit erreicht|Fehler/.test(String(r[1])));
  if (!rows.length) return;
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), "Anfragen ohne Mail im Journal: " + rows.length,
    "Diese Anfragen sind nur im Journal gespeichert (Mail-Limit oder Fehler):\n\n" + rows.map((r) => r[2] + " | " + r[3] + " | " + r[4] + " | " + r[5]).join("\n"));
}
