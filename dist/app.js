import './static-language.js';
import { englishNames } from './glossary.js';
import { copy, language } from './language.js';
import { mountGrowth } from './growth.js';
import { mountReading } from './reading.js';
import { mountModelAnalysis } from './model-ui.js';
import { analysisSignature, archiveWithAnalysis, savedAnalysis } from './model-analysis.js';
import { mountImportPicker } from './import-picker.js';
import { periodRange, searchable, monthsFor, remapClips } from './growth-core.js';
import { readZip } from './zip.js';
import { assemble, typeLabels } from './analysis.js';
import { sampleArchive } from './demo.js';
import { AtlasGraph } from './graph.js';
import { readArchive, writeArchive } from './store.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
let demo = sampleArchive();
const state = {
  dataset: 'sample',
  archive: null,
  period: '30',
  review: '30',
  search: '',
  view: 'map',
  topic: null,
  selected: null,
};
const cache = new WeakMap();
const dateFormatter = new Intl.DateTimeFormat(language, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});
const shortDate = new Intl.DateTimeFormat(language, {
  month: 'short',
  day: 'numeric',
});
const dateText = (value, format = dateFormatter) =>
  value ? format.format(new Date(value)) : copy("Date unknown", '日期未知');
const active = () => (state.dataset === 'personal' ? state.archive : demo);
let files = [];
let mode = 'file';
let toastTimer;
let importBusy = false;
let importSelection;
let importTicket = 0;
let lastGraph;
let growth;
let reading;

function element(tag, text, classes) {
  const result = document.createElement(tag);
  if (text != null) result.textContent = text;
  if (classes) result.className = classes;
  return result;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}

function button(text, handler, classes = 'button quiet') {
  const result = element('button', text, classes);
  result.type = 'button';
  result.addEventListener('click', handler);
  return result;
}

function toast(message) {
  const item = $('#toast');
  item.textContent = message;
  item.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    item.hidden = true;
  }, 4400);
}

function getGraph(archive, period) {
  if (!cache.has(archive)) cache.set(archive, new Map());
  const collection = cache.get(archive);
  if (!collection.has(period)) {
    const range = periodRange(archive, period);
    const ai = savedAnalysis(archive, period, range.sessions);
    const graph = assemble(range.sessions, ai?.groups ?? archive.groups);
    const edits = archive.edits ?? {};
    for (const node of graph.nodes) {
      if (language === 'en' && (node.type === 'concept' || (!ai && node.type === 'topic')))
        node.label = englishNames[node.label] ?? node.label;
      const edit = edits[node.id];
      if (!edit) continue;
      node.label = edit.label ?? node.label;
      if (node.type === 'loop' && typeof edit.resolved === 'boolean')
        node.resolved = edit.resolved;
    }
    for (const edge of graph.edges) {
      const id = edge.from.startsWith('loop-') ? edge.from : null;
      if (id && typeof edits[id]?.resolved === 'boolean')
        edge.type = edits[id].resolved ? 'belongs_to' : 'unresolved';
    }
    collection.set(period, {
      ...range,
      ...graph,
      ai,
      byId: new Map(graph.nodes.map((node) => [node.id, node])),
      sessionsById: new Map(
        range.sessions.map((session) => [session.id, session]),
      ),
    });
  }
  return collection.get(period);
}

function ranked(node) {
  const priority = {
    topic: 12,
    loop: 7,
    project: 6,
    concept: 5,
    question: 3,
    tool: 4,
    person: 4,
    organization: 4,
    book: 4,
    course: 4,
    memory: 2,
  };
  return (
    (priority[node.type] ?? 1) +
    Math.min(9, node.weight) * 0.7 +
    Math.min(4, node.threadCount ?? 0)
  );
}

