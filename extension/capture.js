(()=>{
  let last='',running=false,enabled={},timer;
  chrome.storage.local.get('enabled').then(s=>enabled=s.enabled??{});
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.enabled){enabled=changes.enabled.newValue??{};last='';schedule()}});
  function schedule(){clearTimeout(timer);timer=setTimeout(capture,2200)}
  const currentId = () => location.pathname.match(/\/c\/([a-zA-Z0-9-]+)/)?.[1];
  const streaming = () => document.querySelector('[data-testid="stop-button"], button[aria-label="Stop streaming"], button[aria-label="停止生成"]');
  function visibleMessages() {
    return [...document.querySelectorAll('[data-message-author-role]')].map((node, index) => ({
      id: node.dataset.messageId ?? node.closest('[data-message-id]')?.dataset.messageId ?? 'visible-' + index,
      role: node.dataset.messageAuthorRole,
      text: (node.querySelector('.markdown') ?? node).innerText?.trim() ?? '',
    })).filter((message) => ['user', 'assistant'].includes(message.role) && message.text);
  }
  async function snapshot(id, messages) {
    const title = document.title.replace(/\s*[-–|]\s*ChatGPT$/, '') || messages[0].text.slice(0, 54);
    const firstSeenKey = 'firstSeen-' + id;
    const saved = await chrome.storage.local.get(firstSeenKey);
    const date = saved[firstSeenKey] ?? new Date().toISOString();
    if (id !== currentId()) throw new Error("The conversation tab changed.");
    if (!saved[firstSeenKey]) await chrome.storage.local.set({ [firstSeenKey]: date });
    if (id !== currentId()) throw new Error("The conversation tab changed.");
    return { id, title, date, messages, source: 'live' };
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message.type !== 'SNAPSHOT_OPEN') return false;
    const id = currentId();
    const messages = id && !streaming() ? visibleMessages() : [];
    if (!messages?.length || id !== message.id) {
      respond({ error: "Wait for the conversation to load." });
      return false;
    }
    snapshot(id, messages).then((conversation) => respond({ conversation }), (error) => respond({ error: error.message }));
    return true;
  });
  async function capture(){
    const id=currentId();
    if(!id||!enabled[id]||running||streaming())return;
    const messages=visibleMessages();
    if(!messages.length)return;
    const signature=id+JSON.stringify(messages);if(signature===last)return;
    running=true;
    try{
      const conversation=await snapshot(id,messages);
      const response=await chrome.runtime.sendMessage({type:'CAPTURE',conversation});
      if(response?.ok)last=signature;
      await chrome.storage.local.set({captureStatus:{time:new Date().toISOString(),id,text:response?.ok?(response.queued?"Waiting to sync":"Synced"):response?.error??"Capture failed"}});
    }catch{}finally{running=false}
  }
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,characterData:true});
  setInterval(capture,7000);schedule();
})();
