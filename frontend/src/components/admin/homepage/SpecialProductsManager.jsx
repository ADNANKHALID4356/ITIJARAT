import React, { useState, useRef, useEffect } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Card from '@mui/material/Card';
import CardMedia from '@mui/material/CardMedia';
import CardContent from '@mui/material/CardContent';
import CardActions from '@mui/material/CardActions';
import CircularProgress from '@mui/material/CircularProgress';
import Pagination from '@mui/material/Pagination';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import { ArrowUp, ArrowDown } from 'lucide-react';

import CategorySelector from './CategorySelector';
import ProductSelectionModal from './ProductSelectionModal';
import { toast } from 'react-toastify';
import axios from 'axios';
import { config, getApiUrl, getImageUrl } from '../../../config';

const getProductImage = (product) => {
    if (!product) return null;
    if (Array.isArray(product.images) && product.images.length > 0) {
        return product.image || product.images[0];
    }
    if (product.image) {
        return product.image;
    }
    return null;
};

/** A message that says what actually failed, so a problem can be traced. */
const describeError = (error, what) => {
    if (!error.response) {
        return `Could not reach the server while loading ${what}. Check the connection and try again.`;
    }
    const { status, data } = error.response;
    if (status === 401 || status === 403) return 'Your admin session has expired. Please sign in again.';
    const detail = (data && typeof data === 'object' && data.message) || 'unexpected response';
    return `Could not load ${what} (error ${status}: ${detail}).`;
};

