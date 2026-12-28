import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { connect } from "./db/client.js";
import { env } from "./env.js";

const { db, atomic } = connect(env.databaseUrl);

export const app = createApp({ auth: createAuth(db, env), db, atomic });
