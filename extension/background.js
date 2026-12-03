const SITE='https://memory-atlas-journal.sweet-pony-8082.chatgpt.site';
let chain=Promise.resolve();
function serial(fn){const result=chain.then(fn);chain=result.catch(()=>{});return result}
function chatId(url) {
  return url?.startsWith('https://chatgpt.com/') ? url.match(/\/c\/([a-zA-Z0-9-]+)(?:[/?#]|$)/)?.[1] : null;
}
function verifyConversation(conversation, id) {
  const messages = conversation?.messages;
  if (!id || conversation?.id !== id || !Array.isArray(messages) || !messages.length ||
    messages.some((message) => !['user', 'assistant'].includes(message?.role) || typeof message.text !== 'string') ||
    JSON.stringify(conversation).length > 2e6) throw new Error('对话内容不完整或超过 2 MB，请使用文件导入');
}
function queueConversation(pending, conversation) {
  const id = conversation.id;
  if (!Object.hasOwn(pending, id) && Object.keys(pending).length >= 20)
    throw new Error('已有 20 段待传对话，请先同步');
  const next = { ...pending, [id]: conversation };
  if (JSON.stringify(next).length > 4e6) throw new Error('待传内容超过 4 MB，请先同步');
  return next;
}
async function snapshots(tabIds) {
  if (!Array.isArray(tabIds) || !tabIds.length || tabIds.length > 20 ||
    tabIds.some((id) => !Number.isInteger(id))) throw new Error('每次请选择 1–20 个对话标签页');
  const opened = await chrome.tabs.query({ url: 'https://chatgpt.com/*' });
  const byTab = new Map(opened.map((tab) => [tab.id, tab]));
  const rows = [], errors = [];
  for (const tabId of new Set(tabIds)) {
    const tab = byTab.get(tabId);
    const id = chatId(tab?.url);
    const label = tab?.title || '标签页';
    try {
      if (!id) throw new Error('对话标签页已关闭或切换。');
      let result;
      try {
        result = await chrome.tabs.sendMessage(tabId, { type: 'SNAPSHOT_OPEN', id });
      } catch {
        throw new Error('请刷新 ChatGPT 对话，等内容载入后再试。');
      }
      if (result?.error) throw new Error(result.error);
      verifyConversation(result?.conversation, id);
      rows.push({ label, conversation: result.conversation });
    } catch (error) {
      errors.push(label + ' · ' + error.message);
    }
  }
  return { rows, errors };
}
async function flush(){
  const tabs=await chrome.tabs.query({url:SITE+'/*'});if(!tabs.length)return {ok:false,error:'已暂存；请打开 Memory Atlas 并允许接收'};
  const state=await chrome.storage.local.get(['pending','synced']),pending=state.pending??{},synced=state.synced??{};
  for(const [id,conversation]of Object.entries(pending)){
    let delivered=false,error='图谱页面暂未准备好';
    for(const tab of tabs){try{const r=await chrome.tabs.sendMessage(tab.id,{type:'DELIVER',conversation});if(r?.ok){delivered=true;break}error=r?.error??error}catch{}}
    if(!delivered)return {ok:false,error};
    delete pending[id];synced[id]=new Date().toISOString();await chrome.storage.local.set({pending,synced});
  }
  return {ok:true};
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  serial(async()=>{
    const isPopup=sender.url===chrome.runtime.getURL('popup.html');
    if(message.type==='STATUS'&&isPopup){const data=await chrome.storage.local.get(['enabled','pending','synced']);return {ok:true,enabled:data.enabled??{},count:Object.keys(data.pending??{}).length,synced:data.synced??{}}}
    if(message.type==='TOGGLE'&&isPopup){
      if(typeof message.id!=='string'||!/^[a-zA-Z0-9-]+$/.test(message.id))throw new Error('请先打开一段已经保存的 ChatGPT 对话');
      const data=await chrome.storage.local.get(['enabled','pending']);const enabled=data.enabled??{},pending=data.pending??{};
      if(message.enabled)enabled[message.id]=true;else{delete enabled[message.id];delete pending[message.id]}
      await chrome.storage.local.set({enabled,pending});return {ok:true};
    }
    if(message.type==='FLUSH'&&(isPopup||sender.url?.startsWith(SITE+'/')))return await flush();
    if (isPopup && (message.type === 'IMPORT_OPEN' || message.type === 'EXPORT_OPEN')) {
      const { rows, errors } = await snapshots(message.tabs);
      if (!rows.length) return { ok: false, error: errors.join('\n') };
      if (message.type === 'EXPORT_OPEN') {
        return {
          ok: true,
          errors,
          // The capture date marks the first visit, not when the chat began.
          conversations: rows.map(({ conversation }) => ({ ...conversation, date: null })),
        };
      }
      const state = await chrome.storage.local.get('pending');
      let pending = state.pending ?? {};
      let count = 0;
      for (const { label, conversation } of rows) {
        try {
          pending = queueConversation(pending, conversation);
          count++;
        } catch (error) {
          errors.push(label + ' · ' + error.message);
        }
      }
      if (!count) return { ok: false, error: errors.join('\n') };
      await chrome.storage.local.set({ pending });
      const result = await flush();
      return { ok: true, count, queued: !result.ok, errors };
    }
    if(message.type==='CAPTURE'&&sender.tab&&sender.url?.startsWith('https://chatgpt.com/')){
      const c=message.conversation,id=chatId(sender.url);
      verifyConversation(c,id);
      const data=await chrome.storage.local.get(['enabled','pending']);if(!data.enabled?.[id])throw new Error('未开启这段对话的采集');
      const pending=queueConversation(data.pending??{},c);
      await chrome.storage.local.set({pending});const result=await flush();return {ok:true,queued:!result.ok,status:result.error};
    }
    return {ok:false,error:'不支持的操作'};
  }).then(respond,e=>respond({ok:false,error:e.message}));return true;
});
