---
description: Default working directory constraint for all tasks
---

# Default Project Directory

- Always work in `/home/FOBS-TV-apk` for all file edits, searches, and terminal commands unless the user explicitly specifies a different directory or active workspace.

# Git Push Guardrail

- Never stage, commit, or push `data/*.json` files in `/home/FOBS-TV-apk`.
- Even when asked to push, only stage, commit, and push the specific code files that were edited.
