import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

/**
 * O index.html carrega a CSP de PRODUÇÃO (restritiva).
 * Em `vite dev`, o HMR injeta <style> via JS e abre um WebSocket — então, SOMENTE
 * no servidor de desenvolvimento, relaxamos style-src e connect-src.
 * O build final nunca recebe esse relaxamento (apply: 'serve').
 */
function devCspRelax(): Plugin {
  return {
    name: 'dev-csp-relax',
    apply: 'serve',
    transformIndexHtml(html) {
      return html
        .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
        .replace("connect-src 'self'", "connect-src 'self' ws: wss:")
    },
  }
}

/**
 * Build de DEMONSTRAÇÃO hospedada (ARTIFACT_BUILD=1): a plataforma de hospedagem já aplica
 * a própria CSP e roda a página num frame isolado, então o <meta> CSP é removido só nesse build.
 * O build normal (produção) continua com a CSP restritiva.
 */
function hostedDemo(): Plugin {
  return {
    name: 'hosted-demo',
    apply: 'build',
    transformIndexHtml(html) {
      if (!process.env.ARTIFACT_BUILD) return html
      return html
        .replace(/\s*<!--\s*CONTENT SECURITY POLICY[\s\S]*?-->/, '')
        .replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, '')
        .replace(/\s*<link rel="manifest"[^>]*>/, '')
        .replace(
          '<title>Beleza Pro</title>',
          '<title>Beleza Pro</title>\n    <meta name="claude:search" content="Demo de app para profissionais da beleza: página pública com serviços, portfólio e agendamento online. Cadastro, escolha de plano e painel com promoções relâmpago para o Status do WhatsApp, horários da semana, limite de atendimentos por dia e datas específicas. Visual rosa, mobile first, parecido com apps de agendamento de salão." />',
        )
    },
  }
}

export default defineConfig({
  base: process.env.ARTIFACT_BUILD ? './' : '/',
  plugins: [vue(), tailwindcss(), devCspRelax(), hostedDemo()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    sourcemap: false, // não vazar código-fonte em produção
    target: 'es2022',
  },
  server: {
    headers: {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    },
  },
})
