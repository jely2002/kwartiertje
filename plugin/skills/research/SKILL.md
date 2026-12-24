---
name: research
description: Run a genealogy research session in a Kwartiertje family folder - trace a line or branch, find parents, fill open ends of a generation, or work through research tasks. Use when asked to research, trace, deepen or extend a branch, find ancestors, "zoek uit", "onderzoek", or continue earlier research. Sets a budget and stop rules up front, builds the line from indexes with parallel line-researcher agents, then gets and reads the scans in a browser pass, and reports once at the end.
---

# Research session

The rules in AGENTS.md (grades, never merge on name alone, keep conflicting evidence, bios) always apply. This skill adds how to run a session so it finishes on its own.

## 1. Agree the goal and the budget, then keep going

Before the first search, state in one or two lines:

- **Goal**: which people or open ends (for example "parents of the 8 open ends in generation 7 on the mother's side").
- **Budget**: when to stop. Default when the person gave none: stop after **3 dead ends in a row**, after **40 new sources**, or when the goal is met, whichever comes first. "Up to 100 sources" means 100 in total, for you and all agents together, never 100 per agent. An end time the person gave ("until six") is a limit too. A dead end is an open end for which every reasonable search (spelling variants, neighbouring places, ±10 years, the partner's name) came up empty.

If the session has the tool `mcp__kwartiertje-run__run_progress` (a run started with `/onderzoek`), report every finding (`found`), dead end (`dead_end`), move to a new book, archive or page (`progress`, with `where`), anything only the person can do (`needs_person`) and the end (`done`) with it: the run keeps the score, continues after each turn by itself and stops when the budget is used up.

Without a run, set the same limits yourself before the first search: `npx kwartiertje budget start --sources <n> [--until HH:MM]`. Either way `add source` counts for everyone, prints what is left and refuses when the total is reached; what you find after that goes in as leads. Only the person raises a budget. When the work is reported, `npx kwartiertje budget stop`.

Then work until the budget says stop. **Do not stop after each finding to ask "shall I continue?"**. Report progress in a short line at natural points and keep going. Stop early only for something only the person can do: a captcha or login, a paid download that needs a yes, a choice between two equally strong hypotheses that changes what to research next, a host cooling down with nothing else left to do, a person who may still be alive, or a record that is still closed by law (see 5b). A blocked script is not a reason to stop: the scan goes on the browser list.

## 2. Plan the open ends

Start with `npx kwartiertje task leads`: index hits an earlier round found but did not turn into sources. They are the cheapest progress there is; give them to the researchers first.

`npx kwartiertje status` (it shows per generation how many ancestors are found and how many have no parents yet; `status --gen <n>` names them), then `find`/`show` the people at the frontier. List the open ends with what is known (name, year, place, spouse) and where to look. Check `npx kwartiertje book` for registers already paged, the people's `searched` lists (`show <id>`) and `data/notes/` for searches that came up empty before. Do not repeat a logged negative result unless you have a new angle.

## 3. Pass one: the line from indexes

Build the line fast from indexes first: births, marriages and deaths from `npx kwartiertje search`, recorded as sources with `read: I` (`add source --from <archive:id>` makes one from an index record, scan included) and facts with grade I. This shows quickly where the line goes and which records matter.

For more than ~4 independent open ends, spawn **kwartiertje:line-researcher** agents in parallel, one per branch or family group (never two on the same people). Give each a brief with:

- the open ends it owns (person ids and what is known),
- its share of the budget as a number of **new** sources (`npx kwartiertje budget` says how many are left; the shares add up to that, also counting what the scan pass may need), and the end time if there is one,
- that index hits it finds after its budget is used go in as leads (`add lead`), which do not count against the budget, never only in notes,
- what it may not do: indexes and APIs only, no browser; it does not touch people outside its brief.

They write with `kwartiertje add` and `set` (safe in parallel), put every scan they cannot fetch on the scan queue (`kwartiertje scans want`), and report what they added and what is a dead end. While they run, wait for their reports: do not start the same searches yourself, and do not cut them short because of a budget guess; the run tells you what is left. When they report, check the claims your next step builds on: open the record (`search --show`) and check names, roles and date before you send another agent further up that line.

## 4. Pass two: the scans

The scans are the valuable part: they confirm the index, correct it, and often name parents, ages and witnesses the index leaves out. Do this pass every session, not "if there is time".

- The scan queue (`npx kwartiertje scans`) holds what the researchers could not fetch; add your own sources with `read: I` that have a scan with `scans want`. No scan in the index and none seen on the site: do not queue it. It survives between sessions: leftovers from an earlier run are part of this pass.
- Scans from IIIF and Memorix servers: `npx kwartiertje fetch <url> <Bxx>` (no browser needed).
- Everything else goes through the browser, and blocks there are expected. `npx kwartiertje hosts` lists the browser-only hosts; do not try curl or WebFetch on them first. Start one **kwartiertje:scan-fetcher** agent on the queue (it works in a tab of its own, host by host), or work the queue yourself with `scans next`. Name in its brief the sites it may use through the person's own account (from the family folder's CLAUDE.md or what the person said in this session); without that it leaves them for the person. Only one browser agent at a time: clicks and screenshots go to the visible tab, so two would get in each other's way.
- Then hand the files to a **kwartiertje:scan-reader** agent (several in parallel is fine), and record what it read: a few readings yourself with `add reading <Bxx> --grade A --stdin`, more than that through one **kwartiertje:recorder** agent that gets the readers' reports. Do not fork yourself for this: a fork carries your whole conversation along and costs more than the reading did. Raise grades only where the reading supports it, one fact at a time with `set … grade A --type …`, never in bulk.

