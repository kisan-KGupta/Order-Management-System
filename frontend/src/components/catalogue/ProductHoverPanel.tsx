import type { Product } from '../../types/api.ts';
import { formatCurrency } from '../../utils/currency.ts';

interface ProductHoverPanelProps {
  product: Product;
  open?: boolean;
  onViewDetails: (product: Product) => void;
  onAddToCart: (product: Product) => void;
}

export function ProductHoverPanel({
  product,
  open = false,
  onViewDetails,
  onAddToCart,
}: ProductHoverPanelProps) {
  const outOfStock = product.stockQuantity <= 0;

  return (
    <div className={'shelf-hover-panel' + (open ? ' is-open' : '')}>
      <div className="shelf-hover-top">
        <span className="shelf-hover-cat">{product.category ?? 'General'}</span>
        <span className="shelf-hover-stock">
          {outOfStock ? 'Out of stock' : `${product.stockQuantity} in stock`}
        </span>
      </div>
      <strong className="shelf-hover-title">{product.name}</strong>
      <p className="shelf-hover-desc">
        {product.description || 'Verified wholesale hardware ready for dispatch.'}
      </p>
      <div className="shelf-hover-meta">
        <span>{product.wholesalerName ?? `Supplier #${product.wholesalerId}`}</span>
        <strong>{formatCurrency(product.price)}</strong>
      </div>
      <div className="shelf-hover-actions">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onViewDetails(product)}
        >
          View Details
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={outOfStock}
          onClick={() => onAddToCart(product)}
        >
          Add to Cart
        </button>
      </div>
    </div>
  );
}
