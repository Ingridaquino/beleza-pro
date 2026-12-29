# Beleza Pro: MVP (Vue 3 + Vite + Tailwind + Headless UI)

PWA mobile-first para profissionais autônomas da beleza. Inclui landing page pessoal, promoções relâmpago para o Status do WhatsApp em 1 toque e agenda com sincronização de calendário.

## Instalação

```bash
# Projeto novo do zero
npm create vite@latest beleza-pro -- --template vue-ts
cd beleza-pro
npm i vue pinia zod @headlessui/vue @heroicons/vue html-to-image
npm i -D tailwindcss @tailwindcss/vite @types/node vue-tsc

# Ou, usando este pacote
npm install
npm run dev        # desenvolvimento (CSP relaxada só para o HMR)
npm run build      # vue-tsc estrito + build de produção
npm run preview    # testa o build com a CSP de produção
npm run lint:no-vhtml
```

Variáveis opcionais (`.env.local`):
```
VITE_GOOGLE_CLIENT_ID=...
VITE_GOOGLE_REDIRECT_URI=https://seuapp.com/oauth/google/callback
VITE_PUBLIC_APP_DOMAIN=seuapp.com
VITE_CHECKOUT_ENDPOINT=https://<ref>.supabase.co/functions/v1/create-checkout
```

## Árvore de diretórios

```
beleza-app/
├── index.html                      # CSP restritiva de produção
├── vite.config.ts                  # Tailwind v4 + plugin que relaxa a CSP só no dev
├── tsconfig*.json                  # strict + noUncheckedIndexedAccess
├── public/ (favicon.svg, manifest.webmanifest)
├── docs/HARDENING.md               # checklist de produção
├── supabase/migrations/
│   ├── 001_init_rls.sql            # tabelas, RLS, RPC de agendamento, Storage
│   ├── 002_plans_blocked_dates.sql # planos, assinaturas, limites por trigger, folgas
│   ├── 003_daily_limit_and_time_lists.sql # horários fixos, limite/dia, ajustes por data
│   └── 004_plan_feature_gates.sql  # recursos por plano aplicados no banco
└── src/
    ├── main.ts · App.vue · style.css · env.d.ts
    ├── schemas/index.ts            # Zod: fonte única de validação
    ├── types/index.ts              # tipos inferidos dos schemas
    ├── config/plans.ts             # planos, preços e limites
    ├── services/
    │   ├── authService.ts          # cadastro/login (demo local; trocar por Supabase Auth)
    │   └── billingService.ts       # checkout hospedado + período de teste
    ├── data/seed.ts                # perfil demo + modelos de serviço por profissão
    ├── stores/
    │   ├── profileStore.ts         # perfil, agenda, limites do plano
    │   └── authStore.ts            # sessão
    ├── repositories/
    │   ├── types.ts                # contrato com ownerId obrigatório
    │   └── localProfileRepository.ts
    ├── utils/
    │   ├── sanitizer.ts            # texto, slug, E.164, URLs, allowlist iCal
    │   ├── imageSecurity.ts        # magic bytes, anti-bomb, re-encode sem EXIF
    │   ├── calendarExport.ts       # .ics RFC 5545 + link Google Agenda
    │   ├── whatsapp.ts             # links wa.me seguros
    │   ├── rateLimiter.ts          # cooldown client-side
    │   ├── oauth.ts                # PKCE + state (Google Calendar)
    │   ├── availability.ts         # modelo de horários, ajustes por data, migração
    │   ├── slots.ts                # status do dia/horário (livre, ocupado, lotado…)
    │   └── theme.ts
    ├── pages/
    │   ├── PublicLandingPage.vue
    │   ├── AuthPage.vue            # cadastro e login
    │   ├── PlanPage.vue            # escolha de plano após o cadastro
    │   └── DashboardPage.vue       # abas Promoção · Agenda · Perfil · Plano
    └── components/
        ├── common/   SecureImageUploader.vue · CountdownBadge.vue
        ├── landing/  PromoBanner · ProfileHeader · ServiceList · PortfolioGallery · FloatingWhatsAppCta
        ├── promo/    PromoForm · PromoStoryCanvas · WhatsAppShareAction
        ├── billing/  PlanSelector · PlanUsageCard
        └── calendar/ AvailabilityEditor · SpecificDaysEditor · TimeChipsEditor · DailyLimitInput
                      CalendarSyncSettings · BookingSlotPicker
```

## Notas de arquitetura
- **Tailwind Plus**: os componentes seguem os padrões visuais do Tailwind UI (stacked lists, radio cards, settings cards, banners, file upload), escritos com classes utilitárias e `@headlessui/vue`. Não há código pago copiado do Tailwind Plus. Com a licença, dá para trocar os blocos visuais sem mexer na lógica.
- **Tailwind v4**: config via CSS (`@import "tailwindcss"`) e plugin `@tailwindcss/vite`. Não existe `tailwind.config.js`.
- **Trocar para Supabase**: implemente `ProfileRepository`/`BookingRepository` com `@supabase/supabase-js` e troque o `repo` em `profileStore.ts`. O agendamento público chama a RPC `request_booking`.
- **Limites do MVP**: o cálculo de horários assume que cliente e profissional estão no mesmo fuso. O link iCal fica no localStorage até existir backend (ver HARDENING §5).

## Agenda: como funciona
- **Horários fixos**: cada dia da semana tem uma lista de horários de início (ex.: 09:00, 10:00, 11:00, 13:00…). A cliente só vê esses horários.
- **Modelo + replicar**: monte os horários uma vez em "Meus horários de atendimento" e aplique em vários dias (Seg a Sex, Ter a Sáb, ou dia a dia).
- **Limite por dia**: ao atingir o número máximo de atendimentos do dia, a data inteira trava como "Lotado N/N", mesmo com horários vagos.
- **Datas específicas**: uma data pode ter horários e limite próprios, ou ficar "Sem atendimento". Prioridade: sem atendimento > ajuste da data > padrão da semana.
- No banco, o trigger `enforce_booking_rules` (migração 003) aplica as mesmas regras com lock por dia, para dois pedidos simultâneos não passarem do limite.

## O que é de cada plano
| Recurso | Grátis | Essencial | Pro |
|---|:-:|:-:|:-:|
| Horários da semana, modelo e replicar nos dias | ✅ | ✅ | ✅ |
| Data "Sem atendimento" (folga/feriado) | ✅ | ✅ | ✅ |
| Limite de atendimentos por dia | 🔒 | ✅ | ✅ |
| Horários/limite diferentes em data específica | 🔒 | ✅ | ✅ |
| Status sem marca d'água | 🔒 | ✅ | ✅ |
| Bloqueio pela agenda pessoal (iCal) | 🔒 | ✅ | ✅ |
| Google Agenda (OAuth) | 🔒 | 🔒 | ✅ |
| Promoções | 2/semana | ilimitadas | ilimitadas |
| Agendamentos | 30/mês | ilimitados | ilimitados |
| Serviços / fotos | 5 / 6 | 20 / 30 | 50 / 30 |

Ao voltar para o Grátis, o que já foi configurado num plano pago continua valendo na agenda, mas não pode ser criado nem alterado (só desligado ou removido). Para mudar a divisão, edite `src/config/plans.ts` e a tabela `plans` (migração 004).
