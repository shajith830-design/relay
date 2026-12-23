"use strict";

const express = require("express");
const db = require("./db");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const path = require("node:path");
const { makePasswordHash } = require("./product-auth");
const { getPlanDetails, isPlanCode, validateCustomLimits } = require("./product-plans");
const { createStarterTemplates } = require("./product-starter-templates");

/*
 * Environment variables:
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
 *   INQUIRIES_API_TOKEN
 *
 * Keep secrets private.
 */
const isProduction = process.env.NODE_ENV === "production";
const env = (name, fallback = "") => process.env[name]?.trim() || fallback;
const portValue = Number.parseInt(env("PORT", "3000"), 10);
const port = Number.isInteger(portValue) && portValue >= 1 && portValue <= 65535
 ? portValue
 : 3000;
const trustProxyHops = Number.parseInt(env("TRUST_PROXY_HOPS", "0"), 10);
if (port !== portValue) {
 console.warn(`Invalid PORT; using ${port}.`);
}
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 10) {
  throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 10.");
}

const config = {
 inquiriesApiToken: env("INQUIRIES_API_TOKEN"),
 ownerAdminToken: env("OWNER_ADMIN_TOKEN"),
 port
};

const app = express();
const customerFileUploadBuckets = new Map();
const customerFileUploadLimit = 10;
const customerFileUploadWindowMs = 60 * 60 * 1000;

app.disable("x-powered-by");
app.set("trust proxy", trustProxyHops);
app.use((_req, res, next) => {
  const headers = {
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
  };
  if (isProduction) headers["Strict-Transport-Security"] = "max-age=31536000";
  res.set(headers);
  next();
});
app.use("/api/product/customer", (req, res, next) => {
  const isCustomerFileUpload = req.method === "POST"
    && (/^\/[^/]+\/files$/.test(req.path) || /^\/[^/]+\/tasks\/\d+\/csv$/.test(req.path));
  if (isCustomerFileUpload) {
    const now = Date.now();
    const key = req.ip || "unknown";
    let bucket = customerFileUploadBuckets.get(key);
    if (!bucket || now - bucket.startedAt >= customerFileUploadWindowMs) {
      bucket = { startedAt: now, count: 0 };
      customerFileUploadBuckets.set(key, bucket);
    }
    if (bucket.count >= customerFileUploadLimit) {
      return res.status(429).json({ error: "Too many uploads. Please wait before uploading another file." });
    }
    bucket.count += 1;
    if (customerFileUploadBuckets.size > 10000) {
      for (const [ip, entry] of customerFileUploadBuckets) {
        if (now - entry.startedAt >= customerFileUploadWindowMs) customerFileUploadBuckets.delete(ip);
      }
      if (customerFileUploadBuckets.size > 10000) {
        customerFileUploadBuckets.delete(customerFileUploadBuckets.keys().next().value);
      }
    }
  }
  const parser = isCustomerFileUpload
    ? express.raw({ type: () => true, limit: "5mb" })
    : express.json({ limit: "128kb" });
  return parser(req, res, next);
});
app.use("/admin/pilots", express.json({ limit: "192kb" }));
app.use(express.json({ limit: "64kb" }));
app.use(express.urlencoded({ extended: false, limit: "16kb" }));
app.get("/product", (req, res) => {
  const query = req.originalUrl.slice("/product".length);
  return res.redirect(302, `/product.html${query}`);
});
app.get("/solutions", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "features-services.html"));
});
app.get(["/features-services", "/features-services.html"], (req, res) => {
  const suffix = req.originalUrl.slice(req.path.length);
  return res.redirect(301, `/solutions${suffix}`);
});
if (process.env.RELAY_CLOUDFLARE_WORKER !== "1") {
  app.use(express.static(path.join(__dirname, "public"), {
    etag: true,
    maxAge: isProduction ? "1h" : 0
  }));
}

require("./product-routes")(app, db, isProduction);

