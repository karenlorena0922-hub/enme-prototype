# QR Introduction assets

Source: file `z8CvVv7ZSvsaI9LPICFqFe`, `133:3033`, inspected/exported 2026-11-29. Original SVGs only; no temporary runtime URLs or substituted glyphs.

| Visual | Figma node | Local asset | Source dimensions | Interaction |
|---|---|---|---|---|
| Back | `178:4367` | `back.svg` | 35×35, viewBox `0 0 35 35` | Home; 48px accessible target |
| Wordmark | `178:4371`, wrapper `178:4370` | `../signing-home/header-logo.svg` | 95×35 | Identity, alt enme |
| First card icon | `133:3265` within `168:3926` / `133:3264` | `../enme-session/qr-instructions.svg` | 41.25×41.25 in 55×55 slot | Informational artwork, not an invitation QR |
| Second card icon | `149:3775` within `133:3273` | `../enme-session/participants.svg` | 55×55 | Informational artwork |
| Button arrow | `I133:3221;34:4;33:138` | `../enme-create/arrow-right.svg` | 24×24 | Part of Create QR code button |
| Status bar | `133:3034` | Existing PreviewStatusBar / `../signing-home/status-bar.svg` | 416×52 at reference width | Existing local clock, desktop-only artwork |

Fresh wordmark, card icons and arrow exports hash-match the existing files. Duplicate downloads were discarded. SVG paths, colors, viewBox and original dimensions are untouched.

Enme button family `34:166`: primary `133:3221` / variant `34:2`; secondary `133:3222` / variant `34:43`. Reused `EnmeSheetButton` retains 216×56 wrapper and 208×48 visible surface. First card source `168:3926` has 144px content-derived height; second `133:3273` is 194px. These minimum heights preserve the source composition with shorter approved copy.
