
## Margaret — Care Roleplay Simulation Prototype

Margaret is a browser-based roleplay simulation built for care-student training. It puts a learner in a realistic de-escalation scenario with **Margaret**, an 82-year-old resident with mild memory loss who is reluctant to shower, while tracking trust, tone, conversational memory, and safety without requiring a backend server or paid APIs.

---

### Core Scenario & Learning Goals

* **Persona:** Margaret, an 82-year-old resident experiencing mild memory loss and discomfort around bathing (cold bathroom, disorientation, fear of being rushed).
* **Training objective:** Practice dignity-preserving communication, explicit consent, micro-step negotiation (such as warming the room/towels, closing the door for privacy, or starting with a warm washcloth for hands and face), and calm pacing instead of ultimatums.
* **Debrief output:** End-of-session feedback summarizes turns, final trust, remembered comfort cues, pacing/communication, consent checks, and dignity cues.

---

### Architecture & Tech Stack

* **Zero-build static web app:** `index.html`, `styles.css`, and `app.js` served over HTTP (e.g., Python's `http.server` or VS Code Live Server) so browser speech permissions work reliably.
* **Voice & text I/O:** Uses the browser-native Web Speech API (`SpeechRecognition` for speech-to-text and `speechSynthesis` for Margaret's spoken replies), with a text composer fallback for environments without mic support.
* **Optional LLM hook:** Supports a `CONFIG.llmEndpoint` slot for external model responses while preserving local fallback behavior and rolling recent history.

---

### Simulation Engine & Safety Mechanics

* **Tone classifier:** Categorizes student inputs into `respectful`, `rushed`, `neutral`, or `distressed`.
* **Deterministic trust score (`0–100`):** Starts at `50` and shifts up or down based on tone and whether new comfort/consent dimensions are addressed.
* **Anti-repetition memory engine:** Tracks covered topics (`warmth`, `privacy`, `micro_step`, `rationale`, `pacing`), consent checks, dignity cues, and previously used openers/closings so Margaret rotates recalled details instead of looping canned lines.
* **Deterministic safety override:** Distress triggers run before dynamic or LLM dialogue generation, displaying a safety banner, locking inputs, and stepping out of character to escalate to a trainer or instructor.

---

### Repository & Submission Artifacts

* **GitHub repository:** `s29-sarvani/margaret-roleplay` (`index.html`, `styles.css`, `app.js`, and `README.md`).
* **Demo & documentation:** Paired with a 3-minute screen/voice walkthrough and a concise note covering design choices, limitations, per-session cost ($0.00 in local Web Speech mode; variable only if an LLM endpoint is enabled), and next steps.

---

### Known Limitations & Planned Improvements

* **Classifier & speech caveats:** Regex-based tone/topic detection can misread nuance or trigger false positives on gentle phrasing, and Web Speech support/latency varies across browsers and OS voice packs.
* **State & QA gaps:** Session state resets on reload (no LMS persistence or cohort analytics yet), and `SpeechRecognition` / turn-submission guards should be double-checked against duplicate triggers alongside transcript export features.
