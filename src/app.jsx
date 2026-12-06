// app.jsx — WebClaw 软件商店主应用

const TWEAK_DEFAULTS = {
  accent: '#0A6CFF',
  density: 'regular',
  dark: false,
};

const tauriInvoke = (...args) => window.__TAURI__?.core?.invoke(...args);
const tauriListen = (...args) => window.__TAURI__?.event?.listen(...args);

const toIconUrl = (path) => {
  if (!path) return null;
  if (path.startsWith('data:')) return path;
  try { return window.__TAURI__.core.convertFileSrc(path); }
  catch { return null; }
};
const withIconUrl = (item) => ({ ...item, iconUrl: toIconUrl(item.icon) });
const withCatalogOrder = (item, order) => ({ ...item, _order: order });

const GROUP_META = {
  ai: { label: 'AI 编程助手', sub: '终端、代理与智能开发工具', icon: 'terminal' },
  dev: { label: '开发工具', sub: '编辑器、IDE 与工程工具', icon: 'fileText' },
  social: { label: '社交通讯', sub: '桌面沟通与协作应用', icon: 'store' },
  media: { label: '音视频工具', sub: '录制、剪辑与媒体处理', icon: 'scan' },
  graphics: { label: '图形设计', sub: '图片编辑、截图与视觉工具', icon: 'settings' },
  network: { label: '网络工具', sub: '网络分析、安全与连接工具', icon: 'refresh' },
  office: { label: '办公效率', sub: '文档、笔记与生产力工具', icon: 'fileText' },
};

function itemGlyph(item) {
  const words = String(item.name || '?').replace(/[^a-zA-Z0-9\u4e00-\u9fa5 ]/g, ' ').trim().split(/\s+/);
  if (!words.length) return '?';
  const ascii = words.filter(w => /[a-zA-Z0-9]/.test(w));
  if (ascii.length >= 2) return (ascii[0][0] + ascii[1][0]).toUpperCase();
  return (ascii[0] || words[0]).slice(0, 2).toUpperCase();
}

function mapState(state) {
  if (state === 'not_installed') return 'installable';
  if (state === 'up_to_date') return 'uptodate';
  if (state === 'upgradable') return 'upgradable';
  if (state === 'runtime_outdated') return 'outdated';
  if (state === 'unsupported') return 'unsupported';
  return 'checking';
}

const RUNTIME_OUTDATED_TEXT = 'WebClaw 镜像运行时过旧，需要一次性升级镜像';

// broker 报告的 runtime-catalog 状态；fresh 不需要提示。
const CATALOG_STATE_TEXT = {
  stale: '软件目录较旧',
  offline: '软件目录离线（使用缓存）',
  missing: '软件目录尚未下载',
  untrusted: '软件目录不可信，已忽略',
  not_in_catalog: '未收录于软件目录',
  unknown: '软件目录状态未知',
};

function catalogHint(item) {
  return CATALOG_STATE_TEXT[item.catalog_state] || null;
}

function nowTime() {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

function ClawMark({ s = 22 }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none">
      <path d="M7 5.5c2.5 2 3.4 5 3 9.5" stroke="#fff" strokeWidth="2" strokeLinecap="round"/>
      <path d="M12 4.5c2.4 2.6 3 6 2 10.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".85"/>
      <path d="M17 5.5c1.9 2.6 2 5.8.6 9.6" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".7"/>
      <circle cx="12" cy="18.5" r="1.5" fill="#fff"/>
    </svg>
  );
}

function MiniIcon({ name, size = 14, stroke = 1.6 }) {
  return <Icon name={name} size={size} stroke={stroke}/>;
}

function StoreIcon({ item, size }) {
  const [imgErr, setImgErr] = React.useState(false);
  const style = size ? { width: size, height: size } : undefined;
  return (
    <div className="app-icon" style={style}>
      {item.iconUrl && !imgErr
        ? <img className="app-icon-img" src={item.iconUrl} alt="" onError={() => setImgErr(true)}/>
        : <span className="mono-glyph">{itemGlyph(item)}</span>}
    </div>
  );
}

function StoreButton({ item, onInstall, onUpgrade, onRecheck }) {
  if (item.state === 'not_installed') {
    return <button className="pill-btn" onClick={() => onInstall(item)}>安装</button>;
  }
  if (item.state === 'upgradable') {
    return <button className="pill-btn" onClick={() => onUpgrade(item)}>更新</button>;
  }
  if (item.state === 'up_to_date') {
    return <button className="pill-btn open" disabled>最新</button>;
  }
  if (item.state === 'runtime_outdated') {
    return <button className="pill-btn disabled" disabled title={item.error || RUNTIME_OUTDATED_TEXT}>需升级镜像</button>;
  }
  if (item.state === 'unsupported') {
    return <button className="pill-btn disabled" disabled title={item.error || ''}>不支持</button>;
  }
  return <button className="pill-btn disabled" onClick={() => onRecheck(item.id)}>检测</button>;
}

function ProductLinks({ item, onOpenExternal, entitlement, compact = false }) {
  if (!item.store_slug && !item.official_url) return null;
  const storeUrl = item.store_slug
    ? `https://store.qhkly.com/products/${encodeURIComponent(item.store_slug)}`
    : null;
  // entitlement 为 undefined 表示未登录/权益未知，此时保持中性文案
  const storeLabel = entitlement === undefined ? '套餐与购买'
    : entitlement ? '查看套餐' : '前往购买';
  return (
    <div className={`product-links ${compact ? 'compact' : ''}`}>
      {item.official_url && (
        <button className="product-link" onClick={() => onOpenExternal(item.official_url, `${item.name} 官网`)}>
          产品官网
        </button>
      )}
      {storeUrl && (
        <button className="product-link" onClick={() => onOpenExternal(storeUrl, `${item.name} 套餐`)}>
          {storeLabel}
        </button>
      )}
    </div>
  );
}

function formatExpiry(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('zh-CN');
}

/**
 * 权益徽章。只在已登录且该条目关联了 store 商品时出现——未登录时整个界面
 * 应该和接入前完全一样，不能因为没登录就显得功能缺失。
 *
 * 它只是提示，不影响安装按钮。真正的授权校验由各软件自己启动时做。
 */
