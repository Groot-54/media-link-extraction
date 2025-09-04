// Background script for intercepting network requests (Firefox compatible)
let mediaUrls = new Map(); // Store URLs per tab

// Media file extensions and MIME types to capture
const MEDIA_EXTENSIONS = /\.(mp4|avi|mov|wmv|flv|webm|mkv|mp3|wav|ogg|aac|flac|m4a|wma|jpg|jpeg|png|gif|webp|svg|pdf|zip|rar|7z|tar|gz)(\?.*)?$/i;

const MEDIA_MIME_TYPES = [
  'video/', 'audio/', 'image/',
  'application/pdf', 'application/zip',
  'application/x-rar', 'application/x-7z-compressed'
];

// Intercept web requests
browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    const url = details.url;
    const tabId = details.tabId;
    
    // Skip non-media requests quickly
    if (!isMediaUrl(url)) return;
    
    // Initialize array for this tab if needed
    if (!mediaUrls.has(tabId)) {
      mediaUrls.set(tabId, new Set());
    }
    
    // Add URL to the set (Set prevents duplicates)
    const urlSet = mediaUrls.get(tabId);
    urlSet.add({
      url: url,
      type: getMediaType(url),
      size: details.requestBody?.raw?.[0]?.bytes?.length || 'Unknown',
      timestamp: Date.now()
    });
    
    // Update badge with count
    updateBadge(tabId, urlSet.size);
  },
  {urls: ["<all_urls>"]},
  ["requestBody"]
);

// Also intercept response headers to get file sizes and content types
browser.webRequest.onHeadersReceived.addListener(
  (details) => {
    const url = details.url;
    const tabId = details.tabId;
    
    if (!isMediaUrl(url) && !hasMediaContentType(details.responseHeaders)) {
      return;
    }
    
    // Get content length and type from headers
    let contentLength = 'Unknown';
    let contentType = '';
    
    details.responseHeaders?.forEach(header => {
      if (header.name.toLowerCase() === 'content-length') {
        contentLength = formatBytes(parseInt(header.value));
      }
      if (header.name.toLowerCase() === 'content-type') {
        contentType = header.value;
      }
    });
    
    if (!mediaUrls.has(tabId)) {
      mediaUrls.set(tabId, new Set());
    }
    
    const urlSet = mediaUrls.get(tabId);
    
    // Update existing entry or add new one
    const existingEntry = Array.from(urlSet).find(item => item.url === url);
    if (existingEntry) {
      existingEntry.size = contentLength;
      existingEntry.contentType = contentType;
    } else {
      urlSet.add({
        url: url,
        type: getMediaType(url) || contentType,
        size: contentLength,
        contentType: contentType,
        timestamp: Date.now()
      });
    }
    
    updateBadge(tabId, urlSet.size);
  },
  {urls: ["<all_urls>"]},
  ["responseHeaders"]
);

// Clean up when tab is closed
browser.tabs.onRemoved.addListener((tabId) => {
  mediaUrls.delete(tabId);
});

// Clean up when navigation occurs
browser.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId === 0) { // Main frame navigation
    mediaUrls.delete(details.tabId);
    updateBadge(details.tabId, 0);
  }
});

// Handle messages from popup
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getMediaUrls") {
    const tabId = request.tabId;
    const urls = mediaUrls.get(tabId) || new Set();
    sendResponse({urls: Array.from(urls)});
  }
  
  if (request.action === "downloadFile") {
    browser.downloads.download({
      url: request.url,
      filename: request.filename
    });
  }
});

// Helper functions
function isMediaUrl(url) {
  return MEDIA_EXTENSIONS.test(url) || 
         url.includes('/video/') || 
         url.includes('/audio/') ||
         url.includes('.m3u8') ||
         url.includes('.mpd');
}

function hasMediaContentType(headers) {
  if (!headers) return false;
  
  const contentTypeHeader = headers.find(h => 
    h.name.toLowerCase() === 'content-type'
  );
  
  if (!contentTypeHeader) return false;
  
  return MEDIA_MIME_TYPES.some(type => 
    contentTypeHeader.value.toLowerCase().startsWith(type)
  );
}

function getMediaType(url) {
  if (url.match(/\.(mp4|avi|mov|wmv|flv|webm|mkv)/i)) return 'Video';
  if (url.match(/\.(mp3|wav|ogg|aac|flac|m4a|wma)/i)) return 'Audio';
  if (url.match(/\.(jpg|jpeg|png|gif|webp|svg)/i)) return 'Image';
  if (url.match(/\.(pdf)/i)) return 'Document';
  if (url.match(/\.(zip|rar|7z|tar|gz)/i)) return 'Archive';
  return 'Media';
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function updateBadge(tabId, count) {
  // Firefox uses browserAction instead of action
  browser.browserAction.setBadgeText({
    tabId: tabId,
    text: count > 0 ? count.toString() : ''
  });
  
  browser.browserAction.setBadgeBackgroundColor({
    color: count > 0 ? '#4CAF50' : '#FF5722'
  });
}