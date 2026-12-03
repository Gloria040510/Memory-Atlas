import { copy, language } from './language.js';
const pageSize = 60;
const $ = (selector) => document.querySelector(selector);
const normalize = (text) => text.normalize('NFKC').trim().toLocaleLowerCase();
const formatDate = new Intl.DateTimeFormat(language, { dateStyle: 'medium' });

export function mountImportPicker() {
  const rows = $('#import-rows');
  const search = $('#import-search');
  const all = $('#import-select-all');
  const submit = $('#import-submit');
  let candidates;
  let matches = [];
  let selected = new Set();
  let page = 0;

  function selectionStatus() {
    const count = matches.filter((item) => selected.has(item.id)).length;
    all.checked = Boolean(count && count === matches.length);
    all.indeterminate = Boolean(count && count !== matches.length);
    all.disabled = !matches.length;
    $('#import-selection').value = copy(`${selected.size} of ${candidates.length} selected`, `已选 ${selected.size} / ${candidates.length} 段`);
    submit.disabled = !selected.size;
  }

  function render() {
    const query = normalize(search.value);
    matches = candidates.filter((item) => !query || item.searchKey.includes(query));
    const pageCount = Math.ceil(matches.length / pageSize);
    page = Math.min(page, Math.max(0, pageCount - 1));
    selectionStatus();
    $('#import-select-label').textContent = query ? copy("Select all results", '全选搜索结果') : copy("Select all", '全选');
    $('#import-pages').hidden = pageCount < 2;
    $('#import-page').textContent = `${page + 1} / ${pageCount}`;
    $('#import-prev').disabled = page === 0;
    $('#import-next').disabled = page >= pageCount - 1;
    rows.replaceChildren();
    for (const item of matches.slice(page * pageSize, (page + 1) * pageSize)) {
      const row = document.createElement('label');
      row.className = 'import-choice';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = selected.has(item.id);
      input.addEventListener('change', () => {
        if (input.checked) selected.add(item.id);
        else selected.delete(item.id);
        selectionStatus();
      });
      const title = document.createElement('span');
      title.textContent = item.title;
      const date = document.createElement('small');
      date.textContent = item.date ? formatDate.format(new Date(item.date)) : copy("Date unknown", '日期未知');
      row.append(input, title, date);
      rows.append(row);
    }
    if (!matches.length) rows.textContent = copy("No matching conversations.", '没有找到符合条件的对话。');
  }

  search.addEventListener('input', () => { page = 0; render(); });
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
  });
  $('#import-prev').addEventListener('click', () => { page--; render(); });
  $('#import-next').addEventListener('click', () => { page++; render(); });
  all.addEventListener('change', () => {
    for (const item of matches) {
      if (all.checked) selected.add(item.id);
      else selected.delete(item.id);
    }
    render();
  });

  return {
    show(items) {
      candidates = items.map((item) => ({ ...item, searchKey: normalize(item.title) }));
      selected = new Set(items.map((item) => item.id));
      search.value = '';
      page = 0;
      $('#import-inputs').hidden = true;
      $('#import-picker').hidden = false;
      $('#import-back').hidden = false;
      submit.textContent = copy("Import selected chats", '导入所选对话');
      render();
      search.focus();
    },
    selectedIds: () => [...selected],
    forget() {
      candidates = undefined;
      matches = [];
      selected.clear();
      $('#import-inputs').hidden = false;
      $('#import-picker').hidden = true;
      $('#import-back').hidden = true;
      submit.textContent = copy("Choose conversations to save", '选择想要保存的对话');
      submit.disabled = false;
      rows.replaceChildren();
    },
  };
}
