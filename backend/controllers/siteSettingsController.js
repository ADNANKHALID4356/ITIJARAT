const path = require('path');
const fs = require('fs');
const SiteSettings = require('../models/SiteSettings');
const cacheService = require('../services/cacheService');
const { purgeCloudflareUrls } = require('../services/cloudflarePurge');

const VALID_LOGO_TYPES = ['headerLogo', 'footerLogo', 'favicon'];
const SETTINGS_CACHE_KEY = 'site_branding_public';

const invalidateSettingsCache = async () => {
  try {
    await cacheService.del(SETTINGS_CACHE_KEY);
    await cacheService.del('cache:/api/settings/public');
    purgeCloudflareUrls(['/api/settings/public']);
  } catch (err) {
    console.warn('⚠️ [SITE SETTINGS] Cache invalidation warning:', err.message);
  }
};

const removeFileIfExists = (relativeUrl) => {
  if (!relativeUrl || !relativeUrl.startsWith('/uploads/')) return;
  try {
    const cleanRel = relativeUrl.replace(/^\/uploads\//, '');
    const filePath = path.join(__dirname, '../uploads', cleanRel);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.warn('⚠️ [SITE SETTINGS] Could not delete old logo file:', err.message);
  }
};

// @desc    Get public site branding settings
// @route   GET /api/settings/public
// @access  Public
const getPublicSettings = async (req, res) => {
  try {
    const cached = await cacheService.get(SETTINGS_CACHE_KEY);
    if (cached) {
      return res.json({ success: true, data: cached });
    }

    const settings = await SiteSettings.findOne({ key: 'site_branding' }).lean();
    const data = {
      headerLogo: settings?.headerLogo || '',
      footerLogo: settings?.footerLogo || '',
      favicon: settings?.favicon || '',
      updatedAt: settings?.updatedAt || null
    };

    await cacheService.set(SETTINGS_CACHE_KEY, data, 300);
    return res.json({ success: true, data });
  } catch (error) {
    console.error('❌ [SITE SETTINGS] Error fetching public settings:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load site settings'
    });
  }
};

// @desc    Upload or replace a site branding logo
// @route   POST /api/admin/settings/logo
// @access  Private (Admin)
const uploadSiteLogo = async (req, res) => {
  try {
    const type = req.body?.type || req.query?.type;
    if (!VALID_LOGO_TYPES.includes(type)) {
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(400).json({
        success: false,
        message: 'Invalid logo type. Must be headerLogo, footerLogo, or favicon.'
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No logo file provided'
      });
    }

    let settings = await SiteSettings.findOne({ key: 'site_branding' });
    if (!settings) {
      settings = new SiteSettings({ key: 'site_branding' });
    }

    // Delete previous file for this slot if one existed
    if (settings[type]) {
      removeFileIfExists(settings[type]);
    }

    const relativePath = `/uploads/site-branding/${req.file.filename}`;
    settings[type] = relativePath;
    if (req.admin?._id || req.admin?.id) {
      settings.updatedBy = req.admin._id || req.admin.id;
    }

    await settings.save();
    await invalidateSettingsCache();

    return res.json({
      success: true,
      message: `${type} updated successfully`,
      data: {
        headerLogo: settings.headerLogo,
        footerLogo: settings.footerLogo,
        favicon: settings.favicon,
        updatedAt: settings.updatedAt
      }
    });
  } catch (error) {
    console.error('❌ [SITE SETTINGS] Error uploading site logo:', error);
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    return res.status(500).json({
      success: false,
      message: 'Failed to upload site logo',
      error: error.message
    });
  }
};

// @desc    Reset a site branding logo back to default
// @route   DELETE /api/admin/settings/logo/:type
// @access  Private (Admin)
const resetSiteLogo = async (req, res) => {
  try {
    const { type } = req.params;
    if (!VALID_LOGO_TYPES.includes(type)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid logo type. Must be headerLogo, footerLogo, or favicon.'
      });
    }

    const settings = await SiteSettings.findOne({ key: 'site_branding' });
    if (settings) {
      if (settings[type]) {
        removeFileIfExists(settings[type]);
      }
      settings[type] = '';
      if (req.admin?._id || req.admin?.id) {
        settings.updatedBy = req.admin._id || req.admin.id;
      }
      await settings.save();
    }

    await invalidateSettingsCache();

    return res.json({
      success: true,
      message: `${type} reset to default`,
      data: {
        headerLogo: settings?.headerLogo || '',
        footerLogo: settings?.footerLogo || '',
        favicon: settings?.favicon || '',
        updatedAt: settings?.updatedAt || null
      }
    });
  } catch (error) {
    console.error('❌ [SITE SETTINGS] Error resetting site logo:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to reset site logo',
      error: error.message
    });
  }
};

module.exports = {
  getPublicSettings,
  uploadSiteLogo,
  resetSiteLogo
};

