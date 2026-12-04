import { describe, expect, it } from "vitest";
import { assertAgentRoleCanPerform, RolePermissionError } from "@/lib/intelligence/client";
import {
  computeReminderSendAt,
  generateConversationReportHeuristic,
  hasAppointmentConflict,
  parseStructuredAgentOutput,
} from "@/lib/intelligence/tools";

describe("KAIROS Intelligence Phase 1 modules (Memory, Agenda, Reminders, Tasks, Reports)", () => {
  it("extracts valid structured actions, strips <think> and removes malformed blocks cleanly", () => {
    const raw = [
      "<think>planejando resposta</think>",
      "Agendamento confirmado para amanhã às 14h!",
      "<kairos_actions>",
      JSON.stringify({
        actions: [
          {
            type: "save_contact_memory",
            category: "preferencia",
            fact_key: "horario_preferido",
            fact_value: "tarde",
          },
          {
            type: "create_appointment",
            title: "Corte e barba",
            starts_at_iso: "2026-12-05T14:00:00-03:00",
            duration_minutes: 45,
          },
          {
            type: "update_conversation_report",
            summary: "Cliente agendou corte e barba para amanhã.",
            customer_intent: "Agendamento de serviço",
            sentiment: "positivo",
            outcome: "agendado",
            next_action: "Aguardar comparecimento",
          },
        ],
      }),
      "</kairos_actions>",
    ].join("\n");

    const parsed = parseStructuredAgentOutput(raw);
    expect(parsed.reply).toBe("Agendamento confirmado para amanhã às 14h!");
    expect(parsed.actions).toHaveLength(3);
    expect(parsed.actions[1]?.type).toBe("create_appointment");

    const malformed = parseStructuredAgentOutput(
      "Posso ajudar sim!<kairos_actions>{json-quebrado}</kairos_actions>",
    );
    expect(malformed.reply).toBe("Posso ajudar sim!");
    expect(malformed.actions).toEqual([]);
  });

  it("detects appointment overlap while ignoring canceled slots and allowing adjacent times", () => {
    const existing = [
      {
        startsAt: new Date("2026-12-05T14:00:00-03:00"),
        endsAt: new Date("2026-12-05T15:00:00-03:00"),
        status: "scheduled",
      },
      {
        startsAt: new Date("2026-12-05T16:00:00-03:00"),
        endsAt: new Date("2026-12-05T17:00:00-03:00"),
        status: "canceled",
      },
    ];

    expect(
      hasAppointmentConflict(
        existing,
        new Date("2026-12-05T14:30:00-03:00"),
        new Date("2026-12-05T15:30:00-03:00"),
      ),
    ).toBe(true);

    // Adjacent 15:00 - 16:00 and canceled 16:00 - 17:00 are both free
    expect(
      hasAppointmentConflict(
        existing,
        new Date("2026-12-05T15:00:00-03:00"),
        new Date("2026-12-05T16:00:00-03:00"),
      ),
    ).toBe(false);

    expect(
      hasAppointmentConflict(
        existing,
        new Date("2026-12-05T16:00:00-03:00"),
        new Date("2026-12-05T17:00:00-03:00"),
      ),
    ).toBe(false);
  });

  it("computes automatic reminder send time cleanly for future and near-term slots", () => {
    const now = new Date("2026-12-05T10:00:00-03:00");

    // 14:00 with 120m default -> 12:00
    const farReminder = computeReminderSendAt(
      new Date("2026-12-05T14:00:00-03:00"),
      120,
      now,
    );
    expect(farReminder?.toISOString()).toBe(new Date("2026-12-05T12:00:00-03:00").toISOString());

    // 11:00 with 120m -> falls back to 30m before -> 10:30
    const nearReminder = computeReminderSendAt(
      new Date("2026-12-05T11:00:00-03:00"),
      120,
      now,
    );
    expect(nearReminder?.toISOString()).toBe(new Date("2026-12-05T10:30:00-03:00").toISOString());

    // Past time -> null
    expect(computeReminderSendAt(new Date("2026-12-05T09:30:00-03:00"), 120, now)).toBeNull();
  });

  it("generates accurate heuristic conversation reports", () => {
    const rep = generateConversationReportHeuristic(
      [
        { sender_type: "customer", body: "Olá! Quero agendar revisão para amanhã" },
        { sender_type: "ai", body: "Perfeito! Seu horário está agendado para amanhã às 10h." },
        { sender_type: "customer", body: "Obrigado, perfeito!" },
      ],
      "Marcos",
    );

    expect(rep.customer_intent).toBe("Agendamento de horário");
    expect(rep.sentiment).toBe("positivo");
    expect(rep.outcome).toBe("agendado");
    expect(rep.summary).toContain("Marcos");
  });

  it("permits operational actions for customer_attendant while keeping admin mutations blocked", () => {
    expect(() => assertAgentRoleCanPerform("customer_attendant", "save_contact_memory")).not.toThrow();
    expect(() => assertAgentRoleCanPerform("customer_attendant", "create_appointment")).not.toThrow();
    expect(() => assertAgentRoleCanPerform("customer_attendant", "create_task")).not.toThrow();
    expect(() => assertAgentRoleCanPerform("customer_attendant", "create_reminder")).not.toThrow();
    expect(() => assertAgentRoleCanPerform("customer_attendant", "update_conversation_report")).not.toThrow();

    expect(() => assertAgentRoleCanPerform("customer_attendant", "update_config")).toThrow(RolePermissionError);
    expect(() => assertAgentRoleCanPerform("customer_attendant", "change_billing")).toThrow(RolePermissionError);
  });
});
