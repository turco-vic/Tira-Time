import {
  DrawWouldBeLost,
  LinkClosed,
  NotFound,
  NotSignedIn,
  Refused,
  RepositoryError,
  type GameRepository,
  type GroupRepository,
  type MarkerRepository,
  type PlayerRepository,
  type SessionRepository,
} from "./repositories";

/** No campo o sinal some no meio do envio: desistir cedo deixa tentar de novo. Só para o que pode repetir sem contar duas vezes. */
const MARKER_TIMEOUT = 12_000;

async function send(method: string, path: string, body?: unknown, token?: string): Promise<Response> {
  const abort = new AbortController();
  const timer = token ? setTimeout(() => abort.abort(), MARKER_TIMEOUT) : undefined;
  try {
    return await fetch(`/api${path}`, {
      method,
      signal: abort.signal,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      // Trocar de tela ou recarregar não cancela o que está sendo salvo.
      keepalive: method !== "GET",
    });
  } catch {
    throw new RepositoryError("Sem conexão. Tente de novo.");
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const response = await send(method, path, body, token);
  if (response.ok) return response.status === 204 ? (undefined as T) : response.json();
  if (response.status === 401) throw new NotSignedIn("Entre de novo para continuar.");
  if (response.status === 404) throw new NotFound("Não encontrado.");
  const { error } = await response.json().catch(() => ({ error: null }));
  if (response.status === 400 && String(error).startsWith("Dados inválidos")) {
    throw new Refused("O app não aceitou esses dados. Feche, abra de novo e tente outra vez.");
  }
  if (response.status === 403 && token) throw new LinkClosed(String(error));
  if (response.status < 500 && typeof error === "string") throw new Refused(error);
  throw new RepositoryError("Algo deu errado. Tente de novo.");
}

/** Códigos do Better Auth. Nenhuma mensagem de login diz se foi o email ou a senha. */
const AUTH_ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Email ou senha incorretos.",
  INVALID_EMAIL: "Digite um email válido.",
  INVALID_NAME: "Digite seu nome.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 8 caracteres.",
  PASSWORD_TOO_LONG: "A senha pode ter no máximo 128 caracteres.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Não foi possível criar a conta com esse email. Se você já tem conta, entre.",
  INVALID_TOKEN: "Este link não vale mais. Peça outro.",
};

async function auth(path: string, body: unknown): Promise<void> {
  const response = await send("POST", `/auth/${path}`, body);
  if (response.ok) return;
  if (response.status === 429) throw new RepositoryError("Muitas tentativas. Espere 15 minutos e tente de novo.");
  const { code } = await response.json().catch(() => ({ code: "" }));
  throw new RepositoryError(AUTH_ERRORS[code] ?? "Algo deu errado. Tente de novo.");
}

export const session: SessionRepository = {
  me: () => request("GET", "/me"),
  options: () => request("GET", "/public/auth-options"),
  signIn: (input) => auth("sign-in/email", input),
  signUp: (input) => auth("sign-up/email", input),
  requestPasswordReset: (email) => auth("request-password-reset", { email }),
  resetPassword: (token, newPassword) => auth("reset-password", { token, newPassword }),
  signInWithGoogle: async () => {
    const { url } = await request<{ url: string }>("POST", "/auth/sign-in/social", {
      provider: "google",
      callbackURL: "/",
      errorCallbackURL: "/entrar?erro=1",
    });
    window.location.assign(url);
  },
  signOut: () => request("POST", "/auth/sign-out", {}),
};

export const groups: GroupRepository = {
  sports: () => request("GET", "/sports"),
  list: () => request("GET", "/groups"),
  create: (input) => request("POST", "/groups", input),
};

const playersPath = (groupId: string) => `/groups/${groupId}/players`;

export const players: PlayerRepository = {
  list: (groupId) => request("GET", playersPath(groupId)),
  create: (groupId, input) => request("POST", playersPath(groupId), input),
  update: (groupId, id, input) => request("PATCH", `${playersPath(groupId)}/${id}`, input),
  remove: (groupId, id) => request("DELETE", `${playersPath(groupId)}/${id}`),
};

const gamesPath = (groupId: string) => `/groups/${groupId}/games`;

export const games: GameRepository = {
  list: (groupId) => request("GET", gamesPath(groupId)),
  get: (groupId, id) => request("GET", `${gamesPath(groupId)}/${id}`),
  create: (groupId, input) => request("POST", gamesPath(groupId), input),
  update: async (groupId, id, input, discardDraw) => {
    try {
      return await request("PATCH", `${gamesPath(groupId)}/${id}`, { ...input, discardDraw });
    } catch (error) {
      if (error instanceof RepositoryError && error.message === "Isso apaga o sorteio atual") throw new DrawWouldBeLost(error.message);
      throw error;
    }
  },
  remove: (groupId, id) => request("DELETE", `${gamesPath(groupId)}/${id}`),
  draw: (groupId, id, discardMatches = false) => request("POST", `${gamesPath(groupId)}/${id}/draw${discardMatches ? "?discardMatches=true" : ""}`),
  saveMatch: (groupId, id, { id: matchId, version, ...match }) =>
    request("PUT", `${gamesPath(groupId)}/${id}/matches/${matchId}`, { ...match, base: version }),
  live: (groupId, id) => request("GET", `${gamesPath(groupId)}/${id}/matches`),
  removeMatch: (groupId, id, matchId) => request("DELETE", `${gamesPath(groupId)}/${id}/matches/${matchId}`),
  saveResult: (groupId, id, result) => request("PUT", `${gamesPath(groupId)}/${id}/result`, result),
  public: (slug) => request("GET", `/public/games/${encodeURIComponent(slug)}`),
};

export const markers: MarkerRepository = {
  links: (groupId, gameId) => request("GET", `${gamesPath(groupId)}/${gameId}/markers`),
  invite: (groupId, gameId) => request("POST", `${gamesPath(groupId)}/${gameId}/markers`),
  revoke: (groupId, gameId, id) => request("DELETE", `${gamesPath(groupId)}/${gameId}/markers/${id}`),
  game: (token) => request("GET", "/marker/game", undefined, token),
  rename: (token, name) => request("PUT", "/marker/name", { name }, token),
  act: (token, by, action) => request("POST", "/marker/actions", { by, action }, token),
};
