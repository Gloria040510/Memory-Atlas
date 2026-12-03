import { copy, language } from './language.js';
import {
  backup,
  validateBackup,
  searchable,
  extractTakeaways,
  editSession,
  trashSession,
  restoreSession,
  scheduleReview,
  monthsFor,
} from './growth-core.js';
const $ = (s) => document.querySelector(s);
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const btn = (text, action, cls = 'button quiet') => {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = action;
  return b;
};
function download(content, name, type = 'application/json') {
  const u = URL.createObjectURL(new Blob([content], { type })),
    a = el('a');
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
export function mountGrowth(api) {
  let search = '',
    page = 0,
    showTrash = false,
    busy = false;
  const safe =
    (fn) =>
    async (...args) => {
      try {
        await fn(...args);
      } catch (e) {
        api.toast(e.message);
      }
    };
  const mutate = (fn) =>
    safe(async () => {
      const a = api.personal();
      if (!a) throw new Error(copy("Import a conversation first.", '请先导入自己的对话。'));
      await api.save(fn(a));
    });
  function render() {
    const a = api.active(),
      personal = api.personal();
    if (!a) return;
    for (const [id, value] of [
      ['atlas-month', api.period()],
      ['review-month', api.reviewPeriod()],
    ]) {
      const select = $('#' + id);
      select.replaceChildren(
        new Option(copy("Last 7 days", '最近 7 天'), '7'),
        new Option(copy("Last 30 days", '最近 30 天'), '30'),
      );
      select.append(new Option(copy("All time", '所有时间'), 'all'));
      const months = monthsFor(a);
      for (const year of new Set(months.map((month) => month.slice(0, 4))))
        select.append(new Option(copy(year, year + ' 年'), year));
      for (const month of months)
        select.append(new Option(new Intl.DateTimeFormat(language, { year: 'numeric', month: 'long' }).format(new Date(month + '-15T12:00:00')), month));
      select.value = value;
    }
    renderStudy();
    if ($('#archive-dialog').open) renderArchive();
    $('#sync-status').textContent = localStorage.getItem('atlas-sync-time')
      ? copy("Last received: ", '上次接收：') +
        new Date(localStorage.getItem('atlas-sync-time')).toLocaleString(
          language,
        )
      : '';
    const notes = $('#reflection-text');
    notes.value = api.isPersonal()
      ? (personal?.reflections?.[api.reviewPeriod()] ?? '')
      : '';
    $('#reflection').hidden = !api.isPersonal();
  }
  function renderArchive() {
    const a = api.personal();
    $('#archive-list').replaceChildren();
    const rows = [...(showTrash ? (a?.trash ?? []) : (a?.sessions ?? []))]
      .reverse()
      .filter((s) => searchable(s, search));
    page = Math.min(page, Math.max(0, Math.ceil(rows.length / 12) - 1));
    $('#archive-count').textContent =
      copy(`${rows.length} ${showTrash ? "deleted" : "archived"} · Page ${page + 1} of ${Math.max(1, Math.ceil(rows.length / 12))}`, `${rows.length} 段${showTrash ? '已移除对话' : '对话'} · 第 ${page + 1} / ${Math.max(1, Math.ceil(rows.length / 12))} 页`);
    $('#archive-prev').disabled = page === 0;
    $('#archive-next').disabled = (page + 1) * 12 >= rows.length;
    $('#archive-trash').textContent = showTrash
      ? copy("Back to archive", '返回档案')
      : copy("Trash (", '回收站 (') + (a?.trash?.length ?? 0) + ')';
    for (const s of rows.slice(page * 12, page * 12 + 12)) {
      const row = el('article', null, 'archive-row'),
        info = el('div');
      info.append(
        el('strong', s.title),
        el(
          'small',
          s.date ? new Date(s.date).toLocaleDateString(language) : copy("Date unknown", '日期未知'),
        ),
      );
      const actions = el('div', null, 'row-actions');
      if (showTrash)
        actions.append(
          btn(
            copy("Restore conversation", '恢复对话'),
            mutate((a) => restoreSession(a, s.id)),
          ),
        );
      else
        actions.append(
          btn(copy("Open conversation", '打开对话'), () => api.source(s)),
          btn(
            copy("Move to trash", '移至回收站'),
            mutate((a) => trashSession(a, s.id)),
          ),
        );
      row.append(info, actions);
      $('#archive-list').append(row);
    }
    if (!rows.length)
      $('#archive-list').append(
        el('p', search ? copy("No matching conversations.", '没有找到匹配的对话。') : copy("Your archive is waiting for its first conversation.", '档案仍是空白，等你带来第一段对话。'), 'empty-copy'),
      );
  }
  function renderStudy() {
    const a = api.personal(),
      list = $('#study-list');
    list.replaceChildren();
    const cards = Object.entries(a?.cards ?? {})
      .filter(([, c]) =>
        c.refs.some((id) => a.sessions.some((s) => s.id === id)),
      )
      .sort(([, a], [, b]) => a.due.localeCompare(b.due));
    $('#study-count').textContent = cards.length + copy(" study cards", ' 张温习卡');
    for (const [id, c] of cards.slice(0, 12)) {
      const due = new Date(c.due) <= new Date(),
        item = el('article', null, 'study-card'),
        actions = el('div', null, 'row-actions');
      item.append(
        el(
          'small',
          due
            ? copy("Review today", '今日温习')
            : copy("Next review: ", '下次温习：') + new Date(c.due).toLocaleDateString(language),
        ),
        el('h3', c.label),
      );
      const details = el('details'),
        summary = el('summary', copy("Try explaining it in your own words before you reveal the original.", '试着先用自己的话讲一遍，再展开原文。'));
      details.append(summary);
      const source = a.sessions.find((s) => c.refs.includes(s.id));
      if (source) {
        const quotes = extractTakeaways(source);
        details.append(
          el(
            'p',
            quotes.join('\n') || copy("No excerpt was saved. Open the source index.", '这段对话没有可展示的摘录，请打开来源索引。'),
          ),
          btn(copy("Read the original conversation", '回到最初的对话'), () => api.source(source)),
        );
      }
      item.append(details);
      for (const [rating, label] of [
        ['again', copy("Read again", '还需要重读')],
        ['hard', copy("Mostly remember", '记得大概')],
        ['good', copy("Can explain it", '能独立讲清')],
      ])
        actions.append(
          btn(
            label,
            mutate((a) => ({
              ...a,
              cards: { ...a.cards, [id]: scheduleReview(c, rating) },
            })),
          ),
        );
      actions.append(
        btn(
          copy("Remove from study", '移出温习'),
          mutate((a) => {
            const cards = { ...a.cards };
            delete cards[id];
            return { ...a, cards };
          }),
          'text-button muted',
        ),
      );
      item.append(actions);
      list.append(item);
    }
    if (!cards.length) {
      const empty = el('div', null, 'empty-copy');
      if (api.personal()) {
        empty.append(
          el('p', copy("Can you still explain an idea a week after it first made sense?", '当时读懂的东西，隔了一段时间，还能用自己的话讲出来吗？')),
          el('p', copy("Open a concept in the atlas and add it to your study cards.", '打开星图中的知识点，将想要真正掌握的内容加入温习。')),
        );
      } else {
        empty.append(el('p', copy("Import your conversations to revisit something worth learning again.", '从你的对话开始，找回那些值得再学一次的知识。')));
      }
      list.append(empty);
    }
  }
  function sourceTools(s) {
    if (!api.personal()?.sessions.some((row) => row.id === s.id)) return;
    const form = el('form', null, 'source-edit');
    const title = el('input');
    title.value = s.title;
    title.required = true;
    title.maxLength = 140;
    title.setAttribute('aria-label', copy("Conversation title", '对话标题'));
    const date = el('input');
    date.type = 'date';
    date.setAttribute('aria-label', copy("Conversation date", '对话日期'));
    date.value = s.date
      ? new Date(
          new Date(s.date).getTime() -
            new Date(s.date).getTimezoneOffset() * 60000,
        )
          .toISOString()
          .slice(0, 10)
      : '';
    const save = el('button', copy("Save changes", '保存修改'), 'button quiet');
    save.type = 'submit';
    form.append(title, date, save);
    form.onsubmit = safe(async (e) => {
      e.preventDefault();
      await api.save(
        editSession(api.personal(), s.id, {
          title: title.value,
          date: date.value
            ? new Date(date.value + 'T12:00:00').toISOString()
            : null,
        }),
      );
      $('#source-title').textContent = title.value;
      $('#source-date').textContent = date.value || copy("Date unknown", '日期未知');
      api.toast(copy("Conversation updated", '已更新对话'));
    });
    const notes = el('textarea');
    notes.rows = 3;
    notes.maxLength = 10000;
    notes.placeholder = copy("What do you notice now that you missed the first time?", '如果今天重新读到这段话，我会有怎样的理解？');
    notes.setAttribute('aria-label', copy("Reading notes", '此刻的理解'));
    notes.value = api.personal()?.notes?.[s.id] ?? '';
    const saveNote = btn(
      copy("Save note", '保存笔记'),
      safe(async () => {
        const a = api.personal();
        await api.save({ ...a, notes: { ...a.notes, [s.id]: notes.value } });
        api.toast(copy("Note saved", '笔记已保存'));
      }),
    );
    const edit = el('details');
    edit.append(el('summary', copy("Edit conversation details", '编辑对话信息')), form);
    const block = el('section', null, 'source-tools');
    block.append(el('h3', copy("Reading notes", '此刻的理解')), notes, saveNote, edit);
    $('#source-turns').append(block);
  }
  function nodeTools(node, container) {
    if (!api.isPersonal() || node.type === 'topic') return;
    const exists = api.personal()?.cards?.[node.id];
    container.append(
      btn(
        exists ? copy("Added to study", '已加入温习') : copy("Add to study", '加入温习'),
        mutate((a) => ({
          ...a,
          cards: {
            ...a.cards,
            [node.id]: {
              ...exists,
              label: node.label,
              refs: node.refs,
              due: exists?.due ?? new Date().toISOString(),
              reps: exists?.reps ?? 0,
              interval: exists?.interval ?? 0,
            },
          },
        })),
      ),
    );
  }
  $('#archive-open').onclick = () => {
    $('#archive-dialog').showModal();
    renderArchive();
  };
  $('#archive-search').oninput = (e) => {
    search = e.target.value;
    page = 0;
    renderArchive();
  };
  $('#archive-prev').onclick = () => {
    page--;
    renderArchive();
  };
  $('#archive-next').onclick = () => {
    page++;
    renderArchive();
  };
  $('#archive-trash').onclick = () => {
    showTrash = !showTrash;
    page = 0;
    renderArchive();
  };
  $('#backup-export').onclick = safe(() => {
    if (!api.personal()) throw new Error(copy("Import a conversation before creating a backup.", '还没有可以备份的个人档案。'));
    download(
      backup(api.personal()),
      'memory-atlas-backup-' + new Date().toISOString().slice(0, 10) + '.json',
    );
    api.toast(copy("Backup downloaded.", '备份已下载，请妥善保存。'));
  });
  let pendingRestore = null;
  $('#backup-file').onchange = safe(async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 80 * 1024 * 1024) throw new Error(copy("This backup exceeds 80 MB.", '备份超过 80 MB。'));
    pendingRestore = validateBackup(await f.text());
    $('#restore-message').textContent =
      copy("This backup contains ", '备份含 ') +
      pendingRestore.sessions.length +
      copy(" conversations. Restoring it replaces the current archive. Download a backup first.", ' 段对话。恢复会替换当前档案，请先下载当前备份。');
    $('#restore-actions').hidden = false;
    e.target.value = '';
  });
  $('#restore-cancel').onclick = () => {
    pendingRestore = null;
    $('#restore-actions').hidden = true;
  };
  $('#restore-confirm').onclick = safe(async () => {
    if (!pendingRestore) return;
    await api.replace(pendingRestore);
    pendingRestore = null;
    $('#restore-actions').hidden = true;
    api.toast(copy("Backup restored.", '备份已恢复。'));
    renderArchive();
  });
  $('#atlas-month').onchange = (e) => {
    if (e.target.value) api.setPeriod(e.target.value);
  };
  $('#review-month').onchange = (e) => {
    if (e.target.value) api.setReviewPeriod(e.target.value);
  };
  $('#save-reflection').onclick = safe(async () => {
    const a = api.personal();
    if (!a || !api.isPersonal()) return;
    await api.save({
      ...a,
      reflections: {
        ...a.reflections,
        [api.reviewPeriod()]: $('#reflection-text').value,
      },
    });
    api.toast(copy("Reflection saved", '回顾已保存'));
  });
  $('#export-review').onclick = () => {
    const copy = [
      copy("# Memory Atlas · Looking back", '# 回声档案 · 回望来时的思路'),
      '',
      $('#review-content').innerText,
    ];
    const reflection = api.isPersonal()
      ? api.personal()?.reflections?.[api.reviewPeriod()]
      : null;
    if (reflection) copy.push('', copy("## A note to myself", '## 写给此刻的自己'), reflection);
    download(
      copy.join('\n'),
      'memory-atlas-review-' + api.reviewPeriod() + '.md',
      'text/markdown;charset=utf-8',
    );
  };
  $('#export-graph').onclick = safe(async () => {
    const graph = $('#graph');
    const svg = graph.cloneNode(true);
    const volume = svg.querySelector('foreignObject.tree-volume');
    if (volume) {
      const image = document.createElementNS(svg.namespaceURI, 'image');
      for (const { name, value } of volume.attributes) image.setAttribute(name, value);
      image.setAttribute('href', graph.querySelector('.tree-volume canvas').toDataURL());
      volume.replaceWith(image);
    }
    svg.removeAttribute('hidden');
    svg.setAttribute('style', 'width:1200px;height:686px;background:#080d17');
    svg.setAttribute('viewBox', '0 0 900 514');
    svg.querySelectorAll('.winter-hall, .winter-atmosphere').forEach(layer => layer.removeAttribute('transform'));
    svg.classList.remove('tree-compact');
    svg.classList.add('motion-paused');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', '1200');
    svg.setAttribute('height', '686');
    const style = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'style',
    );
    style.textContent = [...document.styleSheets]
      .flatMap((s) => {
        try {
          return [...s.cssRules].map((r) => r.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    svg.prepend(style);
    const imageAssets = [...svg.querySelectorAll('.winter-hall-image, .winter-letter-image, .fir-fallback')];
    await Promise.all(imageAssets.map(async (asset) => {
      try {
        const response = await fetch(asset.getAttribute('href'));
        if (!response.ok) throw new Error();
        const file = await response.blob();
        const image = file.type === 'image/webp' ? file : file.slice(0, file.size, 'image/webp');
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(image);
        });
        asset.setAttribute('href', data);
      } catch {
        asset.remove();
      }
    }));
    download(
      new XMLSerializer().serializeToString(svg),
      'memory-atlas-graph.svg',
      'image/svg+xml',
    );
  });
  $('#sync-enabled').checked =
    localStorage.getItem('atlas-sync-enabled') === 'true';
  $('#sync-enabled').onchange = (e) => {
    localStorage.setItem('atlas-sync-enabled', String(e.target.checked));
    api.toast(
      e.target.checked ? copy("This browser can now receive conversations from the extension.", '已允许此浏览器接收扩展采集') : copy("Receiving conversations is paused.", '已暂停接收扩展采集'),
    );
  };
  // Extension bridge passes only validated messages from the exact same window/origin.
  window.addEventListener('message', async (e) => {
    if (
      e.source !== window ||
      e.origin !== location.origin ||
      e.data?.type !== 'ATLAS_CAPTURE'
    )
      return;
    const { requestId, conversation } = e.data;
    const answer = (ok, error) =>
      window.postMessage(
        { type: 'ATLAS_CAPTURE_RESULT', requestId, ok, error },
        location.origin,
      );
    if (localStorage.getItem('atlas-sync-enabled') !== 'true') {
      answer(false, copy("Enable receiving in the live sync settings in Memory Atlas.", '请在 Memory Atlas 的实时同步中开启接收'));
      return;
    }
    if (busy || api.busy()) {
      answer(false, copy("An import is in progress. Try again shortly.", '正在整理，请稍后重试'));
      return;
    }
    if (
      typeof requestId !== 'string' ||
      !conversation ||
      typeof conversation.id !== 'string' ||
      !Array.isArray(conversation.messages) ||
      conversation.messages.length > 5000 ||
      JSON.stringify(conversation).length > 2e6
    ) {
      answer(false, copy("Unsupported conversation format or size", '对话格式或大小不受支持'));
      return;
    }
    busy = true;
    try {
      await api.importLive(conversation);
      localStorage.setItem('atlas-sync-time', new Date().toISOString());
      render();
      answer(true);
    } catch (err) {
      answer(false, err.message);
    } finally {
      busy = false;
    }
  });
  return { render, sourceTools, nodeTools };
}
