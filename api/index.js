import { createApp } from '../server/index.js';

const app = createApp();

export default function handler(req, res) {
  return app(req, res);
}
