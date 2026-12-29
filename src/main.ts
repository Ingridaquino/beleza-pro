import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './style.css'

const app = createApp(App)

// Em produção, não expor detalhes internos de erro na UI/console.
app.config.errorHandler = (err) => {
  if (import.meta.env.DEV) console.error(err)
}

app.use(createPinia())
app.mount('#app')
