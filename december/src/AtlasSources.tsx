import { useEffect, useState } from 'react';
import type { Language } from './words';

type Source = { type: 'clip' | 'reflection'; title: string; text: string };

const copy = {
  en: {
    title: 'From your archive', empty: 'Save a quote or write a reflection in your archive to use it here.',
    loading: 'Reading your archive…', failed: 'The archive is unavailable. You can still write a memory.',
    use: 'Add to letter', clip: 'Quote', reflection: 'Reflection',
    length: 'The first 180 characters will be added. You can edit them in the letter.',
    periods: { '7': 'Last 7 days', '30': 'Last 30 days', all: 'All time' } as Record<string, string>,
  },
  'zh-CN': {
    title: '从档案取材', empty: '在档案里留下一句摘句或一段回望，就能在这里选用。',
    loading: '正在读取档案…', failed: '暂时无法读取档案，你仍然可以直接写信。',
    use: '写进信里', clip: '摘句', reflection: '回望',
    length: '将取前 180 字，写入后可以编辑。',
    periods: { '7': '最近 7 天', '30': '最近 30 天', all: '所有时间' } as Record<string, string>,
  },
};

export function AtlasSources({ language, full, onChoose }: {
  language: Language;
  full: boolean;
  onChoose: (text: string) => void;
}) {
  const [open, setOpen] = useState(() => location.hash === '#archive');
  const [rows, setRows] = useState<Source[] | 'failed'>();
  const t = copy[language];

  useEffect(() => {
    if (!open) return;
    let current = true;
    const bridge = new URL('../letter-archive.js', document.baseURI).href;
    import(/* @vite-ignore */ bridge)
      .then((module: { letterSources: () => Promise<Source[]> }) => module.letterSources())
      .then(value => { if (current) setRows(value); })
      .catch(() => { if (current) setRows('failed'); });
    return () => { current = false; };
  }, [open]);

  return <details className="atlas-sources" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{t.title}</summary>
    {open && (rows === 'failed' || !rows?.length
      ? <p role="status">{rows === 'failed' ? t.failed : rows ? t.empty : t.loading}</p>
      : <ul>{rows.map((row, index) => {
        const excerpt = row.text.trim().slice(0, 180).replace(/[\uD800-\uDBFF]$/, '');
        return <li key={index}>
          <div>
            <strong>{t[row.type]} · {row.type === 'reflection' ? t.periods[row.title] ?? row.title : row.title}</strong>
            <p>{excerpt}{excerpt.length < row.text.trim().length ? '…' : ''}</p>
            {excerpt.length < row.text.trim().length && <small>{t.length}</small>}
          </div>
          <button type="button" className="outline-button" disabled={full} onClick={() => onChoose(excerpt)}>{t.use}</button>
        </li>;
      })}</ul>)}
  </details>;
}
