/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Client ID público do OAuth Google (nunca coloque o client secret aqui). */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  readonly VITE_GOOGLE_REDIRECT_URI?: string
  readonly VITE_PUBLIC_APP_DOMAIN?: string
  /** Edge Function que cria a sessão de checkout (Stripe/Mercado Pago). */
  readonly VITE_CHECKOUT_ENDPOINT?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
