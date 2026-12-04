import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BackButton } from '../../components/BackButton/BackButton';
import { ProductToolbar } from '../../components/ProductToolbar/ProductToolbar';
import { ProductGrid } from '../../components/ProductGrid/ProductGrid';
import { useProducts } from '../../context/ProductContext';
import {
  computePriceBounds,
  extractCategoryOptions,
  extractThemeOptions,
  filterAndSortProducts
} from '../../utils/productFilters';
import './Stickers.css';

export const Stickers = () => {
  const { products } = useProducts();
  const [searchParams, setSearchParams] = useSearchParams();

  const stickerProducts = useMemo(() => {
    return products.filter(p => p.category === 'stickers');
  }, [products]);

  const urlSurface = searchParams.get('surface') || searchParams.get('subCategory') || searchParams.get('category') || '';
  const urlTheme = searchParams.get('theme') || '';
  const urlSpace = searchParams.get('space') || '';
  const urlSort = searchParams.get('sort') || 'popular';

  const [selectedCategory, setSelectedCategory] = useState(urlSurface);
  const [selectedTheme, setSelectedTheme] = useState(urlTheme);
  const [selectedSpace, setSelectedSpace] = useState(urlSpace);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState(urlSort);
  const [currentMaxPrice, setCurrentMaxPrice] = useState(null);

  useEffect(() => {
    setSelectedCategory(urlSurface);
    setSelectedTheme(urlTheme);
    setSelectedSpace(urlSpace);
    setSortBy(urlSort);
  }, [urlSurface, urlTheme, urlSpace, urlSort]);

  const { minPrice, maxPrice: maxStickerPrice } = useMemo(
    () => computePriceBounds(stickerProducts, 500),
    [stickerProducts]
  );
  const effectiveMaxPrice = currentMaxPrice ?? maxStickerPrice;

  const stickerCategories = useMemo(
    () => extractCategoryOptions(stickerProducts, 'All Stickers', false, selectedCategory),
    [stickerProducts, selectedCategory]
  );

  const stickerThemes = useMemo(
    () => extractThemeOptions(stickerProducts, selectedTheme),
    [stickerProducts, selectedTheme]
  );

  const resetFilters = () => {
    setSelectedCategory('');
    setSelectedTheme('');
    setSelectedSpace('');
    setInStockOnly(false);
    setCurrentMaxPrice(null);
    setSortBy('popular');
    setSearchParams({});
  };

  const handleClearSpace = () => {
    setSelectedSpace('');
    const next = new URLSearchParams(searchParams);
    next.delete('space');
    setSearchParams(next);
  };

  const filteredProducts = useMemo(() => {
    return filterAndSortProducts(stickerProducts, {
      category: selectedCategory,
      theme: selectedTheme,
      space: selectedSpace,
      inStockOnly,
      maxPrice: effectiveMaxPrice,
      sortBy
    });
  }, [
    stickerProducts,
    selectedCategory,
    selectedTheme,
    selectedSpace,
    inStockOnly,
    effectiveMaxPrice,
    sortBy
  ]);

  return (
    <div className="catalog-page">
      <BackButton fallbackPath="/" />

      {/* 1. Page Header */}
      <div className="catalog-header-text">
        <h1 className="catalog-title">Stickers</h1>
        <p className="catalog-subtitle">Small details. Big vibes. 100% waterproof vinyl decals.</p>
      </div>

      {/* 2. Product Count */}
      <div className="catalog-count-row">
        <span className="results-count-text">
          {filteredProducts.length} {filteredProducts.length === 1 ? 'sticker pack' : 'sticker packs'}
        </span>
      </div>

      {/* 3. Compact Toolbar: Filter Popover/Drawer + Active Chips + Sort */}
      <ProductToolbar
        categories={stickerCategories}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        categoryLabel="Surface & Category"
        themes={stickerThemes}
        selectedTheme={selectedTheme}
        onSelectTheme={setSelectedTheme}
        selectedSpace={selectedSpace}
        onClearSpace={handleClearSpace}
        showSizes={false}
        showOrientation={false}
        minPrice={minPrice}
        maxPrice={maxStickerPrice}
        currentMaxPrice={effectiveMaxPrice}
        onPriceChange={setCurrentMaxPrice}
        showPrice={true}
        inStockOnly={inStockOnly}
        onToggleInStock={setInStockOnly}
        sortBy={sortBy}
        onSortChange={setSortBy}
        onResetFilters={resetFilters}
        resultCount={filteredProducts.length}
        itemLabel="stickers"
      />

      {/* 4. Full-width Product Grid */}
      <div className="catalog-grid-fullwidth">
        <ProductGrid
          products={filteredProducts}
          columns={4}
          emptyMessage="No stickers match the selected filters."
          onResetFilters={resetFilters}
        />
      </div>
    </div>
  );
};