function filteredGraph(data) {
  const phrase = state.search.normalize('NFKC').toLowerCase().trim();
  const matches = data.nodes
    .filter((node) => {
      if (
        state.topic &&
        !node.topics.includes(state.topic) &&
        node.id !== state.topic
      )
        return false;
      return (
        !phrase ||
        (
          node.label +
          ' ' +
          (node.summary ?? '') +
          ' ' +
          (typeLabels[node.type] ?? '')
        )
          .normalize('NFKC')
          .toLowerCase()
          .includes(phrase)
      );
    })
    .sort((a, b) => ranked(b) - ranked(a) || a.label.localeCompare(b.label));
  const overview = !phrase && !state.topic;
  const limit = overview ? 5 : phrase ? 24 : 14;
  let shown = overview
    ? matches.filter(node => node.type === 'topic').slice(0, limit)
    : matches.slice(0, limit);
  if (!shown.length) shown = matches.slice(0, limit);
  if (state.selected && !shown.some((node) => node.id === state.selected)) {
    const selected = matches.find((node) => node.id === state.selected);
    if (selected) shown = [...shown.slice(0, limit - 1), selected];
  }
  const keys = new Set(shown.map((node) => node.id));
  return {
    shown,
    matches,
    edges: data.edges.filter(
      (edge) => keys.has(edge.from) && keys.has(edge.to),
    ),
  };
}

const score = $('#winter-score'), scoreToggle = $('#score-toggle');
function reflectPlayback() {
  const label = score.paused ? copy("Play Solstice Nocturne", '播放配乐《冬至夜曲》') : copy("Pause Solstice Nocturne", '暂停配乐《冬至夜曲》');
  scoreToggle.setAttribute('aria-label', label);
  scoreToggle.setAttribute('aria-pressed', String(!score.paused));
  scoreToggle.title = label;
}
score.addEventListener('play', reflectPlayback);
score.addEventListener('pause', reflectPlayback);
score.addEventListener('ended', reflectPlayback);
scoreToggle.addEventListener('click', async () => {
  if (!score.paused) return score.pause();
  try { await score.play(); }
  catch { toast(copy("The soundtrack could not play. Try again.", '配乐未能播放，请重试。')); }
});
const graph = new AtlasGraph($('#graph'), $('#graph-tip'), openMapNode);

function openMapNode(id) {
  if (!state.search && lastGraph.byId.get(id)?.type === 'topic' && state.topic !== id) {
    state.topic = state.selected = id;
    render(false);
    revealIndex();
    return;
  }
  selectNode(id, true);
}

function selectNode(id, scroll) {
  state.selected = id;
  graph.selected = id;
  graph.highlight(null);
  renderIndex(lastGraph);
  if (scroll) revealIndex();
}

function revealIndex() {
  const index = $('#atlas-index');
  index.scrollTop = 0;
  if (matchMedia('(max-width: 740px)').matches)
    index.scrollIntoView({ block: 'nearest' });
}

function source(session, quote) {
  $('#source-title').textContent = session.title;
  $('#source-date').textContent = dateText(session.date);
  const contents = $('#source-turns');
  contents.replaceChildren();
  if (!session.turns?.length)
    contents.append(element('p', copy("Only the index was saved for this conversation.", '这段对话仅保留了索引，原文未被存入档案。')));
  let referenced;
  for (const turn of session.turns ?? []) {
    const item = element('section', null, 'transcript-turn');
    const text = element('p', turn.text, 'transcript-text');
    const heading = element('header', null, 'transcript-heading');
    heading.append(element('h3', turn.role === 'user' ? copy("You", '你') : 'ChatGPT'));
    reading?.quoteTool(session, text, heading);
    if (!referenced && quote && turn.text.includes(quote)) {
      const start = turn.text.indexOf(quote);
      text.replaceChildren(
        turn.text.slice(0, start),
        element('mark', quote),
        turn.text.slice(start + quote.length),
      );
      referenced = item;
    }
    item.append(heading, text);
    contents.append(item);
  }
  growth?.sourceTools(session);
  $('#source-dialog').showModal();
  if (referenced) referenced.scrollIntoView({ block: 'center' });
}

