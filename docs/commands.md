# Commands

Run them as `npx kwartiertje <command>` from a family folder. Commands look for the nearest folder with `data/config.yaml`; `KWARTIERTJE_DIR` points at another one. Each command prints its options when run without arguments (`npx kwartiertje add`).

| Command | What it does |
|---|---|
| `kwartiertje check` | Validate all data; `--all` includes notices |
| `kwartiertje status` | Errors, open reviews and tasks, cooling hosts, and per generation how many ancestors are found and how many still have no parents; `--gen <n>` names them |
| `kwartiertje find <words> [year]` | Find people, sources and tasks, tolerant of spelling variants |
| `kwartiertje show <id> …` | A person, family, source (`Bxx`) or review question (`Vxx`) with its context |
| `kwartiertje next-id` | Next free source, task and review number |
| `kwartiertje add <what>` | Record a source (with its scans and their origin), person, fact, family, child, citation, task, branch or portrait without hand-editing YAML; checks what it changed and undoes it on an error |
| `kwartiertje add source --from <archive:id>` | Make a source from an Open Archieven record: title, kind, date, place, church, reference and a summary of everyone in it, with the scan fetched or put on the browser queue. Refuses a record that is already a source |
| `kwartiertje set <id> <field> <value>` | Change one field (grade, read, branch, name, aka, place, date) the same safe way |
| `kwartiertje set <id> bio\|notes\|summary --stdin` | Replace a long text, or add a paragraph with `--append`; the old text goes to `archive/removed/texts.yaml` |
| `kwartiertje add reading <Bxx> --stdin` | Record what a scan says as a provisional reading in the source's notes; `--grade A` marks the source as read |
| `kwartiertje remove fact <id>` | Take one fact out, or merge a duplicate into the other with `--into`; `set` and `cite` pick one of two same-date facts with `--source` or `--n` |
| `kwartiertje task done\|drop <Rxx>` | Close a research task with its result, or fold a duplicate into another task (`--into`) |
| `kwartiertje task needs <Rxx> visit\|request\|paid\|online` | Mark a task that cannot be done online; the viewer tags it and `status` counts them |
| `kwartiertje add searched <person\|fam-id>` | Record a search that found nothing (what, which book or places, which years, and whether only an index or the register itself was searched), so it isn't repeated and the Religie page can flag parents before 1811 who are in no church book |
| `kwartiertje remove <person\|fam-id>` | Drop a duplicate person or family once nothing else names it; the file moves to `archive/removed/` |
| `kwartiertje rename <person\|fam-id> <new-id>` | Change an id, for example when the year in it turns out wrong; every reference in `data/` follows, review questions and `scans.tsv` keep the old id as history, and the change is logged in `archive/renamed.tsv` |
| `kwartiertje remove-file <Bxx> <file>` | Take a wrong scan off a source; the file and its origin row move to `archive/removed/` |
| `kwartiertje capture <Bxx>` | Add files to a source, from a path or the newest downloads, with their origin |
| `kwartiertje search <name>` | Search the Open Archieven index; one line per hit, ending with its `archive:id`; `--show archive:id […]` prints one or more records with every person, role, remark, reference and scan link; filters on place, event, role and source type |
| `kwartiertje fetch <url> <Bxx>` | Download a scan straight into a source, if the server allows scripts |
| `kwartiertje compare <side> [<side>]` | Two ancestries side by side (two partners' family folders, or two people in one): possibly the same person, the same deed, who lived in the same place at the same time, shared places and surnames. Read-only on the other folder; `start --with <folder>` shows it on a map in the viewer under Plaatsen → Samen |
| `kwartiertje scans` | Queue of scans that have to come through the browser: `want` adds one, `next` hands out the next, `capture` marks it done |
| `kwartiertje hosts` | Archive servers cooling down after rate limits, and the ones that only work in the browser; requests are spaced per host over every process and family folder on this computer (state in `~/.kwartiertje/hosts.json`) |
| `kwartiertje enhance <file>` | Readable crop of a scan (also from a PDF): contrast, colour channel, strips, rotation, `--page` for a longer PDF; reports the pixel box for `ask --px`. `--sheet <files, folder or pdf>` makes contact sheets with names |
| `kwartiertje budget` | One total of new sources, with an optional end time, for everyone working in the folder: `start --sources 100 --until 06:00`, `stop`. `add source` counts along and refuses past the total. A run started with `/onderzoek <goal> --sources 100 --until 06:00` sets its own |
| `kwartiertje book` | Page map of an unindexed register: which image holds a date, and which images were already read for what |
| `kwartiertje ask <Bxx> "<question>"` | Park a question about a scan for a person to answer in the viewer |
| `kwartiertje reviews` | Open and answered review questions; `close Vxx "…"`; `--backfill` |
| `kwartiertje export` | GEDCOM 5.5.1, (possibly) living people left out |
| `kwartiertje geocode [--country nl,de]` | Look up coordinates for new places (OpenStreetMap Nominatim) and list doubtful results to check |
| `kwartiertje geocode --addresses [--redo] [--dry-run]` | Put fact addresses on the map in `data/addresses.yaml`: old Amsterdam numbers through the renumbering register, then PDOK (BAG) for the house or street, Adamlink for vanished Amsterdam streets. Skips (possibly) living people; keeps checked entries |
| `kwartiertje provenance` | Record checksum and origin of every scan in `data/scans.tsv`; `--origin <Bxx/file> <url>` corrects a mistyped origin |
| `kwartiertje start` | Viewer on port 4747 (`PORT` to change), reloads on data changes. Tabs: Overzicht (with Beroepen and Religie, per feature, and Namen: first names over time, naming after grandparents, names given twice in one family), Personen (list, person card, tree, Verband), Plaatsen (map, Samen), Bronnen, Werk (research, Controle, problems). `--with <folder>` adds another family folder, read-only, to Samen and Verband |
