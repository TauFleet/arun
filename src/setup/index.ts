/**
 * The setup, in `@sleepymug/arun`: the default client, which the `arun`
 * command runs on, and its parts: the config file, and the adaptors built into
 * arun (docs/spec/client.md#the-default-client).
 */
export {type Config, configFile, loadConfig} from './config.js';
export {
  type DefaultClient,
  type DefaultClientOptions,
  defaultAdaptors,
  defaultClient,
  type Env,
} from './defaults.js';