async function editNode(node, change) {
  try {
    const archive = state.archive;
    const edits = {
      ...archive.edits,
      [node.id]: { ...archive.edits?.[node.id], ...change },
    };
    state.archive = await writeArchive({ ...archive, edits }, archive.revision);
    render(false);
    toast(copy("Saved to your local archive", '已保存到本地档案'));
  } catch (error) {
    toast(error.message);
  }
}

function renderIndex(data) {
  const topics = $('#topics'),
    detail = $('#index-detail');
  const selected = data.byId.get(state.selected);
  $('#index-title').textContent = selected ? copy("Node details", '节点详情') : copy("Topics", '主题');
  $('#index-count').textContent = selected
    ? ''
    : copy("You saved ", '这段时间，你留下了 ') + data.sessions.length + copy(" conversations in this period.", ' 段对话。');
  topics.hidden = Boolean(selected);
  detail.hidden = !selected;
  topics.replaceChildren();
  detail.replaceChildren();
  if (!selected) {
    for (const topic of data.themes) {
      const turn = button(
        null,
        () => {
          state.topic = state.topic === topic.id ? null : topic.id;
          state.selected = state.topic;
          render(true);
        },
        'topic-row',
      );
      turn.setAttribute('aria-pressed', state.topic === topic.id);
      const dot = element('i', null, 'topic-dot');
      dot.style.setProperty('--topic', topic.color);
      turn.append(
        dot,
        element('strong', topic.label),
        element('small', String(topic.refs.length)),
      );
      turn.setAttribute(
        'aria-label',
        topic.label + '，' + topic.refs.length + copy(" conversations", ' 段对话'),
      );
      topics.append(turn);
    }
    if (!data.themes.length)
      topics.append(element('p', copy("No topics in this period yet.", '这段时间的主题尚未形成。'), 'index-empty'));
    return;
  }
  detail.append(
    button(copy("All topics", '所有主题'), () => {
      if (!state.topic) selectNode(null);
      else {
        state.selected = null;
        state.topic = null;
        render(true);
      }
    }),
  );
  detail.append(
    element('h3', selected.label),
    element(
      'p',
      selected.type === 'loop'
        ? selected.resolved
          ? copy("Completed", '已完成')
          : copy("To follow up", '待跟进')
        : (typeLabels[selected.type] ?? selected.type),
      'node-type',
    ),
  );
  if (selected.type === 'topic' && !state.topic)
    detail.append(
      button(copy("Focus on this topic", '聚焦此主题'), () => {
        state.topic = selected.id;
        render(true);
      }),
    );
  if (state.dataset === 'personal') {
    detail.append(
      button(copy("Rename", '重命名'), (event) => {
        const form = element('form', null, 'edit-form');
        const input = element('input');
        input.value = selected.label;
        input.required = true;
        input.maxLength = 140;
        input.setAttribute('aria-label', copy("Node name", '节点名称'));
        const submit = element('button', copy("Save", '保存'), 'button primary');
        form.append(input, submit);
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          if (input.value.trim())
            editNode(selected, { label: input.value.trim() });
        });
        event.currentTarget.replaceWith(form);
        input.select();
      }),
    );
    if (selected.type === 'loop')
      detail.append(
        button(selected.resolved ? copy("Reopen", '重新打开') : copy("Mark complete", '标为完成'), () =>
          editNode(selected, { resolved: !selected.resolved }),
        ),
      );
  }
  growth?.nodeTools(selected, detail);
  const linked = (selected.thread ?? [])
    .slice(0, 5)
    .map((id) => data.byId.get(id))
    .filter(Boolean);
  if (linked.length) {
    const threads = element('div', null, 'related-questions');
    threads.append(element('h4', copy("Follow-up questions", '后来的追问')));
    for (const node of linked)
      threads.append(
        button(node.label, () => selectNode(node.id), 'text-button'),
      );
    detail.append(threads);
  }
  const list = element('div', null, 'source-list');
  const refs = selected.refs
    .map((id) => data.sessionsById.get(id))
    .filter(Boolean)
    .reverse();
  list.append(element('h4', copy("Source conversations", '溯源对话')));
  for (const session of refs) {
    const row = button(null, () => source(session), 'source-row');
    row.append(
      element('strong', session.title),
      element(
        'small',
        dateText(session.date, shortDate) +
          (session.turns?.length ? '' : copy(" · Index only", ' · 仅索引')),
      ),
      icon('book'),
    );
    row.setAttribute('aria-label', copy("Open conversation: ", '查看对话：') + session.title);
    list.append(row);
  }
  detail.append(list);
}

