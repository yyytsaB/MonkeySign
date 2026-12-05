# MonkeySign backend

There is no backend service yet, on purpose.

MonkeySign currently runs entirely in the browser:

- Hand tracking (MediaPipe) and pose scoring run on the learner's device.
- No camera frames, landmarks, or personal data are sent to a server (RA 10173 minor-safety requirement).
- Curriculum is static JSON bundled with the frontend; preferences and progress stay in browser storage.

Cloud accounts and sync are deferred until after the MVP. If an approved milestone adds them, the
server lives in this folder as its own npm workspace, and the frontend talks to it only through an
outbound port adapter (`frontend/src/adapters/secondary/`), so the domain and application layers do
not change.
