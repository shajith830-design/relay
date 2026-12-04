"use strict";

function parseCrmImportReviewWorkspaceIds(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return new Set();
  const ids = raw.split(",").map((item) => item.trim());
  if (ids.some((id) => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))) {
    throw new Error("CRM_IMPORT_REVIEW_WORKSPACE_IDS must be a comma-separated list of positive workspace IDs.");
  }
  return new Set(ids.map(Number));
}

function isCrmImportReviewEnabled(workspaceIds, workspaceId) {
  return workspaceIds.has(Number(workspaceId));
}

module.exports = { isCrmImportReviewEnabled, parseCrmImportReviewWorkspaceIds };
