# Issue ownership

Whenever starting work on a GitHub issue in this repository:

- Check the issue's current assignees in its owning repository.
- If nobody is assigned, assign the authenticated GitHub user to the issue before
  starting implementation. With GitHub CLI, use
  `gh issue edit <number> --repo <owner/repository> --add-assignee @me`.
- If anyone is already assigned, leave the assignments unchanged.
- Verify that the assignment succeeded. If it fails, report the error rather than
  silently continuing as though the issue was assigned.
- Self-assignment means the authenticated GitHub user, not the Copilot coding
  agent. Do not start a separate agent job just to claim an issue.
