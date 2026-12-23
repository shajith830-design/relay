"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const page = readFileSync(path.join(root, "public", "pilot-lab.html"), "utf8");
const script = readFileSync(path.join(root, "public", "pilot-lab.js"), "utf8");
const server = readFileSync(path.join(root, "server.js"), "utf8");
const migration = readFileSync(path.join(root, "migrations", "029_pilot_lab.sql"), "utf8");
const worker = readFileSync(path.join(root, "cloudflare-worker.mjs"), "utf8");
const homePage = readFileSync(path.join(root, "public", "index.html"), "utf8");
const privacyPage = readFileSync(path.join(root, "public", "privacy.html"), "utf8");
const pilotAdminStart = server.indexOf('app.get("/admin/pilots"');
const pilotAdminEnd = server.indexOf('app.options("/api/inquiries"', pilotAdminStart);
const pilotAdminRoutes = server.slice(pilotAdminStart, pilotAdminEnd);

test("Pilot Lab has a public directory, shareable feedback page, and protected owner tools", () => {
  assert.match(homePage, /href="pilot-lab\.html">Pilot Lab/);
  assert.match(page, /id="pilot-list"/);
  assert.match(page, /id="feedback-form"/);
  assert.match(page, /href="\/privacy\.html"/);
  assert.match(page, /Pilot owner tools/);
  assert.match(page, /id="pilot-edit-status"/);
  assert.match(page, /integrated.*Integrated · recorded as added to Relay/s);
  assert.match(script, /Authorization: `Bearer \$\{sessionStorage\.getItem\(tokenKey\)/);
  assert.equal(
    [...pilotAdminRoutes.matchAll(/authorizeAdminRequest\(req, res, config\.ownerAdminToken, "OWNER_ADMIN_TOKEN"\)/g)].length,
    4
  );
});

test("Pilot prototypes are isolated and can’t make network requests from the preview", () => {
  assert.match(page, /sandbox="allow-scripts"/);
  assert.doesNotMatch(page, /sandbox="[^"]*allow-same-origin/);
  assert.match(script, /setAttribute\("sandbox", "allow-scripts"\)/);
  assert.match(script, /connect-src \\'none\\'/);
  assert.match(script, /default-src \\'none\\'/);
  assert.match(script, /frame\.srcdoc = prototypeDocument\(markup\)/);
  assert.doesNotMatch(script, /frame\.innerHTML\s*=/);
});

test("Pilot feedback is anonymous, rate-limited, bounded, and drafts stay private", () => {
  assert.match(migration, /status IN \('draft', 'testing', 'paused', 'integrated'\)/);
  assert.match(migration, /message TEXT NOT NULL CHECK \(length\(message\) BETWEEN 1 AND 4000\)/);
  assert.doesNotMatch(migration, /email|ip_address|user_agent/i);
  assert.match(privacyPage, /Pilot Lab experiment details and tester feedback/);
  assert.match(server, /pilotFeedbackAttempts/);
  assert.match(server, /bucket\.count >= 10/);
  assert.match(server, /WHERE pilot\.status IN \('testing', 'paused', 'integrated'\)/);
  assert.match(server, /WHERE slug = \$1 AND status = 'testing'/);
  assert.match(server, /prototypeHtml = requiredPilotText\(body\.prototypeHtml, 40000\)/);
  assert.match(server, /const status = body\.status \|\| "draft"/);
  assert.match(worker, /import pilotLabMigration from "\.\/migrations\/029_pilot_lab\.sql"/);
  assert.match(worker, /"029_pilot_lab\.sql": pilotLabMigration/);
});
