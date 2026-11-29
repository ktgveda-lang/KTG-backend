const passport = require('passport');
const JwtStrategy = require('passport-jwt').Strategy;
const ExtractJwt = require('passport-jwt').ExtractJwt;
const User = require('@models/User');

if (!process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is required.');
}

const opts = {
  jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
  secretOrKey: process.env.JWT_SECRET,
};

passport.use(
  new JwtStrategy(opts, async (jwt_payload, done) => {
    try {
      const user = await User.findById(jwt_payload.id);
      if (!user) {
        return done(null, false, { message: 'User not found' });
      }
      if (user.isBlocked || user.status === 'suspended') {
        return done(null, false, { message: 'Your account has been suspended' });
      }
      if (user.status === 'deactivated') {
        return done(null, false, { message: 'Your account is deactivated' });
      }
      const tokenVersion = typeof jwt_payload.tv === 'number' ? jwt_payload.tv : 0;
      if (tokenVersion !== (user.tokenVersion || 0)) {
        return done(null, false, { message: 'Session expired. Please sign in again.' });
      }
      return done(null, user);
    } catch (error) {
      return done(error, false);
    }
  }),
);

module.exports = passport;
