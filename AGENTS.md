# Kwartiertje: graded genealogy research

Genealogy research where every claim is backed by a graded source. The data lives in YAML files under `data/` of the family folder (the nearest folder with `data/config.yaml`, or `KWARTIERTJE_DIR`); Kwartiertje checks it and renders it in a viewer. 

## Commands

Run them as `npx kwartiertje <command>` from the family folder (`npm run <command> -- …` works too).

```bash
npx kwartiertje find <words> [year]   # find people, sources and tasks; tolerant of spelling (Kornelis/Cornelis, ph/f, ij/y)
npx kwartiertje show <id> [<id> ...]  # one person, family (fam-…), source (Bxx) or review question (Vxx) with its context, ~30 lines
npx kwartiertje add <what> …          # record a finding without editing YAML by hand (see below); `npx kwartiertje add` lists the options
npx kwartiertje add source --from <archive:id>   # a source from an index record: fills in every field (read I), fetches the scan or queues it for the browser, refuses a record that is already a source
npx kwartiertje set <id> <field> <value> [--type t [--date d] [--source Bxx | --n k] | --union | --child p]   # change one field: grade, read, branch, name, aka, place, date, note; --source or --n picks one of two facts of the same type and date
npx kwartiertje set <id> bio|notes|summary --stdin [--append]   # replace or extend a long text; no need to read or edit the YAML file
npx kwartiertje add reading <Bxx> --stdin [--grade A] [--summary "…"]   # what the scan says, as "Lezing voorlopig" in the source's notes; lists the facts that still have grade I on it
npx kwartiertje remove fact <person|fam-id> --type t [--date d] [--source Bxx | --n k] [--into k] --reason "…"   # take one fact out (kept in archive/removed/facts.yaml); --into merges its sources, place and note into the other fact first
npx kwartiertje remove-file <Bxx> <file> --reason "…"   # take a wrong scan off a source (moved to archive/removed/)
npx kwartiertje add lead <person|fam-id> --record <url|archive:id> --says "<what the index says>"   # an index hit not (yet) made a source, e.g. budget used up; does not count against the budget
npx kwartiertje task leads            # open leads: index hits waiting to become sources; start a round with these
npx kwartiertje task done <Rxx> "<result>"   # close a research task; task drop <Rxx> --into <Ryy> folds a duplicate into the fuller one
npx kwartiertje task needs <Rxx> visit|request|paid|online   # mark a task that cannot be done online (reading room, request by mail, paid source); online clears it
npx kwartiertje add searched <person|fam-id> --for baptism|marriage|burial|children --where "B12 or register/places" --years 1740-1770 --depth index|register [--via openarch]   # a search that found nothing; register = the register itself read for the window
npx kwartiertje remove <person|fam-id> --reason "…"   # drop a duplicate after re-pointing everything that names it (moved to archive/removed/)
npx kwartiertje rename <person|fam-id> <new-id> --reason "…"   # fix an id (e.g. a wrong birth year in it); rewrites every reference in data/ except reviews and scans.tsv
npx kwartiertje scans [want|next|done|person|fail]   # queue of scans that need the browser
npx kwartiertje compare <side> <side>   # two ancestries side by side: same people, deeds, places and times
npx kwartiertje capture <Bxx> --download [n] [--wait] [--since HH:MM:SS] --origin <url>   # newest file(s) from ~/Downloads into scans/Bxx/, with their origin; --wait waits for the download to finish (no sleep/ls polling)
npx kwartiertje search <name> [--year 1750|1745-1760] [--place] [--type] [--role] [--source-type] [--archive] [--scans]   # Open Archieven index
npx kwartiertje search --show <archive:id | openarchieven url> […]   # one or more records: every person and role, remarks, archive reference, scan links; search prints one hit per line, ending with this id
npx kwartiertje fetch <url> <Bxx>     # download a scan into a source, if the server allows scripts
npx kwartiertje hosts                 # archive servers cooling down; `hosts cool <host> [min] "<reason>"` after a block in the browser
npx kwartiertje enhance <file> [--px x,y,w,h] [--channel gray|r|g|b] [--tiles n] [--rotate 90] [--page n] [--save Bxx]   # readable crop of a scan (jpg, png, tif or pdf, also black-and-white fax/JBIG2 pdfs)
npx kwartiertje enhance --sheet <file|folder|pdf> […] [--pages 10-30]   # contact sheet with names, to find the right image or page quickly; no scripts or PDF tools needed
npx kwartiertje budget [start --sources n [--until HH:MM] | stop]   # one total of new sources for all agents together; add source refuses past it (use add lead)
npx kwartiertje book …                # page map of an unindexed register: image for a date, ranges already read
npx kwartiertje book <id> attach <pdf>   # the whole book as a PDF, with its text searchable per image (book <id> search "<name>"); check for a whole-book download before paging
npx kwartiertje ask <Bxx> "<question>" [--kind reading|crop|identity|other] [--file f] [--px x,y,w,h] [--reading "…"] [--checked "…"] [--people a,b]
npx kwartiertje reviews               # open and answered review questions; close Vxx "<what you did>"; --backfill
npx kwartiertje check                 # validate everything; --all includes notices. Must end with 0 errors
npx kwartiertje status --gen <n>      # ancestors in generation n without (both) parents: the open ends
npx kwartiertje next-id               # next free source (Bxx), task (Rxx) and review (Vxx) number
npx kwartiertje geocode [--country nl,de]   # coordinates for new places; check the list of doubtful results it prints at the end
npx kwartiertje export                # GEDCOM to export/stamboom.ged, (possibly) living people left out
npx kwartiertje provenance            # checksum + origin rows for scans added by hand; --verify, --import <tsv>, --origin <Bxx/file> <url> to fix a mistyped origin
npx kwartiertje start                 # viewer on http://localhost:4747, reloads on data changes
```

