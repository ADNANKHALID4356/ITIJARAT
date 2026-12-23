import React, { useState } from 'react';
import { Upload, RotateCcw, Image as ImageIcon, CheckCircle, AlertCircle } from 'lucide-react';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';
import { getImageUrl } from '../../config';
import CheckoutSettingsCard from '../../components/admin/CheckoutSettingsCard';

const LOGO_SLOTS = [
  {
    type: 'headerLogo',
    title: 'Light Header Logo',
    description: 'Displayed in the main navigation bar on a white background.',
    recommendation: 'Recommended: Transparent PNG or SVG, dark/burgundy colors (min height 80px).',
    defaultSrc: '/IT Images/ITLOGO2.png',
    previewBgClass: 'bg-white border-gray-200',
    imgClass: 'h-14 w-auto object-contain',
    invertDefault: false
  },
  {
    type: 'footerLogo',
    title: 'Dark Footer Logo',
    description: 'Displayed in the website footer on a deep burgundy (#270713) background.',
    recommendation: 'Recommended: Transparent PNG or SVG, light/white/cream colors (min width 240px).',
    defaultSrc: '/IT Images/ITLOGO2.png',
    previewBgClass: 'bg-[#270713] border-[#4A1526]',
    imgClass: 'h-14 w-auto object-contain',
    invertDefault: true
  },
  {
    type: 'favicon',
    title: 'Browser Favicon',
    description: 'Displayed in browser tabs, bookmarks, and loading screen.',
    recommendation: 'Recommended: Square PNG, ICO, or SVG (64x64px or 128x128px).',
    defaultSrc: '/brand/icon-192.png',
    previewBgClass: 'bg-gray-100 border-gray-200',
    imgClass: 'h-12 w-12 object-contain rounded-lg',
    invertDefault: false
  }
];

const SiteSettingsPage = () => {
  const { adminAPI } = useAdminAuth();
  const { branding, updateBrandingState } = useSiteSettings();

  const [selectedFiles, setSelectedFiles] = useState({});
  const [localPreviews, setLocalPreviews] = useState({});
  const [busySlot, setBusySlot] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const handleFileSelect = (slotType, event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: 'error', message: 'Logo file size must be 5MB or less.' });
      return;
    }

    setFeedback({ type: '', message: '' });
    setSelectedFiles((prev) => ({ ...prev, [slotType]: file }));

    const reader = new FileReader();
    reader.onload = (e) => {
      setLocalPreviews((prev) => ({ ...prev, [slotType]: e.target.result }));
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async (slotType) => {
    const file = selectedFiles[slotType];
    if (!file) return;

    setBusySlot(slotType);
    setFeedback({ type: '', message: '' });

    try {
      const formData = new FormData();
      formData.append('type', slotType);
      formData.append('logo', file);

      const response = await adminAPI.uploadSiteLogo(slotType, formData);
      if (response.data?.success) {
        updateBrandingState(response.data.data);
        setSelectedFiles((prev) => ({ ...prev, [slotType]: null }));
        setLocalPreviews((prev) => ({ ...prev, [slotType]: '' }));
        setFeedback({ type: 'success', message: `${slotType} updated successfully!` });
      } else {
        setFeedback({ type: 'error', message: response.data?.message || 'Upload failed.' });
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error.response?.data?.message || error.message || 'Error uploading logo.'
      });
    } finally {
      setBusySlot(null);
    }
  };

  const handleReset = async (slotType) => {
    if (!window.confirm('Reset this logo back to the default asset?')) return;

    setBusySlot(slotType);
    setFeedback({ type: '', message: '' });

    try {
      const response = await adminAPI.resetSiteLogo(slotType);
      if (response.data?.success) {
        updateBrandingState(response.data.data);
        setSelectedFiles((prev) => ({ ...prev, [slotType]: null }));
        setLocalPreviews((prev) => ({ ...prev, [slotType]: '' }));
        setFeedback({ type: 'success', message: `${slotType} reset to default.` });
      } else {
        setFeedback({ type: 'error', message: response.data?.message || 'Reset failed.' });
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error.response?.data?.message || error.message || 'Error resetting logo.'
      });
    } finally {
      setBusySlot(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg">
            <ImageIcon className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">Site Branding &amp; Logo Settings</h1>
            <p className="text-sm text-gray-500">
              Upload, replace, or reset the website header logo, footer logo, and browser favicon.
            </p>
          </div>
        </div>
      </div>

      {feedback.message && (
        <div
          className={`flex items-center space-x-2 p-4 rounded-lg border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-green-50 text-green-800 border-green-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle className="w-5 h-5 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {LOGO_SLOTS.map((slot) => {
          const customPath = branding[slot.type];
          const pendingPreview = localPreviews[slot.type];
          const hasCustom = Boolean(customPath);
          const displaySrc = pendingPreview
            ? pendingPreview
            : hasCustom
              ? getImageUrl('site-branding', customPath)
              : slot.defaultSrc;
          const shouldInvert = slot.invertDefault && !hasCustom && !pendingPreview;
          const isBusy = busySlot === slot.type;

          return (
            <div
              key={slot.type}
              className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col justify-between p-6 space-y-5"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-gray-900">{slot.title}</h2>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                      hasCustom
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {hasCustom ? 'Custom' : 'Default'}
                  </span>
                </div>

                <p className="text-sm text-gray-600">{slot.description}</p>

                {/* Live Background Preview */}
                <div
                  className={`h-32 rounded-lg border flex items-center justify-center p-4 overflow-hidden ${slot.previewBgClass}`}
                >
                  <img
                    src={displaySrc}
                    alt={slot.title}
                    className={`${slot.imgClass} ${shouldInvert ? 'brightness-0 invert' : ''}`}
                    onError={(e) => {
                      e.target.src = slot.defaultSrc;
                    }}
                  />
                </div>

                <p className="text-xs text-gray-500">{slot.recommendation}</p>
              </div>

              <div className="space-y-3 pt-2 border-t border-gray-100">
                <label className="block">
                  <span className="sr-only">Choose {slot.title}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/x-icon"
                    onChange={(e) => handleFileSelect(slot.type, e)}
                    disabled={isBusy}
                    className="block w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200 cursor-pointer"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleUpload(slot.type)}
                    disabled={!selectedFiles[slot.type] || isBusy}
                    className="flex-1 inline-flex items-center justify-center px-3 py-2 text-xs font-semibold rounded-lg text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    <Upload className="w-4 h-4 mr-1.5" />
                    {isBusy ? 'Saving...' : hasCustom ? 'Replace Logo' : 'Upload Logo'}
                  </button>

                  {hasCustom && (
                    <button
                      type="button"
                      onClick={() => handleReset(slot.type)}
                      disabled={isBusy}
                      title="Reset to default logo"
                      className="inline-flex items-center justify-center px-3 py-2 text-xs font-semibold rounded-lg text-gray-700 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4 mr-1" />
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <CheckoutSettingsCard />
    </div>
  );
};

export default SiteSettingsPage;

