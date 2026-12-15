# Original Figma SVG exports

File: z8CvVv7ZSvsaI9LPICFqFe. Frame 87:2718, 440×956. Exports are stored unchanged, including paths, paint, stroke and viewBox. These assets are not substitutes from Lucide or generated artwork.

| Local file | Figma source | Export dimensions | Interaction |
|---|---|---|---|
| menu.svg | 165:3923 within header 107:2333 | 24×24 | Menu; disabled in scenario |
| header-logo.svg | 168:3936 within header 107:2333 | 95×35 | Branding; no action |
| profile.svg | 107:2338, Icon=93:1876, enabled component 87:2889 | 48×48 including original padding | Profile; disabled in scenario |
| central-logo.svg | 112:3250 | 126×146.362 | Branding; no action |
| add.svg | 93:2086 | 36×36 | Add; disabled in scenario |
| sign-default.svg | 93:2545, component 93:2099 | 36×36 | Primary Sign Language setup entry |
| sign-pressed.svg | sibling component 93:2538 in set 93:2537 | 36×36 | Alternate original artwork, displayed during press |
| mic.svg | 93:2090 | 36×36 | Microphone; disabled in scenario |
| voice-mode.svg | 93:2088 | 36×36 | Voice mode; disabled in scenario |
| status-bar.svg | 87:4725 | 416×52 | Desktop-only system preview; noninteractive, original icon/cutout geometry |

Status bar source geometry: Time left24/top22, 14/20; camera cutout left196/top18, 24×24; Wi-Fi left346/top25, 17×17; signal left362/top25, 17×17; battery left384/top26, 8×15. Individual instance-child export IDs were rejected by the connector schema, so the complete visible 87:4725 instance was exported unchanged as SVG. Live local time covers only the source's outlined static clock. Signals and battery remain explicitly simulated artwork, not live telemetry.

The sign component set has two children with identical property names (`Active=Button, Pressed=Sign L Buttom`). The source does not label distinct Hover or Focus variants. Both original artworks are preserved; CSS adds an accessible focus ring and restrained token-based hover feedback, while the alternate mint artwork gives pressed feedback. No icon paths are redrawn. The 36px visual Sign Language icon has a 48px pointer area.

The profile glyph's isolated 93:1876 context was unavailable because Figma reported it was not on a visible page. Exporting the actual visible instance 107:2338 succeeded, preserving its original padding and glyph. No missing asset was improvised.
