// Shared by the browser and the server. No server-only imports here.

export const MAX_PRODUCT_NAME_LENGTH = 80;
export const MAX_PRODUCT_DESCRIPTION_LENGTH = 300;

export type ProductOption = { id: string; name: string };

/**
 * The products a request's form offers: those still offered, plus the
 * request's own product if it has been archived since, so editing a draft or
 * a resubmission keeps it.
 */
export function withOwnProduct(
  products: ProductOption[],
  own: ProductOption,
): ProductOption[] {
  return products.some((product) => product.id === own.id)
    ? products
    : [...products, own];
}
