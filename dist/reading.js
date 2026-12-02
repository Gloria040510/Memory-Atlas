import { addClip, questionsFromHistory } from './growth-core.js';

export function mountReading(api) {
  const clipsDialog = document.querySelector('#clips-dialog');
  const questionsDialog = document.querySelector('#questions-dialog');
  const clipList = document.querySelector('#clip-list');
  const questionPick = document.querySelector('#question-pick');
  const questionNext = document.querySelector('#question-next');
  const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' });
  let sampleClips = [];
  let savingClip = false;
  let previousSessions;
  let candidates = [];
  let remaining = [];
  let lastQuestion;

  const currentClips = (personal = api.isPersonal()) => personal
    ? (api.personal()?.clips ?? [])
    : sampleClips;

  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    node.textContent = text ?? '';
    if (className) node.className = className;
    return node;
  };

  function action(label, onClick) {
    const button = element('button', label, 'text-button reading-action');
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
  }

  async function changeClips(update, personal = api.isPersonal()) {
    if (savingClip) return false;
    savingClip = true;
    try {
      const previous = currentClips(personal);
      const clips = update(previous);
      if (clips === previous) return false;
      if (personal) await api.save({ ...api.personal(), clips });
      else sampleClips = clips;
      return true;
    } catch (error) {
      api.toast(error.message);
      return false;
    } finally {
      savingClip = false;
    }
  }

  function entry(text, session, dialog) {
    const card = element('article', null, 'reading-entry');
    const actions = element('div', null, 'row-actions');
    card.append(
      element('blockquote', text),
      element('p', [session.title, session.date && date.format(new Date(session.date))].filter(Boolean).join(' · '), 'reading-source'),
      actions,
    );
    actions.append(action('回到对话', () => {
      dialog.close();
      api.source(session, text);
    }));
    return { card, actions };
  }

  function renderClips() {
    const sessions = new Map(api.active().sessions.map((session) => [session.id, session]));
    const rows = currentClips().filter((clip) => sessions.has(clip.sessionId));
    clipList.replaceChildren();
    for (const clip of rows) {
      const { card, actions } = entry(clip.text, sessions.get(clip.sessionId), clipsDialog);
      actions.append(action('移除摘句', async () => {
        if (!await changeClips((clips) => clips.filter((row) => row !== clip))) return;
        renderClips();
        (clipList.querySelector('button') ?? clipsDialog.querySelector('.close-dialog')).focus();
      }));
      clipList.append(card);
    }
    if (!rows.length) clipList.append(element('p', '打开一段对话，点原文旁的「摘句」。', 'empty-copy'));
  }

  function pickQuestion() {
    const { sessions } = api.active();
    if (sessions !== previousSessions) {
      previousSessions = sessions;
      candidates = questionsFromHistory(sessions);
      remaining = [];
    }
    if (!remaining.length) remaining = [...candidates];
    let index = Math.floor(Math.random() * remaining.length);
    if (remaining.length > 1 && remaining[index] === lastQuestion)
      index = (index + 1) % remaining.length;
    const [item] = remaining.splice(index, 1);
    lastQuestion = item;
    questionNext.hidden = candidates.length < 2;
    questionPick.replaceChildren(item
      ? entry(item.text, item.session, questionsDialog).card
      : element('p', '档案里还没有带问号的提问。', 'empty-copy'));
  }

  document.querySelector('#open-clips').addEventListener('click', () => {
    document.querySelector('#clips-title').textContent = api.isPersonal() ? '摘句' : '示例摘句';
    renderClips();
    clipsDialog.showModal();
  });
  document.querySelector('#open-questions').addEventListener('click', () => {
    pickQuestion();
    questionsDialog.showModal();
  });
  questionNext.addEventListener('click', pickQuestion);

  return {
    quoteTool(session, text, heading) {
      const personal = Boolean(api.personal()?.sessions.includes(session));
      let selectedOnPress = '';
      const selectedQuote = () => {
        const selection = window.getSelection();
        return selection?.anchorNode && selection.focusNode &&
          text.contains(selection.anchorNode) && text.contains(selection.focusNode)
          ? selection.toString().trim()
          : '';
      };
      const button = action('摘句', async (event) => {
        const quote = (event.detail && selectedOnPress) || selectedQuote() || text.textContent.trim();
        selectedOnPress = '';
        if (personal && !api.personal()?.sessions.some((row) => row.id === session.id)) {
          api.toast('这段对话已移出档案');
          return;
        }
        if (currentClips(personal).some((clip) => clip.sessionId === session.id && clip.text === quote)) {
          api.toast('这句已在摘句里');
          return;
        }
        if (await changeClips((clips) => addClip(clips, session.id, quote), personal))
          api.toast(personal && !api.isPersonal() ? '已存入个人摘句' : '已摘下');
      });
      button.addEventListener('pointerdown', () => { selectedOnPress = selectedQuote(); });
      heading.append(button);
    },
  };
}
