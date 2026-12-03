let id,active=false;
async function update(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  id=tab?.url?.startsWith('https://chatgpt.com/')?tab.url.match(/\/c\/([a-zA-Z0-9-]+)/)?.[1]:null;
  const state=await chrome.runtime.sendMessage({type:'STATUS'});active=!!state.enabled?.[id];
  const toggle=document.querySelector('#toggle');toggle.disabled=!id;toggle.textContent=id?(active?'暂停当前对话并清除待传内容':'同步当前对话'):'请先打开一段 ChatGPT 对话。';
  const {captureStatus}=await chrome.storage.local.get('captureStatus');
  document.querySelector('#status').textContent=state.count?state.count+' 段对话等待同步':state.synced?.[id]?'已同步：'+new Date(state.synced[id]).toLocaleTimeString():active?'同步中':'未开启';
  if(captureStatus?.id===id&&active)document.querySelector('#status').textContent+=' · '+captureStatus.text;
}
document.querySelector('#toggle').onclick=async()=>{const r=await chrome.runtime.sendMessage({type:'TOGGLE',id,enabled:!active});if(r.ok)await update();else document.querySelector('#status').textContent=r.error};
document.querySelector('#flush').onclick=async()=>{const r=await chrome.runtime.sendMessage({type:'FLUSH'});await update();if(!r.ok)document.querySelector('#status').textContent=r.error};
update().catch(e=>document.querySelector('#status').textContent=e.message);

const openChats = document.querySelector('#open-chats');
const importOpen = document.querySelector('#import-open');
const exportOpen = document.querySelector('#export-open');
const batchStatus = document.querySelector('#batch-status');
const checkedTabs = () => [...openChats.querySelectorAll('input:checked')].map((input) => Number(input.value));
let busy = false;

function updateBatchButtons() {
  const count = checkedTabs().length;
  importOpen.disabled = exportOpen.disabled = busy || !count || count > 20;
}

async function listOpenChats() {
  const tabs = await chrome.tabs.query({ url: 'https://chatgpt.com/*' });
  const chats = tabs.filter((tab) => tab.url && /\/c\/[a-zA-Z0-9-]+(?:[/?#]|$)/.test(tab.url));
  openChats.replaceChildren();
  for (const tab of chats) {
    const row = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = tab.id;
    check.checked = tab.active;
    row.append(check, document.createTextNode(tab.title || 'ChatGPT 对话'));
    openChats.append(row);
  }
  if (!chats.length) openChats.textContent = '先在 ChatGPT 打开要导入的对话。';
  updateBatchButtons();
}

openChats.addEventListener('change', () => {
  const count = checkedTabs().length;
  updateBatchButtons();
  batchStatus.textContent = count > 20 ? '每次最多选 20 段。' : '';
});
function downloadConversations(conversations) {
  const blob = new Blob([JSON.stringify({ conversations }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'memory-atlas-conversations.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

async function readSelected(exportFile) {
  const tabs = checkedTabs();
  if (busy || !tabs.length || tabs.length > 20) return;
  busy = true;
  updateBatchButtons();
  batchStatus.textContent = '正在读取已加载的对话…';
  try {
    const result = await chrome.runtime.sendMessage({ type: exportFile ? 'EXPORT_OPEN' : 'IMPORT_OPEN', tabs });
    if (!result.ok) {
      batchStatus.textContent = result.error;
      return;
    }
    if (exportFile) {
      downloadConversations(result.conversations);
      batchStatus.textContent = '已下载 ' + result.conversations.length + ' 段。';
    } else {
      batchStatus.textContent = (result.queued ? '已进入同步队列 ' : '已导入 ') + result.count + ' 段。';
      await update();
    }
    if (result.errors?.length) batchStatus.textContent += '\n' + result.errors.join('\n');
  } catch {
    batchStatus.textContent = '对话读取失败。刷新 ChatGPT 后可再试一次。';
  } finally {
    busy = false;
    updateBatchButtons();
  }
}
importOpen.addEventListener('click', () => readSelected(false));
exportOpen.addEventListener('click', () => readSelected(true));
listOpenChats().catch(() => { batchStatus.textContent = '无法列出已打开的对话。'; });
