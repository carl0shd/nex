---
"nex": patch
---

Environments now build each task from its own branch, so a change to a Dockerfile shows up in that task right away, and we remove the builds no task uses anymore.
