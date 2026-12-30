import { proxyApiRequest, runScheduledJob } from './apiProxy.js';

const API_PREFIX = '/api';

const isApiRequest = (pathname) => pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`);

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (isApiRequest(pathname)) {
      return proxyApiRequest(request, env);
    }

    return env.ASSETS.fetch(request);
  },

  scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduledJob(controller, env));
  },
};
