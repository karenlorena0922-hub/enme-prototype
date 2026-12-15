# Speaking brand transition · original Figma assets

File `z8CvVv7ZSvsaI9LPICFqFe`, Testing page `29:86`, inspected 2026-11-29.

| Local asset | H-CONV-03 reference | H-CONV-04 reference | Native dimensions |
|---|---|---|---|
| `brand-symbol.svg` | `1034:5871`, frame `1034:5846` | `1031:5570`, frame `1031:5420` | 221.52×202.074; original gradient and paths |
| `brand-wordmark.svg` | `1034:5895` | `1031:5571` | 198.061×34.1474; original white vector wordmark |

Both frame exports hash-match for each asset, so one exact local SVG is reused for each pair. No generic branding, flattened screenshot, temporary URL or regenerated paths are used. Figma confirms both wordmark nodes visible, opacity 1, white fill.

Composition: black 440×956 frame; group x95.5, y269, width253, height349; centered children with 33px gap. Existing desktop device scaling handles resizing the complete 440×956 preview.

Original motion data: `evidence/speaking-brand-motion-source.json`; directly emitted CSS keyframes in `src/testingLab/screens/speaking-brand-motion.css`. Source cohort is 3400ms, once, with distinct symbol/wordmark timing. Additional short opacity transitions are presentation refinements; reduced motion shows the settled source assets immediately.

H-CONV-05 `834:10289` was inspected for the next-state contract and visual reference only. Its Connecting layout, illustration, controls and navigation are deliberately not implemented in this increment.
