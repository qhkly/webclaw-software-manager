import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/store-catalog.js';
const match = globalThis.resolveStoreLocalItem;
const action = globalThis.storeLocalAction;
test('catalog matches only unique trusted local store_slug, never name or remote id', () => {
  const local = {id:'webcode-git-manager',store_slug:'git-manager',state:'upgradable'};
  const remote = {slug:'git-manager',id:'evil',state:'not_installed'};
  assert.equal(match(remote,[local]),local);
  assert.equal(match({slug:'webcode-git-manager'},[local]),null);
  assert.equal(match(remote,[local,{...local,id:'duplicate'}]),null);
  assert.equal(match(remote,[{id:'git-manager',name:'git-manager'}]),null);
});
test('only local supported state enables native install or upgrade', () => {
  for (const [state,expected] of Object.entries({not_installed:'install',upgradable:'upgrade',up_to_date:'installed',unsupported:'unsupported',runtime_outdated:'unsupported',unknown:'checking'})) {
    assert.equal(action({state}),expected);
  }
  assert.equal(action(null),'external');
});
