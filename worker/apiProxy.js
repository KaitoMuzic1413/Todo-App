import { createForwardedHeaders } from './proxyHeaders.js';

export const DEFAULT_API_ORIGIN = 'https://todo-app-itr6.onrender.com';

const normalizeOrigin = (value) => {
  try {
    const url = new URL(String(value || '').trim());
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url.origin;
  } catch {
    return null;
  }
};

const getApiOrigin = (env) => {
  const configured = normalizeOrigin(env?.API_ORIGIN);
  if (configured) return configured;

  if (env?.API_ORIGIN) {
    console.warn('API_ORIGIN is invalid; falling back to DEFAULT_API_ORIGIN.');
  }
  return DEFAULT_API_ORIGIN;
};

const jsonResponse = (status, message) => new Response(JSON.stringify({ message }), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  },
});

export const proxyApiRequest = async (request, env) => {
  const apiOrigin = getApiOrigin(env);
  const incomingUrl = new URL(request.url);
  const targetUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, apiOrigin);

  const headers = createForwardedHeaders(request);
  const canHaveBody = request.method !== 'GET' && request.method !== 'HEAD';
  const init = {
    method: request.method,
    headers,
    redirect: 'follow',
  };
  if (canHaveBody) {
    init.body = request.body;
    init.duplex = 'half';
  }

  let response;
  try {
    response = await fetch(new Request(targetUrl, init));
  } catch (error) {
    console.error('API proxy request failed:', error);
    return jsonResponse(502, 'Unable to reach the API server. Please try again.');
  }

  if (response.status === 404 && response.headers.get('x-render-routing') === 'no-server') {
    console.error(`API_ORIGIN points to a Render URL with no running service: ${apiOrigin}`);
    return jsonResponse(502, 'The API server is not deployed at the configured Render URL.');
  }

  return response;
};

export const runScheduledJob = async (controller, env) => {
  const secret = typeof env?.INTERNAL_JOB_SECRET === 'string' ? env.INTERNAL_JOB_SECRET : '';
  if (secret.length < 32) {
    console.error('INTERNAL_JOB_SECRET is missing or shorter than 32 characters; scheduled backend jobs were skipped.');
    return;
  }

  const job = controller.cron === '0 * * * *' ? 'maintenance' : 'reminders';
  const targetUrl = `${getApiOrigin(env)}/api/internal/jobs/${job}`;

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'X-Internal-Job-Secret': secret,
        'X-Requested-With': 'XMLHttpRequest',
      },
      signal: AbortSignal.timeout(60_000),
    });

    if (!response.ok) {
      console.error(`Scheduled job "${job}" failed with HTTP ${response.status}:`, await response.text());
      return;
    }

    console.log(`Scheduled job "${job}" completed.`);
  } catch (error) {
    console.error(`Scheduled job "${job}" could not reach the API server:`, error);
  }
};
