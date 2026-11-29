'use strict';

function localAdminReview(req) {
  const loopback = value => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(value);
  return process.env.NODE_ENV === 'development' && !process.env.VERCEL &&
    req.app?.locals?.localAdminPasswordOnly === true &&
    loopback(req.socket?.localAddress) && loopback(req.socket?.remoteAddress);
}

module.exports = {localAdminReview};
