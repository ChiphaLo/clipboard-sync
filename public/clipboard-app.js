function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / (1024 ** index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = number => String(number).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function detectedKind(item) {
  if (item.detectedKind) return item.detectedKind;
  const name = item.originalName || '';
  if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(name)) return 'image';
  if (/\.(mp4|webm|mov|m4v|avi|mkv)$/i.test(name)) return 'video';
  return null;
}

const UPLOAD_TUNING = {
  defaultChunkSize: 4 * 1024 * 1024,
  minChunkSize: 256 * 1024,
  maxAttempts: 6,
  stallTimeoutMs: 60 * 1000,
  retryBaseDelayMs: 800,
  retryMaxDelayMs: 10 * 1000
};

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Mirrors sanitizeUploadName() in lib/chunked-uploads.js so a stored name can
// be matched against the local file name after an interrupted completion.
export function uploadDisplayName(name) {
  const cleaned = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return (cleaned || '未命名文件').slice(0, 180);
}

function formatSpeed(bytesPerSecond) {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '';
  return formatSize(bytesPerSecond) + '/s';
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 60) return Math.max(1, Math.round(seconds)) + ' 秒';
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return minutes + ' 分 ' + rest + ' 秒';
}

function fileExtension(name) {
  const match = /\.([0-9a-z]{1,4})$/i.exec(String(name || ''));
  return match ? match[1] : '';
}

export function renderItemHtml(item, { permanent = false, sessionMode = 'temp' } = {}) {
  const id = escapeHtml(item.id);
  const trusted = sessionMode === 'trusted';
  const isFile = item.type === 'file';
  const kind = isFile ? detectedKind(item) : null;
  const name = escapeHtml(item.originalName);
  let lead;
  if (['image', 'video'].includes(kind)) {
    lead = `<img class="file-preview" data-preview-id="${id}" alt="${escapeHtml(item.originalName || '媒体预览')}" decoding="async">`;
  } else {
    const label = isFile ? (fileExtension(item.originalName) || '文件') : '文本';
    lead = `<span class="kind-icon" aria-hidden="true">${escapeHtml(label)}</span>`;
  }
  const body = isFile
    ? `<div class="file-name"><span class="file-name-text" title="${name}">${name}</span><span class="file-size">${formatSize(item.size)}</span></div>`
    : `<div class="text-preview-text">${escapeHtml(item.content)}</div>`;
  const actions = [];
  if (!isFile) actions.push(['copy', 'btn-copy', '复制']);
  if (kind === 'image') actions.push(['copy-image', 'btn-copy', '复制图片']);
  if (isFile) actions.push(['download', 'btn-download', '下载']);
  if (!permanent && trusted) actions.push(['permanent', 'btn-permanent', '转为长期']);
  if (!permanent || trusted) actions.push(['delete', 'btn-delete', '删除']);
  const actionHtml = actions
    .map(([action, className, label]) => `<button type="button" class="item-btn ${className}" data-action="${action}" data-id="${id}"${action === 'download' ? ` data-name="${name}"` : ''}>${label}</button>`)
    .join('');

  return `<article class="item${permanent ? ' permanent' : ''}" data-item-id="${id}">
    <div class="item-lead">${lead}</div>
    <div class="item-body${isFile ? '' : ' text-preview'}">${body}</div>
    <time class="item-time" datetime="${escapeHtml(item.timestamp)}">${formatTimestamp(item.timestamp)}</time>
    <div class="item-actions">${actionHtml}</div>
  </article>`;
}

function describeDevice(userAgent) {
  const ua = String(userAgent || '');
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
      : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
        : /Windows/.test(ua) ? 'Windows'
          : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /Firefox\//.test(ua) ? 'Firefox'
      : /Chrome\//.test(ua) ? 'Chrome'
        : /Safari\//.test(ua) ? 'Safari' : '';
  return [browser, os].filter(Boolean).join(' · ') || ua || '未知设备';
}

export function renderSessionHtml(session) {
  const id = escapeHtml(session.id);
  const mode = session.mode === 'trusted' ? '信任设备' : '临时登录';
  const current = session.current ? '<span class="tag tag-accent">当前设备</span>' : '';
  const action = session.current
    ? ''
    : `<button type="button" class="item-btn btn-delete" data-action="revoke-session" data-id="${id}">移除</button>`;
  return `<article class="item" data-session-id="${id}">
    <div class="item-lead"><span class="kind-icon" aria-hidden="true">${session.mode === 'trusted' ? '信任' : '临时'}</span></div>
    <div class="item-body">
      <div class="file-name"><span class="file-name-text" title="${escapeHtml(session.deviceName)}">${escapeHtml(describeDevice(session.deviceName))}</span> ${current}</div>
      <div class="item-meta">${mode} · 到期 ${formatTimestamp(session.expiresAt)}</div>
    </div>
    <time class="item-time" datetime="${escapeHtml(session.lastSeenAt)}" title="最近活动">${formatTimestamp(session.lastSeenAt)}</time>
    <div class="item-actions">${action}</div>
  </article>`;
}

