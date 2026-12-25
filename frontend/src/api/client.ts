import axios, { isAxiosError } from "axios";
import { savedTokens, useAuthStore } from "../stores/authStore";
import { API_URL } from "../lib/constants";
import { useClosed } from "../lib/closed";
import { endSignInAs, signedInAs } from "../lib/signInAs";

const client = axios.create({
  baseURL: `${API_URL}/api/v1`,
  headers: { "Content-Type": "application/json" },
});

client.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// No refresh token left, e.g. signed out in another tab
class SignedOutError extends Error {}

// Every tab shares one sign-in and each refresh replaces the refresh token, so this works from the saved tokens
// rather than this tab's copy: another tab may already have refreshed them.
async function refreshTokens(expiredToken: string | undefined): Promise<string> {
  const { setTokens } = useAuthStore.getState();
  const saved = savedTokens();
  if (!saved.accessToken || !saved.refreshToken) throw new SignedOutError();
  if (saved.accessToken !== expiredToken) {
    setTokens(saved.accessToken, saved.refreshToken);
    return saved.accessToken;
  }
  try {
    const { data } = await axios.post(`${API_URL}/api/v1/auth/refresh`, { refreshToken: saved.refreshToken }, { timeout: 30_000 });
    setTokens(data.accessToken, data.refreshToken);
    return data.accessToken;
  } catch (err) {
    // Where tabs can't take turns (see below), another may have refreshed at the same moment
    const latest = savedTokens();
    if (latest.accessToken && latest.refreshToken && latest.refreshToken !== saved.refreshToken) {
      setTokens(latest.accessToken, latest.refreshToken);
      return latest.accessToken;
    }
    throw err;
  }
}

let refreshing: Promise<string> | null = null;

// One refresh at a time in this tab, and across tabs in browsers with Web Locks
function refreshOnce(expiredToken: string | undefined) {
  const refresh = () => refreshTokens(expiredToken);
  refreshing ??= (navigator.locks ? navigator.locks.request("rota-refresh", refresh) : refresh()).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    // Closed while it's being worked on: everyone but admins sees that instead of the app
    if (error.response?.status === 503 && error.response.data?.error?.code === "MAINTENANCE" && !request.url?.startsWith("/auth/login")) {
      useClosed.getState().close(error.response.data.error.message);
      return Promise.reject(error);
    }
    // A 401 from signing in means the wrong password, not an expired token
    if (error.response?.status !== 401 || request._retry || request.url?.startsWith("/auth/login")) {
      return Promise.reject(error);
    }
    // "Sign in as" has no refresh token: when it runs out, go back to the admin. The saved tokens are the admin's own.
    if (signedInAs) {
      endSignInAs();
      return Promise.reject(error);
    }
    request._retry = true;

    try {
      const token = await refreshOnce(request.headers.Authorization?.toString().replace("Bearer ", ""));
      request.headers.Authorization = `Bearer ${token}`;
    } catch (refreshError) {
      // Only sign out if the server turned the token down, not when offline or the server is having trouble
      if (refreshError instanceof SignedOutError || (isAxiosError(refreshError) && refreshError.response?.status === 401)) {
        useAuthStore.getState().logout();
        window.location.href = "/login";
      }
      return Promise.reject(refreshError);
    }
    return client(request);
  },
);

export default client;