function EntitlementBadge({ item, entitlement }) {
  if (!item.store_slug || entitlement === undefined) return null;
  if (!entitlement) return <span className="ent-badge">未购买</span>;
  const expiry = formatExpiry(entitlement.expires_at);
  return (
    <span className="ent-badge owned" title={expiry ? `有效期至 ${expiry}` : '永久授权'}>
      已拥有{expiry ? ` · ${expiry}` : ''}
    </span>
  );
}

function StoreCard({ item, selected, onSelect, onInstall, onUpgrade, onRecheck, onOpenExternal, entitlementOf }) {
  const entitlement = entitlementOf(item);
  const state = mapState(item.state);
  const hint = catalogHint(item);
  let meta;
  if (state === 'outdated') {
    meta = <span className="sc-warn" title={item.error || ''}>镜像运行时过旧</span>;
  } else if (state === 'unsupported') {
    meta = <span className="sc-warn" title={item.error || ''}>{item.error || '当前环境不支持'}</span>;
  } else if (state === 'checking' && item.installed_version) {
    // 已安装但拿不到最新版本（目录离线/未收录等）：不能显示成「未安装」
    meta = <><span className="ver">{item.installed_version}</span><span className="dot-sep"/><span className="sc-warn" title={item.error || ''}>{hint || '无法获取最新版本'}</span></>;
  } else if (state === 'checking') {
    meta = <span className="dots-loading" title={item.error || ''}>{item.error ? '检测失败' : '检测中'}</span>;
  } else if (state === 'upgradable') {
    meta = (
      <>
        <span className="ver">{item.installed_version || '已安装'}</span>
        <span className="ver-arrow">→</span>
        <span className="up">{item.latest_version || '最新版'}</span>
        <span className="dot-sep"/>
        {item.category}
      </>
    );
  } else if (state === 'installable') {
    meta = <>{item.latest_version || '最新版'}<span className="dot-sep"/>远端源</>;
  } else {
    meta = <><span className="ver">{item.installed_version || item.latest_version || '已安装'}</span><span className="dot-sep"/>{item.category}</>;
  }

  return (
    <div className={`store-card ${selected ? 'selected' : ''}`}>
      <StoreIcon item={item}/>
      <div className="sc-body">
        <div className="sc-name">
          <span className="sc-name-text">{item.name}</span>
          <EntitlementBadge item={item} entitlement={entitlement}/>
        </div>
        <div className="sc-desc">{item.desc || item.group || item.category}</div>
        <div className="sc-meta">{meta}</div>
        {hint && state !== 'checking' && state !== 'outdated' && item.catalog_state !== 'not_in_catalog' && <div className="sc-hint">{hint}</div>}
        <ProductLinks item={item} onOpenExternal={onOpenExternal} entitlement={entitlement} compact/>
      </div>
      <div className="sc-action">
        <button className={`card-checkbox ${selected ? 'on' : ''}`} onClick={() => onSelect(item.id)} title={selected ? '取消选中' : '加入批量'}/>
        <StoreButton item={item} onInstall={onInstall} onUpgrade={onUpgrade} onRecheck={onRecheck}/>
      </div>
    </div>
  );
}

function Hero({ item, onInstall, onUpgrade, onRecheck, onOpenExternal, entitlementOf }) {
  if (!item) return null;
  const entitlement = entitlementOf(item);
  const action = (() => {
    if (item.state === 'not_installed') return <button className="hero-btn" onClick={() => onInstall(item)}><MiniIcon name="download" size={15}/> 安装</button>;
    if (item.state === 'upgradable') return <button className="hero-btn" onClick={() => onUpgrade(item)}><MiniIcon name="download" size={15}/> 更新到 {item.latest_version || '最新版'}</button>;
    if (item.state === 'up_to_date') return <button className="hero-btn" disabled><MiniIcon name="check" size={15}/> 已是最新</button>;
    if (item.state === 'runtime_outdated') return <button className="hero-btn" disabled title={item.error || ''}><MiniIcon name="alert" size={15}/> 需升级镜像</button>;
    if (item.state === 'unsupported') return <button className="hero-btn" disabled title={item.error || ''}><MiniIcon name="alert" size={15}/> 当前环境不支持</button>;
    return <button className="hero-btn" onClick={() => onRecheck(item.id)}><MiniIcon name="refresh" size={15}/> 重新检测</button>;
  })();
  return (
    <div className="hero">
      <div className="hero-watermark">{itemGlyph(item)}</div>
      <div className="hero-eyebrow">本周精选 · {GROUP_META[item.group]?.label || item.category}</div>
      <div className="hero-title">{item.name}<EntitlementBadge item={item} entitlement={entitlement}/></div>
      <div className="hero-pitch">{item.desc || '来自 WebClaw 软件源的精选工具，可按需安装和更新。'}</div>
      <div className="hero-actions">
        {action}
        <ProductLinks item={item} onOpenExternal={onOpenExternal} entitlement={entitlement}/>
      </div>
    </div>
  );
}

/** 容器 broker 运行时不可用时的一次性提示；catalog 异常时给出简短说明。 */
function RuntimeBanner({ report }) {
  if (!report) return null;
  const { runtime, catalog_state: catalogState, catalog_error: catalogError } = report;
  if (runtime && runtime.state !== 'ok') {
    return (
      <div className="runtime-banner warn">
        <MiniIcon name="alert" size={15}/>
        <div>
          <div className="rb-title">{RUNTIME_OUTDATED_TEXT}</div>
          <div className="rb-sub">
            系统/桌面软件的安装与升级需要新版镜像的受控入口（webclaw-app-admin v2）。
            AI 命令行工具（Claude Code、Codex 等）不受影响。{runtime.message ? `详情：${runtime.message}` : ''}
          </div>
        </div>
      </div>
    );
  }
  const text = catalogError ? `软件目录状态读取失败：${catalogError}` : CATALOG_STATE_TEXT[catalogState];
  if (!text) return null;
  return (
    <div className="runtime-banner">
      <MiniIcon name="alert" size={15}/>
      <div><div className="rb-sub">{text}，部分软件可能无法显示最新版本。</div></div>
    </div>
  );
}

