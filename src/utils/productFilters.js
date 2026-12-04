function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeThemeLabel(theme) {
  return String(theme || '').trim();
}

export function matchesCategory(product, selectedCategory) {
  if (!selectedCategory || selectedCategory.toLowerCase().startsWith('all ')) {
    return true;
  }

  const cat = selectedCategory.trim().toLowerCase();
  const pCat = (product.category || '').trim().toLowerCase();
  const pSub = (product.subCategory || '').trim().toLowerCase();
  const pAdmin = (product.adminCategory || '').trim().toLowerCase();
  const pTags = Array.isArray(product.tags) ? product.tags.map(t => String(t).toLowerCase()) : [];

  if (cat === 'wall setup packs') {
    return pSub === 'wall setup packs' || pTags.includes('poster-set') || pTags.includes('wall-pack');
  }

  if (cat === 'custom posters' || cat === 'custom products') {
    return Boolean(product.isCustom || product.isCustomOption) || pTags.includes('custom') || pSub === cat;
  }

  return (
    pCat === cat ||
    pSub === cat ||
    pAdmin === cat ||
    pTags.includes(cat)
  );
}

export function matchesTheme(product, selectedTheme) {
  if (!selectedTheme || selectedTheme.toLowerCase() === 'all themes' || selectedTheme.toLowerCase() === 'all') {
    return true;
  }

  const t = selectedTheme.trim().toLowerCase();
  const pTheme = (product.theme || '').trim().toLowerCase();
  const pTags = Array.isArray(product.tags) ? product.tags.map(tag => String(tag).toLowerCase()) : [];

  if (t === 'movies') {
    return pTheme === 'movies' || pTheme === 'superheroes' || pTags.includes('movies') || pTags.includes('superheroes') || pTags.includes('film');
  }
  if (t === 'sports') {
    return pTheme === 'sports' || pTheme === 'cricket' || pTags.includes('sports') || pTags.includes('cricket');
  }
  if (t === 'memes') {
    return pTheme === 'memes' || pTheme === 'funny' || pTags.includes('memes') || pTags.includes('funny');
  }
  if (t === 'funny') {
    return pTheme === 'funny' || pTheme === 'memes' || pTags.includes('funny') || pTags.includes('memes');
  }
  if (t === 'minimal' || t === 'minimalist') {
    return pTheme === 'minimal' || pTheme === 'minimalist' || pTags.includes('minimal') || pTags.includes('minimalist');
  }

  return pTheme === t || pTags.includes(t);
}

export function matchesSpace(product, selectedSpace) {
  if (!selectedSpace) return true;
  const s = selectedSpace.trim().toLowerCase();
  const pSpace = (product.space || '').trim().toLowerCase();
  const pSub = (product.subCategory || '').trim().toLowerCase();
  const pTags = Array.isArray(product.tags) ? product.tags.map(t => String(t).toLowerCase()) : [];

  return pSpace === s || pSub === s || pTags.includes(s);
}

