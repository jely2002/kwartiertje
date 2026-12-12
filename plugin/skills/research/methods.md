# Research methods

Techniques that found records the plain name search missed, and checks that caught mistakes. Read this when an open end resists the usual searches, and before an audit of the direct line.

## 1. When the name search finds nothing

The record is often there under another name or in another role.

- **Read the whole result list first.** Web indexes show the first page of hits; click "more" or the next page and open each snippet until the list ends. A name is only absent once you have seen every page; give the total number of hits when you report a negative.

- **Search the partner.** A man's death may be indexed only under his wife ("echtgenoot van …"), with a shortened or different first name. Search her with `--role Partner`. The same goes for a widow, a mother in her child's record, a witness.
- **Women under another name.** A woman can be filed under her husband's surname, or her second husband's. In Danish and German records a wife may be named after her husband in the possessive ("Jenses": Jens's wife). A divorced woman is sometimes written down as a widow.
- **A widow who is missing from the death index** is often in the population register, which gives the date and place of her death or departure.
- **Index traps:**
  - a patronymic plus "van <place>" flattened into one surname ("Jan Pietersz van Dam" indexed as surname "Pietersz van Dam" or "van Dam");
  - the father's first name indexed as the child's surname;
  - banns dates indexed as marriage dates (and the other way round);
  - an overwritten date in the register giving two or three different dates in different indexes.
- **Yearly name tables** (tienjarige tafels, jaarregisters) also list residents who died elsewhere. A missing entry means the person had moved, not that they were alive.
- **Bracket an unknown date.** Between the last record that shows someone alive and the first that calls them "wijlen" or a widow, search every year. Banns were proclaimed on Sundays: when a date's year is disputed, check which reading falls on a Sunday.

## 2. Read the whole act

The index gives the main persons; the act gives more.

- **The list of documents handed in** at the end of a marriage act (often faded, after "overgelegd" or "produceerden") names where the banns were also read, which is the home parish of someone from elsewhere, militia papers, a declaration that two spellings are one person, or the death certificates of the parents.
- **Who reported a death** decides how much the age and birthplace are worth: a son is better than a neighbour or an undertaker. Note the reporters and their relationship.
- **Acts often run over two images**: get both.
- **Signatures** across deeds can show that two records are the same person, or two different ones.
- **Marginal notes** record recognitions, legitimations, divorces and name changes.

## 3. Children born outside marriage

- A child may be recognised by the father in its birth act or later before the registrar, or legitimated at the parents' marriage (the marriage act names the children).
- No father named ("vader onbekend", "Nn") is not a dead end: look for a marriage of the mother within a few years that legitimates the child, and for the father as a witness at the birth.
- From 1838 the Dutch Civil Code did not allow a child conceived in adultery to be recognised. A married man's child by another woman therefore stays without a father on paper.
- When the child takes the mother's surname, the male line runs through the mother's father. Branch and research accordingly.

## 4. Family stories

- Turn the story into what the records should show ("came from Belgium" means a birthplace abroad in a marriage act, a non-local baptism, a foreigner register), then look for the record that would contradict it, not only the one that confirms it.
- The generations give a lower bound: a move "a few generations back" must be at least as early as the oldest ancestor born in the new place.
- Record the story as grade F with its teller and date; it stays F until a record backs it.

## 5. Starting from a living person

- One source of kind `familie` per informant or message, with the date it was given.
- Family booklets and letters often contain living relatives and their addresses: keep the scan in `scans/`, and do not copy those names into notes or bios.
- A relationship worked out rather than stated ("must be her aunt") is marked as inferred (grade H) until a record states it.
- A generation still closed by the waiting periods is reached through its parents' marriage or a sibling's record that is already public, or by asking the person to request the record.

## 6. Foreign origins

Signs that an ancestor came from abroad: a first name unusual for the place, a Lutheran or Walloon church, a soldier or sailor, an attestatie from elsewhere, a birthplace the clerk wrote by ear.

- **Soldiers** of the Dutch Republic often came from Germany and Switzerland. Regiment rolls (stamboeken) at the Nationaal Archief give the birthplace per man; regimental church books in Germany (see archives.md) follow the regiment.
- **Lutheran membership books** name where an immigrant came from ("uyt …") and with which attestatie.
- **Place names written by ear** need a gazetteer and some reading aloud. Try sounding out the Dutch spelling in the other language.
- **Surnames**: the oldest spelling found is usually closest to the original. Search that one in the home country.
- **The home parish** sometimes recorded the death of an emigrant abroad, or the baptism of a child born abroad, in its own register.

## 7. Record groups that are easy to forget

- **Militia registers** (from 1811, by birth year): age, description, parents, and exemptions "for a brother in service", which name siblings.
- **Navy and VOC service records**: ships, ranks, pay, and often next of kin.
- **Estate returns (memories van successie, 1818 and later)**: the heirs, their relationship and where they lived, and land by cadastral section and number. Some are indexed on Open Archieven (`--source-type`).
- **The 1832 cadastre and deeds of transfer**: trace a farm back from a later owner's estate return to the 1832 parcel and then through older deeds to the family.
- **The 1811 resident lists** (registers of the population in the French period) in some towns.

## 8. Checking what you have

- **Audit the weakest link.** List the direct line with the grade of every parent link (`npx kwartiertje show` on each family). Links that rest on an index only (grade I) or on a single agreeing point are the work list: get the scans for those first.
- **Check what a line researcher reports** before building on it: open the record it cites (`search --show`) and check the names, roles and date. Agents get roles wrong.
- **Run `npx kwartiertje reviews` before calling a reading unconfirmed**: the person may have answered it already.
- **A spare agent on a side question** ("is the family in the next town the same one?") settles it without holding up the line. Give it the one question and a small budget.
- **Divide the budget** between parallel researchers; do not give each the whole budget.

## 9. Portraits and photos

Online searches for portraits of 19th-century people rarely find anything. Ask the family first. A photo goes in as a source (kind `familie` or the archive's), then `npx kwartiertje add portrait <person> --source Bxx --file <file in that source> [--position "50% 30%"]`.
