# Display QR invitation · original assets

Figma `z8CvVv7ZSvsaI9LPICFqFe`, D-CONV-06 `97:2040`, inspected 2026-11-29. Original paths, dimensions, colors and viewBox preserved.

| Visual | Figma node | Local source | Size / use |
|---|---|---|---|
| No download | `130:3022`, row `130:3023` | `no-download.svg` | 24×24, decorative |
| Expiration | `130:3019`, row `130:3020` | `expiration.svg` | 24×24, decorative |
| Back | `178:4354`, header `178:4353` | `../signing-qr-intro/back.svg` | Original 35×35 in a 48px accessible target |
| Wordmark | `178:4357` | `../signing-home/header-logo.svg` | Original 95×35 |
| Status bar | `97:2041` | Existing PreviewStatusBar / `../signing-home/status-bar.svg` | Desktop-only status artwork and local clock; suppressed on mobile/standalone |
| QR card | `128:3005`, family `34:389` | React layout + existing qrcode library | 256×256 dynamic QR, four-module quiet zone; 298px card height |
| Bottom button | `202:5013`, family `34:166` secondary `34:43` | Existing EnmeSheetButton | 216×56 target / 208×48 surface; original Continue demo label, disabled in live test |

Fresh Back and wordmark exports hash-match these existing files exactly; no duplicate assets retained. Source QR artwork opens a scripted Figma café view and is deliberately not used as a live invitation. Runtime QR encodes the server-issued token on the LAN redemption-only route.

Typography: existing Kodchasan SemiBold / Lexend variable plus original Kodchasan Light, stored as `../fonts/Kodchasan-Light.ttf` (Google Fonts source, existing `Kodchasan-OFL.txt` license). Greeting 28/30 Light; title 40/52 SemiBold; body 16/24 Regular; QR instruction 18/24 Medium.
