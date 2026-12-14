# Stock Wishlist

A lightweight web app to track stocks you want to buy, calculate how much money you need in your chosen currency, pull live stock & FX prices, and move full or partial purchases to **Wishlist Completed**.

## Run Locally

Start the zero-dependency Node.js server (requires Node 18+):

```bash
node server.js
```

Then open [http://127.0.0.1:3456](http://127.0.0.1:3456) in your browser.

### Included Features
- **Live stock prices & ticker search** (`/api/quote`, `/api/quotes`, `/api/search`) with 60s auto-refresh and manual refresh.
- **Currency selection & live FX conversion** (`USD`, `EUR`, `GBP`, `INR`, `JPY`, `CAD`, `AUD`, `CHF`) via `/api/fx`.
- **Live capital calculator**: updates **Money Needed for Wishlist** as you change share quantities.
- **Full & partial buys**: open any stock and mark all shares as bought (**Bought all**) or buy part of your target (**Partial buy**) and track purchased shares in **Wishlist Completed**.
- **Target prices & notes**: set a "buy below" price per stock to get a target-hit badge, plus a free-text note.
- **Phone-friendly**: bottom tab bar, bottom-sheet editing, and a light/dark theme.
- **Local persistence & JSON export**: saves automatically in `localStorage`.

## Run Tests

```bash
node --test app.test.js server.test.js
```

## Publishing Free to Apple App Store & Google Play Store

Because the frontend (`index.html`, `styles.css`, `app.js`, `calculations.js`) is pure HTML/CSS/JS with zero build lock-in, you can package it for iOS and Android using **Capacitor** (or rebuild in **React Native / Expo**):

1. **Move static web files into a `www/` (or `dist/`) folder** and point the frontend API base URL to a hosted lightweight quote proxy (e.g. a free-tier Cloudflare Worker or Vercel serverless function running the `/api/quote`, `/api/quotes`, `/api/search`, `/api/fx` logic from `server.js` — mobile apps should not call unofficial finance endpoints directly without CORS/proxy handling).
2. **Initialize Capacitor**:
   ```bash
   npm init -y
   npm install @capacitor/core @capacitor/cli
   npx cap init "Stock Wishlist" "com.yourname.stockwishlist" --web-dir=www
   npm install @capacitor/ios @capacitor/android
   npx cap add ios
   npx cap add android
   npx cap sync
   ```
3. **Build & submit**:
   - **iOS (App Store):** Open `npx cap open ios` in Xcode, configure signing, and archive to App Store Connect.
   - **Android (Google Play):** Open `npx cap open android` in Android Studio, generate a signed `.aab` bundle, and upload to Google Play Console.
   - **Note on Store Fees:** You can list the app **free for all users** on both stores; Apple charges a $99/year Developer Program fee and Google charges a one-time $25 Play Console registration fee.