async function sendInquiryNotification(inquiry) {
  const notifications = [];
  const notificationEmail = process.env.INQUIRY_NOTIFICATION_EMAIL?.trim();
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const emailFrom = process.env.AUTH_EMAIL_FROM?.trim();

  if (notificationEmail && resendApiKey && emailFrom) {
    notifications.push((async () => {
      try {
        const emailUrl = process.env.NODE_ENV === "test" && process.env.AUTH_EMAIL_API_URL
          ? process.env.AUTH_EMAIL_API_URL
          : "https://api.resend.com/emails";
        const response = await fetch(emailUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: emailFrom,
            to: [notificationEmail],
            ...(inquiry.email ? { reply_to: inquiry.email } : {}),
            subject: "New Relay contact or demo inquiry",
            text: `A new ${inquiry.inquiry_type.toLowerCase()} was submitted through the Relay website.\n\nName: ${inquiry.name}\nCompany: ${inquiry.company || "Not provided"}\nWork email: ${inquiry.email || "Not provided"}${inquiry.phone ? `\nPhone: ${inquiry.phone}` : ""}\n\nMessage:\n${inquiry.message}\n\nInquiry ID: ${inquiry.id}`
          }),
          signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) {
          console.error(JSON.stringify({
            event: "inquiry_email_notification_failed",
            inquiry_id: inquiry.id,
            provider_status: response.status
          }));
          return;
        }
        console.info(JSON.stringify({ event: "inquiry_email_notification_sent", inquiry_id: inquiry.id }));
      } catch (error) {
        console.error(JSON.stringify({
          event: "inquiry_email_notification_failed",
          inquiry_id: inquiry.id,
          reason: error.name === "TimeoutError" ? "timeout" : "request_error",
          message: error.message
        }));
      }
    })());
  } else {
    console.error(JSON.stringify({
      event: "inquiry_email_notification_failed",
      inquiry_id: inquiry.id,
      reason: "email_not_configured"
    }));
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  const messageText =
    `📩 *New ${inquiry.inquiry_type}*\n\n` +
    `👤 *Name:* ${inquiry.name}\n` +
    `🏢 *Company:* ${inquiry.company || "Not provided"}\n` +
    `✉️ *Email:* ${inquiry.email || "Not provided"}\n` +
    `${inquiry.phone ? `📞 *Phone:* ${inquiry.phone}\n` : ""}` +
    `💬 *Message:* ${inquiry.message}`;

  if (botToken && chatId) notifications.push((async () => {
    try {
      const telegramUrl = process.env.NODE_ENV === "test" && process.env.TELEGRAM_API_URL
        ? process.env.TELEGRAM_API_URL
        : `https://api.telegram.org/bot${botToken}/sendMessage`;
      const response = await fetch(telegramUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: messageText
        }),
        signal: AbortSignal.timeout(10000)
      });

      const data = await response.json().catch(() => ({}));
      if (response.ok && data.ok) {
        console.info(JSON.stringify({ event: "inquiry_telegram_notification_sent", inquiry_id: inquiry.id }));
        return;
      }
      console.error(JSON.stringify({
        event: "inquiry_telegram_notification_failed",
        inquiry_id: inquiry.id,
        provider_status: response.status
      }));
    } catch (error) {
      console.error(JSON.stringify({
        event: "inquiry_telegram_notification_failed",
        inquiry_id: inquiry.id,
        reason: error.name === "TimeoutError" ? "timeout" : "request_error",
        message: error.message
      }));
    }
  })());
  await Promise.all(notifications);
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function allowInquirySubmissionCors(_req, res, next) {
  res.set({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  next();
}

const inquirySubmissionAttempts = new Map();
const pilotFeedbackAttempts = new Map();
function rateLimitInquirySubmission(req, res, next) {
  const now = Date.now();
  for (const [ip, bucket] of inquirySubmissionAttempts) {
    if (now - bucket.windowStart >= 60 * 1000) inquirySubmissionAttempts.delete(ip);
  }
  const key = req.ip || "unknown";
  const bucket = inquirySubmissionAttempts.get(key) || { count: 0, windowStart: now };
  if (bucket.count >= 5) {
    return res.status(429).json({ success: false, error: "Too many inquiries. Please try again later." });
  }
  bucket.count += 1;
  inquirySubmissionAttempts.set(key, bucket);
  return next();
}

function requiredPilotText(value, maxLength) {
  return typeof value === "string" && value.length <= maxLength && value.trim().length > 0
    ? value.trim()
    : "";
}

function pilotRequestBody(req) {
  const body = req.body;
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
}

function pilotSlug(title) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `${base || "pilot"}-${randomBytes(3).toString("hex")}`;
}

function rateLimitPilotFeedback(req, res, next) {
  res.setHeader("Cache-Control", "no-store");
  const now = Date.now();
  for (const [ip, bucket] of pilotFeedbackAttempts) {
    if (now - bucket.windowStart >= 60 * 60 * 1000) pilotFeedbackAttempts.delete(ip);
  }
  const key = req.ip || "unknown";
  const bucket = pilotFeedbackAttempts.get(key) || { count: 0, windowStart: now };
  if (bucket.count >= 10) {
    return res.status(429).json({ success: false, error: "Too many feedback submissions. Please try again later." });
  }
  bucket.count += 1;
  pilotFeedbackAttempts.set(key, bucket);
  if (pilotFeedbackAttempts.size > 10000) {
    for (const [ip, entry] of pilotFeedbackAttempts) {
      if (now - entry.windowStart >= 60 * 60 * 1000) pilotFeedbackAttempts.delete(ip);
    }
    if (pilotFeedbackAttempts.size > 10000) {
      pilotFeedbackAttempts.delete(pilotFeedbackAttempts.keys().next().value);
    }
  }
  return next();
}

app.get("/api/pilots", asyncRoute(async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const pilots = await db.database.prepare(`
    SELECT pilot.id, pilot.slug, pilot.title, pilot.problem, pilot.description,
      pilot.status, pilot.created_at, pilot.updated_at,
      COUNT(feedback.id)::INTEGER AS feedback_count
    FROM relay_pilots pilot
    LEFT JOIN relay_pilot_feedback feedback ON feedback.pilot_id = pilot.id
    WHERE pilot.status IN ('testing', 'paused', 'integrated')
    GROUP BY pilot.id
    ORDER BY pilot.updated_at DESC, pilot.id DESC
  `).all();
  return res.json({ success: true, pilots });
}));

