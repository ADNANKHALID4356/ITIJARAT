const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require('../config/jwt');
const User = require("../models/User");
const authAdmin = require("../middleware/authAdmin"); // Add admin auth middleware

/*
 * Admin sign-in.
 * - Same answer for unknown email, wrong password and non-admin accounts.
 * - Per-account lock: 5 failed passwords lock the account for 15 minutes,
 *   on top of the per-IP limit in middleware/security.js.
 * - Optional second step (ADMIN_2FA=email): a 6-digit code sent to the
 *   admin's email, valid 10 minutes, 5 tries. Turn it on only once email
 *   delivery works in production, or admins cannot sign in.
 * - Admin sessions last 12 hours.
 */
const crypto = require("crypto");
const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;
const CODE_MS = 10 * 60 * 1000;
const MAX_CODE_TRIES = 5;
const ADMIN_SESSION = "12h";
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 10);
const SIGN_IN_FIELDS = "+password +failedLoginCount +lockedUntil +loginCode";
const twoFactorOn = () => process.env.ADMIN_2FA === "email";
const sha256 = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");
const invalid = (res) => res.status(401).json({ success: false, message: "Invalid email or password" });
const lockedMessage = (until) => `Too many failed attempts. Try again in ${Math.max(1, Math.ceil((until - Date.now()) / 60000))} minutes.`;

const finishSignIn = async (user, res) => {
  user.lastLogin = new Date();
  user.failedLoginCount = 0;
  user.lockedUntil = null;
  user.loginCode = undefined;
  await user.save({ validateBeforeSave: false });
  const token = jwt.sign(
    { id: user._id, userId: user._id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: ADMIN_SESSION }
  );
  return res.json({
    success: true,
    message: "Login successful",
    token,
    admin: { id: user._id, name: user.name, email: user.email, role: user.role, lastLogin: user.lastLogin }
  });
};

router.post("/login", async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    return res.status(400).json({ success: false, message: "Email and password are required" });
  }

  try {
    const user = await User.findOne({ email: email.trim().toLowerCase() }).select(SIGN_IN_FIELDS);
    // Compare even for unknown accounts so timing does not reveal which emails exist
    const hash = user?.password || DUMMY_HASH;
    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(429).json({ success: false, message: lockedMessage(user.lockedUntil) });
    }
    const match = await bcrypt.compare(password, hash);
    if (!user || !match || user.role !== "admin" || !user.isActive) {
      if (user && !match) {
        user.failedLoginCount = (user.failedLoginCount || 0) + 1;
        if (user.failedLoginCount >= MAX_FAILED) {
          user.lockedUntil = new Date(Date.now() + LOCK_MS);
          user.failedLoginCount = 0;
          console.warn(`[admin-auth] account locked after ${MAX_FAILED} failed attempts: ${user._id}`);
        }
        await user.save({ validateBeforeSave: false });
      }
      return invalid(res);
    }

    if (!twoFactorOn()) return finishSignIn(user, res);

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    user.failedLoginCount = 0;
    user.loginCode = { codeHash: sha256(code), expiresAt: new Date(Date.now() + CODE_MS), attempts: 0 };
    await user.save({ validateBeforeSave: false });
    const { emailService } = require("../services/emailService");
    await emailService.sendAdminLoginCode(user.email, code);
    const challenge = jwt.sign({ sub: String(user._id), purpose: "admin-2fa" }, JWT_SECRET, { expiresIn: "10m" });
    return res.json({ success: true, twoFactor: true, challenge, message: "We emailed you a 6-digit code." });
  } catch (err) {
    console.error("Admin login error:", err.message);
    return res.status(500).json({ success: false, message: "Sign-in failed. Please try again." });
  }
});

router.post("/login/verify", async (req, res) => {
  const { challenge, code } = req.body || {};
  if (typeof challenge !== "string" || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
    return res.status(400).json({ success: false, message: "Enter the 6-digit code from the email" });
  }
  try {
    let claims;
    try {
      claims = jwt.verify(challenge, JWT_SECRET);
    } catch {
      return res.status(401).json({ success: false, expired: true, message: "This sign-in has expired. Please sign in again." });
    }
    if (claims.purpose !== "admin-2fa") return res.status(401).json({ success: false, expired: true, message: "Please sign in again." });
    const user = await User.findById(claims.sub).select(SIGN_IN_FIELDS);
    const pending = user?.loginCode;
    if (!user || user.role !== "admin" || !user.isActive || !pending?.codeHash || pending.expiresAt < new Date() || pending.attempts >= MAX_CODE_TRIES) {
      return res.status(401).json({ success: false, expired: true, message: "This code is no longer valid. Please sign in again." });
    }
    const ok = crypto.timingSafeEqual(Buffer.from(sha256(code.trim())), Buffer.from(pending.codeHash));
    if (!ok) {
      user.loginCode.attempts = pending.attempts + 1;
      await user.save({ validateBeforeSave: false });
      const left = MAX_CODE_TRIES - user.loginCode.attempts;
      return res.status(401).json({ success: false, expired: left <= 0, message: left > 0 ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Please sign in again." });
    }
    return finishSignIn(user, res);
  } catch (err) {
    console.error("Admin code check error:", err.message);
    return res.status(500).json({ success: false, message: "Sign-in failed. Please try again." });
  }
});

// Get admin profile - NEW ROUTE
router.get("/profile", authAdmin, async (req, res) => {
  try {
    const adminId = req.user.id || req.user.userId;
    const admin = await User.findById(adminId).select('-password');
    
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: "Admin not found"
      });
    }

    res.json({
      success: true,
      admin: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        lastLogin: admin.lastLogin
      }
    });
  } catch (error) {
    console.error('Get admin profile error:', error);
    res.status(500).json({
      success: false,
      message: "Error fetching admin profile",
      error: error.message
    });
  }
});

module.exports = router;