import React from 'react';
import { ProductCard } from '../ProductCard/ProductCard';
import './ProductGrid.css';

export const ProductGrid = ({
  products = [],
  columns = 6,
  emptyMessage = 'No products found matching your criteria.',
  onResetFilters = null
}) => {
  if (!products || products.length === 0) {
    return (
      <div className="product-grid-empty">
        <p>{emptyMessage}</p>
        {onResetFilters && (
          <button
            type="button"
            className="btn btn-secondary btn-sm empty-reset-filters-btn"
            onClick={onResetFilters}
          >
            Clear All Filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`product-grid grid-cols-${columns}`}>
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
};
