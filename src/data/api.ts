import {
  DrawWouldBeLost,
  NotFound,
  NotSignedIn,
  RepositoryError,
  type GameRepository,
  type GroupRepository,
  type PlayerRepository,
  type SessionRepository,
} from "./repositories";

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new RepositoryError("Sem conexão. Tente de novo.");
  }
  if (response.ok) return response.status === 204 ? (undefined as T) : response.json();
  if (response.status === 401) throw new NotSignedIn("Entre de novo para continuar.");
  if (response.status === 404) throw new NotFound("Não encontrado.");
  const { error } = await response.json().catch(() => ({ error: null }));
  const known = response.status < 500 && typeof error === "string";
  throw new RepositoryError(known ? error : "Algo deu errado. Tente de novo.");
}

export const session: SessionRepository = {
  me: () => request("GET", "/me"),
  signIn: async () => {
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
  draw: (groupId, id) => request("POST", `${gamesPath(groupId)}/${id}/draw`),
  saveResult: (groupId, id, result) => request("PUT", `${gamesPath(groupId)}/${id}/result`, result),
  public: (slug) => request("GET", `/public/games/${encodeURIComponent(slug)}`),
};
