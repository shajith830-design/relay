# Phase 0: safeguards and baseline

**Reviewed:** 2026-12-04
**Scope:** Repository and existing documentation review only. No schema, application behavior, or customer data was changed or inspected.

## Executive summary

Relay already supports implementation templates and tasks, a customer portal, workspace roles, audit logs, external-action approvals, and HubSpot/Salesforce integrations. Some external actions require an administrator's approval, but CRM imports currently create Relay implementation work automatically when a configured Closed Won record is synchronized. The approval queue does not approve or reject that work creation.

The codebase does not provide an empirical baseline for customer setup duration or friction. It can report aggregate operational counts (such as blocked/overdue tasks, missing information, pending approvals, and failed syncs/deliveries), but these are not historical measurements of setup effort, and no production or customer-data query was made for this review.

## Existing capabilities and safeguards

| Area | Existing behavior and safeguard |
| --- | --- |
| Customer work | Workspaces use templates to create implementations, tasks, dependencies, and required-information records. Task visibility is explicit: only tasks marked customer-visible are shown in the customer portal. See `product-routes.js` and `DEPLOYMENT.md`. |
| Customer access | Portal access uses expiring personal links/contact tokens. Invitations and task-delegation emails are queued for workspace-admin approval; delivery activates or updates the invitation only after approval. Access can be revoked. See `product-routes.js`, migrations `006_customer_portal_notifications_integrations.sql`, `020_external_action_approvals.sql`, and `021_pending_customer_invitation_tokens.sql`. |
| Roles and audit | Workspace capabilities restrict administration and approval actions. Audit records capture administrative and integration actions. See `product-authorization.js`, `product-routes.js`, and migration `013_phase1_critical_path_change_orders_delegation.sql`. |
| External actions | Outbound email, Slack, and HubSpot upsert actions use the external-action approval queue. An approved action is processed asynchronously; pending or rejected actions are not delivered. See `product-routes.js` and migration `020_external_action_approvals.sql`. |
| Operational visibility | The operations snapshot can count active implementations, open/blocked/overdue tasks, missing required information, pending approvals, failed integration syncs, and failed deliveries. It is an aggregate snapshot, not an outcome or effort-tracking system. See `public/operations-report.js` and `product-routes.js`. |

## Integration behavior and live-data touchpoints

### HubSpot

- A workspace admin connects OAuth and configures one pipeline, a Closed Won stage, and a Relay template. The feature is available on Growth and Custom plans.
- The scheduled processor checks the configured pipeline/stage, reads matching deal details and an associated contact's name, company, and email, and creates a Relay implementation from the selected template.
- A source-deal import record and audit event support per-workspace/per-deal duplicate detection. Reprocessing an already imported deal is intended to avoid another implementation.
- If an associated contact email and email-provider configuration are present, Relay stages a customer portal invitation for administrator approval. **The implementation and tasks have already been created before this invitation approval.**
- Relay's separate outbound HubSpot implementation update is an external action that requires approval. Disconnecting HubSpot stops future integration processing; no one-click rollback for already-created implementation work was identified in the reviewed flow.

### Salesforce

- A workspace admin connects OAuth and maps Salesforce product SKUs to Relay templates. The feature is available on Custom plans.
- The scheduled processor checks newly changed Closed Won opportunities, reads the opportunity/account/product/contact data needed for the mapping, composes mapped templates, and creates one Relay implementation with tasks and requirements.
- A per-workspace/opportunity import record and database key support duplicate detection. Failed imports are recorded and may be retried after mapping/data issues are corrected.
- If a primary contact email and email-provider configuration are present, Relay stages a customer portal invitation for administrator approval. **As with HubSpot, this approval gates the invitation email, not implementation/task creation.**
- Salesforce import is read-oriented in the reviewed onboarding path; no write-back to the Salesforce opportunity was identified. Disconnecting Salesforce stops future processing but does not remove already-created Relay work.

### Other relevant automatic or approval-gated actions

