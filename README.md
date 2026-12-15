# Enme

A research prototype for human-controlled communication between an American Sign Language (ASL) user and a spoken-English user. Developed for Karen Lorena Calderón Quesada's master's thesis at New York Institute of Technology.

This repository contains a standalone local usability demo of the existing Enme interface. **Signing interpretation is scripted MOCK output, not recognized ASL.** Real experimental ASL models and private research records are not distributed here.

## Try it locally

Use desktop Chrome, Node.js 22.12 or newer, and npm. You do not need Python, an NVIDIA GPU, a Cloudflare account, an API key, or a paid service.

```sh
git clone https://github.com/karenlorena0922-hub/enme-prototype.git
cd enme-prototype
npm ci
npm run setup:positioning
npm run build
npm start
```

Open **http://127.0.0.1:5175/?lab=testing** in Chrome. Leave the terminal running. Ctrl+C stops the frontend and local session server.

You can also choose **Code → Download ZIP** on GitHub, extract the folder, open a terminal there, and run the four `npm` commands above. Do not open `index.html` directly: the session server must be running.

`setup:positioning` copies the pinned MediaPipe runtime from npm and downloads three small official positioning models (about 21 MB), validating their sizes and SHA-256 hashes. Together with the runtime, the local resources use about 44 MB. They run on your computer after setup. They detect face, hands and body visibility; **they do not interpret sign language**. Internet access is needed for the initial npm/model downloads. Real browser speech recognition may also require internet access.

If the default ports are occupied, use:

```sh
npm start -- --port 5185 --worker-port 8795
```

Then open http://127.0.0.1:5185/?lab=testing. `npm run dev` is intentionally replaced by `npm start`, which starts both required local servers.

## What is real and what is simulated?

| Capability | This demo |
| --- | --- |
| Camera preview | Actual camera, after explicit permission |
| Positioning/tracking | Local MediaPipe detection, not ASL recognition |
| Signing interpretation | Deterministic, clearly disclosed scripted fixtures |
| Speech-to-text | Actual browser speech recognition in REAL browser-speech mode; separate MOCK and controlled-error conditions |
| Text entry, review and correction | Functional, private until explicit Send |
| Delivery | Actual authenticated local session transport and recipient acknowledgments |
| Speech playback/mute | Browser text-to-speech, subject to browser/device support |
| QR pairing | Genuine single-use invitation; physical phone requires LAN reachability |
| Research notes/export | Local browser records and user-requested JSON/CSV export; no previously collected participant data included |
| How2Sign, OpenASL, WLASL and GPU inference | Not included; unavailable choices are disabled |

The demo is not a validated ASL translator or a substitute for an interpreter. A correct scripted sentence is not a recognition result.

## Walk through the tasks

The two phone-shaped previews run on the laptop. Signing is on the left; Speaking is on the right.

1. **Establish Connection:** Start Scenario → sign-language button → Another person → Create QR code. Scan with a physical phone only after configuring the optional LAN mode below. The phone validates the invitation; the laptop previews show the two participants. A local two-browser redemption test is also possible, but it is not physical-phone verification.
2. **Signing Conversation:** Select Scenario 02 and start. Follow the preparation and camera-consent controls. Start signing and finish capture. Read the scripted interpretation, optionally correct it, and explicitly Send. The other preview receives the committed message. Camera movement does not determine the scripted words.
3. **Signing Correction:** Start Scenario 03. Review the scripted uncertain segment. Use Correct → Sign again or Type instead. Review/apply the proposal, then Send. Original drafts survive canceled correction.
4. **Speaking & Correction:** Start Scenario 04. Use the microphone only after reviewing the processing disclosure. Speak, review or edit the finalized transcript, then Send. You can choose the correction variation and its separately disclosed controlled-error/MOCK conditions.

Scenarios 02–04 can start independently without QR scanning. Both participants also have a persistent **Type a message** composer that works without camera or microphone permission. Keep research participant IDs anonymous. Export before clearing browser storage or changing browser/profile/origin.

## Optional: scan the QR from a physical phone

Connect the phone and laptop to the same private Wi-Fi network or a laptop hotspot. Find the laptop's private IPv4 address and restart in LAN mode:

```sh
npm run start:lan -- --origin http://192.168.137.1:5175
```

Replace the example address with your actual laptop/hotspot address. Keep the researcher dashboard open at **127.0.0.1** on the laptop; the phone uses the LAN invitation URL. Before creating a new QR, check that the phone can open `http://YOUR-LAPTOP-IP:5175/?hybrid=redeem` in its browser. Use a fresh QR after changing the origin. Invitations are single-use and expire after ten minutes.

School/guest Wi-Fi may isolate devices. A connected Wi-Fi icon alone does not prove the laptop server is reachable. Windows may require an inbound firewall rule for the frontend port, restricted to your private network. This launcher never changes firewall settings. The session Worker stays on loopback; only the frontend and permitted pairing routes are exposed in LAN mode. Do not expose this development server to the public internet.

## Privacy and limitations

- No camera/microphone starts on page load. Camera preview and positioning remain local. This demo starts no remote ASL inference or training.
- Browser speech recognition may send audio to the browser provider; read its disclosure before enabling the microphone. Speech availability varies by browser, OS, network and language support.
- Drafts are private until explicit Send. Conversation content is held by the temporary local session; ending/expiration follows the existing session lifecycle. Research exports exclude private transcripts, messages, frames and landmarks.
- Research records are saved in browser-local storage on the same origin, not backed up to GitHub or synchronized between computers. Comments are manually entered; avoid names/private content. No subjective observations are filled automatically.
- The initial setup downloads official positioning resources; subsequent positioning does not upload frames. Third-party terms are documented below.
- This is a development/research prototype, not a production deployment. Physical-device, accessibility and linguistic evaluations are separate from automated fixtures.

## Development checks

```sh
npm test
npm run check:worker
npm run build
npx playwright install chromium
npm run test:browser
```

Browser regressions use simulated camera media and injected speech events. They test genuine local session delivery, but do not verify physical hardware or ASL meaning. Test-generated screenshots/results stay in ignored `evidence/`, `test-results/` and `playwright-report/` directories. Never commit participant exports or credentials.

## Project structure

- `src/testingLab/`: researcher dashboard and participant flows.
- `src/capture/`, `src/positioning/`, `src/speech/`, `src/interpretation/`: modality boundaries and provenance.
- `worker/`: existing session, role, acknowledgment and lifecycle implementation.
- `public/assets/`: original interface artwork, fonts and the positioning worker.
- `scripts/dev-demo.mjs`: portable model-free local launcher.
- `scripts/setup-positioning.mjs`: pinned positioning resource setup.

The release preparation did not change the original thesis working directory. The separate CPU/CUDA model launchers, checkpoints, private inference services, historical logs and research datasets are deliberately excluded from this download.

## Attribution and reuse

Enme's original design, logo and implementation belong to the thesis project. This repository provides source for local research demonstration; it does not declare an unrestricted open-source license for the original project or brand assets. Third-party packages, fonts and icons retain their own licenses; see [THIRD_PARTY.md](THIRD_PARTY.md). Please contact the repository owner regarding redistribution or broader reuse.
