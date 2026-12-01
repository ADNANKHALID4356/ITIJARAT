import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getApiUrl, getImageUrl } from '../config';

const STORAGE_KEY = 'it_site_branding';
const DEFAULT_HEADER_LOGO = '/IT Images/ITLOGO2.png';
const DEFAULT_FOOTER_LOGO = '/IT Images/ITLOGO2.png';
const DEFAULT_FAVICON = '/IT logo.jpeg';

const SiteSettingsContext = createContext(null);

const readCachedBranding = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        headerLogo: parsed.headerLogo || '',
        footerLogo: parsed.footerLogo || '',
        favicon: parsed.favicon || ''
      };
    }
  } catch (_) {}
  return { headerLogo: '', footerLogo: '', favicon: '' };
};

const applyFavicon = (faviconPath) => {
  if (typeof document === 'undefined') return;
  const href = faviconPath ? getImageUrl('site-branding', faviconPath) : DEFAULT_FAVICON;
  let link = document.querySelector("link[rel~='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = href;
};

export const SiteSettingsProvider = ({ children }) => {
  const [branding, setBranding] = useState(readCachedBranding);

  const updateBrandingState = useCallback((nextData) => {
    const normalized = {
      headerLogo: nextData?.headerLogo || '',
      footerLogo: nextData?.footerLogo || '',
      favicon: nextData?.favicon || ''
    };
    setBranding(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch (_) {}
    applyFavicon(normalized.favicon);
  }, []);

  const refreshSiteSettings = useCallback(async () => {
    try {
      const res = await fetch(getApiUrl('settings/public'), { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success && json?.data) {
        updateBrandingState(json.data);
      }
    } catch (_) {
      // Keep cached/default branding silently on network failure
    }
  }, [updateBrandingState]);

  useEffect(() => {
    applyFavicon(branding.favicon);
    refreshSiteSettings();
  }, [refreshSiteSettings]);

  const headerLogoSrc = branding.headerLogo
    ? getImageUrl('site-branding', branding.headerLogo)
    : DEFAULT_HEADER_LOGO;

  const footerLogoSrc = branding.footerLogo
    ? getImageUrl('site-branding', branding.footerLogo)
    : DEFAULT_FOOTER_LOGO;

  const faviconSrc = branding.favicon
    ? getImageUrl('site-branding', branding.favicon)
    : DEFAULT_FAVICON;

  return (
    <SiteSettingsContext.Provider
      value={{
        branding,
        headerLogoSrc,
        footerLogoSrc,
        faviconSrc,
        hasCustomHeaderLogo: Boolean(branding.headerLogo),
        hasCustomFooterLogo: Boolean(branding.footerLogo),
        hasCustomFavicon: Boolean(branding.favicon),
        refreshSiteSettings,
        updateBrandingState
      }}
    >
      {children}
    </SiteSettingsContext.Provider>
  );
};

export const useSiteSettings = () => {
  const ctx = useContext(SiteSettingsContext);
  if (!ctx) {
    return {
      branding: { headerLogo: '', footerLogo: '', favicon: '' },
      headerLogoSrc: DEFAULT_HEADER_LOGO,
      footerLogoSrc: DEFAULT_FOOTER_LOGO,
      faviconSrc: DEFAULT_FAVICON,
      hasCustomHeaderLogo: false,
      hasCustomFooterLogo: false,
      hasCustomFavicon: false,
      refreshSiteSettings: () => {},
      updateBrandingState: () => {}
    };
  }
  return ctx;
};

