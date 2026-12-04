- a synthetic legacy workflow (`fixtures/fixture-legacy.json`) yields `critical=5 / high=5 / medium=1`
- a clean workflow (`fixtures/fixture-clean.json`) whose **comments** mention `require('crypto')` and `process.env` yields `0 / 0 / 0`
- the manual checklist has exactly 6 items

The second one is the anti-noise assertion. A scanner that reports the example inside a comment as a defect is not usable, and that is exactly what the first version did.