function renderTimeline(data, filter) {
  const timeline = $('#timeline');
  timeline.replaceChildren();
  const refs = new Set(filter.matches.flatMap((node) => node.refs));
  for (const session of [...data.sessions].reverse()) {
    if (
      state.search ? !searchable(session, state.search) : !refs.has(session.id)
    )
      continue;
    const item = button(
      null,
      () => {
        selectNode('memory-' + session.id);
        source(session);
      },
      'timeline-row',
    );
    item.append(
      element('time', dateText(session.date)),
      element('strong', session.title),
      icon('book'),
    );
    timeline.append(item);
  }
}

function updateNav() {
  if (location.hash === '#demo-film') {
    location.replace('walkthrough.html');
    return;
  }
  const section = ['#review', '#study'].includes(location.hash)
    ? location.hash
    : '#atlas';
  for (const link of $$('a.nav-link')) {
    const current = link.hash === section;
    link.classList.toggle('active', current);
    if (current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

function rangeText({ start, end }) {
  if (!start || !end) return copy("Undated", '暂无日期');
  return dateFormatter.formatRange(start, end);
}

function render(reset) {
  const archive = active() ?? demo;
  const data = getGraph(archive, state.period);
  lastGraph = data;
  if (!data.byId.has(state.selected)) state.selected = null;
  if (!data.byId.has(state.topic)) state.topic = null;
  const filter = filteredGraph(data);
  const isMap = state.view === 'map';
  $('#plot').classList.toggle('winter-plot', isMap);
  $('#sample-label').hidden = Boolean(state.archive);
  $('#toggle-dataset').hidden = !state.archive;
  $('#toggle-dataset').value = state.dataset;
  $('#atlas-date').textContent = rangeText(data);
  $('#graph').toggleAttribute('hidden', !isMap);
  $('#timeline').hidden = isMap;
  $('#plot-actions').hidden = !isMap;
  $('#legend').hidden = !isMap;
  $('#legend').classList.toggle('overview-legend', !state.search.trim() && !state.topic && filter.shown.every(node => node.type === 'topic'));
  $$('[data-view]').forEach((item) =>
    item.setAttribute('aria-pressed', item.dataset.view === state.view),
  );
  $('#search').value = state.search;
  $('#search').placeholder = isMap ? copy("Find a question", '寻找一个曾经想过的问题') : copy("Search titles or messages", '搜索标题或对话原文');
  $('#graph-empty').hidden = Boolean(filter.matches.length);
  $('#graph-empty').textContent = data.sessions.length
    ? isMap
      ? copy("No nodes match. Try another keyword.", '没有找到相关的思考痕迹，试试其他关键词。')
      : copy("No conversations match. Try another phrase.", '没有找到相关对话，试着换一种表达。')
    : copy("No conversations in this period.", '这段时间暂未留下对话记录。');
  if (isMap)
    graph.render(
      filter.shown,
      filter.edges,
      data.themes,
      state.selected,
      reset,
    );
  else {
    renderTimeline(data, filter);
    $('#graph-empty').hidden = $('#timeline').childElementCount > 0;
  }
  renderIndex(data);
  renderReview();
}

function reviewCard(title, items, formatter) {
  const card = element('section', null, 'review-card');
  card.append(element('h3', title));
  const list = element('ul');
  for (const node of items) {
    const row = element('li');
    row.append(
      button(
        formatter(node),
        () => {
          state.period = state.review;
          state.search = '';
          state.topic = null;
          state.selected = node.id;
          state.view = 'map';
          render(true);
          location.hash = 'atlas';
          if (matchMedia('(max-width: 740px)').matches)
            $('#atlas-index').scrollIntoView({ block: 'nearest' });
        },
        'review-link',
      ),
    );
    list.append(row);
  }
  card.append(list);
  return card;
}

function renderReview() {
  const archive = active() ?? demo;
  const data = getGraph(archive, state.review);
  const full = getGraph(archive, 'all');
  const frequent = [...data.themes]
    .sort((a, b) => b.refs.length - a.refs.length)
    .slice(0, 5);
  const seen = new Set();
  const repeats = data.nodes
    .filter((node) => {
      if (node.type !== 'question' || node.threadCount < 2) return false;
      const id = [node.id, ...node.thread].sort()[0];
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .sort((a, b) => b.threadCount - a.threadCount)
    .slice(0, 4);
  const open = data.nodes
    .filter(
      (node) =>
        node.type === 'loop' &&
        !node.resolved &&
        !full.byId.get(node.id)?.resolved,
    )
    .slice(-5)
    .reverse();
  const summary = element('div', null, 'review-summary');
  summary.append(
    element('strong', copy("You saved ", '这段时间，你留下了 ') + data.sessions.length + copy(" conversations in this period.", ' 段对话。')),
    element('span', rangeText(data)),
  );
  const grid = element('div', null, 'review-grid');
  for (const [title, items, format] of [
    [copy("Recurring topics", '最常谈起的事'), frequent, (node) => node.label + ' · ' + node.refs.length],
    [copy("Questions you returned to", '一再追问的问题'), repeats, (node) => node.label],
    [copy("Unfinished thoughts", '尚未想完的事'), open, (node) => node.label],
  ]) {
    if (items.length) grid.append(reviewCard(title, items, format));
  }
  $('#review-content').replaceChildren(summary);
  if (/^\d{4}$/.test(state.review) && data.sessions.length) {
    $('#review-content').prepend(element(
      'blockquote',
      copy("The model has answered millions of people. Only you asked these questions in this order.", '同样的模型回答过无数人的问题，但只有你留下了这样的提问顺序。'),
      'annual-note',
    ));
  }
  if (data.ai) {
    const review = element('article', null, 'model-review');
    review.append(element('h3', copy("AI recap · What was on your mind?", 'AI 回顾 · 这段时间，你在思考什么？')));
    for (const part of data.ai.review) {
      review.append(element('p', part.text));
      const links = element('div', null, 'model-sources');
      for (const id of part.refs) {
        const session = data.sessionsById.get(id);
        if (!session) continue;
        const citation = element('div', null, 'model-source');
        const link = button(copy("Read source conversation", '回到这段对话'), () => source(session), 'text-button');
        link.setAttribute('aria-label', copy("Read source conversation: ", '回到这段对话：') + session.title);
        citation.append(element('span', session.title), link);
        links.append(citation);
      }
      review.append(links);
    }
    $('#review-content').append(review);
  }
  if (grid.childElementCount) $('#review-content').append(grid);
  growth?.render();
}

function openDialog(id) {
  if (id === 'privacy-dialog') {
    $('#clear-confirm').hidden = true;
    $('#privacy-message').textContent = '';
    const archive = state.archive;
    $('#privacy-summary').textContent = archive
      ? archive.sessions.length +
        copy(" imported conversations, including ", ' 段已导入对话，其中 ') +
        archive.sessions.filter((row) => row.turns).length +
        copy(" with original messages.", ' 段保留原文。')
      : copy("No conversations imported on this device yet.", '当前设备还没有已导入的对话。');
    $('#clear-data').disabled = !archive;
  }
  $('#' + id).showModal();
}

function setDataset(which) {
  state.dataset = which;
  if (which === 'personal') {
    const archive = active() ?? { sessions: [] };
    state.period = archive.sessions.some(row => !row.date) ? 'all' : monthsFor(archive)[0] ?? 'all';
  } else state.period = '30';
  state.review = state.period;
  state.topic = null;
  state.selected = null;
  state.search = '';
  state.view = 'map';
  render(true);
}

function setFiles(next) {
  files = [...next];
  $('#file-title').textContent = files.length
    ? files.length === 1
      ? files[0].name
      : copy("Selected ", '已选择 ') + files.length + copy(" files", ' 个文件')
    : copy("Drop your conversations here", '将过去的对话带到这里');
}

function runImport(inputs, existing, retain, options) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.js?lang=' + language, import.meta.url), {
      type: 'module',
    });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error(copy("Analysis stopped. Try importing large exports in smaller batches.", '分析进程退出。可以分批导入较大的导出文件。')));
    };
    worker.postMessage({ inputs, existing, retain, ...options });
  });
}

