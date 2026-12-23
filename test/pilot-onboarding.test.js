"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

test("sales-to-onboarding pilot covers handoff, activation planning, guides, and support", () => {
  const root = path.join(__dirname, "..");
  const page = readFileSync(path.join(root, "public/pilot-onboarding.html"), "utf8");
  const script = readFileSync(path.join(root, "public/pilot-onboarding.js"), "utf8");
  const routes = readFileSync(path.join(root, "product-routes.js"), "utf8");

  assert.match(page, /Sales-to-Onboarding/);
  assert.match(script, /Onboarding problems to solve/);
  assert.match(script, /Outcomes to document and achieve/);
  assert.match(script, /Generate activation plan/);
  assert.match(script, /Micro-guide builder/);
  assert.match(script, /Exact stuck point/);
  assert.match(page, /Customer Magic Link/);
  assert.match(routes, /pilot_onboarding_enabled/);
});
