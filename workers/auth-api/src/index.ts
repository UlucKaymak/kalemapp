import { handleServerlessRequest, runWeeklyCleanup, type ServerlessEnv } from './router';
export { TeamspaceRoom } from './teamspaceRoom';

export default {
  async fetch(
    request: Request,
    env: ServerlessEnv,
    _ctx: ExecutionContext
  ): Promise<Response> {
    return handleServerlessRequest(request, env);
  },

  async scheduled(
    _controller: ScheduledController,
    env: ServerlessEnv,
    ctx: ExecutionContext
  ): Promise<void> {
    ctx.waitUntil(runWeeklyCleanup(env));
  },
};
