import { listCatalog } from "./catalog";

export type CheckoutBody = {
  cart: { items: Array<{ slug: string; qty: number }> };
  delivery: { slot: { id: string } };
};

export function cartTotal(body: CheckoutBody) {
  return body.cart.items.reduce((sum, line) => {
    const item = listCatalog().find((row) => row.slug === line.slug);
    return sum + (item?.priceCents ?? 0) * line.qty;
  }, 0);
}

export function checkout(body: CheckoutBody) {
  return { total: cartTotal(body), checkout: "classic" };
}

// Behind the new-checkout flag: customers pick a delivery slot before paying.
export function newCheckout(body: CheckoutBody) {
  return { total: cartTotal(body), slot: body.delivery.slot.id, checkout: "new" };
}
