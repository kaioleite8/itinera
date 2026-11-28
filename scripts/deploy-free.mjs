import{readFileSync}from'node:fs';
import{spawnSync}from'node:child_process';
const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
if(config.d1_databases?.length!==1||!/^[0-9a-f-]{36}$/.test(config.d1_databases[0].database_id||''))throw Error('Coloque o id do seu banco D1 em wrangler.jsonc antes de publicar (veja o README).');
for(const command of[['node','--import','./scripts/cloudflare-env.mjs','./node_modules/vinext/dist/cli.js','build'],['node','--import','./scripts/cloudflare-env.mjs','./node_modules/wrangler/bin/wrangler.js','deploy','--config','dist/server/wrangler.json']]){const r=spawnSync(command[0],command.slice(1),{stdio:'inherit'});if(r.error)throw r.error;if(r.status!==0)process.exit(r.status??1);}
