# India location autocomplete data

The bundled district names and their parent state/union territory names in
`src/data/indiaDistrictLocations.mjs` are derived from the Open Admin Data
India Administrative Divisions dataset:

- Source: https://github.com/open-admin-data/india-administrative-divisions
- Dataset file: `data/all-district.json`
- License: Creative Commons Attribution 4.0 International (CC BY 4.0)
- Retrieved: 2026-12-23
- Source records used: 635 district records

The project keeps only the English district and parent state/UT names needed
for local autocomplete search. The existing curated transport hubs remain
project-maintained entries in `src/data/sampleData.js`. This dataset is a
search convenience; users can still enter any location, and saved route text
is not canonicalized or changed by loading these suggestions.
