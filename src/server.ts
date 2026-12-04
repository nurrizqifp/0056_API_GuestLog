import { env, validateRuntimeEnv } from './config/env.js';
import { createApp } from './app.js';
import { logInfo } from './utils/logger.js';

validateRuntimeEnv();

const app = createApp();
app.listen(env.port, () => {
  logInfo(`GuestLog API berjalan di port ${env.port}`, { nodeEnv: env.nodeEnv });
});
