// The server's message for a failed request, or a fallback
export const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback;
