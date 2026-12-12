# Archive routes

How to get through the archive websites that come up most. Sites change their layout; when a route below no longer works, find the new one in the browser and do not fall back to scripts.

Three rules hold everywhere:

- A host that `npx kwartiertje hosts` lists as browser-only is used in the browser. Do not try to get around a block: no faked user agents or referers, no probing an image server's URL parameters, no API keys or tokens taken from pages, cookies or shell history.
- Downloads from free archives need no yes per file: the person approves a batch once. Paid or counted downloads (Archion's pass, paid on-demand text recognition) need a yes for each one.
- Screenshots of a scan are fine when the viewer offers no download (`--method screenshot`). Take them at full zoom, one page or act per file.

## Open Archieven (`kwartiertje search`)

- **Names.** A wildcard works anywhere (`"Jan *sen"`, `"Pieter*"`), and a year range can go in the name itself (`"Pieter* 1770-1794"`), which is what `--year` does. `~name` is phonetic.
- **Roles.** `--role` searches one role only. A man whose own death will not turn up is often found by searching his wife with `--type Overlijden --role Partner` (or Echtgenote): the record may give him a shortened or different first name.
- **Record groups.** `--source-type` limits to one kind of source, as named in the results (BS Overlijden, DTB Dopen, Bevolkingsregister, Notariële archieven, militia and prison registers, estate returns). Without it, a name search also turns up 1811 resident lists, estate returns (memories van successie), prisoners' registers and military rolls.
- **Place.** Some archives give their own seat as the place for every record, not the parish. A filter on the real village then misses them. Search without `--place` and read the archive reference in `search --show` to get the real place.
- **Scans.** When the scan viewer on Open Archieven shows only the cover of the register, "Bekijk op bronwebsite" opens the record at the archive itself, which usually has the right image.
- **Down or a captcha.** Use the archive's own person search, or WieWasWie (its search form; the URL query is ignored). On a WieWasWie result, "Bekijk details" and then "Bekijk bron" links to the scan at the archive.

## archieven.nl sites (Mais)

Many regional archives run the same software (archieven.nl itself, and the sites of Noord-Hollands Archief, Het Utrechts Archief, Zeeuws Archief, Stadsarchief Rotterdam, Regionaal Archief Nijmegen and others). Their URLs share parameters:

| Parameter | Meaning |
|---|---|
| `mivast`, `miadt` | the archive (on archieven.nl: `mivast=0`, `miadt=<archive>`) |
| `mizig` | what to search: `100` persons, `0` everything (also court and notarial records), `210` inventories, `862` full text |
| `micode` | the toegang (archive group) |
| `minr` | an inventory item |
| `mizk_alle` | the search words |
| `miview` | `tbl` a result table, `inv2` the inventory tree |

- **Finding an act.** Search both spouses' surnames plus the year in `mizk_alle`: that usually lands on the act. `A OR B OR C` covers spelling variants in one query.
- **The person index may cover only part of the archive** (at some archives only the church registers). `mizig=0` searches everything, including court records.
- **Wrong image.** Embedded viewers and download links often open on the first image of the inventory number, the title page (file names ending `_0001` or `_001`). Open the inventory view (`miview=inv2` with `micode` and the inventory number), find the register, then work out the image: read the act numbers on one image, estimate the acts per image (two per spread in many years, one per page in others), type the image number in the viewer's number field and press Return. Two jumps usually land on it. The downloaded file's number can differ from the viewer's image number in either direction: check what the file shows before you attach it.
- **An act over two images**: download both.
- **An indexed register without a scan**: civil registers were kept in two copies. The other copy of the same year is often scanned under another inventory number: look in the inventory tree.
- **Old record links**: a persistent `hdl.handle.net/…` link still redirects to the archive's current website when the old record URL is dead.

## Scans by script: Memorix and IIIF

- **Memorix** record pages have a "Download scan" link of the form `images.memorix.nl/<code>/download/fullsize/<uuid>.jpg`. It redirects to `download-images.memorix.nl/…`, which `npx kwartiertje fetch <url> <Bxx>` takes. A thumbnail URL with the same uuid gives the same full-size image. In the browser that link starts a download rather than showing the image.
- **IIIF**: `<server>/iiif/…/<id>/full/max/0/default.jpg` is the full image. When the page shows only a small thumbnail, the full-size id is in the image requests the viewer makes after you page it (the page's loaded resources). That is a public image address, not a key.

## FamilySearch

The person signs in themselves; never sign in for them.

- **Go through the catalogue, not record search.** Catalogue search by place (`familysearch.org/search/catalog/results` with a place like "Netherlands, Zuid-Holland, <place>"), expand the record group (Church records, Civil registration, Probate records), and open the film or image group on the row ("Go to Image"). The catalogue item lists the image group (DGS) number per register section and years.
- **Jumping to an image**: click the image number field, select all, type the number and press Return. In a civil register, find the year's title page; act 1 is on the next image.
- **Full-text search** (`/search/full-text/results`) machine-reads handwriting. Terms are combined with OR and coverage has gaps: use it for leads, never as a negative.
- **Books** (`/library/books`): many printed village genealogies are scanned with "Search inside" and a text view. Find the book's catalogue record first; the viewer takes a page number in the URL (`#page=N`).
  - **Download the whole book** before anything else: the download icon at the top right of the book viewer (next to share) gives the whole book as one PDF, usually with a text layer. Ask the person (they can be several hundred MB), then `book <id> attach <pdf>` and `book <id> search`. Paging the viewer triggers a "verify you are human" check after about 15 images, even at several seconds per image.
  - Without a download, read the text view from the page (`get_page_text`, or the text inside `.openseadragon-canvas`), not from screenshots. Use the next-image arrow; changing the URL hash does not always load the page.
- **Index searches** show a first page of hits only: click "more" and expand each hit's snippet until the list ends before calling a name absent.
- Marriage supplements of large cities are often on FamilySearch films when the archive has no scans online.

## Archion (German Protestant church books)

Archion is paid: a pass allows a limited number of downloads and on-demand text recognitions. **Ask before each download and each text-recognition request.**

- **Plan before the pass.** Use the free catalogue (`archion.de/de/suche?location_name=…`, or the path `/de/alle-archive/<land>/<archiv>/<kirchenkreis>/<ort>`) to find which parish's books cover a village and for which years, and list every image you need before the person buys or uses a pass.
- **Transcribed books.** Where a book has machine-read text, the viewer's text panel can be read page by page in the browser and searched for spelling variants. It is a first filter: text recognition misreads names, so a miss is not a negative.
- **Soldiers.** A soldier and his family are often in no parish book of the town. Look for the garrison church book (Militärgemeinde) and the separate collection of regimental church books (Regimentskirchenbücher), which follow the regiment.
- **Volunteers.** Genealogy forums and societies (CompGen, Ahnenforschung.net, the Archion forum) take lookup requests. Posting is the person's call: suggest it in the report.
- An Ortsfamilienbuch or Ortssippenbuch is grade S: a lead to the register. The list of published volumes is on wiki.genealogy.net (it blocks scripts; use the browser) or in the German National Library catalogue.

## Agatha (Belgian parish registers, Flemish archives)

The person logs in. The record pages have no image link: go through the "Genealogical sources" register viewer.

- **One download per tab.** Chrome saves one download per Agatha tab and blocks the rest. Open a fresh tab for each download.
- Typing an image URL into the viewer often drops you back on image 1; use the next button or the thumbnail strip (the URL suffix is about twice the image number).

## Sites that block or are gone

- **openarchieven.nl** sometimes shows a reCAPTCHA ("Ik ben geen robot") in the browser. Go to the archive's own site for the record instead (the "View on source website" link), or hand the check to the person.
- **www.archieven.nl** returns 500 errors after about six record pages in a row. It is not a rate limit you can wait out quickly: the same Mais records and downloads are on the archives' own sites (westfriesarchief.nl/archieven/, zeeuwsarchief.nl/onderzoek-het-zelf/archief/ with the same parameters).
- **search.arch.be** (Belgian State Archives) has been shut down; it redirects to an end-of-life notice. Belgian registers are on Agatha and FamilySearch.
- **wiki.genealogy.net (GenWiki) and GOV** show an Anubis "making sure you're not a bot" wall to scripts. Use the browser; do not wait it out from a script.

## Arkivalieronline (Danish archives)

- **Colour rescans.** Many church books have a second link, "Ny scanning i farver". It is much sharper. Its images are two-page spreads, so the image numbers differ from the black-and-white scan; estimate from the ratio of the two image counts.
- **The second copy.** From 1814 a church book was kept in two copies by different clerks (Kontraministerialbog next to the Hovedministerialbog). Read a doubtful entry in both.
- **Name registers** exist for some books as separate volumes: look for them before paging.
- **A popup on every page change** is the rate-limit warning: stop and `npx kwartiertje hosts cool <host> "<what happened>"`.
- **Censuses** are transcribed and searchable by place and name at Dansk Demografisk Database (ddd.dda.dk). A village missing from the expected district is often filed under another parish: search the place name there.
- Links on these sites open new tabs; keep track of which tab is yours.

## Other sources

- **Nationaal Archief indexes**: VOC crews (VOC: Opvarenden; it wants the exact spelling, so also search Open Archieven, which carries the same index with wildcards), navy service records (Stamboeken Marinepersoneel) and army rolls. Use the origin and age in a VOC record to rule out namesakes.
- **Delpher** (newspapers): the browser search takes a date range and a paper (`delpher.nl/nl/kranten/results?query=…&coll=ddd`). Good for a ship's movements, notices of death and sales.
- **graftombe.nl** and **online-begraafplaatsen.nl**: 20th-century graves with dates and who shares the grave, without logging in.
- **House numbers**: cities renumbered their houses several times. For Amsterdam, amsterdamopdekaart.nl converts between the numbering systems of 1796, 1808, 1853 and 1875.
- **Historical maps**: topotijdreis.nl (maps per year, with polder, farm and estate names), PDOK (present-day buildings with their year of construction, so you can tell whether a farmhouse is the historic one), HISGIS and the 1832 cadastre for parcels and owners.
- **German place names** written by ear by Dutch clerks: Meyers Gazetteer (meyersgaz.org) lists places of the German Empire with their parish and registry office.
- **German archive portals** (archivportal-d, the state portals) mostly block scripts; use the browser.
