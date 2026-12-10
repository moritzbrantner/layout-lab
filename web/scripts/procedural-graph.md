# Export a procedural workflow as OBJ

Save the workflow JSON from the Layout Lab composer. With the web dependencies installed, run this from the Layout Lab root.

```sh
bun web/scripts/run-procedural-graph.ts workshop.workflow.json workshop.obj
```

A workflow with one Geometry Output uses that node by default. For multiple outputs, pass `--output` with the exact node label or ID. Use the ID when labels repeat. The command lists available outputs if selection fails.

```sh
bun web/scripts/run-procedural-graph.ts workshop.workflow.json shell.obj --output 'Building shell'
```

The command evaluates the saved graph and exports the selected geometry in metres with Y up. The destination directory must exist. If the run fails, the command prints diagnostics to standard error, exits nonzero, and leaves an existing OBJ intact.