function importInputs() {
  const input = $('#paste-input').value.trim();
  return (
    mode === 'file'
      ? files
      : input
        ? [
            { text: input, date: $('#paste-date').value },
          ]
        : []
  );
}

async function expandImports(inputs) {
  const expanded = [];
  for (const file of inputs) {
    if (/\.zip$/i.test(file.name ?? '')) expanded.push(...await readZip(file));
    else {
      if (file.size > 80 * 1024 * 1024) throw new Error(copy("This file exceeds 80 MB. Import it in smaller batches.", '文件超过 80 MB，请分批导入。'));
      expanded.push(file);
    }
  }
  return expanded;
}

const importPicker = mountImportPicker();
const importDialog = $('#import-dialog');
const promptGuide = $('#import-prompt-guide');
const promptText = $('#import-prompt');
const copyPrompt = $('#copy-import-prompt');
const promptStatus = $('#import-prompt-status');
promptGuide.addEventListener('toggle', async () => {
  if (!promptGuide.open || promptText.value) return;
  try {
    const response = await fetch(new URL(copy('./import-prompt.en.txt', './import-prompt.txt'), import.meta.url));
    if (!response.ok) throw new Error();
    promptText.value = await response.text();
    copyPrompt.disabled = false;
    promptStatus.textContent = '';
  } catch {
    promptStatus.textContent = copy("The prompt could not load. Open the full prompt below.", '暂时无法读取提示词，可打开下方的提示词原文。');
  }
});
copyPrompt.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(promptText.value);
    promptStatus.textContent = copy("Prompt copied.", '提示词已复制。');
  } catch {
    promptText.focus();
    promptText.select();
    promptStatus.textContent = copy("Prompt selected. Copy it to your clipboard.", '已选中提示词，可以手动复制。');
  }
});

