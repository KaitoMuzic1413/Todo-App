import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { DEFAULT_API_ORIGIN, proxyApiRequest, runScheduledJob } from '../apiProxy.js';

const withMockedFetch = async (mockFetch, run) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
};

test('proxies /api requests to configured API_ORIGIN with preserved Origin and safe forwarding headers', async () => {
  const calls = [];
  await withMockedFetch(async (input) => {
    calls.push(input);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }, async () => {
    const request = new Request('https://todo-app.kaitomuzicvn.workers.dev/api/tasks?page=2', {
      headers: {
        Origin: 'https://todo-app.kaitomuzicvn.workers.dev',
        Authorization: 'Bearer token-123',
        'X-Forwarded-For': '198.51.100.99',
      },
    });

    const response = await proxyApiRequest(request, { API_ORIGIN: 'https://todo-app-itr6.onrender.com/' });

    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://todo-app-itr6.onrender.com/api/tasks?page=2');
    assert.equal(calls[0].headers.get('Origin'), 'https://todo-app.kaitomuzicvn.workers.dev');
    assert.equal(calls[0].headers.get('Authorization'), 'Bearer token-123');
    assert.equal(calls[0].headers.get('X-Forwarded-Host'), 'todo-app.kaitomuzicvn.workers.dev');
  });
});

test('defaults to DEFAULT_API_ORIGIN when API_ORIGIN env var is absent', async () => {
  let requestedUrl = '';
  await withMockedFetch(async (input) => {
    requestedUrl = input.url;
    return new Response('{}', { status: 200 });
  }, async () => {
    await proxyApiRequest(new Request('https://todo-app.kaitomuzicvn.workers.dev/api/health'), {});
  });

  assert.equal(requestedUrl, `${DEFAULT_API_ORIGIN}/api/health`);
});

test('returns 502 when Render reports no-server or upstream fetch fails', async () => {
  await withMockedFetch(async () => new Response('Not Found', {
    status: 404,
    headers: { 'x-render-routing': 'no-server' },
  }), async () => {
    const response = await proxyApiRequest(new Request('https://todo-app.example/api/health'), {});
    assert.equal(response.status, 502);
  });

  await withMockedFetch(async () => {
    throw new Error('network down');
  }, async () => {
    const response = await proxyApiRequest(new Request('https://todo-app.example/api/health'), {});
    assert.equal(response.status, 502);
  });
});

test('serves non-API requests through ASSETS binding', async () => {
  let assetCalled = false;
  const env = {
    ASSETS: {
      fetch: async (request) => {
        assetCalled = true;
        assert.equal(new URL(request.url).pathname, '/calendar');
        return new Response('<html>app</html>');
      },
    },
  };

  const response = await worker.fetch(new Request('https://todo-app.kaitomuzicvn.workers.dev/calendar'), env);
  assert.equal(assetCalled, true);
  assert.equal(response.status, 200);
});

test('scheduled handler invokes Render internal jobs with INTERNAL_JOB_SECRET', async () => {
  const requests = [];
  await withMockedFetch(async (url, init) => {
    requests.push({ url, init });
    return new Response('{"status":"ok"}', { status: 200 });
  }, async () => {
    await runScheduledJob({ cron: '* * * * *' }, { INTERNAL_JOB_SECRET: 'a'.repeat(32) });
    await runScheduledJob({ cron: '0 * * * *' }, { INTERNAL_JOB_SECRET: 'a'.repeat(32) });
    await runScheduledJob({ cron: '* * * * *' }, { INTERNAL_JOB_SECRET: '' });
  });

  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, `${DEFAULT_API_ORIGIN}/api/internal/jobs/reminders`);
  assert.equal(requests[1].url, `${DEFAULT_API_ORIGIN}/api/internal/jobs/maintenance`);
  assert.equal(requests[0].init.method, 'POST');
  assert.equal(requests[0].init.headers['X-Internal-Job-Secret'], 'a'.repeat(32));
});

test('worker entrypoint exposes only default fetch and scheduled handlers (no Durable Objects)', () => {
  assert.equal(typeof worker.fetch, 'function');
  assert.equal(typeof worker.scheduled, 'function');
  assert.deepEqual(Object.keys(worker).sort(), ['fetch', 'scheduled']);
});
