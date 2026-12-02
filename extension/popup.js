let id,active=false;
async function update(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  id=tab?.url?.startsWith('https://chatgpt.com/')?tab.url.match(/\/c\/([a-zA-Z0-9-]+)/)?.[1]:null;
  const state=await chrome.runtime.sendMessage({type:'STATUS'});active=!!state.enabled?.[id];
  const toggle=document.querySelector('#toggle');toggle.disabled=!id;toggle.textContent=id?(active?'暂停当前对话并清除待传':'开启当前对话'):'请打开一段 ChatGPT 对话';
  const {captureStatus}=await chrome.storage.local.get('captureStatus');
  document.querySelector('#status').textContent=state.count?state.count+' 段对话等待同步':state.synced?.[id]?'已同步：'+new Date(state.synced[id]).toLocaleTimeString():active?'采集中，回答完成后自动同步':'采集未开启';
  if(captureStatus?.id===id&&active)document.querySelector('#status').textContent+=' · '+captureStatus.text;
}
document.querySelector('#toggle').onclick=async()=>{const r=await chrome.runtime.sendMessage({type:'TOGGLE',id,enabled:!active});if(r.ok)await update();else document.querySelector('#status').textContent=r.error};
document.querySelector('#flush').onclick=async()=>{const r=await chrome.runtime.sendMessage({type:'FLUSH'});await update();if(!r.ok)document.querySelector('#status').textContent=r.error};
update().catch(e=>document.querySelector('#status').textContent=e.message);

const openChats = document.querySelector('#open-chats');
const importOpen = document.querySelector('#import-open');
const batchStatus = document.querySelector('#batch-status');
const checkedTabs = () => [...openChats.querySelectorAll('input:checked')].map((input) => Number(input.value));

async function listOpenChats() {
  const tabs = await chrome.tabs.query({ url: 'https://chatgpt.com/*' });
  const chats = tabs.filter((tab) => tab.url && /\/c\/[a-zA-Z0-9-]+(?:[/?#]|$)/.test(tab.url));
  openChats.replaceChildren();
  for (const tab of chats) {
    const row = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = tab.id;
    row.append(check, document.createTextNode(tab.title || 'ChatGPT 对话'));
    openChats.append(row);
  }
  if (!chats.length) openChats.textContent = '先在 ChatGPT 打开要导入的对话。';
  importOpen.disabled = true;
}

openChats.addEventListener('change', () => {
  const count = checkedTabs().length;
  importOpen.disabled = !count || count > 20;
  batchStatus.textContent = count > 20 ? '每次最多选 20 段。' : '';
});
importOpen.addEventListener('click', async () => {
  const tabs = checkedTabs();
  if (!tabs.length || tabs.length > 20) return;
  importOpen.disabled = true;
  batchStatus.textContent = '正在读取已加载的对话…';
  try {
    const result = await chrome.runtime.sendMessage({ type: 'IMPORT_OPEN', tabs });
    batchStatus.textContent = result.ok
      ? (result.queued ? '已排队 ' : '已导入 ') + result.count + ' 段。' +
        (result.errors?.length ? '\n' + result.errors.join('\n') : '')
      : result.error;
    if (result.ok) await listOpenChats();
    await update();
  } catch {
    batchStatus.textContent = '对话读取失败。刷新 ChatGPT 后可再试一次。';
  } finally {
    importOpen.disabled = !checkedTabs().length;
  }
});
listOpenChats().catch(() => { batchStatus.textContent = '无法列出已打开的对话。'; });
