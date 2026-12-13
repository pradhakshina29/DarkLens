// Clicking the DarkLens icon in the toolbar (or pressing Ctrl+Shift+Y) tells the page to collect.
chrome.action.onClicked.addListener(tab => {
  chrome.tabs.sendMessage(tab.id, { type: "darklens-collect" }).catch(() => {
    console.log("DarkLens: refresh the page first (the extension was reloaded)");
  });
});