**Do not read whole folders.** Use `find` and `show` to get what you need. **Write with `add`, not with heredocs or scripts:** it picks the next id safely when several agents work at once, files scans with their origin, keeps the rest of each file byte for byte, checks what it changed and undoes the change on an error. One field (a grade, `read`, a branch, a place) goes through `set`; a new branch through `add branch <key> "<Name>"`. Long text goes through `set <id> bio|notes|summary --stdin` (a heredoc; `--append` adds a paragraph; the old text is kept in `archive/removed/texts.yaml`), and what a scan says through `add reading <Bxx> --stdin`. Use the Edit tool for a small correction inside a long text, and for `config.yaml`, `places.yaml` and `addresses.yaml` settings. Never `sed -i`, `perl -i`, redirects or scripts on `data/`. Commands that create something end with a line `id: …`: use that id, never predict the next one (other agents take numbers at the same time).

## Data model

| Path | One file per | Key fields |
|---|---|---|
| `data/people/<id>.yaml` | person | `name`, `sex`, `branch`, `aka`, `living`, `line`, `distinct_from`, `bio`, `highlight`, `facts`, `notes` |
| `data/families/fam-<id>.yaml` | couple or single parent | `partners` (1–2), `union`, `events`, `children` |
| `data/sources/Bxx.yaml` | source document | `title`, `kind`, `date`, `place`, `read`, `archive`, `reference`, `url`, `files`, `summary`, `notes` |
| `data/research/todo.yaml` | list of tasks | `id` (Rxx), `priority`, `status`, `text`, `people`, `sources`; a lead also has `lead: true` and `record` |
| `data/notes/*.md` | longer reasoning, hypotheses | Markdown |
| `data/unsorted.yaml` | hints for `scans/_unsorted/` | `file`, `hint` |
| `data/voyages/<id>.yaml` | voyage or long move, drawn on the map (`#/plaatsen/<id>`) | `people`, `kind`, `ship`, `rank`, `grade` (was the person on board), `stops` (`place` or `name`+`lat`/`lon`; `via: true` = drawn sea waypoint only; stop `grade` = was the person there) |
| `data/addresses.yaml` | per place, per address as written in a fact (`kwartiertje geocode --addresses`) | `lat`, `lon`, `precision` (house, street, place), `now` (address today), `via`, `found`, `alternatives`, `checked` |
| `data/scans.tsv` | file in `scans/` | `sha256`, `bytes`, `origin` (exact URL the bytes came from), `retrieved`, `method` (download, screenshot, uitsnede, gebruiker, onbekend), `note` |
| `data/reviews/Vxx.yaml` | question for a human about a scan (`#/controle`) | `kind`, `source`, `file`, `region`, `question`, `reading`, `people`, `status` (open, answered, closed), `answer` (written by the viewer only), `resolution` |
| `data/books/<id>.yaml` | unindexed register paged by image number (`kwartiertje book`) | `title`, `url`, `images`, `sections`, `anchors` (`image`, `date`), `read` (`from`, `to`, `for`, `found`, `date`) |
| `data/areas/<id>.geojson` | property shown as parcels on the map (`#/plaatsen/<id>`) | per feature: `name`, `place`, `grade`, `sources`, `note` |