- An administrator can request a manual integration sync; the route is rate-limited. The scheduled event processor also runs integration work on its configured cadence (deployment documentation describes a five-minute processor).
- Jira/Linear issue creation and outbound notification actions use external-action approval flows. Status polling can update linked Relay task status.
- Portal-visible content and access are controlled separately from internal work. Avoid treating "invitation approval required" as equivalent to "customer work approval required."

## Setup-effort and friction baseline

**Empirical setup duration:** unavailable in the reviewed repository data. The product records integration configuration/sync timestamps and errors, but does not record a complete setup-start/setup-finish duration or a customer friction measure.

**Existing measurable operational signals:** aggregate counts for open, blocked, and overdue tasks; implementations missing required information; pending approvals; failed syncs; and failed deliveries. These can indicate current operational friction when an authorized workspace operator captures a snapshot, but they do not establish cause, time-to-setup, or a historical customer baseline.

**Observable configuration steps (not time estimates):**

- HubSpot: OAuth connection, pipeline selection, Closed Won stage selection, template selection, and provider/scheduled-processor availability.
- Salesforce: OAuth connection, product-catalog access, SKU-to-template mapping, and provider/scheduled-processor availability.
- For either integration, test accounts, CRM permissions, the email provider, and an appropriate Relay plan may be prerequisites. No durations are inferred because none are measured.

No production database, real-customer record, secret, or provider account was inspected to fill these gaps. Any numeric baseline should be captured by an authorized operator from an explicitly selected, appropriately scoped workspace; demo/sample values should be labeled as synthetic.

## Phase 2 safety gates

Before expanding or describing the reviewable setup-draft flow as fully verified:

1. Exercise HubSpot and Salesforce separately with controlled test integrations and fictional CRM records.
2. Verify initial import, replay, concurrent/repeated processing, failed-import retry, changed mapping/template, and disconnect behavior. Confirm each source record produces at most one intended draft/work item.
3. Verify that no implementation/tasks become active and no invitation/customer message is sent before the intended human approval.
4. Confirm the draft displays its source CRM facts and template/mapping, and define exactly which facts are copied.
5. Test rejection, correction, and rollback for both the draft and any already-created work; document what remains after disconnect or rejection.
6. Confirm audit events identify the source record, reviewer, decision, and activation/delivery outcome without exposing credentials or unnecessary customer data.

Phase 2 implementation now adds an explicit-workspace allowlist, persistent deduplicated drafts, admin review/activation/rejection, source/template snapshots, audit events, and separate invitation approval. Mocked HubSpot and Salesforce end-to-end coverage has been added in `test/product.test.js`, including legacy-mode replay deduplication, pilot drafts, no work or invitation before approval, rollback by removing the allowlist, approve/reject, and separate invitation approval. A focused client test checks that review cards show CRM/template facts and escape untrusted source text. The CRM end-to-end test is currently skipped because `RELAY_TEST_DATABASE_URL` is unset; no live CRM account was contacted. Therefore the mocked integration paths and migration are not yet runtime-verified. Additional controlled coverage is still needed for concurrency, failed-import retry, changed mappings/templates, and disconnect behavior before expanding the pilot.

## Evidence reviewed

- `DEPLOYMENT.md` — integration setup, processing cadence, plan/permission notes, and operational limits.
- `product-routes.js` — OAuth/configuration routes, CRM polling/import logic, deduplication, invitation approvals, manual sync, event processing, and audit records.
- `enterprise-integrations.js` and `test/enterprise-integrations.test.js` — Salesforce template composition and utility-level integration tests.
- `migrations/018_enterprise_integrations.sql` — Salesforce mappings/import records and integration metadata.
- `migrations/020_external_action_approvals.sql` and `migrations/021_pending_customer_invitation_tokens.sql` — external-action approvals and staged invitation tokens.
- `public/operations-report.js` — available aggregate snapshot metrics and their limits.
- `test/product.test.js` — selected workspace approval and customer-invitation behavior tests.
