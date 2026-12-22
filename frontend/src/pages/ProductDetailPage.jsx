import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Helmet } from "react-helmet-async";
import { ChevronRight } from 'lucide-react';
import API from '../api';
import ProductService from "../services/productService";
import { useCart } from "../contexts/CartContext";
import ProductGallery from '../components/ProductGallery';
import ProductReviews from '../components/ProductReviews';
import AddedToCartPanel from '../components/shop/AddedToCartPanel';
import BoughtTogether from '../components/shop/BoughtTogether';
import PurchasePanel from '../components/shop/PurchasePanel';
import WholesalePanel from '../components/shop/WholesalePanel';
import { categoryUrl, ProductRow } from '../components/home/HomeSections';
import { generateProductSEO, generateBreadcrumbs, generateCanonicalUrl, absoluteImageUrl } from '../utils/seoHelpers';
import { generateProductSchema, generateBreadcrumbSchema } from '../utils/schemaGenerator';
import { trackProductView, trackAddToCart } from '../utils/analytics';

const ProductDetailPage = () => {
  const { id: productId } = useParams(); // Get 'id' from route params and rename it to productId
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [added, setAdded] = useState(null); // what the "added to cart" panel shows
  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const [activeTab, setActiveTab] = useState('retail'); // 'retail' or 'wholesale'
  
  // Use cart and auth contexts
  const { addToCart } = useCart();
  const { data: suggestions } = useQuery({
    queryKey: ['product-suggestions', product?._id],
    queryFn: async () => (await API.get(`/recommendations/product/${product._id}`)).data,
    enabled: Boolean(product?._id),
    staleTime: 5 * 60 * 1000
  });
  const together = suggestions?.boughtTogether || [];

  // Helper function to safely extract category names
  const extractCategoryNames = (categoryData) => {
    if (!categoryData) return [];
    
    const categories = Array.isArray(categoryData) ? categoryData : [categoryData];
    return categories
      .filter(cat => cat) // Remove null/undefined
      .map(cat => {
        if (typeof cat === 'object' && cat !== null) {
          // If it's a populated object with name
          return cat.name || cat.toString();
        }
        // If it's a string (could be ObjectId or actual name)
        const str = cat.toString();
        // Check if it looks like an ObjectId (24 hex characters)
        if (str.length === 24 && /^[0-9a-fA-F]{24}$/.test(str)) {
          return null; // Don't display ObjectIds
        }
        return str;
      })
      .filter(name => name && name.trim()); // Remove empty strings and nulls
  };

  // Debug log to check if productId is received correctly
  useEffect(() => {
    console.log('🚀 ProductDetailPage loaded with productId:', productId);
  }, [productId]);

  useEffect(() => {
    const fetchProduct = async () => {
      setLoading(true);
      setError(null);
      
      try {
        console.log(`🔍 [SEO] Fetching product with identifier: ${productId}`);
        
        // Use the new unified endpoint that supports both slugs and IDs
        const response = await ProductService.getProductById(productId);
        console.log('📦 [SEO] Raw response received:', response);
        
        // Handle different response formats from backend
        let productData = null;
        
        if (response && response.success && response.product) {
          // New SEO-enhanced format: {success: true, product: {..., seo: {...}}}
          productData = response.product;
          console.log('✅ [SEO] Product with SEO data:', {
            slug: productData.slug,
            seo: productData.seo,
            title: productData.title
          });
        } else if (response && response._id) {
          // Direct product object format (fallback)
          productData = response;
        } else if (response && response.data && response.data._id) {
          // Nested data format (fallback)
          productData = response.data;
        }
        
        if (productData && productData._id) {
          setProduct(productData);
          
          console.log('🔍 [PRODUCT DEBUG] Product data:', {
            title: productData.title,
            description: productData.description,
            category: productData.category,
            mainCategory: productData.mainCategory,
            subCategory: productData.subCategory,
            wholesaleAvailable: productData.wholesaleAvailable,
            hasContact: !!productData.wholesaleContact,
            contactData: productData.wholesaleContact,
            hasPricing: productData.wholesalePricing?.length || 0,
            pricingData: productData.wholesalePricing
          });
          
          // SEO-optimized title using product's SEO data
          const seoTitle = productData.seo?.title || productData.metaTitle || productData.title;
          document.title = `${seoTitle} - International Tijarat`;
          
          console.log('🎯 [SEO] Page title set:', document.title);
          
          // Update URL if we have a slug and current URL is using ID
          if (productData.slug && productId !== productData.slug) {
            const currentPath = window.location.pathname;
            const newPath = `/product/${productData.slug}`;
            
            // Only update if we're currently on an ID-based URL
            if (currentPath.includes(productId) && /^[0-9a-fA-F]{24}$/.test(productId)) {
              console.log('🔗 [SEO] Updating URL from ID to slug:', { from: currentPath, to: newPath });
              navigate(newPath, { replace: true });
            }
          }
        } else {
          throw new Error(response?.message || 'Product not found or invalid format');
        }
        
      } catch (err) {
        console.error('❌ [SEO] Error fetching product:', err);
        
        // Enhanced error handling
        let errorMessage = 'Product not found';
        if (err.response?.status === 404) {
          errorMessage = 'This product could not be found. It may have been removed or the URL is incorrect.';
        } else if (err.response?.data?.message) {
          errorMessage = err.response.data.message;
        } else if (err.message) {
          errorMessage = err.message;
        }
        
        setError(errorMessage);
        setProduct(null);
        
        // SEO for error page
        document.title = 'Product Not Found - International Tijarat';
      } finally {
        setLoading(false);
      }
    };

    if (productId) {
      fetchProduct();
    }
  }, [productId, navigate]);

  // Start fresh when the customer opens another product from a suggestion
  useEffect(() => {
    if (product) {
      setActiveTab('retail');
      setAdded(null);
      
      // Track product view for analytics
      trackProductView(product);
    }
  }, [product?._id]); // Only reset when the actual product ID changes

  const handleAddToCart = async ({ quantity, size }) => {
    setIsAddingToCart(true);
    const result = await addToCart(product, quantity, size, { silent: true });
    setIsAddingToCart(false);
    if (!result?.success) return; // the cart has already shown why
    trackAddToCart(product, quantity);
    setAdded({ product, quantity, size });
  };

  // Guests can buy too: checkout asks for their email and address
  const handleBuyNow = ({ quantity, size }) => {
    // Same structure as a cart item, so checkout treats both alike
    localStorage.setItem('buyNowItem', JSON.stringify({ quantity, selectedSize: size, productData: product }));
    navigate('/checkout');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF7F3]" aria-busy="true">
        <Helmet>
          <title>Loading Product... - International Tijarat</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>
        <div className="mx-auto max-w-7xl px-4 pb-4 pt-11 lg:px-6">
          <span className="sr-only" role="status">Loading product</span>
          <div className="grid gap-6 rounded-2xl border border-[#E8DED8] bg-white p-4 lg:grid-cols-2 lg:gap-10 lg:p-8">
            <div className="mx-auto aspect-square w-full max-w-xl animate-pulse rounded-xl bg-[#F3ECE7]" />
            <div className="space-y-4">
              {['h-9 w-4/5', 'h-5 w-1/3', 'h-10 w-1/2', 'h-12 w-full', 'h-48 w-full'].map((size) => (
                <div key={size} className={`animate-pulse rounded-lg bg-[#F3ECE7] ${size}`} />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !product) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        {/* SEO for error page */}
        <Helmet>
          <title>Product Not Found - International Tijarat</title>
          <meta name="description" content="The product you're looking for could not be found. Browse our other products or return to the homepage." />
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>
        
        <div className="text-center max-w-md mx-auto px-4">
          <div className="mb-6">
            <svg className="w-16 h-16 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <h1 className="text-2xl font-bold text-gray-800 mb-2">Product Not Found</h1>
            <p className="text-gray-600 mb-4">
              The product you're looking for might have been moved, deleted, or doesn't exist.
            </p>
            <div className="text-sm text-gray-500 mb-6 p-3 bg-gray-100 rounded-lg">
              <strong>Error details:</strong> {error}
            </div>
          </div>
          <div className="space-y-3">
            <button
              onClick={() => navigate("/")}
              className="w-full bg-[#5B1830] text-white px-6 py-3 rounded-md hover:bg-[#350A1B] transition-colors"
            >
              Go Back Home
            </button>
            <button
              onClick={() => navigate("/products")}
              className="w-full bg-gray-500 text-white px-6 py-3 rounded-md hover:bg-gray-600 transition-colors"
            >
              Browse All Products
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        {/* SEO for no product state */}
        <Helmet>
          <title>Product Not Available - International Tijarat</title>
          <meta name="description" content="This product is currently not available. Please browse our other products." />
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>
        
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-800 mb-4">Product Not Found</h1>
          <button
            onClick={() => navigate("/")}
            className="bg-[#5B1830] text-white px-6 py-2 rounded-md hover:bg-[#350A1B] transition-colors"
          >
            Go Back Home
          </button>
        </div>
      </div>
    );
  }

  const categoryNames = [...new Set([product.mainCategory, product.subCategory, product.category].flatMap(extractCategoryNames))];
  const specs = (product.specifications || []).filter((s) => s?.name && s?.value);
  const paragraphs = (product.description || '').split(/\n{2,}/).map((t) => t.trim()).filter(Boolean);
  const tab = (active) => `flex-1 border-b-2 px-4 py-3 text-sm font-semibold ${active ? 'border-[#5B1830] text-[#5B1830]' : 'border-transparent text-[#6B6163] hover:text-[#241A1D]'}`;

  // Generate comprehensive SEO data
  const seoData = product ? generateProductSEO(product) : null;
  const breadcrumbs = product ? generateBreadcrumbs('product', product) : [];
  const canonicalUrl = product ? generateCanonicalUrl(`/product/${product.slug || product._id}`) : '';
  // the product's own photo when the link is shared
  const shareImage = absoluteImageUrl(product?.image || product?.images?.[0]);
  
  // Generate structured data
  const productSchema = product ? generateProductSchema(product) : null;
  const breadcrumbSchema = breadcrumbs.length ? generateBreadcrumbSchema(breadcrumbs) : null;

  return (
    <div className="min-h-screen bg-[#FAF7F3]">
      {/* Comprehensive SEO Head Tags */}
      <Helmet>
        {/* Primary Meta Tags */}
        <title>{seoData?.title || 'Product - International Tijarat'}</title>
        <meta name="title" content={seoData?.title || 'Product - International Tijarat'} />
        <meta name="description" content={seoData?.description || 'Quality products at International Tijarat'} />
        <meta name="keywords" content={seoData?.keywords || 'ecommerce, products, shopping'} />
        
        {/* Canonical URL */}
        {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
        
        {/* Open Graph / Facebook */}
        <meta property="og:type" content="product" />
        <meta property="og:url" content={canonicalUrl || window.location.href} />
        <meta property="og:title" content={seoData?.title || 'Product - International Tijarat'} />
        <meta property="og:description" content={seoData?.description || 'Quality products at International Tijarat'} />
        <meta property="og:image" content={shareImage} />
        <meta property="og:site_name" content="International Tijarat" />
        
        {/* Product-specific Open Graph tags */}
        {product?.price && <meta property="product:price:amount" content={product.price} />}
        {product?.price && <meta property="product:price:currency" content="PKR" />}
        {product?.stock !== undefined && <meta property="product:availability" content={product.stock > 0 ? "in stock" : "out of stock"} />}
        
        {/* Twitter */}
        <meta property="twitter:card" content="summary_large_image" />
        <meta property="twitter:url" content={canonicalUrl || window.location.href} />
        <meta property="twitter:title" content={seoData?.title || 'Product - International Tijarat'} />
        <meta property="twitter:description" content={seoData?.description || 'Quality products at International Tijarat'} />
        <meta property="twitter:image" content={shareImage} />
        
        {/* Additional SEO Meta Tags */}
        <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
        <meta name="googlebot" content="index, follow" />
        
        {/* Structured Data */}
        {productSchema && (
          <script type="application/ld+json">
            {JSON.stringify(productSchema)}
          </script>
        )}
        {breadcrumbSchema && (
          <script type="application/ld+json">
            {JSON.stringify(breadcrumbSchema)}
          </script>
        )}
        
        {/* Preload critical images */}
        {seoData?.image && <link rel="preload" as="image" href={seoData.image} />}
      </Helmet>
      
      <div className="mx-auto max-w-7xl px-4 pb-4 pt-3 lg:px-6">
        <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-sm text-[#6B6163]">
          <Link to="/" className="hover:text-[#5B1830] hover:underline">Home</Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {categoryNames[0] && (
            <>
              <Link to={categoryUrl(categoryNames[0])} className="hover:text-[#5B1830] hover:underline">{categoryNames[0]}</Link>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </>
          )}
          <span aria-current="page" className="truncate text-[#241A1D]">{product.title}</span>
        </nav>

        <div className="grid gap-6 rounded-2xl border border-[#E8DED8] bg-white p-4 lg:grid-cols-2 lg:gap-10 lg:p-8">
          <div className="min-w-0 lg:sticky lg:top-28 lg:self-start">
            <ProductGallery key={product._id} product={product} />
          </div>
          <div className="min-w-0">
            {product.wholesaleAvailable && (
              <div className="mb-5 flex border-b border-[#E8DED8]">
                <button type="button" aria-pressed={activeTab === 'retail'} onClick={() => setActiveTab('retail')} className={tab(activeTab === 'retail')}>Retail</button>
                <button type="button" aria-pressed={activeTab === 'wholesale'} onClick={() => setActiveTab('wholesale')} className={tab(activeTab === 'wholesale')}>Wholesale / bulk</button>
              </div>
            )}
            {product.wholesaleAvailable && activeTab === 'wholesale'
              ? <WholesalePanel product={product} />
              : <PurchasePanel key={product._id} product={product} adding={isAddingToCart} onAddToCart={handleAddToCart} onBuyNow={handleBuyNow} />}
          </div>
        </div>

        {(paragraphs.length > 0 || specs.length > 0 || categoryNames.length > 0) && (
          <section className="mt-4 grid gap-8 rounded-2xl border border-[#E8DED8] bg-white p-5 lg:grid-cols-2 lg:gap-10 lg:p-8">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold text-[#241A1D]">About this product</h2>
              <div className="mt-3 max-w-prose space-y-3 leading-relaxed text-[#4B4143]">
                {paragraphs.map((text, i) => <p key={i} className="whitespace-pre-line break-words">{text}</p>)}
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                {categoryNames.map((name) => (
                  <Link key={name} to={categoryUrl(name)} className="rounded-full border border-[#D8C9C0] px-3.5 py-1.5 text-sm font-medium text-[#5B1830] hover:border-[#5B1830]">{name}</Link>
                ))}
              </div>
            </div>
            {specs.length > 0 && (
              <div className="min-w-0">
                <h2 className="font-display text-2xl font-bold text-[#241A1D]">Specifications</h2>
                <dl className="mt-3 overflow-hidden rounded-xl border border-[#E8DED8] text-sm">
                  {specs.map((spec, i) => (
                    <div key={i} className="grid grid-cols-[minmax(110px,2fr)_3fr] gap-4 px-4 py-3 odd:bg-[#FAF7F3]">
                      <dt className="font-medium text-[#6B6163]">{spec.name}</dt>
                      <dd className="break-words text-[#241A1D]">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </section>
        )}

        <div className="mt-4 space-y-4">
          {together.length >= 3
            ? <ProductRow title="Frequently bought together" subtitle="From orders by other customers" products={together} />
            : <BoughtTogether products={together} />}
          <ProductRow title="You may also like" products={suggestions?.similar} linkTo={categoryNames[0] && categoryUrl(categoryNames[0])} />
        </div>
      </div>

      <ProductReviews productId={product._id} />

      {added && <AddedToCartPanel added={added} onClose={() => setAdded(null)} />}

    </div>
  );
};

export default ProductDetailPage;
