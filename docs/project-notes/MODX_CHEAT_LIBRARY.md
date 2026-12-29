# ModX cheat library

The public `/modx/cheat-tables/` page is a static catalogue served by GitHub Pages. Visitors can search and filter entries and open their uploaded release downloads.

`docs/modx/cheat-tables/catalog.json` contains public metadata and explicit release asset links. The catalogue excludes repository trees, source previews and automatically generated source archives. Release notes remain available on the hosting service.

To refresh the latest stable release assets, run `node tools/snapshot-modx-cheat-trees.mjs`, review the catalogue diff, run `npm test`, and deploy the site. The script reads the public GTAHub and GitHub release APIs. If either request fails, it leaves the existing catalogue unchanged. The script name is retained for compatibility with existing commands.

Never put credentials, private URLs or unpublished files in the catalogue.
