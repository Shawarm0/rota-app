import { create } from "zustand";

// What a new shift starts with, e.g. from a shift template in search
export interface AddShiftPreset {
  userId?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  notes?: string;
}

// App-wide panels any screen can open: a person's details, the ⌘K search and a new one-off shift
interface OverlayState {
  personId: string | null;
  openPerson: (id: string) => void;
  closePerson: () => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  // Additional shift, optionally for a person or day (from search)
  addShift: AddShiftPreset | null;
  openAddShift: (o?: AddShiftPreset) => void;
  closeAddShift: () => void;
}

export const useOverlays = create<OverlayState>((set) => ({
  personId: null,
  openPerson: (id) => set({ personId: id, searchOpen: false }),
  closePerson: () => set({ personId: null }),
  searchOpen: false,
  setSearchOpen: (open) => set({ searchOpen: open }),
  addShift: null,
  openAddShift: (o = {}) => set({ addShift: o, searchOpen: false }),
  closeAddShift: () => set({ addShift: null }),
}));

export const openPerson = (id: string) => useOverlays.getState().openPerson(id);
