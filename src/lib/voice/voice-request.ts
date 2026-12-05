/**
 * Detecção de pedido explícito de resposta em voz/áudio pelo cliente.
 *
 * Regra do produto: o KAIROS responde por voz SOMENTE quando o cliente pede.
 * Conversa normal sempre sai em texto, mesmo que o cliente envie áudio.
 */

/**
 * Normaliza o texto para comparação: sem acentos, minúsculo, sem pontuação
 * decorativa e com espaços colapsados.
 */
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Gatilhos de pedido por voz. Cada padrão exige um verbo de resposta/fala
 * combinado com a forma "falado" ou "voz/áudio", evitando falsos positivos
 * como "a empresa fala sobre الأسعار".
 */
const VOICE_REQUEST_PATTERNS: RegExp[] = [
  // "me responde falando", "responda falado", "me responde falado"
  /\b(?:responde|responda|responder|responde-me|responda-me)\s+(?:falando|falado|falada)\b/,
  // "me de a resposta falando", "de a resposta falada"
  /\b(?:de|dar|da|dê)\s+(?:a\s+|essa\s+|uma\s+)?resposta\s+(?:falando|falado|falada)\b/,
  // "me de a resposta por voz"
  /\b(?:de|dar|da|dê)\s+(?:a\s+|essa\s+|uma\s+)?resposta\s+(?:por|em|com\s+a)\s+voz\b/,
  // "responde por voz", "responder em voz", "resposta em voz"
  /\b(?:responde|responda|responder|resposta)\s+(?:por|em|com\s+a)\s+voz\b/,
  // "responde por audio", "responda em audio"
  /\b(?:responde|responda|responder|resposta)\s+(?:por|em)\s+(?:um\s+)?(?:audio|gravacao)\b/,
  // "manda um audio", "me manda audio", "envia a gravacao"
  /\b(?:me\s+)?(?:manda|mande|mandar|envia|envie|enviar)\s+(?:me\s+)?(?:um\s+|uma\s+|o\s+|a\s+|seu\s+|sua\s+|este\s+)?(?:audio|gravacao|voz)\b/,
  // "manda em audio", "envia por audio"
  /\b(?:manda|mande|mandar|envia|envie|enviar)\s+(?:em|por)\s+(?:um\s+|uma\s+)?(?:audio|voz)\b/,
  // "fala comigo", "fale pra mim"
  /\bfal(?:a|e|ei|ando)\s+(?:comigo|pra\s+mim|para\s+mim)\b/,
  // "fala em voz", "falar por voz"
  /\bfal(?:a|e|ar|ando)\s+(?:em|por)\s+(?:uma\s+)?voz\b/,
  // "me responde em voz"
  /\bme\s+(?:responde|responda|fala|fale|falar)\s+(?:falando|falado|falada|por\s+voz|em\s+voz|por\s+audio|em\s+audio)\b/,
  // "prefiro que voce fale", "quero que me fale"
  /\b(?:queria|quero|gostaria|prefiro)\s+(?:que\s+)?(?:voce|vc|tu)?\s*(?:me\s+)?(?:falasse|falasse|fale|fala|falar|respondesse)\b/,
  // "pode falar comigo", "poderia falar por favor"
  /\b(?:pode|poderia|podia)\s+(?:me\s+)?(?:falar|fala|fale)\s+(?:comigo|pra\s+mim|por\s+favor)\b/,
  // "manda a resposta falando", "manda o audio da resposta"
  /\bmanda(?:r)?\s+(?:a\s+|o\s+|uma\s+)?(?:resposta|msg|mensagem)\s+(?:falando|falado|falada|por\s+voz|em\s+voz)\b/,
];

/**
 * Marcadores de recusa que anulam o pedido quando aparecem imediatamente
 * antes do gatilho: "nao me responda falando", "sem falar", "deixa em texto".
 */
const NEGATION_SUFFIX =
  /\b(?:nao|nunca|jamais|sem|deixa(?:r)?|pare|parou|pref(?:er|ir|ei)\w*|so)\s+(?:\w+\s+){0,3}$/;

function isNegated(windowBefore: string): boolean {
  return NEGATION_SUFFIX.test(windowBefore);
}

/**
 * Pedidos explícitos para VOLTAR ao texto, encerrando o modo voz da conversa.
 */
const TEXT_REQUEST_PATTERNS: RegExp[] = [
  // "responde por texto", "responde escrito", "manda por texto"
  /\b(?:responde|responda|responder|manda|mande|mandar|envia|envie)\s+(?:por|em|como)\s+(?:um\s+|uma\s+)?(?:texto|escrito|mensagem\s+de\s+texto)\b/,
  // "volta a responder por texto", "pode responder por texto"
  /\b(?:volta|voltar|pode|poderia|prefiro|prefiro\s+ler|manda)\s+.{0,20}\b(?:por|em)\s+(?:um\s+|uma\s+)?texto\b/,
  // "nao precisa falar", "pode escrever"
  /\b(?:pode|poderia|nao\s+precisa\s+(?:mais\s+)?falar)\s+(?:me\s+)?(?:escrever|mandar\s+mensagem)\b/,
  // "deixa em texto", "manda texto"
  /\bdeixa(?:r)?\s+(?:em\s+|no\s+|por\s+)?texto\b/,
  // "prefiro ler", "prefiro receber por escrito"
  /\bpref(?:er|ir|ei)\w*\s+(?:ler|receber\s+(?:por\s+)?(?:texto|escrito|mensagem))\b/,
  // "manda mensagem", "pode me escrever"
  /\b(?:manda|mande|envia|envie)\s+(?:me\s+)?(?:uma\s+)?mensagem\b/,
];

export interface VoiceIntent {
  /** Cliente pediu explicitamente resposta em voz. */
  wantsVoice: boolean;
  /** Cliente pediu explicitamente voltar a responder em texto. */
  wantsText: boolean;
}

/**
 * Analisa a intenção de formato de resposta do cliente.
 *
 * @param text Texto do cliente (mensagem agrupada ou transcrição de áudio).
 */
export function detectVoiceIntent(text: string | null | undefined): VoiceIntent {
  const normalized = normalize(String(text ?? ""));
  const intent: VoiceIntent = { wantsVoice: false, wantsText: false };
  if (!normalized) return intent;

  for (const sentence of normalized.split(/[.!?;]+/)) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    for (const pattern of VOICE_REQUEST_PATTERNS) {
      const match = pattern.exec(trimmed);
      if (!match) continue;
      if (isNegated(trimmed.slice(0, match.index))) continue;
      intent.wantsVoice = true;
    }

    for (const pattern of TEXT_REQUEST_PATTERNS) {
      if (pattern.test(trimmed)) {
        intent.wantsText = true;
      }
    }
  }

  // Pedido de texto tem prioridade: é a recusa explícita do formato por voz.
  if (intent.wantsText) {
    intent.wantsVoice = false;
  }

  return intent;
}

/**
 * Verifica se o cliente pediu explicitamente uma resposta em voz/áudio.
 *
 * @param text Texto do cliente (mensagem agrupada ou transcrição de áudio).
 * @returns true quando há pedido explícito de resposta falada.
 */
export function detectVoiceReplyRequest(text: string | null | undefined): boolean {
  return detectVoiceIntent(text).wantsVoice;
}
