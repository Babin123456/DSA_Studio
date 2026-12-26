# Analytics data for contributors

Run this from your fork with Node.js 22 or later. The bundle contains three synthetic daily traffic rows and a versioned export manifest. It works offline with no API credentials.

```bash
npm run analytics:import
```

To save the validated JSON for downstream experiments, run the command directly so stdout contains only JSON.

```bash
node scripts/import-analytics-fixture.mjs > local-traffic.json
```

For work that requires real data, ask a maintainer for a reviewed aggregate JSON export and its matching manifest. Keep the files outside the fork if they contain private data. Pass both local paths to the same importer.

```bash
node scripts/import-analytics-fixture.mjs /path/to/manifest.json /path/to/traffic.json
```

The importer supports complete-day Vercel traffic JSON under version 1 of the [analytics contract](../issue-200-isolation-and-data-contract.md). It checks the checksum against the exact bytes of the data file, validates the row count and columns, and rejects incomplete days and duplicate facts. It prints the validated manifest and rows to stdout. Use the synthetic fixture in pull requests so other contributors can reproduce your changes.
