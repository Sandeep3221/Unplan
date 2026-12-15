# Launch checklist

## Decision — NO-GO for public launch

Local and isolated checks establish build and regression readiness. Public launch requires independent staging and operational evidence.

| Release gate | Status | Evidence required |
| --- | --- | --- |
| No unresolved critical security defects | OPEN | The configured database password and frontend cookie secret match Git-history values. Rotate or revoke both, validate replacements and coordinate history remediation. |
| No unresolved high-priority authorization or privacy defects | OPEN | Staging checks of access revocation, suspended sessions and protected media. Verify older Realtime capabilities have expired and the service accepts and updates the new query shapes. |
| Privileged session assurance | OPEN | Verified server-enforced staff MFA or equivalent and direct API bypass tests. Managed Neon Auth currently lacks the documented two-factor plugin. [Neon plugins](https://neon.com/docs/auth/guides/plugins) |
| Core workflows, reporting, moderation and appeals | OPEN | Authenticated browser evidence for the isolated staging cases in E2E_TEST_PLAN.md. |
| Auth, PostgreSQL, Object Storage and Realtime | OPEN | Live checks recorded separately for WSS and polling. Read-only PostgreSQL, JWKS, bucket HEAD and WSS snapshot probes passed. Authenticated workflows, delivery, renewal and revocation remain open. |
| Background notification processing | OPEN | Continuous worker, verified restart recovery, reminder replacement, metrics and safe delivery failure behavior. |
| Production config, reviewed migrations and rollback | OPEN | Host settings, TLS, worker continuity and migration rehearsal. Phase 9 requires no new schema migration. |
| Backup, recovery and error monitoring | OPEN | Verified restore drill and received test alerts. Confirm storage inventory and permissions. |
| Privacy policy, terms, retention and user deletion | OPEN | Published and reviewed policies, documented moderation retention, and a verified deletion process. |

## Post-launch candidates

- Measure representative query plans and add indexes only if supported by evidence.
- Review deep inbox offset costs and revisit bounded pagination when representative data is available.
- Extend accessibility coverage beyond the focused browser checks and run on mobile Safari hardware.
- Automate more of the dedicated staging workflow once fixtures and email verification are available.

## Phase 10 handoff

Close the gates in order of risk. Resolve staff assurance and historic credential status first. Then run the dedicated staging plan and record redacted evidence, rehearse recovery and authorize production only after mandatory gates close.
