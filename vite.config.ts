import vinext from'vinext';
import{defineConfig}from'vite';
import{cloudflare}from'@cloudflare/vite-plugin';
// Só para a prévia local: ITINERA_LOCAL_COMPAT=2026-05-22 deixa o miniflare instalado abrir o app
// sem mudar o wrangler.jsonc. Sem a variável (build e deploy), nada muda.
const localCompat=process.env.ITINERA_LOCAL_COMPAT;
export default defineConfig({
 plugins:[vinext(),cloudflare({viteEnvironment:{name:'rsc',childEnvironments:['ssr']},inspectorPort:false,configPath:'./wrangler.jsonc',...(localCompat?{config:{compatibility_date:localCompat}}:{})})],
});
