---
name: page-book
description: Page through an unindexed register image by image in an archive viewer (Archion, Arkivalieronline/Rigsarkivet, FamilySearch films, church books, garrison or burial books) in a Kwartiertje family folder. Use when a record has no name index and has to be found by date. Keeps a page map so dates can be jumped to, records which images were read for what, and keeps the image server from blocking you.
---

# Paging through a book

0. **Whole book first.** Before paging, look for a way to get the whole volume at once: a download or PDF button for the book (FamilySearch library books, some regional archives), an inventory download (Westfries Archief, some Mais sites), or a text view. Paging a 400-image book one image at a time takes an hour and usually ends in a captcha; the PDF takes a minute.
   - A free whole-book download: ask the person once (it can be hundreds of MB), then `npx kwartiertje book <id> attach <pdf> [--origin <url>]` and `npx kwartiertje book <id> search "<name>"` for the images to read. A PDF with a text layer is searched locally; one without is read image by image with read-scan from the local file, with no viewer and no rate limit.
   - A paid or counted download (Archion's pass): never the whole book; plan the images you need and ask per image.
   - A printed book (village genealogy, Ortssippenbuch, transcription) in a viewer with a text view: read the text with `get_page_text` or from the page, not from screenshots.
   - If you are a sub-agent and none of this is in your brief, check for the download button anyway and report it before you start paging.

1. **Map first.** `npx kwartiertje book` lists known books. For a new one: `npx kwartiertje book new <id> --title "<register, place, years>" --url <viewer url> --images <count>`. Look at the first, last and a middle image to find the sections (baptisms, marriages, burials) and record what you see: `book <id> anchor <image> <date> --section Dopen`.

2. **Jump, don't walk.** `book <id> where <date> [--section …]` estimates the image from the anchors. Open that image, read its date, add it as an anchor, and repeat; two or three jumps usually land on the right page. Add every date you see as an anchor, so the map gets better for everyone.

3. **Before reading a stretch,** check `book <id>`: if the range was already read for the same names, do not read it again. Look first for a name register: some volumes have one at the front or back, and some archives keep it as a separate volume.

   Registers are not always in date order: pages were bound out of order, a clerk filled in a late entry where there was room, or wrote "zie fol. 12" to a later page. Follow those cross-references, and anchor each image by the date it shows, not by its place in the sequence.

4. **Go slowly.** One image at a time, no rapid paging, no parallel agents on the same viewer, no scripted downloads of the image server (image servers block that quickly). If the viewer slows down, errors or shows a captcha, stop: `npx kwartiertje hosts cool <host> "<what happened>"` and hand a captcha to the person. A captcha on a book is a sign to change method (step 0, a volunteer lookup, the reading room), not to page the same book again more slowly.

5. **Use the best copy.** Some archives offer a colour rescan next to the old black-and-white scan, or a second copy of the register written by another clerk (Danish church books from 1814, Dutch civil registers). The colour scan is sharper; the second copy settles a doubtful name. Their image numbers differ: give each its own book map.

6. **Read in the viewer zoomed in,** or download the page (the download button saves only the page that is open) and `npx kwartiertje capture <Bxx> --download --origin <viewer url>`, then read it with the read-scan skill. A screenshot of the zoomed-in page is fine when there is no download (`capture <Bxx> --file <png> --method screenshot --origin <viewer url>`). Free downloads need no yes per page; paid or counted ones (Archion's pass) need one for each download.

7. **Record the result, also when it is nothing:** `book <id> read <from>-<to> "<names and event you looked for>" [--found B12]`. A negative result is a result. When the whole window for a person was read and they are not there, also record it on them: `add searched <person|fam-id> --for … --where <Bxx or book> --years … --depth register`.

8. Found something: create the source with `add source` (archive, reference with image number, viewer url), then facts with the read-scan workflow.
