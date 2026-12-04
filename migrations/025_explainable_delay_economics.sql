CREATE TABLE IF NOT EXISTS product_implementation_date_baselines (
  implementation_id INTEGER PRIMARY KEY
    REFERENCES product_implementations(id) ON DELETE CASCADE,
  baseline_date TEXT NOT NULL CHECK (baseline_date ~ '^\d{4}-\d{2}-\d{2}$'),
  source TEXT NOT NULL
    CHECK (source IN ('initial_creation', 'first_date_set', 'audit_history', 'rollout_snapshot')),
  captured_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  captured_by TEXT NOT NULL DEFAULT '',
  source_audit_id BIGINT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

WITH earliest_target_audit AS (
  SELECT DISTINCT ON (implementation_id)
    id AS source_audit_id,
    implementation_id,
    diff_json #>> '{after,target_launch_date}' AS baseline_date,
    actor_id AS captured_by,
    "timestamp" AS captured_at
  FROM audit_logs
  WHERE action = 'implementation.launch_plan_updated'
    AND COALESCE(diff_json #>> '{after,target_launch_date}', '') ~ '^\d{4}-\d{2}-\d{2}$'
  ORDER BY implementation_id, "timestamp", id
), baseline_candidates AS (
  SELECT
    implementation.id AS implementation_id,
    COALESCE(history.baseline_date, implementation.target_launch_date) AS baseline_date,
    CASE WHEN history.source_audit_id IS NOT NULL THEN 'audit_history' ELSE 'rollout_snapshot' END AS source,
    COALESCE(history.captured_at, CURRENT_TIMESTAMP) AS captured_at,
    COALESCE(history.captured_by, 'system:phase4-rollout') AS captured_by,
    history.source_audit_id
  FROM product_implementations implementation
  LEFT JOIN earliest_target_audit history ON history.implementation_id = implementation.id
  WHERE history.baseline_date IS NOT NULL
    OR COALESCE(implementation.target_launch_date, '') ~ '^\d{4}-\d{2}-\d{2}$'
)
INSERT INTO product_implementation_date_baselines
  (implementation_id, baseline_date, source, captured_at, captured_by, source_audit_id)
SELECT implementation_id, baseline_date, source, captured_at, captured_by, source_audit_id
FROM baseline_candidates
ON CONFLICT (implementation_id) DO NOTHING;

INSERT INTO audit_logs
  (workspace_id, implementation_id, actor_id, actor_email, ip_address, action, diff_json)
SELECT
  implementation.workspace_id,
  baseline.implementation_id,
  baseline.captured_by,
  '',
  '',
  'implementation.target_date_baseline_backfilled',
  jsonb_build_object(
    'baselineDate', baseline.baseline_date,
    'source', baseline.source,
    'capturedAt', baseline.captured_at,
    'sourceAuditId', baseline.source_audit_id,
    'originalDateVerified', baseline.source = 'audit_history'
  )
FROM product_implementation_date_baselines baseline
JOIN product_implementations implementation ON implementation.id = baseline.implementation_id
WHERE NOT EXISTS (
  SELECT 1 FROM audit_logs existing
  WHERE existing.implementation_id = baseline.implementation_id
    AND existing.action = 'implementation.target_date_baseline_backfilled'
);
