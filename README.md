# KAIROS Assistente

> *"Você cuida da sua empresa. O KAIROS cuida dos primeiros atendimentos."*

Produto SaaS independente para pequenos empresários, com banco PostgreSQL próprio (`kairos_assistente`), instância WhatsApp dedicada em **WAHA GOWS** (`devlikeapro/waha:gows`), cobrança via **Cakto** (Pix Automático e Cartão de Crédito recorrente após 10 dias grátis sem cobrança antecipada) e integração com o motor compartilhado **KAIROS Intelligence**.

## Arquitetura

- **Banco dedicado (`db/migrations/`):** PostgreSQL 16 isolado (`kairos_assistente`), sem compartilhar tabelas de clientes com o CRM.
- **WhatsApp (`src/lib/whatsapp/`):** adaptador modular `WhatsAppAdapter` com implementação `WahaGowsAdapter` (isolada do `NOWEB` do CRM), pronta para futura opção Meta Cloud API.
- **Ciclo de vida & 10 dias grátis (`src/lib/lifecycle.ts`):** 10 estados, aviso no 8º dia, bloqueio automático de IA/WhatsApp no 10º dia preservando conversas, contatos e memória.
- **Cakto (`src/lib/billing/cakto.ts`):** validação HMAC fail-closed, idempotência por `event_id`, mapeamento estrito por `product_id`/`offer_id`.
- **Segurança & Consumo (`src/lib/security/`, `src/lib/usage/`):** isolamento estrito por `tenant_id`, bloqueio de mutações administrativas pelo agente de atendimento final e controle mensal de mensagens/tokens/execuções/tools.

## Scripts

```bash
npm install
npm run db:migrate
npm run typecheck
npm test
npm run dev
```
