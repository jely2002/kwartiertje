# Kwartiertje

Genealogy research where every claim carries a graded source. The family data lives as YAML files in a folder of its own; Kwartiertje checks it, exports it to GEDCOM and shows it in a local viewer. The viewer and messages are in Dutch.

The name plays on the *kwartierstaat* (the Dutch pedigree chart) and on *een kwartiertje*, a quarter of an hour: with an agent doing the legwork, checking a line takes about that long.

Built to be worked on together with an AI agent: compact commands to find and show records, strict checks after every edit, and a review queue where the agent asks a person to confirm a reading on a scan.

## Start a family

```bash
mkdir familie-de-vries && cd familie-de-vries
npm init -y
npm install github:<account>/kwartiertje
npx kwartiertje init --title "Familie De Vries" --root "Anna de Vries" --born 1996 --sex F --features occupations,religion
npm run check
npm start            # http://localhost:4747
```

`init` creates `data/` with the root person, `config.yaml`, a `.gitignore` that keeps scans and archive material out of git, npm scripts for every command, and a `CLAUDE.md` that imports the agent rules from `AGENTS.md`.

`--features` picks what is tracked as structured data, and can be changed later in `features:` in `config.yaml`:

- `occupations`: occupations in a fact's `value`, grouped by HISCLASS on Overzicht → Beroepen and as a map layer.
- `religion`: the church of each church register (`denomination`) and `religion` facts, with Overzicht → Religie (churches over time, mixed marriages, registers still without a church) and a map layer.

Without `--features`, init tracks neither. A folder whose `config.yaml` has no `features:` at all (made before this setting) keeps occupations on.

Commands look for the nearest folder with `data/config.yaml`; `KWARTIERTJE_DIR` points at another one.

## Commands

