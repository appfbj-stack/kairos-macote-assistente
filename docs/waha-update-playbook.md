# Playbook de Atualização Segura do WAHA GOWS — KAIROS Assistente

Este guia documenta como atualizar o contêiner **WAHA (`kairos-assistente-waha`)** no **KAIROS Assistente** sem derrubar sessões WhatsApp ativas nem afetar outros aplicativos da VPS (CRM Deskcomm e KAIROS Igreja).

---

## 1. Repositório Docker Oficial & Baseline Atual

* **Repositório Docker oficial:** `devlikeapro/waha`
* **Tags no Docker Hub:** https://hub.docker.com/r/devlikeapro/waha/tags
* **Changelog / Releases:** https://github.com/devlikeapro/waha/releases
* **Core vs Plus:** A partir da versão **2026.6.1**, todas as funcionalidades de multi-sessão ilimitada, webhooks com HMAC e storage que antes pertenciam ao `devlikeapro/waha-plus` foram integradas gratuitamente à imagem pública `devlikeapro/waha`.
* **Baseline pinada neste repositório (`docker-compose.yml`):**
  * **Imagem padrão:** `devlikeapro/waha:gows-2026.11.1`
  * **Engine:** `GOWS` (`WHATSAPP_DEFAULT_ENGINE=GOWS`)
  * **Digest AMD64 validado em produção:** `sha256:21fe3a3be3f500764ab7705609ad045e147845726423e896a90f7ba4ca179b76`
  * **Limite de memória padrão:** `512m` (`WAHA_GOWS_MEM_LIMIT`)

> **Regra de ouro sobre troca de engine:** atualizar **dentro da mesma engine (`gows-2026.x.y` → `gows-2026.z.w`)** preserva o pareamento no volume `waha_gows_sessions` (não pede QR Code). Trocar de engine (`WEBJS`/`NOWEB` ↔ `GOWS`) exige escanear o QR Code novamente.

---

## 2. Procedimento de Atualização Segura (Zero Perda de Sessão)

> **AVISO CRÍTICO:** **NUNCA** execute `docker compose down -v` neste projeto. A flag `-v` apaga o volume `waha_gows_sessions` e desconecta todos os clientes imediatamente.

### Passo 1 — Conferir o changelog oficial
Antes de atualizar, verifique no link de Releases do GitHub se houve mudança de API ou variável de ambiente entre a versão atual (`2026.11.1`) e a nova tag `gows-2026.x.y`.

### Passo 2 — Anotar o digest atual (para rollback imediato)
Na VPS (ou via Dokploy), registre a imagem e o digest que estão rodando antes da troca:

```bash
docker inspect --format='{{.Config.Image}} | {{.Image}}' <nome_container_waha>
```

### Passo 3 — Fazer backup do volume de sessões
Garanta uma cópia compactada do volume `waha_gows_sessions` antes de puxar a imagem nova:

```bash
docker run --rm \
  -v <nome_volume_waha_gows_sessions>:/source:ro \
  -v /root/backups:/backup \
  alpine tar czf /backup/kairos-assistente-waha-sessions-$(date +%F-%H%M).tar.gz -C /source .
```

### Passo 4 — Atualizar somente o serviço `kairos-assistente-waha`
Altere a variável `WAHA_GOWS_IMAGE` no ambiente (ex.: `devlikeapro/waha:gows-2026.12.1`) ou bumpe a tag padrão no `docker-compose.yml`, e recrie **apenas** o contêiner WAHA sem afetar banco ou outros stacks:

```bash
docker compose pull kairos-assistente-waha
docker compose up -d --no-deps kairos-assistente-waha
```

### Passo 5 — Validação pós-atualização
1. Confirme que o app continua saudável: `curl -fsS http://127.0.0.1:3417/api/health`
2. Verifique nos logs do WAHA que as sessões `ka_*` retornaram ao estado `WORKING` (`WHATSAPP_RESTART_ALL_SESSIONS=True`).
3. Envie e receba **1 mensagem de teste** no WhatsApp conectado para validar webhook HMAC + resposta da IA.

---

## 3. Rollback Instantâneo (Se algo der errado)

Se qualquer sessão não subir ou houver incompatibilidade com a nova versão:

1. Volte `WAHA_GOWS_IMAGE` para a tag/digest anterior (por exemplo, `devlikeapro/waha:gows-2026.11.1`).
2. Recrie somente o serviço WAHA:

```bash
docker compose pull kairos-assistente-waha
docker compose up -d --no-deps kairos-assistente-waha
```

Se por algum motivo o arquivo de sessão tiver sido corrompido pela versão nova, pare apenas o WAHA (`docker compose stop kairos-assistente-waha`), restaure o `.tar.gz` gerado no Passo 3 para o volume `waha_gows_sessions` e suba novamente (`docker compose start kairos-assistente-waha`).