function AccountArea({ auth, busy, onLogin, onLogout }) {
  if (!auth?.logged_in) {
    return (
      <button className="scan-btn" onClick={onLogin} disabled={busy}>
        <MiniIcon name="store" size={14}/>
        {busy ? '等待浏览器登录...' : '登录'}
      </button>
    );
  }
  return (
    <div className="account-chip" title={auth.email}>
      <span className="account-email">{auth.email}</span>
      <button className="account-logout" onClick={onLogout} title="退出登录">
        <MiniIcon name="x" size={12}/>
      </button>
    </div>
  );
}

const formatWalletMoney = (currency, minor) => {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'code' }).format(minor / 100);
  } catch { return currency + ' ' + (minor / 100).toFixed(2); }
};

const formatWalletQ = (quota) => {
  if (!Number.isSafeInteger(quota)) return null;
  const n = BigInt(quota < 0 ? -quota : quota);
  const whole = n / BigInt(500000);
  const fraction = ((n % BigInt(500000)) * BigInt(2)).toString().padStart(6, '0').replace(/0+$/, '');
  return (quota < 0 ? '-' : '') + whole.toString() + (fraction ? '.' + fraction : '') + ' Q';
};

function CreditsPanel({ auth, onOpenExternal }) {
  const account = auth?.logged_in ? auth.email : null;
  const [wallet, setWallet] = React.useState(null);
  const [refresh, setRefresh] = React.useState(0);

  React.useEffect(() => {
    if (!account) { setWallet(null); return; }
    let active = true;
    setWallet({ account, status: 'loading' });
    Promise.resolve(tauriInvoke('read_desktop_wallet')).then(data => {
      if (!active) return;
      if (!data || !Array.isArray(data.balances)) throw new Error('wallet_unavailable');
      setWallet({ account, status: 'ready', data });
    }).catch(error => {
      if (active) {
        const code = typeof error === 'string' ? error : error?.message;
        const reason = code === 'wallet_timeout' || code === 'wallet_network_error' ? '网络连接异常，请刷新'
          : code === 'wallet_http_401' || code === 'wallet_http_403' || code === 'wallet_login_required' ? '账户验证失败，请重新登录'
          : code === 'wallet_invalid_response' ? '余额数据异常，请刷新'
          : '暂时无法获取，请刷新';
        setWallet({ account, status: 'unavailable', reason });
      }
    });
    return () => { active = false; };
  }, [account, refresh]);

  // Read again when returning from the browser; no recurring polling.
  React.useEffect(() => {
    if (!account) return;
    const reload = () => setRefresh(v => v + 1);
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [account]);

  const visible = account && wallet?.account === account ? wallet : null;
  return (
    <section className="credits-panel" aria-label="WebClaw Credits">
      <div className="credits-heading"><div className="credits-brand"><img src="assets/webclaw-credits.png" alt=""/><strong>WebClaw Credits</strong></div>
        {account && <button type="button" className="credits-refresh" title="刷新余额" aria-label="刷新余额" onClick={() => setRefresh(v => v + 1)}><MiniIcon name="refresh" size={13}/></button>}
      </div>
      <div className="credits-label">充值余额</div>
      <div className="credits-balances" aria-live="polite">
        {!account ? '登录后查看' : visible?.status === 'ready' ? (
          <>
            {Number.isSafeInteger(visible.data.prepaidQuota) ? (
              <>
                <div>{formatWalletQ(Math.max(0, visible.data.prepaidQuota))}</div>
                {visible.data.prepaidQuota < 0 && <small>待补额度 {formatWalletQ(-visible.data.prepaidQuota)}</small>}
                <small>1 Q 对应 1 美元的 AI 服务计价价值</small>
              </>
            ) : <small>暂时无法获取 Q 点数</small>}
            {visible.data.balances.length > 0 && (
              <details><summary>原币余额（对账参考）</summary>
                {visible.data.balances.map((b, i) => <small key={b.currency + i}>{formatWalletMoney(b.currency, b.amountMinor)}</small>)}
              </details>
            )}
          </>
        ) : visible?.status === 'unavailable' ? visible.reason : '读取中…'}
      </div>
      <div className="credits-actions">
        <button type="button" className="scan-btn" onClick={() => onOpenExternal('https://store.qhkly.com/credits', 'WebClaw Credits')}>点数与充值</button>
        <button type="button" className="scan-btn" onClick={() => onOpenExternal('https://store.qhkly.com/account', '账户与订单')}>订单</button>
      </div>
    </section>
  );
}

// Published Store products are independent of the machine's installable tool manifest.
const CatalogProductIcon = ({ product, local }) => {
  const sources = [...globalThis.storeProductIconSources(product.slug), ...(local?.iconUrl ? [local.iconUrl] : [])];
  const [index, setIndex] = React.useState(0);
  return index < sources.length
    ? <img className="catalog-glyph catalog-local-icon" src={sources[index]} alt="" onError={() => setIndex(i => i + 1)}/>
    : <span className="catalog-glyph">{String(product.icon || product.name).slice(0, 3)}</span>;
};

function PublicStoreCatalog({ query, onOpenExternal, items, onInstall, onUpgrade, entitlementOf }) {
  const [state, setState] = React.useState({ status: 'loading', products: [] });
  const [attempt, setAttempt] = React.useState(0);
  const [category, setCategory] = React.useState('');
  const [locale, setLocale] = React.useState(() => navigator.language?.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en');
  const zh = locale === 'zh-CN';
  React.useEffect(() => {
    let active = true;
    setState({ status: 'loading', products: [] });
    Promise.resolve().then(() => tauriInvoke('read_store_catalog', { locale })).then(data => {
      if (!data || !Array.isArray(data.products)) throw new Error('catalog_invalid_response');
      if (active) setState({ status: 'ready', products: data.products });
    }).catch(() => {
      if (active) setState({ status: 'error', products: [] });
    });
    return () => { active = false; };
  }, [attempt, locale]);
  const categories = [...new Set(state.products.map(p => p.category))];
  const categoryLabels = {
    ai: ['AI 应用', 'AI applications'],
    'dev-tools': ['开发工具', 'Developer tools'],
    security: ['安全工具', 'Security'],
    free: ['免费软件', 'Free software'],
    dev: ['开发工具', 'Development'],
    social: ['社交通讯', 'Communication'],
    media: ['音视频工具', 'Media'],
    graphics: ['图形设计', 'Design'],
    network: ['网络工具', 'Network'],
    office: ['办公效率', 'Productivity'],
  };
  const categoryName = key => categoryLabels[key]?.[zh ? 0 : 1] || key;
  const visible = state.products.filter(p => (!category || p.category === category) &&
    [p.name, p.tagline, p.slug, categoryName(p.category), ...(p.tags || [])].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const priceText = product => {
    const currency = zh ? 'CNY' : 'USD';
    const rows = product.plans.flatMap(plan => plan.billingCycle === 'free' ? [] : plan.prices.filter(p => p.amountMinor > 0).map(p => ({ ...p, cycle: plan.billingCycle })));
    const preferred = rows.filter(p => p.currency === currency);
    const chosen = preferred.length ? preferred : rows.filter(p => p.currency === (zh ? 'USD' : 'CNY'));
    const monthly = chosen.filter(p => p.cycle === 'monthly');
    const options = monthly.length ? monthly : chosen;
    const price = options.reduce((min, p) => !min || p.amountMinor < min.amountMinor ? p : min, null);
    const free = product.freePlans?.length ? (zh ? '有免费版' : 'Free tier') : '';
    if (!price) return free || (zh ? '查看官网' : 'See website');
    const cycle = ({monthly: zh ? '/月' : '/mo', yearly: zh ? '/年' : '/yr', lifetime: ''})[price.cycle] || '';
    const amount = new Intl.NumberFormat(locale, { style: 'currency', currency: price.currency }).format(price.amountMinor / 100);
    return [free, amount + cycle].filter(Boolean).join(' · ');
  };
  return <section className="public-catalog">
    <div className="catalog-toolbar">
      <div><strong>{zh ? 'WebClaw 软件目录' : 'WebClaw catalog'}</strong><div className="catalog-sub">{zh ? '与官网同步的产品、价格和购买入口' : 'Live products, prices and purchase links from the website'}</div></div>
      <select aria-label="目录语言" value={locale} onChange={e => { setCategory(''); setLocale(e.target.value); }}><option value="zh-CN">简体中文</option><option value="en">English</option></select>
      <button className="scan-btn" onClick={() => setAttempt(v => v + 1)}>{zh ? '刷新' : 'Refresh'}</button>
    </div>
    {state.status === 'loading' ? <div className="empty"><div className="t">{zh ? '正在读取商店目录…' : 'Loading catalog…'}</div></div>
      : state.status === 'error' ? <div className="empty"><div className="t">{zh ? '暂时无法读取商店目录' : 'Catalog unavailable'}</div><button className="scan-btn" onClick={() => setAttempt(v => v + 1)}>{zh ? '重试' : 'Retry'}</button></div>
      : <>
        <div className="catalog-filters">
          <button className={!category ? 'catalog-filter active' : 'catalog-filter'} onClick={() => setCategory('')}>{zh ? '全部' : 'All'}</button>
          {categories.map(key => <button key={key} className={category === key ? 'catalog-filter active' : 'catalog-filter'} onClick={() => setCategory(key)}>{categoryName(key)}</button>)}
          <span className="catalog-sub">{visible.length} {zh ? '个产品' : 'products'}</span>
        </div>
        <div className="shelf-grid">{visible.map(product => {
          const local = globalThis.resolveStoreLocalItem(product, items);
          const action = globalThis.storeLocalAction(local);
          const entitlement = entitlementOf({ store_slug: product.slug });
          const labels = {
            installed: zh ? '已安装' : 'Installed',
            upgrade: zh ? '可更新' : 'Update available',
            install: zh ? '可安装' : 'Available to install',
            unsupported: zh ? '当前环境不支持' : 'Not supported here',
            checking: zh ? '待检测' : 'Pending scan',
            external: zh ? '官网获取' : 'Get from website',
          };
          return <article className="catalog-product" key={product.slug}>
            <div className="catalog-product-top"><CatalogProductIcon key={product.slug} product={product} local={local}/>
              <div><strong>{product.name}</strong><div className="catalog-sub">{categoryName(product.category)}</div></div></div>
            <p>{product.tagline}</p>
            <div className="catalog-local-state"><span>{labels[action]}</span>{local?.installed_version && <span>{local.installed_version}</span>}{entitlement && <span>{zh ? '已拥有权益' : 'Entitled'}</span>}</div>
            <div className="catalog-product-bottom"><span>{priceText(product)}</span>
              <div className="catalog-product-actions">
                <button className="scan-btn" onClick={() => onOpenExternal('https://store.qhkly.com/' + (zh ? 'zh' : 'en') + '/products/' + encodeURIComponent(product.slug), product.name)}>{zh ? '详情与获取' : 'View product'}</button>
                {action === 'install' && <button className="pill-btn" onClick={() => onInstall(local)}>{zh ? '安装' : 'Install'}</button>}
                {action === 'upgrade' && <button className="pill-btn" onClick={() => onUpgrade(local)}>{zh ? '更新' : 'Update'}</button>}
              </div>
            </div>
          </article>;
        })}</div>
        {!visible.length && <div className="empty"><div className="t">{zh ? '没有找到相关软件' : 'No matching products'}</div></div>}
      </>}
  </section>;
}

function Shelf({ title, sub, items, more, onMore, selected, onSelect, onInstall, onUpgrade, onRecheck, onOpenExternal, entitlementOf }) {
  if (!items.length) return null;
  return (
    <div className="shelf">
      <div className="shelf-head">
        <span className="shelf-title">{title}</span>
        {sub && <span className="shelf-sub">{sub}</span>}
        {more && <span className="shelf-more" onClick={onMore}>{more} <MiniIcon name="chevronDown" size={12}/></span>}
      </div>
      <div className="shelf-grid">
        {items.map(item => (
          <StoreCard
            key={item.id}
            item={item}
            selected={selected.has(item.id)}
            onSelect={onSelect}
            onInstall={onInstall}
            onUpgrade={onUpgrade}
            onRecheck={onRecheck}
            onOpenExternal={onOpenExternal}
            entitlementOf={entitlementOf}
          />
        ))}
      </div>
    </div>
  );
}

function App() {
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);
  const [platform, setPlatform] = React.useState(null);
  const [manifestSource, setManifestSource] = React.useState('');
  const [items, setItems] = React.useState([]);
  const [section, setSection] = React.useState('catalog');
  const [query, setQuery] = React.useState('');
  const [selected, setSelected] = React.useState(new Set());
  const [modal, setModal] = React.useState(null);
  const [actionState, setActionState] = React.useState(null);
  const [log, setLog] = React.useState(window.INITIAL_LOG);
  const [logOpen, setLogOpen] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [scriptsState, setScriptsState] = React.useState(null);
  const [lastScan, setLastScan] = React.useState('');
  const [inited, setInited] = React.useState(false);
  const [auth, setAuth] = React.useState(null);
  const [authBusy, setAuthBusy] = React.useState(false);
  const [entitlements, setEntitlements] = React.useState(null);
  const [runtimeReport, setRuntimeReport] = React.useState(null);

  const addLog = React.useCallback((msg, tone = 'sys') => {
    setLog(L => [...L, { ts: nowTime(), msg, tone }].slice(-80));
  }, []);

  const doScan = React.useCallback(async (platformKey) => {
    if (!tauriInvoke || !platformKey) return;
    setScanning(true);
    addLog(`扫描 ${platformKey} 平台软件清单...`, 'sys');
    let unlisten = null;
    try {
      const catalog = await tauriInvoke('get_platform_catalog', { platform: platformKey });
      setItems(catalog.map((item, index) => withIconUrl(withCatalogOrder(item, index))));
      if (tauriListen) {
        unlisten = await tauriListen('catalog-item-update', ev => {
          const updated = ev.payload;
          if (!updated?.id) return;
          setItems(prev => prev.map(i =>
            i.id === updated.id ? withIconUrl({ ...i, ...updated, icon: i.icon, _order: i._order }) : i
          ));
        });
      }
      const checked = await tauriInvoke('check_latest', { platform: platformKey });
      setItems(prev => {
        const checkedMap = Object.fromEntries(checked.map(i => [i.id, i]));
        return prev.map(i => withIconUrl({ ...i, ...(checkedMap[i.id] || {}), icon: i.icon, _order: i._order }));
      });
      const ts = nowTime();
      setLastScan(ts);
      const instCount = checked.filter(i => i.installed_version).length;
      const outdatedCount = checked.filter(i => i.state === 'runtime_outdated').length;
      const upgCount = checked.filter(i => i.state === 'upgradable').length;
      addLog(`扫描完成：共 ${catalog.length} 项，已安装 ${instCount} 项，可升级 ${upgCount} 项${outdatedCount ? `，${outdatedCount} 项需升级镜像` : ''}`, 'ok');
    } catch (e) {
      addLog(`扫描失败：${stringifyError(e)}`, 'err');
    } finally {
      if (unlisten) unlisten();
      setScanning(false);
    }
  }, [addLog]);

  React.useEffect(() => {
    if (!tauriInvoke) {
      setInited(true);
      return;
    }
    async function init() {
      try {
        const info = await tauriInvoke('detect_platform');
        setPlatform(info);
        addLog(`平台：${info.label}（${info.os} / ${info.arch}）`, 'sys');
        // 远端清单拉取/解析失败时后端仍会用缓存或内置清单，不能因此中断扫描。
        try {
          const src = await tauriInvoke('refresh_manifest');
          setManifestSource(src);
          addLog(`软件清单来源：${{ remote: '远端', cache: '缓存', bundled: '内置' }[src] || src}`, 'sys');
        } catch (e) {
          addLog(`远端软件清单不可用，使用本地清单：${stringifyError(e)}`, 'err');
        }
        if (info.in_container) {
          tauriInvoke('broker_runtime_status', { platform: info.key }).then(report => {
            setRuntimeReport(report);
            if (report?.runtime?.state && report.runtime.state !== 'ok') {
              addLog(`${RUNTIME_OUTDATED_TEXT}${report.runtime.message ? `：${report.runtime.message}` : ''}`, 'err');
            } else if (report?.catalog_state && report.catalog_state !== 'fresh') {
              addLog(`软件目录状态：${CATALOG_STATE_TEXT[report.catalog_state] || report.catalog_state}`, 'sys');
            }
          }).catch(e => addLog(`读取镜像运行时状态失败：${stringifyError(e)}`, 'err'));
          setScriptsState('updating');
          tauriInvoke('refresh_scripts').then(r => {
            if (r === 'skipped:broker-v2') {
              // v2 镜像：安装策略以镜像内受信版本为准，不再从远程热更新 root 安装脚本
              setScriptsState(null);
              addLog('broker v2 使用镜像内受信安装策略；仅刷新 runtime catalog', 'sys');
            } else if (r === 'updated') {
              setScriptsState('updated');
              addLog('安装脚本已从远端更新', 'ok');
              setTimeout(() => setScriptsState(null), 3000);
            } else if (r && r.startsWith('warn:')) {
              setScriptsState('warn');
              addLog(`安装脚本更新失败：${r.slice(5)}`, 'err');
            } else {
              setScriptsState(null);
            }
          }).catch(() => setScriptsState('warn'));
        }
        // 登录态和权益跟扫描并行：权益接口不通不应该拖慢软件清单
        tauriInvoke('auth_status').then(status => {
          setAuth(status);
          if (status.logged_in) {
            addLog(`已登录：${status.email}`, 'sys');
            loadEntitlements({ cachedFirst: true });
          }
        }).catch(() => { /* 读不到登录态就按未登录处理 */ });
        await doScan(info.key);
      } catch (e) {
        addLog(`初始化失败：${stringifyError(e)}`, 'err');
      } finally {
        setInited(true);
      }
    }
    init();
  }, [addLog, doScan, loadEntitlements]);

  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', t.dark ? 'dark' : 'light');
    document.documentElement.style.setProperty('--accent', t.accent);
    document.documentElement.style.setProperty('--accent-soft', tint(t.accent, t.dark));
  }, [t.dark, t.accent]);

  /**
   * 按 store_slug 查权益。
   *
   * 三态，不要退化成布尔：undefined = 未登录或权益未知（界面保持中性），
   * null = 已知未购买，对象 = 已拥有。
   */
  const entitlementOf = React.useCallback((item) => {
    if (!entitlements || !item.store_slug) return undefined;
    return entitlements.entitlements.find(e => e.product_slug === item.store_slug) || null;
  }, [entitlements]);

  const counts = React.useMemo(() => ({
    total: items.length,
    not_installed: items.filter(i => i.state === 'not_installed').length,
    upgradable: items.filter(i => i.state === 'upgradable').length,
    up_to_date: items.filter(i => i.state === 'up_to_date').length,
    unknown: items.filter(i => i.state === 'unknown' || i.state === 'error').length,
  }), [items]);

  const groups = React.useMemo(() => {
    const seen = [];
    for (const item of items) {
      if (item.group && !seen.includes(item.group)) seen.push(item.group);
    }
    return seen.map(key => ({
      key,
      label: GROUP_META[key]?.label || key,
      sub: GROUP_META[key]?.sub || `${key} 分组软件`,
      icon: GROUP_META[key]?.icon || 'store',
    }));
  }, [items]);

  const q = query.trim().toLowerCase();
  const sortedItems = React.useMemo(() => {
    const stateRank = { not_installed: 0, upgradable: 1, unknown: 2, error: 2, up_to_date: 3, unsupported: 4, runtime_outdated: 4 };
    return items.slice().sort((a, b) => {
      if (scanning) return (a._order ?? 9999) - (b._order ?? 9999) || a.name.localeCompare(b.name);
      return ((stateRank[a.state] ?? 4) - (stateRank[b.state] ?? 4)) || (a._order ?? 9999) - (b._order ?? 9999) || a.name.localeCompare(b.name);
    });
  }, [items, scanning]);

  const searchResults = React.useMemo(() => {
    if (!q) return null;
    return sortedItems.filter(i =>
      `${i.name} ${i.category} ${i.group} ${i.desc} ${i.installed_version || ''} ${i.latest_version || ''}`.toLowerCase().includes(q)
    );
  }, [q, sortedItems]);

  const upgradable = sortedItems.filter(i => i.state === 'upgradable');
  const installed = sortedItems.filter(i =>
    i.state !== 'not_installed' && !((i.state === 'runtime_outdated' || i.state === 'unsupported') && !i.installed_version));
  const selectedUpgradable = [...selected].filter(id => items.find(i => i.id === id && i.state === 'upgradable')).length;
  const featured = upgradable[0] || sortedItems.find(i => i.state === 'not_installed') || sortedItems[0];

  const onInstall = (item) => {
    setActionState(null);
    setModal({ item, action: 'install' });
  };

  const onUpgrade = (item) => {
    setActionState(null);
    setModal({ item, action: 'upgrade' });
  };

  /**
   * 拉权益。先用缓存把界面点亮，再打网络覆盖——权益接口慢或不通时，界面不该干等着。
   */
  const loadEntitlements = React.useCallback(async ({ cachedFirst = false } = {}) => {
    if (!tauriInvoke) return;
    if (cachedFirst) {
      try {
        const cached = await tauriInvoke('get_cached_entitlements');
        if (cached) setEntitlements(cached);
      } catch { /* 缓存读不到就等远端 */ }
    }
    try {
      const snapshot = await tauriInvoke('refresh_entitlements');
      setEntitlements(snapshot);
      if (snapshot) {
        const owned = snapshot.entitlements.length;
        if (snapshot.source === 'cache') {
          addLog(`权益信息来自本地缓存（${owned} 项），可能不是最新`, 'sys');
        } else {
          addLog(`已同步权益：${owned} 项${snapshot.degraded ? '（部分来源不可达，可能不完整）' : ''}`, 'ok');
        }
      } else {
        // token 失效时后端会清掉登录态，这里同步过来
        setAuth(await tauriInvoke('auth_status'));
      }
    } catch (error) {
      setEntitlements(null);
      addLog(`获取权益失败：${stringifyError(error)}`, 'err');
    }
  }, [addLog]);

  const onLogin = React.useCallback(async () => {
    if (!tauriInvoke || authBusy) return;
    setAuthBusy(true);
    addLog('正在打开浏览器完成登录...', 'sys');
    try {
      const status = await tauriInvoke('auth_login');
      setAuth(status);
      addLog(`已登录：${status.email}`, 'ok');
      await loadEntitlements();
    } catch (error) {
      addLog(`登录失败：${stringifyError(error)}`, 'err');
    } finally {
      setAuthBusy(false);
    }
  }, [addLog, authBusy, loadEntitlements]);

  const onLogout = React.useCallback(async () => {
    if (!tauriInvoke) return;
    try {
      setAuth(await tauriInvoke('auth_logout'));
      setEntitlements(null);
      addLog('已退出登录', 'sys');
    } catch (error) {
      addLog(`退出登录失败：${stringifyError(error)}`, 'err');
    }
  }, [addLog]);

  const onOpenExternal = React.useCallback(async (url, label) => {
    if (!tauriInvoke || !url) return;
    try {
      await tauriInvoke('open_external_url', { url });
      addLog(`已打开${label ? `：${label}` : '外部链接'}`, 'sys');
    } catch (error) {
      addLog(`打开链接失败：${stringifyError(error)}`, 'err');
    }
  }, [addLog]);

  const onRecheck = React.useCallback(() => {
    if (platform?.key) doScan(platform.key);
  }, [platform, doScan]);

  const onSelect = (id) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const onBatchUpgrade = () => {
    const batch = items.filter(i => selected.has(i.id) && i.state === 'upgradable');
    if (!batch.length) return;
    setActionState(null);
    setModal({ batch, action: 'upgrade' });
  };

  const onConfirmAction = async (targets, action) => {
    if (!tauriInvoke || !tauriListen || !platform) {
      addLog('Tauri IPC 不可用', 'err');
      return;
    }
    const command = action === 'install' ? 'install_software' : 'upgrade_software';
    setActionState({ phase: 'running', percent: 0, lines: [], stage: 'STARTING' });

    const unlisten = await tauriListen('software-progress', ev => {
      const { stage, percent, line } = ev.payload || {};
      setActionState(prev => ({
        ...prev,
        stage: String(stage || prev?.stage || '').toUpperCase(),
        percent: percent != null ? percent : (prev?.percent ?? 0),
        lines: line ? [...(prev?.lines || []), line] : (prev?.lines || []),
        phase: ['done', 'error'].includes(String(stage).toLowerCase()) ? 'done' : 'running',
      }));
    });

    const actionLabel = action === 'install' ? '安装' : '升级';
    let lastError = null;
    try {
      for (const target of targets) {
        addLog(`开始${actionLabel} ${target.name}...`, 'up');
        await tauriInvoke(command, { id: target.id, platform: platform.key });
        setActionState(prev => ({ ...prev, phase: 'running', stage: 'VERIFYING' }));
        const checked = await tauriInvoke('check_software', { id: target.id, platform: platform.key });
        setItems(prev => prev.map(i =>
          i.id === target.id
            ? { ...i, ...checked, icon: i.icon, iconUrl: i.iconUrl, _order: i._order }
            : i
        ));
        if (checked.state === 'not_installed' ||
            (target.id === 'webcode-ai-studio' && checked.state !== 'up_to_date')) {
          throw new Error(`${target.name} ${actionLabel}未生效：检测到 ${checked.installed_version || '未安装'}，最新版本 ${checked.latest_version || '未知'}`);
        }
        addLog(`${target.name} ${actionLabel}完成，已检测版本 ${checked.installed_version || '已安装'}`, 'ok');
        if (target.id === 'webcode-ai-studio' && action === 'upgrade') {
          const notice = '如 AI Studio 正在运行，请先在应用内退出，再从 AI 工具菜单重新打开以使用新版本。';
          addLog(notice, 'sys');
          setActionState(prev => ({ ...prev, notice }));
        }
      }
      setSelected(new Set());
      setActionState(prev => ({ ...prev, phase: 'done', stage: 'DONE', percent: 100 }));
    } catch (e) {
      lastError = stringifyError(e);
      addLog(`${actionLabel}失败：${lastError}`, 'err');
      setActionState(prev => ({
        ...prev,
        phase: 'done',
        stage: 'ERROR',
        lines: [...(prev?.lines || []), lastError],
      }));
    } finally {
      unlisten();
    }
  };

  const sectionTitle = q ? '搜索结果'
    : section === 'catalog' ? '软件商店'
    : section === 'featured' ? '精选'
    : section === 'updates' ? '需要更新'
    : section === 'installed' ? '已安装'
    : (groups.find(g => g.key === section)?.label || '软件商店');

  const commonShelfProps = { selected, onSelect, onInstall, onUpgrade, onRecheck, onOpenExternal, entitlementOf };
  let content;
  if (section === 'catalog') {
    content = <PublicStoreCatalog query={query} onOpenExternal={onOpenExternal} items={items} onInstall={onInstall} onUpgrade={onUpgrade} entitlementOf={entitlementOf}/>;
  } else if (!inited) {
    content = <div className="empty"><div className="ico spin-ico"><MiniIcon name="refresh" size={32}/></div><div className="t">正在初始化...</div><div className="s">正在读取平台与软件清单</div></div>;
  } else if (q) {
    content = searchResults.length
      ? <div className="shelf-grid">{searchResults.map(item => <StoreCard key={item.id} item={item} {...commonShelfProps}/>)}</div>
      : <div className="empty"><div className="ico"><MiniIcon name="search" size={30}/></div><div className="t">没有找到「{query}」</div><div className="s">换个关键词试试，或浏览左侧分类</div></div>;
  } else if (section === 'featured') {
    content = (
      <>
        <Hero item={featured} onInstall={onInstall} onUpgrade={onUpgrade} onRecheck={onRecheck} onOpenExternal={onOpenExternal} entitlementOf={entitlementOf}/>
        <Shelf title="需要更新" sub={upgradable.length ? `${upgradable.length} 个工具有新版本` : '所有工具已是最新'} items={upgradable} more="查看全部" onMore={() => setSection('updates')} {...commonShelfProps}/>
        {groups.map(g => (
          <Shelf key={g.key} title={g.label} sub={g.sub} items={sortedItems.filter(i => i.group === g.key)} more="查看全部" onMore={() => setSection(g.key)} {...commonShelfProps}/>
        ))}
      </>
    );
  } else if (section === 'updates') {
    content = upgradable.length ? (
      <>
        <div className="bulk-row">
          <span className="bt"><b>{upgradable.length}</b> 个工具有可用更新</span>
          <button className="bulk-pill" onClick={() => setModal({ batch: upgradable, action: 'upgrade' })}>全部更新</button>
        </div>
        <div className="shelf-grid">{upgradable.map(item => <StoreCard key={item.id} item={item} {...commonShelfProps}/>)}</div>
      </>
    ) : <div className="empty"><div className="ico"><MiniIcon name="check" size={32}/></div><div className="t">全部都是最新的</div><div className="s">所有已安装工具都已更新到最新版本</div></div>;
  } else if (section === 'installed') {
    content = installed.length
      ? <div className="shelf-grid">{installed.map(item => <StoreCard key={item.id} item={item} {...commonShelfProps}/>)}</div>
      : <div className="empty"><div className="ico"><MiniIcon name="store" size={32}/></div><div className="t">还没有已安装项目</div><div className="s">从精选或分类中获取第一个工具</div></div>;
  } else {
    const g = groups.find(x => x.key === section);
    const groupItems = sortedItems.filter(i => i.group === section);
    content = (
      <>
        <div className="list-head"><span className="list-sub">{g?.sub} · {groupItems.length} 个工具</span></div>
        <div className="shelf-grid">{groupItems.map(item => <StoreCard key={item.id} item={item} {...commonShelfProps}/>)}</div>
      </>
    );
  }

  const sourceText = { remote: '远端已连接', cache: '使用缓存清单', bundled: '使用内置清单' }[manifestSource] || '软件源就绪';
  const latest = log[log.length - 1];

  return (
    <>
      <div className="desktop">
        <div className="window">
          <div className="body">
            <aside className="sidebar">
              <div className="sb-brand">
                <img className="sb-logo sb-store-logo" src="assets/store-logo.png" alt=""/>
                <span className="sb-brand-name">WebClaw Store</span>
              </div>
              <div className="sb-search">
                <span className="search-symbol"><MiniIcon name="search" size={14}/></span>
                <input placeholder={section === 'catalog' ? '搜索商店软件…' : '搜索本机工具…'} value={query} onChange={e => setQuery(e.target.value)}/>
                {query && <span className="clear" onClick={() => setQuery('')}><MiniIcon name="x" size={12}/></span>}
              </div>
              <div className="sb-scroll">
                <div className="sb-section-label">商店</div>
                <div className={`nav-item ${section === 'catalog' && !q ? 'active' : ''}`} onClick={() => { setSection('catalog'); setQuery(''); }}>
                  <span className="ni-ico"><MiniIcon name="store" size={16}/></span><span className="ni-label">全部软件</span>
                </div>
                <div className={`nav-item ${section === 'featured' && !q ? 'active' : ''}`} onClick={() => { setSection('featured'); setQuery(''); }}>
                  <span className="ni-ico"><MiniIcon name="store" size={16}/></span><span className="ni-label">本机工具</span>
                </div>
                {groups.map(g => (
                  <div key={g.key} className={`nav-item ${section === g.key && !q ? 'active' : ''}`} onClick={() => { setSection(g.key); setQuery(''); }}>
                    <span className="ni-ico"><MiniIcon name={g.icon} size={16}/></span><span className="ni-label">{g.label}</span>
                  </div>
                ))}
                <div className="sb-section-label">资源库</div>
                <div className={`nav-item ${section === 'updates' && !q ? 'active' : ''}`} onClick={() => { setSection('updates'); setQuery(''); }}>
                  <span className="ni-ico"><MiniIcon name="download" size={16}/></span><span className="ni-label">需要更新</span>
                  {counts.upgradable > 0 && <span className="nav-badge">{counts.upgradable}</span>}
                </div>
                <div className={`nav-item ${section === 'installed' && !q ? 'active' : ''}`} onClick={() => { setSection('installed'); setQuery(''); }}>
                  <span className="ni-ico"><MiniIcon name="check" size={16}/></span><span className="ni-label">已安装</span>
                </div>
              </div>
              <CreditsPanel auth={auth} onOpenExternal={onOpenExternal}/>
              <div className="sb-foot">
                <div className="source-pill">
                  <span className={`sp-dot ${scriptsState === 'warn' ? 'warn' : ''}`}/>
                  <div className="sp-text">
                    <div className="a">{scriptsState === 'updating' ? '脚本更新中' : scriptsState === 'updated' ? '脚本已更新' : sourceText}</div>
                    <div className="b">{platform?.label || '检测平台中'} · {counts.total} 项</div>
                  </div>
                </div>
              </div>
            </aside>

            <main className="main">
              <div className="main-top">
                <span className="main-title">{sectionTitle}</span>
                <div className="main-top-spacer"/>
                <AccountArea auth={auth} busy={authBusy} onLogin={onLogin} onLogout={onLogout}/>
                {selectedUpgradable > 0 && <button className="scan-btn" onClick={onBatchUpgrade}>{selectedUpgradable} 项更新</button>}
                <button className="scan-btn" onClick={onRecheck} disabled={scanning || !platform?.key}>
                  <span className={scanning ? 'spin-ico' : ''}><MiniIcon name={scanning ? 'refresh' : 'scan'} size={14}/></span>
                  {scanning ? '检查中...' : '检查更新'}
                </button>
                <button className="icon-btn" title="切换主题" onClick={() => setTweak('dark', !t.dark)}>
                  <MiniIcon name={t.dark ? 'sun' : 'moon'} size={16}/>
                </button>
                <button className="icon-btn" title="设置" onClick={() => window.postMessage({ type: '__activate_edit_mode' }, '*')}>
                  <MiniIcon name="settings" size={16}/>
                </button>
              </div>
              {scanning && <div className="scan-progress"><div className="bar"/></div>}
              <div className="main-scroll"><RuntimeBanner report={runtimeReport}/>{content}</div>
            </main>
          </div>

          <div className={`statusbar ${logOpen ? 'open' : ''}`}>
            <div className="statusbar-row" onClick={() => setLogOpen(o => !o)}>
              <span className="status-ico"><MiniIcon name="terminal" size={13}/></span>
              <span className="status-label">活动</span>
              <span className="status-count">{log.length}</span>
              <span className="status-latest">{latest && <><span className="ts">[{latest.ts}]</span> {latest.msg}</>}</span>
              <span className="status-toggle">上次检查 {lastScan || '未扫描'}<span className="chev"><MiniIcon name="chevronUp" size={13}/></span></span>
            </div>
            <div className="log-panel">
              <div className="log-scroll">
                {log.slice().reverse().map((entry, i) => (
                  <div key={i} className={`log-line ${entry.tone || 'sys'}`}>
                    <span className="ts">{entry.ts}</span>
                    <span className="ico"><MiniIcon name={entry.tone === 'ok' ? 'check' : entry.tone === 'err' ? 'alert' : entry.tone === 'up' ? 'download' : 'terminal'} size={12}/></span>
                    <span className="msg">{entry.msg}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <TweaksPanel>
        <TweakSection label="主题"/>
        <TweakColor label="主色" value={t.accent}
                    options={['#0A6CFF', '#D4623A', '#3F6E91', '#5C8A4A']}
                    onChange={(v) => setTweak('accent', v)}/>
        <TweakToggle label="深色模式" value={t.dark} onChange={(v) => setTweak('dark', v)}/>
      </TweaksPanel>

      {modal && (
        <ActionModal
          item={modal.item}
          batch={modal.batch}
          action={modal.action}
          actionState={actionState}
          onClose={() => { setModal(null); setActionState(null); }}
          onConfirm={onConfirmAction}
        />
      )}
    </>
  );
}

function stringifyError(e) {
  if (typeof e === 'string') return e;
  if (e?.message) return e.message;
  try { return JSON.stringify(e); } catch (_) { return String(e); }
}

function hexToRgb(h) {
  const m = h.replace('#', '').match(/.{2}/g);
  return m ? m.map(x => parseInt(x, 16)) : [0, 0, 0];
}

function tint(hex, dark) {
  const [r, g, b] = hexToRgb(hex);
  if (dark) return `rgba(${r},${g},${b},0.18)`;
  return `rgba(${r},${g},${b},0.1)`;
}

ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
