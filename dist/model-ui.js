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
      status.textContent = job.signal.aborted ? '本次整理已停止。' : error.message;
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
      if (!sessions.length) throw new Error('请先选择需要整理的对话。');
      if (sessions.length > analysisLimit)
        throw new Error('本次选中的对话过多，请缩小整理范围。');
      pending = { target, selection, signature: analysisSignature(sessions) };
      $('#model-destination').textContent =
        `本次将使用 ${target.model} 整理选中的 ${sessions.length} 段对话。\n\n` +
        `对话标题、日期及部分原文将发送至 ${target.origin}。仅保留索引的对话将发送关键词及问题索引。\n\n` +
        '本次调用费用由对应模型服务商收取。API Key 暂存在本页面，并随请求发送至该服务。';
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
    run('正在测试模型连接……', async (signal) => {
      await requestModel(connection(), 'Reply with a short acknowledgment.', 'Connection test.', { signal });
      status.textContent = '连接成功。本次测试仅发送了测试语句。';
    });
  });

  $('#model-run').addEventListener('click', () => {
    if (!pending || controller) return;
    const { target, selection, signature } = pending;
    pending = null;
    showConfirmation(false);
    run('正在连接模型……', async (signal) => {
      const current = api.select(selection.scope);
      if (current.dataset !== selection.dataset || analysisSignature(current.sessions) !== signature)
        throw new Error('档案已更新，请再确认一次分析范围。');
      const result = await analyzeSessions(target, selection.sessions, selection.scope, {
        signal, progress: (message) => { status.textContent = message; },
      });
      signal.throwIfAborted();
      await api.save(selection.dataset, result);
      dialog.close();
      api.toast('星图与回顾已更新，可以重新探索你的思考轨迹了。');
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
