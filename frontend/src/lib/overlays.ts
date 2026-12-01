import { create } from "zustand";

// App-wide panels any screen can open: a person's details and the ⌘K search
interface OverlayState {
  personId: string | null;
  openPerson: (id: string) => void;
  closePerson: () => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
}

export const useOverlays = create<OverlayState>((set) => ({
  personId: null,
  openPerson: (id) => set({ personId: id, searchOpen: false }),
  closePerson: () => set({ personId: null }),
  searchOpen: false,
  setSearchOpen: (open) => set({ searchOpen: open }),
}));

export const openPerson = (id: string) => useOverlays.getState().openPerson(id);
