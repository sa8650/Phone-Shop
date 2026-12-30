import { useEffect, type ReactNode } from "react";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router";
import { Footer, Header, StoreLayout } from "./components/Chrome";
import { SessionProvider, useSession } from "./lib/session";
import { ToastProvider } from "./lib/toast";
import { ThemeProvider } from "./lib/theme";
import { WishlistProvider } from "./lib/wishlist";
import { HomePage } from "./pages/Home";
import { ShopPage } from "./pages/Shop";
import { ProductPage } from "./pages/Product";
import { CartPage } from "./pages/Cart";
import { CheckoutPage } from "./pages/Checkout";
import { OrderPage, TrackOrderPage } from "./pages/Order";
import { AccountPage } from "./pages/Account";
import { AuthPage } from "./pages/Auth";
import { FaqPage, InfoPage } from "./pages/Info";
import { WishlistPage } from "./pages/Wishlist";
import { ComparePage } from "./pages/Compare";
import { SetupPage } from "./pages/Setup";
import { ConsoleApp } from "./console/ConsoleApp";
import { CATEGORY_PATHS } from "./lib/nav";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export function NotFound() {
  const { site } = useSession();
  return (
    <div className="wrap py-24 text-center">
      <p className="mono text-[var(--brand)]">404</p>
      <h1 className="display mt-2 text-4xl">That page is not here</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">The link may be old, or the product may have sold out and been removed. Everything else is still open.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link to="/shop" className="btn btn-primary">Browse the shop</Link>
        <Link to="/" className="btn btn-ghost">Go home</Link>
      </div>
      <p className="mono mt-8 text-[var(--muted)]">{site.name}</p>
    </div>
  );
}

/** Pages that live outside the router outlet still want the same header and footer. */
function PlainShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main id="main" className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <ThemeProvider>
        <ToastProvider>
          <WishlistProvider>
            <ScrollToTop />
            <Routes>
              <Route element={<StoreLayout />}>
                <Route index element={<HomePage />} />
                <Route path="shop" element={<ShopPage />} />
                <Route path="search" element={<ShopPage search />} />
                <Route path="cart" element={<CartPage />} />
                <Route path="checkout" element={<CheckoutPage />} />
                <Route path="orders/:number" element={<OrderPage />} />
                <Route path="track-order" element={<TrackOrderPage />} />
                <Route path="account" element={<AccountPage />} />
                <Route path="account/:tab" element={<AccountPage />} />
                <Route path="wishlist" element={<WishlistPage />} />
                <Route path="compare" element={<ComparePage />} />
                <Route path="login" element={<AuthPage mode="login" />} />
                <Route path="register" element={<AuthPage mode="register" />} />
                <Route path="verify-email" element={<AuthPage mode="verify" />} />
                <Route path="forgot-password" element={<AuthPage mode="forgot" />} />
                <Route path="reset-password" element={<AuthPage mode="reset" />} />
                <Route path="setup" element={<SetupPage />} />
                <Route path="faq" element={<FaqPage />} />
                {Object.values(CATEGORY_PATHS).map((path) => (
                  <Route key={path} path={path.slice(1)} element={<ShopPage />} />
                ))}
                <Route path="products/:slug" element={<ProductPage />} />
                <Route path=":page" element={<InfoPage />} />
                <Route path="*" element={<NotFound />} />
              </Route>
              <Route path="console/*" element={<ConsoleApp />} />
            </Routes>
          </WishlistProvider>
        </ToastProvider>
        </ThemeProvider>
      </SessionProvider>
    </BrowserRouter>
  );
}

export { PlainShell };
