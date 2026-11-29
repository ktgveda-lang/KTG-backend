const passport = require('passport');

const optionalAuth = () => {
  return (req, res, next) => {
    passport.authenticate('jwt', { session: false }, function (err, user) {
      if (!err && user) {
        req.user = user;
      }
      next();
    })(req, res, next);
  };
};

module.exports = optionalAuth;
