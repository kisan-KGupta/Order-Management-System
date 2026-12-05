import { useState } from 'react';
import type { Product } from '../../types/api.ts';

export function ProductImage({
  product,
}: {
  product: Pick<Product, 'name' | 'imageKey' | 'coverImageUrl'>;
}) {
  const [failedSrc, setFailedSrc] = useState('');
  const key = product.imageKey;
  const src =
    product.coverImageUrl ?? (key && /^[a-z-]+$/.test(key) ? `/images/products/${key}.webp` : null);

  return src && failedSrc !== src ? (
    <img
      className="product-image"
      src={src}
      width="320"
      height="320"
      loading="lazy"
      alt={product.name}
      onError={() => setFailedSrc(src)}
    />
  ) : (
    <span className="photo-fallback">Photo unavailable</span>
  );
}
