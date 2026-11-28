import handler from'vinext/server/fetch-handler';
import { secureResponse } from './response-security';
export default {
  ...handler,
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const response=await handler.fetch(request,env,ctx);
    return secureResponse(response,request);
  },
};
