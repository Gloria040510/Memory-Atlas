import { modelConnection, requestModel } from './model-api.js';
import { analysisLimit, analysisSignature, analyzeSessions } from './model-analysis.js';

const $ = (selector) => document.querySelector(selector);

export function mountModelAnalysis(api) {
  const dialog = $('#model-dialog');
  const form = $('#model-form');
  const scope = $('#model-scope');
  const status = $('#model-status');
  let pending;
  let controller;

  const connection = () => modelConnection($('#model-url').value, $('#model-name').value, $('#model-key').value);
  function showConfirmation(show) {
    $('#model-inputs').hidden = show;
    $('#model-actions').hidden = show;
    $('#model-confirm').hidden = !show;
    (show ? $('#model-run') : $('#model-prepare')).focus();
  }

  async function run(caption, action) {
    if (controller) return;
    const job = new AbortController();
    controller = job;
    $('#model-inputs').disabled = true;
    $('#model-prepare').disabled = true;
    $('#model-test').disabled = true;
    $('#model-stop').hidden = false;
    status.textContent = caption;
    try {
      await action(job.signal);
    } catch (error) {
      status.textContent = job.signal.aborted ? '请求已停止。' : error.message;
    } finally {
      controller = null;
      $('#model-inputs').disabled = false;
      $('#model-prepare').disabled = false;
      $('#model-test').disabled = false;
      $('#model-stop').hidden = true;
    }
  }

  $('#model-open').addEventListener('click', () => {
    if (controller) return;
    scope.replaceChildren(...Array.from($('#atlas-month').options, (option) =>
      new Option(option.textContent, option.value)));
    scope.value = api.scope();
    status.textContent = '';
    dialog.showModal();
    showConfirmation(false);
    scope.focus();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (controller) return;
    try {
      const target = connection();
      const selection = api.select(scope.value);
      const { sessions } = selection;
      if (!sessions.length) throw new Error('这个日期范围没有对话。');
      if (sessions.length > analysisLimit)
        throw new Error('此范围有 ' + sessions.length + ' 段对话。每次可分析 ' + analysisLimit + ' 段，请缩小日期范围。');
      pending = { target, selection, signature: analysisSignature(sessions) };
      $('#model-destination').textContent =
        '将对所选的 ' + sessions.length + ' 段对话使用 ' + target.model +
        '。标题、日期和部分原文会发送给 ' + target.origin +
        '。只保存索引的对话会发送关键词和问题索引。调用由该模型服务计费，Key 在本页暂存并随请求交给该服务。';
      status.textContent = '';
      showConfirmation(true);
    } catch (error) {
      status.textContent = error.message;
    }
  });

  $('#model-back').addEventListener('click', () => {
    pending = null;
    showConfirmation(false);
  });
  $('#model-test').addEventListener('click', () => {
    run('正在测试连接…', async (signal) => {
      await requestModel(connection(), 'Reply with a short acknowledgment.', 'Connection test.', { signal });
      status.textContent = '连接成功。测试只发送了测试语句。';
    });
  });

  $('#model-run').addEventListener('click', () => {
    if (!pending || controller) return;
    const { target, selection, signature } = pending;
    pending = null;
    showConfirmation(false);
    run('正在连接模型…', async (signal) => {
      const current = api.select(selection.scope);
      if (current.dataset !== selection.dataset || analysisSignature(current.sessions) !== signature)
        throw new Error('档案已更新，请再确认一次分析范围。');
      const result = await analyzeSessions(target, selection.sessions, selection.scope, {
        signal, progress: (message) => { status.textContent = message; },
      });
      signal.throwIfAborted();
      await api.save(selection.dataset, result);
      dialog.close();
      api.toast('星图和回顾已更新');
    });
  });

  $('#model-stop').addEventListener('click', () => controller?.abort());
  dialog.addEventListener('close', () => {
    pending = null;
    $('#model-destination').textContent = '';
    controller?.abort();
  });
  window.addEventListener('pagehide', () => {
    pending = null;
    $('#model-key').value = '';
    controller?.abort();
  });
}
