# Local demo release verification

Prepared December 14, 2026.

- Clean install from package-lock.json: passed.
- Production build and Worker type check: passed.
- Unit tests: 125 passed, one explicitly skipped historical private-model fixture.
- Browser regressions: 38 passed, 2 explicitly skipped archived Figma-comparison cases; 0 unexpected failures and 0 flaky cases.
- Camera/speech browser tests use simulated media/injected speech events. They are not physical hardware or ASL recognition verification.
- Pairing and delivery tests use actual local authenticated sessions and recipient acknowledgments. QR redemption uses a second local browser, not a claim of physical-phone reachability.
- Eight local positioning assets matched their preserved SHA-256 values; these resources download during setup and are not committed.
- 278 original source/asset files checked unchanged. The release is an isolated copy.
- The staged file list was checked for private service/research directories, model binaries and credential patterns before publication.

The distributed copy changes only launch/setup/configuration, documentation/tests, the browser title and disabling unavailable ASL provider choices. Original session, camera/capture, correction and delivery logic remain intact. No paid service, training or inference job was started.
