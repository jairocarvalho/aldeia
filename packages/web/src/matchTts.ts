const TEST_PHRASE = "Sudden Death Rune";

let pendingNames: string[] = [];
let draining = false;

function isBrazilianPortuguese(lang: string): boolean {
  const n = lang.toLowerCase().replace("_", "-");
  return n === "pt-br" || n.startsWith("pt-br");
}

function pickBrazilianVoice(): SpeechSynthesisVoice | undefined {
  if (typeof speechSynthesis === "undefined") return undefined;
  const voices = speechSynthesis.getVoices();
  const ptBr = voices.filter((v) => isBrazilianPortuguese(v.lang));
  const neural = ptBr.find((v) =>
    /google|microsoft|natural|online|maria|francisca|antonio/i.test(v.name),
  );
  if (neural) return neural;
  if (ptBr[0]) return ptBr[0];
  const ptAny = voices.find((v) => v.lang.toLowerCase().startsWith("pt"));
  return ptAny ?? voices[0];
}

function drainQueue(): void {
  if (typeof speechSynthesis === "undefined") return;
  if (draining) return;
  if (pendingNames.length === 0) return;

  draining = true;
  const text = pendingNames.shift()!;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "pt-BR";
  const voice = pickBrazilianVoice();
  if (voice) utterance.voice = voice;
  utterance.rate = 1;
  utterance.pitch = 1;

  const next = () => {
    draining = false;
    if (pendingNames.length > 0) drainQueue();
  };

  utterance.onend = next;
  utterance.onerror = next;
  speechSynthesis.speak(utterance);
}

function startSpeaking(names: string[]): void {
  if (typeof speechSynthesis === "undefined") return;
  if (names.length === 0) return;

  speechSynthesis.cancel();
  pendingNames = names;
  draining = false;

  const kick = () => drainQueue();
  if (speechSynthesis.getVoices().length === 0) {
    speechSynthesis.addEventListener("voiceschanged", kick, { once: true });
  } else {
    kick();
  }
}

/** Lê em sequência os nomes da coluna Item (dedupe já feito no servidor). */
export function speakMatchNames(names: string[]): void {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(name);
  }
  startSpeaking(unique);
}

export function speakMatchTest(): void {
  startSpeaking([TEST_PHRASE]);
}