# GitHub settings for the repository owner

**NOT RUN.** Apply and independently verify these controls in the repository. No settings were changed in this review.

- [ ] Protect main and release branches. Require pull requests, two independent approvals including code owners for payment, custody and workflow changes, fresh reviews after new commits, resolved discussions and up-to-date checks.
- [ ] Require signed commits. Disable force pushes, branch deletion and administrator bypass. Restrict creation and movement of release tags. Keep the original annotated tag fixed.
- [ ] Require the Phase 1 and review jobs by their actual names after confirming they run on pull requests. Include CodeQL, lock verification, offline tests, secrets checks, image and isolation checks. Verify the precise commit before accepting any result.
- [ ] Enable secret scanning and push protection. Restrict bypass, review alerts and rehearse revocation without pasting credentials into an issue.
- [ ] Enable private vulnerability reporting and verify the private intake path with maintainers. Keep disclosure instructions in SECURITY.md current.
- [ ] Enable Dependabot alerts and security updates. Review npm, Docker and GitHub Actions update coverage and require normal review for dependency changes.
- [ ] Limit Actions to reviewed actions pinned to full commit IDs. Use read-only default permissions, scoped job permissions, fork approval and separate protected environments. Disable unneeded write, publication and identity-token grants.
- [ ] Test a denied direct update and a denied unreviewed change on a disposable branch. Keep sanitized dated evidence with the reviewer and the exact commit. Record unavailable controls as BLOCKED.
