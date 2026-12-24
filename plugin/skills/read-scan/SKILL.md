---
name: read-scan
description: Read a handwritten or printed archive scan (civil registry, church book, notarial deed, register page) in a Kwartiertje family folder and record the reading. Use when a scan needs transcribing, a name or date on a scan is unclear, or a source still says "lezing voorlopig". Enhances the image, reads it in strips, and parks unsure words for a human with ask before facts are built on them.
---

# Reading a scan

Readings are provisional until a person confirms them. Earlier mistakes came from reading a downscaled whole page ("Jens" that was "Jacob", "Tiernes" that was "Ternes"). So:

1. **Prefer the kwartiertje:scan-reader agent** for anything longer than a few lines or more than one page. Give it the file(s), what to look for (names, dates, the people involved) and the source id. It returns text, not images, which keeps your context small.

2. **Work on the full-resolution file**, never on a screenshot of a viewer when the original can be had (`fetch`, or the viewer's download button and `capture`).

3. **Enhance before reading.** `npx kwartiertje enhance <file> --px x,y,w,h` (grey, contrast stretched, local contrast, sharpened). Faded brown ink: try `--channel b`; red or stained paper: `--channel r`; very pale: `--invert`; a page scanned sideways: `--rotate 90`. For a full page use `--tiles 4` (or more) and read strip by strip. Try these yourself before deciding a word needs a better scan. PDFs from archive viewers work directly, black-and-white (JBIG2) ones too; `--page <n>` picks a page. Many images and not sure which one? `npx kwartiertje enhance --sheet <files, folder or pdf>` puts them on contact sheets with their names. Do not write your own image scripts or look for PDF tools. Each output reports the pixel box it shows in the original.

4. **Transcribe literally**, in the original language and spelling, line by line. Mark doubt where it is: `"Hilletia(?)"`, `"R...rup"`, `[onleesbaar]`. Do not normalise names in the transcription; normalise only in the person's `name`/`aka`.

5. **Record it.** `npx kwartiertje add reading <Bxx> --grade A --summary "…" --stdin` puts the transcription in the source's `notes` as "Lezing voorlopig", sets the summary and marks the source as read. For more than a few readings, hand the scan-readers' reports to the kwartiertje:recorder agent. Keep what the entry says about how they lived, not only names and dates: tax class or trouwgeld (pro deo, 3, 6, 15, 30 guilders: roughly how well off they were), a house name, address or farm, whether someone signed or made a mark, the cause of death and who reported it, the jobs of witnesses and godparents, a soldier's regiment, a child born outside marriage, poor relief, renting ("zur Miethe"), where someone came from. Put it in the summary and the bio (see AGENTS.md, Bio and notes). If the source does not exist yet, create it with `npx kwartiertje add source … --stdin` (long notes via stdin).

6. **Cross-check before asking.** A name you cannot read is often written plainly somewhere else. Before you ask, look for it:
   - the same person in other records: their birth, marriage and death, their children's births, their parents' marriage (`npx kwartiertje search "<name>"`, `npx kwartiertje find "<name>"`);
   - a patronymic or second given name that should match the father's name (`Grietje "Hiddemij" Bos` is Grietje Hendriks Bos when her father was Hendrik);
   - the same name elsewhere in this deed (signatures, the margin, witnesses) and elsewhere in the folder.

   If that settles it, record the reading with the other source cited and say how it was settled; do not ask.

7. **Ask before building on doubt.** When a word that matters (a name, a date, a relationship) is still uncertain, park it: `npx kwartiertje ask <Bxx> "<question>" --kind reading --file <file> --px <box from enhance> --reading "<your reading>" --checked "<what you looked at and what it gave>"`. Use `--kind crop` when only a sharper scan from the archive viewer would settle it. Facts that depend on an open question get grade H or stay out until it is answered. Say in one line that you parked it; do not ask in chat, also not when the person is in the session: readings and crops always go through `ask`, so the answer stays with the scan.

8. **Save a crop the person should see** with `--save <Bxx>` on enhance; it is stored with the source as a crop of the original.
