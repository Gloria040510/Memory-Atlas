import { copy, language } from './language.js';
import { addClip, questionsFromHistory } from './growth-core.js';

export function mountReading(api) {
  const clipsDialog = document.querySelector('#clips-dialog');
  const questionsDialog = document.querySelector('#questions-dialog');
  const clipList = document.querySelector('#clip-list');
  const questionPick = document.querySelector('#question-pick');
  const questionNext = document.querySelector('#question-next');
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium' });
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

  function entry(text, session, dialog, sourceLabel) {
    const card = element('article', null, 'reading-entry');
    const actions = element('div', null, 'row-actions');
    card.append(
      element('blockquote', text),
      element('p', [session.title, session.date && date.format(new Date(session.date))].filter(Boolean).join(' · '), 'reading-source'),
      actions,
    );
    actions.append(action(sourceLabel, () => {
      dialog.close();
      api.source(session, text);
    }));
    return { card, actions };
  }

  function renderClips() {
    const sessions = new Map(api.active().sessions.map((session) => [session.id, session]));
    const rows = currentClips().filter((clip) => sessions.has(clip.sessionId));
    clipList.replaceChildren();
    if (rows.length && api.isPersonal()) {
      const letter = element('a', copy("Add to December letter", '写进十二月来信'), 'button quiet clips-letter');
      letter.href = 'december/#archive';
      clipList.append(letter);
    }
    for (const clip of rows) {
      const { card, actions } = entry(clip.text, sessions.get(clip.sessionId), clipsDialog, copy("Back to original", '回到原文'));
      actions.append(action(copy("Remove clipping", '移除摘句'), async () => {
        if (!await changeClips((clips) => clips.filter((row) => row !== clip))) return;
        renderClips();
        (clipList.querySelector('button') ?? clipsDialog.querySelector('.close-dialog')).focus();
      }));
      clipList.append(card);
    }
    if (!rows.length) {
      const empty = element('div', null, 'empty-copy');
      empty.append(
        element('p', copy("Sometimes a single sentence makes you pause.", '有些话，当时读到的时候，值得停留片刻。')),
        element('p', copy("Keep it here to read again after the chat is closed.", '如果不想让它随着聊天窗口一起关掉，就把它留在这里。')),
        element('p', copy("Choose “Clip this passage” beside any message.", '点击对话原文旁的「摘下这句」，收藏想要重读的文字。')),
      );
      clipList.append(empty);
    }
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
    document.querySelector('#question-intro').hidden = !item;
    questionPick.replaceChildren(item
      ? entry(item.text, item.session, questionsDialog, copy("Back to the conversation", '回到当时的对话')).card
      : element('p', copy("No past questions yet. Import a conversation with a question to revisit it here.", '这里还没有可以重读的旧问题。导入含有问号的提问后，就能翻阅曾经的疑问。'), 'empty-copy'));
  }

  document.querySelector('#open-clips').addEventListener('click', () => {
    document.querySelector('#clips-title').textContent = api.isPersonal() ? copy("Words worth keeping", '值得留下的话') : copy("Sample clippings", '示例摘句');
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
      const button = action(copy("Clip this passage", '摘下这句'), async (event) => {
        const quote = (event.detail && selectedOnPress) || selectedQuote() || text.textContent.trim();
        selectedOnPress = '';
        if (personal && !api.personal()?.sessions.some((row) => row.id === session.id)) {
          api.toast(copy("This conversation has been removed from the archive.", '这段对话已移出档案'));
          return;
        }
        if (currentClips(personal).some((clip) => clip.sessionId === session.id && clip.text === quote)) {
          api.toast(copy("This passage is already in your clippings.", '这句话已经留在档案里'));
          return;
        }
        if (await changeClips((clips) => addClip(clips, session.id, quote), personal))
          api.toast(personal && !api.isPersonal() ? copy("Saved to your clippings", '已存入你的摘句') : copy("Passage clipped", '已摘下这句话'));
      });
      button.addEventListener('pointerdown', () => { selectedOnPress = selectedQuote(); });
      heading.append(button);
    },
  };
}
