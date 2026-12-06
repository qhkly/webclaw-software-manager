// node --test tools/test/install-scripts.test.mjs
//
// 回归：webclaw-software-manager 安装/卸载脚本必须与 src-tauri/tauri.conf.json 的
// productName 推导出的真实 Tauri 包名保持一致，并保留旧包（品牌更名前 dpkg 包名）
// 的升级兼容。 productName 改动后若脚本仍写死旧名，这里会失败。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const INSTALL = join(ROOT, 'scripts', 'install-webclaw-software-manager.sh');
const UNINSTALL = join(ROOT, 'scripts', 'uninstall-webclaw-software-manager.sh');

const conf = JSON.parse(readFileSync(join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const productName = conf.productName;
const EXPECTED_PKG = productName.toLowerCase().replaceAll(' ', '-');
const EXPECTED_DEB_PREFIX = productName.replaceAll(' ', '.');
const LEGACY_PKG = 'webclaw-software-manager';

// 从脚本中提取 derive_names() 并真实执行，校验推导结果与 productName 一致。
function deriveViaBash(scriptPath, configPath = "src-tauri/tauri.conf.json") {
  const extracted = execFileSync(
    'sed',
    ['-n', '/^derive_names()/,/^}/p', scriptPath],
    { encoding: 'utf8' },
  );
  assert.ok(extracted.includes('}'), `未能从 ${scriptPath} 提取 derive_names()`);
  const fnFile = join(mkdtempSync(join(tmpdir(), 'derive-names-')), 'derive_names.sh');
  writeFileSync(fnFile, extracted);
  const out = execFileSync(
    'bash',
    [
      '-c',
      `set -euo pipefail
source ${JSON.stringify(fnFile)}
derive_names "${configPath}"
printf '%s\\n%s\\n%s\\n' "$PKG_NAME" "$DEB_PREFIX" "$PRODUCT_NAME"`,
    ],
    { cwd: ROOT, encoding: 'utf8' },
  );
  const [pkg, debPrefix, product] = out.trim().split('\n');
  return { pkg, debPrefix, product };
}

test('productName 推导出的 deb 产物前缀符合真实 release 资产格式（空格→点，无空格）', () => {
  assert.doesNotMatch(productName, /[^A-Za-z0-9. ]/, 'productName 含无法出现在 deb 资产名中的字符');
  assert.doesNotMatch(EXPECTED_DEB_PREFIX, / /);
  assert.match(EXPECTED_DEB_PREFIX, /^[A-Za-z0-9.]+$/);
});

test('安装脚本 derive_names() 推导出与 productName 一致的 dpkg 包名与 deb 前缀', () => {
  for (const script of [INSTALL, UNINSTALL]) {
    const { pkg, debPrefix, product } = deriveViaBash(script);
    assert.equal(product, productName, `${script} 读取的 productName 不一致`);
    assert.equal(pkg, EXPECTED_PKG, `${script} 推导的 dpkg 包名与 Tauri deb 包名不一致`);
    assert.equal(debPrefix, EXPECTED_DEB_PREFIX, `${script} 推导的 deb 文件名前缀与真实产物不一致`);
  }
});

test('安装脚本跳过检测与 deb 下载均使用推导出的包名，不再写死', () => {
  const script = readFileSync(INSTALL, 'utf8');
  assert.match(script, /dpkg -s "\$PKG_NAME"/, '跳过检测未使用推导包名');
  assert.match(
    script,
    /DEB_NAME="\$\{DEB_PREFIX\}_\$\{LATEST_TAG\}_\$\{DEB_ARCH\}\.deb"/,
    'deb 下载文件名未使用推导前缀',
  );
  assert.doesNotMatch(script, /DEB_NAME="Webclaw\.Software\.Manager_/, 'deb 文件名仍写死旧名');
});

test('安装脚本保留旧包升级兼容：新包安装成功后才移除旧包，且同名时不自删', () => {
  const script = readFileSync(INSTALL, 'utf8');
  assert.match(script, RegExp(`LEGACY_PKG_NAME="${LEGACY_PKG}"`), '缺少旧包名常量');
  assert.match(
    script,
    /dpkg -i .*|| sudo apt-get install -fy[\s\S]*?"\$PKG_NAME" != "\$LEGACY_PKG_NAME"/,
    '旧包移除必须放在 deb 安装成功之后',
  );
  assert.match(script, /"\$PKG_NAME" != "\$LEGACY_PKG_NAME"/, '缺少同名不自删保护');
});

test('卸载脚本同时清理当前包与旧包', () => {
  const script = readFileSync(UNINSTALL, 'utf8');
  assert.match(script, /dpkg -r "\$PKG_NAME"/, '未卸载当前推导包名');
  assert.match(script, /"\$PKG_NAME" != "\$LEGACY_PKG_NAME"[\s\S]*?dpkg -r "\$LEGACY_PKG_NAME"/, '未兼容卸载旧包');
});

test('当前 productName 与旧包名不同时才需要升级路径，推导逻辑对两种场景都成立', () => {
  // 无论 productName 是否已更名，推导结果都必须自洽（同名时升级路径为 no-op）。
  const { pkg } = deriveViaBash(INSTALL);
  if (pkg === LEGACY_PKG) {
    // 未更名：脚本行为应与旧版脚本一致
    assert.equal(EXPECTED_PKG, LEGACY_PKG);
  } else {
    // 已更名：旧包名必须与当前推导包名不同，升级路径才会生效
    assert.notEqual(EXPECTED_PKG, LEGACY_PKG);
  }
  assert.equal(pkg, EXPECTED_PKG);
});

test('deployed scripts work without the source configuration', () => {
  for (const script of [INSTALL, UNINSTALL]) {
    const result = deriveViaBash(script, '/nonexistent/tauri.conf.json');
    assert.equal(result.product, productName);
    assert.equal(result.pkg, EXPECTED_PKG);
    assert.equal(result.debPrefix, EXPECTED_DEB_PREFIX);
  }
});

test('legacy artifact is supported without removing the old package prematurely', () => {
  const script = readFileSync(INSTALL, 'utf8');
  assert.ok(script.includes('Webclaw.Software.Manager_'));
  assert.ok(script.includes('dpkg-deb -f "$DEB_PATH" Package'));
  assert.ok(script.includes('dpkg --compare-versions "$INSTALLED_VERSION" ge "$ACTUAL_VERSION"'));
  assert.ok(script.indexOf('dpkg --compare-versions') < script.indexOf('sudo dpkg -r "$LEGACY_PKG_NAME"'));
  assert.ok(script.includes('[ "$ACTUAL_PKG" = "$PKG_NAME" ]'));
});


test('Tauri resource glob maps into a real directory without a wildcard in the destination', () => {
  assert.equal(conf.bundle.resources['../on-demand-icons/*.png'], 'on-demand-icons');
  for (const destination of Object.values(conf.bundle.resources)) {
    assert.doesNotMatch(destination, /[*?<>|"]/);
  }
  const rust = readFileSync(join(ROOT, 'src-tauri', 'src', 'commands', 'software.rs'), 'utf8');
  assert.ok(rust.includes('resource_dir.join("on-demand-icons").join(filename)'));
});

test('both Linux release jobs install xdg-utils for AppImage packaging', () => {
  const workflow = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const linux = workflow.split(/(?=^  build-linux[^:]*:)/m).filter(s => /^  build-linux/.test(s));
  assert.equal(linux.length, 2);
  for (const job of linux) assert.match(job.split(/^  build-windows[^:]*:/m)[0], /\bxdg-utils\b/);
});