app.get("/api/pilots/:slug", asyncRoute(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(req.params.slug)) {
    return res.status(404).json({ success: false, error: "Pilot not found." });
  }
  const pilot = await db.database.prepare(`
    SELECT id, slug, title, problem, description, status, created_at, updated_at,
      CASE WHEN status = 'testing' THEN prototype_html ELSE NULL END AS prototype_html
    FROM relay_pilots
    WHERE slug = $1 AND status IN ('testing', 'paused', 'integrated')
  `).get(req.params.slug);
  if (!pilot) return res.status(404).json({ success: false, error: "Pilot not found." });
  if (pilot.status === "testing") pilot.prototypeHtml = pilot.prototype_html;
  delete pilot.prototype_html;
  return res.json({ success: true, pilot });
}));

app.post("/api/pilots/:slug/feedback", rateLimitPilotFeedback, asyncRoute(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const body = pilotRequestBody(req);
  const feedbackType = body.feedbackType;
  const message = requiredPilotText(body.message, 4000);
  if (!["bug", "confusing", "idea", "positive"].includes(feedbackType) || !message) {
    return res.status(400).json({
      success: false,
      error: "Choose a feedback type and enter feedback (up to 4,000 characters)."
    });
  }
  const pilot = await db.database.prepare(
    "SELECT id FROM relay_pilots WHERE slug = $1 AND status = 'testing'"
  ).get(req.params.slug);
  if (!pilot) return res.status(404).json({ success: false, error: "This pilot is not accepting feedback." });
  const feedback = await db.database.prepare(`
    INSERT INTO relay_pilot_feedback (pilot_id, feedback_type, message)
    VALUES ($1, $2, $3)
    RETURNING id, created_at
  `).get(pilot.id, feedbackType, message);
  return res.status(201).json({ success: true, feedback: { id: feedback.id, createdAt: feedback.created_at } });
}));

