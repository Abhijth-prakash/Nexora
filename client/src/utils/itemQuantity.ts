type Line = { quantity: number; status?: string };

export function itemQuantity(items: readonly Line[] = []) {
  return items.reduce((count, item) => count + item.quantity, 0);
}

export function activeOrderQuantity(items: readonly Line[]) {
  return itemQuantity(items.filter(item => item.status !== "cancelled" && item.status !== "returned"));
}
