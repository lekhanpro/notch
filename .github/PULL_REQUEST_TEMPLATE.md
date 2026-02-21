## Summary

<!-- Describe what this PR does and why. Link to the relevant issue if applicable. -->

Closes #

## Type of Change

- [ ] Bug fix (non-breaking change that fixes an issue)
- [ ] New feature (non-breaking change that adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] Refactoring (no functional changes)
- [ ] Documentation update
- [ ] Infrastructure / CI change
- [ ] Database migration

## Changes Made

<!-- List the specific changes made in this PR -->

-
-
-

## Screenshots / Recordings

<!-- If applicable, add screenshots or screen recordings to help explain your changes -->

## Checklist

### General

- [ ] My code follows the project's style guidelines
- [ ] I have performed a self-review of my code
- [ ] I have added comments in hard-to-understand areas
- [ ] I have updated the documentation accordingly
- [ ] My changes generate no new warnings
- [ ] No `TODO` or `FIXME` without a linked issue number

### Testing

- [ ] I have added unit tests that prove my fix/feature works
- [ ] I have added integration tests where applicable
- [ ] New and existing unit tests pass locally
- [ ] Code coverage for new code is at least 80%

### Security & Tenant Isolation

- [ ] Tenant isolation has been verified (data does not leak across workspaces)
- [ ] RLS policies are added/updated for any new tenant-scoped tables
- [ ] RBAC permissions are enforced server-side for any new endpoints
- [ ] No secrets, tokens, or credentials are committed in this PR
- [ ] Input validation is present for all new request handlers

### Data & Migrations

- [ ] Database migrations are reversible (down migration exists)
- [ ] Migrations have been tested against a copy of staging data
- [ ] Audit log entries are emitted for all new mutations
- [ ] No breaking changes to existing API contracts (or versioned appropriately)

### Performance

- [ ] New queries have been analyzed with EXPLAIN and have appropriate indexes
- [ ] No N+1 query patterns introduced
- [ ] API response time is within SLA (p95 < 200ms reads, < 500ms writes)

## Deployment Notes

<!-- Any special deployment steps, feature flags, or environment variable changes needed? -->

None.

## Reviewer Notes

<!-- Anything specific you want reviewers to focus on? -->
