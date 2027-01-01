const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 5;
const hits = new Map();

const INQUIRIES = new Set(["speaking", "consulting", "advisory", "media", "other"]);

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length) return forwarded.split(",")[0].trim();
  return req.socket?.remoteAddress || "unknown";
}

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

function clean(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function configured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.CONTACT_TO_EMAIL && process.env.CONTACT_FROM_EMAIL);
}

async function sendEmail({ name, email, inquiry, message }) {
  const subject = `neiljacobs.info: ${inquiry} from ${name}`;
  const text = [
    `Name: ${name}`,
    `Email: ${email}`,
    `Inquiry: ${inquiry}`,
    "",
    message
  ].join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: process.env.CONTACT_FROM_EMAIL,
      to: [process.env.CONTACT_TO_EMAIL],
      reply_to: email,
      subject,
      text
    })
  });

  if (!res.ok) {
    const detail = await res.text();
    const err = new Error("email_failed");
    err.detail = detail.slice(0, 300);
    throw err;
  }
}

async function addToKit(email, name) {
  const key = process.env.KIT_API_KEY;
  const formId = process.env.KIT_FORM_ID;
  if (!key || !formId) return { skipped: true };

  const res = await fetch(`https://api.kit.com/v4/forms/${encodeURIComponent(formId)}/subscribers`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Kit-Api-Key": key
    },
    body: JSON.stringify({
      email_address: email,
      first_name: name
    })
  });

  if (!res.ok) {
    const detail = await res.text();
    return { ok: false, detail: detail.slice(0, 200) };
  }
  return { ok: true };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    res.status(200).json({ ok: true, configured: configured() });
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    res.status(405).json({ ok: false, error: "Method not allowed." });
    return;
  }

  const ip = clientIp(req);
  if (rateLimited(ip)) {
    res.status(429).json({ ok: false, error: "Too many messages. Wait a few minutes and try again." });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  // Honeypot: bots fill this. Pretend success.
  if (clean(body.company_website, 200)) {
    res.status(200).json({ ok: true });
    return;
  }

  const name = clean(body.name, 80);
  const email = clean(body.email, 160).toLowerCase();
  const inquiry = clean(body.inquiry, 40).toLowerCase();
  const message = String(body.message || "").trim().slice(0, 4000);
  const newsletter = Boolean(body.newsletter);

  if (name.length < 2 || !validEmail(email) || !INQUIRIES.has(inquiry) || message.length < 10) {
    res.status(400).json({ ok: false, error: "Check the form and try again." });
    return;
  }

  if (!configured()) {
    res.status(503).json({
      ok: false,
      code: "not_configured",
      error: "Contact form is not configured yet."
    });
    return;
  }

  try {
    await sendEmail({ name, email, inquiry, message });
  } catch (err) {
    console.error("contact email failed", err.detail || err.message);
    res.status(502).json({ ok: false, error: "Could not send the message. Try again or reach out on X." });
    return;
  }

  let kit = { skipped: true };
  if (newsletter) {
    try {
      kit = await addToKit(email, name);
    } catch (err) {
      kit = { ok: false };
    }
  }

  res.status(200).json({ ok: true, kit: kit.skipped ? "skipped" : kit.ok ? "added" : "failed" });
};
