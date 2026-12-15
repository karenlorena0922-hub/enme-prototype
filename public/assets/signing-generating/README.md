# Generating · original Figma assets

File `z8CvVv7ZSvsaI9LPICFqFe`, D-CONV-05 `289:2215`, inspected 2026-11-29. No redrawn or generated replacements.

| Local file / reused asset | Authoritative node | Dimensions / usage |
|---|---|---|
| `illustration.png` | `289:2233`, within `289:2232`; component parent `1093:6626` | Original 357×413 component export, fitted proportionally into the 413px-high illustration slot |
| `dots-1.svg`, `dots-2.svg`, `dots-3.svg` | Set `149:3838`; variants `149:3839`, `149:3843`, `149:3847`; screen instance `289:2228` | Unmodified 48×48 SVGs; step through original variants over 1.2s |
| `status-bar.svg` | `289:2216` | Original 421×52 warm-surface artwork; reused PreviewStatusBar masks the sample time with local time and suppresses the component on mobile/standalone |
| `../signing-qr-intro/back.svg` | `289:2219` | Existing exact 35×35 artwork; Back target 48×48 |
| `../signing-home/header-logo.svg` | `289:2222` | Existing exact 95×35 wordmark |
| Existing Enme secondary button | `289:2235`, family `34:166`, secondary `34:43` | 216×56 outer, 208×48 visible |

The illustration is a VIDEO fill in Figma. The export tool exposes a still frame, not the original video bytes; that original frame is used unchanged. The full illustration video is not reproduced. The animated dots use original SVG variants, not replacement circles. The screen instance overrides dot Y from 28 to 41px; its exact 13px baseline offset is preserved in scoped CSS. Reduced motion holds variant 1 static.

No temporary Figma asset URLs appear in runtime code. Figma reference screenshot is evidence only and is never rendered as the application screen.
