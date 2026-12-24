import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import NotFound from './pages/NotFound.jsx';

// Each page file is its own download, fetched when first opened.
const from = (load, name) => lazy(() => load().then((m) => ({ default: m[name] })));
const catalogue = () => import('./pages/Catalogue.jsx'), shopping = () => import('./pages/Shopping.jsx'), account = () => import('./pages/Account.jsx');
const shops = () => import('./pages/Shops.jsx'), seller = () => import('./pages/Seller.jsx'), info = () => import('./pages/Info.jsx');
const page = (load, name) => { const P = from(load, name); return <P />; };

export default function App() { return ROUTES; }
const ROUTES = (
  <Routes>
    <Route element={<Layout />}>
      <Route index element={<Home />} />
      <Route path="parts" element={page(catalogue, 'Parts')} />
      <Route path="products" element={page(catalogue, 'Products')} />
      <Route path="product/:slug" element={page(() => import('./pages/Product.jsx'), 'default')} />
      <Route path="vehicle" element={page(catalogue, 'VehiclePage')} />
      <Route path="brands" element={page(catalogue, 'Brands')} />
      <Route path="brands/:type/:make" element={page(catalogue, 'Models')} />
      <Route path="brands/:type/:make/:model" element={page(catalogue, 'ModelPage')} />
      <Route path="part/:id" element={page(catalogue, 'PartTypePage')} />
      <Route path="categories" element={page(catalogue, 'Categories')} />
      <Route path="categories/:id" element={page(catalogue, 'Category')} />
      <Route path="search" element={page(catalogue, 'SearchPage')} />

      <Route path="shops" element={page(shops, 'Shops')} />
      <Route path="shops/:slug" element={page(shops, 'ShopProfile')} />
      <Route path="mechanics" element={page(shops, 'Mechanics')} />
      <Route path="service-centres" element={page(shops, 'Centres')} />
      <Route path="maps" element={page(shops, 'Maps')} />

      <Route path="wishlist" element={page(shopping, 'Wishlist')} />
      <Route path="compare" element={page(shopping, 'Compare')} />
      <Route path="cart" element={page(shopping, 'Cart')} />
      <Route path="checkout" element={page(shopping, 'Checkout')} />
      <Route path="order-confirmed/:id" element={page(shopping, 'Confirmed')} />

      <Route path="login" element={page(account, 'Login')} />
      <Route path="register" element={page(account, 'Login')} />
      <Route path="notifications" element={page(account, 'Notifications')} />
      <Route path="account" element={page(account, 'AccountLayout')}>
        <Route index element={page(account, 'Profile')} />
        <Route path="vehicles" element={page(account, 'Vehicles')} />
        <Route path="addresses" element={page(account, 'Addresses')} />
        <Route path="orders" element={page(account, 'Orders')} />
        <Route path="orders/:id" element={page(account, 'OrderDetails')} />
        <Route path="shops" element={page(account, 'SavedShops')} />
      </Route>

      <Route path="sell" element={page(seller, 'Sell')} />
      <Route path="seller" element={page(seller, 'SellerLayout')}>
        <Route index element={page(seller, 'SellerHome')} />
        <Route path="shops" element={page(seller, 'MyShops')} />
        <Route path="shops/new" element={page(() => import('./pages/ShopForm.jsx'), 'default')} />
        <Route path="shops/:id/edit" element={page(() => import('./pages/ShopForm.jsx'), 'default')} />
        <Route path="products" element={page(seller, 'SellerProducts')} />
        <Route path="products/quick" element={page(seller, 'QuickAdd')} />
        <Route path="products/new" element={page(seller, 'SellerProductForm')} />
        <Route path="products/:id" element={page(seller, 'SellerProductForm')} />
        <Route path="inventory" element={page(seller, 'Inventory')} />
        <Route path="orders" element={page(seller, 'SellerOrders')} />
        <Route path="reviews" element={page(seller, 'SellerReviews')} />
        <Route path="analytics" element={page(seller, 'Analytics')} />
        <Route path="settings" element={page(seller, 'SellerSettings')} />
      </Route>
      <Route path="admin/:tab?/:id?" element={page(() => import('./pages/Admin.jsx'), 'default')} />

      <Route path="about" element={page(info, 'About')} />
      <Route path="contact" element={page(info, 'Contact')} />
      <Route path="faq" element={page(info, 'Faq')} />
      <Route path="help" element={page(info, 'Help')} />
      <Route path="privacy" element={page(info, 'Privacy')} />
      <Route path="terms" element={page(info, 'Terms')} />
      <Route path="shipping" element={page(info, 'Shipping')} />
      <Route path="returns" element={page(info, 'Returns')} />
      <Route path="guides" element={page(info, 'Guides')} />
      <Route path="guides/:id" element={page(info, 'Guide')} />
      <Route path="*" element={<NotFound />} />
    </Route>
  </Routes>
);