| Command | What it does |
|---|---|
| `kwartiertje check` | Validate all data; `--all` includes notices |
| `kwartiertje status` | Errors, open reviews and tasks, cooling hosts, and per generation how many ancestors are found and how many still have no parents; `--gen <n>` names them |
| `kwartiertje find <words> [year]` | Find people, sources and tasks, tolerant of spelling variants |
| `kwartiertje show <id> …` | A person, family, source (`Bxx`) or review question (`Vxx`) with its context |
| `kwartiertje next-id` | Next free source, task and review number |
| `kwartiertje add <what>` | Record a source (with its scans and their origin), person, fact, family, child, citation, task, branch or portrait without hand-editing YAML; checks what it changed and undoes it on an error |
| `kwartiertje set <id> <field> <value>` | Change one field (grade, read, branch, name, aka, place, date) the same safe way |
| `kwartiertje remove fact <id>` | Take one fact out, or merge a duplicate into the other with `--into`; `set` and `cite` pick one of two same-date facts with `--source` or `--n` |
| `kwartiertje task done\|drop <Rxx>` | Close a research task with its result, or fold a duplicate into another task (`--into`) |
| `kwartiertje task needs <Rxx> visit\|request\|paid\|online` | Mark a task that cannot be done online; the viewer tags it and `status` counts them |
| `kwartiertje add searched <person\|fam-id>` | Record a search that found nothing (what, which book or places, which years, and whether only an index or the register itself was searched), so it isn't repeated and the Religie page can flag parents before 1811 who are in no church book |
| `kwartiertje remove <person\|fam-id>` | Drop a duplicate person or family once nothing else names it; the file moves to `archive/removed/` |
| `kwartiertje rename <person\|fam-id> <new-id>` | Change an id, for example when the year in it turns out wrong; every reference in `data/` follows, review questions and `scans.tsv` keep the old id as history, and the change is logged in `archive/renamed.tsv` |
| `kwartiertje remove-file <Bxx> <file>` | Take a wrong scan off a source; the file and its origin row move to `archive/removed/` |
| `kwartiertje capture <Bxx>` | Add files to a source, from a path or the newest downloads, with their origin |
| `kwartiertje search <name>` | Search the Open Archieven index; `--show archive:id` prints one record with every person, role, reference and scan link; filters on place, event, role and source type |
| `kwartiertje fetch <url> <Bxx>` | Download a scan straight into a source, if the server allows scripts |
| `kwartiertje compare <side> [<side>]` | Two ancestries side by side (two partners' family folders, or two people in one): possibly the same person, the same deed, who lived in the same place at the same time, shared places and surnames. Read-only on the other folder; `start --with <folder>` shows it on a map in the viewer under Plaatsen → Samen |
| `kwartiertje scans` | Queue of scans that have to come through the browser: `want` adds one, `next` hands out the next, `capture` marks it done |
| `kwartiertje hosts` | Archive servers cooling down after rate limits, and the ones that only work in the browser; every request from every process in the folder is spaced per host |
| `kwartiertje enhance <file>` | Readable crop of a scan (also from a PDF): contrast, colour channel, strips, rotation; reports the pixel box for `ask --px` |
| `kwartiertje book` | Page map of an unindexed register: which image holds a date, and which images were already read for what |
| `kwartiertje ask <Bxx> "<question>"` | Park a question about a scan for a person to answer in the viewer |
| `kwartiertje reviews` | Open and answered review questions; `close Vxx "…"`; `--backfill` |
| `kwartiertje export` | GEDCOM 5.5.1, (possibly) living people left out |
| `kwartiertje geocode [--country nl,de]` | Look up coordinates for new places (OpenStreetMap Nominatim) and list doubtful results to check |
| `kwartiertje provenance` | Record checksum and origin of every scan in `data/scans.tsv`; `--origin <Bxx/file> <url>` corrects a mistyped origin |
| `kwartiertje start` | Viewer on port 4747 (`PORT` to change), reloads on data changes. Tabs: Overzicht (with Beroepen and Religie, per feature, and Namen: first names over time, naming after grandparents, names given twice in one family), Personen (list, person card, tree, Verband), Plaatsen (map, Samen), Bronnen, Werk (research, Controle, problems). `--with <folder>` adds another family folder, read-only, to Samen and Verband |

## Claude Code plugin

`plugin/` holds a Claude Code plugin for research with an agent; this repository is also its marketplace.

```
/plugin marketplace add jely2002/kwartiertje
/plugin install kwartiertje@kwartiertje
```

From a local checkout: `claude plugin marketplace add ../kwartiertje --scope local`, then `claude plugin install kwartiertje@kwartiertje --scope local`, in the family folder.

- **Skills:** `research` (a session with a goal and a budget that runs until the budget says stop, splitting large work over agents; its reference pages cover the time before 1811, routes through archive websites and search methods), `read-scan`, `page-book`, `process-reviews`, `compare` (overlap between two ancestries, turned into research tasks).
- **Agents:** `line-researcher` (one branch each, in parallel, archive indexes only, writes with `kwartiertje add`), `scan-fetcher` (gets scans from archives that block scripts, in a browser tab of its own) and `scan-reader` (reads scans in enhanced strips and returns text, so images stay out of the main context).
- **Mod** (`mod/`, installed separately as `kwartiertje-run@kwartiertje`): `/onderzoek <goal> [--dead-ends 3 --sources 40 --turns 25]` starts a research run that continues after every turn until the budget is used up, pauses when it is interrupted, stalls or needs you, and its state comes back after a compaction through the plugin's session start; `/kwartiertje` opens a pane with the run, review questions, tasks and cooling archives. Browser navigation to a cooling host is refused. Test with `claude plugin test mod`.
- **Hooks:** a session starts with `kwartiertje status`; shell redirects and scripts that write `data/` are refused in favour of `kwartiertje add`; every edit of a YAML file under `data/` is checked; `curl`, `wget` and WebFetch to a host that is cooling down or only works in the browser are refused.

## Evidence grades

| Grade | Meaning |
|---|---|
| A | Original scan read |
| I | Archive index; original not checked |
| S | Secondary genealogy or transcription |
| F | Family knowledge |
| H | Hypothesis |

Every fact, couple and parent-child link has its own grade and sources. Conflicting records are kept side by side. The full data model and working rules are in [AGENTS.md](AGENTS.md); JSON Schemas are in `schema/`.

## Review queue

Readings of old handwriting are provisional. When a reading matters, the agent runs `kwartiertje ask` with the scan and the region in question. In the viewer, under **Werk → Controle**, the person sees the crop, the agent's reading and the question, and answers with a click, a correction or a sharper crop (drag, paste or pick a file). Only names listed in `reviewers` in `data/config.yaml` can answer. A confirmed answer marks the source as checked by a person.