app.get("/admin/pilots", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const pilots = await db.database.prepare(`
    SELECT pilot.id, pilot.slug, pilot.title, pilot.problem, pilot.description,
      pilot.prototype_html, pilot.status, pilot.created_at, pilot.updated_at,
      COUNT(feedback.id)::INTEGER AS feedback_count
    FROM relay_pilots pilot
    LEFT JOIN relay_pilot_feedback feedback ON feedback.pilot_id = pilot.id
    GROUP BY pilot.id
    ORDER BY pilot.updated_at DESC, pilot.id DESC
  `).all();
  return res.json({ success: true, pilots });
}));

app.get("/admin/pilots/:pilotId/feedback", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const pilotId = /^\d+$/.test(req.params.pilotId) ? Number.parseInt(req.params.pilotId, 10) : 0;
  if (!Number.isSafeInteger(pilotId) || pilotId < 1) {
    return res.status(400).json({ success: false, error: "Invalid pilot." });
  }
  const feedback = await db.database.prepare(`
    SELECT id, feedback_type, message, created_at
    FROM relay_pilot_feedback WHERE pilot_id = $1
    ORDER BY created_at DESC, id DESC
  `).all(pilotId);
  return res.json({ success: true, feedback });
}));

app.post("/admin/pilots", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const body = pilotRequestBody(req);
  const title = requiredPilotText(body.title, 120);
  const problem = requiredPilotText(body.problem, 500);
  const description = requiredPilotText(body.description, 1200);
  const prototypeHtml = requiredPilotText(body.prototypeHtml, 40000);
  const status = body.status || "draft";
  if (!title || !problem || !description || !prototypeHtml
    || !["draft", "testing", "paused", "integrated"].includes(status)) {
    return res.status(400).json({
      success: false,
      error: "Enter valid pilot details and choose Draft, Testing, Paused, or Integrated."
    });
  }
  const pilot = await db.database.prepare(`
    INSERT INTO relay_pilots (slug, title, problem, description, prototype_html, status)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id, slug, title, problem, description, prototype_html, status, created_at, updated_at
  `).get(pilotSlug(title), title, problem, description, prototypeHtml, status);
  return res.status(201).json({ success: true, pilot });
}));

app.patch("/admin/pilots/:pilotId", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const body = pilotRequestBody(req);
  const pilotId = /^\d+$/.test(req.params.pilotId) ? Number.parseInt(req.params.pilotId, 10) : 0;
  const title = requiredPilotText(body.title, 120);
  const problem = requiredPilotText(body.problem, 500);
  const description = requiredPilotText(body.description, 1200);
  const prototypeHtml = requiredPilotText(body.prototypeHtml, 40000);
  const status = body.status;
  if (!Number.isSafeInteger(pilotId) || pilotId < 1
    || !title || !problem || !description || !prototypeHtml
    || !["draft", "testing", "paused", "integrated"].includes(status)) {
    return res.status(400).json({
      success: false,
      error: "Provide valid pilot details and choose Draft, Testing, Paused, or Integrated."
    });
  }
  const pilot = await db.database.prepare(`
    UPDATE relay_pilots
    SET title = $2, problem = $3, description = $4, prototype_html = $5,
      status = $6, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1
    RETURNING id, slug, title, problem, description, prototype_html, status, created_at, updated_at
  `).get(pilotId, title, problem, description, prototypeHtml, status);
  if (!pilot) return res.status(404).json({ success: false, error: "Pilot not found." });
  return res.json({ success: true, pilot });
}));

app.options("/api/inquiries", allowInquirySubmissionCors, (_req, res) => {
  res.sendStatus(204);
});

