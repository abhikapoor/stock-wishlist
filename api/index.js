'use strict';

const { handleRequest } = require('../server.js');

module.exports = async function handler(req, res) {
  const reqUrl = new URL(req.url || '/', `http://${req.headers?.host || 'localhost'}`);
  const endpoint = reqUrl.searchParams.get('__endpoint');
  if (endpoint) {
    reqUrl.searchParams.delete('__endpoint');
    const qs = reqUrl.searchParams.toString();
    req.url = `/api/${endpoint}${qs ? `?${qs}` : ''}`;
  }
  return handleRequest(req, res);
};