export async function apiRequest(url, {
  token,
  fetchImpl = fetch,
  method = 'GET',
  headers = {},
  body,
  responseType = 'json'
} = {}) {
  const requestHeaders = { ...headers };
  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  const response = await fetchImpl(url, { method, headers: requestHeaders, body });
  let payload;
  if (responseType === 'blob' && response.ok) payload = await response.blob();
  else payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(payload?.error || `请求失败（HTTP ${response.status}）`);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

// Loads thumbnails lazily and keeps them across list re-renders, so a new item
// arriving on the 5-second refresh does not re-fetch (and re-run ffmpeg for)
// every preview already on screen.
export function createPreviewManager({
  document,
  tokenProvider,
  fetchImpl = fetch,
  createObjectURL = URL.createObjectURL.bind(URL),
  revokeObjectURL = URL.revokeObjectURL.bind(URL),
  observerFactory,
  onUnauthorized = () => {},
  maxConcurrent = 3
}) {
  const objectUrls = new Map();
  const failed = new Set();
  const pending = new Set();
  const queue = [];
  const activeControllers = new Set();
  const idleResolvers = [];
  let active = 0;
  let generation = 0;
  let observer = null;

  function settleIdle() {
    if (active || queue.length) return;
    while (idleResolvers.length) idleResolvers.shift()();
  }

  function applyTo(element) {
    const id = element.dataset.previewId;
    const url = objectUrls.get(id);
    if (url) { if (element.src !== url) element.src = url; }
    else if (failed.has(id)) element.alt = '预览不可用';
  }

  function applyAll(id) {
    for (const element of document.querySelectorAll('[data-preview-id]')) {
      if (element.dataset.previewId === id) applyTo(element);
    }
  }

  async function load(id, queuedGeneration) {
    const controller = new AbortController();
    activeControllers.add(controller);
    try {
      const response = await fetchImpl(`/api/file/${encodeURIComponent(id)}/preview`, {
        headers: { Authorization: `Bearer ${tokenProvider()}` },
        signal: controller.signal
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) throw new Error(`preview HTTP ${response.status}`);
      const url = createObjectURL(await response.blob());
      if (queuedGeneration !== generation) {
        revokeObjectURL(url);
        return;
      }
      const oldUrl = objectUrls.get(id);
      if (oldUrl && oldUrl !== url) revokeObjectURL(oldUrl);
      objectUrls.set(id, url);
      applyAll(id);
    } catch (error) {
      if (error.name !== 'AbortError' && queuedGeneration === generation) {
        failed.add(id);
        applyAll(id);
      }
    } finally {
      activeControllers.delete(controller);
      if (queuedGeneration === generation) pending.delete(id);
    }
  }

  function drain() {
    while (active < maxConcurrent && queue.length) {
      const { id, queuedGeneration } = queue.shift();
      active += 1;
      load(id, queuedGeneration).finally(() => {
        active -= 1;
        drain();
        settleIdle();
      });
    }
    settleIdle();
  }

  function enqueue(element) {
    const id = element?.dataset.previewId;
    if (!id) return;
    if (objectUrls.has(id) || failed.has(id)) { applyTo(element); return; }
    if (pending.has(id)) return;
    pending.add(id);
    queue.push({ id, queuedGeneration: generation });
    drain();
  }

  function createObserver() {
    const callback = entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer?.unobserve(entry.target);
        enqueue(entry.target);
      }
    };
    if (observerFactory) return observerFactory(callback);
    const Observer = document.defaultView?.IntersectionObserver;
    return Observer ? new Observer(callback, { rootMargin: '200px' }) : null;
  }

  return {
    observeAll(elements) {
      observer ??= createObserver();
      for (const element of elements) {
        if (objectUrls.has(element.dataset.previewId) || failed.has(element.dataset.previewId)) applyTo(element);
        else if (observer) observer.observe(element);
        else enqueue(element);
      }
    },
    // Called before a re-render: forget elements that are about to be
    // replaced and release thumbnails of items that no longer exist.
    retain(ids) {
      observer?.disconnect();
      observer = null;
      for (const [id, url] of objectUrls) {
        if (ids.has(id)) continue;
        revokeObjectURL(url);
        objectUrls.delete(id);
      }
      for (const id of failed) if (!ids.has(id)) failed.delete(id);
    },
    idle() {
      if (!active && !queue.length) return Promise.resolve();
      return new Promise(resolve => idleResolvers.push(resolve));
    },
    reset() {
      generation += 1;
      observer?.disconnect();
      observer = null;
      queue.length = 0;
      pending.clear();
      failed.clear();
      for (const controller of activeControllers) controller.abort();
      for (const url of objectUrls.values()) revokeObjectURL(url);
      objectUrls.clear();
      settleIdle();
    }
  };
}

function clipboardFileName(file) {
  if (file.name) return file.name;
  const extensions = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov'
  };
  const extension = extensions[file.type] || 'bin';
  return `pasted-${Date.now()}.${extension}`;
}

function isEditableTarget(target) {
  return Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
}