function resetImportSelection() {
  importSelection = undefined;
  importPicker.forget();
  $('#import-message').textContent = '';
}

async function importData(event) {
  event.preventDefault();
  if (importBusy) return;
  const form = event.currentTarget;
  const message = $('#import-message');
  const submit = $('#import-submit');
  const selecting = !importSelection;
  const inputs = selecting ? importInputs() : importSelection;
  const selection = selecting ? [] : importPicker.selectedIds();
  if (!inputs.length) {
    message.textContent =
      mode === 'file' ? copy("Choose files to import.", '请选择要导入的文件。') : copy("Paste a conversation first.", '请粘贴对话文本。');
    return;
  }
  if (!selecting && !selection.length) return;
  const retain = $('#retain-text').checked;
  const ticket = importTicket;
  importBusy = true;
  submit.disabled = true;
  $('#import-back').disabled = true;
  submit.textContent = selecting ? copy("Reading conversations…", '正在读取对话……') : copy("Building your archive…", '正在建立档案……');
  message.textContent = '';
  try {
    if (selecting) {
      const expanded = await expandImports(inputs);
      const { candidates, failures } = await runImport(expanded, [], false, { preview: true });
      if (ticket !== importTicket) return;
      importSelection = expanded;
      importPicker.show(candidates);
      if (failures.length) message.textContent = failures.join('\n\n');
      return;
    }
    const previous = await readArchive();
    const { groups, metrics, sessions, imported, failures, replaced } =
      await runImport(
        inputs,
        previous?.sessions ?? [],
        retain,
        { selectedIds: selection },
      );
    const edits = { ...previous?.edits };
    for (const [oldId, newId] of Object.entries(replaced)) {
      if (edits['memory-' + oldId]) {
        edits['memory-' + newId] = edits['memory-' + oldId];
        delete edits['memory-' + oldId];
      }
    }
    state.archive = await writeArchive(
      {
        ...previous,
        groups,
        metrics,
        sessions,
        edits,
        clips: remapClips(previous?.clips, replaced),
      },
      previous?.revision ?? null,
    );
    setDataset('personal');
    location.hash = 'atlas';
    const importedMessage = copy("Saved ", '已将 ') + imported + copy(" conversations to your archive.", ' 段对话存入档案。');
    if (failures.length) {
      if (ticket === importTicket) {
        resetImportSelection();
        message.textContent = importedMessage + '\n\n' + failures.join('\n\n');
      }
    } else if (ticket === importTicket) {
      importDialog.close();
      form.reset();
      setFiles([]);
    }
    toast(importedMessage);
  } catch (error) {
    if (ticket === importTicket) message.textContent = error.message;
  } finally {
    importBusy = false;
    $('#import-back').disabled = false;
    submit.disabled = Boolean(importSelection && !importPicker.selectedIds().length);
    submit.textContent = importSelection ? copy("Import selected chats", '导入所选对话') : copy("Choose conversations to save", '选择想要保存的对话');
  }
}

