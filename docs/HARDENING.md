# Checklist de Hardening para Produção

Marque cada item antes de abrir o app ao público. O que já existe no MVP aparece como ✅. O resto (⬜) fica pendente para o backend e a infraestrutura.

## 1. Frontend (já no código)
- ✅ Nenhum `v-html` (`npm run lint:no-vhtml` no CI); todo texto dinâmico via `{{ }}`.
- ✅ `sanitizer.ts`: remove caracteres de controle, zero-width e BIDI override (Trojan Source) e limita o tamanho.
- ✅ Links `wa.me` e Google Agenda: telefone em E.164, parâmetros via `URLSearchParams`, origem conferida no final.
- ✅ Link iCal: allowlist por host exato, só `https`, sem credenciais/IP/porta; `webcal://` vira `https://`.
- ✅ Upload: magic bytes, 5 MB, dimensões lidas do cabeçalho (anti decompression bomb), re-encode em canvas (EXIF/GPS removidos).
- ✅ Agendamento público: honeypot, tempo mínimo de preenchimento, cooldown, Zod e revalidação do slot.
- ✅ Storage local validado por Zod estrito; dado corrompido vai para quarentena e o app volta ao seed.
- ✅ `.ics` com escape RFC 5545 e line folding (anti ICS injection).
- ✅ Sourcemaps desligados no build.

## 2. Headers HTTP (Vercel / Netlify / Cloudflare)
A CSP do `<meta>` não aplica `frame-ancestors`, `report-to` nem `sandbox`. Envie como header:

```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://<ref>.supabase.co; font-src 'self'; connect-src 'self' https://<ref>.supabase.co wss://<ref>.supabase.co; manifest-src 'self'; worker-src 'self'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests; report-to csp
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
X-Frame-Options: DENY
```
- ⬜ Comece com `Content-Security-Policy-Report-Only` por 1 semana e monitore os relatórios.
- ⬜ Cache imutável para `/assets/*`; `no-cache` para `index.html` e o service worker.

## 3. Supabase: banco e RLS (`supabase/migrations/001_init_rls.sql`)
- ⬜ RLS **habilitado e forçado** em todas as tabelas de `public`. Rode o Security Advisor do Supabase.
- ⬜ Toda política compara `owner_id` com `(select auth.uid())`. Nunca confie no `ownerId` que o cliente envia.
- ⬜ A página pública lê pela view `public_profiles` (sem `owner_id`). A ocupação sai de `get_busy()`, que devolve só intervalos.
- ⬜ Cliente anônimo **não faz INSERT** em `bookings`. Só pela RPC `request_booking` (security definer, `search_path = ''`, rate limit por telefone e IP).
- ⬜ A constraint `EXCLUDE` impede agendamentos sobrepostos, inclusive em race condition.
- ⬜ A chave `service_role` fica só nas Edge Functions, nunca no bundle (`grep -r service_role dist/` no CI).
- ⬜ Schema `private` sem acesso para `anon`/`authenticated`. Segredos criptografados com Vault/pgsodium.
- ⬜ Backups (PITR) ativos e restauração testada.

## 4. Supabase Storage
- ⬜ Bucket `portfolio` com `file_size_limit` = 2 MB e `allowed_mime_types` = `image/webp`, `image/jpeg`.
- ⬜ Escrita só em `/<auth.uid()>/...` (políticas no SQL). Nomes de arquivo gerados no servidor (UUID), nunca o nome original.
- ⬜ Revalide os magic bytes numa Edge Function ou no hook de upload: a validação client-side pode ser burlada.
- ⬜ Sirva as imagens com `Content-Disposition: inline` e `X-Content-Type-Options: nosniff`. Nunca aceite SVG.

## 5. Sincronização de agenda (Edge Functions)
- ⬜ O link iCal é uma **credencial**. Saia do localStorage e guarde criptografado no servidor. O front mostra só a versão mascarada.
- ⬜ No proxy de iCal (anti-SSRF):
  - revalide o host contra a mesma allowlist;
  - resolva o DNS e bloqueie IPs privados, loopback, link-local e metadata (169.254.169.254);
  - use `redirect: 'manual'` e revalide cada `Location`;
  - timeout de 5 s, corpo até 2 MB, `Content-Type` `text/calendar`;
  - devolva ao front **só** os intervalos ocupados, sem títulos nem descrições.
- ⬜ OAuth Google: Authorization Code + PKCE + `state`. A troca do código acontece na Edge Function. O refresh token fica criptografado e nunca vai para o navegador. Escopos mínimos: `calendar.freebusy` e `calendar.events.owned`.
- ⬜ Revogue o token no Google quando a usuária desconectar.

## 6. Planos e pagamentos
- ⬜ Checkout **hospedado** (Stripe Checkout com cartão e Pix, ou Mercado Pago). O app nunca recebe dados de cartão, o que dispensa o escopo PCI pesado.
- ⬜ A Edge Function `create-checkout` lê o preço da tabela `plans` ou do gateway. O front envia só `{ plan, cycle }`.
- ⬜ O webhook `billing-webhook` valida a **assinatura** do evento (`Stripe-Signature` / `x-signature` do Mercado Pago), descarta eventos repetidos via `private.billing_events` e só então grava em `subscriptions` com service_role.
- ⬜ `subscriptions` sem policy de INSERT/UPDATE para usuárias: ninguém se dá um plano pelo navegador.
- ⬜ Limites de plano aplicados por trigger (migração 002). O front só mostra os limites.
- ⬜ Assinatura vencida, cancelada ou em atraso volta para o Grátis (`effective_plan`). Os dados não são apagados.
- ⬜ Emitir nota fiscal de serviço (NFS-e) pelo gateway ou por um emissor (ex.: eNotas, NFE.io) e mostrar as condições de cancelamento e reembolso nos termos (CDC: direito de arrependimento de 7 dias).

## 7. Anti-abuso e autenticação
- ⬜ Turnstile (Cloudflare) ou hCaptcha no agendamento público, validado na RPC/Edge Function. Lembre de liberar o domínio na CSP.
- ⬜ Rate limit no edge (WAF) por IP para `/rest/v1/rpc/request_booking`.
- ⬜ Trocar o `authService` (modo demo com PBKDF2 local) por Supabase Auth. Senhas nunca ficam no navegador em produção.
- ⬜ Login por OTP/magic link, com confirmação de e-mail e proteção contra senhas vazadas (HIBP) ativadas no Supabase Auth.
- ⬜ Slug: lista de reservados e bloqueio de homóglifos (já só `[a-z0-9-]`).

## 8. Dados pessoais (LGPD)
- ⬜ Telefone e nome de clientes são dados pessoais. Defina retenção (ex.: apagar agendamentos com mais de 12 meses) e um fluxo de exclusão a pedido.
- ⬜ Política de privacidade e termos visíveis na página pública.
- ⬜ Logs sem PII. Erros enviados ao Sentry com `beforeSend` removendo telefone e nome.

## 9. Pipeline
- ⬜ `npm audit --omit=dev` e Dependabot/Renovate; lockfile commitado; `npm ci` no CI.
- ⬜ CI roda `vue-tsc -b`, `lint:no-vhtml` e o build. Bloqueie o merge se algum falhar.
- ⬜ Revise permissões do PWA/service worker: nunca cachear respostas autenticadas da API.
