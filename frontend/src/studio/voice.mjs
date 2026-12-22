// Role-aware Web Speech API voice selector so female executives (CEO, Marketing, HR)
// always select a female English voice and male executives (Finance, Operations)
// select a male English voice when available on the user's device.

export const AGENT_VOICE_PROFILES = {
  ceo: {
    gender: "female",
    lang: "en-US",
    pitch: 1.06,
    rate: 0.96,
    preferred: [
      "Microsoft Aria",
      "Microsoft Jenny",
      "Microsoft Zira",
      "Google US English",
      "Samantha",
      "Ava",
      "Emma",
      "Michelle",
      "Victoria",
      "Google UK English Female",
    ],
  },
  marketing: {
    gender: "female",
    lang: "en-US",
    pitch: 1.1,
    rate: 0.99,
    preferred: [
      "Microsoft Jenny",
      "Microsoft Ana",
      "Microsoft Aria",
      "Microsoft Zira",
      "Victoria",
      "Samantha",
      "Google US English",
      "Google UK English Female",
    ],
  },
  hr: {
    gender: "female",
    lang: "en-US",
    pitch: 1.04,
    rate: 0.95,
    preferred: [
      "Microsoft Michelle",
      "Microsoft Emma",
      "Microsoft Zira",
      "Microsoft Aria",
      "Karen",
      "Moira",
      "Samantha",
      "Google UK English Female",
    ],
  },
  finance: {
    gender: "male",
    lang: "en-US",
    pitch: 0.94,
    rate: 0.95,
    preferred: [
      "Microsoft Guy",
      "Microsoft Andrew",
      "Microsoft Christopher",
      "Microsoft David",
      "Microsoft Mark",
      "Google UK English Male",
      "Daniel",
      "Alex",
    ],
  },
  operations: {
    gender: "male",
    lang: "en-US",
    pitch: 0.96,
    rate: 0.97,
    preferred: [
      "Microsoft Eric",
      "Microsoft Brian",
      "Microsoft Mark",
      "Microsoft David",
      "Microsoft Guy",
      "Google UK English Male",
      "Daniel",
      "Alex",
    ],
  },
};

const FEMALE_MARKERS = [
  "female",
  "zira",
  "aria",
  "jenny",
  "emma",
  "michelle",
  "ana",
  "ava",
  "hazel",
  "susan",
  "libby",
  "sonia",
  "samantha",
  "victoria",
  "karen",
  "moira",
  "tessa",
  "fiona",
  "allison",
  "natasha",
  "clara",
  "sara",
  "sarah",
  "eva",
  "kate",
  "serena",
  "stephanie",
  "veena",
];

const MALE_MARKERS = [
  "male",
  "david",
  "mark",
  "guy",
  "andrew",
  "christopher",
  "eric",
  "brian",
  "steffan",
  "roger",
  "ryan",
  "george",
  "richard",
  "daniel",
  "alex",
  "fred",
  "aaron",
  "arthur",
  "james",
  "liam",
  "william",
  "oliver",
  "thomas",
  "rishi",
];

function normalize(value) {
  return String(value || "").toLowerCase();
}

function hasMarker(name, markers) {
  const lower = normalize(name);
  return markers.some((m) => {
    const idx = lower.indexOf(m);
    if (idx === -1) return false;
    const before = idx === 0 ? " " : lower[idx - 1];
    const after = idx + m.length >= lower.length ? " " : lower[idx + m.length];
    return !/[a-z]/.test(before) && !/[a-z]/.test(after);
  });
}

export function getAgentVoiceProfile(agentId) {
  return AGENT_VOICE_PROFILES[normalize(agentId)] || AGENT_VOICE_PROFILES.ceo;
}

export function selectAgentVoice(voices, agentId) {
  const list = Array.isArray(voices) ? voices : [];
  if (!list.length) return null;
  const profile = getAgentVoiceProfile(agentId);
  const english = list.filter((v) => normalize(v?.lang).startsWith("en"));
  const pool = english.length ? english : list;
  const wantFemale = profile.gender === "female";
  const wantMarkers = wantFemale ? FEMALE_MARKERS : MALE_MARKERS;
  const avoidMarkers = wantFemale ? MALE_MARKERS : FEMALE_MARKERS;

  // 1. Exact preferred name match (natural/platform voices)
  for (const target of profile.preferred) {
    const needle = normalize(target);
    const hit = pool.find((v) => normalize(v?.name).includes(needle));
    if (hit) return hit;
  }

  // 2. Any English voice explicitly matching target gender and not opposite gender
  const genderMatch = pool.find(
    (v) => hasMarker(v?.name, wantMarkers) && !hasMarker(v?.name, avoidMarkers),
  );
  if (genderMatch) return genderMatch;

  // 3. Any English voice that is NOT explicitly the opposite gender
  const nonOpposite = pool.find((v) => !hasMarker(v?.name, avoidMarkers));
  if (nonOpposite) return nonOpposite;

  return pool[0] || null;
}

export function configureAgentUtterance(utterance, agentId, voices) {
  const profile = getAgentVoiceProfile(agentId);
  const chosen = selectAgentVoice(voices, agentId);
  utterance.lang = chosen?.lang || profile.lang || "en-US";
  if (chosen) utterance.voice = chosen;
  const wantFemale = profile.gender === "female";
  const matchedDesired =
    chosen &&
    hasMarker(chosen.name, wantFemale ? FEMALE_MARKERS : MALE_MARKERS);
  utterance.pitch = matchedDesired
    ? profile.pitch
    : wantFemale
      ? 1.14
      : 0.9;
  utterance.rate = profile.rate;
  return { voice: chosen, profile };
}

export function loadSpeechVoices(synth, timeoutMs = 450) {
  return new Promise((resolve) => {
    if (!synth || typeof synth.getVoices !== "function") {
      resolve([]);
      return;
    }
    const existing = synth.getVoices() || [];
    if (existing.length > 0) {
      resolve(existing);
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      synth.removeEventListener?.("voiceschanged", finish);
      resolve(synth.getVoices?.() || []);
    };
    const timer = setTimeout(finish, timeoutMs);
    synth.addEventListener?.("voiceschanged", finish);
  });
}
