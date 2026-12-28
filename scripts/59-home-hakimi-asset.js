/*
 * Unified Hakimi Portrait Asset Pool (metadata only; WebP binaries live in assets/home/
 * and are hydrated on demand via sidecar bridge when .agy-home mounts).
 */
(() => {
  const manifest = {
  "easterEggChance": 0.06,
  "regular": [
    {
      "id": "stargaze",
      "label": "Stargaze Hakimi",
      "width": 480,
      "height": 320,
      "bottomFade": true,
      "goldenBoost": false,
      "file": "stargaze.webp",
      "url": ""
    },
    {
      "id": "wink",
      "label": "Wink Catpaw Hakimi",
      "width": 480,
      "height": 320,
      "bottomFade": true,
      "goldenBoost": false,
      "file": "wink.webp",
      "url": ""
    },
    {
      "id": "think",
      "label": "Thinking Hakimi",
      "width": 480,
      "height": 320,
      "bottomFade": true,
      "goldenBoost": false,
      "file": "think.webp",
      "url": ""
    },
    {
      "id": "cozy",
      "label": "Dried-Fish Hakimi",
      "width": 480,
      "height": 320,
      "bottomFade": true,
      "goldenBoost": false,
      "file": "cozy.webp",
      "url": ""
    }
  ],
  "easterEggs": [
    {
      "id": "chibi_ssr",
      "label": "SSR Chibi Starlight",
      "width": 480,
      "height": 320,
      "bottomFade": false,
      "goldenBoost": true,
      "file": "chibi_ssr.webp",
      "url": ""
    }
  ]
};
  manifest.hydrated = false;
  globalThis.__hakiauraHomeHakimiAssets = manifest;
})();
