"use strict";

let clipDatabase;

function openClipDatabase() {
  if (!clipDatabase) {
    clipDatabase = new Promise((resolve, reject) => {
      const request = indexedDB.open("pocket-chorus.audio", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("clips");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("本机音频存储正在被其他页面使用。"));
    });
  }
  return clipDatabase;
}

async function useClipStore(mode, operation) {
  const database = await openClipDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("clips", mode);
    const request = operation(transaction.objectStore("clips"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || new Error("音频保存中断。"));
  });
}
