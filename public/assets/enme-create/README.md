# Create Conversation assets

Reverified against Figma file `z8CvVv7ZSvsaI9LPICFqFe`, screen `124:2070`, 2026-11-29. Fresh exports exactly match these existing local files (SHA-256); no duplicate runtime assets retained.

| Asset | Authoritative node | Dimensions / usage |
|---|---|---|
| `conversation-illustration.png` | `125:2709` | Source illustration, object-contained in 400×275 logical slot at 440px screen width; decorative, no interaction |
| `arrow-right.svg` | `I128:2910;34:4;33:138`, icon `33:137` | Original 24×24, viewBox `0 0 24 24`; Continue action; no independent action |

Illustration SHA-256: `2405915ECE9740600A74DF404D65C45696BAB4C3CFEB5D611C2DC79F5B3AF860`.
Arrow SHA-256: `BFF849817CE309E734B03127F48AE3888A3A9DDB6F3BF4668E7CE77A790C87A7`.
Enme button instances: primary `128:2910` / family variant `34:2`; secondary `128:2927` / variant `34:43`; family `34:166`. Existing React styles provide default and focus; overlay-scoped hover/pressed relief adds feedback without changing artwork.

December 10 approved refinement: people-connected.svg is a new user-authorized minimal two-person / bidirectional communication icon for the Another person card. 32×32 viewBox, 1.8px rounded strokes, original Home deep teal #14695F. Decorative only; no standalone interaction. This asset is not a Figma export. Illustration and original SVG assets remain unchanged.

Conversation options alignment (December 10): sparkle.svg is user-authorized 32×32 artwork matching people-connected.svg's #14695F, 1.8px rounded stroke style. chevron-right.svg is a subtle 12×12 decorative direction cue on the active option only. Both are new authorized SVGs, not Figma exports. AI remains disabled with a muted icon.

User-selected replacement (December 10): people-communication.png is Karen's exact uploaded 'Icono de comunicación entre personas.png', copied unchanged. SHA-256 D5775ED8C1333C349A1295A79110042FA0DF14E6B73897002E263C85EC3A7723. Decorative 32×32 rendering in Another person; no recoloring, crop, regeneration or Figma provenance claimed. The existing sparkle, chevron, spacing and behavior remain unchanged.

Icon sizing refinement: original people-communication.png remains unchanged. Its 40px display viewport uses a transparent-margin crop derived from alpha bounds, preserving artwork proportions and colors. Sparkle's original paths/strokes are unchanged with a tighter viewBox (2 0 29 29), also displayed at 40px. Both decorative wrappers center vertically with 16px text spacing; disabled sparkle remains muted.