## 5. Searching

- Index first: `npx kwartiertje search "<name>" --year a-b --place …`, then `search --show archive:id` for the full record. Try spelling variants (`~name` is phonetic; patronymics; Latin or German forms of given names).
- A host that is cooling down (exit code 3) means: work on something else. Exit code 4 means browser-only: put it on the scan list. Never loop or sleep-retry.
- With the `religion` feature on, check the family's church first (Overzicht → Religie, or the `denomination` of the books their other records are in) and search that church's register; for a mixed couple, search both. A baptism missing from the hervormd book is often in the RK, Lutheran or Mennonite one.
- Unindexed registers: follow the page-book skill, and record what was read with `book … read`, also when nothing was found. Before you send an agent to page through a book, check whether the whole book can be downloaded (page-book step 0), and do not write "read in the viewer" in its brief when a download may exist. When a book agent comes back with a captcha, change the method; do not send a second agent to page the same book more slowly.
- How to get through specific archive websites (Open Archieven filters, archieven.nl parameters, FamilySearch catalogue, Archion, Arkivalieronline, Memorix and IIIF scans): [archives.md](archives.md).
- When the usual searches find nothing (partner role, women under another name, index traps, the documents list of a marriage act, children born outside marriage, foreign origins, record groups that are easy to forget), and for checking the direct line: [methods.md](methods.md).

## 5a. Before 1811

Once the open ends lie before the civil records (their children born before about 1830), read [before-1811.md](before-1811.md) first: finish their civil records (own death record, marriage supplements) before the church books, find out which registers exist and which are indexed, record searches with `--depth index` or `register`, and link a baptism only on two independent agreeing points after ruling out the other candidates.

## 5b. Side lines when the direct line is stuck

Records of an ancestor's relatives often say what the ancestor's own record leaves out, especially before civil registration: a baptism that names only the father, a burial without parents, a marriage without a place of origin. When an open end's own baptism, marriage and burial searches are logged in its `searched` list and came up empty, or the records found do not name the parents or the origin, research the people around it before calling it a dead end:

- **Siblings**: other children of the same parents in the same register. Their marriages often give the parents, an age or the place of origin; their burials can give the parents.
- **The parents' burials and estates**: burial records (Danish and German ones especially) and estate settlements (skifte, Nachlass, boedelscheiding) often list every living child, with ages and where they live.
- **Godparents and witnesses** at the baptisms and the marriage: often grandparents, aunts and uncles, which ties the family to a place and a generation.
- **The partner's family**, remarriages, and notarial deeds that name the couple.

Keep it narrow. Every side-line search answers one question about one open end; write the question down (`add task` or the run note) before you start. Record the relatives you need as people with the family link and the ancestor's branch, and stop there: do not follow their descendants or their own ancestry. Side-line sources count against the budget like any other. Log the side-line searches that found nothing with `add searched` on the ancestor's family (`--for other --depth … --note "siblings' marriages …"`).

**Ask the person before going on**, with `needs_person` in a run (the run pauses and they get a notification) or as a question in the report:

- **Someone who may be alive**: born less than 100 years ago with no death found, or the trail leads to people born after about 1925. Do not add them from an index on your own: the person decides whether to record them, and may know the answer from the family.
- **A record still closed by law**: Dutch civil records are public after 100 years for births, 75 for marriages and 50 for deaths; other countries have their own periods (Germany: 110, 80 and 30 years). When the record you need is inside that period, name the record, its year and the archive, and ask: the person can request it as a relative or knows someone who can.


## 6. Recording

Every finding goes in through `npx kwartiertje add` (source with scan and origin first, with `--denomination` for a church register when the `religion` feature is on, then facts, family links and citations, including the occupation each record gives for everyone in it who is in the tree and, from a population register, their religion, for the features that are on); single fields through `npx kwartiertje set`; a wrong scan off a source with `npx kwartiertje remove-file`. Never write `data/` with sed, perl, redirects or scripts, and never predict an id: use the `id: …` line the command prints. Update the bios the finding touches. Log negative results where the next person will find them: `book read` for paged ranges, `add searched <person|fam-id> --for baptism|marriage|burial|children --where … --years … --depth index|register` for a baptism, marriage, burial or children's baptisms that is not there, the person's `notes` for other failed searches ("searched openarch 1740–1770 in the parish and the two next to it: nothing").

## 7. Report once

When the budget stops you: wait for running agents to report, run `npx kwartiertje check` (0 errors), then write one report:

- per open end: what is now known (new people and sources, with grades);
- dead ends and what was searched;
- **notable finds**: two to five things from this session that say how the family lived or are simply interesting, with their source (a VOC voyage, a farm or house name, a rich or pro deo marriage, an unusual cause of death, someone who could sign when the rest made a mark, a move abroad, a family relation between people who seemed unrelated). Ask the researchers and readers for these in their briefs;
- **still on the scan queue**: what `npx kwartiertje scans` lists as waiting or waiting for the person, with the reason;
- **open warnings** from `check` that need the person, such as "possibly living" people (to set `living`) and facts without a source;
- review questions parked with `ask` (run `npx kwartiertje reviews` first: do not call a reading unconfirmed that the person already answered);
- people who may be alive and records still closed by law that need the person (5b);
- the next steps, merged from all researchers, best first.
