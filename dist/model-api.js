import { copy } from './language.js';
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
const versionPath = /\/v\d+(?:[a-z]+\d*)?$/i;
const routePattern = /\/(chat\/completions|responses|messages|models\/[^/]+:generateContent)$/i;

export function modelConnection(baseUrl, model, key) {
  let url;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    throw new Error(copy("Check the base URL.", '请检查 Base URL 是否正确。'));
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback.has(url.hostname)))
    throw new Error(copy("Use HTTPS, or HTTP on localhost for a local model.", '请输入 HTTPS 地址。本机模型可以使用 localhost HTTP。'));
  if (url.username || url.password || url.search || url.hash)
    throw new Error(copy("Enter only the service URL and path here. Put the API key in its own field.", 'Base URL 只填写服务地址和路径，API Key 请填在下方。'));

  const path = url.pathname.replace(/\/+$/, '');
  const route = path.match(routePattern)?.[1];
  const name = model.trim().replace(/^models\//, '');
  if (!name && !route?.endsWith(':generateContent')) throw new Error(copy("Enter your provider’s model name.", '请填写服务商提供的模型名。'));
  if (!key.trim() && !loopback.has(url.hostname)) throw new Error(copy("Enter an API key.", '请填写 API Key。'));

  let format = 'chat';
  if (route === 'responses') format = 'responses';
  else if (route === 'messages' || (!route && url.hostname === 'api.anthropic.com')) format = 'anthropic';
  else if (route?.endsWith(':generateContent') ||
    (!route && url.hostname === 'generativelanguage.googleapis.com' && !path.endsWith('/openai')))
    format = 'gemini';

  let endpoints;
  let selectedModel = format === 'gemini' ? name : model.trim();
  if (route) {
    endpoints = [path];
    if (format === 'gemini') {
      const boundModel = decodeURIComponent(route.slice('models/'.length, -':generateContent'.length));
      if (name && name !== boundModel) throw new Error(copy("The model name differs from the model in the base URL.", '模型名与 Base URL 中的模型不一致。'));
      selectedModel = boundModel;
    }
  } else if (format === 'anthropic') {
    endpoints = [(path || '/v1') + '/messages'];
  } else if (format === 'gemini') {
    const base = (path || '/v1beta').replace(/\/models$/, '');
    endpoints = [base + '/models/' + encodeURIComponent(name) + ':generateContent'];
  } else if (versionPath.test(path) || path.endsWith('/openai')) {
    endpoints = [path + '/chat/completions'];
  } else if (path) {
    endpoints = [path + '/chat/completions', path + '/v1/chat/completions'];
  } else {
    endpoints = ['/v1/chat/completions', '/chat/completions'];
  }

  return { origin: url.origin, endpoints: endpoints.map((endpoint) => url.origin + endpoint),
    model: selectedModel, key: key.trim(), format };
}

function requestData(connection, system, prompt) {
  const { model, key, format } = connection;
  const headers = { 'Content-Type': 'application/json' };
  if (format === 'gemini') {
    if (key) headers['x-goog-api-key'] = key;
    return { headers, body: {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    } };
  }
  if (format === 'anthropic') {
    Object.assign(headers, {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    });
    return { headers, body: { model, max_tokens: 4096, system,
      messages: [{ role: 'user', content: prompt }] } };
  }
  if (key) headers.Authorization = 'Bearer ' + key;
  if (format === 'responses')
    return { headers, body: { model, instructions: system, input: prompt, store: false } };
  return { headers, body: { model, messages: [
    { role: 'system', content: system },
    { role: 'user', content: prompt },
  ] } };
}

function modelText(format, data) {
  switch (format) {
    case 'responses':
      return data.output_text || data.output?.flatMap((item) => item.content ?? [])
        .filter((part) => part.type === 'output_text').map((part) => part.text).join('');
    case 'anthropic':
      return data.content?.filter((part) => part.type === 'text').map((part) => part.text).join('');
    case 'gemini':
      return data.candidates?.[0]?.content?.parts?.filter((part) => !part.thought)
        .map((part) => part.text ?? '').join('');
    default: {
      const content = data.choices?.[0]?.message?.content;
      return Array.isArray(content) ? content.map((part) => part.text ?? '').join('') : content;
    }
  }
}

function requestError(status) {
  if (status === 401 || status === 403) return copy("Check your API key permissions and account balance.", '请检查 API Key 的访问权限或账户余额。');
  if (status === 402 || status === 429) return copy("Check your API key permissions and account balance.", '请检查 API Key 的访问权限或账户余额。');
  if (status === 404 || status === 405) return copy("Endpoint or model not found. Check the base URL and model name.", '找不到接口或模型，请检查 Base URL 和模型名。');
  return copy("Model service returned HTTP ", '模型服务返回 HTTP ') + status + copy(". Check the URL, model and service status.", '，请检查地址、模型和服务状态。');
}

export async function requestModel(connection, system, prompt, { signal, fetcher = fetch } = {}) {
  const { headers, body } = requestData(connection, system, prompt);
  for (const [index, url] of connection.endpoints.entries()) {
    let response;
    const timeout = AbortSignal.timeout(120000);
    try {
      response = await fetcher(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timeout.aborted) throw new Error(copy("The request timed out. Try a shorter range or a faster model.", '模型请求超时，请缩小分析范围或换用较快的模型。'));
      throw new Error(copy("The browser could not reach the model. Check the provider’s cross-origin settings.", '当前浏览器无法直接访问该模型接口，请检查服务商的跨域配置。'));
    }
    if ([404, 405].includes(response.status) && index < connection.endpoints.length - 1) continue;
    if (!response.ok) throw new Error(requestError(response.status));
    const data = await response.json().catch(() => null);
    const text = data && modelText(connection.format, data);
    if (typeof text !== 'string' || !text.trim()) throw new Error(copy("The response could not be used to build an atlas. Retry or choose another model.", '模型返回的内容暂时无法生成星图，请重试或更换模型。'));
    return text.trim();
  }
  throw new Error(copy("Model endpoint not found.", '找不到模型接口。'));
}

export function modelJson(text) {
  const clean = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  try {
    if (start >= 0 && end >= start) return JSON.parse(clean.slice(start, end + 1));
  } catch {}
  throw new Error(copy("The response could not be used to build an atlas. Retry or choose another model.", '模型返回的内容暂时无法生成星图，请重试或更换模型。'));
}
