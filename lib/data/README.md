# Reference data

## amsterdam-nummering.json

The Amsterdam renumbering register (omnummeringsregister) of the Stadsarchief Amsterdam, as published by amsterdamopdekaart.nl/nummering (`/assets/data/nummering.json`, retrieved 2026-12-20). It covers Amsterdam within the Singelgracht, not the later annexed municipalities (Watergraafsmeer, Nieuwendam, Sloten and so on).

One row per house: `[street, old street name, 1796 number, 1853 buurt letter, 1853 number, 1875 number, verponding number (1808)]`. A 0 or an empty string means the register gives no value.

## adamlink-straten.json

Amsterdam streets past and present from Adamlink (https://adamlink.nl/data, `adamlink-straten.geojson`, retrieved 2026-12-20), reduced to one point per street: `{ "<name>": [lat, lon, since, until] }`. The point is the middle vertex of the street's longest line; `until` is 0 for a street that still exists. Used for streets that no longer exist, such as those on Kattenburg before the rebuilding.

## Sources for amsterdam-nummering.json

Stadsarchief Amsterdam, Omnummeringsregister (https://www.amsterdam.nl/stadsarchief/themasites/downloads/omnummerregister/); compiled by contentecontent.com for amsterdamopdekaart.nl.
