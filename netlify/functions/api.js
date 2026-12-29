// Netlify Functions 入口：用 serverless-http 包装现有的 Express 应用
const serverless = require('serverless-http');
const app = require('../../server.js');

const wrapped = serverless(app);

exports.handler = async (event, context) => {
  // Netlify 会把函数前缀带在路径上，这里换成 Express 里的 /api 前缀，保证路由能匹配
  if (event.path && event.path.startsWith('/.netlify/functions/api')) {
    const rest = event.path.slice('/.netlify/functions/api'.length);
    event.path = '/api' + (rest || '');
  }
  return wrapped(event, context);
};