export function matchesSize(product, selectedSize) {
  if (!selectedSize || selectedSize.toLowerCase() === 'all') return true;
  if (!Array.isArray(product.sizes) || product.sizes.length === 0) return false;

  const target = selectedSize.trim();
  const boundaryRegex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(target)}($|[^a-z0-9])`, 'i');

  return product.sizes.some((sizeObj) => {
    const name = typeof sizeObj === 'string' ? sizeObj : String(sizeObj?.name || '');
    return name.toLowerCase() === target.toLowerCase() || boundaryRegex.test(name);
  });
}

export function computePriceBounds(products, fallbackMax = 1200) {
  if (!Array.isArray(products) || products.length === 0) {
    return { minPrice: 50, maxPrice: fallbackMax };
  }

  let lowest = Infinity;
  let highest = 0;

  for (const p of products) {
    const numPrice = Number(p.price);
    if (Number.isFinite(numPrice) && numPrice > 0) {
      if (numPrice < lowest) lowest = numPrice;
      if (numPrice > highest) highest = numPrice;
    }
  }

  if (!Number.isFinite(lowest)) lowest = 50;
  const minPrice = Math.max(40, Math.floor(lowest / 10) * 10);
  const roundedHighest = Math.ceil(highest / 50) * 50;
  const maxPrice = Math.max(minPrice + 50, fallbackMax, roundedHighest);

  return { minPrice, maxPrice };
}

export function extractCategoryOptions(products, allLabel, includeTopLevelTypes = false, extraActiveValue = '') {
  const seen = new Set();
  const list = [];

  const addUnique = (val) => {
    const trimmed = String(val || '').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(trimmed);
  };

  if (includeTopLevelTypes) {
    if (products.some(p => (p.category || '').toLowerCase() === 'posters')) addUnique('Posters');
    if (products.some(p => (p.category || '').toLowerCase() === 'stickers')) addUnique('Stickers');
  }

  for (const p of products) {
    if (p.subCategory) addUnique(p.subCategory);
  }

  if (products.some(p => (p.tags || []).some(t => t === 'poster-set' || t === 'wall-pack'))) {
    if (!includeTopLevelTypes) addUnique('Wall Setup Packs');
  }

  if (extraActiveValue && !extraActiveValue.toLowerCase().startsWith('all ')) {
    addUnique(extraActiveValue);
  }

  return [allLabel, ...list];
}

export function extractThemeOptions(products, extraActiveValue = '') {
  const seen = new Set();
  const list = [];

  for (const p of products) {
    const theme = normalizeThemeLabel(p.theme);
    if (theme && !seen.has(theme.toLowerCase())) {
      seen.add(theme.toLowerCase());
      list.push(theme);
    }
  }

  if (extraActiveValue && extraActiveValue.toLowerCase() !== 'all' && extraActiveValue.toLowerCase() !== 'all themes') {
    const trimmed = extraActiveValue.trim();
    if (!seen.has(trimmed.toLowerCase())) {
      seen.add(trimmed.toLowerCase());
      list.push(trimmed);
    }
  }

  return list.sort((a, b) => a.localeCompare(b));
}

export function filterAndSortProducts(products, {
  category = '',
  theme = '',
  space = '',
  size = '',
  orientation = '',
  inStockOnly = false,
  maxPrice = null,
  sortBy = 'popular'
} = {}) {
  let result = Array.isArray(products) ? [...products] : [];

  if (category) {
    result = result.filter(p => matchesCategory(p, category));
  }

  if (theme) {
    result = result.filter(p => matchesTheme(p, theme));
  }

  if (space) {
    result = result.filter(p => matchesSpace(p, space));
  }

  if (size) {
    result = result.filter(p => matchesSize(p, size));
  }

  if (orientation && orientation.toLowerCase() !== 'all') {
    const targetOrient = orientation.trim().toLowerCase();
    result = result.filter(p => (p.orientation || '').trim().toLowerCase() === targetOrient);
  }

  if (inStockOnly) {
    result = result.filter(p => Number(p.stock) > 0);
  }

  if (maxPrice !== null && maxPrice !== undefined && Number.isFinite(Number(maxPrice))) {
    const limit = Number(maxPrice);
    result = result.filter(p => Number(p.price) <= limit);
  }

  if (sortBy === 'newest') {
    result.sort((a, b) =>
      (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) ||
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  } else if (sortBy === 'price-low') {
    result.sort((a, b) => Number(a.price) - Number(b.price));
  } else if (sortBy === 'price-high') {
    result.sort((a, b) => Number(b.price) - Number(a.price));
  } else if (sortBy === 'rating') {
    result.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0) || Number(b.reviewCount || 0) - Number(a.reviewCount || 0));
  } else {
    result.sort((a, b) => (b.isBestSeller ? 1 : 0) - (a.isBestSeller ? 1 : 0) || Number(b.reviewCount || 0) - Number(a.reviewCount || 0));
  }

  return result;
}
