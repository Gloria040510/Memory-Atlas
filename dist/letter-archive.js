import { readArchive } from './store.js';

export async function letterSources() {
  const archive = await readArchive();
  const sessions = new Map((archive?.sessions ?? []).map(({ id, title }) => [id, title]));
  const clips = (archive?.clips ?? []).flatMap(({ sessionId, text }) =>
    sessions.has(sessionId) ? [{ type: 'clip', title: sessions.get(sessionId), text }] : [],
  );
  const reflections = Object.entries(archive?.reflections ?? {}).flatMap(([period, text]) =>
    text.trim() ? [{ type: 'reflection', title: period, text }] : [],
  );
  return [...clips, ...reflections];
}
