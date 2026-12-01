ALTER TABLE product_external_action_approvals
  DROP CONSTRAINT IF EXISTS product_external_action_approvals_action_type_check;

ALTER TABLE product_external_action_approvals
  ADD CONSTRAINT product_external_action_approvals_action_type_check
  CHECK (action_type IN (
    'email.send',
    'slack.send',
    'hubspot.upsert_deal',
    'jira.issue.create',
    'linear.issue.create'
  ));
