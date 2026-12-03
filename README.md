# pbixview

Opens Power BI files (.pbix) in the browser, read-only, with nothing sent anywhere.

- Report pages, drawn with numbers worked out by [daxlang](../daxlang): cards, tables, matrices, bars, lines, areas, pies, treemaps, scatter, gauges, KPIs, slicers.
- Every table, with sorting and CSV export.
- Measures, calculated columns, links between tables, row rules, Power Query text, and a box to try a formula.

Not drawn: maps, custom visuals, AI visuals. Not read: .pbit templates, reports whose data is on a server.

`npm test` uses sample files when they are on this machine. `test/tools/calc.ts` compares formulas with the results Power BI stored in a file.
