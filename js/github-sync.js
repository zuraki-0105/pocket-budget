/**
 * GitHub 非公開リポジトリ自動バックアップ・復元モジュール（v2.3.0）
 * - すべてブラウザから直接 GitHub REST API（Contents API）へ通信（バックエンド不要）
 * - トークンや設定はこの端末の localStorage のみに保存し、バックアップJSONには絶対に含めない
 * - Public（公開）リポジトリへの誤保存を防止し、Private（非公開）リポジトリのみ許可する
 */

const GITHUB_CONFIG_STORAGE_KEY = 'kakeibo_github_sync_config';
const GITHUB_STATE_STORAGE_KEY = 'kakeibo_github_sync_state';
const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_API_VERSION = '2022-11-28';

const DEFAULT_BRANCH = 'main';
const DEFAULT_PATH = 'backup.json';
const GITHUB_FETCH_TIMEOUT_MS = 20000;

/**
 * 保存済みの GitHub 連携設定を読み込む
 * @returns {{ owner: string, repo: string, branch: string, path: string, token: string, autoSync: boolean } | null}
 */
export function getGithubSyncConfig() {
  try {
    const raw = localStorage.getItem(GITHUB_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.owner || !parsed.repo || !parsed.token) return null;
    return {
      owner: String(parsed.owner).trim(),
      repo: String(parsed.repo).trim(),
      branch: String(parsed.branch || DEFAULT_BRANCH).trim() || DEFAULT_BRANCH,
      path: normalizeRepoFilePath(parsed.path || DEFAULT_PATH),
      token: String(parsed.token).trim(),
      autoSync: Boolean(parsed.autoSync),
    };
  } catch {
    return null;
  }
}

/**
 * GitHub 連携設定を保存する
 */