export function createClipboardApp({
  document,
  window,
  fetchImpl = fetch,
  initialToken = null,
  initialSessionMode = null,
  sessionStorage = window?.sessionStorage,
  localStorage = window?.localStorage,
  confirmImpl = window?.confirm?.bind(window) || (() => true),
  refreshIntervalMs = 5000
}) {
  const state = {
    token: initialToken,
    sessionMode: initialSessionMode,
    handlersInstalled: false,
    pasteInFlight: false,
    refreshTimer: null,
    textById: new Map(),
    clipsFingerprint: null,
    uploadControl: null,
    activeTab: 'temp'
  };
  const app = {};
  const previewManager = createPreviewManager({
    document,
    tokenProvider: () => state.token,
    fetchImpl,
    onUnauthorized: () => app.handleAuthFailure('登录已失效，请重新登录')
  });

  const TAB_COPY = {
    temp: { title: '临时项目', hint: '保存 7 天后自动清理' },
    permanent: { title: '长期项目', hint: '不会过期，仅信任设备可删除' },
    devices: { title: '登录设备', hint: '移除后该设备需要重新登录' }
  };

  function element(id) {
    return document.getElementById(id);
  }

  function showError(id, message = '') {
    const target = element(id);
    if (target) target.textContent = message;
  }

  function flashButton(button, ok, labels = ['已完成', '失败']) {
    if (!button) return;
    const original = button.dataset.originalText || button.textContent;
    button.dataset.originalText = original;
    button.textContent = ok ? labels[0] : labels[1];
    button.classList.toggle('action-ok', ok);
    button.classList.toggle('action-error', !ok);
    window.setTimeout(() => {
      button.textContent = original;
      button.classList.remove('action-ok', 'action-error');
    }, 1200);
  }

  function setSyncStatus(stateName, message) {
    const target = element('syncStatus');
    if (!target) return;
    target.dataset.state = stateName;
    target.textContent = message;
  }

  function isTrusted() {
    return state.sessionMode === 'trusted';
  }

  function saveTargetIsPermanent() {
    if (!isTrusted()) return false;
    return document.querySelector('input[name="saveTarget"]:checked')?.value === 'permanent';
  }

  function clearStoredAuth() {
    sessionStorage?.removeItem('token');
    sessionStorage?.removeItem('sessionMode');
    localStorage?.removeItem('token');
    localStorage?.removeItem('sessionMode');
  }

  async function request(url, options = {}) {
    try {
      return await apiRequest(url, { token: state.token, fetchImpl, ...options });
    } catch (error) {
      if (error.status === 401) app.handleAuthFailure('登录已失效，请重新登录');
      throw error;
    }
  }

  function stopPolling() {
    if (state.refreshTimer) window.clearInterval(state.refreshTimer);
    state.refreshTimer = null;
  }

  function startPolling() {
    stopPolling();
    if (!state.token) return;
    state.refreshTimer = window.setInterval(app.loadClips, refreshIntervalMs);
  }

  // Polling a hidden tab only burns battery and server time; refresh once
  // as soon as the page becomes visible again instead.
  function onVisibilityChange() {
    if (!state.token) return;
    if (document.hidden) {
      stopPolling();
      setSyncStatus('idle', '已暂停同步');
    } else {
      app.loadClips();
      if (state.activeTab === 'devices') app.loadDevices();
      startPolling();
    }
  }

  function applySessionUi() {
    const trusted = isTrusted();
    const badge = element('sessionBadge');
    if (badge) {
      badge.textContent = trusted ? '信任设备' : state.sessionMode ? '临时登录' : '';
      badge.title = trusted ? '30 天内有效' : '2 小时内有效，关闭标签页后退出';
    }
    const devicesTab = element('tabDevices');
    if (devicesTab) devicesTab.hidden = !trusted;
    const saveTarget = element('saveTarget');
    if (saveTarget) saveTarget.hidden = !trusted;
    if (!trusted && state.activeTab === 'devices') selectTab('temp');
  }

  app.handleAuthFailure = message => {
    clearStoredAuth();
    state.token = null;
    if (state.uploadControl) {
      state.uploadControl.cancelled = true;
      try { state.uploadControl.abort?.(); } catch {}
    }
    state.sessionMode = null;
    state.clipsFingerprint = null;
    state.textById.clear();
    stopPolling();
    previewManager.reset();
    for (const id of ['tempList', 'permanentList', 'devicesList']) {
      const list = element(id);
      if (list) list.textContent = '';
    }
    showUploadPanel(false);
    showError('uploadError');
    selectTab('temp');
    applySessionUi();
    setSyncStatus('idle', '');
    element('appView')?.classList.remove('active');
    element('loginForm')?.classList.add('active');
    showError('loginError', message);
  };

  app.login = async () => {
    const username = element('loginUsername').value;
    const password = element('loginPassword').value;
    const mode = document.querySelector('input[name="loginMode"]:checked')?.value || 'temp';
    if (!username || !password) {
      showError('loginError', '请输入用户名和密码');
      return false;
    }
    const button = element('loginBtn');
    if (button) button.disabled = true;
    try {
      const data = await apiRequest('/api/login', {
        fetchImpl,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, mode, deviceName: window.navigator.userAgent.slice(0, 80) })
      });
      state.token = data.token;
      state.sessionMode = data.mode;
      clearStoredAuth();
      const storage = data.mode === 'trusted' ? localStorage : sessionStorage;
      storage?.setItem('token', data.token);
      storage?.setItem('sessionMode', data.mode);
      showError('loginError');
      element('loginPassword').value = '';
      app.loadApp();
      return true;
    } catch (error) {
      showError('loginError', error.message || '登录失败');
      return false;
    } finally {
      if (button) button.disabled = false;
    }
  };

  function sortNewestFirst(items) {
    return [...items].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  }

  app.renderClips = data => {
    if (![data.texts, data.files, data.permanent].every(Array.isArray)) {
      throw new Error('服务器返回的数据格式无效');
    }
    const fingerprint = JSON.stringify(data) + '|' + state.sessionMode;
    if (fingerprint === state.clipsFingerprint) return false;
    state.clipsFingerprint = fingerprint;
    state.textById = new Map(
      [...data.texts, ...data.permanent]
        .filter(item => item.type === 'text')
        .map(item => [String(item.id), item.content])
    );
    const temporary = sortNewestFirst([...data.texts, ...data.files]);
    const permanent = sortNewestFirst(data.permanent);
    previewManager.retain(new Set([...temporary, ...permanent].map(item => String(item.id))));
    element('tempList').innerHTML = temporary.length
      ? temporary.map(item => renderItemHtml(item, { sessionMode: state.sessionMode })).join('')
      : '<div class="empty">还没有临时项目。粘贴文字或拖入文件即可添加。</div>';
    element('permanentList').innerHTML = permanent.length
      ? permanent.map(item => renderItemHtml(item, { permanent: true, sessionMode: state.sessionMode })).join('')
      : `<div class="empty">${isTrusted() ? '还没有长期项目。在临时项目上点「转为长期」，或保存时选择「长期」。' : '还没有长期项目。'}</div>`;
    const tempCount = element('tempCount');
    if (tempCount) tempCount.textContent = String(temporary.length);
    const permanentCount = element('permanentCount');
    if (permanentCount) permanentCount.textContent = String(permanent.length);
    previewManager.observeAll(document.querySelectorAll('[data-preview-id]'));
    return true;
  };

  app.loadClips = async () => {
    if (!state.token) return false;
    try {
      app.renderClips(await request('/api/clips'));
      const now = new Date();
      const pad = number => String(number).padStart(2, '0');
      setSyncStatus('ok', `已同步 ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`);
      return true;
    } catch (error) {
      if (error.status !== 401) setSyncStatus('error', '同步失败，稍后自动重试');
      return false;
    }
  };

  app.loadDevices = async () => {
    if (!state.token || !isTrusted()) return false;
    const list = element('devicesList');
    try {
      const sessions = await request('/api/sessions');
      if (list) {
        list.innerHTML = sessions.length
          ? sessions.map(renderSessionHtml).join('')
          : '<div class="empty">没有其他登录设备。</div>';
      }
      return true;
    } catch (error) {
      if (error.status !== 401) showError('uploadError', error.message || '无法读取登录设备');
      return false;
    }
  };

  app.addText = async pastedContent => {
    const input = element('textInput');
    const button = element('textSaveBtn');
    const fromPaste = typeof pastedContent === 'string';
    const content = fromPaste ? pastedContent : input.value;
    if (!content.trim()) {
      if (!fromPaste) {
        flashButton(button, false, ['', '内容为空']);
        input.focus();
      }
      return false;
    }
    if (button) button.disabled = true;
    try {
      await request('/api/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, isPermanent: saveTargetIsPermanent() })
      });
      if (!fromPaste) input.value = '';
      showError('uploadError');
      await app.loadClips();
      flashButton(button, true, ['已保存', '失败']);
      return true;
    } catch (error) {
      if (error.status !== 401) showError('uploadError', error.message || '保存失败');
      flashButton(button, false, ['', '保存失败']);
      return false;
    } finally {
      if (button) button.disabled = false;
    }
  };

  function showUploadPanel(visible) {
    const panel = element('uploadPanel');
    if (panel) panel.hidden = !visible;
  }

  function setUploadPanelText(message) {
    const target = element('uploadPanelText');
    if (target) target.textContent = message;
  }

  function setUploadBusy(busy) {
    const zone = element('dropZone');
    if (zone) zone.setAttribute('aria-disabled', String(busy));
    const cancel = element('uploadCancelBtn');
    if (cancel) cancel.hidden = !busy;
    const close = element('uploadPanelClose');
    if (close) close.hidden = busy;
  }

  function createUploadRow(file) {
    const container = element('uploadRows');
    if (!container) return null;
    const row = document.createElement('div');
    row.className = 'upload-row';
    const head = document.createElement('div');
    head.className = 'upload-row-head';
    const name = document.createElement('span');
    name.className = 'upload-row-name';
    name.textContent = file.name || '未命名文件';
    name.title = file.name || '';
    const sizeInfo = document.createElement('span');
    sizeInfo.className = 'upload-row-size';
    sizeInfo.textContent = formatSize(file.size);
    head.append(name, sizeInfo);
    const bar = document.createElement('div');
    bar.className = 'upload-bar';
    const fill = document.createElement('div');
    fill.className = 'upload-bar-fill';
    bar.append(fill);
    const status = document.createElement('div');
    status.className = 'upload-row-status';
    status.textContent = '准备上传…';
    row.append(head, bar, status);
    container.append(row);

    const samples = [];
    return {
      report(loaded) {
        const now = Date.now();
        samples.push({ now, loaded });
        while (samples.length > 2 && now - samples[0].now > 6000) samples.shift();
        const first = samples[0];
        const elapsed = Math.max((now - first.now) / 1000, 0.25);
        const speed = Math.max((loaded - first.loaded) / elapsed, 0);
        const percent = file.size > 0 ? Math.min(100, Math.round((loaded / file.size) * 100)) : 100;
        fill.style.width = percent + '%';
        const eta = speed > 0 ? formatDuration((file.size - loaded) / speed) : '';
        status.textContent = percent + '% · ' + formatSize(loaded) + ' / ' + formatSize(file.size)
          + (speed > 0 ? ' · ' + formatSpeed(speed) : '')
          + (eta ? ' · 剩余 ' + eta : '');
      },
      retry(attempt, message) {
        row.classList.remove('upload-row-resumed');
        row.classList.add('upload-row-retry');
        status.textContent = (message || '连接中断') + '，正在重试（' + attempt + '/' + UPLOAD_TUNING.maxAttempts + '）…';
      },
      resumed(received) {
        row.classList.add('upload-row-resumed');
        status.textContent = '已从 ' + formatSize(received) + ' 处继续上传';
      },
      finish() {
        row.classList.remove('upload-row-retry');
        row.classList.remove('upload-row-resumed');
        row.classList.add('upload-row-done');
        fill.style.width = '100%';
        status.textContent = '上传完成';
      },
      fail(message) {
        row.classList.remove('upload-row-retry');
        row.classList.remove('upload-row-resumed');
        row.classList.add('upload-row-error');
        status.textContent = message || '上传失败';
      },
      cancel() {
        row.classList.remove('upload-row-retry');
        row.classList.remove('upload-row-resumed');
        row.classList.add('upload-row-error');
        status.textContent = '已取消';
      }
    };
  }

  function uploadXhr({ url, method = 'PUT', body, headers = {}, onProgress, control, stallTimeoutMs = UPLOAD_TUNING.stallTimeoutMs }) {
    return new Promise((resolve, reject) => {
      const xhr = new window.XMLHttpRequest();
      let settled = false;
      let stallTimer = null;
      let stalled = false;

      const clearStallTimer = () => {
        if (stallTimer) window.clearTimeout(stallTimer);
        stallTimer = null;
      };
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearStallTimer();
        if (control) control.detach();
        if (error) reject(error); else resolve(value);
      };
      const armStallTimer = () => {
        if (!stallTimeoutMs) return;
        clearStallTimer();
        stallTimer = window.setTimeout(() => {
          stalled = true;
          try { xhr.abort(); } catch {}
        }, stallTimeoutMs);
      };

      xhr.open(method, url, true);
      xhr.responseType = 'text';
      if (state.token) xhr.setRequestHeader('Authorization', 'Bearer ' + state.token);
      for (const [headerName, headerValue] of Object.entries(headers)) xhr.setRequestHeader(headerName, headerValue);

      xhr.upload?.addEventListener('progress', event => {
        if (!event.lengthComputable) return;
        armStallTimer();
        if (onProgress) onProgress(event.loaded, event.total);
      });
      xhr.addEventListener('load', () => {
        let payload = {};
        try { payload = JSON.parse(xhr.responseText || '{}') || {}; } catch {}
        if (xhr.status >= 200 && xhr.status < 300) { finish(null, payload); return; }
        if (xhr.status === 401) app.handleAuthFailure('登录已失效，请重新登录');
        const error = new Error(payload?.error || '请求失败（HTTP ' + xhr.status + '）');
        error.status = xhr.status;
        error.payload = payload;
        finish(error);
      });
      xhr.addEventListener('error', () => finish(Object.assign(new Error('网络连接中断'), { network: true })));
      xhr.addEventListener('timeout', () => finish(Object.assign(new Error('请求超时'), { network: true })));
      xhr.addEventListener('abort', () => {
        if (control?.cancelled) {
          finish(Object.assign(new Error('上传已取消'), { cancelled: true }));
          return;
        }
        finish(Object.assign(new Error(stalled ? '连接长时间无响应' : '上传中断'), { network: true, stalled }));
      });
      if (control) control.attach(xhr);
      armStallTimer();
      xhr.send(body);
    });
  }

  function uploadJson(url, { method = 'GET', body } = {}) {
    const headers = {};
    let payload = body;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    return apiRequest(url, { token: state.token, fetchImpl, method, headers, body: payload, responseType: 'json' })
      .catch(error => {
        if (error.status === 401) app.handleAuthFailure('登录已失效，请重新登录');
        throw error;
      });
  }

  async function uploadFileResumable(file, row, { isPermanent, control, onProgress }) {
    const initPayload = {
      name: file.name || '未命名文件',
      size: file.size,
      mime: file.type || 'application/octet-stream',
      fingerprint: [file.name, file.size, file.lastModified || 0].join('|'),
      isPermanent: Boolean(isPermanent)
    };
    const session = await uploadJson('/api/upload/init', { method: 'POST', body: initPayload });
    let uploadId = session.uploadId;
    control.uploadId = uploadId;
    let received = Math.max(0, Number(session.received) || 0);
    row?.report?.(received);
    if (received > 0) row?.resumed?.(received);
    let chunkSize = Math.min(Number(session.chunkSize) || UPLOAD_TUNING.defaultChunkSize, UPLOAD_TUNING.defaultChunkSize);
    const maxChunkSize = Math.max(chunkSize, Math.min(Number(session.maxChunkSize) || chunkSize, UPLOAD_TUNING.defaultChunkSize * 2));
    let attempts = 0;
    let stableChunks = 0;
    let restarted = false;

    const completeUpload = async () => {
      try {
        return await uploadJson('/api/upload/' + encodeURIComponent(uploadId) + '/complete', { method: 'POST' });
      } catch (error) {
        if (error.status !== 404) throw error;
        const clips = await uploadJson('/api/clips').catch(() => null);
        const expectedName = uploadDisplayName(file.name);
        const alreadyStored = Boolean(clips) && [...(clips.files || []), ...(clips.permanent || [])]
          .some(item => item.type === 'file' && item.size === file.size && uploadDisplayName(item.originalName) === expectedName);
        if (alreadyStored) return null;
        throw error;
      }
    };

    while (received < file.size) {
      if (control.cancelled) throw Object.assign(new Error('上传已取消'), { cancelled: true });
      const end = Math.min(received + chunkSize, file.size);
      const chunk = file.slice(received, end);
      try {
        const result = await uploadXhr({
          url: '/api/upload/' + encodeURIComponent(uploadId),
          method: 'PUT',
          headers: { 'X-Upload-Offset': String(received), 'Content-Type': 'application/octet-stream' },
          body: chunk,
          control,
          onProgress: loaded => {
            const uploadedBytes = received + loaded;
            row?.report?.(uploadedBytes);
            if (onProgress) onProgress(uploadedBytes);
          }
        });
        const nextReceived = Number(result?.received);
        received = Number.isFinite(nextReceived) ? nextReceived : end;
        row?.report?.(received);
        attempts = 0;
        stableChunks += 1;
        if (stableChunks >= 3 && chunkSize < maxChunkSize) {
          chunkSize = Math.min(chunkSize * 2, maxChunkSize);
          stableChunks = 0;
        }
      } catch (error) {
        if (error.cancelled) throw error;
        const serverReceived = Number(error.payload?.received);
        if (error.status === 409 && Number.isFinite(serverReceived)) {
          received = Math.max(0, serverReceived);
          attempts += 1;
          if (attempts > UPLOAD_TUNING.maxAttempts) throw new Error('上传状态无法同步，请重新上传');
          await sleep(200);
          continue;
        }
        if (error.status === 404 && !restarted) {
          restarted = true;
          const restartedSession = await uploadJson('/api/upload/init', { method: 'POST', body: initPayload });
          uploadId = restartedSession.uploadId;
          control.uploadId = uploadId;
          received = Math.max(0, Number(restartedSession.received) || 0);
          attempts = 0;
          continue;
        }
        if (!(error.network || error.status === 408 || error.status === 429 || error.status >= 500)) throw error;
        attempts += 1;
        if (attempts > UPLOAD_TUNING.maxAttempts) {
          throw new Error('网络不稳定，已重试 ' + UPLOAD_TUNING.maxAttempts + ' 次仍未成功，请检查网络后重试');
        }
        row?.retry?.(attempts, error.stalled ? '连接无响应' : '网络中断');
        await sleep(Math.min(UPLOAD_TUNING.retryBaseDelayMs * (2 ** (attempts - 1)), UPLOAD_TUNING.retryMaxDelayMs) + Math.random() * 400);
        chunkSize = Math.max(UPLOAD_TUNING.minChunkSize, Math.floor(chunkSize / 2));
        stableChunks = 0;
        try {
          const status = await uploadJson('/api/upload/' + encodeURIComponent(uploadId), { method: 'GET' });
          received = Math.max(0, Number(status.received) || 0);
        } catch {}
      }
    }
    return completeUpload();
  }

  async function uploadFilesFallback(items, isPermanent) {
    let succeeded = true;
    for (let index = 0; index < items.length; index += 1) {
      setUploadPanelText('正在上传 ' + (index + 1) + '/' + items.length);
      const form = new FormData();
      form.append('file', items[index]);
      form.append('isPermanent', String(Boolean(isPermanent)));
      try {
        await request('/api/file', { method: 'POST', body: form });
      } catch (error) {
        succeeded = false;
        if (error.status !== 401) showError('uploadError', error.message || '上传失败');
        break;
      }
    }
    return succeeded;
  }

  // Frees the server's staging copy after a cancel. The server answers 409
  // while it is still closing the aborted chunk request, so retry briefly.
  async function discardStagedUpload(uploadId) {
    for (let attempt = 0; attempt < 4 && uploadId && state.token; attempt += 1) {
      try {
        await uploadJson('/api/upload/' + encodeURIComponent(uploadId), { method: 'DELETE' });
        return;
      } catch (error) {
        if (error.status !== 409) return;
        await sleep(300 * (attempt + 1));
      }
    }
  }

  app.cancelUpload = () => {
    const control = state.uploadControl;
    if (!control || control.cancelled) return;
    control.cancelled = true;
    setUploadPanelText('正在取消…');
    if (control.abort) {
      try { control.abort(); } catch {}
    }
  };

  app.uploadFiles = async (files, isPermanent = saveTargetIsPermanent()) => {
    const items = Array.from(files || []).filter(Boolean);
    if (!items.length || !state.token) return false;
    if (state.uploadControl) {
      showError('uploadError', '已有文件正在上传，请等待完成或取消后再试');
      return false;
    }
    showError('uploadError');
    const supportsProgress = typeof window?.XMLHttpRequest === 'function';
    const control = {
      cancelled: false,
      abort: null,
      uploadId: null,
      attach(xhr) { control.abort = () => { try { xhr.abort(); } catch {} }; },
      detach() { control.abort = null; }
    };
    state.uploadControl = control;
    const totalBytes = items.reduce((sum, file) => sum + (Number(file.size) || 0), 0);
    let finishedBytes = 0;
    let completed = 0;
    let succeeded = true;
    let lastPanelUpdate = 0;
    const prefix = () => (items.length > 1 ? '正在上传 ' + (completed + 1) + '/' + items.length : '正在上传');
    const updatePanel = loaded => {
      const overall = totalBytes > 0 ? Math.min(100, Math.round(((finishedBytes + loaded) / totalBytes) * 100)) : 100;
      setUploadPanelText(prefix() + ' · ' + overall + '% · 共 ' + formatSize(totalBytes));
    };
    const updatePanelThrottled = loaded => {
      const now = Date.now();
      if (now - lastPanelUpdate < 300) return;
      lastPanelUpdate = now;
      updatePanel(loaded);
    };
    const rows = element('uploadRows');
    if (rows) rows.textContent = '';
    showUploadPanel(true);
    setUploadBusy(true);
    try {
      for (let index = 0; index < items.length; index += 1) {
        if (control.cancelled) { succeeded = false; break; }
        const file = items[index];
        control.uploadId = null;
        updatePanel(0);
        const row = supportsProgress ? createUploadRow(file) : null;
        try {
          if (supportsProgress) {
            await uploadFileResumable(file, row, { isPermanent, control, onProgress: updatePanelThrottled });
            row?.finish?.();
          } else if (!(await uploadFilesFallback([file], isPermanent))) {
            succeeded = false;
            break;
          }
          finishedBytes += Number(file.size) || 0;
          completed += 1;
          if (state.token) await app.loadClips();
        } catch (error) {
          succeeded = false;
          if (error.cancelled) {
            row?.cancel?.();
            discardStagedUpload(control.uploadId);
            break;
          }
          row?.fail?.(error.message || '上传失败');
          if (error.status !== 401) showError('uploadError', uploadDisplayName(file.name) + '：' + (error.message || '上传失败'));
          break;
        }
      }
      if (control.cancelled) setUploadPanelText('已取消上传');
      else if (succeeded) setUploadPanelText(items.length > 1 ? `已上传 ${items.length} 个文件` : '上传完成');
      else setUploadPanelText(`上传未完成（${completed}/${items.length}）`);
    } finally {
      state.uploadControl = null;
      setUploadBusy(false);
      const input = element('fileInput');
      if (input) input.value = '';
      if (succeeded && !control.cancelled) {
        window.setTimeout(() => { if (!state.uploadControl) showUploadPanel(false); }, 4000);
      }
    }
    return succeeded && !control.cancelled;
  };

  app.handlePaste = async event => {
    if (!state.token || state.pasteInFlight || isEditableTarget(event.target)) return;
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const files = Array.from(clipboard.files || []);
    const text = clipboard.getData('text/plain');
    if (!files.length && !text.trim()) return;
    event.preventDefault();
    state.pasteInFlight = true;
    try {
      if (files.length) {
        const namedFiles = files.map(file => file.name
          ? file
          : new File([file], clipboardFileName(file), { type: file.type, lastModified: file.lastModified }));
        await app.uploadFiles(namedFiles);
      } else {
        await app.addText(text);
      }
    } finally {
      state.pasteInFlight = false;
    }
  };

  async function copyImage(button) {
    if (!window.navigator.clipboard || !window.ClipboardItem) throw new Error('浏览器不支持复制图片');
    const pngPromise = request(`/api/file/${encodeURIComponent(button.dataset.id)}/download`, { responseType: 'blob' }).then(blob => new Promise((resolve, reject) => {
      const image = new window.Image();
      const url = window.URL.createObjectURL(blob);
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        window.URL.revokeObjectURL(url);
        canvas.toBlob(result => result ? resolve(result) : reject(new Error('图片转换失败')), 'image/png');
      };
      image.onerror = () => {
        window.URL.revokeObjectURL(url);
        reject(new Error('图片读取失败'));
      };
      image.src = url;
    }));
    await window.navigator.clipboard.write([new window.ClipboardItem({ 'image/png': pngPromise })]);
  }

  async function downloadFile(button) {
    const blob = await request(`/api/file/${encodeURIComponent(button.dataset.id)}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = button.dataset.name;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    // Revoking in the same tick cancels the download in Firefox and Safari.
    window.setTimeout(() => window.URL.revokeObjectURL(url), 60 * 1000);
  }

  async function handleAction(button) {
    const action = button.dataset.action;
    const labels = {
      copy: ['已复制', '复制失败'],
      'copy-image': ['已复制', '复制失败'],
      download: ['已开始', '下载失败'],
      permanent: ['已转为长期', '失败'],
      delete: ['已删除', '删除失败'],
      'revoke-session': ['已移除', '移除失败']
    }[action];
    try {
      if (action === 'copy') await window.navigator.clipboard.writeText(state.textById.get(button.dataset.id) ?? '');
      else if (action === 'copy-image') await copyImage(button);
      else if (action === 'download') await downloadFile(button);
      else if (action === 'delete') {
        if (!confirmImpl('删除这一项？此操作无法撤销。')) return;
        await request(`/api/clip/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
        await app.loadClips();
      } else if (action === 'permanent') {
        await request(`/api/clip/${encodeURIComponent(button.dataset.id)}/permanent`, { method: 'POST' });
        await app.loadClips();
      } else if (action === 'revoke-session') {
        if (!confirmImpl('移除这台设备的登录？')) return;
        await request(`/api/session/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
        await app.loadDevices();
      }
      if (button.isConnected) flashButton(button, true, labels);
    } catch (error) {
      if (error.status !== 401) showError('uploadError', error.message || '操作失败');
      if (button.isConnected) flashButton(button, false, labels);
    }
  }

  function selectTab(tabName) {
    if (tabName === 'devices' && !isTrusted()) tabName = 'temp';
    state.activeTab = tabName;
    document.querySelectorAll('.tab-btn').forEach(button => {
      const active = button.dataset.tab === tabName;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    const copy = TAB_COPY[tabName];
    const title = element('listTitle');
    if (title) title.textContent = copy.title;
    const hint = element('listHint');
    if (hint) hint.textContent = copy.hint;
    element('tempList').hidden = tabName !== 'temp';
    element('permanentList').hidden = tabName !== 'permanent';
    const devices = element('devicesList');
    if (devices) devices.hidden = tabName !== 'devices';
    // New items follow the list the user is looking at.
    if (tabName !== 'devices') {
      const target = document.querySelector(`input[name="saveTarget"][value="${tabName}"]`);
      if (target) target.checked = true;
    }
    if (tabName === 'devices' && state.token) app.loadDevices();
  }
  app.selectTab = selectTab;

  function openFilePicker() {
    if (state.uploadControl) return;
    element('fileInput')?.click();
  }

  function onClick(event) {
    const actionButton = event.target.closest('.item-btn');
    if (actionButton) {
      handleAction(actionButton);
      return;
    }
    if (event.target.closest('#textSaveBtn')) app.addText();
    else if (event.target.closest('#uploadCancelBtn')) app.cancelUpload();
    else if (event.target.closest('#uploadPanelClose')) showUploadPanel(false);
    else if (event.target.closest('#logoutBtn')) app.logout();
    else if (event.target.closest('.tab-btn')) selectTab(event.target.closest('.tab-btn').dataset.tab);
    else if (event.target.closest('#dropZone') && event.target !== element('fileInput')) openFilePicker();
  }

  function onKeyDown(event) {
    const target = event.target;
    if (target?.id === 'textInput' && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      app.addText();
    } else if (target?.id === 'dropZone' && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      openFilePicker();
    } else if (target?.classList?.contains('tab-btn') && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      const tabs = [...document.querySelectorAll('.tab-btn')].filter(tab => !tab.hidden);
      const index = tabs.indexOf(target);
      const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      if (next) {
        event.preventDefault();
        selectTab(next.dataset.tab);
        next.focus();
      }
    }
  }

  function draggingFiles(event) {
    return Boolean(state.token) && Array.from(event.dataTransfer?.types || []).includes('Files');
  }

  function onDragOver(event) {
    if (!draggingFiles(event)) return;
    event.preventDefault();
    document.body.classList.add('drag-over');
  }

  function onDragLeave(event) {
    if (!event.relatedTarget) document.body.classList.remove('drag-over');
  }

  function onDrop(event) {
    document.body.classList.remove('drag-over');
    if (!draggingFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer?.files?.length) app.uploadFiles(event.dataTransfer.files);
  }

  function onFileChange(event) {
    if (event.target.files?.length) app.uploadFiles(event.target.files);
  }

  app.setupInputHandlers = () => {
    if (state.handlersInstalled) return;
    state.handlersInstalled = true;
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    document.addEventListener('paste', app.handlePaste);
    document.addEventListener('visibilitychange', onVisibilityChange);
    element('fileInput')?.addEventListener('change', onFileChange);
    element('loginForm')?.addEventListener('submit', event => {
      event.preventDefault();
      app.login();
    });
  };

  app.loadApp = () => {
    element('loginForm').classList.remove('active');
    element('appView').classList.add('active');
    app.setupInputHandlers();
    applySessionUi();
    selectTab(state.activeTab);
    setSyncStatus('idle', '正在同步…');
    app.loadClips();
    startPolling();
  };

  app.logout = async () => {
    if (!confirmImpl('退出登录？')) return;
    try { await request('/api/logout', { method: 'POST' }); } catch {}
    app.handleAuthFailure('');
    element('loginUsername').value = '';
    element('loginPassword').value = '';
  };

  app.start = () => {
    app.setupInputHandlers();
    if (state.token) app.loadApp();
  };
  app.previewManager = previewManager;
  app.state = state;
  return app;
}
