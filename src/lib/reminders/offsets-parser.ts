/**
 * Converte antecedências escritas em português ("1 dia antes", "3 horas antes")
 * em minutos, para permitir múltiplos lembretes por compromisso.
 */

const UNIT_MINUTES: Record<string, number> = {
  minuto: 1,
  minutos: 1,
  min: 1,
  mins: 1,
  hora: 60,
  horas: 60,
  hr: 60,
  hrs: 60,
  dia: 1440,
  dias: 1440,
  semana: 10080,
  semanas: 10080,
};

const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  meio: 0.5,
};

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumber(token: string): number | null {
  const numeric = Number(token);
  if (Number.isFinite(numeric)) return numeric;
  return NUMBER_WORDS[token] ?? null;
}

/**
 * Extrai as antecedências em minutos de um texto livre.
 *
 * @param text Texto como "1 dia antes, 3 horas antes" ou "".
 * @returns Lista de minutos ordenada da mais distante para a mais próxima.
 */
export function parseReminderOffsetsText(text: string | null | undefined): number[] {
  const normalized = normalize(String(text ?? ""));
  if (!normalized) return [];

  const offsets: number[] = [];
  const pattern = /(\d+(?:\.\d+)?|[a-z]+)\s*(minutos?|min|horas?|hrs?|dias?|semanas?)/g;

  let match: RegExpExecArray | null = pattern.exec(normalized);
  while (match) {
    const amount = parseNumber(match[1] ?? "");
    const unitMinutes = UNIT_MINUTES[match[2] ?? ""];
    if (amount !== null && unitMinutes) {
      const total = Math.round(amount * unitMinutes);
      if (total >= 10 && total <= 10080) {
        offsets.push(total);
      }
    }
    match = pattern.exec(normalized);
  }

  const unique = Array.from(new Set(offsets));
  return unique.sort((a, b) => b - a);
}

/**
 * Converte as antecedências em texto legível para a resposta ao cliente.
 */
export function formatReminderOffsets(offsets: number[]): string {
  if (offsets.length === 0) return "";
  return offsets
    .map((minutes) => {
      if (minutes % 1440 === 0) {
        const days = minutes / 1440;
        return days === 1 ? "1 dia antes" : `${days} dias antes`;
      }
      if (minutes % 60 === 0) {
        const hours = minutes / 60;
        return hours === 1 ? "1 hora antes" : `${hours} horas antes`;
      }
      return minutes === 1 ? "1 minuto antes" : `${minutes} minutos antes`;
    })
    .join(" e ");
}
