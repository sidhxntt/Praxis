/** 1999 to "19.99". */
export const formatPrice = (cents: number) => (cents / 100).toFixed(2);
