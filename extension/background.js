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
    JSON.stringify(conversation).length > 2e6) throw new Error("Conversation incomplete or over 2 MB. Use file import.");
}
function queueConversation(pending, conversation) {
  const id = conversation.id;
  if (!Object.hasOwn(pending, id) && Object.keys(pending).length >= 20)
    throw new Error("20 conversations are already queued. Sync them first.");
  const next = { ...pending, [id]: conversation };
  if (JSON.stringify(next).length > 4e6) throw new Error("Queued data exceeds 4 MB. Sync first.");
  return next;
}
async function snapshots(tabIds) {
  if (!Array.isArray(tabIds) || !tabIds.length || tabIds.length > 20 ||
    tabIds.some((id) => !Number.isInteger(id))) throw new Error("Select 1–20 conversation tabs.");
  const opened = await chrome.tabs.query({ url: 'https://chatgpt.com/*' });
  const byTab = new Map(opened.map((tab) => [tab.id, tab]));
  const rows = [], errors = [];
  for (const tabId of new Set(tabIds)) {
    const tab = byTab.get(tabId);
    const id = chatId(tab?.url);
    const label = tab?.title || "Tab";
    try {
      if (!id) throw new Error("Conversation tab closed or changed.");
      let result;
      try {
        result = await chrome.tabs.sendMessage(tabId, { type: 'SNAPSHOT_OPEN', id });
      } catch {
        throw new Error("Refresh ChatGPT and wait for the conversation to load.");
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
  const tabs=await chrome.tabs.query({url:SITE+'/*'});if(!tabs.length)return {ok:false,error:"Queued. Open Memory Atlas and enable receiving."};
  const state=await chrome.storage.local.get(['pending','synced']),pending=state.pending??{},synced=state.synced??{};
  for(const [id,conversation]of Object.entries(pending)){
    let delivered=false,error="The atlas is not ready yet.";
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
      if(typeof message.id!=='string'||!/^[a-zA-Z0-9-]+$/.test(message.id))throw new Error("Open a saved ChatGPT conversation first.");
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
      const data=await chrome.storage.local.get(['enabled','pending']);if(!data.enabled?.[id])throw new Error("Sync is off for this conversation.");
      const pending=queueConversation(data.pending??{},c);
      await chrome.storage.local.set({pending});const result=await flush();return {ok:true,queued:!result.ok,status:result.error};
    }
    return {ok:false,error:"Unsupported action"};
  }).then(respond,e=>respond({ok:false,error:e.message}));return true;
});
