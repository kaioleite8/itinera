import type {TripState} from './trip-types';
export class SessionExpiredError extends Error {
 constructor(){super('A sessão terminou. Entrem novamente ou abram a viagem salva.');this.name='SessionExpiredError';}
}

/** Reads can time out safely. Mutations deliberately never use automatic retries. */
export async function readTripResponse(fetcher:typeof fetch=fetch,timeoutMs=12000):Promise<{state:TripState;revision:number}> {
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try {
  const response=await fetcher('/api/trip',{cache:'no-store',signal:controller.signal});
  if(response.status===401)throw new SessionExpiredError();
  if(!response.ok)throw new Error('A conexão com a viagem está indisponível agora. Seus dados continuam guardados.');
  const data=await response.json() as {state?:TripState;revision?:number}|null;
  if(!data?.state?.days||typeof data.revision!=='number'||!Number.isSafeInteger(data.revision))throw new Error('Não recebemos a viagem completa. Tentem novamente.');
  return {state:data.state,revision:data.revision};
 } catch(error) {
  if(controller.signal.aborted)throw new Error('A conexão está demorando. Vocês podem continuar pela viagem salva.');
  if(error instanceof SyntaxError)throw new Error('A viagem online não respondeu como esperado. Tentem novamente ou abram a cópia salva.');
  if(error instanceof TypeError)throw new Error('Sem conexão com a viagem. Consultem a cópia salva neste aparelho.');
  throw error;
 } finally {clearTimeout(timer);}
}
