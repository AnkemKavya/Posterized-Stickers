import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, Mic, MicOff } from 'lucide-react';
import { BackButton } from '../../components/BackButton/BackButton';
import { ProductToolbar } from '../../components/ProductToolbar/ProductToolbar';
import { ProductGrid } from '../../components/ProductGrid/ProductGrid';
import { CollectionCard } from '../../components/CollectionCard/CollectionCard';
import { useProducts } from '../../context/ProductContext';
import { useVoiceSearch } from '../../hooks/useVoiceSearch';
import {
  computePriceBounds,
  extractCategoryOptions,
  extractThemeOptions,
  filterAndSortProducts
} from '../../utils/productFilters';
import './Search.css';

export const Search = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  const [searchInput, setSearchInput] = useState(query);
  const { products, collections } = useProducts();

  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedTheme, setSelectedTheme] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedOrientation, setSelectedOrientation] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState('popular');
  const [currentMaxPrice, setCurrentMaxPrice] = useState(null);

  useEffect(() => {
    setSearchInput(query);
  }, [query]);

  const {
    isListening,
    voiceError,
    clearVoiceError,
    stopListening,
    toggleListening
  } = useVoiceSearch({
    onTranscript: (spokenText, isFinal) => {
      // Voice search replaces previous search term cleanly
      setSearchInput(spokenText);
      if (isFinal && spokenText.trim()) {
        setSearchParams({ q: spokenText.trim() });
      }
    }
  });

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    stopListening();
    const cleaned = searchInput.trim();
    if (cleaned) {
      setSearchParams({ q: cleaned });
    } else {
      setSearchParams({});
    }
  };

  const trimmed = query.trim().toLowerCase();

  const baseMatchingProducts = useMemo(() => {
    return trimmed
      ? products.filter(p =>
          p.title?.toLowerCase().includes(trimmed) ||
          p.theme?.toLowerCase().includes(trimmed) ||
          p.category?.toLowerCase().includes(trimmed) ||
          p.subCategory?.toLowerCase().includes(trimmed) ||
          p.tags?.some(t => t.toLowerCase().includes(trimmed)) ||
          p.description?.toLowerCase().includes(trimmed)
        )
      : [];
  }, [products, trimmed]);

  const matchingCollections = useMemo(() => {
    return trimmed
      ? collections.filter(c =>
          c.title?.toLowerCase().includes(trimmed) ||
          c.description?.toLowerCase().includes(trimmed)
        )
      : [];
  }, [collections, trimmed]);

  const { minPrice, maxPrice } = useMemo(
    () => computePriceBounds(baseMatchingProducts, 1200),
    [baseMatchingProducts]
  );
  const effectiveMaxPrice = currentMaxPrice ?? maxPrice;

  const searchCategories = useMemo(
    () => extractCategoryOptions(baseMatchingProducts, 'All Items', true, selectedCategory),
    [baseMatchingProducts, selectedCategory]
  );

  const searchThemes = useMemo(
    () => extractThemeOptions(baseMatchingProducts, selectedTheme),
    [baseMatchingProducts, selectedTheme]
  );

  const resetFilters = () => {
    setSelectedCategory('');
    setSelectedTheme('');
    setSelectedSize('');
    setSelectedOrientation('');
    setInStockOnly(false);
    setCurrentMaxPrice(null);
    setSortBy('popular');
  };

  const filteredProducts = useMemo(() => {
    return filterAndSortProducts(baseMatchingProducts, {
      category: selectedCategory,
      theme: selectedTheme,
      size: selectedSize,
      orientation: selectedOrientation,
      inStockOnly,
      maxPrice: effectiveMaxPrice,
      sortBy
    });
  }, [
    baseMatchingProducts,
    selectedCategory,
    selectedTheme,
    selectedSize,
    selectedOrientation,
    inStockOnly,
    effectiveMaxPrice,
    sortBy
  ]);

  const hasBaseResults = matchingCollections.length > 0 || baseMatchingProducts.length > 0;
  const showEmptyMessage = trimmed.length > 0 && !hasBaseResults;

  return (
    <div className="search-page-container">
      <BackButton fallbackPath="/" />

      {/* Search Header Form (single unified search interface, no X clear buttons) */}
      <div className="search-header-card">
        <h1 className="search-page-title">Search</h1>
        <form className="search-page-form" onSubmit={handleSearchSubmit}>
          <SearchIcon size={18} className="search-bar-icon" />
          <input
            type="text"
            placeholder={isListening ? 'Listening...' : 'Search for posters, stickers, themes, or collections...'}
            value={searchInput}
            onChange={(e) => {
              clearVoiceError();
              setSearchInput(e.target.value);
            }}
            className="search-page-input"
            aria-label="Search posters and stickers"
          />
          <button
            type="button"
            className={`voice-search-btn ${isListening ? 'listening' : ''}`}
            onClick={toggleListening}
            aria-label={isListening ? 'Stop voice search' : 'Search by voice'}
            aria-pressed={isListening}
            title={isListening ? 'Stop listening' : 'Voice search'}
          >
            {isListening ? <MicOff size={17} /> : <Mic size={17} />}
          </button>
          <button type="submit" className="btn btn-primary search-submit-btn">
            Search
          </button>
        </form>

        {isListening && (
          <div className="search-voice-feedback listening" role="status" aria-live="polite">
            <span className="voice-pulse-dot" />
            <span>Listening... Speak to search (tap mic to stop)</span>
          </div>
        )}

        {voiceError && (
          <div className="search-voice-feedback error" role="alert">
            <span>{voiceError}</span>
          </div>
        )}

        {showEmptyMessage && (
          <p className="search-single-empty-msg">
            No posters or stickers matching '{query.trim()}'.
          </p>
        )}

        {trimmed.length > 0 && hasBaseResults && (
          <p className="search-query-summary">
            Showing results for "<strong>{query}</strong>" &bull; {filteredProducts.length}{' '}
            {filteredProducts.length === 1 ? 'product' : 'products'}
            {matchingCollections.length > 0 ? `, ${matchingCollections.length} collections` : ''}
          </p>
        )}
      </div>

      {/* Matching Collections (only shown when collections match) */}
      {matchingCollections.length > 0 && (
        <section className="search-section-block">
          <div className="section-header-row">
            <h2 className="section-title">Matching Collections ({matchingCollections.length})</h2>
          </div>
          <div className="collections-grid">
            {matchingCollections.map(col => (
              <CollectionCard key={col.id} collection={col} />
            ))}
          </div>
        </section>
      )}

      {/* Matching Products (only shown when matching products exist; never renders empty section card on zero query matches) */}
      {baseMatchingProducts.length > 0 && (
        <section className="search-section-block">
          <div className="section-header-row">
            <h2 className="section-title">Matching Posters &amp; Stickers</h2>
          </div>

          <div className="catalog-count-row">
            <span className="results-count-text">
              {filteredProducts.length} {filteredProducts.length === 1 ? 'product' : 'products'} found
            </span>
          </div>

          <ProductToolbar
            categories={searchCategories}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            categoryLabel="Type & Category"
            themes={searchThemes}
            selectedTheme={selectedTheme}
            onSelectTheme={setSelectedTheme}
            sizes={['A5', 'A4', 'A3', 'A2']}
            selectedSize={selectedSize}
            onSelectSize={setSelectedSize}
            showSizes={true}
            orientations={['Portrait', 'Landscape', 'Square']}
            selectedOrientation={selectedOrientation}
            onSelectOrientation={setSelectedOrientation}
            showOrientation={true}
            minPrice={minPrice}
            maxPrice={maxPrice}
            currentMaxPrice={effectiveMaxPrice}
            onPriceChange={setCurrentMaxPrice}
            showPrice={true}
            inStockOnly={inStockOnly}
            onToggleInStock={setInStockOnly}
            sortBy={sortBy}
            onSortChange={setSortBy}
            onResetFilters={resetFilters}
            resultCount={filteredProducts.length}
            itemLabel="products"
          />

          <ProductGrid
            products={filteredProducts}
            columns={4}
            emptyMessage="No matching products fit the selected filters."
            onResetFilters={resetFilters}
          />
        </section>
      )}
    </div>
  );
};
