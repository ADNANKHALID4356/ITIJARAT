import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    // Jump (not animate) to the top on navigation: a smooth scroll would
    // render the new page mid-way down and then visibly slide it upwards.
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  return null; // This component doesn't render anything
};

export default ScrollToTop;