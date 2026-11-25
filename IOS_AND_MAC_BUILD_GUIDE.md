# 🍎 FOBS TV - iOS & macOS সম্পূর্ণ অ্যাপ ডেভেলপমেন্ট ও বিল্ড গাইডলাইন

এই ডকুমেন্টে **FOBS TV**-কে **iPhone, iPad (iOS)** এবং **MacBook / iMac (macOS)**-এর জন্য সম্পূর্ণ প্রোডাকশন-রেডি অ্যাপ হিসেবে বিল্ড, টেস্ট এবং ডিস্ট্রিবিউট করার A-to-Z বিস্তারিত নির্দেশিকা দেওয়া হয়েছে।

---

## 📑 সূচিপত্র (Table of Contents)
1. [প্রযুক্তিগত কাঠামো (Architecture Overview)](#1-প্রযুক্তিগত-কাঠামো-architecture-overview)
2. [প্রয়োজনীয় টুলস ও পূর্বশর্ত (Prerequisites)](#2-প্রয়োজনীয়-টুলস-ও-পূর্বশর্ত-prerequisites)
3. [পর্ব ১: iOS অ্যাপ তৈরি (iPhone & iPad via Capacitor)](#3-পর্ব-১-ios-অ্যাপ-তৈরি-iphone--ipad-via-capacitor)
   - [পদক্ষেপ ১: Capacitor iOS প্যাকেজ ইনস্টলেশন](#পদক্ষেপ-১-capacitor-ios-প্যাকেজ-ইনস্টলেশন)
   - [পদক্ষেপ ২: capacitor.config.json কনফিগারেশন](#পদক্ষেপ-২-capacitorconfigjson-কনফিগারেশন)
   - [পদক্ষেপ ৩: iOS প্রজেক্ট তৈরি ও সিঙ্ক](#পদক্ষেপ-৩-ios-প্রজেক্ট-তৈরি-ও-সিঙ্ক)
   - [পদক্ষেপ ৪: Info.plist ও নিরাপত্তা পারমিশন](#পদক্ষেপ-৪-infoplist-ও-নিরাপত্তা-পারমিশন)
   - [পদক্ষেপ ৫: iOS-এর জন্য ভিডিও প্লেয়ার ও অডিও টিউনিং](#পদক্ষেপ-৫-ios-এর-জন্য-ভিডিও-প্লেয়ার-ও-অডিও-টিউনিং)
   - [পদক্ষেপ ৬: আইফোন নচ ও ডাইনামিক আইল্যান্ড CSS Safe Area](#পদক্ষেপ-৬-আইফোন-নচ-ও-ডাইনামিক-আইল্যান্ড-css-safe-area)
   - [পদক্ষেপ ৭: ফ্রি অ্যাপল আইডি দিয়ে আইফোনে লাইভ টেস্ট (USB Sideloading)](#পদক্ষেপ-৭-ফ্রি-অ্যাপল-আইডি-দিয়ে-আইফোনে-লাইভ-টেস্ট-usb-sideloading)
4. [পর্ব ২: macOS অ্যাপ তৈরি (Mac Desktop .dmg / .app)](#4-পর্ব-২-macos-অ্যাপ-তৈরি-mac-desktop-dmg--app)
   - [পদ্ধতি ১: Electron দিয়ে macOS .dmg তৈরি (সবচেয়ে সহজ ও সেরা)](#পদ্ধতি-১-electron-দিয়ে-macos-dmg-তৈরি-সবচেয়ে-সহজ-ও-সেরা)
   - [পদ্ধতি ২: Mac Catalyst / Designed for iPad (নেটিভ অ্যাপল সিলিকন)](#পদ্ধতি-২-mac-catalyst--designed-for-ipad-নেটিভ-অ্যাপল-সিলিকন)
5. [পর্ব ৩: ব্যাকএন্ড ও সার্ভার সাইড প্রস্তুতি (server.js)](#5-পর্ব-৩-ব্যাকএন্ড-ও-সার্ভার-সাইড-প্রস্তুতি-serverjs)
6. [পর্ব ৪: অ্যাপল স্টোর গাইডলাইন ও অনুমোদন কৌশল](#6-পর্ব-৪-অ্যাপল-স্টোর-গাইডলাইন-ও-অনুমোদন-কৌশল)
7. [পর্ব ৫: অল-ইন-ওয়ান কমান্ড চিটশিট (Command Cheat-Sheet)](#7-পর্ব-৫-অল-ইন-ওয়ান-কমান্ড-চিটশিট-command-cheat-sheet)

---

## 1. প্রযুক্তিগত কাঠামো (Architecture Overview)

FOBS TV বর্তমানে ওয়েব টেকনোলজি (HTML5, CSS3, Vanilla JS) এবং Express.js ব্যাকএন্ডের ওপর ভিত্তি করে তৈরি।

| প্ল্যাটফর্ম | প্রস্তাবিত প্রযুক্তি | ফাইল আউটপুট | কার্যপদ্ধতি |
|---|---|---|---|
| **iPhone & iPad (iOS)** | **Capacitor iOS** (`@capacitor/ios` + WKWebView) | `.ipa` / Xcode Project | সম্পূর্ণ নেটিভ iOS র‍্যাপার, ফ্লুইড ভিডিও পারফরম্যান্স ও নচ সাপোর্ট |
| **MacBook / iMac (macOS)** | **Electron macOS** (`electron-packager` / `builder`) | `.dmg` / `.app` / `.zip` | উইন্ডোজ পিসি অ্যাপের মতো সিঙ্গেল উইন্ডো সিনেমাটিক এক্সপেরিয়েন্স |
| **Apple Silicon (M1/M2/M3/M4)** | **Designed for iPad on Mac** | Mac Native | কোনো অতিরিক্ত কোড ছাড়াই সরাসরি iOS বিল্ড ম্যাক কম্পিউটারে চলবে |

---

## 2. প্রয়োজনীয় টুলস ও পূর্বশর্ত (Prerequisites)

### হার্ডওয়্যার ও সফটওয়্যার:
1. **একটি Mac কম্পিউটার:** (MacBook Air/Pro, Mac Mini, Mac Studio) - macOS Sonoma বা Ventura।
   > *নোট: আপনার কাছে ম্যাক না থাকলে **MacinCloud.com** ক্লাউড ম্যাক রেন্ট নিতে পারেন অথবা Windows পিসিতে VMware/VirtualBox-এ macOS ইনস্টল করতে পারেন, অথবা GitHub Actions CI/CD দিয়ে ক্লাউডে বিল্ড করতে পারেন।*
2. **Xcode 15+:** Mac App Store থেকে সম্পূর্ণ বিনামূল্যে ইনস্টল করুন।
3. **Xcode Command Line Tools:** টার্মিনালে রান করুন:
   ```bash
   xcode-select --install
   ```
4. **Node.js 18+ ও CocoaPods:**
   ```bash
   sudo gem install cocoapods
   # অথবা Homebrew থাকলে:
   brew install cocoapods
   ```
5. **Apple ID:** সাধারণ ফ্রি পারসোনাল অ্যাপল আইডি দিয়ে নিজের আইফোনে টেস্ট করা যায়। তবে বিশ্বব্যাপী App Store বা TestFlight-এ ছাড়তে **Apple Developer Account ($99/year)** প্রয়োজন।

---

## 3. পর্ব ১: iOS অ্যাপ তৈরি (iPhone & iPad via Capacitor)

### পদক্ষেপ ১: Capacitor iOS প্যাকেজ ইনস্টলেশন
আপনার প্রজেক্টের রুট ডিরেক্টরিতে (`c:\Users\tanvi\Downloads\app`) টার্মিনাল খুলে প্যাকেজ ইনস্টল করুন:

```bash
npm install @capacitor/ios@^8.5.3
```

---

### পদক্ষেপ ২: `capacitor.config.json` কনফিগারেশন
প্রজেক্টের মূল `capacitor.config.json` ফাইলটিতে iOS-এর জন্য স্কিম এবং সার্ভার সেটিংস আপডেট করুন:

```json
{
  "appId": "com.fobsmedia.tv",
  "appName": "FOBS TV",
  "webDir": "public",
  "bundledWebRuntime": false,
  "server": {
    "androidScheme": "http",
    "iosScheme": "capacitor",
    "cleartext": true,
    "allowNavigation": [
      "fobstv.duckdns.org",
      "*.duckdns.org",
      "*.hakunaymatata.com",
      "*.aoneroom.com",
      "*.tmdb.org",
      "*.themoviedb.org"
    ]
  },
  "ios": {
    "contentInset": "always",
    "allowsLinkPreview": false,
    "scrollEnabled": true,
    "limitsNavigationsToAppBoundDomains": false
  }
}
```

---

### পদক্ষেপ ৩: iOS প্রজেক্ট তৈরি ও সিঙ্ক
টার্মিনালে নিচের কমান্ডগুলো দিয়ে নেটিভ iOS প্রজেক্ট ফোল্ডার জেনারেট করুন:

```bash
# ১. ওয়েব অ্যাসেট সিঙ্ক
npm run cap:sync

# ২. iOS প্ল্যাটফর্ম যুক্ত করা
npx cap add ios

# ৩. সর্বশেষ কোড iOS-এ সিঙ্ক করা
npx cap sync ios

# ৪. সরাসরি Xcode-এ প্রজেক্ট ওপেন করা (Mac-এ রান করতে হবে)
npx cap open ios
```
এটি রান করার পর Mac কম্পিউটারে Xcode স্বয়ংক্রিয়ভাবে খুলে যাবে এবং `ios/App/App.xcworkspace` লোড হবে।

---

### পদক্ষেপ ৪: `Info.plist` ও নিরাপত্তা পারমিশন
ভিডিও স্ট্রিমিং ও ব্যাকগ্রাউন্ড অডিওর জন্য iOS-এ কিছু পারমিশন প্রয়োজন। 
Xcode-এ `App -> App -> Info.plist` ফাইলে রাইট ক্লিক করে **Open As -> Source Code** দিয়ে নিচের অংশগুলো যুক্ত করুন:

```xml
<!-- ১. HTTP ও CDN ভিডিও স্ট্রিমিংয়ের জন্য App Transport Security (ATS) -->
<key>NSAppTransportSecurity</key>
<dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
</dict>

<!-- ২. ব্যাকগ্রাউন্ড অডিও ও পিকচার-ইন-পিকচার (PiP) পারমিশন -->
<key>UIBackgroundModes</key>
<array>
    <string>audio</string>
</array>

<!-- ৩. স্ক্রিন ওরিয়েন্টেশন (ভিডিও দেখার সময় ফুলস্ক্রিন ল্যান্ডস্কেপ) -->
<key>UISupportedInterfaceOrientations</key>
<array>
    <string>UIInterfaceOrientationPortrait</string>
    <string>UIInterfaceOrientationLandscapeLeft</string>
    <string>UIInterfaceOrientationLandscapeRight</string>
</array>

<!-- ৪. ভিউয়ার স্ট্যাটাস বার স্টাইল -->
<key>UIViewControllerBasedStatusBarAppearance</key>
<false/>
<key>UIStatusBarStyle</key>
<string>UIStatusBarStyleLightContent</string>
```

---

### পদক্ষেপ ৫: iOS-এর জন্য ভিডিও প্লেয়ার ও অডিও টিউনিং

#### ক) `<video>` ট্যাগে `playsinline` এনফোর্সমেন্ট:
আইফোনে ডিফল্টভাবে ভিডিও প্লে করলে তা অ্যাপের বাইরে নেটিভ ফুলস্ক্রিন প্লেয়ারে নিয়ে যায়। অ্যাপের ভেতরে কাস্টম প্লেয়ার ও সাবটাইটেল ফ্রেমওয়ার্ক অক্ষুণ্ণ রাখতে [public/app.js](file:///c:/Users/tanvi/Downloads/app/public/app.js) এবং [public/index.html](file:///c:/Users/tanvi/Downloads/app/public/index.html)-এ নিশ্চিত করুন:

```html
<video id="mainVideoPlayer" 
       playsinline 
       webkit-playsinline 
       x5-playsinline 
       controlsList="nodownload" 
       preload="auto">
</video>
```

#### খ) iOS HLS (.m3u8) নেটিভ সাপোর্ট:
Android ও PC ব্রাউজারে HLS চালাতে `hls.js` লাগে। কিন্তু **iOS Safari ও WKWebView স্বয়ংক্রিয়ভাবে নেটিভ HLS সাপোর্ট করে**। আপনার `app.js`-এ এই চমৎকার কন্ডিশনটি নিশ্চিত আছে কি না দেখে নিন:

```javascript
if (videoElement.canPlayType('application/vnd.apple.mpegurl')) {
  // iOS Safari / WKWebView নেটিভভাবে m3u8 স্ট্রিম চালায়
  videoElement.src = streamUrl;
} else if (Hls.isSupported()) {
  // Android ও PC-তে hls.js দিয়ে চলে
  const hls = new Hls();
  hls.loadSource(streamUrl);
  hls.attachMedia(videoElement);
}
```

---

### পদক্ষেপ ৬: আইফোন নচ ও ডাইনামিক আইল্যান্ড CSS Safe Area
iPhone X থেকে শুরু করে iPhone 16 Pro পর্যন্ত স্ক্রিনের উপরে Dynamic Island / Notch এবং নিচে হোম ইন্ডিকেটর বার থাকে। এর সাথে UI অ্যাডজাস্ট রাখতে [public/style.css](file:///c:/Users/tanvi/Downloads/app/public/style.css)-এ নিচের CSS যুক্ত করুন:

```css
/* iOS Safe Area Inset Support (Notch & Home Bar) */
:root {
  --sat: env(safe-area-inset-top, 0px);
  --sab: env(safe-area-inset-bottom, 0px);
  --sal: env(safe-area-inset-left, 0px);
  --sar: env(safe-area-inset-right, 0px);
}

body {
  padding-top: var(--sat);
  padding-bottom: var(--sab);
  padding-left: var(--sal);
  padding-right: var(--sar);
}

/* ফুলস্ক্রিন ভিডিও প্লেয়ারে নচ মার্জিন জিরো থাকবে */
#videoContainer.fullscreen,
.player-overlay.fullscreen {
  padding: 0 !important;
}
```

---

### পদক্ষেপ ৭: ফ্রি অ্যাপল আইডি দিয়ে আইফোনে লাইভ টেস্ট (USB Sideloading)

আপনার যদি পেইড ডেভেলপার অ্যাকাউন্ট ($99) নাও থাকে, তবুও নিজের আইফোনে অ্যাপ ইন্সটল করতে পারবেন:

1. আপনার iPhone-কে USB কেবল দিয়ে Mac-এর সাথে যুক্ত করুন।
2. আইফোনে **"Trust This Computer"** আসলে পাসকোড দিয়ে কনফার্ম করুন।
3. আইফোনের **Settings -> Privacy & Security -> Developer Mode** অন করে ফোনটি রিস্টার্ট করুন।
4. Mac-এ Xcode ওপেন করে:
   - বাম পাশের প্রজেক্ট সিলেক্টরে ক্লিক করুন -> **Signing & Capabilities** ট্যাবে যান।
   - **Team** ড্রপডাউন থেকে আপনার পারসোনাল অ্যাপল আইডি দিয়ে সাইন ইন করুন (Add Account)।
   - **Bundle Identifier:** দিন (যেমন: `com.tanvir.fobstv`)।
5. উপরের ডিভাইস মেন্যু থেকে আপনার সংযুক্ত **iPhone** সিলেক্ট করুন।
6. কিবোর্ডে **`Cmd + R`** বা **Play ▶️** বাটনে চাপ দিন। Xcode বিল্ড তৈরি করে সরাসরি আপনার আইফোনে FOBS TV ইনস্টল করে দেবে!

---

## 4. পর্ব ২: macOS অ্যাপ তৈরি (Mac Desktop .dmg / .app)

ম্যাক কম্পিউটারের জন্য অ্যাপ তৈরি করার সবচেয়ে সেরা ও জনপ্রিয় ২টি পদ্ধতি রয়েছে:

### পদ্ধতি ১: Electron দিয়ে macOS .dmg তৈরি (সবচেয়ে সহজ ও সেরা)
যেহেতু আপনি ইতিমধ্যে Windows PC-র জন্য Electron ব্যবহার করছেন, তাই একই কোডবেস দিয়ে মাত্র ১টি কমান্ডে ম্যাকের জন্য `.dmg` ইনস্টলার ও `.app` বানাতে পারবেন!

#### ক) `electron/package.json` আপডেট করুন:
[electron/package.json](file:///c:/Users/tanvi/Downloads/app/electron/package.json) ফাইলে `electron-builder` ডিপেনডেন্সি ও বিল্ড স্ক্রিপ্ট যোগ করুন:

```json
{
  "name": "fobs-tv-pc",
  "version": "1.0.0",
  "description": "FOBS TV for Desktop (Windows & macOS)",
  "main": "main.js",
  "scripts": {
    "start": "electron .",
    "build:win": "electron-packager . \"FOBS TV\" --platform=win32 --arch=x64 --out=dist --overwrite",
    "build:mac": "electron-packager . \"FOBS TV\" --platform=darwin --arch=universal --out=dist-mac --overwrite --icon=icon.icns",
    "dist:dmg": "electron-builder --mac dmg"
  },
  "devDependencies": {
    "electron": "^33.2.0",
    "electron-builder": "^25.1.8",
    "electron-packager": "^17.1.2"
  },
  "build": {
    "appId": "com.fobsmedia.tv.desktop",
    "productName": "FOBS TV",
    "mac": {
      "category": "public.app-category.entertainment",
      "target": ["dmg", "zip"],
      "icon": "icon.icns",
      "hardenedRuntime": true,
      "gatekeeperAssess": false
    }
  }
}
```

#### খ) macOS আইকন ফাইল (`icon.icns`) তৈরি:
ম্যাকের জন্য `.ico` বা `.png`-এর বদলে `.icns` ফাইল প্রয়োজন হয়।
- আপনার [electron/icon.png](file:///c:/Users/tanvi/Downloads/app/electron/icon.png) (1024x1024 সাইজ) ব্যবহার করে [cloudconvert.com/png-to-icns](https://cloudconvert.com/png-to-icns)-এ গিয়ে `icon.icns` কনভার্ট করে `electron/` ফোল্ডারে রাখুন।

#### গ) ম্যাক বিল্ড কমান্ড রান করা:
Mac টার্মিনালে বা CI/CD-তে `electron` ফোল্ডারে গিয়ে রান করুন:
```bash
cd electron
npm install
npm run build:mac
```
বিল্ড শেষ হলে `dist-mac/FOBS TV-darwin-universal/` ফোল্ডারে **`FOBS TV.app`** তৈরি হবে যা Intel এবং M1/M2/M3/M4 উভয় প্রসেসরের ম্যাকবুক বা ম্যাক কম্পিউটারে এক ক্লিকেই চালু হবে!

> [!TIP]
> **ম্যাকে Gatekeeper নোটিশ বাইপাস:**
> অ্যাপল ডেভেলপার সার্টিফিকেট ছাড়া তৈরি `.app` ম্যাক ওএসে ওপেন করতে গেলে অনেক সময় *"App is damaged and can't be opened"* বা *"Unidentified developer"* বলতে পারে। সেক্ষেত্রে ম্যাকের টার্মিনালে এই কমান্ডটি দিলে সাথে সাথে আনলক হয়ে যাবে:
> ```bash
> xattr -cr "/Applications/FOBS TV.app"
> ```

---

### পদ্ধতি ২: Mac Catalyst / Designed for iPad (নেটিভ অ্যাপল সিলিকন)
যদি আপনি Capacitor iOS প্রজেক্ট বানিয়ে থাকেন, তবে আলাদা করে Electron বিল্ড ছাড়াই সরাসরি আপনার iOS অ্যাপকে ম্যাক অ্যাপ বানিয়ে ফেলতে পারেন:

1. Xcode-এ আপনার iOS প্রজেক্টটি ওপেন করুন (`ios/App/App.xcworkspace`)।
2. বাম পাশের **App** টার্গেটে ক্লিক করুন -> **General** ট্যাবে যান।
3. **Supported Destinations** সেকশনে যান।
4. **`+`** বাটনে চাপ দিয়ে **"Mac (Designed for iPad)"** অথবা **"Mac (Mac Catalyst)"** সিলেক্ট করুন।
5. Destination ড্রপডাউনে **"My Mac"** সিলেক্ট করে রান (Cmd + R) করুন। ব্যাস! আপনার আইফোন অ্যাপটি ম্যাকবুকের নিজস্ব উইন্ডো হিসেবে চালু হয়ে যাবে!

---

## 5. পর্ব ৩: ব্যাকএন্ড ও সার্ভার সাইড প্রস্তুতি (`server.js`)

আপনার ব্যাকএন্ডে [server.js](file:///c:/Users/tanvi/Downloads/app/server.js#L312-L345)-এ একটি **App Protection Middleware** আছে, যা সাধারণ ব্রাউজারকে ব্লক করে অফিসিয়াল অ্যাপকে এলাউ করে। 

iOS ও Mac অ্যাপ যাতে কোনো অবস্থায় ব্লকের মুখে না পড়ে, তার জন্য [server.js](file:///c:/Users/tanvi/Downloads/app/server.js#L318-L335)-এ iOS ও Mac ক্লায়েন্ট সিগনেচার যুক্ত করে দেওয়া হয়েছে/নিশ্চিত করুন:

```javascript
  const ua = req.headers['user-agent'] || '';
  const clientHeader = req.headers['x-fobs-client'] || '';
  const requestedWith = req.headers['x-requested-with'] || '';

  // ১. অফিশিয়াল PC ও Mac ডেস্কটপ অ্যাপ (Electron)
  const isPcApp = ua.includes('FOBS-TV-PC') ||
                  ua.includes('Electron') ||
                  clientHeader === 'pc-app' ||
                  clientHeader === 'mac-app';

  // ২. অফিশিয়াল iOS অ্যাপ (iPhone / iPad / Mac Catalyst)
  const isIosApp = clientHeader === 'ios-app' ||
                   ua.includes('FOBS-TV-iOS') ||
                   ua.includes('Capacitor') && /iPhone|iPad|iPod|Macintosh/i.test(ua);

  // ৩. অফিশিয়াল টিভি অ্যাপ
  const isTvApp = /Android TV|GoogleTV|Leanback|SmartTV|Tizen|Web0S|AppleTV/i.test(ua) ||
                  clientHeader === 'tv-app';

  // ৪. অফিশিয়াল অ্যান্ড্রয়েড অ্যাপ
  const isMobileApp = requestedWith.includes('fobs') ||
                      clientHeader === 'mobile-app' ||
                      clientHeader === 'android' ||
                      ua.includes('com.fobsmedia.tv');

  if (isPcApp || isIosApp || isTvApp || isMobileApp || isBypass) {
    return next();
  }
```

এবং [electron/main.js](file:///c:/Users/tanvi/Downloads/app/electron/main.js)-এ ম্যাক ডিটেকশনের জন্য:
```javascript
const isMac = process.platform === 'darwin';
const CLIENT_TYPE = isMac ? 'mac-app' : 'pc-app';

session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
  details.requestHeaders['User-Agent'] = PC_USER_AGENT;
  details.requestHeaders['X-FOBS-Client'] = CLIENT_TYPE;
  callback({ cancel: false, requestHeaders: details.requestHeaders });
});
```

---

## 6. পর্ব ৪: অ্যাপল স্টোর গাইডলাইন ও অনুমোদন কৌশল

Apple App Store-এর নীতি অ্যান্ড্রয়েড প্লে স্টোরের চেয়ে অনেক বেশি কঠোর। অ্যাপ স্টোরে সাবমিট করতে চাইলে নিচের বিষয়গুলো নিশ্চিত থাকতে হবে:

1. **Delete Account বাটন (Guideline 5.1.1(v)):**
   - আপনার অ্যাপে যেহেতু লগইন সিস্টেম রয়েছে, তাই অ্যাপলের রুলস অনুযায়ী ইউজার প্রোফাইলে (Me Tab) একটি **"Delete Account"** বাটন থাকা বাধ্যতামূলক।
2. **DMCA ও রিপোর্ট ব্যবস্থা (Guideline 1.2):**
   - ইউজার জেনারেটেড বা কপিরাইটেড কনটেন্টের জন্য ভিডিও প্লেয়ারে **"Report Issue"** বা কপিরাইট নোটিশ থাকতে হয়। (FOBS TV-তে ইতিমধ্যে রিপোর্ট মডাল রয়েছে)।
3. **ইন-অ্যাপ পারচেজ (IAP - Guideline 3.1.1):**
   - প্রিমিয়াম সুবিধা বা কয়েন বিক্রি করতে চাইলে Apple In-App Purchase ব্যবহার করতে হবে (যেখানে অ্যাপল ১৫%-৩০% কমিশন নেয়)। সরাসরি বিকাশ/নগদ এর এক্সটার্নাল লিংক থাকলে অ্যাপল রিজেক্ট করবে। সম্পূর্ণ ফ্রি অ্যাপ হিসেবে সাবমিট করলে কোনো সমস্যা নেই।

> [!NOTE]
> **অ্যাপ স্টোরে না ছেড়ে আইফোন ইউজারদের দেওয়ার বিকল্প উপায় (Sideloading):**
> আপনি যদি অ্যাপলকে $99 ফি না দিতে চান বা অ্যাপ স্টোর নীতিমালা এড়াতে চান, তাহলে নিচের পদ্ধতিতে আইফোন ব্যবহারকারীদের অ্যাপ দিতে পারেন:
> 1. **AltStore / SideStore:** ইউজাররা কম্পিউটার ছাড়াই সরাসরি `.ipa` ইনস্টল করে নিতে পারে।
> 2. **Scarlet / TrollStore:** iOS 15 - 17 ভার্সনে সরাসরি আইফোনে জেইলব্রেক ছাড়াই IPA ইনস্টল করা যায়।
> 3. **Apple TestFlight:** অ্যাপল ডেভেলপার অ্যাকাউন্ট থাকলে সর্বোচ্চ ১০,০০০ ইউজারকে বিনা রিভিউয়ে সরাসরি টেস্টফ্লাইটের মাধ্যমে অ্যাপ দেওয়া যায়।

---

## 7. পর্ব ৫: অল-ইন-ওয়ান কমান্ড চিটশিট (Command Cheat-Sheet)

### 📱 iOS বিল্ড তৈরি করার কমান্ড:
```bash
# ১. রিপোজিটরির রুটে প্যাকেজ ইনস্টল
npm install @capacitor/ios@^8.5.3

# ২. ওয়েব ফাইল সিঙ্ক
npm run cap:sync

# ৩. আইওএস প্রজেক্ট যোগ করা
npx cap add ios

# ৪. সর্বশেষ কোড কপি ও সিঙ্ক
npx cap sync ios

# ৫. ম্যাকের এক্সকোডে ওপেন
npx cap open ios
```

### 💻 macOS ডেস্কটপ বিল্ড তৈরি করার কমান্ড:
```bash
# ১. ইলেকট্রন ফোল্ডারে প্রবেশ
cd electron

# ২. ম্যাকের ইউনিভার্সাল (.app) বিল্ড তৈরি (Intel + Apple Silicon)
npx electron-packager . "FOBS TV" --platform=darwin --arch=universal --out=dist-mac --overwrite

# ৩. DMG ইনস্টলার তৈরি
npx electron-builder --mac dmg
```

---

*এই সম্পূর্ণ ডকুমেন্টেশনটি আপনার সুবিধার্থে প্রজেক্টের রুট ডিরেক্টরিতে [IOS_AND_MAC_BUILD_GUIDE.md](file:///c:/Users/tanvi/Downloads/app/IOS_AND_MAC_BUILD_GUIDE.md) নামে সংরক্ষণ করা হয়েছে।*
