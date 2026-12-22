// Shopping cart for everyone.
// Signed-in shoppers: the cart lives on the server (CartService).
// Guests: the cart is kept on this device (localStorage) in the same item shape,
// and moves into the account cart when they sign in.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import API from '../api.js';
import CartService from '../services/CartService';
import { useAuth } from './AuthContext';
import { useNotification } from './NotificationContext';

const GUEST_KEY = 'guestCart';
const BUY_NOW_KEY = 'buyNowItem';
const MAX_GUEST_ITEMS = 50;

const idOf = (item) => String(item.productData?._id || item._id);

const readGuestCart = () => {
  try {
    const items = JSON.parse(localStorage.getItem(GUEST_KEY) || '[]');
    return Array.isArray(items) ? items.filter((i) => i?.productData?._id && i.quantity > 0) : [];
  } catch {
    return [];
  }
};

const writeGuestCart = (items) => {
  try {
    if (items.length) localStorage.setItem(GUEST_KEY, JSON.stringify(items));
    else localStorage.removeItem(GUEST_KEY);
  } catch { /* storage full or blocked: the cart still works for this visit */ }
};

/** The fields the cart, checkout and order summary read, in the server's item shape. */
const toGuestItem = (product, quantity, selectedSize) => ({
  product: product._id,
  quantity,
  selectedSize: selectedSize || null,
  price: product.price,
  productData: {
    _id: product._id,
    title: product.title || product.name,
    slug: product.slug,
    price: product.price,
    originalPrice: product.originalPrice,
    image: product.image || product.images?.[0] || null,
    stock: product.stock,
    shipping: product.shipping || 0,
    hasSizes: product.hasSizes,
    vendor: product.vendor?._id || product.vendor || null,
  },
});

/** A plain message from a failed server call. */
const messageOf = (result, fallback) => result?.error || result?.message || fallback;

const CartContext = createContext();

