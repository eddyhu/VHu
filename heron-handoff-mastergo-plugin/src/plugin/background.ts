import {sendMessage} from '@utils/helper';

let ignoreSelectionChangeCount = 0;

// Safely read from clientStorage: never let a storage failure block the UI.
const safeGetAsync = async (key: string) => {
  try {
    if (mg.clientStorage && typeof mg.clientStorage.getAsync === 'function') {
      return await mg.clientStorage.getAsync(key);
    }
  } catch (err) {
    console.log('clientStorage.getAsync failed', key, err);
  }
  return undefined;
};

export async function initial() {
  // Always notify the UI, even if storage is unavailable, otherwise the UI
  // would stay on its loading spinner forever.
  const isWelcomed = await safeGetAsync('welcomed');
  sendMessage({
    type: 'bg:check-welcome',
    message: {isWelcomed}
  });

  const settings = await safeGetAsync('heronHandoff.settings');
  sendMessage({
    type: 'bg:settings-got',
    message: {settings}
  });
}

// Called when the UI updates selection on purpose, so the resulting
// selectionchange event doesn't echo back to the UI as a user action.
export function skipNextSelectionChange() {
  ignoreSelectionChangeCount += 1;
  setTimeout(() => {
    if (ignoreSelectionChangeCount > 0) {
      ignoreSelectionChangeCount -= 1;
    }
  }, 300);
}

export function getSelectedArtboards() {
  try {
    const currentPage = mg.document.currentPage;
    return mg.document.children
      .map(page => {
        let selection: ReadonlyArray<any> = [];
        if (page.id === currentPage.id) {
          selection = currentPage.selection || [];
        } else {
          try {
            selection = page.selection || [];
          } catch (err) {
            selection = [];
          }
        }
        return {
          id: page.id,
          name: page.name,
          children: selection
            .filter(sel => sel.type === 'FRAME' && sel.parent && sel.parent.type === 'PAGE')
            .map(({id, name}) => ({id, name}))
        };
      })
      .filter(page => page.children.length);
  } catch (err) {
    console.log('getSelectedArtboards failed', err);
    return [];
  }
}

export function listenToChange() {
  try {
    mg.on('currentpagechange', pageId => {
      sendMessage({
        type: 'bg:current-page-change',
        message: {
          currentPageId: pageId || mg.document.currentPage.id
        }
      });
    });
  } catch (err) {
    console.log('listen currentpagechange failed', err);
  }
  try {
    mg.on('selectionchange', () => {
      if (ignoreSelectionChangeCount > 0) {
        ignoreSelectionChangeCount -= 1;
        return;
      }
      sendMessage({
        type: 'bg:selection-change',
        message: {
          selectedFrames: getSelectedArtboards()
        }
      });
    });
  } catch (err) {
    console.log('listen selectionchange failed', err);
  }
}
