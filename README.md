<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/logo-wordmark-dark.svg">
    <img src="docs/logo/logo-wordmark.svg" alt="Kwartiertje" width="340">
  </picture>
</h1>

**A research workbench for your family tree.** Every claim has a source, every source has a grade, and an AI agent does the archive legwork while you check its work.

The name plays on the *kwartierstaat*, the Dutch pedigree chart, and on *een kwartiertje*, a quarter of an hour: with an agent doing the searching, checking a line takes about that long.

The viewer and the command output are in Dutch; this README, the agent rules and the code are in English.

## Where it works best

Kwartiertje is built for Dutch research, and for the European countries Dutch families came from:

- **The Netherlands and Belgium** are covered best. The index search uses Open Archieven, which holds the civil records, church books, population registers and notarial deeds of most Dutch archives. The agent rules know the Dutch record types, including the switch from church books to civil registration in 1811 and the 100/75/50-year rule for closed records.
- **Germany and Denmark** work through their scan portals (Archion, Arkivalieronline). Those registers often have no name index, so the agent pages through them by date and keeps a page map.
- **Moves overseas** can be followed too: emigration, colonial service, a sailor's voyages. Voyages and long moves are drawn on the map, and FamilySearch, Ancestry and MyHeritage are supported for records outside Europe. Searching there takes more manual work, because the index search and the archive know-how are Dutch.

## Why

Most family trees online copy each other. A date shows up in five trees, and none of them say where it came from. Kwartiertje is built the other way around:

- **Evidence first.** A person, a date or a parent link exists only because a source says so. Each one carries a grade: did someone read the original scan, only an archive index, someone else's genealogy, or family memory? A hunch is allowed, but it is marked as one.
- **Show your work.** Conflicting records stay side by side instead of one quietly winning. Searches that found nothing are logged, so nobody repeats them and a dead end is visibly a dead end.
- **The agent searches, you decide.** An agent can work through indexes and scans far faster than a person, but its reading of 18th-century handwriting is a guess. When a reading matters, it asks you, with the crop of the scan, and you confirm or correct it.
- **Plain files you own.** The tree is a folder of YAML files that you can read, diff and keep in git. No account, no server, no lock-in; GEDCOM export for any other program.
- **Polite to archives.** Requests are spaced per archive across every agent at once, and archives that block scripts are visited in a real browser, not hammered.

## What you get

- **A family folder**: `data/` with people, families, sources and tasks as YAML, and `scans/` with the archive images behind them.
- **The `kwartiertje` command**: add findings without hand-editing YAML, search archive indexes, fetch and enhance scans, and check everything after each change.
- **A viewer** at `http://localhost:4747`: person cards and trees, a map of where everyone lived, sources, occupations and churches over time, and the open research work.
- **A Claude Code plugin**: skills and agents that run a research session against a budget and write their findings through the same commands.

![The person card of the demo family](docs/img/kaart.webp)

[docs/viewer.md](docs/viewer.md) walks through every view of the viewer, with screenshots of a made-up demo family.

## Get started

You need [Node.js](https://nodejs.org) (current LTS). [Claude Code](https://claude.com/claude-code) is optional; Kwartiertje works by hand too.

### 1. Make a family folder

```bash
mkdir familie-de-vries && cd familie-de-vries
npm init -y
npm install github:jely2002/kwartiertje
npx kwartiertje init --title "Familie De Vries" --root "Anna de Vries" --born 1996 --sex F
```

`init` creates `data/` with you as the root person, a `config.yaml`, a `.gitignore` that keeps scans out of git, and a `CLAUDE.md` for the agent. Add `--features occupations,religion` to track jobs and churches as structured data; you can change that later in `config.yaml`.

### 2. Open the viewer

```bash
npx kwartiertje start
```

Open `http://localhost:4747`. It reloads when the data changes.

### 3. Record a first finding

Say you have a scan of your great-grandfather's birth certificate. Record the source, then what it says:

```bash
npx kwartiertje add source --title "Geboorteakte Jan de Vries" --kind burgerlijke-stand --read A --date 1898-05-02 --place Utrecht --file ~/Downloads/akte.jpg --method gebruiker
npx kwartiertje add person jan-de-vries-1898 --name "Jan de Vries" --sex M --branch de-vries
npx kwartiertje add fact jan-de-vries-1898 --type birth --date 1898-05-02 --place Utrecht --grade A --sources B01
```

Use the source id that `add source` prints (`B01` for the first one). `--method gebruiker` says the file came from you rather than straight from an archive website. Every `add` checks what it changed and undoes it if something is wrong. `npx kwartiertje add` lists all the options.

### 4. Research with an agent (optional)

Install the plugin in Claude Code, from the family folder:

```
/plugin marketplace add jely2002/kwartiertje
/plugin install kwartiertje@kwartiertje
```

Then ask in plain words, for example *"zoek de ouders van Jan de Vries"*. The research skill sets a budget, sends agents through the archive indexes branch by branch, fetches the scans that need a browser, reads them, and reports once at the end. Questions about a reading land in the viewer under **Werk → Controle**.

## How a research session goes

1. **Index pass.** Agents search archive indexes (Open Archieven and others) per branch, in parallel. What they find goes in at grade I: an index says it, nobody has seen the original yet.
2. **Scan pass.** The scans behind those hits are fetched, by script where the archive allows it and in the browser where it doesn't, and read. A fact whose scan was read goes up to grade A.
3. **Review.** Readings that matter and are uncertain become questions with a crop of the scan. You answer them in the viewer; the next session applies your answers.
4. **Open ends.** `npx kwartiertje status` shows per generation how many ancestors are found and which still have no parents. That is where the next session starts.

## Evidence grades

| Grade | Meaning |
|---|---|
| A | *Akte* or archive: the original record itself was read, usually as a scan |
| I | Archive index; original not checked |
| S | Secondary: someone else's genealogy or transcription |
| F | Family knowledge |
| H | Hypothesis |

A stands for *akte* (Dutch for a civil or notarial record) or archive, and it is also the top grade. It is about what you read, not how you saw it: a scan, a photo from the reading room or the paper in your hands all count, as long as it is the original. That is also why S does not mean scan.

Every fact, couple and parent-child link has its own grade and sources.

## Learn more

- [docs/viewer.md](docs/viewer.md): every view of the viewer, with screenshots.
- [docs/commands.md](docs/commands.md): every command.
- [AGENTS.md](AGENTS.md): the data model and the working rules, written for agents but readable for people.
- `schema/`: JSON Schemas for the YAML files.
- `plugin/`: the Claude Code skills, agents and hooks. The run mod in `mod/` installs separately as `kwartiertje-run@kwartiertje` and adds `/onderzoek` for long research runs.
