import { ToastContainer, useToastStore } from "frontend";

// Toasts normally come from toast("..."); they are set directly here so they stay on screen
useToastStore.setState({
  toasts: [
    { id: "1", message: "Rota published", type: "success" },
    { id: "2", message: "Failed to delete business", type: "error" },
    { id: "3", message: "Shift moved to the Shift Pot", type: "info" },
  ],
});

// The container is fixed to the top right of the screen; the transform keeps it inside this frame
export const Toasts = () => (
  <div style={{ position: "relative", width: 400, height: 220, transform: "translateZ(0)" }}>
    <ToastContainer />
  </div>
);
