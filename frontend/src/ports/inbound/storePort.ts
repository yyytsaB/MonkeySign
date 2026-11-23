import type { StoreItemId } from '../../domain/progress/progress';
import type { StoreItem } from '../../domain/progress/store';

export interface StoreShelfItem extends StoreItem {
  /** Its shelf is open (enough modules cleared). */
  open: boolean;
  /** The Barya balance covers its price. */
  affordable: boolean;
  owned: number;
}

export interface StoreState {
  barya: number;
  modulesCleared: number;
  moduleCount: number;
  /** 0–3. */
  shelvesOpen: number;
  items: readonly StoreShelfItem[];
}

/** Driving port: the Sari-Sari Store (play coins only; every item is used up once). */
export interface StorePort {
  getStore(): StoreState;
  /** Buys one item. Throws SHELF_LOCKED or NOT_ENOUGH_BARYA. */
  buy(id: StoreItemId): StoreState;
}
