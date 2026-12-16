# pbixview

Opens Power BI files in the browser, read-only, with nothing sent anywhere: the report pages are
drawn, and every figure is worked out from the data and the DAX formulas stored in the file, by
[daxlang](https://github.com/hikashop-nicolas/daxlang).

It is the Power BI viewer of [Omnitext](https://github.com/hikashop-nicolas/omnitext).

## What it opens

- **.pbix** reports, with their data (the VertiPaq model inside the file is decoded here).
- **.pbit** templates: the report and its formulas, without data.
- **.pbip** projects, as a zip or the files of their folder (TMDL or model.bim, PBIR or report.json).

A template or project has no stored data, but its calculated tables and columns are worked out
here, so a model made of DAX formulas alone shows everything. `examples/Harbor Bakery` is one,
with made-up figures (`examples/make-harbor-bakery.py` writes it).

Files protected with a sensitivity label cannot be read, and the viewer says so.

## What it shows

- **Report**: the pages as laid out in Power BI, or stacked on a narrow screen. Cards, tables,
  matrices (expand and collapse), bar, column, line, area, combo, ribbon, waterfall, funnel,
  scatter, pie, donut, treemap, gauge, KPI, maps (filled, bubble and shape maps), slicers (list,
  dropdown, range, relative dates), text boxes, shapes, images, buttons, page and bookmark
  navigators, Q&A, key influencers, decomposition tree, smart narrative, forecasts.
- **Interaction**: slicers and clicks filter the page, cross-highlighting, drill down and up,
  drill through, tooltip pages, bookmarks, conditional formatting (colours, data bars, icons,
  web pictures), dynamic titles and formats, theme colours, "view as" a security role.
- **Data**: every table, sorted on any column, saved as CSV.
- **Formulas**: measures, calculated columns and tables, relationships, roles, and a box to try a
  DAX formula against the data.
- **Queries**: the Power Query (M) text of each table.

Zoom (slider and pinch), a focus view for one visual, and a full screen button are built in.
Custom visuals run in a sandboxed frame with no network access; R visuals and those that need an
online service fall back to their data.

## Use

```ts
import { createPbixView } from 'pbixview';
import PbixWorker from 'pbixview/worker?worker'; // Vite; any way of making a module worker works

const view = createPbixView(container, { bytes, filename: 'Sales.pbix' }, {
  worker: () => new PbixWorker(),          // reads the file and runs the queries off the page
  allowOnline: async (what, hosts) => confirm(`Load ${what} from ${hosts.join(', ')}?`),
  onExport: (name, blob) => save(name, blob),
  onFullscreen: () => toggleFullscreen(),  // shows a full screen button; report back with setReadingMode
});

view.back();      // closes the page menu or the focused visual; false when nothing was open
view.destroy();
```

Options: `language` (English and French are built in), `i18n` (any string replaced), `worker`,
`allowOnline` (asked before a web link, a picture or the list of places is fetched; without it the
browser's own question is asked), `placesUrl`, `onExport`, `onFullscreen`.

Towns and postal codes on a map are found on the device, in a list made from
[GeoNames](https://www.geonames.org/) (CC BY 4.0) by `scripts/places.mjs`. It is downloaded once
(7 MB, after `allowOnline`) and kept; no name from the file is ever sent.

Without a worker everything runs on the page, which is fine for small files. With one, tables
over 10,000 rows stay in the worker and the page only draws.

The pieces are exported too: `readPbix(bytes)` gives the model, report and queries;
`readModel` and `readReport` read one part.

## Checks

`npm test`. Sample files are used when they are on this machine. `test/tools/calc.ts` compares
our results with the ones Power BI stored for calculated columns and tables; `test/tools/oracle.ts`
compares visual totals with CSV exports made by Power BI.

## Licence

MIT. See NOTICE for the code learned from or ported from other MIT projects (the XPress9 decoder,
pbixray).