JSON Schemas in `schema/` describe every field. Keys are English, content is Dutch.

Every fact, every `union`, every family event and every child link carries its own `grade` and `sources: [Bxx, …]`. Relationships live only in families: a person file never names its parents or partners.

### Grades

| Grade | Meaning |
|---|---|
| A | Original scan read |
| I | Archive index; original not checked |
| S | Secondary genealogy or transcription |
| F | Family knowledge |
| H | Hypothesis (may have no source) |

A source's `read` says how the source itself was seen (A, I, S or F). A fact's `grade` says how strong the evidence for *that* claim is, so an A-source can still back an H-claim.

### IDs

- Person: `<given>-<surname>-<birthyear>`, lowercase, e.g. `jan-de-vries-1881`, `jacoba-van-dam-1829`. Without a known year use a short descriptor: `cornelis-de-vries-x1887` (married 1887), `jan-de-vries-z-pieter-1787` (son of). IDs never change after creation; links depend on them.
- Family: `fam-<short description>`, e.g. `fam-arie-1881-wiebigje`.
- Source: `Bxx`, sequential; `add source` picks the next one. Tasks `Rxx` and review questions `Vxx` likewise come from `add task` and `ask`.
- The id must equal the filename.

### Dates

Dates are strings: `1784-11-28`, `1784-11`, `1784`, `ca. 1881`, `ca. 1745–1746`, `vóór 1786-04-27`, `na 1780-10-08`, `vermoedelijk 1758`. Write a date as stated or derived; note derivations ("24 jaar op 22 december 1905") in `note`. A record made after someone died ("wijlen", "in leven arbeider", "laatst wonend te …") gives their job or residence as `vóór <death date>` (or `vóór <record date>` while the death is unknown), never the date of that later record: otherwise the map shows them living after their death.

## Workflow for a new finding

1. `find` the people involved. Reuse existing people; never create a second file for someone who exists.
2. Create the source with its scans in one step:
   `npx kwartiertje add source --title "…" --kind burgerlijke-stand --read A --date 1881-03-04 --place Leiden --archive "…" --reference "…" --url <record page> --download --origin <url the scan came from> --notes "Lezing voorlopig: …"`
   Use `--file <path>` (repeatable) instead of `--download` for a file elsewhere, with `--method screenshot|uitsnede|gebruiker`. Long `summary` or `notes`: pass them as YAML on stdin with `--stdin`. More files later: `capture <Bxx>`.
3. Add facts and links, each citing the new source with the right grade:
   `add person <id> --name --sex --branch`, `add fact <person|fam-id> --type baptism --date --place --grade A --sources B12 --note "…"` (an occupation takes the job as written in `--value "arbeider"`; `--note` is for the circumstances), `add family --partners a,b --grade A --sources B12` (a second partner for an existing one-parent family: `add partner <fam-id> <person> --grade --sources`), `add child <fam-id> <person> --grade A --sources B12`, `add cite <id> --type baptism --sources B12` to back an existing fact with another source.
