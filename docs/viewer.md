# The viewer

`npx kwartiertje start` opens the viewer at `http://localhost:4747`. It reads the family folder directly and reloads when the data changes, so you can keep it open while you or an agent works. The viewer is in Dutch.

The screenshots below show the made-up demo family in [`demo/`](../demo). All people, records and archives in it are invented. To look around yourself, from a checkout of this repository:

```bash
KWARTIERTJE_DIR=demo node server.js
```

The viewer has five tabs: Overzicht, Personen, Plaatsen, Bronnen and Werk.

## Overzicht: where the research stands

![Overview](img/overzicht.webp)

The start page counts people, sources, scans and open tasks. Per branch it shows how far back you are, how many ancestors have both parents known, how strong the evidence on each link is, and which ancestors are the open ends. Further down are the direct line with the grade of every link, and the research tasks with the highest priority.

## Personen: people, trees and relationships

### Person page

![Person page](img/persoon.webp)

Each person gets a life story (the `bio`, written with source references), then every fact with its date, place, grade and source. Conflicting records stay side by side: here two birth dates, one from an index and one from a read register. Below that come voyages, parents, siblings, partners and children.

### Person card

![Person card](img/kaart.webp)

A focus view for moving through the family: parents above, children below, siblings beside. Each line shows the grade of that parent-child link. Move with the arrow keys, and press space to see the evidence for the person in the middle.

### Pedigree chart

![Pedigree chart](img/stamboom.webp)

The kwartierstaat for any person, up to the number of generations you choose. Thick, grey, dashed, dash-dot or dotted lines show whether a link rests on an original record, an index, a secondary source, family knowledge or a hypothesis. Nakomelingen shows the descendants instead.

### Verband

![Relationship](img/verband.webp)

Pick two people and see how they are related: the name of the relationship, the degree of kinship, the expected shared DNA, and the path through the family with the grade of every step. The weakest link tells you how sure the relationship is.

## Plaatsen: the family on a map

![Map](img/plaatsen.webp)

Births, marriages, residences, jobs and deaths on the map, filterable by event type and branch. The time slider plays the family's movements over the years. Extra layers show the occupation class or the church per place, the route of the paternal line, and voyages.

Zoomed in to street level, events with an address in `data/addresses.yaml` (`kwartiertje geocode --addresses`) move from the town circle to their own dot: filled when the house number is known, a ring when only the street is. Colour runs from light (early) to dark (late), size is the number of people. To keep a city readable, street level shows 20 years up to the slider's year, and jumps to the busiest 20 years when the current window shows nothing; "Alle jaren" shows everything up to that year. Events without a placeable address stay at the town as a small dashed ring. A person's map (`#/plaatsen/<id>`) draws their moves address by address at street level.

![Voyage](img/reis.webp)

A voyage or long move is drawn stop by stop. Each stop carries its own grade, and the line style shows how certain each leg is. Sea waypoints are drawn for the route only and are not taken from a source.

## Overzicht: occupations, religion and names

These pages appear when the `occupations` and `religion` features are on in `config.yaml`.

### Beroepen

![Occupations](img/beroepen.webp)

Every occupation is sorted into a HISCLASS group, the social classes historical demographers use. The page shows class over time, the share per quarter century, and how children compare to their parents. A job that lands in the wrong group can be remapped in `config.yaml`.

### Religie

![Religion](img/religie.webp)

The church of each person comes from their own statements and from the church books they appear in. The page shows the churches over time, mixed marriages, and parents from before 1811 who have not been found in any church book yet. That last list tells you which other churches' books to try next.

### Namen

![Names](img/namen.webp)

First names over time, naming after grandparents, and families that gave the same name twice (usually a sign that the first child died). Naming customs can also predict the first names of grandparents you haven't found yet.

## Bronnen: every source and its scans

![Sources](img/bronnen.webp)

All sources, filterable by kind and by how they were read. A source page shows its scans, its archive reference, a summary, and every fact that cites it:

![Source page](img/bron.webp)

## Werk: what to do next

### Onderzoek

![Research tasks](img/onderzoek.webp)

Research tasks by priority, with the people and sources they concern. Tasks that cannot be done online carry a tag: reading room, request from the archive, or a paid source. Longer reasoning lives in notes next to the tasks.

### Controle

![Review question](img/controle.webp)

Where an agent isn't sure of a reading that matters, it asks you. You see the crop of the scan, the agent's reading and what it already checked, and you answer with a click, a correction, or a sharper crop (drag, paste or pick a file). The whole scan is next to it for context.

### Problemen

The output of `check`: errors, warnings and notices, linked to the people and sources they concern.

## Updating the screenshots

`tools/screenshots.js` starts the viewer on the demo folder and takes the screenshots with headless Chrome:

```bash
node tools/screenshots.js overzicht= persoon=persoon/jan-vermeulen-1812@1440x1300 kaart=kaart/jan-vermeulen-1812
```

Each argument is `<file name>=<route>`, optionally with `@<width>x<height>`. The images are saved to `docs/img/` as WebP.
