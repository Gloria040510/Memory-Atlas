let id,active=false;
async function update(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  id=tab?.url?.startsWith('https://chatgpt.com/')?tab.url.match(/\/c\/([a-zA-Z0-9-]+)/)?.[1]:null;
  const state=await chrome.runtime.sendMessage({type:'STATUS'});active=!!state.enabled?.[id];
  const toggle=document.querySelector('#toggle');toggle.disabled=!id;toggle.textContent=id?(active?"Pause sync and clear unsent messages":"Sync current conversation"):"Open a ChatGPT conversation first.";
  const {captureStatus}=await chrome.storage.local.get('captureStatus');
  document.querySelector('#status').textContent=state.count?state.count+" conversations waiting to sync":state.synced?.[id]?"Last synced: "+new Date(state.synced[id]).toLocaleTimeString():active?"Syncing":"Off";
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
    row.append(check, document.createTextNode(tab.title || "ChatGPT conversation"));
    openChats.append(row);
  }
  if (!chats.length) openChats.textContent = "Open the conversations you want to import in ChatGPT first.";
  updateBatchButtons();
}

openChats.addEventListener('change', () => {
  const count = checkedTabs().length;
  updateBatchButtons();
  batchStatus.textContent = count > 20 ? "Select up to 20 at a time." : '';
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
  batchStatus.textContent = "Reading loaded conversations…";
  try {
    const result = await chrome.runtime.sendMessage({ type: exportFile ? 'EXPORT_OPEN' : 'IMPORT_OPEN', tabs });
    if (!result.ok) {
      batchStatus.textContent = result.error;
      return;
    }
    if (exportFile) {
      downloadConversations(result.conversations);
      batchStatus.textContent = "Downloaded " + result.conversations.length + " conversations.";
    } else {
      batchStatus.textContent = (result.queued ? "Queued for sync: " : "Imported ") + result.count + " conversations.";
      await update();
    }
    if (result.errors?.length) batchStatus.textContent += '\n' + result.errors.join('\n');
  } catch {
    batchStatus.textContent = "Could not read this chat. Refresh ChatGPT and try again.";
  } finally {
    busy = false;
    updateBatchButtons();
  }
}
importOpen.addEventListener('click', () => readSelected(false));
exportOpen.addEventListener('click', () => readSelected(true));
listOpenChats().catch(() => { batchStatus.textContent = "Could not list open conversations."; });