4. If the finding contradicts an existing fact, add it as a second fact with its own grade. Do not overwrite or delete the other one.
5. Update the `bio` of every person the finding touches, so it tells what the new source adds. `add` and `check` warn when a bio leaves out a source that the person's facts, partnerships, parent link or voyages cite.
6. Research tasks: `add task --text "…" --people a --sources B12` (`--needs visit|request|paid` for one that cannot be done online); close them with `task done <Rxx> "<result>"`.
7. A portrait or photo: put it in a source first, then `add portrait <person> --source Bxx --file <file of that source> [--position "50% 30%"]`.
8. Something that makes a person stand out (a shipwreck, a court case, a house still standing, an unusual job or move): one sentence with its sources through `set <person> highlight "…"`. It puts the person under Bijzonder on the Uitgelicht page. Only for what a record shows, not for a full life story.
9. Run `npx kwartiertje check` at the end of a batch and fix every error. Review warnings.

## Archives and scans

- **Index first, then the scan.** `search` covers the Open Archieven index (most Dutch and Belgian archives); `search --show` gives the full record with the reference and scan links. An index hit is grade I until the scan is read.
- **Two passes: index, then scans.** Build the line quickly from indexes (sources with `read: I`), then get the scans in one browser pass. The scans are where readings get confirmed and errors in the index show up, so the scan pass is not optional.
- **Getting the scan:** `fetch <scan url> <Bxx>` works for IIIF servers and Memorix (`search --show` prints the full-size URL). Many archives block scripts, and that is expected: `hosts` lists the hosts that only work in the browser (proxy.archieven.nl, Stadsarchief Rotterdam, Noord-Hollands Archief, Archion, Arkivalieronline, FamilySearch, …), and `fetch`, `curl` and WebFetch to them are refused up front. Do not probe them. Put those scans on the queue with `scans want <Bxx> <url> "<what>"`; the browser pass (the kwartiertje:scan-fetcher agent, in its own tab) takes them with `scans next`, uses the viewer's download button and runs `capture <Bxx> --download --origin <viewer url>`, which marks the item done. When a script gets a 403 or bot wall elsewhere, the host is marked browser-only by itself; `hosts browser <host> "<reason>"` marks one by hand. Never pull API keys or tokens out of pages, cookies or shell history.
- **Rate limits are shared.** `search` and `fetch` space their requests per host across every process and family folder on this computer and stop when a host cools down; exit code 3 means "cooling down, do something else" (another source, another archive), not "retry". When a site blocks or throttles you in the browser, record it with `hosts cool <host> "<reason>"` so other agents stay away too. Page through viewers slowly; do not hammer an image server with fast paging.
- **Downloads and screenshots.** Free downloads need no yes per file: the person approves a batch (a scan queue, a list of acts) once. Paid or counted downloads (Archion's pass, paid text recognition) need a yes for each one. When a viewer has no download, a zoomed-in screenshot is fine (`--method screenshot`, one page or act per file).
- **Site routes and harder searches.** How to get through specific archive websites is in `node_modules/kwartiertje/plugin/skills/research/archives.md`; what to try when the name search finds nothing (partner role, women under another name, index traps, children born outside marriage, foreign origins) is in `methods.md` next to it.
- **Unindexed registers** (Archion, Arkivalieronline, FamilySearch films): keep a page map. `book new <id> --title --url --images n` once, `book <id> anchor <image> <date> [--section Dopen]` for every image whose date you see, `book <id> where <date>` to jump close to a date, and `book <id> read <from>-<to> "<what you looked for>" [--found B12]` after reading a range, also when you found nothing. Check `book <id>` before paging so nobody reads the same images twice.
- **Reading handwriting:** run `enhance <file> --px …` before reading a hard passage (grey with contrast by default; `--channel b` or `r` for faded or coloured ink; `--tiles n` for a long page). Read the strips, not a downscaled whole page. Every result names its pixel box in the original, which is what `ask --px` needs. Write the source as "lezing voorlopig" and park unsure words that matter with `ask` before you build facts on them.

## Rules

- **Bio and notes.** `bio` is the life story in plain Dutch sentences, in order, for people with enough material (check lists people with 6 or more sources and no bio as a notice). Every sentence names its sources (`B12`); hypotheses and uncertain readings say so in the text ("vermoedelijk", "volgens familieoverlevering"). A bio tells how someone lived, not only when they were born, married and died: keep the everyday details the records you read already give (tax class or trouwgeld (pro deo, 3, 6, 15, 30 guilders: roughly how well off they were), a house name, address or farm, whether someone signed or made a mark, the cause of death and who reported it, the jobs of witnesses and godparents, a soldier's regiment, a child born outside marriage, poor relief, renting ("zur Miethe"), where someone came from). Where a fact type exists, record it as a fact too: `residence` with `--address`, `signature`, `property`, `occupation`. This is about pages you read anyway; do not start searches for it. Living relatives from family knowledge stay out of a bio. `notes` keeps the research reasoning: why two records are the same person. A search for a baptism, marriage, burial or the children's baptisms that found nothing goes in with `add searched` (on the family when it is about the couple or their children), so nobody repeats it and the viewer can tell "not searched" from "searched, not there".

- **Never upgrade a grade without new evidence.** S stays S until the original is read. An index is I, not A.
- **Never merge two people on name alone.** Same name and similar year is a warning, not proof. Before 1811 a link needs two independent agreeing points besides the name (both parents' names, place, a family witness, the origin at the ondertrouw), after the other candidates of that name in the window are ruled out; otherwise it is grade H. See `node_modules/kwartiertje/plugin/skills/research/before-1811.md`. If they are proven different, add `distinct_from: [other-id]` to one of them with the reason in `notes`.
- **Keep hypotheses visibly hypothetical.** Use grade H on the link, `line: hypothesis` on people only known through the hypothesis, and explain in `data/notes/`.
- **Readings of handwriting are provisional.** When you read a scan, say so in the source `notes` ("lezing voorlopig") and quote the uncertain words.
- **Cross-check an unreadable name before asking.** The same name is often plain in another record: the person's birth, marriage or death, their children's and parents' acts (`search`, `find`), a patronymic that matches the father, a signature or the margin. If that settles it, cite that source and do not ask. `ask --kind reading|identity` requires `--checked "<what you looked at>"`, which the person sees next to the question.
- **Ask a human when a reading matters and you are still unsure.** `npx kwartiertje ask` parks the question with the scan and the region (`--px` in the file's own pixels is the most accurate; measure on the full-resolution file, not a downscaled copy). Kinds: `reading` (is this what it says), `crop` (need a sharper crop or a better scan from the archive viewer), `identity` (is this the same person), `other`. Use it instead of asking for crops or readings in chat, also when the person is in the session, and say in one line that you did. The human answers in the viewer at `#/controle`.
- **Never write an `answer` yourself**, and never answer in the viewer: only a person in `reviewers` (`data/config.yaml`) answers. A source shows "✓ gecontroleerd" only from a human answer: `yes`, or `no` with the correction once the review is closed.
- **Process answered reviews.** `npx kwartiertje reviews` lists them. For each: apply the answer (fix the fact or the reading in the source `notes`, add uploaded files to the source's `files:`, keep both readings if they conflict), update bios, then `npx kwartiertje reviews close Vxx "<what you changed>"`. A human-confirmed reading is still grade A; it does not change any grade.
- **Branches.** Every person has a `branch`, a key from `branches` in `data/config.yaml`. A child takes the branch of the line it continues: children of a De Vries father are `de-vries`, the siblings and ancestors of a woman who married into the direct line share her branch. A partner who marries in takes their partner's branch, unless their own parents get researched: then they and their ancestors start a new branch named after their surname (add it to `config.yaml`, then move them).
- **Features.** `features` in `data/config.yaml` says what this family tracks as structured data: `occupations`, `religion`, both or neither (chosen at `init --features`; a folder without the setting has occupations on). Follow the rules below only for the features that are on; otherwise record such facts plainly and do not add views or tasks for them.
- **Occupations** (feature `occupations`). Record an occupation as written in the source in the fact's `value` (`add fact … --type occupation --value "arbeider"`, or `set <id> value "…" --type occupation --date d`), one fact per job and date; not in `note`. Take it from every record you read, not only the first one: a civil record, militia register, notarial act or population register that gives a job for anyone already in the tree (the parents at a child's birth, the parents named at a marriage, the informant at a death) is another occupation fact with that record's date, place and source, or `add cite` when an existing fact has the same job and date. An index that lists a job gives the same fact at grade I. The viewer (Overzicht → Beroepen) sorts them into HISCLASS groups by keyword; when it files one wrongly or leaves it out, map it in `data/config.yaml` under `occupations:` (`"<beroep>": <HISCLASS 1–12>`, or `null` to leave it out). Do not reword the fact to make it fit.
- **Religion** (feature `religion`). Two places, one list (`hervormd`, `rooms-katholiek`, `gereformeerd`, `luthers`, `doopsgezind`, `remonstrants`, `waals`, `joods`, `protestants`, `evangelisch`, `anders`, `geen`):
  - **A church register gets its church**: `add source … --kind kerkregister --denomination <kerk>`, or `set Bxx denomination <kerk>` later. Take it from the archive's inventory (DTB Hervormd, RK parochie, Lutherse gemeente): `search --show` gives the archive reference, and the inventory tree of that toegang names the church of each volume. Never take it from place or period, with one exception: where one state church kept the only registers (the Lutheran church in Denmark, a German Landeskirche parish), the place does give the church. Everyone baptised, married or buried in that book counts for that church, and so do the parents of a child baptised there.
  - **Not every DTB book is a church book.** Marriages before the court (gerecht, schepenen), the marriage and burial tax registers, and hospital or poorhouse death books sit in the same DTB inventories but are civil records: `--kind` other than `kerkregister`, and no `--denomination`. They say nothing about the church.
  - **A person's own statement** (a population register's kerkgenootschap column, a membership, "acatholica") is a `religion` fact: `add fact <id> --type religion --value <kerk> --date … --sources …`. In a population register, add it for every household member who is in the tree, not only the person you came for. Spellings are mapped (N.H., R.K., Isr., Ned. Geref.); "gereformeerd" before 1834 means the public church and is stored as `hervormd`. In population registers, check that you read the right column (count the columns from the header, they shift between pages), that a ditto mark does not carry over from the household above, and the abbreviations of the smaller churches (H.L. Hersteld Luthers, E.L. Evangelisch Luthers).
  - **Use it to search.** A family's church says which book to open: a Catholic family's baptisms are in the RK parish book, not the hervormd DTB. For mixed couples (Overzicht → Religie lists them), search both churches' books for the children and the marriage.
  - **Not in any church book.** A parent whose marriage or children fall before 1811 belongs in a church book. Once the books of the place have been read without result (`add searched … --where Bxx --depth register`, which takes the book's church; an index-only search does not count), the Religie page lists them as a signal: try the churches that are harder to find (doopsgezind, joods, luthers, a neighbouring parish) before concluding anything.
- **Names as a lead.** Overzicht → Namen predicts the first name of an unknown grandparent from the Dutch naming custom (first son after the father's father, first daughter after the mother's mother) and lists names given twice in one family (the elder child usually died first: look for that burial). Use these to search, never as evidence.
- **Side lines.** When an ancestor's own records are exhausted, research the siblings, the parents' burials and estates, and the godparents and witnesses for that one question; record only the relatives the question needs. Someone who may be alive, or a record still inside its legal waiting period (Dutch civil records: births 100, marriages 75, deaths 50 years), goes to the person as a question, not into the data.
- **Living people.** `living: true` for people known to be alive. Leave `living` out otherwise: someone born less than 100 years ago without a death fact counts as possibly living and stays out of the export. Set `living: false` only for someone known to be dead without a recorded death date.
- **Family knowledge** (grade F, sources of kind `familie`) can contain names of living relatives. Do not copy those into other notes unnecessarily.
- Do not edit `export/` by hand; it is generated. `scans/`, `reference/`, `archive/` and `.kwartiertje/` (locks, host cooldowns, enhanced crops) are not in git; `archive/moves.tsv` logs file moves.
- In Markdown (`notes`, `data/notes/*.md`) `B12` and `[[person-id]]` become links in the viewer.
