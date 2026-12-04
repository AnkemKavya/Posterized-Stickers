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
import './Posters.css';

export const Posters = () => {
  const { products } = useProducts();
  const [searchParams, setSearchParams] = useSearchParams();

  const posterProducts = useMemo(() => {
    return products.filter(p => p.category === 'posters');
  }, [products]);

  const urlCategory = searchParams.get('category') || '';
  const urlTheme = searchParams.get('theme') || '';
  const urlSpace = searchParams.get('space') || '';
  const urlSort = searchParams.get('sort') || 'popular';

  const [selectedCategory, setSelectedCategory] = useState(urlCategory);
  const [selectedTheme, setSelectedTheme] = useState(urlTheme);
  const [selectedSpace, setSelectedSpace] = useState(urlSpace);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedOrientation, setSelectedOrientation] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState(urlSort);
  const [currentMaxPrice, setCurrentMaxPrice] = useState(null);

  // Sync URL query params into filter state when navigating via links
  useEffect(() => {
    setSelectedCategory(urlCategory);
    setSelectedTheme(urlTheme);
    setSelectedSpace(urlSpace);
    setSortBy(urlSort);
  }, [urlCategory, urlTheme, urlSpace, urlSort]);

  const { minPrice, maxPrice: maxPosterPrice } = useMemo(
    () => computePriceBounds(posterProducts, 1200),
    [posterProducts]
  );
  const effectiveMaxPrice = currentMaxPrice ?? maxPosterPrice;

  const posterCategories = useMemo(
    () => extractCategoryOptions(posterProducts, 'All Posters', false, selectedCategory),
    [posterProducts, selectedCategory]
  );

  const posterThemes = useMemo(
    () => extractThemeOptions(posterProducts, selectedTheme),
    [posterProducts, selectedTheme]
  );

  const posterSizes = ['A5', 'A4', 'A3', 'A2'];

  const resetFilters = () => {
    setSelectedCategory('');
    setSelectedTheme('');
    setSelectedSpace('');
    setSelectedSize('');
    setSelectedOrientation('');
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
    return filterAndSortProducts(posterProducts, {
      category: selectedCategory,
      theme: selectedTheme,
      space: selectedSpace,
      size: selectedSize,
      orientation: selectedOrientation,
      inStockOnly,
      maxPrice: effectiveMaxPrice,
      sortBy
    });
  }, [
    posterProducts,
    selectedCategory,
    selectedTheme,
    selectedSpace,
    selectedSize,
    selectedOrientation,
    inStockOnly,
    effectiveMaxPrice,
    sortBy
  ]);

  return (
    <div className="catalog-page">
      <BackButton fallbackPath="/" />

      {/* 1. Page Title & Description */}
      <div className="catalog-header-text">
        <h1 className="catalog-title">Posters</h1>
        <p className="catalog-subtitle">Bring your walls to life with ultra-definition art prints.</p>
      </div>

      {/* 2. Product count */}
      <div className="catalog-count-row">
        <span className="results-count-text">
          {filteredProducts.length} {filteredProducts.length === 1 ? 'poster' : 'posters'}
        </span>
      </div>

      {/* 3. Compact Toolbar: Filter Popover/Drawer + Active Chips + Sort */}
      <ProductToolbar
        categories={posterCategories}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        categoryLabel="Type & Category"
        themes={posterThemes}
        selectedTheme={selectedTheme}
        onSelectTheme={setSelectedTheme}
        selectedSpace={selectedSpace}
        onClearSpace={handleClearSpace}
        sizes={posterSizes}
        selectedSize={selectedSize}
        onSelectSize={setSelectedSize}
        showSizes={true}
        orientations={['Portrait', 'Landscape']}
        selectedOrientation={selectedOrientation}
        onSelectOrientation={setSelectedOrientation}
        showOrientation={true}
        minPrice={minPrice}
        maxPrice={maxPosterPrice}
        currentMaxPrice={effectiveMaxPrice}
        onPriceChange={setCurrentMaxPrice}
        showPrice={true}
        inStockOnly={inStockOnly}
        onToggleInStock={setInStockOnly}
        sortBy={sortBy}
        onSortChange={setSortBy}
        onResetFilters={resetFilters}
        resultCount={filteredProducts.length}
        itemLabel="posters"
      />

      {/* 4. Full-width Product Grid */}
      <div className="catalog-grid-fullwidth">
        <ProductGrid
          products={filteredProducts}
          columns={4}
          emptyMessage="No posters match the selected filters."
          onResetFilters={resetFilters}
        />
      </div>
    </div>
  );
};
