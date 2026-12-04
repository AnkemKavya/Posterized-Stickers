import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { BackButton } from '../../components/BackButton/BackButton';
import { ProductToolbar } from '../../components/ProductToolbar/ProductToolbar';
import { ProductGrid } from '../../components/ProductGrid/ProductGrid';
import { useProducts } from '../../context/ProductContext';
import {
  computePriceBounds,
  extractCategoryOptions,
  filterAndSortProducts
} from '../../utils/productFilters';
import '../Collections/Collections.css';

export const CollectionDetails = () => {
  const { slug } = useParams();
  const { collections, products } = useProducts();

  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedOrientation, setSelectedOrientation] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState('popular');
  const [currentMaxPrice, setCurrentMaxPrice] = useState(null);

  const resetFilters = useCallback(() => {
    setSelectedCategory('');
    setSelectedSize('');
    setSelectedOrientation('');
    setInStockOnly(false);
    setCurrentMaxPrice(null);
    setSortBy('popular');
  }, []);

  useEffect(() => {
    resetFilters();
  }, [slug, resetFilters]);

  const matchingProducts = useMemo(() => {
    return products.filter(p =>
      p.theme?.toLowerCase() === slug.toLowerCase() ||
      p.tags?.some(t => t.toLowerCase() === slug.toLowerCase()) ||
      p.title.toLowerCase().includes(slug.toLowerCase())
    );
  }, [products, slug]);

  const { minPrice, maxPrice: maxCollectionPrice } = useMemo(
    () => computePriceBounds(matchingProducts, 1200),
    [matchingProducts]
  );
  const effectiveMaxPrice = currentMaxPrice ?? maxCollectionPrice;

  const currentCollection = collections.find(c => c.slug === slug) || {
    id: slug,
    slug: slug,
    title: slug.charAt(0).toUpperCase() + slug.slice(1),
    description: `Curated prints and stickers inspired by ${slug}.`,
    image: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=1200&auto=format&fit=crop&q=80'
  };

  const collectionCategories = useMemo(
    () => extractCategoryOptions(matchingProducts, 'All Items', true, selectedCategory),
    [matchingProducts, selectedCategory]
  );

  const filteredProducts = useMemo(() => {
    return filterAndSortProducts(matchingProducts, {
      category: selectedCategory,
      size: selectedSize,
      orientation: selectedOrientation,
      inStockOnly,
      maxPrice: effectiveMaxPrice,
      sortBy
    });
  }, [
    matchingProducts,
    selectedCategory,
    selectedSize,
    selectedOrientation,
    inStockOnly,
    effectiveMaxPrice,
    sortBy
  ]);

  return (
    <div className="collection-detail-page">
      <BackButton fallbackPath="/collections" />

      {/* Breadcrumbs */}
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <ChevronRight size={13} />
        <Link to="/collections">Collections</Link>
        <ChevronRight size={13} />
        <span className="current-crumb">{currentCollection.title}</span>
      </nav>

      {/* Collection Hero Banner */}
      <div className="collection-hero-card">
        <img
          src={currentCollection.image}
          alt={currentCollection.title}
          className="collection-hero-bg"
        />
        <div className="collection-hero-overlay" />
        <div className="collection-hero-content">
          <h1 className="collection-hero-title">{currentCollection.title} Collection</h1>
          <p className="collection-hero-desc">{currentCollection.description}</p>
        </div>
      </div>

      {/* Product count */}
      <div className="catalog-count-row">
        <span className="results-count-text">
          {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'} in {currentCollection.title}
        </span>
      </div>

      {/* Compact Toolbar */}
      <ProductToolbar
        categories={collectionCategories}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        categoryLabel="Type & Category"
        themes={[]}
        showThemes={false}
        sizes={['A5', 'A4', 'A3', 'A2']}
        selectedSize={selectedSize}
        onSelectSize={setSelectedSize}
        showSizes={true}
        orientations={['Portrait', 'Landscape', 'Square']}
        selectedOrientation={selectedOrientation}
        onSelectOrientation={setSelectedOrientation}
        showOrientation={true}
        minPrice={minPrice}
        maxPrice={maxCollectionPrice}
        currentMaxPrice={effectiveMaxPrice}
        onPriceChange={setCurrentMaxPrice}
        showPrice={true}
        inStockOnly={inStockOnly}
        onToggleInStock={setInStockOnly}
        sortBy={sortBy}
        onSortChange={setSortBy}
        onResetFilters={resetFilters}
        resultCount={filteredProducts.length}
        itemLabel="items"
      />

      {/* Product Grid - Full Width */}
      <ProductGrid
        products={filteredProducts}
        columns={4}
        emptyMessage={`No items found matching the selected filters in ${currentCollection.title}.`}
        onResetFilters={resetFilters}
      />
    </div>
  );
};
