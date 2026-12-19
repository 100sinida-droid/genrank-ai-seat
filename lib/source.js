'use strict';

/**
 * Data source switch: live GenRank API when GENRANK_API_KEY is set,
 * otherwise the bundled demo fixture (same response shapes).
 */

const genrank = require('./genrank');
const demo = require('./demo');

function isDemo() {
  return !genrank.hasApiKey();
}

async function get(path, params, options) {
  if (isDemo()) return demo.request(path, params);
  return genrank.request(path, params, options);
}

module.exports = { get, isDemo, GenRankError: genrank.GenRankError, TTL: genrank.TTL };
