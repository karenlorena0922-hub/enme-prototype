# Third-party resources

The original interface is preserved from the thesis prototype. Package versions are recorded in package-lock.json. This file does not override the licenses included with third-party resources.

- React and React DOM: MIT, distributed by npm.
- Vite: MIT; TypeScript: Apache-2.0; QRCode: MIT, distributed by npm.
- Cloudflare Wrangler/workerd and Cloudflare types: see their npm package license files. This demo uses the local emulator only; it does not deploy or provision Cloudflare services.
- MediaPipe Tasks Vision 0.10.32: Apache-2.0. The original license is retained in `docs/third-party/MEDIAPIPE-LICENSE.txt`. Runtime files are copied from the pinned installed npm package by the setup script. Positioning models are fetched from the official Google MediaPipe model bucket at pinned version-1 URLs, or the original generation-pinned pose object; exact URLs, sizes and hashes are in `scripts/positioning-assets.json`. See https://ai.google.dev/edge/mediapipe/solutions/vision for model documentation and applicable terms. No Uni-Sign, mT5 or ASL checkpoint is included.
- Lexend, Kodchasan and Inter: SIL Open Font License 1.1. Original OFL files accompany the fonts under `public/assets/fonts/`.
- Lucide researcher-dashboard icons: ISC. The original license accompanies them at `public/assets/testing-lab/icons/LICENSE`.
- Playwright: Apache-2.0; test browser binaries are obtained separately with Playwright's installer and are not committed.

Original Enme artwork and Figma-derived components are not relicensed as third-party open-source icons. The presence of an asset here does not establish a license to reuse the Enme brand separately.
