export type DisplayShelfVariant = 'electronics-plinth' | 'studio-shelf' | 'modular-rack';

export interface DisplayVariantConfig {
  variant: DisplayShelfVariant;
  environmentLabel: string;
}

export function resolveCategoryDisplayVariant(category?: string): DisplayVariantConfig {
  const normalized = (category ?? 'General').trim().toLowerCase();

  if (
    ['computers', 'displays', 'networking', 'electronics'].some((k) => normalized.includes(k))
  ) {
    return {
      variant: 'electronics-plinth',
      environmentLabel: 'Tech plinth',
    };
  }

  if (
    ['audio', 'accessories', 'beauty', 'skincare', 'fashion'].some((k) => normalized.includes(k))
  ) {
    return {
      variant: 'studio-shelf',
      environmentLabel: 'Studio shelf',
    };
  }

  return {
    variant: 'modular-rack',
    environmentLabel: 'Modular rack',
  };
}
