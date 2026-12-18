// Firefox background-page bridge for the extension-owned WebGPU worker.
(function () {
  'use strict';

  const EXT = typeof browser !== 'undefined' ? browser : chrome;
  const CACHE_NAME = 'ytbbi-qwen-1.5b-mlc-v1';
  const READY_URL = 'https://huggingface.co/.ytbbi-qwen-1.5b-mlc-ready';
  const MODEL_ORIGINS = ['https://huggingface.co/*', 'https://*.cdn.hf.co/*'];
  let worker;
  let request;
  let loading;
  let loaded = false;
  let clearing;
  let state = { phase: 'idle' };

  const stopWorker = (error) => {
    worker?.terminate();
    worker = null;
    loaded = false;
    if (request) {
      const pending = request;
      request = null;
      clearTimeout(pending.timer);
      pending.reject(error);
    }
  };

  const run = (type, payload, timeoutMs) => new Promise((resolve, reject) => {
    if (!worker) {
      if (typeof Worker === 'undefined') throw new Error('QWEN_WEBGPU_UNAVAILABLE');
      worker = new Worker(EXT.runtime.getURL('qwen-worker.mjs'), { type: 'module' });
      worker.onmessage = ({ data }) => {
        if (data.phase && loading) state = data;
        if (!request || !Object.prototype.hasOwnProperty.call(data, 'ok')) return;
        const pending = request;
        request = null;
        clearTimeout(pending.timer);
        if (data.ok) pending.resolve(data.result);
        else pending.reject(new Error(data.error));
      };
      worker.onerror = (event) => stopWorker(new Error('QWEN_WORKER_FAILED: ' + event.message));
    }
    if (request) throw new Error('QWEN_BUSY');
    const timer = setTimeout(() => stopWorker(new Error('QWEN_TIMEOUT')), timeoutMs);
    request = { resolve, reject, timer };
    try {
      worker.postMessage({ type, payload });
    } catch (error) {
      stopWorker(error);
    }
  });

  const hasModel = async () => {
    if (!await caches.has(CACHE_NAME)) return false;
    return Boolean(await (await caches.open(CACHE_NAME)).match(READY_URL));
  };

  const prepare = (allowDownload = false) => {
    if (clearing) return Promise.reject(new Error('QWEN_BUSY'));
    if (loaded) return Promise.resolve();
    if (loading) return loading;
    state = { phase: 'checking' };
    loading = (async () => {
      const cached = await hasModel();
      if (!cached && !allowDownload) throw new Error('QWEN_PREPARE_REQUIRED');
      if (allowDownload && !await EXT.permissions.contains({ origins: MODEL_ORIGINS })) {
        throw new Error('QWEN_PERMISSION_REQUIRED');
      }
      await run('load', { cacheName: CACHE_NAME, readyUrl: READY_URL, download: allowDownload }, allowDownload ? 15 * 60_000 : 90_000);
      loaded = true;
      state = { phase: 'ready' };
    })().catch((error) => {
      stopWorker(error);
      state = { phase: 'error', error: error.message };
      throw error;
    }).finally(() => { loading = null; });
    return loading;
  };

  const translateTexts = async (payload) => {
    if (loading && state.phase === 'downloading') throw new Error('QWEN_LOADING');
    await prepare();
    try {
      return await run('translate', payload, 45_000);
    } catch (error) {
      if (!error.message.startsWith('QWEN_OUTPUT_INVALID')) {
        stopWorker(error);
        state = { phase: 'error', error: error.message };
      }
      throw error;
    }
  };

  const correct = async (payload) => {
    // Never download on a transcription request. The popup prepares the model.
    await prepare();
    return run('correct', payload, 6000);
  };

  const releaseCorrection = () => {
    if (loading || request || clearing || !loaded) return;
    stopWorker(new Error('QWEN_RELEASED'));
    state = { phase: 'idle' };
  };

  // These IndexedDB names are used by the pinned WebLLM IndexedDB backend.
  const deleteModelDatabase = (name) => new Promise((resolve, reject) => {
    const deletion = indexedDB.deleteDatabase(name);
    deletion.onsuccess = resolve;
    deletion.onerror = () => reject(deletion.error);
    deletion.onblocked = () => reject(new Error('QWEN_BUSY'));
  });

  const clear = async () => {
    if (loading || clearing) throw new Error('QWEN_BUSY');
    stopWorker(new Error('QWEN_CLEARED'));
    clearing = Promise.all([
      caches.delete(CACHE_NAME),
      ...['webllm/model', 'webllm/config', 'webllm/wasm'].map(deleteModelDatabase)
    ]);
    try {
      await clearing;
      state = { phase: 'idle' };
    } finally {
      clearing = null;
    }
  };

  const status = async () => ({ ...state, cached: await hasModel() });

  globalThis.YTBBI_QWEN = Object.freeze({ prepare, translateTexts, correct, releaseCorrection, clear, status });
})();
