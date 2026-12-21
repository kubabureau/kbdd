/* Actions on the right button, as a store. The map asks for the menu
   over a base, the bar for the neighbours; the page draws it (menu-view.tsx).
   A service a plane may import: one menu for the page, held
   here rather than in a component, because a plane cannot reach a component.

   Only what can actually be done is offered: a menu of greyed items that explain
   themselves is a menu about the tool rather than about the base. */
export type MenuItem = readonly [label: string, run: () => void, why?: string];
/* `from`: the control that opened the menu, if one did. The view gives it the
   focus back when the menu closes (WAI-ARIA menu button pattern), and the
   control reads it to say whether its menu is open. Data here, so the store
   stays a store and reads no DOM. */
export interface MenuAt {
  readonly x: number; readonly y: number; readonly items: readonly MenuItem[]; readonly from?: HTMLElement;
}

let at: MenuAt | null = null;
const listeners = new Set<() => void>();
const tell = () => { for (const run of listeners) run(); };

export const menu = {
  state: (): MenuAt | null => at,
  subscribe(run: () => void): () => void { listeners.add(run); return () => { listeners.delete(run); }; },
};

export function showMenu(x: number, y: number, items: readonly MenuItem[], from?: HTMLElement): void {
  at = { x, y, items, from };
  tell();
}

export function hideMenu(): void {
  if (at === null) return;
  at = null;
  tell();
}
