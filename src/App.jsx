import { createRoutesFromElements, matchRoutes, Navigate, Route, Routes, useParams } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import NotFound from './pages/NotFound.jsx';
import { later } from './services/later.js';
import { LIVE } from './services/live.js';

// Each page file is its own download, fetched when first opened.
const catalogue = () => import('./pages/Catalogue.jsx'), shopping = () => import('./pages/Shopping.jsx'), shops = () => import('./pages/Shops.jsx'), info = () => import('./pages/Info.jsx');
// With a marketplace server (VITE_API_URL) these areas come from src/live, without one from the demo pages.
const account = LIVE ? () => import('./live/Account.jsx') : () => import('./pages/Account.jsx'), seller = LIVE ? () => import('./live/Seller.jsx') : () => import('./pages/Seller.jsx');
const checkout = () => import('./pages/Checkout.jsx'), orders = () => import('./pages/Orders.jsx'), wants = () => import('./pages/Wants.jsx'), delivery = LIVE ? () => import('./live/Delivery.jsx') : null, admin = LIVE ? () => import('./live/Admin.jsx') : () => import('./pages/Admin.jsx');
const page = (load, name) => { const P = later(load, name); return <P />; };

// Addresses that were used before 25 December 2026.
const OldConfirmed = () => <Navigate to={`/order/success/${useParams().id}`} replace />;

export default function App() { return ROUTES; }
// The code of the page that is opened first, so it is drawn straight away.
export const firstPage = () => Promise.all((matchRoutes(createRoutesFromElements(ROUTES.props.children), location, import.meta.env.BASE_URL) || []).map((m) => m.route.element?.type.fetch?.()));
const ROUTES = (
  <Routes>
    <Route element={<Layout />}>
      <Route index element={page(() => import('./pages/Home.jsx'), 'default')} />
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
      <Route path="checkout" element={page(checkout, 'Checkout')} />
      <Route path="checkout/vehicle" element={page(checkout, 'Vehicle')} />
      <Route path="checkout/address" element={page(checkout, 'Address')} />
      <Route path="checkout/summary" element={page(checkout, 'Summary')} />
      <Route path="checkout/payment" element={page(checkout, 'Payment')} />
      <Route path="order/success/:orderId" element={page(checkout, 'Success')} />
      <Route path="order-confirmed/:id" element={<OldConfirmed />} />
      <Route path="payment/failed" element={page(checkout, 'PaymentFailed')} />
      <Route path="payment/pending" element={page(checkout, 'PaymentPending')} />
      <Route path="track-order/:orderId" element={page(orders, 'Track')} />
      <Route path="orders/:id/cancel" element={page(orders, 'Cancel')} />
      <Route path="orders/:id/return" element={page(orders, 'Return')} />
      <Route path="orders/:id/refund" element={page(orders, 'Refund')} />

      <Route path="login" element={page(account, 'Login')} />
      <Route path="register" element={page(account, 'Login')} />
      <Route path="notifications" element={page(account, 'Notifications')} />
      <Route path="account" element={page(account, 'AccountLayout')}>
        <Route index element={page(account, 'Profile')} />
        <Route path="addresses" element={page(account, 'Addresses')} />
        <Route path="orders" element={page(orders, 'Orders')} />
        <Route path="orders/:id" element={page(orders, 'OrderDetails')} />
        <Route path="shops" element={page(account, 'SavedShops')} />
        {!LIVE && <Route path="requests" element={page(wants, 'MyRequests')} />}
        {LIVE && ['Returns', 'Payments', 'Bookings', 'Enquiries', 'Support'].map((n) => <Route key={n} path={n.toLowerCase()} element={page(account, n)} />)}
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
        {!LIVE && <Route path="payments" element={page(seller, 'SellerPayments')} />}
        {!LIVE && <Route path="settings" element={page(seller, 'SellerSettings')} />}
        {!LIVE && <Route path="requests" element={page(seller, 'SellerRequests')} />}
        {!LIVE && <Route path="feeds" element={page(seller, 'SellerFeeds')} />}
        {LIVE && Object.entries({ returns: 'SellerReturns', bookings: 'SellerBookings', enquiries: 'SellerEnquiries', earnings: 'SellerEarnings', staff: 'Staff', papers: 'Papers' }).map(([path, n]) => <Route key={path} path={path} element={page(seller, n)} />)}
      </Route>
      <Route path="admin/:tab?/:id?" element={page(admin, 'default')} />
      {LIVE ? <Route path="delivery" element={page(delivery, 'DeliveryLayout')}>
        <Route index element={<Navigate to="/delivery/dashboard" replace />} />
        <Route path="dashboard" element={page(delivery, 'DeliveryHome')} />
        <Route path="orders" element={page(delivery, 'DeliveryOrders')} />
        <Route path="order/:id" element={page(delivery, 'DeliveryOrder')} />
        <Route path="navigation" element={page(delivery, 'DeliveryNavigation')} />
        <Route path="earnings" element={page(delivery, 'DeliveryEarnings')} />
      </Route> : <Route path="delivery/*" element={page(info, 'DeliveryOff')} />}

      <Route path="about" element={page(info, 'About')} />
      <Route path="support" element={page(() => import('./pages/Support.jsx'), 'default')} />
      {!LIVE && <Route path="request-part" element={page(wants, 'AskPart')} />}
      <Route path="contact" element={<Navigate to="/support" replace />} />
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
