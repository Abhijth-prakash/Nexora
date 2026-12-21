const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const User = require("../models/User");
const { commonPatterns } = require("../utils/validation");
const { versionFilter } = require("../utils/jwt");
const config = require("./config");

passport.use(new GoogleStrategy({
  clientID: config.google.clientID,
  clientSecret: config.google.clientSecret,
  callbackURL: config.google.callbackURL,
  passReqToCallback: true,
}, async (req, _access, _refresh, profile, done) => {
  try {
    const address = Array.isArray(profile?.emails) && profile.emails[0];
    const googleId = profile?.id;
    if (!req.oauthIntent || typeof googleId !== "string" || !googleId.trim() ||
        address?.verified !== true || typeof address.value !== "string") return done(null, false);
    const { error, value: email } = commonPatterns.email.validate(address.value);
    if (error) return done(null, false);

    const { purpose } = req.oauthIntent;
    if (purpose === "link" || purpose === "reauth") {
      const claims = req.sessionClaims;
      const account = { _id: claims.id, verified: true, banned: { $ne: true },
        tokenVersion: versionFilter(claims.tokenVersion) };
      const result = purpose === "link"
        ? await User.updateOne({ ...account, email, googleId: null }, { $set: { googleId } })
        : await User.updateOne({ ...account, googleId }, { $set: {
          googleReauth: { session: claims.jti, expiresAt: new Date(Date.now() + 300000) },
        } });
      return done(null, result.matchedCount === 1);
    }

    const user = await User.findOne({ googleId }, "+tokenVersion");
    if (user) return done(null, user.verified && !user.banned ? user : false);
    // Sign-in never recreates a missing account or attaches an email match.
    if (purpose !== "signup" || typeof profile.displayName !== "string" ||
        !profile.displayName.trim() || await User.exists({ email })) return done(null, false);
    return done(null, await User.create({ name: profile.displayName, email, googleId, verified: true }));
  } catch (error) {
    if (error.code === 11000 || error.name === "ValidationError") return done(null, false);
    return done(error);
  }
}));

module.exports = passport;
