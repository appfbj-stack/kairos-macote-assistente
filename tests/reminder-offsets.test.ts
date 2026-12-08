import { describe, expect, it } from "vitest";

import {
  formatReminderOffsets,
  parseReminderOffsetsText,
} from "@/lib/reminders/offsets-parser";

describe("KAIROS Antecedências de lembrete (múltiplos avisos por compromisso)", () => {
  it("converte antecedências em português para minutos", () => {
    expect(parseReminderOffsetsText("1 dia antes, 3 horas antes")).toEqual([1440, 180]);
    expect(parseReminderOffsetsText("30 minutos antes")).toEqual([30]);
    expect(parseReminderOffsetsText("2 horas antes")).toEqual([120]);
    expect(parseReminderOffsetsText("2 dias antes")).toEqual([2880]);
    expect(parseReminderOffsetsText("uma hora antes")).toEqual([60]);
    expect(parseReminderOffsetsText("meio dia antes")).toEqual([720]);
  });

  it("ordena da antecedência mais distante para a mais próxima", () => {
    expect(parseReminderOffsetsText("3 horas antes, 1 dia antes, 1 hora antes")).toEqual([
      1440, 180, 60,
    ]);
  });

  it("ignora valores fora da faixa permitida", () => {
    expect(parseReminderOffsetsText("5 minutos antes")).toEqual([]);
    expect(parseReminderOffsetsText("30 dias antes")).toEqual([]);
    expect(parseReminderOffsetsText("texto sem Antecedência")).toEqual([]);
    expect(parseReminderOffsetsText("")).toEqual([]);
    expect(parseReminderOffsetsText(null)).toEqual([]);
  });

  it("remove duplicatas", () => {
    expect(parseReminderOffsetsText("1 dia antes, 1 dia antes")).toEqual([1440]);
  });

  it("formata as antecedências para confirmação ao cliente", () => {
    expect(formatReminderOffsets([1440, 180])).toBe("1 dia antes e 3 horas antes");
    expect(formatReminderOffsets([120])).toBe("2 horas antes");
    expect(formatReminderOffsets([60])).toBe("1 hora antes");
    expect(formatReminderOffsets([])).toBe("");
  });
});
