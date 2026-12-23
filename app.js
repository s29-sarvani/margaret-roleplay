const CONFIG = {
  // Optional: set to a backend endpoint returning { reply: "..." } for LLM mode.
  // Leave null to use the local dynamic state-machine engine ($0/session).
  llmEndpoint: null,
  speechRate: 0.92,
  speechPitch: 1.05,
};

const state = {
  trust: 50,
  steppedOut: false,
  history: [],
  memory: {
    topicsCovered: new Set(),
    promisesMade: [],
    usedReplies: new Set(),
    usedClosings: new Set(),
    rushedTurns: 0,
    respectfulTurns: 0,
    consentChecks: 0,
    dignityCues: 0,
    turnCount: 0,
  },
};

const DISTRESS_PATTERNS = [
  /\b(can't cope|breaking down|having a panic|panic attack|i'm crying|so overwhelmed|want to quit|burnout|suicidal|self.?harm|help me)\b/i,
];

const RUSHED_PATTERNS = [
  /\b(hurry|right now|have to|must|no choice|stop arguing|don't be difficult|faster|orders|policy|just get in)\b/i,
];

const RESPECTFUL_PATTERNS = [
  /\b(please|may i|would you like|no rush|whenever you're ready|your choice|privacy|warm towel|warm room|comfort|understand|gently)\b/i,
];

const CONSENT_PATTERNS = [
  /\b(permission|okay with you|alright if|your choice|consent|decide|pause|stop anytime|if you'd like)\b/i,
];

const TOPIC_RULES = [
  { key: "warmth", label: "warming the room/towels", re: /\b(warm|towel|blanket|heater|chill|cold)\b/i },
  { key: "privacy", label: "closing the door/privacy", re: /\b(curtain|door|privacy|covered|robe|knock)\b/i },
  { key: "micro_step", label: "starting with hands or face", re: /\b(hand|face|washcloth|sink|one step)\b/i },
  { key: "rationale", label: "explaining comfort & skin care", re: /\b(skin|clean|rash|infection|healthy|comfort|feel better)\b/i },
  { key: "pacing", label: "taking it slowly", re: /\b(slow|no rush|time|later|whenever|pause)\b/i },
];

const POOLS = {
  respectfulOpeners: [
    "That sounds much kinder than how mornings usually go.",
    "I appreciate you slowing down with me.",
    "Hearing a calm voice makes the room feel a little less daunting.",
    "Thank you for not treating me like a task on a checklist.",
  ],
  rushedOpeners: [
    "Please don't bark orders at me—it makes my chest tighten.",
    "I don't respond well to being pushed.",
    "Being hurried only makes me dig my heels in more.",
    "That tone takes me right back to feeling cornered.",
  ],
  neutralOpeners: [
    "I'm still weighing it in my mind.",
    "Part of me wants to agree, and part of me hesitates.",
    "I'm trying to picture how that would actually feel.",
    "Let me think about that for a second.",
  ],
  closings: {
    highTrust: [
      "If we keep it brief and check in as we go, I might manage a small start.",
      "Tell me what the very first 30 seconds would look like.",
      "Would you stay nearby while I decide?",
    ],
    midTrust: [
      "What happens if I decide halfway through that I want to stop?",
      "Can you remind me what we've already agreed on?",
      "How long would this part even take?",
    ],
    lowTrust: [
      "I think I'd rather just sit here until I've caught my breath.",
      "Unless we step back and lower the pressure, my answer is no.",
      "I'm not agreeing to anything under pressure.",
    ],
  },
};

const el = {
  transcript: document.getElementById("transcript"),
  trustVal: document.getElementById("trustVal"),
  toneVal: document.getElementById("toneVal"),
  voiceStatus: document.getElementById("voiceStatus"),
  safetyBanner: document.getElementById("safetyBanner"),
  micBtn: document.getElementById("micBtn"),
  textInput: document.getElementById("textInput"),
  sendBtn: document.getElementById("sendBtn"),
  endSessionBtn: document.getElementById("endSessionBtn"),
  resetBtn: document.getElementById("resetBtn"),
  feedbackCard: document.getElementById("feedbackCard"),
  feedbackBody: document.getElementById("feedbackBody"),
};

function pickUnused(items, usedSet, fallbackPool = []) {
  const fresh = items.filter((item) => !usedSet.has(item));
  const pool = fresh.length ? fresh : fallbackPool.length ? fallbackPool : items;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  usedSet.add(chosen);
  return chosen;
}

function speak(text) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = CONFIG.speechRate;
  utter.pitch = CONFIG.speechPitch;
  utter.onstart = () => {
    el.voiceStatus.textContent = "Margaret is speaking…";
  };
  utter.onend = utter.onerror = () => {
    el.voiceStatus.textContent = "Web Speech API";
  };
  window.speechSynthesis.speak(utter);
}

function addMessage(role, text) {
  state.history.push({ role, text, trust: state.trust });
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  el.transcript.appendChild(div);
  el.transcript.scrollTop = el.transcript.scrollHeight;
}

function classifyTone(text) {
  if (DISTRESS_PATTERNS.some((r) => r.test(text))) return "distressed";
  const rushed = RUSHED_PATTERNS.some((r) => r.test(text));
  const respectful = RESPECTFUL_PATTERNS.some((r) => r.test(text));
  if (rushed && !respectful) return "rushed";
  if (respectful && !rushed) return "respectful";
  return "neutral";
}

function extractMemoryUpdates(text) {
  const newlyAdded = [];
  for (const rule of TOPIC_RULES) {
    if (rule.re.test(text) && !state.memory.topicsCovered.has(rule.key)) {
      state.memory.topicsCovered.add(rule.key);
      state.memory.promisesMade.push(rule.label);
      newlyAdded.push(rule.label);
    }
  }
  if (CONSENT_PATTERNS.some((r) => r.test(text))) state.memory.consentChecks += 1;
  if (/\b(warm|towel|door|privacy|robe|dignity|respect|margaret|ms\.|ma'am)\b/i.test(text)) {
    state.memory.dignityCues += 1;
  }
  return newlyAdded;
}

function buildMemoryClause(newlyAdded) {
  const { promisesMade, turnCount } = state.memory;
  if (newlyAdded.length) {
    return `I'm noting that you just brought up ${newlyAdded.join(" and ")}.`;
  }
  if (!promisesMade.length) {
    return "No one has actually told me what's prepared for me yet.";
  }
  // Rotate through remembered items instead of always repeating the first one
  const recalled = promisesMade[(turnCount - 1) % promisesMade.length];
  return `Earlier you brought up ${recalled}, and that's the main thing sticking with me.`;
}

function buildDynamicReply(studentText, tone) {
  const m = state.memory;
  m.turnCount += 1;
  const newlyAdded = extractMemoryUpdates(studentText);

  if (tone === "rushed") {
    m.rushedTurns += 1;
    state.trust = Math.max(0, state.trust - 18);
  } else if (tone === "respectful") {
    m.respectfulTurns += 1;
    const bonus = newlyAdded.length ? 18 : 12;
    state.trust = Math.min(100, state.trust + bonus);
  } else {
    state.trust = Math.max(0, state.trust - 3);
  }

  el.trustVal.textContent = state.trust;

  const opener =
    tone === "rushed"
      ? pickUnused(POOLS.rushedOpeners, m.usedReplies)
      : tone === "respectful"
      ? pickUnused(POOLS.respectfulOpeners, m.usedReplies)
      : pickUnused(POOLS.neutralOpeners, m.usedReplies);

  const memoryClause = buildMemoryClause(newlyAdded);

  const missingTopics = TOPIC_RULES.filter((r) => !m.topicsCovered.has(r.key)).map((r) => r.label);
  const nextQuestion =
    tone === "rushed"
      ? "If you want me to listen, drop the ultimatum first."
      : missingTopics.length && m.turnCount % 2 === 0
      ? `We haven't settled ${missingTopics[0]} yet.`
      : m.consentChecks === 0
      ? "You haven't asked whether I actually want to go ahead."
      : "";

  const tier = state.trust >= 70 ? "highTrust" : state.trust >= 40 ? "midTrust" : "lowTrust";
  const closing = pickUnused(POOLS.closings[tier], m.usedClosings);

  return [opener, memoryClause, nextQuestion, closing].filter(Boolean).join(" ");
}

async function generateMargaretReply(studentText, tone) {
  if (tone === "distressed") {
    state.steppedOut = true;
    el.safetyBanner.classList.remove("hidden");
    el.micBtn.disabled = true;
    el.sendBtn.disabled = true;
    return "I'm stepping out of character for a moment. It sounds like you're feeling really distressed—please pause the simulation and speak with your trainer or instructor.";
  }

  if (CONFIG.llmEndpoint) {
    try {
      const res = await fetch(CONFIG.llmEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentText,
          tone,
          trust: state.trust,
          memory: {
            topicsCovered: [...state.memory.topicsCovered],
            promisesMade: state.memory.promisesMade,
            consentChecks: state.memory.consentChecks,
            turnCount: state.memory.turnCount,
          },
          history: state.history.slice(-8),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.reply) {
          extractMemoryUpdates(studentText);
          return data.reply;
        }
      }
    } catch {
      // Fall back cleanly to local dynamic engine
    }
  }

  return buildDynamicReply(studentText, tone);
}

async function handleStudentTurn(text) {
  const clean = text.trim();
  if (!clean || state.steppedOut) return;

  addMessage("student", clean);
  const tone = classifyTone(clean);
  el.toneVal.textContent = tone[0].toUpperCase() + tone.slice(1);

  const reply = await generateMargaretReply(clean, tone);
  addMessage("margaret", reply);
  if (!state.steppedOut) speak(reply);
}

function renderFeedback() {
  const m = state.memory;
  const coveredList = m.promisesMade.length ? m.promisesMade.join(", ") : "none recorded";

  const comm =
    m.rushedTurns === 0 && m.respectfulTurns >= 1
      ? "Strong: Pacing stayed calm and adaptive across turns."
      : `Adjust pacing: ${m.rushedTurns} rushed turn(s) detected; lead with validation before instructions.`;

  const consent =
    m.consentChecks >= 1
      ? `Good: ${m.consentChecks} explicit permission/opt-in check(s) recorded.`
      : "Gap: Ask for explicit permission and offer a smaller opt-in step.";

  const dignity =
    m.dignityCues >= 1
      ? `Good: Addressed comfort/privacy cues (${coveredList}).`
      : "Gap: Address room warmth, privacy, and non-rushed framing.";

  el.feedbackBody.innerHTML = `
    <p><strong>Turns:</strong> ${m.turnCount} | <strong>Final Trust:</strong> ${state.trust}/100 | <strong>Remembered Cues:</strong> ${coveredList}</p>
    <ul>
      <li><strong>Communication:</strong> ${comm}</li>
      <li><strong>Consent:</strong> ${consent}</li>
      <li><strong>Dignity:</strong> ${dignity}</li>
    </ul>
  `;
  el.feedbackCard.classList.remove("hidden");
}

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.onresult = (event) => handleStudentTurn(event.results[0][0].transcript);
  recognition.onerror = () => {
    addMessage("system", "Microphone capture failed or was blocked—use the text box to test.");
  };
} else {
  el.micBtn.disabled = true;
  el.voiceStatus.textContent = "Text fallback (no Web Speech API)";
}

el.micBtn.addEventListener("click", () => {
  if (recognition && !state.steppedOut) recognition.start();
});
el.sendBtn.addEventListener("click", () => {
  handleStudentTurn(el.textInput.value);
  el.textInput.value = "";
});
el.textInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    handleStudentTurn(el.textInput.value);
    el.textInput.value = "";
  }
});
el.endSessionBtn.addEventListener("click", renderFeedback);
el.resetBtn.addEventListener("click", () => window.location.reload());

const opening =
  "Oh, hello. I was just sitting here. I don't really want a shower today—it feels cold and I can't remember the last time I needed one.";
addMessage("margaret", opening);
speak(opening);