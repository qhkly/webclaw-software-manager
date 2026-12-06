// Only trusted, platform-filtered local manifest entries can drive native actions.
globalThis.resolveStoreLocalItem = (product, items) => {
  if (!product || typeof product.slug !== 'string' || !Array.isArray(items)) return null;
  const matches = items.filter(item => item.store_slug === product.slug && typeof item.id === 'string' && item.id);
  return matches.length === 1 ? matches[0] : null;
};
globalThis.storeLocalAction = item => {
  if (!item) return 'external';
  if (item.state === 'not_installed') return 'install';
  if (item.state === 'upgradable') return 'upgrade';
  if (item.state === 'up_to_date') return 'installed';
  if (item.state === 'runtime_outdated' || item.state === 'unsupported') return 'unsupported';
  return 'checking';
};
