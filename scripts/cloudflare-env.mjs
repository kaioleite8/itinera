import{mkdirSync}from'node:fs';
import{fileURLToPath}from'node:url';
// Keep CLI logs and temporary state inside this independent project. Credentials remain in Wrangler's own store.
const root=fileURLToPath(new URL('../',import.meta.url));
process.env.WRANGLER_LOG_PATH=root+'.runtime/logs';process.env.WRANGLER_SEND_METRICS='false';
mkdirSync(process.env.WRANGLER_LOG_PATH,{recursive:true});