$('#import-form').addEventListener('submit', importData);
$('#import-back').addEventListener('click', resetImportSelection);
importDialog.addEventListener('close', () => {
  importTicket++;
  resetImportSelection();
  $('#file-input').value = '';
  setFiles([]);
});
$$('[data-dialog]').forEach((item) =>
  item.addEventListener('click', () => openDialog(item.dataset.dialog)),
);
$$('.close-dialog').forEach((item) =>
  item.addEventListener('click', () => item.closest('dialog').close()),
);
$$('dialog').forEach((dialog) =>
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  }),
);
$$('[data-import-mode]').forEach((item) =>
  item.addEventListener('click', () => {
    mode = item.dataset.importMode;
    $$('[data-import-mode]').forEach((tab) =>
      tab.setAttribute('aria-pressed', tab === item),
    );
    $('#drop-zone').hidden = mode !== 'file';
    $('#paste-zone').hidden = mode !== 'paste';
    $('#paste-date-zone').hidden = mode !== 'paste';
    $('#import-message').textContent = '';
  }),
);
$('#file-input').addEventListener('change', (event) =>
  setFiles(event.currentTarget.files),
);
$('#drop-zone').addEventListener('dragover', (event) => {
  event.preventDefault();
  event.currentTarget.classList.add('dragging');
});
$('#drop-zone').addEventListener('dragleave', (event) =>
  event.currentTarget.classList.remove('dragging'),
);
$('#drop-zone').addEventListener('drop', (event) => {
  event.preventDefault();
  event.currentTarget.classList.remove('dragging');
  setFiles(event.dataTransfer.files);
});
$('#toggle-dataset').addEventListener('change', (event) => {
  setDataset(event.target.value);
});
$('#clear-data').addEventListener('click', () => {
  $('#clear-confirm').hidden = false;
  $('#confirm-clear').focus();
});
$('#cancel-clear').addEventListener('click', () => {
  $('#clear-confirm').hidden = true;
  $('#clear-data').focus();
});
$('#confirm-clear').addEventListener('click', async (event) => {
  const target = event.currentTarget;
  target.disabled = true;
  try {
    await writeArchive(null, state.archive.revision);
    state.archive = null;
    localStorage.setItem('atlas-sync-enabled', 'false');
    localStorage.removeItem('atlas-sync-time');
    $('#sync-enabled').checked = false;
    setDataset('sample');
    $('#privacy-dialog').close();
    toast(copy("Local archive cleared", '已清除所有本地导入数据'));
  } catch (error) {
    $('#privacy-message').textContent = error.message;
  } finally {
    target.disabled = false;
  }
});
$$('[data-view]').forEach((item) =>
  item.addEventListener('click', () => {
    state.view = item.dataset.view;
      render(false);
  }),
);
$$('[data-zoom]').forEach((item) =>
  item.addEventListener('click', () => graph.moveZoom(item.dataset.zoom)),
);
$('#search').addEventListener('input', (event) => {
  state.search = event.target.value;
  state.selected = null;
  render(false);
});
addEventListener('hashchange', updateNav);
addEventListener('focus', async () => {
  try {
    const latest = await readArchive();
    if ((latest?.revision ?? null) !== (state.archive?.revision ?? null)) {
      state.archive = latest;
      if (latest) setDataset('personal');
      else setDataset('sample');
    }
  } catch {}
});
updateNav();
const archiveActions = {
  active,
  personal: () => state.archive,
  isPersonal: () => state.dataset === 'personal',
  period: () => state.period,
  reviewPeriod: () => state.review,
  busy: () => importBusy,
  setPeriod: (p) => {
    state.period = p;
    state.selected = null;
    render(true);
  },
  setReviewPeriod: (p) => {
    state.review = p;
    renderReview();
  },
  source,
  toast,
  save: async (archive) => {
    state.archive = await writeArchive(
      archive,
      state.archive?.revision ?? null,
    );
    render(false);
  },
  replace: async (archive) => {
    const prior = await readArchive();
    state.archive = await writeArchive(archive, prior?.revision ?? null);
    setDataset('personal');
  },
  importLive: async (conversation) => {
    if (importBusy) throw new Error(copy("Import in progress. Try again shortly.", '正在导入，请稍后再试'));
    importBusy = true;
    try {
      const prior = await readArchive();
      if (prior?.trash?.some((s) => s.id === 'chat-' + conversation.id)) return;
      const result = await runImport(
        [
          {
            name: 'live.json',
            text: JSON.stringify({ ...conversation, source: 'live' }),
          },
        ],
        prior?.sessions ?? [],
        true,
      );
      if (result.failures.length) throw new Error(result.failures.join('；'));
      state.archive = await writeArchive(
        {
          ...prior,
          sessions: result.sessions,
          groups: result.groups,
          metrics: result.metrics,
          clips: remapClips(prior?.clips, result.replaced),
        },
        prior?.revision ?? null,
      );
      setDataset('personal');
      toast(copy("Conversations synced. Atlas and recap updated.", '对话已同步，图谱和回顾已更新'));
    } finally {
      importBusy = false;
    }
  },
};
growth = mountGrowth(archiveActions);
reading = mountReading(archiveActions);
mountModelAnalysis({
  scope: () => state.period,
  select: (scope) => ({
    dataset: state.dataset,
    scope,
    sessions: periodRange(active() ?? demo, scope).sessions,
  }),
  save: async (dataset, result) => {
    const archive = dataset === 'personal' ? state.archive : demo;
    if (!archive || analysisSignature(periodRange(archive, result.scope).sessions) !== result.signature)
      throw new Error(copy("The archive changed. Run the analysis again with the updated range.", '档案已更新，请按新的范围重新分析。'));
    const next = archiveWithAnalysis(archive, result);
    if (dataset === 'personal') state.archive = await writeArchive(next, archive.revision);
    else demo = next;
    if (state.dataset === dataset) {
      state.period = state.review = result.scope;
      state.topic = state.selected = null;
      state.search = '';
      state.view = 'map';
      render(true);
      location.hash = 'atlas';
    }
  },
  toast,
});
render(true);
try {
  state.archive = await readArchive();
  if (state.archive) setDataset('personal');
} catch (error) {
  toast(copy("Local storage could not be opened.", '无法打开本地存储。') + error.message);
}
