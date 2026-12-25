import { create } from "zustand";

// Whether the server has said Rota is closed for now, and what it said
export const useClosed = create<{ message: string | null; close: (message: string) => void; open: () => void }>((set) => ({
  message: null,
  close: (message) => set({ message }),
  open: () => set({ message: null }),
}));
