// dsh-opencode-go-quota-settings — browser half.
//
// Registers a `settings.section` page (Settings → OpenCode GO) that shows the
// three OpenCode GO quota windows (5 h / weekly / monthly) from the host's
// same-origin proxy route. Stored API keys are never returned to the browser.
// This fork registers no sidebar widget: the quota lives in Settings,
// next to the Command Code / Codex account pages.
//
// Hand-authored client bundle in the DSH module-loader factory format:
// `window.__ModuleLoader__.load({ id, factory })`. The factory receives the
// shell module table, so only externalized modules (react / react/jsx-runtime)
// may be required.
window.__ModuleLoader__.load({
	id: "dsh-opencode-go-quota-settings",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const react = require("react");
		const jsxRuntime = require("react/jsx-runtime");
		const jsx = jsxRuntime.jsx;
		const jsxs = jsxRuntime.jsxs;

		const NS = "dsh-opencode-go-quota-settings";
		const ROUTE = "/dsh-opencode-go-quota-settings/usage";
		const VALIDATE_KEY_ROUTE = "/dsh-opencode-go-quota-settings/validate-key";
		const MODEL_ROUTE = "opencode-go";
		const MODELS_ROUTE = "/dsh-opencode-go-quota-settings/models";
		const DEFAULT_BASE_URL = "https://opencode.ai/inference/go";
		const REFRESH_OPTIONS = [30_000, 60_000, 120_000, 300_000];
		const CACHE_OPTIONS = [0, 15_000, 30_000, 60_000, 300_000];
		const MODELS_CACHE_OPTIONS = [60_000, 300_000, 900_000, 1_800_000];
		const TIMEOUT_OPTIONS = [5_000, 10_000, 20_000, 30_000, 60_000];

		/**
		 * A freshly started engine can answer "no API key" for a moment while its
		 * credential store warms up. Retry that answer before showing it, so the
		 * settings page does not claim the key is missing right after a restart.
		 */
		function looksLikeWarmup(message) {
			return /API key|API 密钥|密钥/i.test(String(message));
		}

		/** Fetch JSON, retrying warm-up "missing key" answers a couple of times. */
		async function fetchJson(url, attempts = 3) {
			let last = null;
			for (let attempt = 0; attempt < attempts; attempt++) {
				if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 1200 * attempt));
				try {
					const res = await fetch(url, { cache: "no-store" });
					const body = await res.json().catch(() => null);
					last = { ok: res.ok && body !== null && !body.error, body, status: res.status };
					if (last.ok || !looksLikeWarmup(body && body.error)) return last;
				} catch (cause) {
					return { ok: false, body: null, status: 0, error: cause };
				}
			}
			return last;
		}

		// ── styles (injected once) ───────────────────────────────────────────
		const CSS_ID = "dsh-opencode-go-quota-settings/settings.css";
		if (typeof document !== "undefined" && document.querySelector('style[data-plugin-css="' + CSS_ID + '"]') === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-opencode-go-quota-settings";
			tag.dataset.pluginCss = CSS_ID;
			tag.textContent = [
				".ocgq{box-sizing:border-box;display:flex;flex-direction:column;gap:10px;max-width:820px;min-width:0}",
				".ocgq-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}",
				".ocgq-title{margin:0;font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary)}",
				".ocgq-sub{margin:2px 0 0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);max-width:560px}",
				".ocgq-actions{display:flex;align-items:center;gap:10px;flex:none}",
				".ocgq-updated{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}",
				".ocgq-btn{appearance:none;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;padding:4px 12px;border-radius:8px}",
				".ocgq-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".ocgq-btn:disabled{cursor:default;opacity:.55}",
				".ocgq-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}",
				".ocgq-card{box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:9px 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);min-width:0}",
				".ocgq-card-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}",
				".ocgq-name{font-size:13px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary)}",
				".ocgq-hint{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}",
				".ocgq-value{display:flex;align-items:baseline;gap:6px}",
				".ocgq-value b{font-size:22px;line-height:26px;font-weight:600;letter-spacing:-.02em;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}",
				".ocgq-value span{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}",
				".ocgq-track{box-sizing:border-box;width:100%;height:6px;border-radius:3px;overflow:hidden;background:var(--dsw-alias-border-l2)}",
				".ocgq-fill{height:100%;border-radius:3px;transition:width .4s ease,background-color .2s ease}",
				".ocgq-meta{display:flex;flex-direction:column;align-items:flex-start;gap:2px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}",
				".ocgq-reset{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}",
				".ocgq-error{box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:14px 16px;border:1px solid var(--dsw-alias-state-error-secondary);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}",
				".ocgq-error b{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary)}",
				".ocgq-error span{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}",
				".ocgq-skeleton{height:132px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-skeleton)}",
				".ocgq-key{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}",
				".ocgq-key-title{font-size:13px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary)}",
				".ocgq-badge{font-size:11px;line-height:16px;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2)}",
				".ocgq-key-sub{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);max-width:620px}",
				".ocgq-key-meta{margin:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}",
				".ocgq-key-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;margin-top:2px}",
				".ocgq-input{box-sizing:border-box;flex:1 1 220px;min-width:0;height:32px;min-height:32px;max-height:32px;padding:4px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:20px}",
				".ocgq-input:focus{outline:1px solid var(--dsw-alias-state-success-primary);outline-offset:1px}",
				".ocgq-input:disabled{opacity:.6}",
				".ocgq-field .ocgq-input{flex:0 0 auto;width:100%}",
				".ocgq-key-save{flex:none}",
				".ocgq-key-error,.ocgq-key-ok{margin:0;font-size:11px;line-height:16px;overflow-wrap:anywhere}",
				".ocgq-key-error{color:var(--dsw-alias-state-error-primary)}",
				".ocgq-key-ok{color:var(--dsw-alias-state-success-primary)}",
				".ocgq-sec{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);min-width:0}",
				".ocgq-sec-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}",
				".ocgq-sec-title{margin:0;font-size:13px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary)}",
				".ocgq-sec-sub{margin:3px 0 0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);max-width:620px}",
				".ocgq-sec-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:none}",
				".ocgq-sec-meta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}",
				".ocgq-tag{display:inline-flex;align-items:center;font-size:10px;line-height:14px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}",
				".ocgq-tag-free{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-secondary)}",
				".ocgq-tag-warn{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-secondary)}",
				".ocgq-linkrow{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:2px}",
				".ocgq-link{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;text-decoration:underline;text-underline-offset:2px}",
				".ocgq-link:hover{color:var(--dsw-alias-label-primary)}",
				".ocgq-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}",
				".ocgq-chips{display:flex;gap:6px;flex-wrap:wrap}",
				".ocgq-chip{appearance:none;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;padding:2px 10px;border-radius:999px}",
				".ocgq-chip[data-active=true]{border-color:var(--dsw-alias-state-success-secondary);color:var(--dsw-alias-state-success-primary)}",
				".ocgq-toggle{appearance:none;cursor:pointer;flex:none;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;padding:2px 10px;border-radius:999px;min-width:48px}",
				".ocgq-toggle[data-on=true]{border-color:var(--dsw-alias-state-success-secondary);color:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-bg-layer-2)}",
				".ocgq-toggle:disabled{opacity:.45;cursor:default}",
				".ocgq-model[data-enabled=false]{opacity:.5}",
				".ocgq-model-title{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}",
				".ocgq-model-list{max-height:min(48vh,420px)}",
				".ocgq-btn-primary{border-color:var(--dsw-alias-state-success-secondary);color:var(--dsw-alias-state-success-primary)}",
				".ocgq-key-form-row>.ocgq-input{flex:1 1 12rem;width:auto;max-width:100%}.ocgq-key-form-row>.ocgq-key-save{box-sizing:border-box;max-width:100%;white-space:normal;overflow-wrap:anywhere}.ocgq-saved-key .ocgq-key-title{overflow-wrap:anywhere;min-width:0}.ocgq-key-alias{flex:0 0 100%;min-width:0}",
				"@media (max-width:560px){.ocgq{max-width:none;gap:10px}.ocgq-head{flex-direction:row;align-items:flex-start;gap:8px}.ocgq-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.ocgq-grid2{grid-template-columns:1fr}.ocgq-grid .ocgq-card{padding:8px 9px}.ocgq-value b{font-size:20px;line-height:24px}.ocgq-value span{font-size:11px}.ocgq-input,.ocgq-select{min-height:32px;font-size:12px}.ocgq-btn{min-height:30px;padding:4px 12px}.ocgq-model-list{max-height:min(52vh,440px)}.ocgq-sec,.ocgq-key{padding:9px 11px;gap:7px}}",
				".ocgq-field{display:flex;flex-direction:column;gap:5px;min-width:0}",
				".ocgq-label{font-size:11px;line-height:16px;font-weight:600;color:var(--dsw-alias-label-secondary)}",
				".ocgq-help{margin:0;font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary)}",
				".ocgq-select{box-sizing:border-box;width:100%;padding:5px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:20px}",
				".ocgq-select:focus{outline:1px solid var(--dsw-alias-state-success-primary);outline-offset:1px}",
				".ocgq-check{display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:pointer}",
				".ocgq-check input{margin:1px 0 0;accent-color:var(--dsw-alias-state-success-primary)}",
				".ocgq-check span{display:flex;flex-direction:column;gap:1px}",
				".ocgq-check small{font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary)}",
				".ocgq-model-list{display:flex;flex-direction:column;gap:8px;max-height:430px;overflow:auto;padding-right:4px;overscroll-behavior:contain}",
				".ocgq-model{box-sizing:border-box;display:flex;flex-direction:column;gap:5px;padding:9px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);min-width:0}",
				".ocgq-model[data-default=true]{border-color:var(--dsw-alias-state-success-secondary);background:var(--dsw-alias-bg-layer-2)}",
				".ocgq-model-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}",
				".ocgq-model-name{font-size:12px;line-height:17px;font-weight:600;color:var(--dsw-alias-label-primary)}",
				".ocgq-model-id{font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}",
				".ocgq-model-desc{margin:0;font-size:10px;line-height:15px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
				".ocgq-model-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}",
				".ocgq-model-tags{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;margin-left:6px}",
				".ocgq-status{display:inline-flex;align-items:center;gap:5px;font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary)}",
				".ocgq-status-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}",
				".ocgq-status-dot-warn{background:var(--dsw-alias-state-warn-primary)}",
				".ocgq-status-dot-error{background:var(--dsw-alias-state-error-primary)}",
				".ocgq-notice{margin:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}",
				".ocgq-notice-error{color:var(--dsw-alias-state-error-primary)}",
				".ocgq-notice-ok{color:var(--dsw-alias-state-success-primary)}",
				".ocgq-diag{margin:0;box-sizing:border-box;max-height:320px;overflow:auto;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;line-height:15px;white-space:pre-wrap;overflow-wrap:anywhere}",
				".ocgq-empty{margin:0;padding:10px 0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}",
				".ocgq-share{font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary)}",
				".ocgq-foot{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}"
			].join("");
			document.head.appendChild(tag);
		}

		// ── locale ──────────────────────────────────────────────────────────
		const zh = {
			"accounts.title": "OpenCode Go 密钥管理",
			"accounts.help": "添加密钥仅保存，不会切换。点击「使用」会影响所有会话的后续请求。",
			"accounts.removeConfirm": "从列表移除此密钥？DSH 中的凭据会保留。",
			"accounts.key": "OpenCode Go API Key",
			"accounts.add": "验证并添加",
			"accounts.validating": "正在验证…",
			"accounts.saving": "正在保存…",
			"accounts.activate": "使用",
			"accounts.active": "当前使用",
			"accounts.current": "当前账户：{label}",
			"accounts.labelUpdated": "已更新账户名称：{label}",
			"accounts.rename": "重命名",
			"accounts.alias": "账户别名（可选）",
			"accounts.aliasHint": "留空恢复默认名称。请勿在这里填入 API Key。",
			"accounts.aliasSave": "保存名称",
			"accounts.aliasCancel": "取消",
			"accounts.aliasSaved": "已更新显示名称：{label}",
			"accounts.aliasInvalid": "请输入不超过 120 个字符的别名，不要粘贴 API Key 或控制字符。",
			"accounts.delete": "从列表移除",
			"accounts.loading": "正在读取密钥列表…",
			"accounts.empty": "尚未添加密钥。",
			"accounts.missing": "这条记录的凭据已缺失，请在 DSH 凭据中检查。",
			"accounts.failed": "无法完成密钥操作，请刷新后重试。",
			"accounts.partial": "密钥已保存到 DSH 凭据 {ref}，但未能添加到列表。可在 DSH 凭据中保留或清理它。",
			"accounts.saved": "密钥已验证并保存。点击「使用」即可切换。",
			"accounts.used": "已切换 OpenCode Go 密钥。",
			"accounts.duplicate": "此密钥已在列表中。请选择列表中的现有密钥。",
			"accounts.required": "请先输入 OpenCode Go API Key。",
			"accounts.invalid_key": "OpenCode Go 拒绝了此密钥。请确认密钥有效，并检查 Go 订阅。",
			"accounts.invalid_format": "密钥格式无效。请仅粘贴密钥，不要附带环境变量名或引号。",
			"accounts.unavailable": "暂时无法验证 OpenCode Go 密钥。请稍后再试。",
			"accounts.not_allowed": "当前页面无权验证密钥。请在 DSH 设置中重新打开此页面。",
			"accounts.rate_limited": "密钥验证请求过多。请稍等片刻再试。",
			"accounts.invalid_response": "验证服务返回了异常响应，未保存密钥。请稍后再试。",
			nav: "OpenCode GO",
			title: "OpenCode Go 套餐额度",
			subtitle: "Go、Go Plus、Go Teams 共用滚动 5 小时、每周、每月三个额度窗口；数据来自官方用量接口，切换模型共用同一份额度。",
			refresh: "刷新",
			loading: "正在读取额度…",
			updated: "更新于 {time}",
			"window.rolling": "滚动窗口",
			"window.rolling.hint": "5 小时",
			"window.weekly": "每周",
			"window.monthly": "每月",
			remaining: "剩余",
			used: "已用 {pct}%",
			countdown: "{time}后重置",
			resetAt: "重置时间 {time}",
			soon: "即将重置",
			minutes: "{n}分钟",
			hours: "{n}小时{m}分",
			days: "{n}天{m}小时",
			errorTitle: "读取额度失败",
			errorHint: "可在上方添加并使用密钥，或在「设置 → 模型 → OpenCode Go」中检查密钥配置；也请确认订阅有效。",
			missing: "接口没有返回该窗口的数据",
			foot: "剩余 = 100% − 已用；进度条按剩余比例绘制，每 {seconds} 秒自动刷新一次。",
			"links.console": "OpenCode Console",
			"links.go": "Go 文档",
			"links.status": "服务状态",
			"quota.status": "状态 {status}",
			"window.rolling.share": "月额度的 20%",
			"window.weekly.share": "月额度的 50%",
			"window.monthly.share": "月额度的 100%",
			"models.title": "模型目录",
			"models.subtitle": "读取 OpenCode Go 官方 /v1/models：聊天、决策、嵌入模型，以及上下文、输出上限、推理档位、阶梯价和各套餐月额度。",
			"models.count": "{n} 个模型",
			"models.refresh": "刷新模型",
			"models.collapse": "收起",
			"models.expand": "展开",
			"models.search": "搜索模型名称或 ID",
			"models.loading": "正在读取模型目录…",
			"models.noKey": "配置 API 密钥后会读取模型目录。",
			"models.empty": "没有匹配的模型。",
			"models.updated": "更新于 {time}",
			"models.latency": "{ms} ms",
			"models.default": "DSH 默认",
			"models.free": "免费",
			"models.vision": "视觉",
			"models.tools": "工具",
			"models.reasoning": "推理",
			"models.reasoningWith": "推理 {efforts}",
			"models.peak": "峰时 ×{n}",
			"models.context": "上下文 {n}",
			"models.output": "输出 {n}",
			"models.price": "每 1M：输入 {input} / 输出 {output}",
			"models.cache": "缓存读 {price}",
			"models.freePrice": "免费",
			"models.defaultModel": "DSH 默认模型：{provider} / {model}",
			"models.protocols": "协议 {list}",
			"models.manageHint": "勾选要出现在模型选择器里的聊天模型；保存时会写入官方目录的完整信息（名称、上下文、输出、视觉与推理档位），新模型无需等待 DSH 更新内置目录。",
			"models.filterAll": "全部",
			"models.filterEnabled": "已启用",
			"models.filterFree": "免费",
			"models.filterVision": "视觉",
			"models.filterReasoning": "推理",
			"models.filterTools": "工具",
			"models.on": "启用",
			"models.off": "停用",
			"models.enabledCount": "已启用 {on}/{total}",
			"models.selectAll": "全选",
			"models.clearAll": "全不选",
			"models.save": "保存开关",
			"models.saving": "保存中…",
			"models.saved": "已保存，模型选择器已更新。",
			"models.savedCount": "已保存：模型选择器现在提供 {n} 个模型。",
			"models.restore": "全部启用（官方目录）",
			"models.restored": "已启用官方目录全部 {n} 个聊天模型。",
			"models.needOne": "至少要启用一个模型。",
			"models.notChat": "非聊天模型",
			"models.emptyFilter": "没有符合条件的模型。",
			"models.sync": "同步最新模型信息",
			"models.syncHint": "已启用模型的名称、上下文、输出、视觉或推理信息与官方目录不同。保存后按最新目录重写模型配置，不改变启用范围。",
			"models.catalogSummary": "官方目录共 {total} 项：{chat} 个聊天模型可启用，另有 {other} 项决策或嵌入模型仅展示。",
			"models.truncated": "已启用列表中有模型已下架或不属于聊天模型：{ids}。保存后将从启用列表移除。",
			"models.cacheWrite": "缓存写 {price}",
			"models.tiers": "上下文阶梯价：{list}",
			"models.tierAbove": ">{threshold} 输入 {input} / 输出 {output}",
			"models.tierCache": "缓存读 {read}",
			"models.allowance": "月额度：Go ${go} · Go Plus ${plus} · Go Teams ${teams}",
			"models.noAllowance": "不占套餐月额度（免费或按量计费）",
			"models.zdr": "零数据留存",
			"models.limitedRegions": "部分地区不可用",
			"models.training": "会用于训练",
			"models.defaultEffort": "默认 {effort}",
			"config.title": "连接与刷新",
			"config.subtitle": "这些字段写入本插件的设置，下一次请求或刷新即生效。",
			"config.baseUrl": "网关地址",
			"config.baseUrlHint": "默认 {default}；一般无需修改。",
			"config.reset": "恢复默认",
			"config.refresh": "自动刷新",
			"config.cache": "额度缓存",
			"config.cacheHint": "只影响额度请求；模型目录缓存 5 分钟，刷新按钮会绕过。",
			"config.modelsCache": "模型目录缓存",
			"config.modelsCacheHint": "官方 /v1/models 在主机侧的复用时长。",
			"config.timeout": "请求超时",
			"config.timeoutHint": "额度与模型接口的超时，网络差时可调大。",
			"config.sessionHeader": "注入 x-opencode-session",
			"config.sessionHeaderHint": "OpenCode Go 需要该会话头；关闭后聊天可能返回 400。",
			"config.showModels": "显示模型目录",
			"config.showDiagnostics": "显示诊断信息",
			"config.save": "保存设置",
			"config.saving": "保存中…",
			"config.saved": "设置已保存。",
			"config.discard": "放弃修改",
			"config.noChange": "没有需要保存的修改。",
			"config.invalidUrl": "网关地址必须是 http(s) URL。",
			"config.unavailable": "还没有读到插件设置，稍后再试。",
			"config.noRemote": "设置服务尚未就绪，请刷新页面后重试。",
			"config.failed": "保存失败：{error}",
			"config.test": "测试连接",
			"config.testing": "测试中…",
			"config.testOk": "连接正常 · {count} 个模型 · {ms} ms",
			"config.testFail": "连接失败：{error}",
			"config.seconds": "{n} 秒",
			"config.minutes": "{n} 分钟",
			"diag.title": "诊断信息",
			"diag.subtitle": "用于排查密钥、会话头和端点问题；不包含密钥明文。",
			"diag.copy": "复制诊断",
			"diag.copied": "已复制。",
			"diag.copyFailed": "复制失败，请手动选择文本。"
		};
		const en = {
			"accounts.title": "OpenCode Go key management",
			"accounts.help": "Adding a key saves it without switching. Selecting Use changes the key for future requests in all sessions.",
			"accounts.removeConfirm": "Remove this key from the list? The DSH credential will be kept.",
			"accounts.key": "OpenCode Go API Key",
			"accounts.add": "Validate and add",
			"accounts.validating": "Validating…",
			"accounts.saving": "Saving…",
			"accounts.activate": "Use",
			"accounts.active": "In use",
			"accounts.current": "Current account: {label}",
			"accounts.labelUpdated": "Updated account name: {label}",
			"accounts.rename": "Rename",
			"accounts.alias": "Account alias (optional)",
			"accounts.aliasHint": "Leave blank to restore the default name. Do not enter your API key here.",
			"accounts.aliasSave": "Save name",
			"accounts.aliasCancel": "Cancel",
			"accounts.aliasSaved": "Updated display name: {label}",
			"accounts.aliasInvalid": "Enter an alias of up to 120 characters, without API keys or control characters.",
			"accounts.delete": "Remove from list",
			"accounts.loading": "Loading saved keys…",
			"accounts.empty": "No keys added yet.",
			"accounts.missing": "This saved key’s credential is missing. Check DSH credentials.",
			"accounts.failed": "Could not complete the key operation. Refresh the page and try again.",
			"accounts.partial": "The key was stored as DSH credential {ref}, but could not be added to the list. You can keep or remove it in DSH credentials.",
			"accounts.saved": "Key validated and saved. Select Use to switch to it.",
			"accounts.used": "Switched the OpenCode Go key.",
			"accounts.duplicate": "This key is already saved. Select the existing key from the list.",
			"accounts.required": "Enter an OpenCode Go API Key first.",
			"accounts.invalid_key": "OpenCode Go rejected this key. Check that the key and Go subscription are valid.",
			"accounts.invalid_format": "Invalid key format. Paste only the key, without an environment variable name or quotation marks.",
			"accounts.unavailable": "OpenCode Go key validation is unavailable. Try again later.",
			"accounts.not_allowed": "This page is not allowed to validate keys. Reopen it from DSH Settings.",
			"accounts.rate_limited": "Too many key validation requests. Wait a moment and try again.",
			"accounts.invalid_response": "The validation service returned an unexpected response. The key was not saved. Try again later.",
			nav: "OpenCode GO",
			title: "OpenCode Go plan quota",
			subtitle: "Go, Go Plus and Go Teams share the rolling 5-hour, weekly and monthly limits; usage comes from the official API and every model draws from the same allowance.",
			refresh: "Refresh",
			loading: "Reading quota…",
			updated: "Updated {time}",
			"window.rolling": "Rolling",
			"window.rolling.hint": "5 hours",
			"window.weekly": "Weekly",
			"window.monthly": "Monthly",
			remaining: "left",
			used: "{pct}% used",
			countdown: "resets in {time}",
			resetAt: "Resets at {time}",
			soon: "resetting",
			minutes: "{n} min",
			hours: "{n} h {m} m",
			days: "{n} d {m} h",
			errorTitle: "Could not read the quota",
			errorHint: "Add and use a key above, or check the key under Settings → Models → OpenCode Go. Confirm that the subscription is active.",
			missing: "The API returned no data for this window",
			foot: "Remaining = 100% − used; the bar shows the remaining share and refreshes every {seconds} seconds.",
			"links.console": "OpenCode Console",
			"links.go": "Go docs",
			"links.status": "Service status",
			"quota.status": "Status {status}",
			"window.rolling.share": "20% of the monthly allowance",
			"window.weekly.share": "50% of the monthly allowance",
			"window.monthly.share": "100% of the monthly allowance",
			"models.title": "Model catalog",
			"models.subtitle": "Live official /v1/models catalog: chat, decision and embedding models with context, output cap, reasoning levels, tiered pricing and each plan's monthly allowance.",
			"models.count": "{n} models",
			"models.refresh": "Refresh models",
			"models.collapse": "Collapse",
			"models.expand": "Expand",
			"models.search": "Search model name or ID",
			"models.loading": "Reading the model catalog…",
			"models.noKey": "Configure an API key to read the model catalog.",
			"models.empty": "No matching models.",
			"models.updated": "Updated {time}",
			"models.latency": "{ms} ms",
			"models.default": "DSH default",
			"models.free": "Free",
			"models.vision": "Vision",
			"models.tools": "Tools",
			"models.reasoning": "Reasoning",
			"models.reasoningWith": "Reasoning {efforts}",
			"models.peak": "Peak ×{n}",
			"models.context": "Context {n}",
			"models.output": "Output {n}",
			"models.price": "Per 1M: input {input} / output {output}",
			"models.cache": "Cache read {price}",
			"models.manageHint": "Tick the chat models the picker should offer. Saving writes complete live metadata — name, context, output, vision and reasoning levels — so new models work without waiting for a DSH update.",
			"models.filterAll": "All",
			"models.filterEnabled": "Enabled",
			"models.filterFree": "Free",
			"models.filterVision": "Vision",
			"models.filterReasoning": "Reasoning",
			"models.filterTools": "Tools",
			"models.on": "On",
			"models.off": "Off",
			"models.enabledCount": "{on}/{total} enabled",
			"models.selectAll": "Select all",
			"models.clearAll": "Clear all",
			"models.save": "Save switches",
			"models.saving": "Saving…",
			"models.saved": "Saved; the model picker is updated.",
			"models.savedCount": "Saved: the model picker now offers {n} models.",
			"models.restore": "Enable all (official)",
			"models.restored": "Enabled all {n} chat models from the official catalog.",
			"models.needOne": "Keep at least one model enabled.",
			"models.notChat": "Non-chat model",
			"models.emptyFilter": "No model matches these filters.",
			"models.sync": "Sync latest model metadata",
			"models.syncHint": "Enabled models differ from the live catalog in name, context, output, vision or reasoning. Saving rewrites their profiles without changing which models are enabled.",
			"models.catalogSummary": "Official catalog: {total} entries — {chat} chat models can be enabled; {other} decision or embedding models are shown for reference.",
			"models.truncated": "The enabled list contains retired or non-chat ids: {ids}. Saving removes them from the enabled set.",
			"models.cacheWrite": "Cache write {price}",
			"models.tiers": "Context tiers: {list}",
			"models.tierAbove": ">{threshold} input {input} / output {output}",
			"models.tierCache": "cache read {read}",
			"models.allowance": "Monthly allowance: Go ${go} · Go Plus ${plus} · Go Teams ${teams}",
			"models.noAllowance": "No plan allowance (free or metered separately)",
			"models.zdr": "Zero-data retention",
			"models.limitedRegions": "Limited regions",
			"models.training": "Used for training",
			"models.defaultEffort": "default {effort}",
			"models.freePrice": "Free",
			"models.defaultModel": "DSH default model: {provider} / {model}",
			"models.protocols": "Protocols {list}",
			"config.title": "Connection & refresh",
			"config.subtitle": "These fields write this plugin's settings and apply to the next request or refresh.",
			"config.baseUrl": "Gateway URL",
			"config.baseUrlHint": "Default {default}; usually no change is needed.",
			"config.reset": "Reset",
			"config.refresh": "Auto refresh",
			"config.cache": "Quota cache",
			"config.cacheHint": "Quota requests only; the model catalog is cached for 5 minutes and its refresh button bypasses it.",
			"config.modelsCache": "Model catalog cache",
			"config.modelsCacheHint": "How long the host reuses the official /v1/models list.",
			"config.timeout": "Request timeout",
			"config.timeoutHint": "Timeout for the usage and models calls; raise it on a slow network.",
			"config.sessionHeader": "Inject x-opencode-session",
			"config.sessionHeaderHint": "OpenCode Go requires this session header; without it chat can return 400.",
			"config.showModels": "Show the model catalog",
			"config.showDiagnostics": "Show diagnostics",
			"config.save": "Save settings",
			"config.saving": "Saving…",
			"config.saved": "Settings saved.",
			"config.discard": "Discard changes",
			"config.noChange": "Nothing to save.",
			"config.invalidUrl": "The gateway URL must be an http(s) URL.",
			"config.unavailable": "Plugin settings have not loaded yet; try again in a moment.",
			"config.noRemote": "The settings service is not ready; refresh the page and try again.",
			"config.failed": "Save failed: {error}",
			"config.test": "Test connection",
			"config.testing": "Testing…",
			"config.testOk": "Connected · {count} models · {ms} ms",
			"config.testFail": "Connection failed: {error}",
			"config.seconds": "{n} s",
			"config.minutes": "{n} min",
			"diag.title": "Diagnostics",
			"diag.subtitle": "Troubleshooting facts for the key, session header, and endpoint; never the key literal.",
			"diag.copy": "Copy diagnostics",
			"diag.copied": "Copied.",
			"diag.copyFailed": "Copy failed; select the text manually."
		};

		// ── helpers ─────────────────────────────────────────────────────────
		const WINDOWS = [
			{ key: "rolling", labelKey: "window.rolling", hintKey: "window.rolling.hint", shareKey: "window.rolling.share" },
			{ key: "weekly", labelKey: "window.weekly", hintKey: null, shareKey: "window.weekly.share" },
			{ key: "monthly", labelKey: "window.monthly", hintKey: null, shareKey: "window.monthly.share" }
		];

		/**
		 * Remote services are captured through inject-scoped contexts: reading
		 * `ctx.remote.credentials` from this plugin's own context would throw
		 * ("cannot get property ... without inject"), because every namespace is
		 * a service nested under `remote`.
		 */
		let credentialsApi = null;
		let settingsApi = null;

		/** Compact token counts for the model rows: 1M / 384K / 512. */
		function compactNumber(value) {
			if (typeof value !== "number" || !Number.isFinite(value)) return "—";
			if (value >= 1_000_000) {
				const n = value / 1_000_000;
				return String(n >= 10 ? Math.round(n) : Number(n.toFixed(1))) + "M";
			}
			if (value >= 1_000) {
				const n = value / 1_000;
				return String(n >= 10 ? Math.round(n) : Number(n.toFixed(1))) + "K";
			}
			return String(value);
		}

		/** Price per 1M tokens; zero is rendered as "free". */
		function priceText(value, t) {
			if (value === null || value === undefined) return "—";
			if (value === 0) return t("models.freePrice");
			// Cache-read rates can have six meaningful decimals (0.003625).
			return "$" + String(Number(value.toFixed(6)));
		}

		/** Select label for a millisecond option. */
		function durationText(ms, t) {
			if (ms >= 60_000 && ms % 60_000 === 0) return t("config.minutes", { n: ms / 60_000 });
			return t("config.seconds", { n: Math.round(ms / 1000) });
		}

		/** Copy text without requiring a secure context (clipboard is not always available). */
		async function copyText(text) {
			try {
				if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
					await navigator.clipboard.writeText(text);
					return true;
				}
			} catch {
				// Fall through to the textarea path.
			}
			try {
				const area = document.createElement("textarea");
				area.value = text;
				area.style.position = "fixed";
				area.style.opacity = "0";
				document.body.appendChild(area);
				area.select();
				const ok = document.execCommand("copy");
				area.remove();
				return ok;
			} catch {
				return false;
			}
		}

		/** Whether a catalog model is the DSH default selected for new sessions. */
		function isDefaultModel(model, defaultModel) {
			return defaultModel !== null
				&& (defaultModel.provider === "opencode-go" || defaultModel.provider === "opencode")
				&& defaultModel.model === model.id;
		}

		/**
		 * Write this plugin's own settings through the official remote. The
		 * namespace id comes from the host (the loader entry id), so a renamed
		 * mount still resolves.
		 */
		async function mutatePluginSettings(ns, ops, t) {
			if (!settingsApi) throw new Error(t("config.noRemote"));
			const described = await settingsApi.describe();
			if (!described || !described.ok) {
				throw new Error((described && described.error && described.error.message) || t("config.unavailable"));
			}
			const namespaces = described.value && Array.isArray(described.value.namespaces) ? described.value.namespaces : [];
			const row = namespaces.find(item => item && item.ns === ns);
			if (!row) throw new Error(t("config.unavailable"));
			const written = await settingsApi.mutate(ns, ops, row.revision);
			if (!written || !written.ok) {
				throw new Error((written && written.error && written.error.message) || t("config.failed", { error: "settings/mutate" }));
			}
			return written.value;
		}

		function remainingOf(percent) {
			if (typeof percent !== "number" || !Number.isFinite(percent)) return null;
			return Math.max(0, Math.min(100, 100 - percent));
		}

		/** Fill color by REMAINING percent. */
		function fillColor(remaining) {
			if (remaining <= 10) return "var(--dsw-alias-state-error-primary)";
			if (remaining <= 30) return "var(--dsw-alias-state-warn-primary)";
			return "var(--dsw-alias-state-success-primary)";
		}

		function timeUntil(iso, t) {
			const target = new Date(iso).getTime();
			if (!Number.isFinite(target)) return "";
			const diff = target - Date.now();
			if (diff <= 0) return t("soon");
			const mins = Math.floor(diff / 60000);
			if (mins < 60) return t("minutes", { n: mins });
			const hours = Math.floor(mins / 60);
			if (hours < 24) return t("hours", { n: hours, m: mins % 60 });
			return t("days", { n: Math.floor(hours / 24), m: hours % 24 });
		}

		function two(n) {
			return String(n).padStart(2, "0");
		}

		/** 24-hour wall clock, locale-independent (avoids 12-hour AM/PM in zh). */
		function clock(iso) {
			const date = new Date(iso);
			if (!Number.isFinite(date.getTime())) return "";
			return date.getFullYear() + "-" + two(date.getMonth() + 1) + "-" + two(date.getDate()) +
				" " + two(date.getHours()) + ":" + two(date.getMinutes());
		}

		/** HH:MM:SS for the "updated at" line. */
		function wallTime(date) {
			return two(date.getHours()) + ":" + two(date.getMinutes()) + ":" + two(date.getSeconds());
		}

		/** Human-readable gateway protocol names. */
		function protocolName(value) {
			return {
				"chat-completions": "Chat Completions",
				responses: "Responses",
				messages: "Messages",
				"generate-content": "Gemini GenerateContent",
				interactions: "Gemini Interactions",
				systemone: "System One",
				embeddings: "Embeddings"
			}[value] || value;
		}

		/** One model card: live limits, prices, plan allowances and capability tags. */
		function ModelRow(props) {
			const { model, t, defaultModel, action } = props;
			const isDefault = isDefaultModel(model, defaultModel);
			const nonChat = model.type !== "chat";
			const tags = [];
			if (isDefault) tags.push(jsx("span", { className: "ocgq-tag ocgq-tag-free", children: t("models.default") }, "default"));
			if (nonChat) tags.push(jsx("span", { className: "ocgq-tag ocgq-tag-warn", children: t("models.notChat") }, "type"));
			if (model.free) tags.push(jsx("span", { className: "ocgq-tag ocgq-tag-free", children: t("models.free") }, "free"));
			if (model.vision) tags.push(jsx("span", { className: "ocgq-tag", children: t("models.vision") }, "vision"));
			if (model.tools) tags.push(jsx("span", { className: "ocgq-tag", children: t("models.tools") }, "tools"));
			if (model.reasoning) {
				let label = Array.isArray(model.reasoningEfforts) && model.reasoningEfforts.length > 0
					? t("models.reasoningWith", { efforts: model.reasoningEfforts.join(" / ") })
					: t("models.reasoning");
				if (typeof model.defaultReasoningEffort === "string" && model.defaultReasoningEffort.length > 0) {
					label += " · " + t("models.defaultEffort", { effort: model.defaultReasoningEffort });
				}
				tags.push(jsx("span", { className: "ocgq-tag", children: label }, "reasoning"));
			}
			if (model.zdr === true) tags.push(jsx("span", { className: "ocgq-tag ocgq-tag-free", children: t("models.zdr") }, "zdr"));
			if (model.limitedRegions === true) tags.push(jsx("span", { className: "ocgq-tag ocgq-tag-warn", children: t("models.limitedRegions") }, "region"));
			if (model.training === true) tags.push(jsx("span", { className: "ocgq-tag ocgq-tag-warn", children: t("models.training") }, "training"));
			if (model.peakMultiplier !== null && model.peakMultiplier !== undefined) tags.push(jsx("span", { className: "ocgq-tag ocgq-tag-warn", children: t("models.peak", { n: model.peakMultiplier }) }, "peak"));

			const price = model.price && typeof model.price === "object" ? model.price : null;
			const priceBits = [];
			const cacheWriteText = (write, variants) => {
				if (Array.isArray(variants) && variants.length > 0 && write === null) {
					return variants.map(variant => variant.ttl + " " + priceText(variant.price, t)).join(" / ");
				}
				return write === null || write === undefined ? null : priceText(write, t);
			};
			if (price) {
				if (price.input !== null && price.input !== undefined) priceBits.push(t("models.price", { input: priceText(price.input, t), output: priceText(price.output, t) }));
				if (price.cacheRead !== null && price.cacheRead !== undefined) priceBits.push(t("models.cache", { price: priceText(price.cacheRead, t) }));
				const baseWrite = cacheWriteText(price.cacheWrite, price.cacheWriteVariants);
				if (baseWrite !== null) priceBits.push(t("models.cacheWrite", { price: baseWrite }));
				const tierTexts = (Array.isArray(price.tiers) ? price.tiers : []).map(tier => {
					const bits = [];
					if (tier.input !== null || tier.output !== null) {
						bits.push(t("models.tierAbove", {
							threshold: compactNumber(tier.above),
							input: priceText(tier.input, t),
							output: priceText(tier.output, t)
						}));
					}
					if (tier.cacheRead !== null && tier.cacheRead !== undefined) bits.push(t("models.cache", { price: priceText(tier.cacheRead, t) }));
					const tierWrite = cacheWriteText(tier.cacheWrite, tier.cacheWriteVariants);
					if (tierWrite !== null) bits.push(t("models.cacheWrite", { price: tierWrite }));
					return bits.join(" · ");
				}).filter(Boolean);
				if (tierTexts.length > 0) priceBits.push(t("models.tiers", { list: tierTexts.join("；") }));
			}
			const allowance = model.monthlyAllowance && typeof model.monthlyAllowance === "object" ? model.monthlyAllowance : null;
			const allowanceText = allowance && [allowance.go, allowance.goPlus, allowance.goTeams].some(value => typeof value === "number")
				? t("models.allowance", {
					go: typeof allowance.go === "number" ? allowance.go : "—",
					plus: typeof allowance.goPlus === "number" ? allowance.goPlus : "—",
					teams: typeof allowance.goTeams === "number" ? allowance.goTeams : "—"
				})
				: null;
			return jsxs("article", {
				className: "ocgq-model",
				"data-default": isDefault ? "true" : "false",
				"data-enabled": props.enabled === true ? "true" : "false",
				title: model.description || model.id,
				children: [
					jsxs("div", {
						className: "ocgq-model-head",
						children: [
							jsxs("span", {
								className: "ocgq-model-title",
								children: [
									jsx("span", { className: "ocgq-model-name", children: model.name }),
									tags.length > 0 ? jsx("span", { className: "ocgq-model-tags", children: tags }) : null
								]
							}),
							action || jsx("span", { className: "ocgq-model-id", children: model.id })
						]
					}),
					model.description ? jsx("p", { className: "ocgq-model-desc", children: model.description }) : null,
					jsxs("div", {
						className: "ocgq-model-meta",
						children: [
							jsx("span", { className: "ocgq-model-id", children: model.id }),
							typeof model.context === "number" ? jsx("span", { children: t("models.context", { n: compactNumber(model.context) }) }) : null,
							typeof model.output === "number" ? jsx("span", { children: t("models.output", { n: compactNumber(model.output) }) }) : null,
							Array.isArray(model.protocols) && model.protocols.length > 0
								? jsx("span", { children: t("models.protocols", { list: model.protocols.map(protocolName).join(" / ") }) })
								: null
						]
					}),
					priceBits.length > 0 ? jsx("div", { className: "ocgq-model-meta", children: priceBits.map((text, index) => jsx("span", { children: text }, index)) }) : null,
					allowanceText !== null ? jsx("div", { className: "ocgq-model-meta", children: jsx("span", { children: allowanceText }) }) : null
				]
			}, model.id);
		}

		/** Model manager: search, filters, per-model enable switches, save. */
		function ModelsCard(props) {
			const t = props.t;
			const all = props.models && Array.isArray(props.models.models) ? props.models.models : [];
			const selectable = all.filter(model => model.type === "chat" && model.servable !== false);
			const selected = new Set(Array.isArray(props.selection) ? props.selection : []);
			const query = String(props.query || "").trim().toLowerCase();
			const filter = props.filter || "all";
			const matches = (model) => {
				if (filter === "enabled" && !selected.has(model.id)) return false;
				if (filter === "free" && !model.free) return false;
				if (filter === "vision" && !model.vision) return false;
				if (filter === "reasoning" && !model.reasoning) return false;
				if (filter === "tools" && !model.tools) return false;
				return query.length === 0 || [model.id, model.name, model.family, model.canonicalId]
					.some(value => typeof value === "string" && value.toLowerCase().includes(query));
			};
			const visible = all.filter(matches).sort((left, right) => {
				const leftDefault = isDefaultModel(left, props.defaultModel);
				const rightDefault = isDefaultModel(right, props.defaultModel);
				if (leftDefault !== rightDefault) return leftDefault ? -1 : 1;
				return String(left.name).localeCompare(String(right.name));
			});
			const enabledCount = selectable.filter(model => selected.has(model.id)).length;
			const updated = props.models && props.models.fetchedAt ? clock(props.models.fetchedAt) : "";
			const stale = props.models !== null && props.models.stale === true;
			const missingIds = props.models && Array.isArray(props.models.missingIds) ? props.models.missingIds : [];
			const counts = props.models && props.models.counts && typeof props.models.counts === "object"
				? props.models.counts
				: { total: all.length, chat: selectable.length, other: all.length - selectable.length };
			const summary = props.models === null
				? ""
				: t("models.catalogSummary", { total: counts.total, chat: counts.chat, other: counts.other || (counts.total - counts.chat) });
			const chips = [
				["all", t("models.filterAll")],
				["enabled", t("models.filterEnabled")],
				["free", t("models.filterFree")],
				["vision", t("models.filterVision")],
				["reasoning", t("models.filterReasoning")],
				["tools", t("models.filterTools")]
			];
			return jsxs("section", {
				className: "ocgq-sec",
				children: [
					jsxs("div", {
						className: "ocgq-sec-head",
						children: [
							jsxs("div", {
								children: [
									jsx("h3", { className: "ocgq-sec-title", children: t("models.title") }),
									jsx("p", { className: "ocgq-sec-sub", children: t("models.manageHint") })
								]
							}),
							jsxs("div", {
								className: "ocgq-sec-actions",
								children: [
									jsx("span", {
										className: "ocgq-sec-meta",
										children: t("models.enabledCount", { on: enabledCount, total: selectable.length })
									}),
									jsx("button", {
										type: "button",
										className: "ocgq-btn",
										disabled: props.busy,
										onClick: props.onRefresh,
										children: t("models.refresh")
									}),
									jsx("button", {
										type: "button",
										className: "ocgq-btn",
										onClick: props.onToggle,
										children: t(props.open ? "models.collapse" : "models.expand")
									})
								]
							})
						]
					}),
					props.models !== null ? jsx("p", { className: "ocgq-help", children: summary }) : null,
					props.open
						? jsxs(react.Fragment, {
							children: [
								jsx("input", {
									className: "ocgq-input",
									placeholder: t("models.search"),
									value: props.query,
									onChange: event => props.onQuery(event.target.value),
									"aria-label": t("models.search")
								}),
								jsx("div", {
									className: "ocgq-chips",
									children: chips.map(([id, label]) => jsx("button", {
										type: "button",
										className: "ocgq-chip",
										"data-active": filter === id ? "true" : "false",
										onClick: () => props.onFilter(id),
										children: label
									}, id))
								}),
								props.error ? jsx("p", { className: "ocgq-notice ocgq-notice-error", children: props.error }) : null,
								props.notice ? jsx("p", { className: "ocgq-notice ocgq-notice-ok", children: props.notice }) : null,
								missingIds.length > 0 ? jsx("p", { className: "ocgq-notice ocgq-notice-error", children: t("models.truncated", { ids: missingIds.join(", ") }) }) : null,
								stale ? jsx("p", { className: "ocgq-notice", children: t("models.syncHint") }) : null,
								!props.configured
									? jsx("p", { className: "ocgq-empty", children: t("models.noKey") })
									: props.models === null
										? (props.error === null ? jsx("p", { className: "ocgq-empty", children: t("models.loading") }) : null)
										: visible.length === 0
											? jsx("p", { className: "ocgq-empty", children: t("models.emptyFilter") })
											: jsx("div", {
												className: "ocgq-model-list",
												children: visible.map(model => {
													const on = selected.has(model.id);
													const isChat = model.type === "chat" && model.servable !== false;
													const action = isChat
														? jsx("button", {
															type: "button",
															className: "ocgq-toggle",
															"data-on": on ? "true" : "false",
															disabled: props.saving,
															onClick: () => props.onSelect(model.id, !on),
															"aria-pressed": on ? "true" : "false",
															children: on ? t("models.on") : t("models.off")
														})
														: null;
													return jsx(ModelRow, { model, t, defaultModel: props.defaultModel, enabled: on, action }, model.id);
												})
											}),
								jsxs("div", {
									className: "ocgq-sec-actions",
									children: [
										jsx("button", {
											type: "button",
											className: "ocgq-btn",
											disabled: props.saving || selectable.length === 0,
											onClick: () => props.onSelectAll(visible.filter(model => model.type === "chat" && model.servable !== false).map(model => model.id)),
											children: t("models.selectAll")
										}),
										jsx("button", {
											type: "button",
											className: "ocgq-btn",
											disabled: props.saving || selectable.length === 0,
											onClick: () => props.onSelectAll([]),
											children: t("models.clearAll")
										}),
										jsx("button", {
											type: "button",
											className: "ocgq-btn",
											style: { marginLeft: "auto" },
											disabled: props.saving || selectable.length === 0,
											onClick: props.onRestore,
											children: t("models.restore")
										}),
										jsx("button", {
											type: "button",
											className: "ocgq-btn ocgq-btn-primary",
											disabled: props.saving || (!props.dirty && !stale),
											onClick: props.onSave,
											children: props.saving ? t("models.saving") : stale && !props.dirty ? t("models.sync") : t("models.save")
										})
									]
								}),
								updated ? jsx("p", { className: "ocgq-help", children: t("models.updated", { time: updated }) }) : null
							]
						})
						: null
				]
			});
		}

		/** Editable connection/refresh settings card. */
		function ConfigCard(props) {
			const t = props.t;
			const draft = props.draft;
			const disabled = !props.available || props.busy;
			const update = (patch) => props.onEdit(patch);
			const withCurrent = (options, value) => options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
			const probe = props.probe;
			return jsxs("section", {
				className: "ocgq-sec",
				children: [
					jsxs("div", {
						className: "ocgq-sec-head",
						children: [
							jsxs("div", {
								children: [
									jsx("h3", { className: "ocgq-sec-title", children: t("config.title") }),
									jsx("p", { className: "ocgq-sec-sub", children: t("config.subtitle") })
								]
							})
						]
					}),
					draft === null
						? jsx("p", { className: "ocgq-empty", children: t("config.unavailable") })
						: jsxs(react.Fragment, {
							children: [
								jsxs("div", {
									className: "ocgq-grid2",
									children: [
										jsxs("div", {
											className: "ocgq-field",
											children: [
												jsxs("div", {
													className: "ocgq-sec-actions",
													style: { justifyContent: "space-between" },
													children: [
														jsx("label", { className: "ocgq-label", children: t("config.baseUrl") }),
														jsx("button", {
															type: "button",
															className: "ocgq-btn",
															disabled,
															onClick: () => update({ baseUrl: DEFAULT_BASE_URL }),
															children: t("config.reset")
														})
													]
												}),
												jsx("input", {
													className: "ocgq-input",
													value: draft.baseUrl,
													disabled,
													onChange: event => update({ baseUrl: event.target.value })
												}),
												jsx("p", { className: "ocgq-help", children: t("config.baseUrlHint", { default: DEFAULT_BASE_URL }) })
											]
										}),
										jsxs("div", {
											className: "ocgq-field",
											children: [
												jsx("label", { className: "ocgq-label", children: t("config.refresh") }),
												jsx("select", {
													className: "ocgq-select",
													value: String(draft.refreshMs),
													disabled,
													onChange: event => update({ refreshMs: Number(event.target.value) }),
													children: withCurrent(REFRESH_OPTIONS, draft.refreshMs)
														.map(ms => jsx("option", { value: String(ms), children: durationText(ms, t) }, ms))
												})
											]
										}),
										jsxs("div", {
											className: "ocgq-field",
											children: [
												jsx("label", { className: "ocgq-label", children: t("config.cache") }),
												jsx("select", {
													className: "ocgq-select",
													value: String(draft.cacheMs),
													disabled,
													onChange: event => update({ cacheMs: Number(event.target.value) }),
													children: withCurrent(CACHE_OPTIONS, draft.cacheMs)
														.map(ms => jsx("option", { value: String(ms), children: durationText(ms, t) }, ms))
												}),
												jsx("p", { className: "ocgq-help", children: t("config.cacheHint") })
											]
										}),
										jsxs("div", {
											className: "ocgq-field",
											children: [
												jsx("label", { className: "ocgq-label", children: t("config.modelsCache") }),
												jsx("select", {
													className: "ocgq-select",
													value: String(draft.modelsCacheMs),
													disabled,
													onChange: event => update({ modelsCacheMs: Number(event.target.value) }),
													children: withCurrent(MODELS_CACHE_OPTIONS, draft.modelsCacheMs)
														.map(ms => jsx("option", { value: String(ms), children: durationText(ms, t) }, ms))
												}),
												jsx("p", { className: "ocgq-help", children: t("config.modelsCacheHint") })
											]
										}),
										jsxs("div", {
											className: "ocgq-field",
											children: [
												jsx("label", { className: "ocgq-label", children: t("config.timeout") }),
												jsx("select", {
													className: "ocgq-select",
													value: String(draft.requestTimeoutMs),
													disabled,
													onChange: event => update({ requestTimeoutMs: Number(event.target.value) }),
													children: withCurrent(TIMEOUT_OPTIONS, draft.requestTimeoutMs)
														.map(ms => jsx("option", { value: String(ms), children: durationText(ms, t) }, ms))
												}),
												jsx("p", { className: "ocgq-help", children: t("config.timeoutHint") })
											]
										})
									]
								}),
								jsxs("div", {
									className: "ocgq-grid2",
									children: [
										jsxs("label", {
											className: "ocgq-check",
											children: [
												jsx("input", {
													type: "checkbox",
													checked: draft.injectSessionHeader === true,
													disabled,
													onChange: event => update({ injectSessionHeader: event.target.checked })
												}),
												jsxs("span", {
													children: [
														jsx("span", { children: t("config.sessionHeader") }),
														jsx("small", { children: t("config.sessionHeaderHint") })
													]
												})
											]
										}),
										jsxs("label", {
											className: "ocgq-check",
											children: [
												jsx("input", {
													type: "checkbox",
													checked: draft.showModels !== false,
													disabled,
													onChange: event => update({ showModels: event.target.checked })
												}),
												jsxs("span", { children: [jsx("span", { children: t("config.showModels") })] })
											]
										}),
										jsxs("label", {
											className: "ocgq-check",
											children: [
												jsx("input", {
													type: "checkbox",
													checked: draft.showDiagnostics === true,
													disabled,
													onChange: event => update({ showDiagnostics: event.target.checked })
												}),
												jsxs("span", { children: [jsx("span", { children: t("config.showDiagnostics") })] })
											]
										})
									]
								}),
								jsxs("div", {
									className: "ocgq-sec-actions",
									children: [
										jsx("button", {
											type: "button",
											className: "ocgq-btn",
											disabled: disabled || !props.dirty,
											onClick: props.onSave,
											children: props.busy ? t("config.saving") : t("config.save")
										}),
										jsx("button", {
											type: "button",
											className: "ocgq-btn",
											disabled: disabled || !props.dirty,
											onClick: props.onDiscard,
											children: t("config.discard")
										}),
										jsx("button", {
											type: "button",
											className: "ocgq-btn",
											disabled: disabled,
											onClick: props.onTest,
											children: probe && probe.state === "busy" ? t("config.testing") : t("config.test")
										})
									]
								}),
								probe && probe.state === "ok"
									? jsx("p", { className: "ocgq-notice ocgq-notice-ok", children: t("config.testOk", { count: probe.count, ms: probe.latencyMs }) })
									: probe && probe.state === "error"
										? jsx("p", { className: "ocgq-notice ocgq-notice-error", children: t("config.testFail", { error: probe.error }) })
										: null,
								props.error ? jsx("p", { className: "ocgq-notice ocgq-notice-error", children: props.error }) : null,
								props.notice ? jsx("p", { className: "ocgq-notice ocgq-notice-ok", children: props.notice }) : null
							]
						})
				]
			});
		}

		/** Collapsible diagnostics dump. */
		function DiagnosticsCard(props) {
			const t = props.t;
			return jsxs("section", {
				className: "ocgq-sec",
				children: [
					jsxs("div", {
						className: "ocgq-sec-head",
						children: [
							jsxs("div", {
								children: [
									jsx("h3", { className: "ocgq-sec-title", children: t("diag.title") }),
									jsx("p", { className: "ocgq-sec-sub", children: t("diag.subtitle") })
								]
							}),
							jsx("div", {
								className: "ocgq-sec-actions",
								children: jsx("button", {
									type: "button",
									className: "ocgq-btn",
									onClick: props.onCopy,
									children: t("diag.copy")
								})
							})
						]
					}),
					jsx("pre", { className: "ocgq-diag", children: props.text }),
					props.notice ? jsx("p", { className: "ocgq-notice ocgq-notice-ok", children: props.notice }) : null
				]
			});
		}

		const KEY_CHECK_CODES = new Set(["invalid_key", "unavailable", "invalid_format", "not_allowed", "rate_limited", "invalid_response"]);
		const ACCOUNT_REF = /^DSH_OCG_ACCOUNT_[A-F0-9]{32}$/;
		const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);

		// Never surface server messages or arbitrary response data from a key request.
		async function validateKey(key, signal) {
			let response;
			try {
				response = await fetch(VALIDATE_KEY_ROUTE, {
					method: "POST",
					headers: { "Content-Type": "application/json", "X-OpenCode-Go-Key-Check": "1" },
					credentials: "same-origin",
					redirect: "error",
					cache: "no-store",
					body: JSON.stringify({ key }),
					signal
				});
			} catch {
				return { code: "unavailable" };
			}
			const body = await response.json().catch(() => null);
			if (body?.ok === true) {
				if (!response.ok || body.code !== undefined || typeof body.fingerprint !== "string" ||
					!/^[a-f0-9]{12}$/.test(body.fingerprint) || body.fingerprint.includes(key) ||
					(body.label !== null && typeof body.label !== "string")) return { code: "invalid_response" };
				const label = body.label?.trim();
				return {
					fingerprint: body.fingerprint,
					label: label && label.length <= 120 && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(label) && !label.includes(key) ? label : null
				};
			}
			return { code: KEY_CHECK_CODES.has(body?.code) ? body.code : "invalid_response" };
		}

		async function readKeyRows(settings, settingsNs, modelSettingsNs) {
			const described = await settings?.describe();
			if (!described?.ok || !Array.isArray(described.value?.namespaces)) throw new Error();
			const namespaces = described.value.namespaces;
			const own = namespaces.find(row => row?.ns === settingsNs);
			const model = modelSettingsNs ? namespaces.find(row => row?.ns === modelSettingsNs) : undefined;
			const list = own?.value?.accounts ?? [];
			if (!own || !Array.isArray(list) || list.some(row => typeof row?.label !== "string" ||
				typeof row.ref !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(row.ref))) throw new Error();
			return { own, model, list, active: model?.value?.providers?.[MODEL_ROUTE]?.apiKeyEnv };
		}

		function KeyManager({ t, settingsNs, modelSettingsNs, reportedRef, stamp, onUse }) {
			const [snapshot, setSnapshot] = react.useState(null);
			const [loadFailed, setLoadFailed] = react.useState(false);
			const [draft, setDraft] = react.useState("");
			const [editing, setEditing] = react.useState(null);
			const [busy, setBusy] = react.useState(null);
			const [feedback, setFeedback] = react.useState(null);
			const pending = react.useRef(null);
			const readVersion = react.useRef(0);
			const id = react.useId();

			react.useEffect(() => () => {
				const request = pending.current;
				pending.current = null;
				request?.abort();
			}, []);

			react.useEffect(() => {
				if (!settingsNs || busy !== null) return;
				let alive = true;
				const version = ++readVersion.current;
				const current = () => alive && readVersion.current === version && !pending.current;
				readKeyRows(settingsApi, settingsNs, modelSettingsNs).then(rows => {
					if (!current()) return;
					setSnapshot(rows);
					setLoadFailed(false);
				}, () => { if (current()) setLoadFailed(true); });
				return () => { alive = false; };
			}, [settingsNs, modelSettingsNs, reportedRef, stamp, busy]);

			const run = async (stage, action) => {
				if (pending.current) return;
				const request = new AbortController();
				pending.current = request;
				const current = () => pending.current === request;
				const say = (code, notice = false, args) => {
					if (current()) setFeedback({ code, notice, args });
				};
				readVersion.current++;
				setFeedback(null);
				setBusy(stage);
				try {
					await action({ request, current, say, settings: settingsApi, credentials: credentialsApi });
				} catch {
					say("failed");
				} finally {
					if (current()) {
						pending.current = null;
						setBusy(null);
					}
				}
			};
			const updateSnapshot = rows => { setSnapshot(rows); setLoadFailed(false); };

			const addKey = event => {
				event.preventDefault();
				if (pending.current || !settingsNs) return;
				const key = draft.trim();
				setDraft("");
				if (!key) { setFeedback({ code: "required" }); return; }
				return run("validating", async ({ request, current, say, settings, credentials }) => {
					const checked = await validateKey(key, request.signal);
					if (!current()) return;
					if (checked.code) { say(checked.code); return; }
					setBusy("saving");
					const rows = await readKeyRows(settings, settingsNs, modelSettingsNs);
					if (!current()) return;
					updateSnapshot(rows);
					const existing = rows.list.find(row => row.restore === undefined && row.fingerprint === checked.fingerprint);
					if (existing) {
						if (checked.label === null || checked.label === existing.label) { say("duplicate"); return; }
						const list = rows.list.map(row => row === existing ? { ...row, label: checked.label } : row);
						const written = await settings.mutate(rows.own.ns, [{ op: "set", path: ["accounts"], value: list }], rows.own.revision);
						if (!written?.ok) throw new Error();
						if (current()) updateSnapshot({ ...rows, list });
						say("labelUpdated", true, { label: checked.label });
						return;
					}
					let label = checked.label;
					if (label === null) {
						let n = 1;
						while (rows.list.some(row => row.restore === undefined && (row.label === "Key " + n || row.label.startsWith("Key " + n + " · ")))) n++;
						label = "Key " + n + " · " + checked.fingerprint;
					}
					const bytes = crypto.getRandomValues(new Uint8Array(16));
					const ref = "DSH_OCG_ACCOUNT_" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
					if (rows.active === ref || rows.list.some(row => row.ref === ref)) throw new Error();
					const described = await credentials?.describe([ref]);
					if (!current()) return;
					const entry = described?.value?.[ref];
					if (!described?.ok || !entry || entry.configured !== false || entry.writable === false) throw new Error();
					const stored = await credentials.set(ref, key);
					if (!stored?.ok) throw new Error();
					// Finish indexing an in-flight credential write even if the page closes,
					// but never publish feedback into a different page instance.
					const list = [...rows.list, { label, ref, fingerprint: checked.fingerprint }];
					try {
						const written = await settings.mutate(rows.own.ns, [{ op: "set", path: ["accounts"], value: list }], rows.own.revision);
						if (!written?.ok) throw new Error();
					} catch {
						say("partial", false, { ref });
						return;
					}
					if (current()) updateSnapshot({ ...rows, list });
					say("saved", true);
				});
			};

			const useKey = ref => run("using", async ({ current, say, settings, credentials }) => {
				const rows = await readKeyRows(settings, settingsNs, modelSettingsNs);
				if (!current()) return;
				updateSnapshot(rows);
				if (!rows.model || !rows.list.some(row => row.restore === undefined && row.ref === ref)) throw new Error();
				if (rows.active === ref) return;
				const described = await credentials?.describe([ref]);
				if (!current()) return;
				if (!described?.ok) throw new Error();
				if (!described.value?.[ref]?.configured) { say("missing"); return; }
				const providers = rows.model.value?.providers;
				const profile = providers?.[MODEL_ROUTE];
				if ((providers != null && !isRecord(providers)) || (profile != null && !isRecord(profile))) throw new Error();
				const op = providers == null
					? { op: "set", path: ["providers"], value: { [MODEL_ROUTE]: { apiKeyEnv: ref } } }
					: profile == null
						? { op: "set", path: ["providers", MODEL_ROUTE], value: { apiKeyEnv: ref } }
						: { op: "set", path: ["providers", MODEL_ROUTE, "apiKeyEnv"], value: ref };
				const written = await settings.mutate(rows.model.ns, [op], rows.model.revision);
				if (!written?.ok) throw new Error();
				if (!current()) return;
				updateSnapshot({ ...rows, active: ref });
				say("used", true);
				onUse();
			});

			const removeKey = ref => {
				if (pending.current || !window.confirm(t("accounts.removeConfirm"))) return;
				return run("removing", async ({ current, settings }) => {
					const rows = await readKeyRows(settings, settingsNs, modelSettingsNs);
					if (!current()) return;
					updateSnapshot(rows);
					if (!rows.model || !ACCOUNT_REF.test(ref) || rows.active === ref) throw new Error();
					const list = rows.list.filter(row => row.restore !== undefined || row.ref !== ref);
					if (list.length === rows.list.length) return;
					const written = await settings.mutate(rows.own.ns, [{ op: "set", path: ["accounts"], value: list }], rows.own.revision);
					if (!written?.ok) throw new Error();
					if (current()) updateSnapshot({ ...rows, list });
				});
			};

			const saveAlias = event => {
				event.preventDefault();
				if (!editing || pending.current) return;
				const { ref, value } = editing;
				const alias = value.trim();
				if (alias.length > 120 || /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(alias) || /(?:oc_sk_|sk-)[a-z0-9_-]{12,}/i.test(alias)) {
					setFeedback({ code: "aliasInvalid" });
					return;
				}
				return run("renaming", async ({ current, say, settings }) => {
					const rows = await readKeyRows(settings, settingsNs, modelSettingsNs);
					if (!current()) return;
					const row = rows.list.find(item => item.restore === undefined && item.ref === ref);
					if (!row) throw new Error();
					if (alias === (row.alias || "")) { setEditing(null); return; }
					const updated = { ...row };
					if (alias) updated.alias = alias;
					else delete updated.alias;
					const list = rows.list.map(item => item === row ? updated : item);
					const written = await settings.mutate(rows.own.ns, [{ op: "set", path: ["accounts"], value: list }], rows.own.revision);
					if (!written?.ok) throw new Error();
					if (!current()) return;
					updateSnapshot({ ...rows, list });
					setEditing(null);
					say("aliasSaved", true, { label: alias || row.label });
				});
			};

			const list = (snapshot?.list ?? []).filter(row => row.restore === undefined);
			const selected = list.find(row => row.ref === snapshot.active);
			return jsxs("section", { className: "ocgq-key", "aria-labelledby": id + "-title", children: [
				jsx("h3", { className: "ocgq-sec-title", id: id + "-title", children: t("accounts.title") }),
				selected ? jsx("p", { className: "ocgq-key-meta", role: "status", children: t("accounts.current", { label: selected.alias || selected.label }) }) : null,
				jsx("p", { className: "ocgq-key-sub", children: t("accounts.help") }),
				jsxs("form", { className: "ocgq-field", onSubmit: addKey, children: [
					jsx("label", { className: "ocgq-label", htmlFor: id + "-key", children: t("accounts.key") }),
					jsxs("div", { className: "ocgq-key-row ocgq-key-form-row", children: [
						jsx("input", {
							id: id + "-key", className: "ocgq-input", type: "password", autoComplete: "off", spellCheck: false,
							value: draft, disabled: busy !== null,
							onChange: event => {
								if (pending.current) return;
								setDraft(event.target.value);
								setFeedback(null);
							}
						}),
						jsx("button", { type: "submit", className: "ocgq-btn ocgq-key-save", disabled: busy !== null || !settingsNs,
							children: t(busy === "validating" || busy === "saving" ? "accounts." + busy : "accounts.add") })
					] })
				] }),
				feedback ? jsx("p", { className: feedback.notice ? "ocgq-key-ok" : "ocgq-key-error",
					role: feedback.notice ? "status" : "alert", children: t("accounts." + feedback.code, feedback.args) }) : null,
				loadFailed ? jsx("p", { className: "ocgq-key-error", role: "alert", children: t("accounts.failed") }) : null,
				!loadFailed && list.length === 0 ? jsx("p", { className: "ocgq-key-meta",
					children: t(snapshot === null ? "accounts.loading" : "accounts.empty") }) : null,
				...list.map(row => {
					const active = snapshot.active === row.ref;
					const disabled = busy !== null || !snapshot.model;
					return jsxs("div", { className: "ocgq-key-row ocgq-saved-key", children: [
						jsx("span", { className: "ocgq-key-title", children: row.alias || row.label }),
						active ? jsx("span", { className: "ocgq-badge", children: t("accounts.active") }) : jsx("button", {
							type: "button", className: "ocgq-btn", disabled, onClick: () => useKey(row.ref), children: t("accounts.activate")
						}),
						jsx("button", { type: "button", className: "ocgq-btn", disabled: busy !== null || editing?.ref === row.ref,
							onClick: () => { setEditing({ ref: row.ref, value: row.alias || "" }); setFeedback(null); }, children: t("accounts.rename") }),
						!active && ACCOUNT_REF.test(row.ref) ? jsx("button", { type: "button", className: "ocgq-btn", disabled,
							onClick: () => removeKey(row.ref), children: t("accounts.delete") }) : null,
						editing?.ref === row.ref ? jsxs("form", { className: "ocgq-field ocgq-key-alias", onSubmit: saveAlias, children: [
							jsx("label", { className: "ocgq-label", htmlFor: id + "-alias", children: t("accounts.alias") }),
							jsx("input", { id: id + "-alias", className: "ocgq-input", type: "text", autoFocus: true,
								"aria-describedby": id + "-alias-hint", autoComplete: "off", maxLength: 120, placeholder: row.label,
								value: editing.value, disabled: busy !== null,
								onChange: event => { setEditing({ ref: row.ref, value: event.target.value }); setFeedback(null); }
							}),
							jsx("p", { className: "ocgq-help", id: id + "-alias-hint", children: t("accounts.aliasHint") }),
							jsxs("div", { className: "ocgq-key-row", children: [
								jsx("button", { type: "submit", className: "ocgq-btn ocgq-btn-primary", disabled: busy !== null, children: t("accounts.aliasSave") }),
								jsx("button", { type: "button", className: "ocgq-btn", disabled: busy !== null,
									onClick: () => { setEditing(null); setFeedback(null); }, children: t("accounts.aliasCancel") })
							] })
						] }) : null
					] }, row.ref);
				}),
				jsxs("div", { className: "ocgq-linkrow", children: [
					jsx("a", { className: "ocgq-link", href: "https://opencode.ai/console", target: "_blank", rel: "noreferrer", children: t("links.console") }),
					jsx("a", { className: "ocgq-link", href: "https://opencode.ai/docs/go/", target: "_blank", rel: "noreferrer", children: t("links.go") }),
					jsx("a", { className: "ocgq-link", href: "https://opencode.ai/status", target: "_blank", rel: "noreferrer", children: t("links.status") })
				] })
			] });
		}

		// ── page component ──────────────────────────────────────────────────
		function QuotaPage(props) {
			const t = props.t || ((key) => key);
			const [data, setData] = react.useState(null);
			const [error, setError] = react.useState(null);
			const [stamp, setStamp] = react.useState(0);
			const [busy, setBusy] = react.useState(true);
			const [fetchedAt, setFetchedAt] = react.useState(null);
			const [keyStatus, setKeyStatus] = react.useState(null);
			const [models, setModels] = react.useState(null);
			const [modelsError, setModelsError] = react.useState(null);
			const [modelsBusy, setModelsBusy] = react.useState(true);
			const [modelsStamp, setModelsStamp] = react.useState(0);
			const [modelsOpen, setModelsOpen] = react.useState(true);
			const [modelQuery, setModelQuery] = react.useState("");
			const [modelFilter, setModelFilter] = react.useState("all");
			const [modelSel, setModelSel] = react.useState(null);
			const [modelSaving, setModelSaving] = react.useState(false);
			const [modelNotice, setModelNotice] = react.useState(null);
			const [configDraft, setConfigDraft] = react.useState(null);
			const [configBusy, setConfigBusy] = react.useState(false);
			const [configError, setConfigError] = react.useState(null);
			const [configNotice, setConfigNotice] = react.useState(null);
			const [probe, setProbe] = react.useState(null);
			const [diagNotice, setDiagNotice] = react.useState(null);
			const configDirty = react.useRef(false);
			const forceRefresh = react.useRef(false);
			const modelDirty = react.useRef(false);
			const [, setTick] = react.useState(0);
			const id = react.useId();
			const config = keyStatus !== null && keyStatus.config && typeof keyStatus.config === "object" ? keyStatus.config : null;
			const refreshMs = config !== null && typeof config.refreshMs === "number" && config.refreshMs >= 15_000
				? config.refreshMs
				: 60_000;

			react.useEffect(() => {
				let alive = true;
				setBusy(true);
				const load = async () => {
					const force = forceRefresh.current;
					forceRefresh.current = false;
					try {
						const result = await fetchJson(ROUTE + (force ? "?refresh=1" : ""));
						const body = result.body;
						if (!alive) return;
						if (body && body.key && typeof body.key === "object") setKeyStatus(body.key);
						if (!result.ok || body === null || body.error) {
							setError(String((body && body.error) || "HTTP " + result.status));
							setData(null);
						} else {
							setData(body);
							setError(null);
							setFetchedAt(new Date());
						}
					} catch (cause) {
						if (!alive) return;
						setError(String((cause && cause.message) || cause));
						setData(null);
					} finally {
						if (alive) setBusy(false);
					}
				};
				void load();
				const timer = window.setInterval(load, refreshMs);
				return () => {
					alive = false;
					window.clearInterval(timer);
				};
			}, [stamp, refreshMs]);

			// Coming back to the page (App backgrounded, engine restarted) re-reads.
			react.useEffect(() => {
				const onVisible = () => {
					if (document.visibilityState === "visible") setStamp((n) => n + 1);
				};
				document.addEventListener("visibilitychange", onVisible);
				return () => document.removeEventListener("visibilitychange", onVisible);
			}, []);

			// Re-render twice a minute so the "resets in" countdown advances.
			react.useEffect(() => {
				const timer = window.setInterval(() => setTick((n) => n + 1), 30000);
				return () => window.clearInterval(timer);
			}, []);

			// Refresh the editable settings draft from the host unless the user
			// has unsaved edits. The serialized key avoids resetting the form on
			// every quota poll (the status object is new each response).
			const configKey = config === null
				? ""
				: [config.baseUrl, config.cacheMs, config.refreshMs, config.modelsCacheMs, config.requestTimeoutMs, config.injectSessionHeader, config.showModels, config.showDiagnostics].join("\u0000");
			react.useEffect(() => {
				if (config === null || configDirty.current) return;
				setConfigDraft({
					baseUrl: config.baseUrl,
					cacheMs: config.cacheMs,
					refreshMs: config.refreshMs,
					modelsCacheMs: typeof config.modelsCacheMs === "number" ? config.modelsCacheMs : 300_000,
					requestTimeoutMs: typeof config.requestTimeoutMs === "number" ? config.requestTimeoutMs : 20_000,
					injectSessionHeader: config.injectSessionHeader,
					showModels: config.showModels,
					showDiagnostics: config.showDiagnostics
				});
			}, [configKey]);

			// Model catalog: fetched separately from quota, cached host-side for
			// five minutes, and refreshed whenever the key or endpoint changes.
			const showModels = config === null || config.showModels !== false;
			react.useEffect(() => {
				if (keyStatus !== null && keyStatus.configured !== true) {
					setModels(null);
					setModelsError(null);
					setModelsBusy(false);
					return;
				}
				if (!keyStatus || !showModels) return;
				let alive = true;
				setModelsBusy(true);
				setModelsError(null);
				const url = MODELS_ROUTE + (modelsStamp > 0 ? "?refresh=1" : "");
				fetchJson(url)
					.then((result) => {
						if (!alive) return;
						const body = result.body;
						if (!result.ok || body === null || body.error) {
							setModelsError(String((body && body.error) || "HTTP " + result.status));
						} else {
							setModels(body);
							if (!modelDirty.current) setModelSel(Array.isArray(body.enabled) ? body.enabled : []);
							setModelsError(null);
						}
					})
					.catch((cause) => {
						if (alive) setModelsError(String((cause && cause.message) || cause));
					})
					.finally(() => {
						if (alive) setModelsBusy(false);
					});
				return () => { alive = false; };
			}, [keyStatus?.configured, keyStatus?.fingerprint, config?.showModels, config?.baseUrl, modelsStamp]);

			/**
			 * Persist the model allowlist (or drop it) through the plugin's own
			 * route; the host writes `llm-pi-ai`'s provider profile.
			 */
			const saveModelSelection = async (restore) => {
				// Saved selections can reference retired or non-chat ids. Drop those
				// before posting: the host validates against the live catalog, and the
				// warning above promises exactly this cleanup.
				const selectable = new Set(
					models && Array.isArray(models.models)
						? models.models.filter(model => model.type === "chat").map(model => model.id)
						: []
				);
				const cleaned = [...new Set((Array.isArray(modelSel) ? modelSel : []).filter(id => selectable.has(id)))];
				if (!restore && cleaned.length === 0) {
					setModelsError(t("models.needOne"));
					return;
				}
				setModelSaving(true);
				setModelsError(null);
				setModelNotice(null);
				try {
					const res = await fetch(MODELS_ROUTE, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(restore ? { restore: true } : { enabled: cleaned })
					});
					const body = await res.json().catch(() => null);
					if (!res.ok || body === null || body.error) throw new Error(String((body && body.error) || ("HTTP " + res.status)));
					modelDirty.current = false;
					const savedCount = typeof body.modelsCount === "number" ? body.modelsCount : cleaned.length;
					if (!restore) setModelSel(cleaned);
					setModelNotice(restore ? t("models.restored", { n: savedCount }) : t("models.savedCount", { n: savedCount }));
					setModelsStamp((n) => n + 1);
				} catch (cause) {
					setModelsError(String((cause && cause.message) || cause));
				} finally {
					setModelSaving(false);
				}
			};

			/** Stage one settings edit; the host is only written on Save. */
			const updateConfigDraft = (patch) => {
				configDirty.current = true;
				setConfigDraft(current => current === null ? current : { ...current, ...patch });
				setConfigError(null);
				setConfigNotice(null);
			};

			/** Drop local edits and restore the live host config. */
			const discardConfig = () => {
				configDirty.current = false;
				if (config !== null) {
					setConfigDraft({
						baseUrl: config.baseUrl,
						cacheMs: config.cacheMs,
						refreshMs: config.refreshMs,
						injectSessionHeader: config.injectSessionHeader,
						showModels: config.showModels,
						showDiagnostics: config.showDiagnostics
					});
				}
				setConfigError(null);
				setConfigNotice(null);
			};

			/** Persist only the changed fields through the plugin's own settings namespace. */
			const saveConfig = async () => {
				if (!configDraft || !keyStatus || !keyStatus.settingsNs) {
					setConfigError(t("config.unavailable"));
					return;
				}
				const baseUrl = String(configDraft.baseUrl || "").trim();
				let parsedUrl;
				try {
					parsedUrl = new URL(baseUrl);
				} catch {
					setConfigError(t("config.invalidUrl"));
					return;
				}
				if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
					setConfigError(t("config.invalidUrl"));
					return;
				}
				const refreshMs = Number(configDraft.refreshMs);
				const cacheMs = Number(configDraft.cacheMs);
				const ops = [];
				if (baseUrl !== config.baseUrl) ops.push({ op: "set", path: ["baseUrl"], value: baseUrl });
				if (refreshMs !== config.refreshMs) ops.push({ op: "set", path: ["refreshMs"], value: refreshMs });
				if (cacheMs !== config.cacheMs) ops.push({ op: "set", path: ["cacheMs"], value: cacheMs });
				const modelsCacheMs = Number(configDraft.modelsCacheMs);
				const requestTimeoutMs = Number(configDraft.requestTimeoutMs);
				if (modelsCacheMs !== config.modelsCacheMs) ops.push({ op: "set", path: ["modelsCacheMs"], value: modelsCacheMs });
				if (requestTimeoutMs !== config.requestTimeoutMs) ops.push({ op: "set", path: ["requestTimeoutMs"], value: requestTimeoutMs });
				if ((configDraft.injectSessionHeader === true) !== (config.injectSessionHeader === true)) {
					ops.push({ op: "set", path: ["injectSessionHeader"], value: configDraft.injectSessionHeader === true });
				}
				if ((configDraft.showModels !== false) !== (config.showModels !== false)) {
					ops.push({ op: "set", path: ["showModels"], value: configDraft.showModels !== false });
				}
				if ((configDraft.showDiagnostics === true) !== (config.showDiagnostics === true)) {
					ops.push({ op: "set", path: ["showDiagnostics"], value: configDraft.showDiagnostics === true });
				}
				if (ops.length === 0) {
					setConfigNotice(t("config.noChange"));
					return;
				}
				setConfigBusy(true);
				setConfigError(null);
				setConfigNotice(null);
				try {
					await mutatePluginSettings(keyStatus.settingsNs, ops, t);
					configDirty.current = false;
					setConfigNotice(t("config.saved"));
					forceRefresh.current = true;
					setStamp((n) => n + 1);
					setModelsStamp((n) => n + 1);
				} catch (cause) {
					setConfigError(t("config.failed", { error: String((cause && cause.message) || cause) }));
				} finally {
					setConfigBusy(false);
				}
			};

			/** Probe the current gateway/key with one uncached models request. */
			const testConnection = async () => {
				setProbe({ state: "busy" });
				try {
					const res = await fetch(MODELS_ROUTE + "?refresh=1", { cache: "no-store" });
					const body = await res.json().catch(() => null);
					if (!res.ok || body === null || body.error) {
						throw new Error(String((body && body.error) || "HTTP " + res.status));
					}
					const count = Array.isArray(body.models) ? body.models.length : 0;
					setModels(body);
					setModelsError(null);
					setProbe({ state: "ok", count, latencyMs: typeof body.latencyMs === "number" ? body.latencyMs : 0 });
				} catch (cause) {
					setProbe({ state: "error", error: String((cause && cause.message) || cause) });
				}
			};

			const keyInfo = keyStatus;
			const diagnostics = {
				key: keyInfo === null ? null : {
					configured: keyInfo.configured,
					ref: keyInfo.ref,
					source: keyInfo.source,
					fingerprint: keyInfo.fingerprint,
					targetRef: keyInfo.targetRef,
					writable: keyInfo.writable,
					model: keyInfo.model,
					candidates: keyInfo.candidates
				},
				config: keyInfo === null ? null : keyInfo.config,
				defaultModel: keyInfo === null ? null : keyInfo.defaultModel,
				sessionHeader: data && data.sessionHeader ? data.sessionHeader : null,
				models: models === null ? null : {
					count: Array.isArray(models.models) ? models.models.length : 0,
					chatCount: Array.isArray(models.models) ? models.models.filter(model => model.type === "chat").length : 0,
					enabledCount: Array.isArray(models.enabled) ? models.enabled.length : 0,
					stale: models.stale === true,
					staleIds: Array.isArray(models.staleIds) ? models.staleIds : [],
					missingIds: Array.isArray(models.missingIds) ? models.missingIds : [],
					managedRoute: models.managedRoute ?? null,
					fetchedAt: models.fetchedAt,
					latencyMs: models.latencyMs
				}
			};
			const diagnosticsText = JSON.stringify(diagnostics, null, 2);
			const copyDiagnostics = async () => {
				const ok = await copyText(diagnosticsText);
				setDiagNotice(ok ? t("diag.copied") : t("diag.copyFailed"));
				window.setTimeout(() => setDiagNotice(null), 3000);
			};

			const windows = [];
			if (data && data.usage && typeof data.usage === "object") {
				for (const spec of WINDOWS) {
					const win = data.usage[spec.key];
					const remaining = win && typeof win.percent === "number" ? remainingOf(win.percent) : null;
					windows.push(jsxs("article", {
						className: "ocgq-card",
						children: [
							jsxs("div", {
								className: "ocgq-card-head",
								children: [
									jsx("span", { className: "ocgq-name", children: t(spec.labelKey) }),
									jsxs("span", {
										className: "ocgq-sec-actions",
										children: [
											win && typeof win.status === "string" && win.status !== "ok"
												? jsx("span", { className: "ocgq-tag ocgq-tag-warn", children: t("quota.status", { status: win.status }) })
												: null,
											spec.hintKey ? jsx("span", { className: "ocgq-hint", children: t(spec.hintKey) }) : null
										]
									})
								]
							}),
							remaining === null
								? jsx("div", { className: "ocgq-reset", children: t("missing") })
								: jsxs(react.Fragment, {
									children: [
										jsxs("div", {
											className: "ocgq-value",
											children: [
												jsx("b", { children: Math.round(remaining) + "%" }),
												jsx("span", { children: t("remaining") })
											]
										}),
										jsx("div", {
											className: "ocgq-track",
											role: "progressbar",
											"aria-label": t(spec.labelKey),
											"aria-valuemin": 0,
											"aria-valuemax": 100,
											"aria-valuenow": Math.round(remaining),
											children: jsx("div", {
												className: "ocgq-fill",
												style: { width: remaining + "%", background: fillColor(remaining) }
											})
										}),
										jsxs("div", {
											className: "ocgq-meta",
											children: [
												jsx("span", { children: t("used", { pct: Math.round(win.percent) }) }),
												win.resetsAt
													? jsx("span", {
														className: "ocgq-reset",
														title: t("resetAt", { time: clock(win.resetsAt) }),
														children: t("countdown", { time: timeUntil(win.resetsAt, t) })
													})
													: null,
												win.resetsAt
													? jsx("span", { className: "ocgq-reset", children: t("resetAt", { time: clock(win.resetsAt) }) })
													: null,
												jsx("span", { className: "ocgq-share", children: t(spec.shareKey) })
											]
										}),
									]
								})
						]
					}, spec.key));
				}
			}

			return jsxs("section", {
				className: "ocgq",
				"aria-labelledby": id + "-title",
				children: [
					jsxs("div", {
						className: "ocgq-head",
						children: [
							jsxs("div", {
								children: [
									jsx("h2", { className: "ocgq-title", id: id + "-title", children: t("title") })
								]
							}),
							jsxs("div", {
								className: "ocgq-actions",
								children: [
									fetchedAt ? jsx("span", { className: "ocgq-updated", children: t("updated", { time: wallTime(fetchedAt) }) }) : null,
									jsx("button", {
										type: "button",
										className: "ocgq-btn",
										disabled: busy,
										onClick: () => {
											forceRefresh.current = true;
											setStamp((n) => n + 1);
										},
										children: t("refresh")
									})
								]
							})
						]
					}),
					jsx(KeyManager, {
						t,
						// Use bundle defaults without waiting for an upstream quota call.
						settingsNs: keyInfo?.settingsNs ?? NS,
						modelSettingsNs: keyInfo?.model?.settingsNs ?? "llm-pi-ai",
						reportedRef: keyInfo?.model?.route === MODEL_ROUTE ? keyInfo.model.apiKeyEnv : null,
						stamp,
						onUse: () => {
							forceRefresh.current = true;
							setStamp(n => n + 1);
							setModelsStamp(n => n + 1);
						}
					}, keyInfo?.settingsNs ?? NS),
					error
						? jsxs("div", {
							className: "ocgq-error",
							role: "alert",
							children: [
								jsx("b", { children: t("errorTitle") }),
								jsx("span", { children: error }),
								jsx("span", { children: t("errorHint") })
							]
						})
						: windows.length > 0
							? jsx("div", { className: "ocgq-grid", children: windows })
							: jsxs("div", {
								className: "ocgq-grid",
								"aria-busy": "true",
								children: [
									jsx("div", { className: "ocgq-skeleton" }, "a"),
									jsx("div", { className: "ocgq-skeleton" }, "b"),
									jsx("div", { className: "ocgq-skeleton" }, "c")
								]
							}),
					showModels
						? jsx(ModelsCard, {
							t,
							models,
							error: modelsError,
							busy: modelsBusy,
							query: modelQuery,
							onQuery: setModelQuery,
							filter: modelFilter,
							onFilter: setModelFilter,
							open: modelsOpen,
							onToggle: () => setModelsOpen(open => !open),
							onRefresh: () => setModelsStamp((n) => n + 1),
							selection: modelSel,
							onSelect: (id, on) => {
								modelDirty.current = true;
								setModelSel((prev) => {
									const next = new Set(prev || []);
									if (on) next.add(id); else next.delete(id);
									return [...next];
								});
							},
							onSelectAll: (ids) => { modelDirty.current = true; setModelSel(ids); },
							onSave: () => saveModelSelection(false),
							onRestore: () => saveModelSelection(true),
							dirty: modelDirty.current,
							saving: modelSaving,
							notice: modelNotice,
							defaultModel: keyInfo === null ? null : keyInfo.defaultModel,
							configured: keyInfo !== null && keyInfo.configured === true
						})
						: null,
					jsx(ConfigCard, {
						t,
						draft: configDraft,
						available: keyInfo !== null && keyInfo.settingsNs !== null && keyInfo.settingsNs !== undefined,
						dirty: configDirty.current,
						busy: configBusy,
						error: configError,
						notice: configNotice,
						probe,
						onEdit: updateConfigDraft,
						onSave: () => { void saveConfig(); },
						onDiscard: discardConfig,
						onTest: () => { void testConnection(); }
					}),
					config !== null && config.showDiagnostics === true
						? jsx(DiagnosticsCard, {
							t,
							text: diagnosticsText,
							onCopy: () => { void copyDiagnostics(); },
							notice: diagNotice
						})
						: null,
					jsx("div", { className: "ocgq-foot", children: t("foot", { seconds: Math.round(refreshMs / 1000) }) })
				]
			});
		}

		// ── cordis plugin entry ─────────────────────────────────────────────
		const inject = ["slots", "locale", "remote"];

		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-opencode-go-quota-settings: dictionaries");
			// Nested remote namespaces are services under `remote`; capture each
			// through an inject-scoped context instead of reading
			// `ctx.remote.credentials` from this plugin's own context.
			ctx.inject(["remote.credentials"], (remoteCtx) => {
				credentialsApi = remoteCtx.remote.credentials;
				return () => { credentialsApi = null; };
			});
			ctx.inject(["remote.settings"], (remoteCtx) => {
				settingsApi = remoteCtx.remote.settings;
				return () => { settingsApi = null; };
			});
			const register = () => ctx.slots.register({
				name: "settings.section",
				id: "opencode-go-quota",
				order: 14,
				label: () => ctx.locale.bind(NS)("nav"),
				locale: NS,
				inject: () => ({ t: ctx.locale.bind(NS) })
			}, QuotaPage);
			if (typeof ctx.slots.inject === "function") {
				ctx.slots.inject("settings.section", register);
			} else {
				ctx.effect(register, "dsh-opencode-go-quota-settings: settings page registration");
			}
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