app.post("/api/inquiries", allowInquirySubmissionCors, rateLimitInquirySubmission, asyncRoute(async (req, res) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const company = typeof req.body.company === "string" ? req.body.company.trim() : "";
  const email = typeof req.body.email === "string" ? req.body.email.trim() : "";
  const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : "";
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
  const inquiryType = typeof req.body.inquiryType === "string" ? req.body.inquiryType.trim() : "Contact inquiry";

  if (!name || name.length > 120 || !company || company.length > 160
    || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) || !message || message.length > 1500
    || !["Contact inquiry", "Sales inquiry", "Demo request"].includes(inquiryType)) {
    return res.status(400).json({
      success: false,
      error: "Provide your name, company, a valid work email, and a message (up to 1500 characters). If you add a phone number, use international format."
    });
  }

  const inquiry = await db.createInquiry({ name, company, email, phone, message, inquiryType });
  await sendInquiryNotification(inquiry);
  return res.status(201).json({ success: true, inquiry: { id: inquiry.id } });
}));

function authorizeAdminRequest(req, res, expectedToken, tokenName) {
  res.setHeader("Cache-Control", "no-store");
  if (!expectedToken) {
    console.error(`Rejected admin request: ${tokenName} is not configured.`);
    res.status(503).json({ success: false, error: "Admin access is not configured." });
    return false;
  }

  const authorization = req.get("Authorization") || "";
  const providedToken = /^Bearer\s+(.+)$/i.exec(authorization)?.[1] || "";
  const expected = Buffer.from(expectedToken);
  const provided = Buffer.from(providedToken);
  const validToken = expected.length === provided.length
    && timingSafeEqual(expected, provided);

  if (!validToken) {
    res.status(401).json({ success: false, error: "Unauthorized. Enter a valid admin token." });
    return false;
  }
  return true;
}

app.get("/inquiries", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.inquiriesApiToken, "INQUIRIES_API_TOKEN")) return;
  try {
    const inquiries = await db.getInquiries();
    return res.json({
      success: true,
      count: inquiries.length,
      inquiries
    });
  } catch (error) {
    console.error(`Error fetching inquiries: ${error.message}`);
    return res.status(500).json({ success: false, error: "Failed to retrieve inquiries" });
  }
}));

app.get("/admin/workspaces", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const workspaces = await db.database.prepare(`
    SELECT w.id, w.name, u.email AS owner_email, s.activated_at, s.expires_at, s.plan,
      s.member_limit, s.active_implementation_limit,
      CASE WHEN s.plan IN ('growth', 'custom') THEN NULL ELSE s.template_limit END AS template_limit,
      (s.expires_at > CURRENT_TIMESTAMP) AS active
    FROM product_workspace_subscriptions s
    JOIN product_workspaces w ON w.id = s.workspace_id
    JOIN product_memberships m ON m.workspace_id = w.id AND m.role = 'owner'
    JOIN product_users u ON u.id = m.user_id
    ORDER BY s.expires_at DESC, w.id DESC
  `).all();
  return res.json({ success: true, workspaces });
}));

app.post("/admin/workspaces", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const name = typeof req.body.workspaceName === "string" ? req.body.workspaceName.trim() : "";
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const planCode = req.body.plan;
  const customLimits = {
    memberLimit: req.body.memberLimit,
    activeImplementationLimit: req.body.activeImplementationLimit
  };
  if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({
      success: false,
      error: "Enter a workspace name (up to 100 characters) and a valid owner email."
    });
  }
  if (!isPlanCode(planCode) || (planCode === "custom" && !validateCustomLimits(customLimits))) {
    return res.status(400).json({
      success: false,
      error: "Choose a valid plan and enter positive whole-number custom limits."
    });
  }
  const plan = getPlanDetails(planCode, customLimits);

  const initialPassword = randomBytes(24).toString("base64url");
  const passwordHash = await makePasswordHash(initialPassword);
  try {
    const workspace = await db.database.transaction(async () => {
      const owner = await db.database.prepare(
        "INSERT INTO product_users (email, password_hash) VALUES ($1, $2) RETURNING id, email"
      ).get(email, passwordHash);
      const createdWorkspace = await db.database.prepare(
        "INSERT INTO product_workspaces (name) VALUES ($1) RETURNING id, name"
      ).get(name);
      await db.database.prepare(
        "INSERT INTO product_memberships (workspace_id, user_id, role) VALUES ($1, $2, 'owner')"
      ).run(createdWorkspace.id, owner.id);
      const subscription = await db.database.prepare(`
        INSERT INTO product_workspace_subscriptions
          (workspace_id, activated_at, expires_at, plan, member_limit, active_implementation_limit, template_limit)
        VALUES ($1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 month', $2, $3, $4, $5)
        RETURNING activated_at, expires_at, plan, member_limit, active_implementation_limit, template_limit
      `).get(
        createdWorkspace.id,
        plan.code,
        plan.memberLimit,
        plan.activeImplementationLimit,
        plan.templateLimit
      );
      await createStarterTemplates(db.database, createdWorkspace.id, owner.id, plan);
      return { ...createdWorkspace, ownerEmail: owner.email, ...subscription };
    });
    console.info(JSON.stringify({
      event: "paid_workspace_provisioned",
      workspace_id: workspace.id,
      owner_email: workspace.ownerEmail
    }));
    return res.status(201).json({ success: true, workspace, initialPassword });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        error: "An account with that email already exists. Contact Relay for help managing its workspace."
      });
    }
    throw error;
  }
}));

