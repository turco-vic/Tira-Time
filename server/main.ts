import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { connect } from "./db/client.js";
import { resendPasswordReset } from "./email.js";
import { env } from "./env.js";

const { resendApiKey, emailFrom } = env;
const sendPasswordReset = resendApiKey && emailFrom ? resendPasswordReset(resendApiKey, emailFrom) : undefined;

const { db, atomic } = connect(env.databaseUrl);

export const app = createApp({ auth: createAuth(db, { ...env, sendPasswordReset }), db, atomic });
