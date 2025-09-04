// Content script - scans DOM and injects scripts
(function() {
  'use strict';
  
  let discoveredUrls = new Set();
  
  // Inject script to intercept JavaScript network calls
  function injectInterceptionScript() {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('injected.js');
    script.onload = function() {
      this.remove();
    };
    (document.head || document.documentElement).appendChild(script);
  }
  
  // Scan DOM for media elements
  function scanDOMForMedia() {
    const mediaElements = document.querySelectorAll(`
      video[src], 
      audio[src], 
      source[src], 
      img[src],
      a[href*=".mp4"], 
      a[href*=".mp3"],
      a[href*=".avi"],
      a[href*=".mov"],
      a[href*=".pdf"],
      [data-src],
      [data-video-src],
      [data-audio-src]
    `);
    
    mediaElements.forEach(element => {
      const urls = [];
      
      // Get various URL attributes
      if (element.src) urls.push(element.src);
      if (element.href) urls.push(element.href);
      if (element.dataset.src) urls.push(element.dataset.src);
      if (element.dataset.videoSrc) urls.push(element.dataset.videoSrc);
      if (element.dataset.audioSrc) urls.push(element.dataset.audioSrc);
      
      // Check for poster images on video elements
      if (element.poster) urls.push(element.poster);
      
      urls.forEach(url => {
        if (url && isValidMediaUrl(url)) {
          discoveredUrls.add({
            url: makeAbsoluteUrl(url),
            source: 'DOM',
            element: element.tagName,
            timestamp: Date.now()
          });
        }
      });
    });
  }
  
  // Scan CSS for background images and other media
  function scanCSSForMedia() {
    const stylesheets = Array.from(document.styleSheets);
    
    stylesheets.forEach(stylesheet => {
      try {
        const rules = Array.from(stylesheet.cssRules || []);
        
        rules.forEach(rule => {
          if (rule.style) {
            const bgImage = rule.style.backgroundImage;
            if (bgImage && bgImage.includes('url(')) {
              const urlMatch = bgImage.match(/url\(['"]?([^'"]+)['"]?\)/);
              if (urlMatch && urlMatch[1]) {
                const url = makeAbsoluteUrl(urlMatch[1]);
                if (isValidMediaUrl(url)) {
                  discoveredUrls.add({
                    url: url,
                    source: 'CSS',
                    element: 'background-image',
                    timestamp: Date.now()
                  });
                }
              }
            }
          }
        });
      } catch (e) {
        // Cross-origin stylesheets might throw errors
        console.log('Could not access stylesheet:', e);
      }
    });
  }
  
  // Listen for messages from injected script
  window.addEventListener('message', function(event) {
    if (event.source !== window) return;
    
    if (event.data.type === 'MEDIA_URL_DISCOVERED') {
      const { url, source, method } = event.data;
      
      discoveredUrls.add({
        url: makeAbsoluteUrl(url),
        source: source || 'JavaScript',
        method: method || 'fetch',
        timestamp: Date.now()
      });
      
      // Notify background script
      browser.runtime.sendMessage({
        action: 'urlDiscovered',
        url: makeAbsoluteUrl(url),
        source: source
      });
    }
  });
  
  // Periodically scan for new media (useful for SPAs)
  function startPeriodicScan() {
    setInterval(() => {
      scanDOMForMedia();
      scanCSSForMedia();
    }, 2000);
  }
  
  // Mutation observer for dynamic content
  function observeChanges() {
    const observer = new MutationObserver((mutations) => {
      let shouldScan = false;
      
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
          // Check if any added nodes contain media elements
          mutation.addedNodes.forEach(node => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const hasMedia = node.querySelector && node.querySelector('video, audio, img, source');
              if (hasMedia || node.tagName === 'VIDEO' || node.tagName === 'AUDIO' || node.tagName === 'IMG') {
                shouldScan = true;
              }
            }
          });
        }
      });
      
      if (shouldScan) {
        setTimeout(() => {
          scanDOMForMedia();
          scanCSSForMedia();
        }, 100);
      }
    });
    
    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });
  }
  
  // Helper functions
  function isValidMediaUrl(url) {
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) return false;
    
    const mediaPattern = /\.(mp4|avi|mov|wmv|flv|webm|mkv|mp3|wav|ogg|aac|flac|m4a|wma|jpg|jpeg|png|gif|webp|svg|pdf|zip|rar|7z|m3u8|mpd)(\?.*)?$/i;
    
    return mediaPattern.test(url) || 
           url.includes('/video/') || 
           url.includes('/audio/') ||
           url.includes('/image/');
  }
  
  function makeAbsoluteUrl(url) {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    
    if (url.startsWith('//')) {
      return window.location.protocol + url;
    }
    
    if (url.startsWith('/')) {
      return window.location.origin + url;
    }
    
    // Relative URL
    const base = window.location.href.substring(0, window.location.href.lastIndexOf('/') + 1);
    return base + url;
  }
  
  // Initialize everything
  function initialize() {
    // Inject the script as early as possible
    injectInterceptionScript();
    
    // Scan immediately
    scanDOMForMedia();
    scanCSSForMedia();
    
    // Set up continuous monitoring
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        scanDOMForMedia();
        scanCSSForMedia();
        observeChanges();
        startPeriodicScan();
      });
    } else {
      observeChanges();
      startPeriodicScan();
    }
    
    // Scan again when page fully loads
    window.addEventListener('load', () => {
      setTimeout(() => {
        scanDOMForMedia();
        scanCSSForMedia();
      }, 1000);
    });
  }
  
  // Start everything
  initialize();
})();