app.put("/admin/workspaces/:workspaceId/plan", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const workspaceId = /^\d+$/.test(req.params.workspaceId) ? Number.parseInt(req.params.workspaceId, 10) : 0;
  const planCode = req.body.plan;
  const customLimits = {
    memberLimit: req.body.memberLimit,
    activeImplementationLimit: req.body.activeImplementationLimit
  };
  if (!Number.isSafeInteger(workspaceId) || workspaceId < 1 || !isPlanCode(planCode)
    || (planCode === "custom" && !validateCustomLimits(customLimits))) {
    return res.status(400).json({
      success: false,
      error: "Choose a valid workspace, plan, and positive whole-number custom limits."
    });
  }
  const plan = getPlanDetails(planCode, customLimits);
  const updated = await db.database.transaction(async () => {
    await db.database.prepare("SELECT id FROM product_workspaces WHERE id = $1 FOR UPDATE").get(workspaceId);
    return db.database.prepare(`
      UPDATE product_workspace_subscriptions
      SET plan = $1, member_limit = $2, active_implementation_limit = $3, template_limit = $4
      WHERE workspace_id = $5
      RETURNING plan, member_limit, active_implementation_limit, template_limit
    `).get(plan.code, plan.memberLimit, plan.activeImplementationLimit, plan.templateLimit, workspaceId);
  });
  if (!updated) return res.status(404).json({ success: false, error: "Paid workspace not found." });
  console.info(JSON.stringify({ event: "paid_workspace_plan_changed", workspace_id: workspaceId, plan: plan.code }));
  return res.json({ success: true, plan: updated });
}));

app.get("/admin/workspaces/:workspaceId/founding50/benefits", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const workspaceId = /^\d+$/.test(req.params.workspaceId) ? Number.parseInt(req.params.workspaceId, 10) : 0;
  if (!Number.isSafeInteger(workspaceId) || workspaceId < 1) {
    return res.status(400).json({ success: false, error: "Invalid workspace." });
  }
  const beta = await db.database.prepare(`
    SELECT participant_name, company_name, discovery_source, registered_at, status,
      selected_plan, spotlight_approved_at
    FROM product_founding50_workspaces WHERE workspace_id = $1
  `).get(workspaceId);
  if (!beta) return res.status(404).json({ success: false, error: "Founding 50 workspace not found." });
  const benefits = await db.database.prepare(`
    SELECT benefit_key, delivered_at
    FROM product_founding50_benefits WHERE workspace_id = $1 ORDER BY benefit_key
  `).all(workspaceId);
  return res.json({ success: true, beta, benefits });
}));