const SpecialProductsManager = ({ type }) => {
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [selectedProducts, setSelectedProducts] = useState([]);
    const [categoryProducts, setCategoryProducts] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const PAGE_SIZE = 20;

    const { endpoint, title, help } = {
        featured: { endpoint: 'special/featured', title: 'Featured Products', help: 'Shown on the homepage in this order.' },
        premium: { endpoint: 'special/premium', title: 'Premium Products', help: 'Shown on the homepage in this order.' },
        'best-sellers': {
            endpoint: 'special/best-sellers',
            title: 'Best Sellers',
            help: 'Products with the most confirmed sales in the last 90 days are added automatically and come first. The products you pick here (up to 12) are always shown as well.'
        }
    }[type];

    // Cache for optimizing requests
    const cache = useRef({
        selectedProducts: { data: null, timestamp: 0 },
        categoryProducts: { data: null, timestamp: 0, category: null, page: null }
    });

    // Load initial data
    useEffect(() => {
        loadSelectedProducts();
    }, []);

    // Load category products when category or page changes
    useEffect(() => {
        if (selectedCategory) {
            loadCategoryProducts();
        }
    }, [selectedCategory, page]);

    const loadSelectedProducts = async () => {
        const now = Date.now();
        if (cache.current.selectedProducts.data && 
            now - cache.current.selectedProducts.timestamp < 30000) {
            setSelectedProducts(cache.current.selectedProducts.data);
            return;
        }

        try {
            setLoading(true);
            const token = (localStorage.getItem('adminToken') || localStorage.getItem('token'));
            const response = await axios.get(getApiUrl(endpoint), {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (!Array.isArray(response.data)) {
                throw Object.assign(new Error('Unexpected response'), { response: { status: response.status, data: { message: 'the server did not return a product list' } } });
            }
            const data = response.data;
            
            cache.current.selectedProducts = {
                timestamp: now,
                data: data
            };
            
            setSelectedProducts(data);
        } catch (error) {
            const message = describeError(error, 'the selected products');
            setError(message);
            toast.error(message);
        } finally {
            setLoading(false);
        }
    };

    const loadCategoryProducts = async () => {
        if (!selectedCategory) return;
        
        setLoading(true);
        setError(null);
        
        try {
            const response = await axios.get(getApiUrl('products'), {
                params: {
                    category: selectedCategory.name,
                    isActive: true,
                    page,
                    limit: PAGE_SIZE,
                    populate: ['category']
                }
            });
            
            const availableProducts = (response.data.products || []).filter(product => 
                !selectedProducts.some(sp => sp._id === product._id)
            );

            setCategoryProducts(availableProducts);
            setTotalPages(Math.ceil(response.data.totalProducts / PAGE_SIZE));
        } catch (error) {
            const message = describeError(error, 'this category\'s products');
            setError(message);
            toast.error(message);
        } finally {
            setLoading(false);
        }
    };

    const persistProducts = async (updatedProducts, successMessage) => {
        setSelectedProducts(updatedProducts);

        try {
            const token = (localStorage.getItem('adminToken') || localStorage.getItem('token'));
            const payload = {
                productIds: updatedProducts.map(p => p._id)
            };

            if (type === 'featured') {
                payload.layoutConfig = updatedProducts.map((p, idx) => ({ productId: p._id, slotSize: 'small', order: idx }));
            }

            await axios.put(
                getApiUrl(endpoint),
                payload,
                { headers: { 'Authorization': `Bearer ${token}` } }
            );

            cache.current.selectedProducts = {
                data: updatedProducts,
                timestamp: Date.now()
            };

            if (successMessage) {
                toast.success(successMessage);
            }
        } catch (error) {
            console.error('Error updating special products:', error);
            toast.error(error.response?.data?.message || 'Error saving changes');
            loadSelectedProducts();
        }
    };

    const handleCategoryChange = async (category) => {
        if (!category) {
            setSelectedCategory(null);
            setCategoryProducts([]);
            return;
        }
        setPage(1);
        setSelectedCategory(category);
    };

    const handleAddProduct = async (product) => {
        const updatedProducts = [...selectedProducts, product];
        setCategoryProducts(prev => prev.filter(p => p._id !== product._id));
        await persistProducts(updatedProducts, `Product added to ${title}`);
    };

    const handleRemoveProduct = async (productId) => {
        const removedProduct = selectedProducts.find(p => p._id === productId);
        const updatedProducts = selectedProducts.filter(p => p._id !== productId);
        
        if (selectedCategory && removedProduct) {
            setCategoryProducts(prev => [...prev, removedProduct]);
        }
        await persistProducts(updatedProducts, 'Product removed successfully');
    };

    const handleMoveProduct = async (index, direction) => {
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= selectedProducts.length) return;

        const newProducts = [...selectedProducts];
        const [moved] = newProducts.splice(index, 1);
        newProducts.splice(targetIndex, 0, moved);

        await persistProducts(newProducts, 'Order updated');
    };

    if (loading && selectedProducts.length === 0) {
        return (
            <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}>
                <CircularProgress />
            </Box>
        );
    }

    if (error) {
        return (
            <Box sx={{ p: 3 }} role="alert">
                <Typography sx={{ color: 'error.main', mb: 2 }}>{error}</Typography>
                <Button
                    variant="outlined"
                    onClick={() => {
                        setError(null);
                        cache.current.selectedProducts = { data: null, timestamp: 0 };
                        loadSelectedProducts();
                    }}
                >
                    Try again
                </Button>
            </Box>
        );
    }

    return (
        <Box sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                <div>
                    <Typography variant="h5" fontWeight="bold">
                        Manage {title}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">{help}</Typography>
                </div>

            </Box>

            {/* Selected Products List */}
            <Box sx={{ mb: 4 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Typography variant="h6">
                        Selected Products ({selectedProducts.length})
                    </Typography>
                </Box>

                {selectedProducts.length === 0 ? (
                    <Paper sx={{ p: 4, textAlign: 'center', bgcolor: 'grey.50', border: '1px dashed', borderColor: 'grey.300' }}>
                        <Typography color="text.secondary">
                            No products selected for {title}. Select a category below to add products.
                        </Typography>
                    </Paper>
                ) : (
                    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                        {selectedProducts.map((product, index) => (
                            <Box key={product._id}>
                                <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                                    {/* Card Header with position & tactile order buttons */}
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 1, bgcolor: 'grey.50', borderBottom: '1px solid', borderColor: 'grey.100' }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                            <Chip 
                                                label={`#${index + 1}`} 
                                                size="small" 
                                                sx={{ fontWeight: 'bold', height: 22 }} 
                                            />
                                        </Box>
                                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                                            <IconButton 
                                                size="small" 
                                                onClick={() => handleMoveProduct(index, -1)}
                                                disabled={index === 0}
                                                title="Move earlier"
                                            >
                                                <ArrowUp size={16} />
                                            </IconButton>
                                            <IconButton 
                                                size="small" 
                                                onClick={() => handleMoveProduct(index, 1)}
                                                disabled={index === selectedProducts.length - 1}
                                                title="Move later"
                                            >
                                                <ArrowDown size={16} />
                                            </IconButton>
                                        </Box>
                                    </Box>

                                    <CardMedia
                                        component="img"
                                        sx={{
                                            height: 160,
                                            objectFit: 'contain',
                                            bgcolor: 'common.white'
                                        }}
                                        image={getImageUrl('products', getProductImage(product)) || '/placeholder-image.png'}
                                        alt={product.title || product.name || 'Product'}
                                        onError={(e) => {
                                            e.target.style.display = 'none';
                                        }}
                                    />

                                    <CardContent sx={{ flexGrow: 1, p: 1.5 }}>
                                        <Typography variant="body2" fontWeight="bold" noWrap title={product.title || product.name}>
                                            {product.title || product.name || 'Untitled Product'}
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary" display="block">
                                            PKR {product.price || '0.00'}
                                        </Typography>

                                    </CardContent>

                                    <CardActions sx={{ p: 1, pt: 0 }}>
                                        <Button 
                                            fullWidth 
                                            variant="outlined" 
                                            color="error" 
                                            size="small"
                                            onClick={() => handleRemoveProduct(product._id)}
                                        >
                                            Remove
                                        </Button>
                                    </CardActions>
                                </Card>
                            </Box>
                        ))}
                    </Box>
                )}
            </Box>

            {/* Category Product Selection Section */}
            <Box sx={{ mb: 4 }}>
                <Typography variant="h6" gutterBottom>
                    Add Products from Category
                </Typography>
                
                <Box sx={{ mb: 3 }}>
                    <CategorySelector 
                        onCategoryChange={handleCategoryChange} 
                        returnFullObject={true}
                    />
                </Box>

                {selectedCategory && (
                    <Box sx={{ position: 'relative' }}>
                        <Typography variant="subtitle1" gutterBottom>
                            Available in {selectedCategory.name}
                        </Typography>
                        
                        {loading && (
                            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                                <CircularProgress />
                            </Box>
                        )}

                        {!loading && categoryProducts.length === 0 ? (
                            <Typography color="text.secondary">
                                No available products found in this category.
                            </Typography>
                        ) : (
                            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                                {categoryProducts.map((product) => (
                                    <Box key={product._id}>
                                        <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                                            <CardMedia
                                                component="img"
                                                sx={{
                                                    height: 140,
                                                    objectFit: 'contain',
                                                    background: '#f5f5f5'
                                                }}
                                                image={getImageUrl('products', getProductImage(product)) || '/placeholder-image.png'}
                                                alt={product.title || product.name || 'Product'}
                                                loading="lazy"
                                            />
                                            <CardContent sx={{ flexGrow: 1, p: 1.5 }}>
                                                <Typography variant="body2" fontWeight="bold" noWrap>
                                                    {product.title || product.name || 'Untitled Product'}
                                                </Typography>
                                                <Typography variant="caption" color="text.secondary">
                                                    PKR {product.price || '0.00'}
                                                </Typography>
                                            </CardContent>
                                            <Box sx={{ p: 1 }}>
                                                <Button 
                                                    fullWidth 
                                                    variant="contained"
                                                    size="small"
                                                    onClick={() => handleAddProduct(product)}
                                                >
                                                    Add to {title}
                                                </Button>
                                            </Box>
                                        </Card>
                                    </Box>
                                ))}
                            </Box>
                        )}

                        {totalPages > 1 && (
                            <Box sx={{ mt: 3, display: 'flex', justifyContent: 'center' }}>
                                <Pagination
                                    count={totalPages}
                                    page={page}
                                    onChange={(e, value) => setPage(value)}
                                    color="primary"
                                    disabled={loading}
                                />
                            </Box>
                        )}
                    </Box>
                )}
            </Box>
        </Box>
    );
};

export default SpecialProductsManager;
