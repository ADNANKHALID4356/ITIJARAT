import React from 'react';
import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { SEO_CONFIG } from '../utils/seoHelpers';

// Personal and transactional pages stay out of search results
const PRIVATE_PAGES = /^\/(cart|checkout|order|orders|order-confirmation|track-order|account|profile|login|signup|register|forgot-password|change-password|simple-order-history|wishlist|admin|vendor)(\/|$)/;
const ROBOTS_DEFAULT = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

const absolute = (path) => (/^https?:/.test(path) ? path : `${SEO_CONFIG.SITE_URL}${path}`);

/**
 * Site-wide default head tags. Every page gets exactly one canonical address
 * (its own path, without filters or tracking parameters) and one description.
 * A page that sets its own <Helmet> tags replaces these, because the deepest
 * Helmet wins for the same name, property or rel="canonical".
 */
const DefaultSeo = () => {
  const { pathname } = useLocation();
  const url = absolute(pathname === '/' ? '/' : pathname.replace(/\/+$/, ''));
  const { TITLE, DESCRIPTION, IMAGE, TWITTER_CARD } = SEO_CONFIG.DEFAULT_META;
  const image = absolute(IMAGE);

  return (
    <Helmet defaultTitle={TITLE}>
      <meta name="description" content={DESCRIPTION} />
      <meta name="robots" content={PRIVATE_PAGES.test(pathname) ? 'noindex, follow' : ROBOTS_DEFAULT} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={SEO_CONFIG.SITE_NAME} />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={TITLE} />
      <meta property="og:description" content={DESCRIPTION} />
      <meta property="og:image" content={image} />
      <meta name="twitter:card" content={TWITTER_CARD} />
      <meta name="twitter:title" content={TITLE} />
      <meta name="twitter:description" content={DESCRIPTION} />
      <meta name="twitter:image" content={image} />
    </Helmet>
  );
};

export default DefaultSeo;
