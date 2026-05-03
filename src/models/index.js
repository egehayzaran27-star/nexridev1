/**
 * Mongoose model barrel export.
 * Tüm modelleri tek noktadan import etmek için:
 *   const { User, Driver, Booking } = require('../models');
 */
const User             = require('./user.model');
const Driver           = require('./driver.model');
const Booking          = require('./booking.model');
const Rating           = require('./rating.model');
const Transaction      = require('./transaction.model');
const VerificationCode = require('./verification-code.model');
const FavoriteAddress  = require('./favorite-address.model');
const Notification     = require('./notification.model');

module.exports = {
  User,
  Driver,
  Booking,
  Rating,
  Transaction,
  VerificationCode,
  FavoriteAddress,
  Notification,
};
