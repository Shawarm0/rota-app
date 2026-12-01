// Shared class strings for form fields, so hand-built inputs match Input and Select
export const fieldClass =
  "block w-full min-w-0 h-[38px] rounded-control border bg-white px-3 text-sm text-fg placeholder:text-fg-3 transition-[border-color,box-shadow] outline-none focus:border-iris focus:ring-[3px] focus:ring-iris-tint disabled:bg-canvas disabled:text-fg-3";

// A compact field for toolbars and filters (store pickers, search boxes)
export const compactFieldClass =
  "h-9 rounded-control border border-line-strong bg-white px-3 text-[13px] text-fg placeholder:text-fg-3 outline-none transition-[border-color,box-shadow] focus:border-iris focus:ring-[3px] focus:ring-iris-tint";

const buttonVariants = {
  // Main action on a screen: publish, save, create
  primary: "bg-iris text-white shadow-button hover:bg-iris-hover",
  // Confident secondary action, e.g. Approve in a list
  dark: "bg-ink text-white hover:bg-ink-2",
  secondary: "bg-white text-fg border border-line-strong hover:bg-canvas",
  ghost: "text-fg-2 hover:bg-line-soft hover:text-fg",
  danger: "bg-bad text-white hover:bg-red-700",
  // Destructive action that shouldn't shout, e.g. Delete in a form footer
  "danger-ghost": "text-bad hover:bg-bad-soft",
};

const buttonSizes = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-[38px] px-4 text-sm gap-2 rounded-control",
  lg: "h-11 px-5 text-[15px] gap-2 rounded-[11px]",
};

export type ButtonVariant = keyof typeof buttonVariants;
export type ButtonSize = keyof typeof buttonSizes;

// Button look for links and other elements that act as buttons
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md") {
  return `inline-flex items-center justify-center font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 disabled:pointer-events-none [&_svg]:shrink-0 ${buttonVariants[variant]} ${buttonSizes[size]}`;
}
