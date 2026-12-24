# VoxTruth — Detector de Mentira pela Voz (PWA)

Aplicativo PWA mobile-first com visual de equipamento forense/espionagem para análise de estresse vocal em tempo real (gravação via microfone ou envio de áudio do WhatsApp), utilizando **Web Audio API + Meyda**.

## Recursos Principais

- **Análise Acústica em Tempo Real**: Micro-tremores, variação de pitch (*jitter*), pausas/hesitações, energia espectral e MFCCs com gráfico oscilando ao vivo e barra de Nível de Tensão / Inconsistência.
- **PWA Nativo Mobile**: Bottom nav bar responsiva, `manifest.webmanifest`, `sw.js` (sem cache de respostas `/api/`), ícone `logo.webp` 1:1 comprimido na raiz do projeto.
- **Login em 2 Etapas (sem cadastro público)**:
  1. Usuário informa o e-mail.
  2. Se já possui senha, informa a senha. Se veio do checkout sem senha (primeiro acesso), cria a senha com confirmação.
- **Isolamento Estrito de Contas**: Sessões armazenadas em SQLite com hash SHA-256 via cookie `HttpOnly` + `SameSite=Lax`. Nenhum dado de usuário ou token fica em `localStorage` ou `sessionStorage`.
- **Painel Admin**: Lista todos os usuários, plano assinado, vencimento, status e permite editar usuários, redefinir senha para primeiro acesso, excluir contas e inspecionar logs do webhook.
- **Webhook de Checkout**: Endpoint `POST /api/webhook/checkout` (alias `POST /api/webhooks/checkout`) preparado para o JSON do checkout com suporte a `monthly`, `quarterly`, `annual` e `lifetime` (ausência de período cadastra como `vitalício` e vencimento sempre no mesmo dia do mês).

## Deploy no Easypanel (Porta 80)

1. Suba este repositório no Easypanel usando o **Dockerfile** incluso.
2. Configure a porta do serviço como **`80`** (o container já expõe e escuta na porta `80`).
3. Adicione um volume persistente montado em **`/data`** para manter o banco SQLite seguro entre deploys.
4. Configure as variáveis de ambiente:
   - `PORT=80`
   - `DATABASE_PATH=/data/database.sqlite`
   - `ADMIN_EMAIL=seu-admin@dominio.com`
   - `ADMIN_PASSWORD=SuaSenhaForteAqui`
   - `WEBHOOK_SECRET=` *(opcional: se preenchido, exige o header `x-webhook-secret`)*

## Webhook de Checkout

`POST https://seu-dominio.com/api/webhook/checkout`

- Cria o usuário sem senha (`password_hash = NULL`) para que ele defina a senha com confirmação no primeiro acesso.
- Se `subscription_period` / `subscription.period` vier vazio ou ausente, cadastra como **`lifetime` (Vitalício)**.
- Para planos recorrentes, define o vencimento no **mesmo dia do mês** que encerra o período (ex.: `21/12/2026` mensal → `21/01/2027`).
- Renovações preservam a senha já definida pelo usuário.

> **Aviso**: Este aplicativo utiliza marcadores acústicos para fins de entretenimento e curiosidade. Não constitui laudo pericial oficial.
