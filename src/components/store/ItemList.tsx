import { ProductCard, type CardProduct } from "./ProductCard";
import { cardGaItem, type ItemListRef } from "./ga";
import { TrackOnce } from "./Analytics";

/** view_item_list (sayfa başına bir kez) — listedeki kartlar select_item için aynı liste bilgisini taşır. */
export function ItemListView({ list, items }: { list: ItemListRef; items: CardProduct[] }) {
  if (!items.length) return null;
  return <TrackOnce name="view_item_list" params={{ item_list_id: list.id, item_list_name: list.name, items: items.map((p, i) => cardGaItem(p, i, list)) }} />;
}

export function TrackedCards({ list, items }: { list: ItemListRef; items: CardProduct[] }) {
  return (
    <>
      <ItemListView list={list} items={items} />
      {items.map((p, i) => <ProductCard key={p.id} p={p} list={list} index={i} />)}
    </>
  );
}
