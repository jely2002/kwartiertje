---
name: compare
description: Compare two ancestries in Kwartiertje family folders - two partners from different family folders, or two people in one folder - and turn the overlap into research leads. Finds possibly shared ancestors, the same deed on both sides, people who lived in the same place at the same time, shared places and surnames, and where each side was per half century. Use when asked to compare families, look for overlap, shared places or times, "zijn we familie", "waar kwamen onze families samen", or leads between two trees.
---

# Comparing two ancestries

`npx kwartiertje compare <side> [<side>]` does the work. A side is a person and all their ancestors:

- `<person-id>`: someone in this family folder;
- `<folder>`: the root person of another family folder (`../de-vries-stamboom`);
- `<folder>:<person-id>`: someone in another folder.

With one side it is compared with this folder's root. Options: `--km` (default 10) and `--years` (default 15) set what counts as the same place and time; `--json` gives everything.

## Rules

- **The other folder is read-only.** Never write to it, and never copy its people, sources or notes into this folder. Its data belongs to another family; what you may keep here is a lead with a reference ("possibly the same deed as B12 in the De Vries folder").
- **Living people and family knowledge (grade F) are left out** by the command. Keep it that way in what you write: no names of living relatives from the other side.
- **A lead is not a finding.** Same name and year, same village, same surname: none of it proves kinship. A shared ancestor needs the deeds on both sides to agree (parents, ages, places), and then it is still for the person to decide; ask with `kwartiertje ask --kind identity` on the strongest source.
- **Big cities say little.** Two people born in Amsterdam in the same decade is not a lead; the command marks cities and ranks them last.

## Steps

1. If either side reports facts without coordinates, run `npx kwartiertje geocode` in that folder first (only in your own folder; mention it for the other one).
2. Run the comparison and read the sections in order of value: shared ancestors (only when a person matches as "zeker": same name and the same deed, plus a matching partner, birth year or id), possibly the same person ("niet" means their lives cannot overlap), same deed or scan, same place and time ("sterk" and "mogelijk" first), pairs the shared ancestors explain, the same patronymic in the same place (possibly brothers or sisters), shared places, shared surnames.
   A shared ancestor is only as strong as the weakest link on both lines down from it: open the Verband view (below) and report that grade.
3. For every lead worth following, add a research task in this folder: `npx kwartiertje add task --text "<what to check, where, which years>" --people <ids on this side> --priority 2`. Name the other side's people and sources in the text only as needed to find them again.
4. Report: the three to five best leads with their evidence (source ids, places, years), what would confirm or rule each out, the per-half-century picture in two or three sentences, and the tasks you added.

The viewer shows the same comparison on a map with a time slider: `npx kwartiertje start --with <other folder>`, then Plaatsen → Samen. With `--with`, Verband also searches the other folder's people and joins the two trees at the "zeker" matches, with the evidence and grade of every step.
