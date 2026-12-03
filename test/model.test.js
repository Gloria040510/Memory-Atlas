import assert from 'node:assert/strict';
import test from 'node:test';
import { modelConnection, requestModel } from '../dist/model-api.js';
import { analyzeSessions, archiveWithAnalysis, savedAnalysis } from '../dist/model-analysis.js';
import { periodRange } from '../dist/growth-core.js';

test('recognizes complete and versioned provider URLs and restricts key destinations', () => {
  const targets = [
    ['https://example.test/api/v1/', 'chat', '/api/v1/chat/completions'],
    ['https://example.test/openai/v4', 'chat', '/openai/v4/chat/completions'],
    ['https://api.openai.com/v1/responses', 'responses', '/v1/responses'],
    ['https://api.anthropic.com', 'anthropic', '/v1/messages'],
    ['https://generativelanguage.googleapis.com/v1beta', 'gemini', '/v1beta/models/model:generateContent'],
    ['https://generativelanguage.googleapis.com/v1beta/openai/', 'chat', '/v1beta/openai/chat/completions'],
    ['http://localhost:11434', 'chat', '/v1/chat/completions'],
  ];
  for (const [base, format, suffix] of targets) {
    const config = modelConnection(base, 'model', 'test-key');
    assert.equal(config.format, format);
    assert.equal(config.endpoints[0], config.origin + suffix);
  }
  for (const base of ['file:///test', 'http://example.test', 'https://key@example.test', 'https://example.test?key=abc'])
    assert.throws(() => modelConnection(base, 'model', 'test-key'));
  assert.throws(() => modelConnection('https://example.test', 'model', ''));
  assert.equal(modelConnection('http://localhost:11434', 'model', '').key, '');
});

test('falls back only after an unsupported route and never follows redirects', async () => {
  const connection = modelConnection('https://models.example.test', 'model', 'test-key');
  const attempts = [];
  const text = await requestModel(connection, 'system', 'example', {
    fetcher: async (url, options) => {
      attempts.push(url);
      assert.equal(new URL(url).origin, connection.origin);
      assert.equal(options.redirect, 'error');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.headers.Authorization, 'Bearer test-key');
      assert.ok(!options.body.includes('test-key'));
      if (attempts.length === 1) return new Response(null, { status: 404 });
      return Response.json({ choices: [{ message: { content: 'ok' } }] });
    },
  });
  assert.equal(text, 'ok');
  assert.deepEqual(attempts.map((url) => new URL(url).pathname), ['/v1/chat/completions', '/chat/completions']);
  await assert.rejects(requestModel(connection, 'system', 'example', {
    fetcher: async (url) => {
      assert.match(url, /\/v1\//);
      return new Response('provider body might echo sensitive information', { status: 401 });
    },
  }), /Check your API key/);
});

test('uses provider-specific request headers and reads native text responses', async () => {
  const providers = [
    ['https://example.test/responses', 'Authorization', { output: [{ content: [{ type: 'output_text', text: 'ok' }] }] }],
    ['https://example.test/messages', 'x-api-key', { content: [{ type: 'text', text: 'ok' }] }],
    ['https://generativelanguage.googleapis.com', 'x-goog-api-key', { candidates: [{ content: { parts: [{ text: 'ok' }] } }] }],
  ];
  for (const [url, header, payload] of providers) {
    assert.equal(await requestModel(modelConnection(url, 'model', 'test-key'), 'system', 'example', {
      fetcher: async (_, options) => {
        assert.match(options.headers[header], /test-key$/);
        return Response.json(payload);
      },
    }), 'ok');
  }
});

test('builds model topics and review from selected evidence and invalidates outdated saved results', async () => {
  const archive = { sessions: [
    { id: 'a', fingerprint: 'one', title: '债券', date: new Date(2026, 0, 3).toISOString(),
      turns: [{ role: 'user', text: 'A'.repeat(9000) }] },
    { id: 'b', fingerprint: 'two', title: '索引', date: new Date(2026, 11, 3).toISOString(),
      profile: { keywords: [['筛选', 3]], questions: [{ label: '什么是筛选？' }] } },
    { id: 'outside', fingerprint: 'three', title: '不发送', date: new Date(2027, 0, 1).toISOString() },
  ] };
  const { sessions } = periodRange(archive, '2026');
  let requestCount = 0;
  const result = await analyzeSessions(modelConnection('https://example.test/v1', 'model', 'test-key'), sessions, '2026', {
    fetcher: async (_, options) => {
      const prompt = JSON.parse(options.body).messages[1].content;
      assert.ok(!prompt.includes('不发送'));
      assert.ok(!prompt.includes('A'.repeat(1601)));
      const data = requestCount++ === 0
        ? { rows: [{ id: '1', topic: '利率风险', note: '理解债券' }, { id: '2', topic: '课程模型', note: '理解筛选' }] }
        : { topics: [{ name: '利率风险', refs: ['1', '99', '1'] }],
          review: [{ text: '对照了两种学习问题。', refs: ['1', '2', '99'] }] };
      return Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] });
    },
  });
  assert.equal(requestCount, 2);
  assert.deepEqual(result.groups.map((group) => group.refs), [['a'], ['b']]);
  assert.deepEqual(result.review[0].refs, ['a', 'b']);
  const saved = archiveWithAnalysis(archive, result);
  assert.equal(savedAnalysis(saved, '2026', sessions), result);
  assert.equal(savedAnalysis(saved, '2026', [{ ...sessions[0], title: '新版' }, sessions[1]]), null);
  assert.ok(!JSON.stringify(result).includes('test-key'));
});
