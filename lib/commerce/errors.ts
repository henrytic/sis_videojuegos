const messages:Record<string,string>={
  PRODUCT_NOT_AVAILABLE:"El producto ya no está disponible.",ALREADY_OWNED:"Este juego ya está en tu biblioteca.",
  CART_NOT_FOUND:"No encontramos un carrito activo.",EMPTY_CART:"Tu carrito está vacío.",
  CART_CONTAINS_OWNED_GAME:"El carrito contiene un juego que ya posees.",ACCOUNT_NOT_ACTIVE:"La cuenta no puede realizar compras.",
};
export function commerceError(message?:string){const key=Object.keys(messages).find(code=>message?.includes(code));return key?messages[key]:"No pudimos completar la operación.";}
export const UUID_PATTERN=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
