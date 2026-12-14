/**
 * Mobile money gateway. Every provider exposes start() and status():
 *
 * MOMO_PROVIDER=mock|mtn|airtel|multi. Multi exposes MTN and Airtel collections;
 * outgoing payments default to MTN.
 */
const config = require('../config');

const factories = {
  mock: () => require('./mock'),
  mtn: () => require('./mtn'),
  airtel: () => require('./airtel'),
};

const enabledNames =
  config.momoProvider === 'multi'
    ? ['mtn', 'airtel']
    : config.momoProvider === 'mock' || config.momoProvider === 'mtn' || config.momoProvider === 'airtel'
      ? [config.momoProvider]
      : null;
if (!enabledNames) {
  throw new Error(`Unknown MOMO_PROVIDER "${config.momoProvider}". Use mock, mtn, airtel, or multi.`);
}

const clients = Object.fromEntries(enabledNames.map(name => [name, factories[name]()]));
const labels = { mock: 'Demo mobile money', mtn: 'MTN MoMo', airtel: 'Airtel Money' };
const availableProviders = enabledNames.map(id => ({
  id,
  name: labels[id],
  supportsDeposit: true,
  supportsWithdrawal: id !== 'airtel',
}));
const defaultProvider = config.momoProvider === 'multi' ? 'mtn' : config.momoProvider;

function getProvider(name = defaultProvider) {
  const client = clients[name];
  if (!client) {
    const { HttpError } = require('../utils');
    throw new HttpError(400, `Mobile money provider "${name}" is not enabled on this server`);
  }
  return client;
}

module.exports = { availableProviders, defaultProvider, getProvider };
