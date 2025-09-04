// Injected script - runs in page context to intercept JS network calls
(function() {
  'use strict';
  
  // Store original functions
  const originalFetch = window.fetch;
  const originalXHROpen = XMLHttpRequest.prototype.open;
  const originalXHRSend = XMLHttpRequest.prototype.send;
  
  function isMediaUrl(url) {
    const mediaPattern = /\.(mp4|avi|mov|wmv|flv|webm|mkv|mp3|wav|ogg|aac|flac|m4a|wma|jpg|jpeg|png|gif|webp|svg|pdf|zip|rar|7z|m3u8|mpd)(\?.*)?$/i;
    
    return mediaPattern.test(url) || 
           url.includes('/video/') || 
           url.includes('/audio/') ||
           url.includes('/image/') ||
           url.includes('youtube.com') ||
           url.includes('vimeo.com') ||
           url.includes('soundcloud.com');
  }
  
  function notifyMediaUrl(url, source, method) {
    window.postMessage({
      type: 'MEDIA_URL_DISCOVERED',
      url: url,
      source: source,
      method: method
    }, '*');
  }
  
  // Intercept fetch() calls
  window.fetch = function(...args) {
    const url = args[0];
    
    if (typeof url === 'string' && isMediaUrl(url)) {
      notifyMediaUrl(url, 'JavaScript', 'fetch');
    } else if (url instanceof Request && isMediaUrl(url.url)) {
      notifyMediaUrl(url.url, 'JavaScript', 'fetch');
    }
    
    return originalFetch.apply(this, args);
  };
  
  // Intercept XMLHttpRequest
  XMLHttpRequest.prototype.open = function(method, url, ...args) {
    this._url = url;
    this._method = method;
    
    if (isMediaUrl(url)) {
      notifyMediaUrl(url, 'JavaScript', 'XMLHttpRequest');
    }
    
    return originalXHROpen.apply(this, [method, url, ...args]);
  };
  
  XMLHttpRequest.prototype.send = function(...args) {
    // Additional check when request is actually sent
    if (this._url && isMediaUrl(this._url)) {
      notifyMediaUrl(this._url, 'JavaScript', 'XMLHttpRequest');
    }
    
    return originalXHRSend.apply(this, args);
  };
  
  // Intercept dynamic script and link tag creation
  const originalCreateElement = document.createElement;
  document.createElement = function(tagName) {
    const element = originalCreateElement.call(this, tagName);
    
    if (tagName.toLowerCase() === 'script') {
      // Monitor script src changes
      let _src = '';
      Object.defineProperty(element, 'src', {
        get() { return _src; },
        set(value) {
          _src = value;
          if (isMediaUrl(value)) {
            notifyMediaUrl(value, 'Dynamic Script', 'createElement');
          }
        }
      });
    }
    
    if (tagName.toLowerCase() === 'link') {
      // Monitor link href changes  
      let _href = '';
      Object.defineProperty(element, 'href', {
        get() { return _href; },
        set(value) {
          _href = value;
          if (isMediaUrl(value)) {
            notifyMediaUrl(value, 'Dynamic Link', 'createElement');
          }
        }
      });
    }
    
    return element;
  };
  
  // Intercept HTML5 media element URL changes
  function interceptMediaElement(element) {
    const originalSetAttribute = element.setAttribute;
    element.setAttribute = function(name, value) {
      if (name === 'src' && isMediaUrl(value)) {
        notifyMediaUrl(value, 'Media Element', 'setAttribute');
      }
      return originalSetAttribute.call(this, name, value);
    };
    
    // Monitor direct src property changes
    let _src = element.src;
    Object.defineProperty(element, 'src', {
      get() { return _src; },
      set(value) {
        _src = value;
        if (isMediaUrl(value)) {
          notifyMediaUrl(value, 'Media Element', 'src property');
        }
      }
    });
  }
  
  // Apply interception to existing media elements
  document.querySelectorAll('video, audio, img').forEach(interceptMediaElement);
  
  // Intercept new media elements
  const originalAppendChild = Node.prototype.appendChild;
  Node.prototype.appendChild = function(child) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      if (['VIDEO', 'AUDIO', 'IMG'].includes(child.tagName)) {
        interceptMediaElement(child);
      }
    }
    return originalAppendChild.call(this, child);
  };
  
  // Look for URLs in JavaScript variables and objects
  function scanJavaScriptObjects() {
    try {
      // Check window object for common media URL patterns
      const windowKeys = Object.keys(window);
      windowKeys.forEach(key => {
        try {
          const value = window[key];
          if (typeof value === 'string' && isMediaUrl(value)) {
            notifyMediaUrl(value, 'JavaScript Variable', 'window.' + key);
          } else if (typeof value === 'object' && value !== null) {
            // Recursively check object properties (with depth limit)
            scanObjectForUrls(value, 'window.' + key, 2);
          }
        } catch (e) {
          // Some window properties might throw errors when accessed
        }
      });
    } catch (e) {
      console.log('Error scanning JavaScript objects:', e);
    }
  }
  
  function scanObjectForUrls(obj, path, maxDepth) {
    if (maxDepth <= 0) return;
    
    try {
      Object.keys(obj).forEach(key => {
        try {
          const value = obj[key];
          if (typeof value === 'string' && isMediaUrl(value)) {
            notifyMediaUrl(value, 'JavaScript Object', path + '.' + key);
          } else if (typeof value === 'object' && value !== null) {
            scanObjectForUrls(value, path + '.' + key, maxDepth - 1);
          }
        } catch (e) {
          // Skip properties that can't be accessed
        }
      });
    } catch (e) {
      // Object might not be enumerable
    }
  }
  
  // Scan for URLs in JavaScript after page loads
  setTimeout(() => {
    scanJavaScriptObjects();
  }, 2000);
  
  // Also scan periodically for SPAs
  setInterval(() => {
    scanJavaScriptObjects();
  }, 10000);
  
})();