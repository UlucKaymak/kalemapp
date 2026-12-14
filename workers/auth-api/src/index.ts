import { handleServerlessRequest, type ServerlessEnv } from './router';
export { TeamspaceRoom } from './teamspaceRoom';

export default {
  async fetch(
    request: Request,
    env: ServerlessEnv,
    _ctx: ExecutionContext
  ): Promise<Response> {
    return handleServerlessRequest(request, env);
  },
};
