const express = require('express');
const router = express.Router();
const authAdmin = require('../middleware/authAdmin');
const { uploadSiteBranding, handleUploadError } = require('../middleware/uploadMiddleware');
const {
  getPublicSettings,
  updateCheckoutSettings,
  uploadSiteLogo,
  resetSiteLogo
} = require('../controllers/siteSettingsController');

// Public endpoint
router.get('/public', getPublicSettings);

// Admin endpoints
router.post('/logo', authAdmin, (req, res, next) => {
  uploadSiteBranding(req, res, (err) => {
    if (err) {
      return handleUploadError(err, req, res, next);
    }
    uploadSiteLogo(req, res);
  });
});

router.delete('/logo/:type', authAdmin, resetSiteLogo);
router.put('/checkout', authAdmin, updateCheckoutSettings);

module.exports = router;

