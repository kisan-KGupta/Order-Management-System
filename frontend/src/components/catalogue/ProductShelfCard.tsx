import { useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import type { Product } from '../../types/api.ts';
import { formatCurrency } from '../../utils/currency.ts';
import { ProductImage } from '../ui/ProductImage.tsx';
import { resolveCategoryDisplayVariant } from './CategoryDisplayVariantResolver.ts';
import { ProductHoverPanel } from './ProductHoverPanel.tsx';

interface ProductShelfCardProps {
  product: Product;
  stockBadge: ReactNode;
  onViewDetails: (product: Product) => void;
  onAddToCart: (product: Product) => void;
}

export function ProductShelfCard({
  product,
  stockBadge,
  onViewDetails,
  onAddToCart,
}: ProductShelfCardProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { variant, environmentLabel } = resolveCategoryDisplayVariant(product.category);

  return (
    <article className={`shelf-card shelf-${variant}`}>
      <div className="shelf-stage">
        <span className="shelf-env-tag">{environmentLabel}</span>
        <button
          type="button"
          className="icon-button shelf-info-toggle"
          aria-label={`Quick details for ${product.name}`}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          <Info aria-hidden="true" />
        </button>

        <button
          type="button"
          className="photo-button"
          onClick={() => onViewDetails(product)}
          aria-label={'View ' + product.name}
        >
          <ProductImage product={product} />
        </button>

        <div className="shelf-shadow" aria-hidden="true" />
        <div className="shelf-ledge" aria-hidden="true" />

        <ProductHoverPanel
          product={product}
          open={mobileOpen}
          onViewDetails={onViewDetails}
          onAddToCart={onAddToCart}
        />
      </div>

      <div className="shelf-plaque">
        <div className="product-meta">
          <code>{product.sku}</code>
          <span>{product.category ?? 'General'}</span>
        </div>
        <h2>
          <button type="button" className="plain" onClick={() => onViewDetails(product)}>
            {product.name}
          </button>
        </h2>
        <small>{product.wholesalerName}</small>
        <div className="purchase-row">
          <strong>{formatCurrency(product.price)}</strong>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!product.stockQuantity}
            onClick={() => onAddToCart(product)}
          >
            Add to cart
          </button>
        </div>
        {stockBadge}
      </div>
    </article>
  );
}
