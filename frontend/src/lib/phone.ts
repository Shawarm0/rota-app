// Numbers are saved as people type them, with spaces, dashes and brackets. Links to call or message want
// only the digits, without the (0) in "+44 (0)161", which isn't dialled after a country code.
export const dialable = (phone: string | null | undefined) => phone?.replace(/^(\s*\+.*?)\(0\)/, "$1").replace(/[^\d+]/g, "");
