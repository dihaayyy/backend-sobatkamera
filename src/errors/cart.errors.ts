// Pesan error dari cart.service beserta status HTTP-nya
export const CART_ERROR_STATUS: Record<string, number> = {
  "Cart item not found": 404,
  "Product not found": 404,
  "You cannot add your own product to the cart": 400,
  "Product is not available for rental": 400,
  "Product is not available for sale": 400,
  "Product is out of stock": 400,
  "Only rental items have rental days": 400,
};