app.patch("/admin/workspaces/:workspaceId/founding50/benefits/:benefitKey", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const workspaceId = /^\d+$/.test(req.params.workspaceId) ? Number.parseInt(req.params.workspaceId, 10) : 0;
  const benefitKey = req.params.benefitKey;
  const eligibleBenefits = new Set([
    "onboarding_audit",
    "workflow_template",
    "improvement_report",
    "founding_recognition",
    "social_spotlight",
    "member_certificate"
  ]);
  if (!Number.isSafeInteger(workspaceId) || workspaceId < 1 || !eligibleBenefits.has(benefitKey)) {
    return res.status(400).json({ success: false, error: "Choose a valid Founding 50 workspace and benefit." });
  }
  const delivered = req.body.delivered === true;
  const benefit = await db.database.prepare(`
    UPDATE product_founding50_benefits benefit
    SET delivered_at = CASE WHEN $3 THEN COALESCE(benefit.delivered_at, CURRENT_TIMESTAMP) ELSE NULL END
    FROM product_founding50_workspaces beta
    JOIN product_workspace_subscriptions subscription ON subscription.workspace_id = beta.workspace_id
    WHERE benefit.workspace_id = $1 AND benefit.benefit_key = $2
      AND beta.workspace_id = benefit.workspace_id
      AND subscription.expires_at <= CURRENT_TIMESTAMP
      AND beta.status <> 'suspended'
      AND ($2 <> 'social_spotlight' OR beta.spotlight_approved_at IS NOT NULL OR NOT $3)
    RETURNING benefit.benefit_key, benefit.delivered_at
  `).get(workspaceId, benefitKey, delivered);
  if (!benefit) {
    return res.status(409).json({
      success: false,
      error: benefitKey === "social_spotlight" && delivered
        ? "The participant has not approved the website and social media spotlight."
        : "This benefit is unavailable before the 60-day beta ends."
    });
  }
  return res.json({ success: true, benefit });
}));

app.post("/admin/workspaces/:workspaceId/renew", asyncRoute(async (req, res) => {
  if (!authorizeAdminRequest(req, res, config.ownerAdminToken, "OWNER_ADMIN_TOKEN")) return;
  const workspaceIdValue = req.params.workspaceId;
  const workspaceId = /^\d+$/.test(workspaceIdValue) ? Number.parseInt(workspaceIdValue, 10) : 0;
  if (!Number.isSafeInteger(workspaceId) || workspaceId < 1) {
    return res.status(400).json({ success: false, error: "Invalid workspace." });
  }
  const renewed = await db.database.transaction(async () => {
    const subscription = await db.database.prepare(`
      UPDATE product_workspace_subscriptions
      SET expires_at = GREATEST(expires_at, CURRENT_TIMESTAMP) + INTERVAL '1 month'
      WHERE workspace_id = $1
      RETURNING expires_at
    `).get(workspaceId);
    if (!subscription) return null;
    await db.database.prepare(`
      UPDATE product_founding50_workspaces SET status = 'converted'
      WHERE workspace_id = $1 AND status = 'conversion_requested'
    `).run(workspaceId);
    return subscription;
  });
  if (!renewed) return res.status(404).json({ success: false, error: "Paid workspace not found." });
  console.info(JSON.stringify({ event: "paid_workspace_renewed", workspace_id: workspaceId }));
  return res.json({ success: true, expiresAt: renewed.expires_at });
}));

app.get(["/health", "/healthz"], asyncRoute(async (_req, res) => {
  try {
    await db.ready;
    await db.database.prepare("SELECT 1").get();
    return res.status(200).json({ status: "ok", database: "ok" });
  } catch (error) {
    console.error(JSON.stringify({ event: "health_check_failed", message: error.message }));
    return res.status(503).json({ status: "unavailable", database: "unavailable" });
  }
}));

app.use((error, _req, res, _next) => {
  if (res.headersSent) {
    return;
  }
  console.error(JSON.stringify({
    event: "request_failed",
    message: error.message,
    status: error.status || 500
  }));
  res.status(error.status && error.status < 500 ? error.status : 500).send("Internal server error");
});

if (require.main === module) {
  db.ready.then(() => {
    const server = app.listen(config.port, () => {
      console.info(`Relay Automation server listening on port ${config.port}.`);
    });

    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.on(signal, () => {
        server.close(async (error) => {
          if (error) {
            console.error(`Failed to shut down cleanly: ${error.message}`);
            process.exit(1);
          }
          await db.close();
          process.exit(0);
        });
      });
    }
  }).catch((error) => {
    console.error(`Relay could not initialize its database: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = app;