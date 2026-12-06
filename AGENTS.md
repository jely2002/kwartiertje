# Kwartiertje: graded genealogy research

Genealogy research where every claim is backed by a graded source. The data lives in YAML files under `data/` of the family folder (the nearest folder with `data/config.yaml`, or `KWARTIERTJE_DIR`); Kwartiertje checks it and renders it in a viewer. Commands below are the npm scripts `kwartiertje init` adds; `npx kwartiertje <command>` does the same.

## Commands

```bash
npm run find -- <words> [year]   # find people, sources and tasks; tolerant of spelling (Kornelis/Cornelis, ph/f, ij/y)
npm run show -- <id> [<id> ...]  # one person, family (fam-…), source (Bxx) or review question (Vxx) with its context, ~30 lines
npm run next-id                  # next free source (Bxx), task (Rxx) and review (Vxx) number
npm run ask -- <Bxx> "<question>" [--kind reading|crop|identity|other] [--file f] [--px x,y,w,h | --region x,y,w,h] [--reading "…"] [--people a,b] [--priority 1]
npm run reviews                  # open and answered review questions; close Vxx "<what you did>"; --backfill: provisional readings worth asking about
npm run check                    # validate everything; --all includes notices. Must end with 0 errors
npm run export                   # GEDCOM to export/stamboom.ged, (possibly) living people left out
npm run provenance               # add a checksum + origin row to data/scans.tsv for every new scan; --verify, --import <tsv>
npm start                        # viewer on http://localhost:4747, reloads on data changes
```

**Do not read whole folders.** Use `find` and `show` to get what you need; open a YAML file only to edit it. `show` output already includes ids, grades and sources.

## Data model

| Path | One file per | Key fields |
|---|---|---|
| `data/people/<id>.yaml` | person | `name`, `sex`, `branch`, `aka`, `living`, `line`, `distinct_from`, `bio`, `facts`, `notes` |
| `data/families/fam-<id>.yaml` | couple or single parent | `partners` (1–2), `union`, `events`, `children` |
| `data/sources/Bxx.yaml` | source document | `title`, `kind`, `date`, `place`, `read`, `archive`, `reference`, `url`, `files`, `summary`, `notes` |
| `data/research/todo.yaml` | list of tasks | `id` (Rxx), `priority`, `status`, `text`, `people`, `sources` |
| `data/notes/*.md` | longer reasoning, hypotheses | Markdown |
| `data/unsorted.yaml` | hints for `scans/_unsorted/` | `file`, `hint` |
| `data/voyages/<id>.yaml` | voyage or long move, drawn on the map (`#/plaatsen/<id>`) | `people`, `kind`, `ship`, `rank`, `grade` (was the person on board), `stops` (`place` or `name`+`lat`/`lon`; `via: true` = drawn sea waypoint only; stop `grade` = was the person there) |
| `data/scans.tsv` | file in `scans/` | `sha256`, `bytes`, `origin` (exact URL the bytes came from), `retrieved`, `method` (download, screenshot, uitsnede, gebruiker, onbekend), `note` |
| `data/reviews/Vxx.yaml` | question for a human about a scan (`#/controle`) | `kind`, `source`, `file`, `region`, `question`, `reading`, `people`, `status` (open, answered, closed), `answer` (written by the viewer only), `resolution` |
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
- Source: `Bxx`, sequential, from `npm run next-id`.
- The id must equal the filename.

### Dates

Dates are strings: `1784-11-28`, `1784-11`, `1784`, `ca. 1881`, `ca. 1745–1746`, `vóór 1786-04-27`, `na 1780-10-08`, `vermoedelijk 1758`. Write a date as stated or derived; note derivations ("24 jaar op 22 december 1905") in `note`.

## Workflow for a new finding

1. `npm run find` the people involved. Reuse existing people; never create a second file for someone who exists.
2. Create the source first: `data/sources/<next id>.yaml`. Put the scan in `scans/<id>/` (move it, keep the filename) and list it in `files:` relative to `scans/`. Record where the file came from with `npm run provenance` (and fix `origin`/`method` in `data/scans.tsv` by hand or with `--import`).
3. Add facts to people and links to families, each citing the new source with the right grade.
4. If the finding contradicts an existing fact, add it as a second fact with its own grade. Do not overwrite or delete the other one.
5. Update the `bio` of every person the finding touches, so it tells what the new source adds. `npm run check` warns when a bio leaves out a source that the person's facts, partnerships, parent link or voyages cite.
6. Add or update research tasks in `data/research/todo.yaml`; mark done ones `status: done`.
7. Run `npm run check` and fix every error. Review warnings.

## Rules

- **Bio and notes.** `bio` is the life story in plain Dutch sentences, in order, for people with enough material (check lists people with 6 or more sources and no bio as a notice). Every sentence names its sources (`B12`); hypotheses and uncertain readings say so in the text ("vermoedelijk", "volgens familieoverlevering"). Living relatives from family knowledge stay out of a bio. `notes` keeps the research reasoning: why two records are the same person, what was searched without result.

- **Never upgrade a grade without new evidence.** S stays S until the original is read. An index is I, not A.
- **Never merge two people on name alone.** Same name and similar year is a warning, not proof. If they are proven different, add `distinct_from: [other-id]` to one of them with the reason in `notes`.
- **Keep hypotheses visibly hypothetical.** Use grade H on the link, `line: hypothesis` on people only known through the hypothesis, and explain in `data/notes/`.
- **Readings of handwriting are provisional.** When you read a scan, say so in the source `notes` ("lezing voorlopig") and quote the uncertain words.
- **Ask a human when a reading matters and you are unsure.** `npm run ask` parks the question with the scan and the region (`--px` in the file's own pixels is the most accurate; measure on the full-resolution file, not a downscaled copy). Kinds: `reading` (is this what it says), `crop` (need a sharper crop or a better scan from the archive viewer), `identity` (is this the same person), `other`. Use it instead of asking for crops or readings in chat, and say in one line that you did. The human answers in the viewer at `#/controle`.
- **Never write an `answer` yourself**, and never answer in the viewer: only a person in `reviewers` (`data/config.yaml`) answers. A source shows "✓ gecontroleerd" only from a human answer: `yes`, or `no` with the correction once the review is closed.
- **Process answered reviews.** `npm run reviews` lists them. For each: apply the answer (fix the fact or the reading in the source `notes`, add uploaded files to the source's `files:`, keep both readings if they conflict), update bios, then `npm run reviews -- close Vxx "<what you changed>"`. A human-confirmed reading is still grade A; it does not change any grade.
- **Branches.** Every person has a `branch`, a key from `branches` in `data/config.yaml`. A child takes the branch of the line it continues: children of a De Vries father are `de-vries`, the siblings and ancestors of a woman who married into the direct line share her branch. A partner who marries in takes their partner's branch, unless their own parents get researched: then they and their ancestors start a new branch named after their surname (add it to `config.yaml`, then move them).
- **Living people.** `living: true` for people known to be alive. Leave `living` out otherwise: someone born less than 100 years ago without a death fact counts as possibly living and stays out of the export. Set `living: false` only for someone known to be dead without a recorded death date.
- **Family knowledge** (grade F, sources of kind `familie`) can contain names of living relatives. Do not copy those into other notes unnecessarily.
- Do not edit `export/` by hand; it is generated. `scans/`, `reference/` and `archive/` are not in git; `archive/moves.tsv` logs file moves.
- In Markdown (`notes`, `data/notes/*.md`) `B12` and `[[person-id]]` become links in the viewer.
