/**
 * The access-key prompt page.
 *
 * Served instead of a bare 401 body when a browser reaches the SPA entry
 * without a usable key. It is a single self-contained document — no SPA
 * assets, no JavaScript — so it renders before any authentication exists and
 * still works with scripting disabled. The form is a plain `GET` back to the
 * entry path, so submitting it produces exactly the `?apiKey=…` request the
 * gate already handles.
 *
 * 访问密钥提示页。
 *
 * 当浏览器未携带可用密钥访问 SPA 入口时，用它替代裸 401 正文。页面是单个
 * 自包含文档——不依赖 SPA 资源、不含 JavaScript——因此在任何认证存在之前即可
 * 渲染，禁用脚本时依然可用。表单是以 `GET` 回投入口路径的纯表单，提交后产生的
 * 正是门禁本就处理的 `?apiKey=…` 请求。
 * @module src/key-page
 */

/** Render the light/dark design tokens, matching the dsh Web shell palette. 渲染亮/暗设计令牌，与 dsh Web 外壳配色一致。 */
function pageTokens(): string {
  return `  :root {
    color-scheme: light dark;
    --bg: #fff; --panel: #fff; --text: #0f1115; --text-dim: #5f6368;
    --border: #e8eaed; --field-bg: #f9fafb;
    --accent: #1c00cf; --accent-text: #fff; --danger: #c5221f;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #151517; --panel: #202124; --text: #e8eaed; --text-dim: #9aa0a6;
      --border: #3c4043; --field-bg: #2a2b2f;
      --accent: #99c8ff; --accent-text: #0f1115; --danger: #f28b82;
    }
  }
`
}

/** Render the page scaffold and the card rules. 渲染页面骨架与卡片规则。 */
function pageScaffold(): string {
  return `  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0; display: grid; place-items: center;
    background: var(--bg); color: var(--text);
    font-family: 'Montserrat', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
    font-size: 14px; line-height: 1.5; -webkit-font-smoothing: antialiased;
  }
  main { width: min(380px, 92vw); }
  .card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 32px 28px 28px; }
  .brand { display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; }
  .brand h1 { font-size: 18px; font-weight: 700; letter-spacing: .01em; margin: 0; }
  .brand small { color: var(--text-dim); font-size: 12px; }
  .hint { color: var(--text-dim); font-size: 12px; margin: 0 0 24px; }
`
}

/** Render the field, button and footer rules. 渲染字段、按钮与页脚规则。 */
function pageControls(): string {
  return `  label { display: grid; gap: 6px; font-size: 12px; color: var(--text-dim); }
  input {
    font: inherit; color: var(--text); background: var(--field-bg);
    border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px;
    outline: none; width: 100%; transition: border-color .15s ease;
  }
  input:focus { border-color: var(--accent); }
  input::placeholder { color: var(--text-dim); opacity: .7; }
  button {
    font: inherit; font-weight: 600; width: 100%; padding: 10px 12px; margin-top: 16px;
    border-radius: 8px; border: 1px solid transparent; cursor: pointer;
    background: var(--accent); color: var(--accent-text); transition: opacity .15s ease;
  }
  button:hover { opacity: .9; }
  .error { color: var(--danger); font-size: 12px; min-height: 18px; margin: 12px 0 0; text-align: center; }
  .note { color: var(--text-dim); font-size: 12px; margin: 12px 0 0; text-align: center; }
  footer { text-align: center; color: var(--text-dim); font-size: 11px; margin-top: 16px; }
`
}

/**
 * Render the status line under the form.
 *
 * `expired` covers the case that actually strands people: the browser still
 * carries an old `?token=` link or a stale `dsh-auth-*` cookie from a previous
 * process, so the official check refuses and the user needs to know the key is
 * still the way in. One line per condition, never saying what the key is.
 *
 * 渲染表单下方的状态行。
 *
 * `expired` 对应最容易把人困住的情形：浏览器仍带着上个进程的旧 `?token=` 链接或
 * 过期 `dsh-auth-*` Cookie，官方校验因此拒绝；用户需要知道密钥依然是进入方式。
 * 每种情形一句话，绝不透露密钥本身。
 * @param failed - a supplied key was refused. 提交的密钥被拒。
 * @param expired - a stale token or cookie was refused. 旧 token 或 Cookie 被拒。
 * @returns the status element text. 状态元素文本。
 */
function pageError(failed: boolean, expired: boolean): string {
  if (failed) {
    return '<p class="error" role="alert">Incorrect access key, please try again / 密钥不正确，请重试</p>'
  }
  if (expired) {
    return '<p class="note" role="status">Your previous session expired. Enter the access key to continue / 之前的会话已失效，请输入访问密钥继续</p>'
  }
  return '<p class="error" role="alert"></p>'
}

/**
 * Render the whole page.
 *
 * The field is a password input with autocomplete off: the key is a secret, and
 * the form deliberately never echoes it back into the document.
 *
 * 渲染整个页面。
 *
 * 输入框为关闭自动完成的密码输入：密钥是秘密，且表单刻意绝不把它回显进文档。
 * @param options - which status line the page shows. 页面显示哪一行状态。
 * @returns the complete HTML document. 完整 HTML 文档。
 */
export function renderKeyPage(options: { readonly failed: boolean, readonly expired?: boolean }): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>dsh Web · Access key / 访问密钥</title>
<style>
${pageTokens()}${pageScaffold()}${pageControls()}</style>
</head>
<body>
<main>
  <section class="card">
    <div class="brand"><h1>dsh Web</h1><small>DeepSeek Harness</small></div>
    <p class="hint">Enter the access key to continue / 输入访问密钥以继续</p>
    <form method="get" action="/">
      <label>Access key / 访问密钥
        <input name="apiKey" type="password" required autofocus spellcheck="false"
               autocapitalize="off" autocomplete="off" placeholder="dsh_••••••••••••">
      </label>
      <button type="submit">Continue / 继续</button>
    </form>
${pageError(options.failed, options.expired === true)}  </section>
  <footer>DeepSeek Harness</footer>
</main>
</body>
</html>
`
}
