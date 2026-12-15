# Flyck skills

From the Flyck repository root, choose the command for your agent. These install both skills for your user. Check for existing folders with the same names before copying.

**Codex**

```sh
mkdir -p ~/.agents/skills
cp -R skills/flyck-inspect skills/flyck-routing ~/.agents/skills/
```

**Claude Code**

```sh
mkdir -p ~/.claude/skills
cp -R skills/flyck-inspect skills/flyck-routing ~/.claude/skills/
```

For project scope, copy the same folders to the app's `.agents/skills/` or `.claude/skills/` instead. Restart the agent in a trusted Flyck app with dependencies installed. No provider setup is needed for local inspection. The agent itself may send tool results to its model, so check its privacy settings before using private projects.

Try `$flyck-inspect Which Flyck version and routes does this app use?` in Codex or `/flyck-routing Where should I add a settings screen?` in Claude Code. Both skills work in either agent. If the installed CLI predates agent tools, use the manual checks in each skill.
