---
name: research
description: Run a genealogy research session in a Kwartiertje family folder - trace a line or branch, find parents, fill open ends of a generation, or work through research tasks. Use when asked to research, trace, deepen or extend a branch, find ancestors, "zoek uit", "onderzoek", or continue earlier research. Sets a budget and stop rules up front, splits large work over parallel line-researcher agents, and reports once at the end.
---

# Research session

The rules in AGENTS.md (grades, never merge on name alone, keep conflicting evidence, bios) always apply. This skill adds how to run a session so it finishes on its own.

## 1. Agree the goal and the budget, then keep going

Before the first search, state in one or two lines:

- **Goal**: which people or open ends (for example "parents of the 8 open ends in generation 7 of the de Vries branch").
- **Budget**: when to stop. Default when the person gave none: stop after **3 dead ends in a row**, after **40 new sources**, or when the goal is met, whichever comes first. A dead end is an open end for which every reasonable search (spelling variants, neighbouring places, ±10 years, the partner's name) came up empty.

If the session has the tool `mcp__kwartiertje-run__run_progress` (a run started with `/onderzoek`), report every finding (`found`), dead end (`dead_end`), move to a new book, archive or page (`progress`, with `where`), anything only the person can do (`needs_person`) and the end (`done`) with it: the run keeps the score, continues after each turn by itself and stops when the budget is used up.

Then work until the budget says stop. **Do not stop after each finding to ask "shall I continue?"**. Report progress in a short line at natural points and keep going. Stop early only for something only the person can do: a captcha or login, a paid download that needs a yes, a choice between two equally strong hypotheses that changes what to research next, or a host cooling down with nothing else left to do.

## 2. Plan the open ends

`npx kwartiertje status`, then `find`/`show` the people at the frontier. List the open ends with what is known (name, year, place, spouse) and where to look. Check `npx kwartiertje book` for registers already paged, and `data/notes/` for searches that came up empty before. Do not repeat a logged negative result unless you have a new angle.

## 3. Split large work over agents

For more than ~4 independent open ends, spawn **kwartiertje:line-researcher** agents in parallel, one per branch or family group (never two on the same people). Give each a brief with:

- the open ends it owns (person ids and what is known),
- the budget for that agent,
- what it may not do: it uses the archive APIs and indexes only, no browser; it does not touch people outside its brief.

They write with `kwartiertje add` (safe in parallel) and report back what they added, what is a dead end, and **which scans need the browser**. You do the browser work yourself afterwards, one site at a time: there is only one browser, and agents sharing it break each other's tabs.

Scans that need careful reading go to a **kwartiertje:scan-reader** agent, so the images stay out of your context.

## 4. Searching

- Index first: `npx kwartiertje search "<name>" --year a-b --place …`, then `search --show archive:id` for the full record. Try spelling variants (`~name` is phonetic; patronymics; Latin or German forms of given names).
- A host that is cooling down (exit code 3) means: work on something else. Never loop or sleep-retry against it.
- Archives without an API (archieven.nl, Archion, Arkivalieronline, FamilySearch): use the browser, slowly. Record a block with `npx kwartiertje hosts cool <host> "<reason>"`.
- Unindexed registers: follow the page-book skill.

## 5. Recording

Every finding goes in through `npx kwartiertje add` (source with scan and origin first, then facts, family links and citations). Update the bios the finding touches. Log negative results where the next person will find them: `book read` for paged ranges, the person's `notes` for a failed index search ("searched openarch 1740–1770 in the parish and the two next to it: nothing").

## 6. Report once

When the budget stops you: run `npx kwartiertje check` (0 errors), then report in a few lines what is now known per open end (new people and sources, with grades), what is a dead end and why, open questions parked with `ask`, and the next best step.
