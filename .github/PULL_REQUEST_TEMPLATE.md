## What changed

<!-- A short summary, and why. Link the issue if there is one: Fixes #123 -->

## How to test

<!-- Steps or the checks you ran. For UI changes, a screenshot helps. -->

## Checklist

- [ ] Tests pass: `python3 test/run_tests.py` and `python3 test/mcp_bridge_check.py` (or they are not affected)
- [ ] Added or updated a test for the behaviour changed
- [ ] No API keys, tokens, private page content or chat history in the diff
- [ ] Page content is still treated as untrusted; approvals, risky-action checks and the blocklist still apply
- [ ] Docs updated if users will notice (README, PRIVACY, CHANGELOG)