export const CartProvider = ({ children }) => {
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { showSuccess, showError, showWarning } = useNotification();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // True once we know what is in the cart, so pages can tell "empty" from "not loaded yet"
  const [ready, setReady] = useState(false);
  const mergedFor = useRef(null);

  const signedIn = Boolean(isAuthenticated && user);

  const setGuestItems = useCallback((next) => {
    writeGuestCart(next);
    setItems(next);
  }, []);

  const loadServerCart = useCallback(async () => {
    const result = await CartService.getCart();
    if (result.success) {
      setItems(result.cart?.items || []);
      setError(null);
    } else {
      setError(messageOf(result, 'Could not load your cart'));
    }
  }, []);

  /** Brings guest prices, stock and shipping up to date; drops products that are gone. */
  const refreshGuestItems = useCallback(async (list) => {
    const fresh = await Promise.all(list.map(async (item) => {
      try {
        const { data } = await API.get(`/products/${idOf(item)}`);
        const p = data.product || data;
        if (!p?._id) return item;
        return { ...item, price: p.price, productData: { ...item.productData, price: p.price, originalPrice: p.originalPrice, stock: p.stock, shipping: p.shipping || 0, image: item.productData.image || p.image } };
      } catch (err) {
        return err.response?.status === 404 ? null : item; // offline: keep what we have
      }
    }));
    return fresh.filter(Boolean);
  }, []);

  // Load the right cart whenever the shopper signs in or out
  useEffect(() => {
    if (authLoading) return;
    let live = true;

    (async () => {
      setReady(false);
      setLoading(true);
      try {
        if (!signedIn) {
          mergedFor.current = null;
          const guest = readGuestCart();
          setItems(guest);
          setReady(true);
          if (guest.length) {
            const fresh = await refreshGuestItems(guest);
            if (live) setGuestItems(fresh);
          }
          return;
        }

        // Signed in: move anything added as a guest into the account cart, once
        const userId = user._id || user.id || user.email;
        const guest = readGuestCart();
        if (guest.length && mergedFor.current !== userId) {
          mergedFor.current = userId;
          const results = await Promise.all(guest.map((i) => CartService.addToCart(idOf(i), i.quantity, i.selectedSize).catch(() => ({ success: false }))));
          writeGuestCart([]);
          const failed = results.filter((r) => !r.success).length;
          if (failed) showWarning(`${failed} item${failed > 1 ? 's' : ''} from before you signed in could not be added (no longer in stock).`);
        }
        await loadServerCart();
      } finally {
        if (live) { setLoading(false); setReady(true); }
      }
    })();

    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the account changes, not on every user field update
  }, [signedIn, authLoading, user?._id, user?.id]);

  // Keep a guest cart in step across open tabs
  useEffect(() => {
    if (signedIn) return undefined;
    const onStorage = (e) => { if (e.key === GUEST_KEY) setItems(readGuestCart()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [signedIn]);

  const addToCart = useCallback(async (product, quantity = 1, selectedSize = null, { silent = false } = {}) => {
    const name = product.title || product.name || 'Item';
    const added = () => {
      // An abandoned "Buy now" must not replace the cart at checkout
      localStorage.removeItem(BUY_NOW_KEY);
      if (!silent) showSuccess(`${name}${selectedSize ? ` (size ${selectedSize})` : ''}${quantity > 1 ? ` ×${quantity}` : ''} added to cart`, { title: 'Added to cart' });
      return { success: true };
    };

    if (!signedIn) {
      const list = readGuestCart();
      const existing = list.find((i) => idOf(i) === String(product._id));
      const nextQty = (existing?.quantity || 0) + quantity;
      if (typeof product.stock === 'number' && nextQty > product.stock) {
        const msg = product.stock > 0 ? `Only ${product.stock} available` : 'This item is out of stock';
        showError(msg);
        return { success: false, error: msg };
      }
      if (!existing && list.length >= MAX_GUEST_ITEMS) {
        showError('Your cart is full. Remove an item to add another.');
        return { success: false, error: 'Cart full' };
      }
      const next = existing
        ? list.map((i) => (i === existing ? { ...i, quantity: nextQty, selectedSize: selectedSize || i.selectedSize } : i))
        : [...list, toGuestItem(product, quantity, selectedSize)];
      setGuestItems(next);
      return added();
    }

    setLoading(true);
    try {
      const result = await CartService.addToCart(product._id, quantity, selectedSize);
      if (!result.success) {
        const msg = messageOf(result, 'Could not add the item to your cart');
        showError(msg);
        return { success: false, error: msg };
      }
      setItems(result.cart?.items || []);
      return added();
    } catch (err) {
      const msg = err.response?.data?.message || 'Could not add the item to your cart';
      showError(msg);
      return { success: false, error: msg };
    } finally {
      setLoading(false);
    }
  }, [signedIn, setGuestItems, showError, showSuccess]);

  const removeFromCart = useCallback(async (productId) => {
    if (!signedIn) return setGuestItems(readGuestCart().filter((i) => idOf(i) !== String(productId)));
    setLoading(true);
    try {
      const result = await CartService.removeFromCart(productId);
      if (result.success) setItems(result.cart?.items || []);
      else showError(messageOf(result, 'Could not remove the item'));
    } catch {
      showError('Could not remove the item');
    } finally {
      setLoading(false);
    }
  }, [signedIn, setGuestItems, showError]);

  const updateQuantity = useCallback(async (productId, quantity) => {
    if (!signedIn) {
      const next = readGuestCart()
        .map((i) => (idOf(i) === String(productId) ? { ...i, quantity } : i))
        .filter((i) => i.quantity > 0);
      return setGuestItems(next);
    }
    setLoading(true);
    try {
      const result = await CartService.updateCartItem(productId, quantity);
      if (result.success) setItems(result.cart?.items || []);
      else showError(messageOf(result, 'Could not change the quantity'));
    } catch (err) {
      showError(err.response?.data?.message || 'Could not change the quantity');
    } finally {
      setLoading(false);
    }
  }, [signedIn, setGuestItems, showError]);

  const clearCart = useCallback(async () => {
    if (!signedIn) return setGuestItems([]);
    setLoading(true);
    try {
      const result = await CartService.clearCart();
      if (result.success) setItems([]);
      else showError(messageOf(result, 'Could not clear the cart'));
    } catch {
      showError('Could not clear the cart');
    } finally {
      setLoading(false);
    }
  }, [signedIn, setGuestItems, showError]);

  const value = useMemo(() => {
    const priceOf = (i) => i.price || i.productData?.price || 0;
    const getCartItem = (productId) => items.find((i) => idOf(i) === String(productId));
    return {
      cartItems: items,
      cartStats: {
        items,
        totalItems: items.reduce((sum, i) => sum + i.quantity, 0),
        totalPrice: items.reduce((sum, i) => sum + priceOf(i) * i.quantity, 0),
        itemCount: items.length,
        isEmpty: items.length === 0,
      },
      loading,
      error,
      ready,
      isGuestCart: !signedIn,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      isInCart: (productId) => Boolean(getCartItem(productId)),
      getCartItem,
    };
  }, [items, loading, error, ready, signedIn, addToCart, removeFromCart, updateQuantity, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs with its provider
export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within a CartProvider');
  return context;
};

export default CartContext;
