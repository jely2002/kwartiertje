---
name: process-reviews
description: Process review questions a person has answered in the Kwartiertje viewer (Controle inbox) - apply confirmed or corrected readings, attach uploaded crops, and close the questions. Use when status or reviews shows answered questions, or when asked to process, handle or "verwerk" the reviews or the controle inbox.
---

# Processing answered reviews

`npx kwartiertje reviews` lists answered questions; `npx kwartiertje show Vxx` shows one with its source.

For each answered question:

- **yes** (reading confirmed): drop the doubt markers for that word in the source `notes`, and say the reading was checked ("bevestigd in Vxx"). Facts keep their grade; a confirmed reading of an original is still A.
- **no** with a correction: fix the reading in the source `notes`, then every fact, name, `aka` and bio built on the old reading. If the old reading may still be right, keep both and say which the person chose.
- **unsure**: leave the reading provisional; consider `--kind crop` asking for a better scan.
- **done** (a crop or scan was uploaded): the file is already in `scans/<Bxx>/` with a provenance row. Add it to the source with `npx kwartiertje capture <Bxx> --file scans/<Bxx>/<file> --method gebruiker` (it is recognised as already known and only listed in `files:`), then read it with the read-scan skill.
- **answer** (free text): apply what it says.

Then update bios the change touches and close the question with what you did: `npx kwartiertje reviews close Vxx "<what changed>"`. Never write or edit an `answer` yourself. Finish with `npx kwartiertje check`.
