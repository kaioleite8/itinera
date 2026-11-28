import{authenticated,denied}from'../../../lib/trip-auth';
export const dynamic='force-dynamic';
let cached:{expires:number;data:any}|null=null;
const source='https://dadosabertos.bcb.gov.br/dataset/taxas-de-cambio-todos-os-boletins-diarios';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const dateParam=(date:Date)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',month:'2-digit',day:'2-digit',year:'numeric'}).format(date).replaceAll('/','-');
export async function GET(request:Request){
 if(!await authenticated(request))return denied();
 if(cached&&cached.expires>Date.now())return reply(cached.data);
 try{
  const today=new Date(),start=new Date(today.getTime()-31*86400000),params=new URLSearchParams({'@moeda':"'EUR'",'@dataInicial':`'${dateParam(start)}'`,'@dataFinalCotacao':`'${dateParam(today)}'`,'$format':'json','$top':'250'});
  const url='https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?'+params;
  const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('BCB unavailable');const payload:any=await response.json();
  const raw=(payload.value||[]).filter((r:any)=>/^fechamento(?: ptax)?$/i.test(r.tipoBoletim||'')&&Number.isFinite(Number(r.cotacaoVenda))&&Number(r.cotacaoVenda)>0&&Number.isFinite(Number(r.cotacaoCompra))&&Number(r.cotacaoCompra)>0&&/^\d{4}-\d{2}-\d{2}/.test(r.dataHoraCotacao||''));
  const daily=new Map<string,any>();for(const row of raw){const date=row.dataHoraCotacao.slice(0,10);if(!daily.has(date)||daily.get(date).time<row.dataHoraCotacao)daily.set(date,{date,buy:Number(row.cotacaoCompra),sell:Number(row.cotacaoVenda),time:row.dataHoraCotacao});}
  const history=[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-15);if(!history.length)throw Error('No closing available');
  const latest=history.at(-1),previous=history.at(-2),data={source,provider:'Banco Central do Brasil · PTAX de fechamento',pair:'EUR/BRL',latest,previous:previous||null,changePercent:previous?(latest.sell/previous.sell-1)*100:null,history,checkedAt:new Date().toISOString(),stale:false};cached={expires:Date.now()+900000,data};return reply(data);
 }catch{if(cached)return reply({...cached.data,stale:true,error:'A fonte está indisponível agora. Exibindo a última consulta obtida.'});return reply({error:'Não foi possível consultar o Banco Central agora. Tente novamente em instantes.',source},503);}
}
