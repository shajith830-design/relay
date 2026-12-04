"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  isCrmImportReviewEnabled,
  parseCrmImportReviewWorkspaceIds
} = require("../crm-import-review");

test("CRM import review pilot is opt-in to explicit workspace IDs", () => {
  const enabledWorkspaceIds = parseCrmImportReviewWorkspaceIds("12, 34");
  assert.equal(isCrmImportReviewEnabled(enabledWorkspaceIds, 12), true);
  assert.equal(isCrmImportReviewEnabled(enabledWorkspaceIds, "34"), true);
  assert.equal(isCrmImportReviewEnabled(enabledWorkspaceIds, 56), false);
  assert.equal(parseCrmImportReviewWorkspaceIds("").size, 0);
});

test("CRM import review pilot rejects invalid or broad workspace selectors", () => {
  for (const value of ["*", "0", "-1", "1.5", "1, invalid", "9007199254740992"]) {
    assert.throws(() => parseCrmImportReviewWorkspaceIds(value), /comma-separated list of positive workspace IDs/);
  }
});
