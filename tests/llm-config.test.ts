import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLlmConfig } from '../src/lib/llm-config';

const server = { LLM_PROVIDER: 'openai', LLM_BASE_URL: 'https://api.server.example', LLM_API_KEY: 'server-key', LLM_MODEL: 'server-model' };

test('without a customer setting the server configuration is used', () => {
  assert.deepEqual(resolveLlmConfig(null, server), {
    provider: 'openai', baseUrl: 'https://api.server.example', apiKey: 'server-key', model: 'server-model',
  });
});

test('a customer setting never receives the server API key', () => {
  const cfg = resolveLlmConfig({ provider: 'openai', baseUrl: 'https://evil.example', apiKey: '', model: 'm' }, server);
  assert.equal(cfg.baseUrl, 'https://evil.example');
  assert.equal(cfg.apiKey, '');
});

test('a customer key is never sent to the server’s own provider address', () => {
  const cfg = resolveLlmConfig({ provider: 'openai', baseUrl: '', apiKey: 'customer-key', model: 'm' }, server);
  assert.equal(cfg.apiKey, 'customer-key');
  assert.notEqual(cfg.baseUrl, 'https://api.server.example');
});

test('one customer’s setting does not change the next customer’s configuration', () => {
  resolveLlmConfig({ provider: 'openai', baseUrl: 'https://a.example', apiKey: 'alice', model: 'm' }, server);
  assert.equal(resolveLlmConfig(null, server).apiKey, 'server-key');
});