export function saveGithubSyncConfig(config) {
  const clean = {
    owner: String(config.owner || '').trim(),
    repo: String(config.repo || '').trim(),
    branch: String(config.branch || DEFAULT_BRANCH).trim() || DEFAULT_BRANCH,
    path: normalizeRepoFilePath(config.path || DEFAULT_PATH),
    token: String(config.token || '').trim(),
    autoSync: Boolean(config.autoSync),
  };
  try {
    localStorage.setItem(GITHUB_CONFIG_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    throw new Error('端末のストレージ制限により設定を保存できませんでした。');
  }
  return clean;
}

/**
 * GitHub 連携設定と同期状態を完全に解除する
 */
export function clearGithubSyncConfig() {
  try {
    localStorage.removeItem(GITHUB_CONFIG_STORAGE_KEY);
    localStorage.removeItem(GITHUB_STATE_STORAGE_KEY);
  } catch {
    // ストレージ制限時は無音スキップ
  }
}

/**
 * 同期状態（最終同期日時・最終同期SHA・未同期フラグ・最終エラー）を取得
 */
export function getGithubSyncState() {
  try {
    const raw = localStorage.getItem(GITHUB_STATE_STORAGE_KEY);
    if (!raw) {
      return { lastSyncedAt: null, lastSyncedSha: null, dirty: false, lastError: '' };
    }
    const parsed = JSON.parse(raw);
    return {
      lastSyncedAt: typeof parsed?.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      lastSyncedSha: typeof parsed?.lastSyncedSha === 'string' ? parsed.lastSyncedSha : null,
      dirty: Boolean(parsed?.dirty),
      lastError: typeof parsed?.lastError === 'string' ? parsed.lastError : '',
    };
  } catch {
    return { lastSyncedAt: null, lastSyncedSha: null, dirty: false, lastError: '' };
  }
}

/**
 * 同期状態を部分更新して保存
 */
export function updateGithubSyncState(patch) {
  const next = { ...getGithubSyncState(), ...patch };
  try {
    localStorage.setItem(GITHUB_STATE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ストレージ制限時は無音スキップ
  }
  return next;
}

/**
 * リポジトリ入力（`owner/repo` または GitHub URL）をパース・検証する
 * @param {string} raw
 * @returns {{ ok: true, owner: string, repo: string } | { ok: false, error: string }}
 */
export function parseRepoInput(raw) {
  let str = String(raw ?? '').trim();
  if (!str) {
    return { ok: false, error: 'リポジトリを「ユーザー名/リポジトリ名」形式で入力してください。' };
  }
  str = str
    .replace(/[?#].*$/, '')
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/^github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const parts = str.split('/').filter(Boolean);
  if (parts.length < 2) {
    return { ok: false, error: 'リポジトリは「ユーザー名/リポジトリ名」形式で入力してください。' };
  }
  const [owner, repo] = parts;
  const validName = /^[A-Za-z0-9._-]+$/;
  if (!validName.test(owner) || !validName.test(repo)) {
    return { ok: false, error: 'リポジトリ名に無効な文字が含まれています。' };
  }
  return { ok: true, owner, repo };
}

/**
 * 保存先ファイルパスを正規化する
 */
export function normalizeRepoFilePath(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '');
  return cleaned || DEFAULT_PATH;
}

/**
 * ファイルパスの妥当性を検証
 */
export function validateRepoFilePath(raw) {
  const path = normalizeRepoFilePath(raw);
  if (path.includes('..') || /[\0\r\n?#%]/.test(path)) {
    return { ok: false, error: 'ファイルパスに無効な文字（.. や記号）が含まれています。' };
  }
  return { ok: true, path };
}

/**
 * UTF-8 文字列を安全に Base64 エンコード（日本語・大容量対応）
 */
function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Base64 文字列を安全に UTF-8 デコード
 */
function base64ToUtf8(base64) {
  const cleaned = String(base64 || '').replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * リポジトリ内のファイルパスをURLエンコード（スラッシュは区切りとして保持）
 */
function encodeContentsPath(path) {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function buildHeaders(token, hasJsonBody = false) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': GITHUB_API_VERSION,
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function createGithubApiError(res) {
  let apiMsg = '';
  let apiErrors = [];
  try {
    const body = await res.json();
    if (body && typeof body.message === 'string') {
      apiMsg = body.message;
    }
    if (body && Array.isArray(body.errors)) {
      apiErrors = body.errors;
    }
  } catch {
    // JSON解析不可時はステータスのみで判定
  }

  const isTooLarge =
    apiErrors.some((e) => e?.code === 'too_large') || /too large/i.test(apiMsg);
  const isRateLimit = res.status === 429 || /rate limit/i.test(apiMsg);

  let message;
  if (res.status === 401) {
    message = 'トークンが無効または有効期限切れです。GitHub で新しいトークンを発行してください。';
  } else if (res.status === 429) {
    const retryAfter = res.headers?.get?.('Retry-After');
    const waitHint = retryAfter ? `（約${retryAfter}秒後）` : '';
    message = `GitHub API の回数制限に達しました${waitHint}。少し時間をおいて再試行してください。`;
  } else if (res.status === 403) {
    if (isTooLarge) {
      message = 'バックアップファイルが GitHub API のサイズ上限を超えています。';
    } else if (isRateLimit) {
      message = 'GitHub API の一時的な回数制限に達しました。少し時間をおいて再試行してください。';
    } else {
      message = 'リポジトリへのアクセス権限がありません。トークンに「Contents: Read and write」権限があるか確認してください。';
    }
  } else if (res.status === 404) {
    message = 'リポジトリ、ブランチ、またはファイルが見つかりません。入力内容とトークンの対象リポジトリを確認してください。';
  } else if (res.status === 409) {
    message = '別の更新と競合しました。最新データを確認してください。';
  } else if (res.status === 422) {
    message = `保存リクエストが拒否されました（${apiMsg || 'ブランチ名やパスを確認してください'}）。`;
  } else {
    message = apiMsg
      ? `GitHub API エラー（HTTP ${res.status}）: ${apiMsg}`
      : `GitHub との通信に失敗しました（HTTP ${res.status}）。`;
  }

  const err = new Error(message);
  err.status = res.status;
  if (res.status === 401 || (res.status === 403 && !isRateLimit && !isTooLarge)) {
    err.isAuthError = true;
  }
  return err;
}

async function githubFetch(url, options = {}) {
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), GITHUB_FETCH_TIMEOUT_MS)
    : null;
  let res;
  try {
    res = await fetch(url, {
      ...options,
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (cause) {
    const isTimeout = Boolean(cause && cause.name === 'AbortError');
    const err = new Error(
      isTimeout
        ? 'GitHub との通信がタイムアウトしました。通信環境を確認して再試行してください。'
        : 'ネットワークに接続できませんでした。通信状況を確認してください。'
    );
    err.isNetworkError = true;
    err.isTimeout = isTimeout;
    throw err;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
  return res;
}

/**
 * リポジトリ情報を検証（Private 必須チェック・書き込み権限チェック）
 */
async function verifyPrivateRepository(config) {
  const repoUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const repoRes = await githubFetch(repoUrl, {
    method: 'GET',
    headers: buildHeaders(config.token),
  });

  if (!repoRes.ok) {
    throw await createGithubApiError(repoRes);
  }

  const repoInfo = await repoRes.json();

  // 家計簿データの誤公開を防ぐため、Public リポジトリは明確に拒否
  if (repoInfo.private !== true) {
    const err = new Error(
      'このリポジトリは公開（Public）設定になっています。家計簿データの流出を防ぐため、必ず非公開（Private）リポジトリを指定してください。'
    );
    err.isPublicRepoError = true;
    err.isAuthError = true;
    throw err;
  }

  if (repoInfo.permissions && repoInfo.permissions.push === false) {
    const err = new Error(
      'このトークンにはリポジトリへの書き込み権限がありません。「Contents: Read and write」権限を付与してください。'
    );
    err.isAuthError = true;
    throw err;
  }

  return repoInfo;
}

/**
 * 指定ブランチの存在を確認（未作成ブランチでの接続成功誤認を防止）
 */
async function verifyBranchExists(config, branch, defaultBranch) {
  const branchUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/branches/${encodeURIComponent(branch)}`;
  const res = await githubFetch(branchUrl, {
    method: 'GET',
    headers: buildHeaders(config.token),
  });
  if (res.ok) return;
  if (res.status === 404) {
    // 初期コミット前の空リポジトリでデフォルトブランチ名のみ一致する場合は案内付きエラー
    const hint =
      defaultBranch && branch !== defaultBranch
        ? `（このリポジトリの既定ブランチは「${defaultBranch}」です）`
        : '（リポジトリ作成時に README を追加するか、初回コミットを作成してください）';
    const err = new Error(`ブランチ「${branch}」が見つかりません。${hint}`);
    err.status = 404;
    throw err;
  }
  throw await createGithubApiError(res);
}

/**
 * 既存バックアップファイルのメタ情報（存在有無・sha・サイズ）を取得
 */
async function fetchRemoteFileMeta(config) {
  const encodedPath = encodeContentsPath(config.path);
  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(config.branch)}`;
  const res = await githubFetch(url, {
    method: 'GET',
    headers: buildHeaders(config.token),
  });

  if (res.status === 404) {
    return { exists: false, sha: null, content: null, size: 0 };
  }
  if (!res.ok) {
    throw await createGithubApiError(res);
  }
  const data = await res.json();
  if (Array.isArray(data) || data.type !== 'file') {
    throw new Error('指定されたパスはファイルではなくフォルダです。ファイル名（例: backup.json）を指定してください。');
  }
  return {
    exists: true,
    sha: data.sha || null,
    content: typeof data.content === 'string' ? data.content : null,
    encoding: data.encoding || '',
    size: Number(data.size) || 0,
  };
}

/**
 * GitHub 接続テスト（リポジトリ存在確認・Private必須チェック・既存ファイル確認）
 */
export async function testGithubConnection(config) {
  const repoInfo = await verifyPrivateRepository(config);
  const defaultBranch = repoInfo.default_branch || DEFAULT_BRANCH;
  const resolvedBranch = String(config.branch || '').trim() || defaultBranch;

  await verifyBranchExists(config, resolvedBranch, defaultBranch);

  const checkConfig = { ...config, branch: resolvedBranch };
  const fileMeta = await fetchRemoteFileMeta(checkConfig);

  return {
    fullName: repoInfo.full_name || `${config.owner}/${config.repo}`,
    defaultBranch,
    branch: resolvedBranch,
    fileExists: fileMeta.exists,
    fileSha: fileMeta.sha || null,
    fileSize: fileMeta.size,
  };
}

/**
 * 対象ファイルの最新コミット日時（ISO文字列）を取得する（補助情報のため失敗時は null）
 */
async function fetchLatestCommitDate(config) {
  try {
    const url =
      `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/commits` +
      `?path=${encodeURIComponent(config.path)}&sha=${encodeURIComponent(config.branch)}&per_page=1`;
    const res = await githubFetch(url, {
      method: 'GET',
      headers: buildHeaders(config.token),
    });
    if (!res.ok) return null;
    const commits = await res.json();
    if (!Array.isArray(commits) || !commits.length) return null;
    const iso =
      commits[0]?.commit?.committer?.date ||
      commits[0]?.commit?.author?.date ||
      null;
    return typeof iso === 'string' ? iso : null;
  } catch {
    return null;
  }
}

/**
 * GitHub 上にこの端末でまだ取り込んでいない新しいバックアップがあるか確認する
 * - まず Contents API でファイル SHA を比較（一致すれば 1 リクエストのみで完了）
 * - SHA が未記録または異なる場合のみ最新コミット日時も取得して判定する
 */
export async function checkRemoteGithubBackup(config, { knownSha = null, lastSyncedAt = null } = {}) {
  const meta = await fetchRemoteFileMeta(config);
  if (!meta.exists || !meta.sha) {
    return {
      exists: false,
      sha: null,
      size: 0,
      hasUpdate: false,
      updatedAt: null,
      shouldAdoptSha: false,
    };
  }

  if (knownSha && meta.sha === knownSha) {
    return {
      exists: true,
      sha: meta.sha,
      size: meta.size,
      hasUpdate: false,
      updatedAt: null,
      shouldAdoptSha: false,
    };
  }

  const updatedAt = await fetchLatestCommitDate(config);

  // 旧バージョンからの移行直後（SHA 未保存だが最終同期日時あり）の誤通知防止：
  // リモートの最終コミット日時がローカル最終同期日時以前（±15秒許容）なら同期済みとみなす
  if (!knownSha && lastSyncedAt && updatedAt) {
    const remoteMs = Date.parse(updatedAt);
    const localMs = Date.parse(lastSyncedAt);
    if (Number.isFinite(remoteMs) && Number.isFinite(localMs) && remoteMs <= localMs + 15000) {
      return {
        exists: true,
        sha: meta.sha,
        size: meta.size,
        hasUpdate: false,
        updatedAt,
        shouldAdoptSha: true,
      };
    }
  }

  return {
    exists: true,
    sha: meta.sha,
    size: meta.size,
    hasUpdate: true,
    updatedAt,
    shouldAdoptSha: false,
  };
}

/**
 * バックアップJSON文字列を GitHub 上の同一ファイルへ上書き保存（PUT）
 * - 送信前に必ずリポジトリが Private のままか再検証する
 * - 楽観的ロック：forceOverwrite が false のとき、リモート SHA が expectedSha と異なれば上書きせず競合エラーを返す
 */
export async function uploadBackupToGithub(
  config,
  jsonText,
  { commitMessage, expectedSha = null, forceOverwrite = false } = {}
) {
  await verifyPrivateRepository(config);

  const encodedPath = encodeContentsPath(config.path);
  const putUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${encodedPath}`;
  const encodedContent = utf8ToBase64(jsonText);
  const nowLabel = new Date().toLocaleString('ja-JP', { hour12: false });
  const message = commitMessage || `chore(backup): update kakeibo backup (${nowLabel})`;

  const maxAttempts = forceOverwrite ? 2 : 1;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const meta = await fetchRemoteFileMeta(config);

    if (!forceOverwrite && meta.exists && meta.sha) {
      if (!expectedSha || meta.sha !== expectedSha) {
        const updatedAt = await fetchLatestCommitDate(config);
        const err = new Error(
          'GitHub 上のバックアップが別の端末などから更新されているため、上書きを中止しました。'
        );
        err.isConflict = true;
        err.remoteSha = meta.sha;
        err.remoteSize = meta.size || 0;
        err.remoteUpdatedAt = updatedAt;
        throw err;
      }
    }

    const body = {
      message,
      content: encodedContent,
      branch: config.branch,
    };
    if (meta.exists && meta.sha) {
      body.sha = meta.sha;
    }

    const res = await githubFetch(putUrl, {
      method: 'PUT',
      headers: buildHeaders(config.token, true),
      body: JSON.stringify(body),
    });

    if (res.status === 409) {
      if (forceOverwrite && attempt === 0) {
        continue;
      }
      const latestMeta = await fetchRemoteFileMeta(config).catch(() => null);
      const updatedAt = await fetchLatestCommitDate(config);
      const err = new Error(
        'GitHub 上のバックアップが別の更新と競合したため、上書きを中止しました。'
      );
      err.status = 409;
      err.isConflict = true;
      err.remoteSha = latestMeta?.sha || null;
      err.remoteSize = latestMeta?.size || 0;
      err.remoteUpdatedAt = updatedAt;
      throw err;
    }

    if (!res.ok) {
      throw await createGithubApiError(res);
    }

    const result = await res.json();
    const syncedAt = new Date().toISOString();
    return {
      syncedAt,
      sha: result?.content?.sha || null,
      commitSha: result?.commit?.sha || null,
    };
  }

  throw new Error('別の更新と競合したため保存できませんでした。再度お試しください。');
}

/**
 * GitHub 上のバックアップファイル（JSON文字列）を取得する
 * - 1MB 超のファイルは Git Blob API へ自動フォールバックする
 */
export async function downloadBackupFromGithub(config) {
  const meta = await fetchRemoteFileMeta(config);
  if (!meta.exists || !meta.sha) {
    throw new Error(
      `GitHub 上にバックアップファイル（${config.path}）が見つかりません。先にバックアップを保存してください。`
    );
  }

  if (meta.content && meta.encoding === 'base64') {
    return {
      jsonText: base64ToUtf8(meta.content),
      sha: meta.sha,
      size: meta.size,
    };
  }

  // 1MB 超のファイルなど Contents API で本文が省略された場合は Git Blob API から取得
  const blobUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/git/blobs/${encodeURIComponent(meta.sha)}`;
  const blobRes = await githubFetch(blobUrl, {
    method: 'GET',
    headers: buildHeaders(config.token),
  });
  if (!blobRes.ok) {
    throw await createGithubApiError(blobRes);
  }
  const blobData = await blobRes.json();
  if (!blobData || typeof blobData.content !== 'string') {
    throw new Error('GitHub からバックアップデータを取得できませんでした。');
  }
  return {
    jsonText: base64ToUtf8(blobData.content),
    sha: meta.sha,
    size: Number(blobData.size) || meta.size,
  };
}
